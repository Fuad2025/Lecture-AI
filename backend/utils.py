from datetime import timezone

from flask import jsonify


def iso_utc(dt):
    """datetime stored as UTC -> '2026-12-02T10:30:00Z' (D11)."""
    if dt is None:
        return None
    return dt.replace(tzinfo=timezone.utc).isoformat(timespec="seconds").replace("+00:00", "Z")


def api_error(message, status_code, error_code):
    return jsonify({"success": False, "error": message, "error_code": error_code}), status_code