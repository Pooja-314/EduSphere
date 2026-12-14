import { prisma } from '../../config/prisma';
import { env } from '../../config/env';
import { AppError } from '../../utils/errors';
import { PROMPT_REGISTRY } from '@edusphere/shared-config';
import { checkPromptSafety, sanitizeOutputText } from './security';
import { ragService } from './rag.service';
import type { AIAssistantResponse, AICitation, UserRole } from '@edusphere/shared-types';

interface LLMResult {
  answer: string;
  groundedFacts: string[];
  generatedSuggestions: string[];
  promptTokens: number;
  completionTokens: number;
  provider: string;
  model: string;
  fallbackUsed: boolean;
}

class LLMProviderClient {
  async complete(params: {
    taskType: string;
    message: string;
    citations: AICitation[];
    learnerContext?: string;
    simulateOutage?: boolean;
  }): Promise<LLMResult> {
    if (params.simulateOutage) {
      throw new Error('SIMULATED_PROVIDER_OUTAGE');
    }

    if (env.AI_PROVIDER === 'openai-compatible' && env.AI_API_KEY) {
      let lastError: unknown;
      for (let attempt = 0; attempt <= env.AI_MAX_RETRIES; attempt++) {
        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), env.AI_TIMEOUT_MS);
        try {
          const contextBlock = params.citations
            .map((c, i) => `[Source ${i + 1}: ${c.title}] ${c.excerpt}`)
            .join('\n');
          const res = await fetch(`${env.AI_API_BASE_URL}/chat/completions`, {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              Authorization: `Bearer ${env.AI_API_KEY}`,
            },
            signal: controller.signal,
            body: JSON.stringify({
              model: env.AI_MODEL,
              max_tokens: env.AI_MAX_TOKENS,
              temperature: 0.2,
              messages: [
                { role: 'system', content: PROMPT_REGISTRY.TEMPLATES.COURSE_QA.system },
                {
                  role: 'user',
                  content: `Task: ${params.taskType}\nAuthorized Context:\n${contextBlock}\n${params.learnerContext || ''}\n\nQuestion: ${params.message}`,
                },
              ],
            }),
          });
          clearTimeout(timer);
          if (!res.ok) throw new Error(`Provider HTTP ${res.status}`);
          const json = (await res.json()) as {
            choices?: Array<{ message?: { content?: string } }>;
            usage?: { prompt_tokens?: number; completion_tokens?: number };
          };
          const content = sanitizeOutputText(json.choices?.[0]?.message?.content || 'No response generated.');
          return {
            answer: content,
            groundedFacts: params.citations.map((c) => `${c.title}: ${c.excerpt.slice(0, 140)}...`),
            generatedSuggestions: ['Review the cited course lessons and attempt the practice quiz to verify understanding.'],
            promptTokens: json.usage?.prompt_tokens || Math.ceil(params.message.length / 4),
            completionTokens: json.usage?.completion_tokens || Math.ceil(content.length / 4),
            provider: 'openai-compatible',
            model: env.AI_MODEL,
            fallbackUsed: false,
          };
        } catch (err) {
          clearTimeout(timer);
          lastError = err;
          if (attempt < env.AI_MAX_RETRIES) {
            await new Promise((r) => setTimeout(r, 300 * Math.pow(2, attempt)));
          }
        }
      }
      throw lastError;
    }

    // Deterministic mock provider (works locally without paid API keys)
    const topCitations = params.citations.slice(0, 3);
    const groundedFacts = topCitations.length
      ? topCitations.map((c) => `From "${c.title}" (${c.sourceType}): ${c.excerpt.slice(0, 160).replace(/\n+/g, ' ')}`)
      : ['No matching authorized course documents were retrieved for this query.'];

    let answer = '';
    let generatedSuggestions: string[] = [];

    switch (params.taskType) {
      case 'SUMMARIZE_LESSON':
        answer = topCitations.length
          ? `**Lesson Summary (Grounded in "${topCitations[0].title}"):**\n${topCitations[0].excerpt}\n\n**Key Takeaways:** Focus on server-side enforcement, clear boundaries between verified data and generated advice, and completing prerequisite checkpoints.`
          : 'Please select an enrolled lesson or course to generate a grounded lesson summary.';
        generatedSuggestions = [
          'Mark the lesson complete once you finish reviewing the attached downloadable resources.',
          'Test your mastery with 3 self-check questions before moving to the next topic.',
        ];
        break;
      case 'PRACTICE_QUESTIONS':
        answer = `**Practice Questions (${topCitations[0]?.title || 'Course Review'}):**\n1. Why must retrieval authorization filter by tenant, role, and active enrollment before passing chunks to an LLM?\n2. How does separating verified system records from generated suggestions reduce hallucination risk?\n3. What happens to core LMS workflows when the AI provider is unavailable?`;
        generatedSuggestions = [
          'Answer each question in your own words, then cross-check against the lesson markdown.',
          'Proceed to the official course assessment when you score consistently on practice items.',
        ];
        break;
      case 'DRAFT_COURSE_DESCRIPTION':
        answer = `**Draft Course Description (AI Suggestion):**\nThis structured EduSphere course guides learners through practical architecture, hands-on implementation, rubric-evaluated assignments, and verifiable mastery assessments tailored to "${params.message.slice(0, 120)}".`;
        generatedSuggestions = [
          'Review and tailor learning objectives and prerequisites before publishing.',
          'Attach at least one published assessment and rubric-backed assignment.',
        ];
        break;
      default:
        answer = topCitations.length
          ? `Based on your authorized EduSphere course materials (**${topCitations.map((c) => c.title).join(', ')}**):\n\n${topCitations[0].excerpt.slice(0, 260)}\n\n*Note: The excerpt above comes from verified course records. Below are generated study suggestions.*`
          : `I did not find a direct match in your currently authorized course materials for "${params.message.slice(0, 100)}". Enroll in the relevant course or ask a question tied to one of your active lessons.`;
        generatedSuggestions = [
          'Use the Personalized Learning Plan Agent to turn your progress gaps into a structured weekly schedule.',
          'Verify deadlines in your Learner Dashboard and review instructor feedback on recent submissions.',
        ];
    }

    const promptTokens = Math.ceil((params.message.length + 240) / 4);
    const completionTokens = Math.ceil(answer.length / 4);

    return {
      answer: sanitizeOutputText(answer),
      groundedFacts,
      generatedSuggestions,
      promptTokens,
      completionTokens,
      provider: 'deterministic-mock',
      model: 'edusphere-mock-v1',
      fallbackUsed: false,
    };
  }
}

const llmClient = new LLMProviderClient();

export class AIService {
  async chat(params: {
    userId: string;
    role: UserRole;
    tenantId: string;
    correlationId: string;
    conversationId?: string;
    courseId?: string;
    lessonId?: string;
    taskType: string;
    message: string;
    simulateOutage?: boolean;
  }): Promise<AIAssistantResponse> {
    if (!env.AI_ENABLED) {
      throw new AppError(503, 'AI_DISABLED', 'AI assistant is currently disabled via feature flag. All core LMS features remain fully operational.');
    }

    const safety = checkPromptSafety(params.message);
    if (!safety.safe) {
      await prisma.auditLog.create({
        data: {
          actorId: params.userId,
          action: 'AI_PROMPT_BLOCKED',
          resourceType: 'AI_ASSISTANT',
          correlationId: params.correlationId,
          detailsJson: { reason: safety.reason, taskType: params.taskType },
        },
      });
      throw new AppError(400, 'AI_SECURITY_BLOCKED', safety.reason!);
    }

    // Check role permission for instructor/author-only AI tasks
    if (params.taskType === 'DRAFT_COURSE_DESCRIPTION' && !['INSTRUCTOR', 'COURSE_AUTHOR', 'ADMINISTRATOR'].includes(params.role)) {
      throw new AppError(403, 'FORBIDDEN', 'Only instructors, course authors, or administrators can draft course descriptions');
    }

    const start = Date.now();
    const citations = await ragService.retrieveAuthorizedChunks({
      userId: params.userId,
      role: params.role,
      tenantId: params.tenantId,
      query: params.message,
      courseId: params.courseId,
      topK: 4,
    });

    let llmRes: LLMResult;
    try {
      llmRes = await llmClient.complete({
        taskType: params.taskType,
        message: params.message,
        citations,
        simulateOutage: params.simulateOutage,
      });
    } catch {
      // Graceful degradation fallback
      llmRes = {
        answer: citations.length
          ? `The AI model provider is temporarily unavailable. Here is the most relevant verified excerpt from your authorized course content ("${citations[0].title}"):\n\n${citations[0].excerpt}`
          : 'The AI model provider is temporarily unavailable. Core EduSphere courses, assessments, and progress tracking continue working normally.',
        groundedFacts: citations.map((c) => `${c.title}: ${c.excerpt.slice(0, 140)}`),
        generatedSuggestions: ['Retry AI assistance in a few moments or consult the lesson materials directly.'],
        promptTokens: 0,
        completionTokens: 0,
        provider: 'graceful-fallback',
        model: 'none',
        fallbackUsed: true,
      };
    }

    const latencyMs = Date.now() - start;
    const totalTokens = llmRes.promptTokens + llmRes.completionTokens;
    const estimatedCostUsd = Number(((totalTokens / 1000) * 0.0005).toFixed(6));

    // Persist conversation & messages
    let conversationId = params.conversationId;
    if (conversationId) {
      const existing = await prisma.aIConversation.findUnique({ where: { id: conversationId } });
      if (!existing || existing.userId !== params.userId) {
        throw new AppError(403, 'FORBIDDEN', 'You cannot access another user conversation');
      }
    } else {
      const conv = await prisma.aIConversation.create({
        data: {
          userId: params.userId,
          courseId: params.courseId,
          title: params.message.slice(0, 80),
        },
      });
      conversationId = conv.id;
    }

    await prisma.aIMessage.create({
      data: {
        conversationId,
        role: 'user',
        content: params.message,
        metadataJson: { taskType: params.taskType },
      },
    });

    const assistantMsg = await prisma.aIMessage.create({
      data: {
        conversationId,
        role: 'assistant',
        content: llmRes.answer,
        citationsJson: citations as unknown as object,
        metadataJson: {
          groundedFacts: llmRes.groundedFacts,
          generatedSuggestions: llmRes.generatedSuggestions,
          provider: llmRes.provider,
          model: llmRes.model,
          fallbackUsed: llmRes.fallbackUsed,
          promptVersion: env.AI_PROMPT_VERSION,
        },
      },
    });

    await prisma.aIUsageRecord.create({
      data: {
        userId: params.userId,
        correlationId: params.correlationId,
        feature: params.taskType,
        provider: llmRes.provider,
        model: llmRes.model,
        promptVersion: env.AI_PROMPT_VERSION,
        promptTokens: llmRes.promptTokens,
        completionTokens: llmRes.completionTokens,
        totalTokens,
        estimatedCostUsd,
        latencyMs,
        fallbackUsed: llmRes.fallbackUsed,
        success: !llmRes.fallbackUsed,
      },
    });

    return {
      conversationId,
      messageId: assistantMsg.id,
      answer: llmRes.answer,
      groundedFacts: llmRes.groundedFacts,
      generatedSuggestions: llmRes.generatedSuggestions,
      citations,
      promptVersion: env.AI_PROMPT_VERSION,
      model: llmRes.model,
      provider: llmRes.provider,
      fallbackUsed: llmRes.fallbackUsed,
      latencyMs,
      usage: {
        promptTokens: llmRes.promptTokens,
        completionTokens: llmRes.completionTokens,
        totalTokens,
        estimatedCostUsd,
      },
    };
  }

  async listConversations(userId: string) {
    return prisma.aIConversation.findMany({
      where: { userId },
      orderBy: { updatedAt: 'desc' },
      take: 20,
      include: {
        messages: { orderBy: { createdAt: 'asc' }, take: 30 },
      },
    });
  }

  async submitMessageFeedback(userId: string, messageId: string, rating: 1 | -1, note?: string) {
    const msg = await prisma.aIMessage.findUnique({
      where: { id: messageId },
      include: { conversation: true },
    });
    if (!msg || msg.conversation.userId !== userId) {
      throw new AppError(404, 'MESSAGE_NOT_FOUND', 'AI message not found');
    }
    return prisma.aIMessage.update({
      where: { id: messageId },
      data: { feedbackRating: rating, feedbackNote: note },
    });
  }
}

export const aiService = new AIService();
