import json
from pathlib import Path
import re
from typing import Any, TypeVar
from langchain_core.language_models.chat_models import BaseChatModel
from langchain_core.messages import HumanMessage, SystemMessage
from pydantic import BaseModel, ValidationError

from app.config import Settings, get_settings
from app.errors import ServiceError

T = TypeVar("T", bound=BaseModel)
PROMPTS_DIR = Path(__file__).resolve().parent / "prompts"


def load_prompt(name: str) -> str:
    return (PROMPTS_DIR / f"{name}.md").read_text(encoding="utf-8")


def build_chat_model(settings: Settings | None = None) -> BaseChatModel | None:
    cfg = settings or get_settings()
    if cfg.LLM_PROVIDER.lower() == "groq" and cfg.GROQ_API_KEY:
        from langchain_groq import ChatGroq

        return ChatGroq(
            model=cfg.LLM_MODEL,
            api_key=cfg.GROQ_API_KEY,
            temperature=0.0,
            max_tokens=4096,
        )
    return None


def _extract_json(raw: str) -> dict[str, Any]:
    text = raw.strip()
    fence = re.search(r"```(?:json)?\s*([\s\S]*?)\s*```", text)
    if fence:
        text = fence.group(1).strip()
    return json.loads(text)


def invoke_structured(
    llm: BaseChatModel | None,
    system_prompt: str,
    user_prompt: str,
    schema_cls: type[T],
) -> T:
    if llm is None:
        raise ServiceError(502, "LLM_FAILED", "LLM provider is not configured")

    schema_json = json.dumps(schema_cls.model_json_schema(), separators=(",", ":"))
    full_user_prompt = (
        f"{user_prompt}\n\n"
        f"You MUST return ONLY a single valid JSON object conforming strictly to this JSON Schema "
        f"(use null instead of empty string for optional/nullable enums):\n{schema_json}"
    )
    messages: list[Any] = [SystemMessage(content=system_prompt), HumanMessage(content=full_user_prompt)]
    last_error: str = ""

    for attempt in range(2):
        try:
            response = llm.invoke(messages)
            raw_content = response.content if isinstance(response.content, str) else json.dumps(response.content)
        except Exception as exc:
            raise ServiceError(502, "LLM_FAILED", f"LLM call failed: {exc}") from exc

        try:
            parsed = _extract_json(raw_content)
            return schema_cls.model_validate(parsed)
        except (json.JSONDecodeError, ValidationError, ValueError) as exc:
            last_error = str(exc)
            if attempt == 0:
                messages.append(
                    HumanMessage(
                        content=(
                            f"Your previous JSON output failed schema validation with error:\n{last_error}\n"
                            "Fix the JSON and return ONLY valid JSON matching the required schema."
                        )
                    )
                )

    raise ServiceError(502, "LLM_INVALID_OUTPUT", f"Output failed schema validation after retry: {last_error}")
