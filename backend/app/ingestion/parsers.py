import csv
from pathlib import Path
from pypdf import PdfReader
from docx import Document as DocxDocument

from app.ingestion.scans import IMAGE_TYPES, UnreadableFile, read_scanned_pages, transcribe

class DocumentParser:
    """Extract text from various document formats: PDF, DOCX, TXT, MD, CSV (REQ-IN-01)."""

    @staticmethod
    def parse(file_path: Path, file_type: str) -> str:
        """Plain text of a document. Raises UnreadableFile, with a message for the uploader, when it cannot be read."""
        text = DocumentParser._parse(file_path, file_type)
        # Some PDFs contain characters a database cannot store.
        return text.replace("\x00", "").encode("utf-8", "ignore").decode("utf-8")

    @staticmethod
    def _parse(file_path: Path, file_type: str) -> str:
        ext = file_type.lower().lstrip(".")
        if ext in IMAGE_TYPES:
            text = transcribe(file_path.read_bytes(), IMAGE_TYPES[ext])
            if not text:
                raise UnreadableFile("We could not find any readable text in this photo. Try a sharper photo in good light.")
            return text
        elif ext == "pdf":
            return DocumentParser.parse_pdf(file_path)
        elif ext == "docx":
            return DocumentParser.parse_docx(file_path)
        elif ext in ("txt", "text", "md", "markdown"):
            return DocumentParser.parse_text(file_path)
        elif ext == "csv":
            return DocumentParser.parse_csv(file_path)
        else:
            # Fallback to UTF-8 text read
            try:
                with open(file_path, "r", encoding="utf-8", errors="replace") as f:
                    return f.read()
            except Exception as e:
                raise ValueError(f"Unsupported file format: {file_type}. Error: {str(e)}")

    @staticmethod
    def parse_pdf(file_path: Path) -> str:
        try:
            reader = PdfReader(str(file_path))
            if reader.is_encrypted and not reader.decrypt(""):
                raise UnreadableFile("This PDF is locked with a password. Save a copy without the password and upload that.")
            texts = [page.extract_text() or "" for page in reader.pages]
        except UnreadableFile:
            raise
        except Exception as exc:
            raise UnreadableFile("This PDF seems to be damaged. Try opening it and saving a new copy.") from exc
        pages = read_scanned_pages(reader, texts)
        return "\n\n".join(f"[Page {i + 1}]\n{text.strip()}" for i, text in enumerate(pages) if text and text.strip())

    @staticmethod
    def parse_docx(file_path: Path) -> str:
        try:
            doc = DocxDocument(str(file_path))
        except Exception as exc:
            raise UnreadableFile("This Word file could not be opened. Save it again as .docx or PDF and upload that.") from exc
        paragraphs = []
        for p in doc.paragraphs:
            if p.text.strip():
                paragraphs.append(p.text.strip())
        for table in doc.tables:
            for row in table.rows:
                row_text = [cell.text.strip() for cell in row.cells if cell.text.strip()]
                if row_text:
                    paragraphs.append(" | ".join(row_text))
        return "\n\n".join(paragraphs)

    @staticmethod
    def parse_text(file_path: Path) -> str:
        with open(file_path, "r", encoding="utf-8", errors="replace") as f:
            return f.read()

    @staticmethod
    def parse_csv(file_path: Path) -> str:
        rows = []
        with open(file_path, "r", encoding="utf-8", errors="replace") as f:
            reader = csv.reader(f)
            header = None
            for i, row in enumerate(reader):
                if not row:
                    continue
                if i == 0:
                    header = row
                    rows.append("Headers: " + ", ".join(header))
                else:
                    if header and len(header) == len(row):
                        row_items = [f"{header[j]}: {val.strip()}" for j, val in enumerate(row) if val.strip()]
                        rows.append("Row: " + "; ".join(row_items))
                    else:
                        rows.append("Row: " + ", ".join(row))
        return "\n".join(rows)
