from functools import lru_cache
from pathlib import Path
from pydantic_settings import BaseSettings, SettingsConfigDict

ENV_FILE = Path(__file__).resolve().parents[1] / ".env"


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=ENV_FILE, env_file_encoding="utf-8", extra="ignore")

    SERVICE_API_KEY: str = ""
    BACKEND_CALLBACK_URL: str = "http://localhost:5000/internal/rag/callback"
    LLM_PROVIDER: str = "groq"
    LLM_MODEL: str = "openai/gpt-oss-120b"
    GROQ_API_KEY: str = ""
    EMBEDDING_MODEL: str = "all-MiniLM-L6-v2"
    QDRANT_PATH: str = "./qdrant_data"
    QDRANT_URL: str = ""
    QDRANT_API_KEY: str = ""
    JOBS_DB_PATH: str = "./qdrant_data/jobs.db"
    TOP_K: int = 6
    MIN_SIMILARITY: float = 0.35
    CONFIDENCE_THRESHOLD: float = 0.5
    MAX_UPLOAD_MB: int = 10
    USE_LOCAL_TRACKERS: bool = False


@lru_cache
def get_settings() -> Settings:
    return Settings()
