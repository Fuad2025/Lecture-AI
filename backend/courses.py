from flask import Blueprint, jsonify, request
from flask_login import current_user, login_required

from backend.helpers import get_owned_course_or_404
from backend.models import Course, db
from backend.performance_service import course_summaries
from backend.utils import api_error, iso_utc

courses = Blueprint("courses", __name__)

NAME_MAX = 120
OPTIONAL_LIMITS = {"course_code": 30, "semester": 30, "section": 30, "description": 500}


def course_to_dict(course, summary):
    return {
        "course_id": course.id,
        "name": course.name,
        "course_code": course.course_code,
        "semester": course.semester,
        "section": course.section,
        "description": course.description,
        "document_count": summary["document_count"],
        "quizzes_completed": summary["quizzes_completed"],
        "average_percent": summary["average_percent"],
        "last_activity_at": iso_utc(summary["last_activity_at"]),
        "created_at": iso_utc(course.created_at),
    }


def read_fields(data, require_name):
    """Returns (values, error_message). Only fields present in data are returned."""
    values = {}

    if require_name or "name" in data:
        name = data.get("name")
        if not isinstance(name, str) or not name.strip():
            return None, "Course name is required"
        name = name.strip()
        if len(name) > NAME_MAX:
            return None, f"Course name must be at most {NAME_MAX} characters"
        values["name"] = name

    for field, limit in OPTIONAL_LIMITS.items():
        if field in data:
            value = data[field]
            if value is None:
                value = ""
            if not isinstance(value, str):
                return None, f"{field} must be text"
            value = value.strip()
            if len(value) > limit:
                return None, f"{field} must be at most {limit} characters"
            values[field] = value or None

    return values, None


def one_course_response(course, status=200):
    summary = course_summaries(current_user.id, course.id)[course.id]
    return jsonify({"success": True, "course": course_to_dict(course, summary)}), status


@courses.route("/api/courses", methods=["GET"])
@login_required
def list_courses():
    summaries = course_summaries(current_user.id)
    rows = (
        Course.query.filter_by(user_id=current_user.id)
        .order_by(Course.created_at.desc())
        .all()
    )
    return jsonify({
        "success": True,
        "courses": [course_to_dict(c, summaries[c.id]) for c in rows],
    })


@courses.route("/api/courses", methods=["POST"])
@login_required
def create_course():
    data = request.get_json(silent=True) or {}
    values, error = read_fields(data, require_name=True)
    if error:
        return api_error(error, 400, "VALIDATION")

    course = Course(user_id=current_user.id, **values)
    db.session.add(course)
    db.session.commit()
    return one_course_response(course, 201)


@courses.route("/api/courses/<int:course_id>", methods=["GET"])
@login_required
def get_course(course_id):
    return one_course_response(get_owned_course_or_404(course_id))


@courses.route("/api/courses/<int:course_id>", methods=["PATCH"])
@login_required
def update_course(course_id):
    course = get_owned_course_or_404(course_id)
    data = request.get_json(silent=True) or {}
    values, error = read_fields(data, require_name=False)
    if error:
        return api_error(error, 400, "VALIDATION")

    for field, value in values.items():
        setattr(course, field, value)
    db.session.commit()
    return one_course_response(course)


@courses.route("/api/courses/<int:course_id>", methods=["DELETE"])
@login_required
def delete_course(course_id):
    course = get_owned_course_or_404(course_id)
    db.session.delete(course)  # documents, quizzes, attempts etc. cascade
    db.session.commit()
    return jsonify({"success": True})