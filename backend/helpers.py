import logging

from flask import abort
from flask_login import current_user

from backend.models import Course, Document
from backend.utils import api_error

logger = logging.getLogger(__name__)


def get_owned_course_or_404(course_id):
    course = Course.query.filter_by(id=course_id, user_id=current_user.id).first()
    if course is None:
        abort(404)
    return course


def get_owned_document_or_404(document_id):
    document = Document.query.filter_by(id=document_id, user_id=current_user.id).first()
    if document is None:
        abort(404)
    return document


AI_STATUS = {
    "AI_QUOTA": 429,
    "AI_UNAVAILABLE": 502,
    "AI_CONFIG": 502,
    "AI_INVALID_RESPONSE": 502,
    "AI_TOO_LONG": 400,
}


def ai_error_response(error):
    """Maps Tareq's AIServiceError.code to the B7 status and error_code."""
    code = getattr(error, "code", None)
    if code not in AI_STATUS:
        code = "AI_UNAVAILABLE"
    logger.warning(
    "AI error %s: %s | Original Gemini error: %r",
    code,
    error,
    error.__cause__
)
    return api_error(str(error), AI_STATUS[code], code)