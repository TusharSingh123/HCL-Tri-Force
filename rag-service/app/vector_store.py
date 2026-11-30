import os
import uuid
from typing import Any
from langchain_core.documents import Document
from langchain_core.embeddings import Embeddings
from langchain_qdrant import QdrantVectorStore
from qdrant_client import QdrantClient
from qdrant_client.models import Distance, FieldCondition, Filter, MatchValue, PayloadSchemaType, VectorParams

from app.config import Settings, get_settings
from app.errors import ServiceError

COLLECTION_NAME = "policies"


class PolicyVectorStore:
    """Qdrant-backed vector store accessed through LangChain."""

    def __init__(
        self,
        settings: Settings | None = None,
        client: QdrantClient | None = None,
        embeddings: Embeddings | None = None,
    ):
        self.settings = settings or get_settings()
        if client is not None:
            self.client = client
        elif self.settings.QDRANT_URL:
            self.client = QdrantClient(
                url=self.settings.QDRANT_URL,
                api_key=self.settings.QDRANT_API_KEY or None,
                timeout=30,
                check_compatibility=False,
            )
        else:
            os.makedirs(self.settings.QDRANT_PATH, exist_ok=True)
            self.client = QdrantClient(path=self.settings.QDRANT_PATH)
        self._embeddings = embeddings

    @property
    def embeddings(self) -> Embeddings:
        if self._embeddings is None:
            from langchain_huggingface import HuggingFaceEmbeddings

            self._embeddings = HuggingFaceEmbeddings(model_name=self.settings.EMBEDDING_MODEL)
        return self._embeddings

    def _ensure_collection(self) -> None:
        if not self.client.collection_exists(COLLECTION_NAME):
            dim = len(self.embeddings.embed_query("dimension check"))
            self.client.create_collection(
                collection_name=COLLECTION_NAME,
                vectors_config=VectorParams(size=dim, distance=Distance.COSINE),
            )
            if self.settings.QDRANT_URL:
                # Qdrant Cloud requires payload indexes for filtered search/delete/scroll.
                self.client.create_payload_index(
                    collection_name=COLLECTION_NAME,
                    field_name="metadata.policyId",
                    field_schema=PayloadSchemaType.KEYWORD,
                )
                self.client.create_payload_index(
                    collection_name=COLLECTION_NAME,
                    field_name="metadata.policyVersion",
                    field_schema=PayloadSchemaType.INTEGER,
                )

    def _store(self) -> QdrantVectorStore:
        self._ensure_collection()
        return QdrantVectorStore(
            client=self.client,
            collection_name=COLLECTION_NAME,
            embedding=self.embeddings,
        )

    def health_check(self) -> str:
        try:
            self.client.get_collections()
            return "up"
        except Exception:
            return "down"

    def upsert_policy_chunks(self, policy_id: str, policy_version: int, docs: list[Document]) -> int:
        if not docs:
            return 0
        self._ensure_collection()
        self.client.delete(
            collection_name=COLLECTION_NAME,
            points_selector=Filter(
                must=[
                    FieldCondition(key="metadata.policyId", match=MatchValue(value=policy_id)),
                    FieldCondition(key="metadata.policyVersion", match=MatchValue(value=policy_version)),
                ]
            ),
        )
        point_ids = [str(uuid.uuid5(uuid.NAMESPACE_DNS, doc.metadata["chunkId"])) for doc in docs]
        self._store().add_documents(documents=docs, ids=point_ids)
        return len(docs)

    def delete_policy(self, policy_id: str) -> int:
        if not self.client.collection_exists(COLLECTION_NAME):
            return 0
        flt = Filter(must=[FieldCondition(key="metadata.policyId", match=MatchValue(value=policy_id))])
        count_res = self.client.count(collection_name=COLLECTION_NAME, count_filter=flt, exact=True)
        removed = int(count_res.count)
        if removed > 0:
            self.client.delete(collection_name=COLLECTION_NAME, points_selector=flt)
        return removed

    def get_policy_chunks(self, policy_id: str, policy_version: int) -> list[dict[str, Any]]:
        if not self.client.collection_exists(COLLECTION_NAME):
            raise ServiceError(404, "POLICY_NOT_FOUND", f"No vectors for policy {policy_id} v{policy_version}")
        flt = Filter(
            must=[
                FieldCondition(key="metadata.policyId", match=MatchValue(value=policy_id)),
                FieldCondition(key="metadata.policyVersion", match=MatchValue(value=policy_version)),
            ]
        )
        points, _ = self.client.scroll(
            collection_name=COLLECTION_NAME,
            scroll_filter=flt,
            limit=500,
            with_payload=True,
            with_vectors=False,
        )
        if not points:
            raise ServiceError(404, "POLICY_NOT_FOUND", f"No vectors for policy {policy_id} v{policy_version}")

        chunks = []
        for pt in points:
            payload = pt.payload or {}
            meta = payload.get("metadata") or {}
            chunks.append(
                {
                    "chunkId": meta.get("chunkId", ""),
                    "text": payload.get("page_content", ""),
                    "page": meta.get("page"),
                    "section": meta.get("section"),
                    "title": meta.get("title", ""),
                    "policyId": meta.get("policyId", policy_id),
                    "policyVersion": meta.get("policyVersion", policy_version),
                    "chunkIndex": meta.get("chunkIndex", 0),
                }
            )
        chunks.sort(key=lambda c: c["chunkIndex"])
        return chunks

    def search(
        self,
        query: str,
        policy_scope: list[dict[str, Any]] | None = None,
        top_k: int = 6,
    ) -> list[dict[str, Any]]:
        if not self.client.collection_exists(COLLECTION_NAME):
            return []
        qdrant_filter = None
        if policy_scope:
            should_clauses = [
                Filter(
                    must=[
                        FieldCondition(key="metadata.policyId", match=MatchValue(value=item["policyId"])),
                        FieldCondition(key="metadata.policyVersion", match=MatchValue(value=item["policyVersion"])),
                    ]
                )
                for item in policy_scope
            ]
            qdrant_filter = Filter(should=should_clauses)

        pairs = self._store().similarity_search_with_score(query=query, k=top_k, filter=qdrant_filter)
        results = []
        for doc, score in pairs:
            meta = doc.metadata or {}
            results.append(
                {
                    "chunkId": meta.get("chunkId", ""),
                    "score": round(float(score), 4),
                    "text": doc.page_content,
                    "page": meta.get("page"),
                    "section": meta.get("section"),
                    "title": meta.get("title", ""),
                    "policyId": meta.get("policyId", ""),
                    "policyVersion": meta.get("policyVersion", 1),
                }
            )
        return results
