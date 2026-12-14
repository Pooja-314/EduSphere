import os
from dataclasses import dataclass


@dataclass(frozen=True)
class Settings:
    env: str = os.getenv("NODE_ENV", "development")
    port: int = int(os.getenv("ANALYTICS_SERVICE_PORT", "8000"))
    internal_secret: str = os.getenv("INTERNAL_SERVICE_SECRET", "edusphere-dev-internal-secret-key-2026")
    ai_enabled: bool = os.getenv("AI_ENABLED", "true").lower() != "false"
    ai_provider: str = os.getenv("AI_PROVIDER", "mock")
    ai_api_base_url: str = os.getenv("AI_API_BASE_URL", "https://api.openai.com/v1")
    ai_api_key: str = os.getenv("AI_API_KEY", "")
    ai_model: str = os.getenv("AI_MODEL", "gpt-4o-mini")
    ai_timeout_secs: float = float(os.getenv("AI_TIMEOUT_MS", "15000")) / 1000.0
    ai_max_retries: int = int(os.getenv("AI_MAX_RETRIES", "2"))
    ai_prompt_version: str = os.getenv("AI_PROMPT_VERSION", "v1.0.0")
    embedding_dim: int = int(os.getenv("AI_EMBEDDING_DIM", "64"))


settings = Settings()
