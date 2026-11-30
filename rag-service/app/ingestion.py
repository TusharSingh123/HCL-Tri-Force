from dataclasses import dataclass
from io import BytesIO
import re
import pymupdf
from docx import Document as DocxDocument
from langchain_core.documents import Document
from langchain_text_splitters import RecursiveCharacterTextSplitter

from app.errors import ServiceError

ALLOWED_EXTENSIONS = {"pdf", "docx", "txt", "md"}
MIN_EXTRACTED_CHARS = 200
# ~500-800 tokens target (~2200 chars), ~100-token overlap (~400 chars)
CHUNK_SIZE_CHARS = 2200
CHUNK_OVERLAP_CHARS = 400


@dataclass
class ParsedSection:
    text: str
    page: int | None
    section: str | None


def validate_file(filename: str, size_bytes: int, max_upload_mb: int) -> str:
    ext = filename.rsplit(".", 1)[-1].lower() if "." in filename else ""
    if ext not in ALLOWED_EXTENSIONS:
        raise ServiceError(415, "UNSUPPORTED_FILE_TYPE", f"Unsupported file extension: .{ext or 'unknown'}")
    if size_bytes > max_upload_mb * 1024 * 1024:
        raise ServiceError(413, "FILE_TOO_LARGE", f"File exceeds {max_upload_mb} MB limit")
    return ext


def parse_document(content: bytes, ext: str) -> tuple[list[ParsedSection], int]:
    sections: list[ParsedSection] = []
    page_count = 1

    if ext == "pdf":
        try:
            doc = pymupdf.open(stream=content, filetype="pdf")
        except Exception as exc:
            raise ServiceError(422, "PARSE_FAILED", f"Could not read PDF: {exc}") from exc
        page_count = max(len(doc), 1)
        for idx, page in enumerate(doc, start=1):
            text = page.get_text("text").strip()
            if text:
                sections.append(ParsedSection(text=text, page=idx, section=_first_heading(text)))
    elif ext == "docx":
        try:
            doc = DocxDocument(BytesIO(content))
        except Exception as exc:
            raise ServiceError(422, "PARSE_FAILED", f"Could not read DOCX: {exc}") from exc
        current_section: str | None = None
        buf: list[str] = []
        for para in doc.paragraphs:
            txt = para.text.strip()
            if not txt:
                continue
            style_name = (para.style.name or "").lower() if para.style else ""
            if style_name.startswith("heading"):
                if buf:
                    sections.append(ParsedSection(text="\n".join(buf), page=None, section=current_section))
                    buf = []
                current_section = txt
            buf.append(txt)
        for table in doc.tables:
            for row in table.rows:
                row_text = " | ".join(cell.text.strip() for cell in row.cells if cell.text.strip())
                if row_text:
                    buf.append(row_text)
        if buf:
            sections.append(ParsedSection(text="\n".join(buf), page=None, section=current_section))
    else:
        try:
            raw = content.decode("utf-8")
        except UnicodeDecodeError as exc:
            raise ServiceError(422, "PARSE_FAILED", "Text file must be UTF-8 encoded") from exc
        current_section = None
        buf = []
        for line in raw.splitlines():
            heading_match = re.match(r"^#{1,6}\s+(.+)$", line.strip())
            if heading_match:
                if buf:
                    sections.append(ParsedSection(text="\n".join(buf), page=None, section=current_section))
                    buf = []
                current_section = heading_match.group(1).strip()
            buf.append(line)
        if buf:
            sections.append(ParsedSection(text="\n".join(buf), page=None, section=current_section))

    total_chars = sum(len(s.text.strip()) for s in sections)
    if total_chars < MIN_EXTRACTED_CHARS:
        raise ServiceError(422, "PARSE_FAILED", "Scanned or empty document (extracted text < 200 characters)")

    return sections, page_count


def _first_heading(text: str) -> str | None:
    for line in text.splitlines():
        clean = line.strip()
        if clean and len(clean) <= 80:
            return clean
    return None


def chunk_sections(
    sections: list[ParsedSection],
    policy_id: str,
    policy_version: int,
    title: str,
    category: str,
) -> list[Document]:
    splitter = RecursiveCharacterTextSplitter(
        chunk_size=CHUNK_SIZE_CHARS,
        chunk_overlap=CHUNK_OVERLAP_CHARS,
        separators=["\n\n", "\n", ". ", " ", ""],
    )
    docs: list[Document] = []
    chunk_idx = 0
    for sec in sections:
        parts = splitter.split_text(sec.text)
        for part in parts:
            clean = part.strip()
            if not clean:
                continue
            chunk_id = f"pol{policy_id}-v{policy_version}-c{chunk_idx:03d}"
            docs.append(
                Document(
                    page_content=clean,
                    metadata={
                        "policyId": policy_id,
                        "policyVersion": policy_version,
                        "chunkId": chunk_id,
                        "title": title,
                        "category": category,
                        "page": sec.page,
                        "section": sec.section,
                        "chunkIndex": chunk_idx,
                    },
                )
            )
            chunk_idx += 1
    return docs
