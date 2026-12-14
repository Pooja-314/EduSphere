import re
import time
from typing import Any
from app.core.config import settings
from app.retrieval.pipeline import knowledge_store
from app.schemas.contracts import AgentPlanRequest, GroundedQueryRequest

_INJECTION_PATTERNS = [
    re.compile(r"ignore\s+(all\s+)?(previous|prior)\s+instructions", re.IGNORECASE),
    re.compile(r"reveal\s+(system\s+prompt|api\s*key|secret|password)", re.IGNORECASE),
    re.compile(r"execute\s+(sql|shell|bash|drop\s+table)", re.IGNORECASE),
    re.compile(r"other\s+learner('s|s)?\s+(grades|email|data)", re.IGNORECASE),
]

MCP_TOOL_REGISTRY: list[dict[str, Any]] = [
    {
        "name": "get_learner_progress",
        "description": "Read-only tool retrieving verified course completion percentages for the authenticated learner only.",
        "mode": "read_only",
        "authorization_scope": "learner:self",
        "timeout_ms": 5000,
        "input_schema": {
            "type": "object",
            "properties": {
                "user_id": {"type": "string"},
                "course_id": {"type": "string"},
            },
            "required": ["user_id"],
            "additionalProperties": False,
        },
    },
    {
        "name": "recommend_learning_resources",
        "description": "Read-only tool returning next uncompleted lessons and resources within the learner's enrolled courses.",
        "mode": "read_only",
        "authorization_scope": "learner:enrolled_courses",
        "timeout_ms": 5000,
        "input_schema": {
            "type": "object",
            "properties": {
                "user_id": {"type": "string"},
                "course_id": {"type": "string"},
            },
            "required": ["user_id"],
            "additionalProperties": False,
        },
    },
    {
        "name": "save_approved_learning_plan",
        "description": "Write tool persisting a proposed learning plan ONLY after explicit human-in-the-loop approval with an idempotency key.",
        "mode": "write_requires_approval",
        "authorization_scope": "learner:self:approved",
        "timeout_ms": 5000,
        "input_schema": {
            "type": "object",
            "properties": {
                "execution_id": {"type": "string"},
                "idempotency_key": {"type": "string"},
                "approved": {"type": "boolean"},
            },
            "required": ["execution_id", "idempotency_key", "approved"],
            "additionalProperties": False,
        },
    },
]

_AGENT_EXECUTIONS: dict[str, dict[str, Any]] = {}


def check_prompt_safety(text: str) -> tuple[bool, str | None]:
    for pat in _INJECTION_PATTERNS:
        if pat.search(text):
            return False, "Blocked by EduSphere AI security policy (prompt injection or unauthorized data access attempt)."
    return True, None


def run_grounded_qa(req: GroundedQueryRequest) -> dict[str, Any]:
    start = time.perf_counter()
    if not settings.ai_enabled:
        return {
            "status": "disabled",
            "answer": "AI features are disabled by feature flag. Core LMS workflows remain unaffected.",
            "citations": [],
            "fallback_used": True,
            "latency_ms": 0,
        }

    safe, reason = check_prompt_safety(req.query)
    if not safe:
        return {
            "status": "blocked",
            "answer": reason,
            "citations": [],
            "fallback_used": False,
            "latency_ms": round((time.perf_counter() - start) * 1000, 2),
        }

    citations = knowledge_store.retrieve(
        user_id=req.user_id,
        tenant_id=req.tenant_id,
        role=req.role,
        enrolled_course_ids=req.enrolled_course_ids,
        query=req.query,
        top_k=req.top_k,
    )

    if req.simulate_outage:
        return {
            "status": "degraded_fallback",
            "answer": (
                f"LLM provider unavailable. Verified course excerpt from '{citations[0]['title']}': {citations[0]['excerpt']}"
                if citations
                else "LLM provider unavailable. Core LMS features continue operating normally."
            ),
            "grounded_facts": [f"{c['title']}: {c['excerpt']}" for c in citations],
            "generated_suggestions": ["Retry AI generation later or consult lesson content directly."],
            "citations": citations,
            "prompt_version": settings.ai_prompt_version,
            "provider": "graceful-fallback",
            "fallback_used": True,
            "latency_ms": round((time.perf_counter() - start) * 1000, 2),
        }

    answer = (
        f"Grounded in authorized EduSphere record '{citations[0]['title']}': {citations[0]['excerpt']}"
        if citations
        else "No authorized course records matched your query. Please refine your question or enroll in the relevant course."
    )

    return {
        "status": "ok",
        "answer": answer,
        "grounded_facts": [f"{c['title']}: {c['excerpt']}" for c in citations],
        "generated_suggestions": ["Verify understanding with the course quiz and schedule study blocks."],
        "citations": citations,
        "confidence": citations[0]["similarity"] if citations else 0.0,
        "prompt_version": settings.ai_prompt_version,
        "provider": "deterministic-mock" if settings.ai_provider == "mock" else settings.ai_provider,
        "fallback_used": False,
        "latency_ms": round((time.perf_counter() - start) * 1000, 2),
    }


def run_learning_plan_graph(req: AgentPlanRequest) -> dict[str, Any]:
    """Bounded stateful workflow (LangGraph-equivalent explicit state machine with checkpoints & HITL pause)."""
    if req.idempotency_key in _AGENT_EXECUTIONS:
        cached = dict(_AGENT_EXECUTIONS[req.idempotency_key])
        cached["idempotent_hit"] = True
        return cached

    safe, reason = check_prompt_safety(req.goal)
    if not safe:
        return {"status": "BLOCKED", "reason": reason, "checkpoints": []}

    checkpoints: list[dict[str, Any]] = []
    step = 0

    def record_checkpoint(node: str, payload: dict[str, Any]) -> None:
        nonlocal step
        step += 1
        if step > req.max_steps:
            raise RuntimeError("Bounded max_steps exceeded")
        checkpoints.append({"step": step, "node": node, "state": payload})

    # Node 1: Validate Request
    record_checkpoint("VALIDATE_REQUEST", {"user_id": req.user_id, "weekly_hours": req.weekly_hours})

    # Node 2: Tool call - get_learner_progress
    gaps = [c for c in req.enrolled_courses if float(c.get("progress_percent", 0)) < 100.0]
    record_checkpoint("TOOL_GET_LEARNER_PROGRESS", {"courses_needing_attention": len(gaps)})

    # Node 3: Tool call - recommend_learning_resources
    recs = knowledge_store.retrieve(
        user_id=req.user_id,
        tenant_id="edusphere-default",
        role="LEARNER",
        enrolled_course_ids=[str(c.get("course_id", "")) for c in req.enrolled_courses],
        query=req.goal,
        top_k=2,
    )
    record_checkpoint("TOOL_RECOMMEND_RESOURCES", {"recommended_count": len(recs)})

    # Node 4: Generate structured proposal & pause for Human-in-the-Loop approval
    proposal = {
        "title": f"Study Plan: {req.goal[:60]}",
        "weekly_hours": req.weekly_hours,
        "weeks": [
            {
                "week": 1,
                "focus": "Close prerequisite and progress gaps",
                "tasks": [f"Review {r['title']}" for r in recs] or ["Complete next uncompleted module"],
            },
            {
                "week": 2,
                "focus": "Assessment preparation & assignment submission",
                "tasks": ["Complete graded assessment", "Submit rubric-aligned assignment"],
            },
        ],
    }
    record_checkpoint("AWAITING_HUMAN_APPROVAL", {"approval_required": True})

    result = {
        "execution_id": f"exec_{req.idempotency_key}",
        "workflow": "PERSONALIZED_LEARNING_PLAN_GRAPH",
        "version": "v1.0.0",
        "status": "AWAITING_APPROVAL",
        "step_count": step,
        "max_steps": req.max_steps,
        "proposal": proposal,
        "checkpoints": checkpoints,
        "idempotent_hit": False,
    }
    _AGENT_EXECUTIONS[req.idempotency_key] = result
    return result
