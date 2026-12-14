import time
from fastapi import FastAPI, Request
from fastapi.middleware.cors import CORSMiddleware
from app.api.routes import router
from app.core.config import settings
from app.core.logging import logger

app = FastAPI(
    title="EduSphere Analytics, Grading & AI Service",
    version="1.0.0",
    description="Separately deployable FastAPI service for deterministic grading, CSV ingestion, explainable cohort analytics, Python knowledge pipelines, grounded Q&A, and MCP-compatible agent tools.",
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


@app.middleware("http")
async def request_timing_middleware(request: Request, call_next):
    start = time.perf_counter()
    response = await call_next(request)
    elapsed_ms = round((time.perf_counter() - start) * 1000, 2)
    response.headers["x-process-time-ms"] = str(elapsed_ms)
    logger.info(
        f"{request.method} {request.url.path} -> {response.status_code} ({elapsed_ms}ms)",
    )
    return response


@app.get("/health")
async def health():
    return {"status": "ok", "service": "edusphere-analytics-service", "ai_enabled": settings.ai_enabled}


@app.get("/ready")
async def ready():
    return {"status": "ready", "provider": settings.ai_provider, "prompt_version": settings.ai_prompt_version}


app.include_router(router)
