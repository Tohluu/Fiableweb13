"""Private, time-limited verification uploads issued after application review."""
import base64
from datetime import datetime, timezone, timedelta
import hashlib
import hmac
from pathlib import Path
import re
import secrets

DOCUMENT_TYPES = {
    "registration": "Vehicle registration documents",
    "vehicle_licence": "Vehicle licence",
    "roadworthiness": "Roadworthiness certificate",
    "insurance": "Valid motor insurance",
    "driver_licence": "Driver's licence",
    "ownership": "Proof of ownership or owner authorisation",
    "inspection": "Vehicle inspection report",
    "rider_permit": "Lagos Rider's Card / applicable rider permit",
    "motorcycle_licence": "Motorcycle vehicle licence",
    "motorcycle_front": "Motorcycle photograph - front view",
    "motorcycle_back": "Motorcycle photograph - back view",
    "identity": "Valid identity document",
}
HAULAGE_DOCUMENT_TYPES = ("registration", "vehicle_licence", "roadworthiness", "insurance", "driver_licence", "ownership", "inspection")
RIDER_DOCUMENT_TYPES = ("driver_licence", "rider_permit", "motorcycle_licence", "roadworthiness", "insurance", "motorcycle_front", "motorcycle_back", "identity")
PHOTO_DOCUMENT_TYPES = {"motorcycle_front", "motorcycle_back"}
APPLICATION_TYPES = {"haulage_partner", "rider_application"}
MIME_EXTENSIONS = {"application/pdf": ".pdf", "image/jpeg": ".jpg", "image/png": ".png", "image/webp": ".webp"}
MAX_FILE_BYTES = 5 * 1024 * 1024
REQUEST_PATH = "/api/admin/vehicle-partner-documents/request"
REQUIREMENTS_PATH = "/api/vehicle-partner-documents/requirements"
SUBMIT_PATH = "/api/vehicle-partner-documents/submit"
DOWNLOAD_PREFIX = "/api/admin/vehicle-partner-documents/"


def review_record(data):
    result = {key: value for key, value in data.items() if key != "requestId"}
    if "verificationRequest" in result:
        result["verificationRequest"] = {key: value for key, value in result["verificationRequest"].items() if key != "tokenHash"}
    return result


def screened(entry):
    status = entry.get("data", {}).get("status", "new")
    return status in {"contacted", "shortlisted", "hired"} if entry.get("type") == "rider_application" else status not in {"new", "not_selected"}


def token_entry(app, handler, submissions, token):
    digest = hashlib.sha256(token.encode()).hexdigest() if isinstance(token, str) and re.fullmatch(r"[A-Za-z0-9_-]{43}", token) else ""
    for entry in submissions:
        if entry.get("type") not in APPLICATION_TYPES:
            continue
        request = entry.get("data", {}).get("verificationRequest", {})
        if digest and hmac.compare_digest(request.get("tokenHash", ""), digest):
            if screened(entry) and request.get("status") in {"requested", "submitted"} and datetime.fromisoformat(request["expiresAt"]) > datetime.now(timezone.utc):
                return entry
            break
    key = app.rate_limit_key(handler, "partner-document-link")
    if app.is_login_rate_limited(key):
        handler._json_response(429, {"error": "Too many attempts. Please try again in 15 minutes."})
    else:
        app.record_login_failure(key)
        handler._json_response(400, {"error": "This upload link is invalid, expired or already used. Contact ApexWings for a new link."})
    return None


def decode_document(value, label, image_only=False):
    if not isinstance(value, str) or len(value) > 4 * ((MAX_FILE_BYTES + 2) // 3) + 50:
        raise ValueError(f"{label} must be no larger than 5 MB.")
    match = re.fullmatch(r"data:(application/pdf|image/(?:jpeg|png|webp));base64,([A-Za-z0-9+/=]+)", value)
    if not match:
        raise ValueError(f"{label} must be a PDF, JPEG, PNG or WebP file.")
    mime, encoded = match.groups()
    if image_only and mime == "application/pdf":
        raise ValueError(f"{label} must be a JPEG, PNG or WebP photograph.")
    try:
        raw = base64.b64decode(encoded, validate=True)
    except ValueError:
        raise ValueError(f"{label} could not be read.") from None
    if not raw or len(raw) > MAX_FILE_BYTES:
        raise ValueError(f"{label} must be a non-empty file no larger than 5 MB.")
    valid = {
        "application/pdf": raw.startswith(b"%PDF-") and raw.rstrip().endswith(b"%%EOF"),
        "image/jpeg": raw.startswith(b"\xff\xd8\xff") and raw.endswith(b"\xff\xd9"),
        "image/png": len(raw) >= 33 and raw.startswith(b"\x89PNG\r\n\x1a\n") and raw[12:16] == b"IHDR",
        "image/webp": len(raw) >= 20 and raw[:4] == b"RIFF" and raw[8:12] == b"WEBP" and raw[12:16] in (b"VP8 ", b"VP8L", b"VP8X"),
    }
    if not valid[mime]:
        raise ValueError(f"{label} does not contain a valid {mime.split('/')[-1].upper()} file.")
    return mime, raw


def handle_post(app, handler, path, payload):
    if path not in (REQUEST_PATH, REQUIREMENTS_PATH, SUBMIT_PATH):
        return False
    if path == REQUEST_PATH:
        admin = app.require_permission(handler, "manage_riders")
        if not admin:
            handler._json_response(403, {"error": "You do not have permission to request verification documents."})
            return True
        types = payload.get("documentTypes")
        if not isinstance(types, list) or not 1 <= len(types) <= len(DOCUMENT_TYPES) or any(not isinstance(kind, str) or kind not in DOCUMENT_TYPES for kind in types) or len(set(types)) != len(types):
            raise ValueError("Select the verification documents required for this vehicle.")
        token = secrets.token_urlsafe(32)
        with app.locked_file(app.DATA_FILE):
            records = app.load_json_list(app.DATA_FILE)
            entry = next((row for row in records if row.get("type") in APPLICATION_TYPES and row.get("data", {}).get("reference") == payload.get("reference")), None)
            if not entry:
                handler._json_response(404, {"error": "Application not found."})
                return True
            data = entry["data"]
            if not screened(entry):
                raise ValueError("Complete initial screening and save Contacted or Shortlisted before requesting rider documents." if entry["type"] == "rider_application" else "Review this application and update its status before requesting documents.")
            allowed = RIDER_DOCUMENT_TYPES if entry["type"] == "rider_application" else HAULAGE_DOCUMENT_TYPES
            if any(kind not in allowed for kind in types):
                raise ValueError("Choose verification documents applicable to this application type.")
            if data.get("verificationDocuments"):
                handler._json_response(409, {"error": "Documents have already been submitted. Review the existing documents."})
                return True
            if payload.get("expectedUpdatedAt") != data.get("updatedAt"):
                handler._json_response(409, {"error": "This application changed. Refresh it before requesting documents."})
                return True
            expires = (datetime.now(timezone.utc) + timedelta(hours=72)).isoformat()
            data["verificationRequest"] = {"tokenHash": hashlib.sha256(token.encode()).hexdigest(), "requestedTypes": types,
                                           "issuedAt": app.now_iso(), "expiresAt": expires, "status": "requested", "requestedBy": admin["email"]}
            data["updatedAt"] = app.now_iso()
            app.atomic_write_json(app.DATA_FILE, records)
        action = "rider_application_documents_requested" if entry["type"] == "rider_application" else "vehicle_partner_documents_requested"
        app.append_audit_log(actor_email=admin["email"], actor_role=admin["role"], action=action, target_type=entry["type"], target_id=data["reference"], new={"documentTypes": types, "expiresAt": expires})
        handler._json_response(201, {"uploadPath": "/partner-verification.html#" + token, "expiresAt": expires, "updatedAt": data["updatedAt"]}, headers={"Cache-Control": "private, no-store"})
        return True

    with app.locked_file(app.DATA_FILE):
        records = app.load_json_list(app.DATA_FILE)
        entry = token_entry(app, handler, records, payload.get("token"))
        if not entry:
            return True
        data = entry["data"]
        request = data["verificationRequest"]
        if path == REQUIREMENTS_PATH:
            handler._json_response(200, {"reference": data["reference"], "alreadySubmitted": request["status"] == "submitted", "expiresAt": request["expiresAt"],
                                        "documents": [{"type": kind, "label": DOCUMENT_TYPES[kind], "imageOnly": kind in PHOTO_DOCUMENT_TYPES} for kind in request["requestedTypes"]]}, headers={"Cache-Control": "no-store"})
            return True
        if payload.get("consent") is not True:
            raise ValueError("Please agree to the use of these documents for vehicle and driver verification.")
        files = payload.get("documents")
        if not isinstance(files, dict) or set(files) != set(request["requestedTypes"]):
            raise ValueError("Upload all the documents requested in your private link.")
        decoded = {kind: decode_document(value, DOCUMENT_TYPES[kind], kind in PHOTO_DOCUMENT_TYPES) for kind, value in files.items()}
        if request["status"] == "submitted":
            if all(data["verificationDocuments"].get(kind, {}).get("sha256") == hashlib.sha256(raw).hexdigest() for kind, (_, raw) in decoded.items()):
                handler._json_response(200, {"reference": data["reference"], "message": "Documents received for review."}, headers={"Cache-Control": "no-store"})
            else:
                handler._json_response(409, {"error": "Documents were already submitted with this link. Contact ApexWings if they need to be changed."})
            return True
        filenames = []
        saved = {}
        try:
            for kind, (mime, raw) in decoded.items():
                filename = "partner-document-" + secrets.token_hex(16) + MIME_EXTENSIONS[mime]
                filenames.append(filename)
                if app.DATABASE is not None:
                    app.DATABASE.write_blob(filename, raw, mime)
                else:
                    app.PROOF_DIR.mkdir(parents=True, exist_ok=True)
                    (app.PROOF_DIR / filename).write_bytes(raw)
                saved[kind] = {"filename": filename, "uploadedAt": app.now_iso(), "sha256": hashlib.sha256(raw).hexdigest()}
            data["verificationDocuments"] = saved
            request.update(status="submitted", submittedAt=app.now_iso(), consent=True, consentedAt=app.now_iso(), consentVersion="registration-verification-v2")
            data["updatedAt"] = app.now_iso()
            app.atomic_write_json(app.DATA_FILE, records)
        except Exception:
            if app.DATABASE is None:
                for filename in filenames:
                    (app.PROOF_DIR / filename).unlink(missing_ok=True)
            raise
    action = "rider_application_documents_submitted" if entry["type"] == "rider_application" else "vehicle_partner_documents_submitted"
    app.append_audit_log(actor_email="applicant", actor_role="applicant", action=action, target_type=entry["type"], target_id=data["reference"], new={"documentTypes": list(saved)})
    handler._json_response(201, {"reference": data["reference"], "message": "Documents received for review."}, headers={"Cache-Control": "no-store"})
    return True


def handle_get(app, handler, path):
    if not path.startswith(DOWNLOAD_PREFIX):
        return False
    if not app.require_permission(handler, "manage_riders"):
        handler._json_response(403, {"error": "You do not have permission to view verification documents."})
        return True
    filename = path.removeprefix(DOWNLOAD_PREFIX)
    referenced = re.fullmatch(r"partner-document-[a-f0-9]{32}\.(?:pdf|jpg|png|webp)", filename) and any(
        doc.get("filename") == filename for row in app.load_json_list(app.DATA_FILE) if row.get("type") in APPLICATION_TYPES
        for doc in row.get("data", {}).get("verificationDocuments", {}).values())
    if not referenced:
        handler._json_response(404, {"error": "Document not found."})
        return True
    try:
        if app.DATABASE is not None:
            raw, mime = app.DATABASE.read_blob(filename)
        else:
            raw = (app.PROOF_DIR / filename).read_bytes()
            mime = next(kind for kind, ext in MIME_EXTENSIONS.items() if ext == Path(filename).suffix)
    except FileNotFoundError:
        handler._json_response(404, {"error": "Document not found."})
        return True
    handler.send_response(200)
    for key, value in {"Content-Type": mime, "Content-Length": str(len(raw)), "Cache-Control": "private, no-store",
                       "Vary": "Cookie", "X-Content-Type-Options": "nosniff", "Content-Disposition": 'attachment; filename="verification' + Path(filename).suffix + '"'}.items():
        handler.send_header(key, value)
    handler.end_headers()
    handler.wfile.write(raw)
    return True
