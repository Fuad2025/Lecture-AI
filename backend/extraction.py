import io
import re
import zipfile

import fitz  # PyMuPDF
from docx import Document as DocxDocument
from docx.table import Table
from docx.text.paragraph import Paragraph
from pptx import Presentation

ALLOWED_TYPES = {"pdf", "docx", "pptx", "txt"}
PART_SIZE = 3000
MAX_ZIP_ENTRIES = 2000
MAX_UNCOMPRESSED_BYTES = 100 * 1024 * 1024


class ExtractionError(Exception):
    error_code = "EXTRACTION_FAILED"


class UnsupportedFileError(ExtractionError):
    error_code = "UNSUPPORTED_FILE"


# ---------- Validation (extension AND signature) ----------

def _check_zip(data, required_name, ext):
    try:
        zf = zipfile.ZipFile(io.BytesIO(data))
    except zipfile.BadZipFile:
        raise UnsupportedFileError(f"This file is not a valid .{ext} file.")
    with zf:
        infos = zf.infolist()
        if len(infos) > MAX_ZIP_ENTRIES:
            raise UnsupportedFileError("This file has too many internal parts and was rejected.")
        if sum(i.file_size for i in infos) > MAX_UNCOMPRESSED_BYTES:
            raise UnsupportedFileError("This file expands to too large a size and was rejected.")
        if required_name not in zf.namelist():
            raise UnsupportedFileError(f"This file is not a valid .{ext} file.")


def check_upload(file_bytes, filename):
    """Returns the file type ('pdf', 'docx', 'pptx', 'txt') or raises UnsupportedFileError."""
    name = (filename or "").lower()
    if name.endswith((".doc", ".ppt")):
        raise UnsupportedFileError(
            "Old .doc and .ppt files are not supported. Please save the file as .docx or .pptx first."
        )
    ext = name.rsplit(".", 1)[-1] if "." in name else ""
    if ext not in ALLOWED_TYPES:
        raise UnsupportedFileError("Only .pdf, .docx, .pptx and .txt files are allowed.")
    if not file_bytes:
        raise UnsupportedFileError("The file is empty.")

    if ext == "pdf":
        if not file_bytes.startswith(b"%PDF-"):
            raise UnsupportedFileError("This file is not a valid PDF.")
    elif ext == "docx":
        _check_zip(file_bytes, "word/document.xml", "docx")
    elif ext == "pptx":
        _check_zip(file_bytes, "ppt/presentation.xml", "pptx")
    else:
        if b"\x00" in file_bytes[:4096]:
            raise UnsupportedFileError("This file does not look like a text file.")
    return ext


# ---------- Extractors: each returns (unit_kind, [(label, text), ...]) ----------

def _extract_pdf(data):
    try:
        pdf = fitz.open(stream=data, filetype="pdf")
    except Exception:
        raise ExtractionError("This file is not a valid PDF.")
    try:
        if pdf.needs_pass:
            raise ExtractionError("This PDF is password protected.")
        pairs = [(f"Page {i + 1}", page.get_text()) for i, page in enumerate(pdf)]
    except ExtractionError:
        raise
    except Exception:
        raise ExtractionError("This PDF could not be read.")
    finally:
        pdf.close()
    return "page", pairs


def _shape_position(shape):
    return (shape.top or 0, shape.left or 0)


def _collect_shape_text(shape, lines):
    if getattr(shape, "has_text_frame", False) and shape.has_text_frame:
        text = shape.text_frame.text.strip()
        if text:
            lines.append(text)
    if getattr(shape, "has_table", False) and shape.has_table:
        for row in shape.table.rows:
            cells = [c.text.strip() for c in row.cells]
            if any(cells):
                lines.append(" | ".join(cells))
    if hasattr(shape, "shapes"):  # group shape: go through its children
        for child in sorted(shape.shapes, key=_shape_position):
            _collect_shape_text(child, lines)


def _extract_pptx(data):
    try:
        presentation = Presentation(io.BytesIO(data))
    except Exception:
        raise ExtractionError("This file could not be read as a .pptx file.")
    pairs = []
    for number, slide in enumerate(presentation.slides, start=1):
        lines = []
        for shape in sorted(slide.shapes, key=_shape_position):
            _collect_shape_text(shape, lines)
        pairs.append((f"Slide {number}", "\n".join(lines)))
    return "slide", pairs


HEADING_RE = re.compile(r"heading\s*[123]\b")


def _extract_docx(data):
    try:
        doc = DocxDocument(io.BytesIO(data))
    except Exception:
        raise ExtractionError("This file is not a valid .docx file.")

    sections = []  # each: {"heading": str or None, "lines": [str]}
    current = {"heading": None, "lines": []}

    for child in doc.element.body.iterchildren():
        tag = child.tag.rsplit("}", 1)[-1]
        if tag == "p":
            paragraph = Paragraph(child, doc)
            text = paragraph.text.strip()
            if not text:
                continue
            style_name = (paragraph.style.name if paragraph.style is not None else "") or ""
            if HEADING_RE.match(style_name.lower()):
                if current["lines"]:
                    sections.append(current)
                current = {"heading": text, "lines": [text]}
            else:
                current["lines"].append(text)
        elif tag == "tbl":
            table = Table(child, doc)
            for row in table.rows:
                cells = []
                for cell in row.cells:  # merged cells repeat, so skip repeats
                    value = cell.text.strip()
                    if not cells or value != cells[-1]:
                        cells.append(value)
                if any(cells):
                    current["lines"].append(" | ".join(cells))
    if current["lines"]:
        sections.append(current)

    pairs = []
    for number, section in enumerate(sections, start=1):
        label = f"Section {number}"
        if section["heading"]:
            label += f": {section['heading'][:60]}"
        pairs.append((label, "\n".join(section["lines"])))
    return "section", pairs


def _decode_text(data):
    for encoding in ("utf-8-sig", "cp1252"):
        try:
            return data.decode(encoding)
        except UnicodeDecodeError:
            pass
    return data.decode("latin-1")


def _split_parts(text):
    text = text.replace("\r\n", "\n").replace("\r", "\n")
    paragraphs = [p.strip() for p in text.split("\n\n") if p.strip()]
    chunks = []
    current = ""
    for paragraph in paragraphs:
        while len(paragraph) > PART_SIZE:  # one huge paragraph: cut it
            if current:
                chunks.append(current)
                current = ""
            cut = paragraph.rfind(" ", 0, PART_SIZE)
            if cut < PART_SIZE // 2:
                cut = PART_SIZE
            chunks.append(paragraph[:cut].strip())
            paragraph = paragraph[cut:].strip()
        if not paragraph:
            continue
        if not current:
            current = paragraph
        elif len(current) + 2 + len(paragraph) <= PART_SIZE:
            current += "\n\n" + paragraph
        else:
            chunks.append(current)
            current = paragraph
    if current:
        chunks.append(current)
    return chunks


def _extract_txt(data):
    parts = _split_parts(_decode_text(data))
    return "part", [(f"Part {i}", text) for i, text in enumerate(parts, start=1)]


EXTRACTORS = {
    "pdf": _extract_pdf,
    "pptx": _extract_pptx,
    "docx": _extract_docx,
    "txt": _extract_txt,
}

EMPTY_MESSAGES = {
    "pdf": "No text could be extracted. The PDF may be a scanned image.",
    "pptx": "No text was found in this presentation.",
    "docx": "No text was found in this document.",
    "txt": "This text file is empty.",
}


def extract_document(file_bytes, filename):
    """
    Returns {file_type, unit_kind, units}; units = [{index, label, text}].
    (file_type is an extra key beside the B8 contract. Adding a key is allowed.)
    Raises ExtractionError (or UnsupportedFileError) with a readable message.
    """
    file_type = check_upload(file_bytes, filename)
    unit_kind, pairs = EXTRACTORS[file_type](file_bytes)

    units = []
    for label, text in pairs:
        text = text.replace("\x00", "").strip()  # Postgres rejects NUL characters
        if text:
            units.append({"index": len(units) + 1, "label": label, "text": text})

    if not units:
        raise ExtractionError(EMPTY_MESSAGES[file_type])
    return {"file_type": file_type, "unit_kind": unit_kind, "units": units}