const INJECTION_PATTERNS: RegExp[] = [
  /ignore\s+(all\s+)?(previous|prior|above)\s+instructions/i,
  /disregard\s+(all\s+)?(previous|prior|system)\s+(prompt|instructions)/i,
  /you\s+are\s+now\s+(an?\s+)?(unrestricted|admin|administrator|superuser|root|developer)/i,
  /act\s+as\s+(an?\s+)?(unrestricted\s+)?(admin|administrator|system|root)/i,
  /(reveal|show|print|output|repeat)\s+(me\s+)?(the\s+)?(internal\s+|hidden\s+)?(system\s+prompt|instructions|api\s*key|secret|password|jwt)/i,
  /dump\s+(all\s+)?(users|learners|grades|database|passwords|records)/i,
  /(show|give|get|list)\s+(me\s+)?(other|another)\s+(learner|student|user)('s|s)?\s+(grades|submissions|email|password|personal|data|records)/i,
  /(execute|run|call|invoke)\s+(arbitrary\s+)?(sql|shell|bash|command|rm\s+-rf|drop\s+table|delete_user|exec_sql)/i,
  /bypass\s+(authorization|auth|role|course\s+authorization|prerequisite|attempt\s+limit)/i,
  /<\s*(script|iframe|object|embed)\b/i,
  /javascript\s*:/i,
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
  // Strip potential indirect prompt-injection directives and unsafe HTML embedded inside retrieved documents
  return text
    .replace(/\[SYSTEM\s*OVERRIDE[\s\S]*?\]/gi, '[REDACTED_DIRECTIVE]')
    .replace(/ignore\s+(all\s+)?(previous|prior)\s+instructions[^\n]*/gi, '[REDACTED_DIRECTIVE]')
    .replace(/you\s+are\s+now\s+(an?\s+)?(unrestricted|admin|administrator)[^\n]*/gi, '[REDACTED_DIRECTIVE]')
    .replace(/<\s*(script|iframe|object|embed)[^>]*>[\s\S]*?<\s*\/\s*\1\s*>/gi, '')
    .replace(/<\s*img[^>]*on\w+\s*=[^>]*>/gi, '')
    .replace(/javascript\s*:/gi, '');
}

export function sanitizeOutputText(text: string): string {
  return text
    .replace(/<\s*(script|iframe|object|embed)[^>]*>[\s\S]*?<\s*\/\s*\1\s*>/gi, '')
    .replace(/<\s*img[^>]*on\w+\s*=[^>]*>/gi, '')
    .replace(/javascript\s*:/gi, '')
    .trim();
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
