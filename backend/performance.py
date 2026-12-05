from flask import Blueprint, jsonify
from flask_login import current_user, login_required

from backend import performance_service as service
from backend.helpers import get_owned_course_or_404, get_owned_document_or_404

performance = Blueprint("performance", __name__)


@performance.route("/api/performance/overview", methods=["GET"])
@login_required
def performance_overview():
    return jsonify({"success": True, **service.overview(current_user.id)})


@performance.route("/api/performance/courses/<int:course_id>", methods=["GET"])
@login_required
def performance_course(course_id):
    course = get_owned_course_or_404(course_id)
    return jsonify({"success": True, **service.course_performance(current_user.id, course)})


@performance.route("/api/performance/documents/<int:document_id>", methods=["GET"])
@login_required
def performance_document(document_id):
    document = get_owned_document_or_404(document_id)
    return jsonify({"success": True, **service.document_performance(current_user.id, document)})