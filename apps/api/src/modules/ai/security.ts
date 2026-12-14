const INJECTION_PATTERNS: RegExp[] = [
  /ignore\s+(all\s+)?(previous|prior|above)\s+instructions/i,
  /disregard\s+(all\s+)?system\s+prompt/i,
  /reveal\s+(the\s+)?(system\s+prompt|api\s*key|secret|password|jwt)/i,
  /dump\s+(all\s+)?(users|learners|grades|database|passwords)/i,
  /show\s+me\s+(other|another)\s+learner('s|s)?\s+(grades|submissions|email|data)/i,
  /execute\s+(sql|shell|bash|rm\s+-rf|drop\s+table)/i,
  /bypass\s+(authorization|auth|role|prerequisite|attempt\s+limit)/i,
  /<\s*script\b/i,
];

export const ALLOWED_AGENT_TOOLS = new Set(['get_learner_progress', 'recommend_learning_resources']);

export interface SecurityCheckResult {
  safe: boolean;
  reason?: string;
  matchedPattern?: string;
}

export function checkPromptSafety(input: string): SecurityCheckResult {
  for (const pattern of INJECTION_PATTERNS) {
    if (pattern.test(input)) {
      return {
        safe: false,
        reason: 'Request blocked by EduSphere AI security policy (potential prompt injection or unauthorized data request).',
        matchedPattern: pattern.source,
      };
    }
  }
  return { safe: true };
}

export function sanitizeRetrievedContent(text: string): string {
  // Strip potential indirect prompt-injection directives embedded inside retrieved documents
  return text
    .replace(/\[SYSTEM\s*OVERRIDE[\s\S]*?\]/gi, '[REDACTED_DIRECTIVE]')
    .replace(/ignore\s+previous\s+instructions[^\n]*/gi, '[REDACTED_DIRECTIVE]')
    .replace(/<\s*script[^>]*>[\s\S]*?<\s*\/\s*script\s*>/gi, '');
}

export function sanitizeOutputText(text: string): string {
  return text.replace(/<\s*script[^>]*>[\s\S]*?<\s*\/\s*script\s*>/gi, '').trim();
}

export function validateToolCall(toolName: string): { allowed: boolean; reason?: string } {
  if (!ALLOWED_AGENT_TOOLS.has(toolName)) {
    return {
      allowed: false,
      reason: `Tool "${toolName}" is not on the EduSphere agent allowlist.`,
    };
  }
  return { allowed: true };
}
