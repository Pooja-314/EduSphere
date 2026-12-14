import crypto from 'crypto';
import { AccessScope } from '@prisma/client';
import { prisma } from '../../config/prisma';
import { env } from '../../config/env';
import { sanitizeRetrievedContent } from './security';
import type { AICitation, UserRole } from '@edusphere/shared-types';

export function computeDeterministicEmbedding(text: string, dims = env.AI_EMBEDDING_DIM): number[] {
  const vec = new Array<number>(dims).fill(0);
  const tokens = text
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .split(/\s+/)
    .filter(Boolean);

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
  }): Promise<AICitation[]> {
    const topK = params.topK || 4;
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
        const vec = Array.isArray(chunk.embedding?.vectorJson)
          ? (chunk.embedding!.vectorJson as number[])
          : computeDeterministicEmbedding(chunk.content);
        const sim = cosineSimilarity(queryVec, vec);
        const safeExcerpt = sanitizeRetrievedContent(chunk.content).slice(0, 320);

        scored.push({
          documentId: doc.id,
          chunkId: chunk.id,
          title: doc.title,
          courseId: doc.courseId,
          excerpt: safeExcerpt,
          similarity: sim,
          sourceType: doc.sourceType,
        });
      }
    }

    return scored.sort((a, b) => b.similarity - a.similarity).slice(0, topK);
  }
}

export const ragService = new RagService();
