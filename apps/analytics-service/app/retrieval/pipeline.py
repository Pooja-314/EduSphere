import hashlib
import math
import re
from dataclasses import dataclass
from typing import Any
from app.core.config import settings
from app.schemas.contracts import BatchIngestRequest, IngestDocumentInput


@dataclass
class IndexedChunk:
    chunk_id: str
    document_id: str
    tenant_id: str
    course_id: str | None
    owner_user_id: str | None
    title: str
    access_scope: str
    allowed_roles: list[str]
    is_revoked: bool
    content: str
    vector: list[float]


def normalize_text(text: str) -> str:
    cleaned = re.sub(r"<\s*script[^>]*>.*?<\s*/\s*script\s*>", "", text, flags=re.IGNORECASE | re.DOTALL)
    cleaned = re.sub(r"\[SYSTEM\s*OVERRIDE.*?\]", "[REDACTED_DIRECTIVE]", cleaned, flags=re.IGNORECASE | re.DOTALL)
    cleaned = re.sub(r"\s+", " ", cleaned).strip()
    return cleaned


def deterministic_embedding(text: str, dims: int = settings.embedding_dim) -> list[float]:
    vec = [0.0] * dims
    tokens = re.findall(r"[a-z0-9]+", text.lower())
    for tok in tokens:
        digest = hashlib.sha256(tok.encode("utf-8")).digest()
        for i in range(dims):
            b = digest[i % len(digest)]
            vec[i] += (b / 255.0) * 2.0 - 1.0
    norm = math.sqrt(sum(v * v for v in vec)) or 1.0
    return [round(v / norm, 6) for v in vec]


def cosine_similarity(a: list[float], b: list[float]) -> float:
    dot = sum(x * y for x, y in zip(a, b))
    na = math.sqrt(sum(x * x for x in a))
    nb = math.sqrt(sum(y * y for y in b))
    return round(dot / (na * nb), 4) if na > 0 and nb > 0 else 0.0


class KnowledgePipelineStore:
    def __init__(self) -> None:
        self._chunks: dict[str, IndexedChunk] = {}
        self._doc_hashes: dict[str, str] = {}

    def ingest_batch(self, req: BatchIngestRequest) -> dict[str, Any]:
        ingested_docs = 0
        skipped_duplicates = 0
        failed_docs: list[dict[str, str]] = []
        total_chunks = 0

        for doc in req.documents:
            norm = normalize_text(doc.content)
            if not norm:
                failed_docs.append({"document_id": doc.document_id, "reason": "Empty content after normalization"})
                continue

            content_hash = hashlib.sha256(f"{doc.title}|{norm}|{doc.is_revoked}".encode("utf-8")).hexdigest()
            if self._doc_hashes.get(doc.document_id) == content_hash:
                skipped_duplicates += 1
                continue

            # Remove previous chunks for re-indexing
            self._chunks = {k: v for k, v in self._chunks.items() if v.document_id != doc.document_id}

            # Overlap-aware chunking
            start = 0
            chunk_idx = 0
            while start < len(norm):
                end = min(len(norm), start + req.chunk_size)
                seg = norm[start:end].strip()
                if seg:
                    cid = f"{doc.document_id}:chunk:{chunk_idx}"
                    vec = deterministic_embedding(f"{doc.title} {seg}")
                    self._chunks[cid] = IndexedChunk(
                        chunk_id=cid,
                        document_id=doc.document_id,
                        tenant_id=doc.tenant_id,
                        course_id=doc.course_id,
                        owner_user_id=doc.owner_user_id,
                        title=doc.title,
                        access_scope=doc.access_scope,
                        allowed_roles=doc.allowed_roles,
                        is_revoked=doc.is_revoked,
                        content=seg,
                        vector=vec,
                    )
                    total_chunks += 1
                    chunk_idx += 1
                if end >= len(norm):
                    break
                start = max(start + 1, end - req.chunk_overlap)

            self._doc_hashes[doc.document_id] = content_hash
            ingested_docs += 1

        return {
            "ingested_documents": ingested_docs,
            "skipped_duplicates": skipped_duplicates,
            "failed_documents": failed_docs,
            "chunks_created": total_chunks,
            "total_indexed_chunks": len(self._chunks),
        }

    def retrieve(
        self,
        *,
        user_id: str,
        tenant_id: str,
        role: str,
        enrolled_course_ids: list[str],
        query: str,
        top_k: int = 3,
    ) -> list[dict[str, Any]]:
        q_vec = deterministic_embedding(query)
        is_admin = role == "ADMINISTRATOR"
        enrolled_set = set(enrolled_course_ids)
        scored: list[dict[str, Any]] = []

        for chunk in self._chunks.values():
            if chunk.tenant_id != tenant_id or chunk.is_revoked:
                continue
            if not is_admin:
                if role not in chunk.allowed_roles:
                    continue
                if chunk.access_scope == "ADMIN_ONLY":
                    continue
                if chunk.access_scope == "PRIVATE_USER" and chunk.owner_user_id != user_id:
                    continue
                if chunk.access_scope == "COURSE_ENROLLED" and chunk.course_id not in enrolled_set:
                    continue
                if chunk.access_scope == "INSTRUCTOR_ONLY" and role not in {"INSTRUCTOR", "COURSE_AUTHOR"}:
                    continue

            sim = cosine_similarity(q_vec, chunk.vector)
            scored.append(
                {
                    "document_id": chunk.document_id,
                    "chunk_id": chunk.chunk_id,
                    "course_id": chunk.course_id,
                    "title": chunk.title,
                    "excerpt": chunk.content[:300],
                    "similarity": sim,
                }
            )

        scored.sort(key=lambda x: x["similarity"], reverse=True)
        return scored[:top_k]


knowledge_store = KnowledgePipelineStore()

# Seed default sample corpus for immediate reproducibility
knowledge_store.ingest_batch(
    BatchIngestRequest(
        documents=[
            IngestDocumentInput(
                document_id="doc-rag-101",
                course_id="course-ai",
                title="Enterprise RAG & Groundedness",
                content="Enterprise RAG grounds LLM responses in PostgreSQL pgvector records with strict tenant, role, and enrollment access checks. Never expose another learner's private data.",
                access_scope="PUBLIC",
            ),
            IngestDocumentInput(
                document_id="doc-agent-201",
                course_id="course-ai",
                title="Bounded Agentic Workflows",
                content="Stateful agent workflows enforce max_steps bounds, allowlisted tools, checkpoint persistence, idempotency keys, and explicit human-in-the-loop approval before writing records.",
                access_scope="PUBLIC",
            ),
        ]
    )
)
