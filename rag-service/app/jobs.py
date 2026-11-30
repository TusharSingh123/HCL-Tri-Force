import json
import os
import sqlite3
import uuid
from typing import Any
import httpx
from app.config import get_settings


class JobStore:
    """Lightweight SQLite job table for async ingest and workflow_generate jobs."""

    def __init__(self, db_path: str):
        self.db_path = db_path
        if db_path != ":memory:":
            os.makedirs(os.path.dirname(db_path) or ".", exist_ok=True)
        self._conn = sqlite3.connect(db_path, check_same_thread=False)
        self._conn.row_factory = sqlite3.Row
        self._conn.execute(
            """
            CREATE TABLE IF NOT EXISTS jobs (
                job_id TEXT PRIMARY KEY,
                type TEXT NOT NULL,
                status TEXT NOT NULL,
                progress INTEGER NOT NULL,
                result_json TEXT,
                error_json TEXT
            )
            """
        )
        self._conn.commit()

    def create(self, job_type: str) -> str:
        job_id = f"job_{uuid.uuid4().hex[:16]}"
        self._conn.execute(
            "INSERT INTO jobs (job_id, type, status, progress, result_json, error_json) VALUES (?, ?, 'queued', 0, NULL, NULL)",
            (job_id, job_type),
        )
        self._conn.commit()
        return job_id

    def update(
        self,
        job_id: str,
        status: str,
        progress: int,
        result: dict[str, Any] | None = None,
        error: dict[str, Any] | None = None,
    ) -> None:
        self._conn.execute(
            "UPDATE jobs SET status = ?, progress = ?, result_json = ?, error_json = ? WHERE job_id = ?",
            (
                status,
                progress,
                json.dumps(result) if result is not None else None,
                json.dumps(error) if error is not None else None,
                job_id,
            ),
        )
        self._conn.commit()

    def get(self, job_id: str) -> dict[str, Any] | None:
        row = self._conn.execute("SELECT * FROM jobs WHERE job_id = ?", (job_id,)).fetchone()
        if not row:
            return None
        return {
            "jobId": row["job_id"],
            "type": row["type"],
            "status": row["status"],
            "progress": row["progress"],
            "result": json.loads(row["result_json"]) if row["result_json"] else None,
            "error": json.loads(row["error_json"]) if row["error_json"] else None,
        }


async def send_callback(
    job_id: str,
    job_type: str,
    policy_id: str,
    policy_version: int,
    status: str,
    result: dict[str, Any] | None = None,
    error: dict[str, Any] | None = None,
) -> None:
    settings = get_settings()
    if not settings.BACKEND_CALLBACK_URL:
        return
    payload = {
        "jobId": job_id,
        "type": job_type,
        "policyId": policy_id,
        "policyVersion": policy_version,
        "status": status,
        "result": result,
        "error": error,
    }
    try:
        async with httpx.AsyncClient(timeout=10.0) as client:
            await client.post(
                settings.BACKEND_CALLBACK_URL,
                json=payload,
                headers={"X-Service-Key": settings.SERVICE_API_KEY},
            )
    except Exception:
        # Backend policyJobReconciler polls GET /v1/jobs/{jobId} if callback fails.
        pass
