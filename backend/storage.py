from backend.models import DocumentFile, db

# Callers commit. If storage moves to Supabase Storage later, only this file changes.


def save_file(document_id, data, mime_type):
    db.session.add(DocumentFile(document_id=document_id, data=data, mime_type=mime_type))


def load_file(document_id):
    record = DocumentFile.query.filter_by(document_id=document_id).first()
    if record is None:
        return None
    return record.data, record.mime_type


def delete_file(document_id):
    DocumentFile.query.filter_by(document_id=document_id).delete()