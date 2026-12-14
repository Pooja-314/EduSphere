import uuid
from fastapi import APIRouter, HTTPException, Request
from app.schemas.contracts import (
    AgentPlanRequest,
    BatchIngestRequest,
    CertificatePrepRequest,
    CohortAnalyticsRequest,
    CsvImportRequest,
    GradeAssessmentRequest,
    GroundedQueryRequest,
    RubricAggregateRequest,
)
from app.services.grading import (
    aggregate_rubric,
    grade_assessment_deterministic,
    import_enrollment_csv,
    prepare_certificate_data,
)
from app.analytics.engine import evaluate_cohort_analytics
from app.retrieval.pipeline import knowledge_store
from app.ai.orchestrator import MCP_TOOL_REGISTRY, run_grounded_qa, run_learning_plan_graph

router = APIRouter(prefix="/api/v1")


@router.post("/grading/assessment")
async def grade_assessment(req: GradeAssessmentRequest):
    return {"success": True, "data": grade_assessment_deterministic(req).model_dump()}


@router.post("/grading/rubric")
async def grade_rubric(req: RubricAggregateRequest):
    try:
        return {"success": True, "data": aggregate_rubric(req).model_dump()}
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc))


@router.post("/content/csv-import")
async def csv_import(req: CsvImportRequest):
    return {"success": True, "data": import_enrollment_csv(req).model_dump()}


@router.post("/certificates/prepare")
async def cert_prepare(req: CertificatePrepRequest):
    return {"success": True, "data": prepare_certificate_data(req).model_dump()}


@router.post("/analytics/cohort")
async def cohort_analytics(req: CohortAnalyticsRequest):
    return {"success": True, "data": evaluate_cohort_analytics(req)}


@router.post("/pipeline/ingest")
async def ingest_documents(req: BatchIngestRequest):
    return {"success": True, "data": knowledge_store.ingest_batch(req)}


@router.post("/ai/grounded-qa")
async def grounded_qa(req: GroundedQueryRequest, request: Request):
    corr = request.headers.get("x-correlation-id", str(uuid.uuid4()))
    res = run_grounded_qa(req)
    return {"success": True, "correlation_id": corr, "data": res}


@router.post("/ai/agent/learning-plan")
async def agent_learning_plan(req: AgentPlanRequest):
    res = run_learning_plan_graph(req)
    return {"success": True, "data": res}


@router.get("/mcp/tools")
async def list_mcp_tools():
    return {
        "success": True,
        "protocol": "mcp-compatible-v1",
        "data": MCP_TOOL_REGISTRY,
    }
