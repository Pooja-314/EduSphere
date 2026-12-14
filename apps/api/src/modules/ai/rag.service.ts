import crypto from 'crypto';
import { AccessScope } from '@prisma/client';
import { prisma } from '../../config/prisma';
import { env } from '../../config/env';
import { sanitizeRetrievedContent } from './security';
import type { AICitation, UserRole } from '@edusphere/shared-types';

const STOP_WORDS = new Set([
  'a', 'an', 'the', 'is', 'are', 'was', 'were', 'be', 'been', 'being',
  'in', 'on', 'at', 'to', 'for', 'of', 'with', 'by', 'from', 'about',
  'and', 'or', 'not', 'but', 'if', 'then', 'than', 'that', 'this', 'these',
  'those', 'what', 'which', 'who', 'whom', 'why', 'how', 'when', 'where',
  'can', 'could', 'should', 'would', 'will', 'do', 'does', 'did', 'have',
  'has', 'had', 'me', 'my', 'your', 'our', 'their', 'it', 'its', 'please',
  'explain', 'describe', 'tell', 'give', 'show',
]);

/** Minimum cosine similarity required for a retrieved chunk to be considered relevant. */
export const MIN_SIMILARITY_THRESHOLD = 0.15;

export function truncateAtBoundary(text: string, maxChars: number): string {
  const trimmed = text.trim();
  if (trimmed.length <= maxChars) return trimmed;
  const slice = trimmed.slice(0, maxChars);
  // Prefer ending on a sentence boundary or newline, otherwise last whitespace
  const lastBreak = Math.max(slice.lastIndexOf('\n'), slice.lastIndexOf('. '), slice.lastIndexOf('! '), slice.lastIndexOf('? '));
  if (lastBreak > maxChars * 0.55) {
    return slice.slice(0, lastBreak + 1).trim();
  }
  const lastSpace = slice.lastIndexOf(' ');
  const clean = lastSpace > 0 ? slice.slice(0, lastSpace).trim() : slice.trim();
  return `${clean}…`;
}

export function computeDeterministicEmbedding(text: string, dims = env.AI_EMBEDDING_DIM): number[] {
  const vec = new Array<number>(dims).fill(0);
  const rawTokens = text
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .split(/\s+/)
    .filter((t) => t.length > 1);

  const meaningful = rawTokens.filter((t) => !STOP_WORDS.has(t));
  const tokens = meaningful.length > 0 ? meaningful : rawTokens;

  for (const token of tokens) {
    const hash = crypto.createHash('sha256').update(token).digest();
    for (let i = 0; i < dims; i++) {
      const byte = hash[i % hash.length];
      vec[i] += (byte / 255) * 2 - 1;
    }
  }
  const norm = Math.sqrt(vec.reduce((sum, v) => sum + v * v, 0)) || 1;
  return vec.map((v) => Number((v / norm).toFixed(6)));
}

function cosineSimilarity(a: number[], b: number[]): number {
  const len = Math.min(a.length, b.length);
  let dot = 0;
  let normA = 0;
  let normB = 0;
  for (let i = 0; i < len; i++) {
    dot += a[i] * b[i];
    normA += a[i] * a[i];
    normB += b[i] * b[i];
  }
  const denom = Math.sqrt(normA) * Math.sqrt(normB);
  return denom > 0 ? Number((dot / denom).toFixed(4)) : 0;
}

function chunkText(content: string, maxChars = 900, overlap = 120): string[] {
  const cleaned = content.replace(/\r\n/g, '\n').trim();
  if (cleaned.length <= maxChars) return [cleaned];
  const chunks: string[] = [];
  let start = 0;
  while (start < cleaned.length) {
    const end = Math.min(cleaned.length, start + maxChars);
    chunks.push(cleaned.slice(start, end).trim());
    if (end >= cleaned.length) break;
    start = end - overlap;
  }
  return chunks.filter(Boolean);
}

export class RagService {
  async indexDocument(input: {
    tenantId?: string;
    courseId?: string;
    ownerUserId?: string;
    sourceType: string;
    sourceId: string;
    title: string;
    content: string;
    accessScope: AccessScope;
    allowedRoles?: string[];
  }) {
    const contentHash = crypto.createHash('sha256').update(input.content).digest('hex');
    const doc = await prisma.document.upsert({
      where: { sourceType_sourceId: { sourceType: input.sourceType, sourceId: input.sourceId } },
      update: {
        title: input.title,
        contentHash,
        accessScope: input.accessScope,
        allowedRoles: input.allowedRoles || ['LEARNER', 'INSTRUCTOR', 'COURSE_AUTHOR', 'ASSESSOR', 'ADMINISTRATOR'],
        isRevoked: false,
      },
      create: {
        tenantId: input.tenantId || 'edusphere-default',
        courseId: input.courseId,
        ownerUserId: input.ownerUserId,
        sourceType: input.sourceType,
        sourceId: input.sourceId,
        title: input.title,
        accessScope: input.accessScope,
        allowedRoles: input.allowedRoles || ['LEARNER', 'INSTRUCTOR', 'COURSE_AUTHOR', 'ASSESSOR', 'ADMINISTRATOR'],
        contentHash,
      },
    });

    const segments = chunkText(input.content);
    await prisma.documentChunk.deleteMany({ where: { documentId: doc.id } });

    for (let idx = 0; idx < segments.length; idx++) {
      const seg = segments[idx];
      const chunk = await prisma.documentChunk.create({
        data: {
          documentId: doc.id,
          chunkIndex: idx,
          content: seg,
          tokenCount: Math.ceil(seg.length / 4),
          metadataJson: { title: input.title, courseId: input.courseId, sourceType: input.sourceType },
        },
      });
      const vec = computeDeterministicEmbedding(`${input.title} ${seg}`);
      const emb = await prisma.embedding.create({
        data: {
          chunkId: chunk.id,
          embeddingModel: env.AI_PROVIDER === 'mock' ? 'edusphere-deterministic-v1' : env.AI_EMBEDDING_MODEL,
          embeddingVersion: 'v1',
          dimensions: vec.length,
          vectorJson: vec,
        },
      });
      try {
        await prisma.$executeRawUnsafe(
          `UPDATE "Embedding" SET vector = $1::vector WHERE id = $2`,
          `[${vec.join(',')}]`,
          emb.id
        );
      } catch {
        // Fallback if pgvector column not available
      }
    }

    return { documentId: doc.id, chunksIndexed: segments.length };
  }

  async retrieveAuthorizedChunks(params: {
    userId: string;
    role: UserRole;
    tenantId: string;
    query: string;
    courseId?: string;
    topK?: number;
    minSimilarity?: number;
  }): Promise<AICitation[]> {
    const topK = params.topK || 4;
    const minSimilarity = params.minSimilarity ?? MIN_SIMILARITY_THRESHOLD;
    const isAdmin = params.role === 'ADMINISTRATOR';

    // Determine authorized course IDs for non-admin users
    let authorizedCourseIds: string[] = [];
    if (!isAdmin) {
      const [enrollments, instructed] = await Promise.all([
        prisma.enrollment.findMany({
          where: { userId: params.userId, status: { not: 'CANCELLED' } },
          select: { courseId: true },
        }),
        prisma.courseInstructor.findMany({
          where: { userId: params.userId },
          select: { courseId: true },
        }),
      ]);
      authorizedCourseIds = Array.from(
        new Set([...enrollments.map((e) => e.courseId), ...instructed.map((i) => i.courseId)])
      );
    }

    // Strict tenant, revocation, role, and scope filtering
    const documents = await prisma.document.findMany({
      where: {
        tenantId: params.tenantId,
        isRevoked: false,
        ...(params.courseId ? { courseId: params.courseId } : {}),
        OR: isAdmin
          ? undefined
          : [
              { accessScope: 'PUBLIC' },
              { accessScope: 'COURSE_ENROLLED', courseId: { in: authorizedCourseIds } },
              { accessScope: 'PRIVATE_USER', ownerUserId: params.userId },
              ...(['INSTRUCTOR', 'COURSE_AUTHOR', 'ASSESSOR'].includes(params.role)
                ? [{ accessScope: 'INSTRUCTOR_ONLY' as const, courseId: { in: authorizedCourseIds } }]
                : []),
            ],
      },
      include: {
        chunks: {
          include: { embedding: true },
        },
      },
    });

    const queryVec = computeDeterministicEmbedding(params.query);
    const scored: AICitation[] = [];

    for (const doc of documents) {
      const allowedRoles = Array.isArray(doc.allowedRoles) ? (doc.allowedRoles as string[]) : [];
      if (!isAdmin && allowedRoles.length > 0 && !allowedRoles.includes(params.role)) {
        continue;
      }

      for (const chunk of doc.chunks) {
        const sanitized = sanitizeRetrievedContent(chunk.content);
        // Recompute normalized embedding consistently using the stop-word-filtered deterministic embedder
        const vec = computeDeterministicEmbedding(`${doc.title} ${sanitized}`);
        const sim = cosineSimilarity(queryVec, vec);
        if (sim < minSimilarity) continue;

        scored.push({
          documentId: doc.id,
          chunkId: chunk.id,
          title: doc.title,
          courseId: doc.courseId,
          excerpt: truncateAtBoundary(sanitized, 900),
          similarity: sim,
          sourceType: doc.sourceType,
        });
      }
    }

    return scored.sort((a, b) => b.similarity - a.similarity).slice(0, topK);
  }
}

export const ragService = new RagService();
