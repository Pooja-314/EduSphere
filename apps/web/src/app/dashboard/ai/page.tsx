'use client';

import { useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { Bot, CheckCircle2, Send, ShieldCheck, Sparkles, ThumbsDown, ThumbsUp, XCircle } from 'lucide-react';
import { apiFetch, ApiClientError } from '@/lib/api';
import { SafeMarkdown } from '@/components/SafeMarkdown';
import type { AIAssistantResponse } from '@edusphere/shared-types';

interface AgentExecution {
  id: string;
  status: string;
  currentState: string;
  stepCount: number;
  maxSteps: number;
  outputJson?: {
    proposedPlan?: {
      title: string;
      weeklyHours: number;
      weeks: Array<{ week: number; focus: string; tasks: string[]; estimatedHours: number }>;
    };
  };
  checkpoints: Array<{ stepNumber: number; nodeName: string }>;
}

interface SavedPlan {
  id: string;
  title: string;
  goal: string;
  weeklyHours: number;
  createdAt: string;
}

export default function AIAssistantPage() {
  const queryClient = useQueryClient();
  const [taskType, setTaskType] = useState('COURSE_QA');
  const [message, setMessage] = useState('');
  const [history, setHistory] = useState<AIAssistantResponse[]>([]);
  const [chatError, setChatError] = useState<string | null>(null);

  const [goal, setGoal] = useState('Master Enterprise RAG retrieval security and pass the quiz');
  const [weeklyHours, setWeeklyHours] = useState(6);
  const [agentError, setAgentError] = useState<string | null>(null);

  const { data: agentData } = useQuery({
    queryKey: ['agent-plans'],
    queryFn: () => apiFetch<{ executions: AgentExecution[]; plans: SavedPlan[] }>('/ai/agent/learning-plans'),
  });

  const chatMutation = useMutation({
    mutationFn: () =>
      apiFetch<AIAssistantResponse>('/ai/chat', {
        method: 'POST',
        body: JSON.stringify({ taskType, message }),
      }),
    onSuccess: (res) => {
      setChatError(null);
      setHistory((prev) => [res, ...prev]);
      setMessage('');
    },
    onError: (err) => setChatError(err instanceof ApiClientError ? err.message : 'AI request failed'),
  });

  const feedbackMutation = useMutation({
    mutationFn: ({ messageId, rating }: { messageId: string; rating: 1 | -1 }) =>
      apiFetch(`/ai/messages/${messageId}/feedback`, {
        method: 'POST',
        body: JSON.stringify({ rating }),
      }),
  });

  const startAgentMutation = useMutation({
    mutationFn: () =>
      apiFetch<AgentExecution>('/ai/agent/learning-plan', {
        method: 'POST',
        body: JSON.stringify({
          goal,
          weeklyHours,
          idempotencyKey: `plan-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
        }),
      }),
    onSuccess: () => {
      setAgentError(null);
      queryClient.invalidateQueries({ queryKey: ['agent-plans'] });
    },
    onError: (err) => setAgentError(err instanceof ApiClientError ? err.message : 'Agent workflow failed'),
  });

  const decideMutation = useMutation({
    mutationFn: ({ executionId, decision }: { executionId: string; decision: 'APPROVE' | 'REJECT' }) =>
      apiFetch(`/ai/agent/executions/${executionId}/decide`, {
        method: 'POST',
        body: JSON.stringify({ decision }),
      }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['agent-plans'] }),
  });

  return (
    <div className="space-y-8">
      <div>
        <h1 className="text-2xl font-bold text-navy-900 flex items-center gap-2">
          <Sparkles className="h-6 w-6 text-brand-600" /> Grounded AI Assistant &amp; Learning Plan Agent
        </h1>
        <p className="mt-1 text-sm text-slate-600">
          Retrieval is strictly scoped to your authorized courses and records. Verified facts are separated from generated suggestions.
        </p>
      </div>

      {/* Contextual RAG Assistant */}
      <div className="card-surface p-6 space-y-4">
        <h2 className="text-lg font-bold text-navy-900">Contextual Learning Assistant (RAG)</h2>

        {chatError && <div className="rounded-lg bg-red-50 p-3 text-xs text-red-700">{chatError}</div>}

        <div className="grid gap-3 sm:grid-cols-3">
          <select value={taskType} onChange={(e) => setTaskType(e.target.value)} className="input-field">
            <option value="COURSE_QA">Course Q&amp;A (Grounded)</option>
            <option value="SUMMARIZE_LESSON">Summarize Lesson</option>
            <option value="PRACTICE_QUESTIONS">Generate Practice Questions</option>
            <option value="EXPLAIN_CONCEPT">Explain Course Concept</option>
            <option value="RECOMMEND_RESOURCES">Recommend Resources</option>
            <option value="LEARNING_SUGGESTIONS">Personalized Suggestions</option>
          </select>
          <input
            value={message}
            onChange={(e) => setMessage(e.target.value)}
            placeholder="Ask about pgvector authorization, agent checkpoints, or course lessons..."
            className="input-field sm:col-span-2"
          />
        </div>

        <div className="flex justify-end">
          <button
            type="button"
            disabled={chatMutation.isPending || message.trim().length < 2}
            onClick={() => chatMutation.mutate()}
            className="btn-primary"
          >
            <Send className="h-4 w-4" /> {chatMutation.isPending ? 'Retrieving & Generating...' : 'Send to Assistant'}
          </button>
        </div>

        {history.length > 0 && (
          <div className="space-y-4 pt-4 border-t border-slate-100">
            {history.map((item) => (
              <div key={item.messageId} className="rounded-xl border border-slate-200 bg-slate-50/60 p-5 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500">
                  <span className="inline-flex items-center gap-2">
                    <span
                      className={`rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${
                        item.provider === 'deterministic-mock'
                          ? 'bg-amber-100 text-amber-800'
                          : item.fallbackUsed
                            ? 'bg-red-100 text-red-800'
                            : 'bg-emerald-100 text-emerald-800'
                      }`}
                    >
                      {item.provider === 'deterministic-mock'
                        ? `Offline Deterministic Mock (${item.model})`
                        : item.fallbackUsed
                          ? 'Graceful Fallback (Verified Excerpts Only)'
                          : `Live Provider: ${item.provider} (${item.model})`}
                    </span>
                    <span>Prompt {item.promptVersion}</span>
                  </span>
                  <span>{item.latencyMs}ms · {item.usage.totalTokens} tokens</span>
                </div>
                <SafeMarkdown content={item.answer} />

                {item.generatedSuggestions && item.generatedSuggestions.length > 0 && (
                  <div className="rounded-lg bg-brand-50/40 p-3 border border-brand-200/70">
                    <div className="text-[11px] font-bold uppercase tracking-wider text-brand-800">
                      Generated Study Suggestions
                    </div>
                    <ul className="mt-1.5 list-disc pl-4 space-y-1 text-xs text-slate-700">
                      {item.generatedSuggestions.map((s, idx) => (
                        <li key={idx}>{s}</li>
                      ))}
                    </ul>
                  </div>
                )}

                {item.citations.length > 0 && (
                  <div className="rounded-lg bg-white p-3 border border-slate-200/80">
                    <div className="text-[11px] font-bold uppercase tracking-wider text-emerald-700 flex items-center gap-1">
                      <ShieldCheck className="h-3.5 w-3.5" /> Verified Course Sources ({item.citations.length})
                    </div>
                    <ul className="mt-1.5 space-y-1 text-xs text-slate-600">
                      {item.citations.map((c) => (
                        <li key={c.chunkId}>
                          <strong>{c.title}</strong> (similarity: {c.similarity}) — {c.excerpt.slice(0, 140)}
                          {c.excerpt.length > 140 ? '…' : ''}
                        </li>
                      ))}
                    </ul>
                  </div>
                )}

                <div className="flex items-center justify-between pt-2">
                  <span className="text-[11px] text-slate-400">Rate response helpfulness:</span>
                  <div className="flex gap-2">
                    <button
                      type="button"
                      onClick={() => feedbackMutation.mutate({ messageId: item.messageId, rating: 1 })}
                      className="rounded border border-slate-200 bg-white px-2.5 py-1 text-xs hover:bg-emerald-50"
                      aria-label="Helpful"
                    >
                      <ThumbsUp className="h-3.5 w-3.5 text-emerald-600" />
                    </button>
                    <button
                      type="button"
                      onClick={() => feedbackMutation.mutate({ messageId: item.messageId, rating: -1 })}
                      className="rounded border border-slate-200 bg-white px-2.5 py-1 text-xs hover:bg-red-50"
                      aria-label="Not helpful"
                    >
                      <ThumbsDown className="h-3.5 w-3.5 text-red-500" />
                    </button>
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Bounded Stateful Agentic Workflow */}
      <div className="card-surface p-6 space-y-5">
        <div>
          <h2 className="text-lg font-bold text-navy-900 flex items-center gap-2">
            <Bot className="h-5 w-5 text-brand-700" /> Personalized Learning Plan Agent (Human-in-the-Loop)
          </h2>
          <p className="mt-1 text-xs text-slate-600">
            Executes a bounded state graph using allowlisted tools (<code>get_learner_progress</code>,{' '}
            <code>recommend_learning_resources</code>), persists checkpoints, and pauses for your explicit approval before saving.
          </p>
        </div>

        {agentError && <div className="rounded-lg bg-red-50 p-3 text-xs text-red-700">{agentError}</div>}

        <div className="grid gap-3 sm:grid-cols-4">
          <input
            value={goal}
            onChange={(e) => setGoal(e.target.value)}
            className="input-field sm:col-span-3"
            placeholder="Describe your learning objective..."
          />
          <input
            type="number"
            min={1}
            max={40}
            value={weeklyHours}
            onChange={(e) => setWeeklyHours(Number(e.target.value))}
            className="input-field"
            aria-label="Weekly study hours"
          />
        </div>

        <button
          type="button"
          disabled={startAgentMutation.isPending}
          onClick={() => startAgentMutation.mutate()}
          className="btn-primary"
        >
          <Sparkles className="h-4 w-4" /> {startAgentMutation.isPending ? 'Running Bounded Agent...' : 'Generate Proposed Study Plan'}
        </button>

        {/* Agent Executions awaiting approval or completed */}
        {agentData && agentData.executions.length > 0 && (
          <div className="space-y-4 pt-4 border-t border-slate-100">
            {agentData.executions.slice(0, 3).map((exec) => (
              <div key={exec.id} className="rounded-xl border border-slate-200 p-4 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-xs font-bold uppercase tracking-wider text-navy-900">
                    State: {exec.currentState} ({exec.stepCount}/{exec.maxSteps} steps)
                  </span>
                  <span
                    className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${
                      exec.status === 'COMPLETED'
                        ? 'bg-emerald-50 text-emerald-700'
                        : exec.status === 'AWAITING_APPROVAL'
                          ? 'bg-amber-50 text-amber-800'
                          : 'bg-slate-100 text-slate-600'
                    }`}
                  >
                    {exec.status}
                  </span>
                </div>

                {/* Checkpoints */}
                <div className="flex flex-wrap gap-1.5">
                  {exec.checkpoints.map((cp) => (
                    <span key={cp.stepNumber} className="rounded bg-slate-100 px-2 py-0.5 text-[11px] font-mono text-slate-600">
                      {cp.stepNumber}. {cp.nodeName}
                    </span>
                  ))}
                </div>

                {exec.outputJson?.proposedPlan && (
                  <div className="rounded-lg bg-slate-50 p-3 text-xs space-y-2">
                    <div className="font-bold text-navy-900">{exec.outputJson.proposedPlan.title}</div>
                    {exec.outputJson.proposedPlan.weeks.map((w) => (
                      <div key={w.week}>
                        <strong>Week {w.week} ({w.focus}):</strong> {w.tasks.join(' · ')}
                      </div>
                    ))}
                  </div>
                )}

                {exec.status === 'AWAITING_APPROVAL' && (
                  <div className="flex gap-2 pt-1">
                    <button
                      type="button"
                      onClick={() => decideMutation.mutate({ executionId: exec.id, decision: 'APPROVE' })}
                      className="btn-primary !py-1.5 !px-3 text-xs"
                    >
                      <CheckCircle2 className="h-3.5 w-3.5" /> Approve &amp; Save Plan
                    </button>
                    <button
                      type="button"
                      onClick={() => decideMutation.mutate({ executionId: exec.id, decision: 'REJECT' })}
                      className="btn-secondary !py-1.5 !px-3 text-xs text-red-700"
                    >
                      <XCircle className="h-3.5 w-3.5" /> Reject Proposal
                    </button>
                  </div>
                )}
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
