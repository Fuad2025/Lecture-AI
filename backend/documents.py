import io
import json
import logging

from flask import Blueprint, jsonify, request, send_file
from flask_login import current_user, login_required
from sqlalchemy.orm import defer
from werkzeug.utils import secure_filename

from backend.extraction import ExtractionError, extract_document
from backend.helpers import get_owned_course_or_404, get_owned_document_or_404
from backend.models import Document, db
from backend.storage import load_file, save_file
from backend.utils import api_error, iso_utc

logger = logging.getLogger(__name__)

documents = Blueprint("documents", __name__)

MAX_UPLOAD_BYTES = 16 * 1024 * 1024
MIME_TYPES = {
    "pdf": "application/pdf",
    "docx": "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    "pptx": "application/vnd.openxmlformats-officedocument.presentationml.presentation",
    "txt": "text/plain",
}


def document_to_dict(document, detail=False):
    data = {
        "document_id": document.id,
        "course_id": document.course_id,
        "filename": document.filename,
        "file_type": document.file_type,
        "size_bytes": document.size_bytes,
        "unit_kind": document.unit_kind,
        "unit_count": document.unit_count,
        "has_summary": bool(document.summary),
        "uploaded_at": iso_utc(document.uploaded_at),
    }
    if detail:
        data["course_name"] = document.course.name
        data["summary"] = document.summary or None
    return data


@documents.route("/api/documents/upload", methods=["POST"])
@login_required
def upload_document():
    course_id = request.form.get("course_id", type=int)
    if course_id is None:
        return api_error("course_id is required", 400, "VALIDATION")
    course = get_owned_course_or_404(course_id)

    if "file" not in request.files:
        return api_error("No file was uploaded", 400, "VALIDATION")
    file = request.files["file"]
    if not file.filename:
        return api_error("No file was selected", 400, "VALIDATION")

    file_bytes = file.read()
    if len(file_bytes) > MAX_UPLOAD_BYTES:
        return api_error("File is too large (maximum 16 MB)", 413, "FILE_TOO_LARGE")

    try:
        result = extract_document(file_bytes, file.filename)
    except ExtractionError as e:
        return api_error(str(e), 400, e.error_code)
    except Exception:
        logger.exception("Unexpected extraction failure")
        return api_error("This file could not be read.", 400, "EXTRACTION_FAILED")

    file_type = result["file_type"]
    units = result["units"]

    # secure_filename removes non-English letters; fall back to a safe name
    filename = secure_filename(file.filename)
    if not filename.lower().endswith("." + file_type):
        filename = f"document.{file_type}"
    filename = filename[:255]

    document = Document(
        user_id=current_user.id,
        course_id=course.id,
        filename=filename,
        file_type=file_type,
        size_bytes=len(file_bytes),
        unit_kind=result["unit_kind"],
        unit_count=len(units),
        extracted_text="\n\n".join(u["text"] for u in units),
        units_json=json.dumps(units, ensure_ascii=False),
    )
    db.session.add(document)
    db.session.flush()  # gives document.id
    save_file(document.id, file_bytes, MIME_TYPES[file_type])
    db.session.commit()

    return jsonify({
        "success": True,
        "document_id": document.id,
        "filename": document.filename,
        "message": "File uploaded successfully",
        "document": document_to_dict(document),
    }), 201


@documents.route("/api/documents", methods=["GET"])
@login_required
def list_documents():
    query = (
        Document.query.filter_by(user_id=current_user.id)
        .options(defer(Document.extracted_text), defer(Document.units_json))
    )

    raw_course_id = request.args.get("course_id")
    if raw_course_id not in (None, ""):
        try:
            course_id = int(raw_course_id)
        except ValueError:
            return api_error("course_id must be a number", 400, "VALIDATION")
        get_owned_course_or_404(course_id)
        query = query.filter_by(course_id=course_id)

    rows = query.order_by(Document.uploaded_at.desc()).all()
    return jsonify({"success": True, "documents": [document_to_dict(d) for d in rows]})


@documents.route("/api/documents/<int:document_id>", methods=["GET"])
@login_required
def get_document(document_id):
    document = get_owned_document_or_404(document_id)
    return jsonify({"success": True, "document": document_to_dict(document, detail=True)})


@documents.route("/api/documents/<int:document_id>", methods=["DELETE"])
@login_required
def delete_document(document_id):
    document = get_owned_document_or_404(document_id)
    db.session.delete(document)  # file, quizzes, attempts, flashcards, chat cascade
    db.session.commit()
    return jsonify({"success": True})


@documents.route("/api/documents/<int:document_id>/file", methods=["GET"])
@login_required
def document_file(document_id):
    document = get_owned_document_or_404(document_id)
    stored = load_file(document.id)
    if stored is None:
        return api_error("File not found", 404, "NOT_FOUND")
    data, mime_type = stored

    # Only PDFs may open in the browser; everything else is a forced download
    inline = document.file_type == "pdf" and request.args.get("download") != "1"
    response = send_file(
        io.BytesIO(data),
        mimetype=mime_type,
        as_attachment=not inline,
        download_name=document.filename,
    )
    response.headers["X-Content-Type-Options"] = "nosniff"
    return response