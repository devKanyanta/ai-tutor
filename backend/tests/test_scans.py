"""Photos and scanned PDFs, and helpful messages for files that cannot be read."""
import io
from types import SimpleNamespace

import pytest
from fastapi.testclient import TestClient
from pypdf import PdfReader, PdfWriter
from pypdf.generic import DecodedStreamObject, DictionaryObject, NameObject, NumberObject

from app.ingestion import scans
from app.ingestion.parsers import DocumentParser
from app.ingestion.scans import UnreadableFile
from app.main import app
from app.rag.vector_store import embedding_client
from fakes import offline  # noqa: F401
from helpers import sign_up

pytestmark = pytest.mark.usefixtures("offline")


class Reader:
    """Pretends to be Gemini reading a scan."""

    def __init__(self, *answers):
        self.answers, self.calls = list(answers), []
        self.models = self

    def generate_content(self, model, contents, config):
        self.calls.append(contents[0].inline_data)
        answer = self.answers.pop(0)
        if isinstance(answer, Exception):
            raise answer
        return SimpleNamespace(text=answer)


def scanned_pdf(path, pages):
    """Pages that hold one picture and no text."""
    writer = PdfWriter()
    for _ in range(pages):
        picture = DecodedStreamObject()
        picture.set_data(b"\xff" * 4)
        picture.update({
            NameObject("/Type"): NameObject("/XObject"), NameObject("/Subtype"): NameObject("/Image"),
            NameObject("/Width"): NumberObject(2), NameObject("/Height"): NumberObject(2),
            NameObject("/ColorSpace"): NameObject("/DeviceGray"), NameObject("/BitsPerComponent"): NumberObject(8),
        })
        page = writer.add_blank_page(200, 260)
        page[NameObject("/Resources")] = DictionaryObject(
            {NameObject("/XObject"): DictionaryObject({NameObject("/Im0"): writer._add_object(picture)})})
    writer.write(path)
    return path


def photo(path):
    path.write_bytes(b"\x89PNG pretend picture")
    return path


def test_scanned_pdf_is_read_in_batches(tmp_path, monkeypatch):
    reader = Reader("# Cells\nThe nucleus holds DNA.", "Mitochondria release energy.")
    monkeypatch.setattr(embedding_client, "client", reader)
    text = DocumentParser.parse(scanned_pdf(tmp_path / "scan.pdf", scans.PAGES_PER_CALL + 2), "pdf")
    assert "nucleus" in text and "Mitochondria" in text and text.index("nucleus") < text.index("Mitochondria")
    assert [len(PdfReader(io.BytesIO(c.data)).pages) for c in reader.calls] == [scans.PAGES_PER_CALL, 2]


def test_photo_of_notes(tmp_path, monkeypatch):
    reader = Reader(RuntimeError("503 overloaded"), "Photosynthesis needs light.")
    monkeypatch.setattr(embedding_client, "client", reader)
    monkeypatch.setattr(scans.time, "sleep", lambda _: None)
    assert DocumentParser.parse(photo(tmp_path / "notes.png"), "png") == "Photosynthesis needs light."
    assert reader.calls[0].mime_type == "image/png" and len(reader.calls) == 2


def test_blank_photo(tmp_path, monkeypatch):
    monkeypatch.setattr(embedding_client, "client", Reader("NOTHING"))
    with pytest.raises(UnreadableFile, match="sharper photo"):
        DocumentParser.parse(photo(tmp_path / "blur.png"), "png")


def test_too_many_scanned_pages(tmp_path, monkeypatch):
    monkeypatch.setattr(scans, "MAX_SCANNED_PAGES", 3)
    monkeypatch.setattr(embedding_client, "client", Reader())
    with pytest.raises(UnreadableFile, match="4 scanned pages"):
        DocumentParser.parse(scanned_pdf(tmp_path / "long.pdf", 4), "pdf")


def test_blank_pages_are_not_sent_anywhere(tmp_path, monkeypatch):
    reader = Reader()
    monkeypatch.setattr(embedding_client, "client", reader)
    writer = PdfWriter()
    writer.add_blank_page(200, 200)
    writer.write(tmp_path / "blank.pdf")
    assert DocumentParser.parse(tmp_path / "blank.pdf", "pdf") == "" and reader.calls == []


def test_locked_and_damaged_files_say_what_to_do(tmp_path):
    writer = PdfWriter()
    writer.add_blank_page(200, 200)
    writer.encrypt("secret", algorithm="AES-256")
    writer.write(tmp_path / "locked.pdf")
    with pytest.raises(UnreadableFile, match="locked with a password"):
        DocumentParser.parse(tmp_path / "locked.pdf", "pdf")
    for name, message in (("bad.pdf", "damaged"), ("bad.docx", "could not be opened")):
        (tmp_path / name).write_bytes(b"this is not the file it claims to be")
        with pytest.raises(UnreadableFile, match=message):
            DocumentParser.parse(tmp_path / name, name.split(".")[1])


def test_restricted_pdf_without_a_password_still_opens(tmp_path):
    """Publishers often encrypt a PDF only to limit printing; anyone can open it."""
    writer = PdfWriter()
    writer.add_blank_page(200, 200)
    writer.encrypt("", "owner", algorithm="AES-256")
    writer.write(tmp_path / "restricted.pdf")
    assert DocumentParser.parse(tmp_path / "restricted.pdf", "pdf") == ""


def test_students_see_the_reason_not_the_stack_trace():
    with TestClient(app) as client:
        sign_up(client)

        def upload(name, content):
            return client.post("/api/trial/tutors", data={"subject": "Cells"}, files={"file": (name, io.BytesIO(content), "application/octet-stream")})
        damaged = upload("notes.pdf", b"not a pdf")
        assert damaged.status_code == 422 and "damaged" in damaged.json()["detail"]
        old_word = upload("notes.doc", b"x")
        assert old_word.status_code == 400 and ".docx or PDF" in old_word.json()["detail"]
        assert client.get("/api/trial/status").json()["usage"]["tutors"] == 0
