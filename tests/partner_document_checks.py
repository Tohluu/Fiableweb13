"""Private, review-issued verification uploads using synthetic test documents."""
import base64
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timezone, timedelta
import json
from pathlib import Path
import sys
import tempfile
import threading
from unittest.mock import patch

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
import server
import partner_documents as documents
import manage_database
from batch_delivery_checks import fixtures, login, PASSWORD
from haulage_partner_checks import registration
from rider_portal_checks import Client, PNG
from application_photo_checks import raw_request
from rider_application_checks import application

PDF_BYTES = b'%PDF-1.4\n' + b'%synthetic test document\n' * 7000 + b'%%EOF\n'
PDF = 'data:application/pdf;base64,' + base64.b64encode(PDF_BYTES).decode()


def checks(port):
    guest = Client(port)
    status, result = guest.request('/api/haulage-partners', registration())
    assert status == 201
    reference = result['reference']
    owner = login(port, 'owner@example.test', admin=True)
    vendor = login(port)
    row = owner.request('/api/admin/rider-applications')[1]['applications'][0]
    request = {'reference': reference, 'expectedUpdatedAt': row['updatedAt'], 'documentTypes': list(documents.HAULAGE_DOCUMENT_TYPES)[:-1]}
    for client in [guest, vendor]:
        assert client.request(documents.REQUEST_PATH, request)[0] == 403
    assert owner.request(documents.REQUEST_PATH, request)[0] == 400, 'New applications need initial review'
    assert owner.request('/api/admin/rider-applications/status', {'reference': reference, 'status': 'contacted', 'expectedUpdatedAt': row['updatedAt']})[0] == 200
    row = owner.request('/api/admin/rider-applications')[1]['applications'][0]
    request['expectedUpdatedAt'] = row['updatedAt']
    assert owner.request(documents.REQUEST_PATH, {**request, 'documentTypes': []})[0] == 400
    status, issued = owner.request(documents.REQUEST_PATH, request)
    assert status == 201
    token = issued['uploadPath'].split('#')[1]
    saved = server.load_json_list(server.DATA_FILE)[0]['data']
    assert token not in json.dumps(saved) and saved['verificationRequest']['tokenHash']
    public_row = owner.request('/api/admin/rider-applications')[1]['applications'][0]
    assert 'tokenHash' not in json.dumps(public_row) and 'requestId' not in public_row
    assert guest.request(documents.REQUIREMENTS_PATH, {'token': token})[1]['reference'] == reference
    # Reissuing a request invalidates its previous link.
    request['expectedUpdatedAt'] = issued['updatedAt']
    status, issued = owner.request(documents.REQUEST_PATH, request)
    assert status == 201
    assert guest.request(documents.REQUIREMENTS_PATH, {'token': token})[0] == 400
    token = issued['uploadPath'].split('#')[1]
    requirements = guest.request(documents.REQUIREMENTS_PATH, {'token': token})[1]
    assert not requirements['alreadySubmitted'] and len(requirements['documents']) == 6
    assert set(requirements) == {'reference', 'alreadySubmitted', 'expiresAt', 'documents'}
    files = {kind: PDF if kind == 'registration' else PNG for kind in request['documentTypes']}
    payload = {'token': token, 'documents': files, 'consent': True}
    before = set(server.PROOF_DIR.iterdir())
    for invalid in [{**payload, 'consent': False}, {**payload, 'documents': {}},
                    {**payload, 'documents': {**files, 'inspection': PNG}},
                    {**payload, 'documents': {**files, 'registration': 'data:text/html;base64,PHNjcmlwdD4='}},
                    {**payload, 'documents': {**files, 'registration': 'data:application/pdf;base64,SGVsbG8='}}]:
        assert guest.request(documents.SUBMIT_PATH, invalid)[0] == 400
    assert set(server.PROOF_DIR.iterdir()) == before
    # Files and records are removed/unchanged when the local record save fails.
    with patch.object(server, 'atomic_write_json', side_effect=ValueError('Simulated save failure')):
        assert guest.request(documents.SUBMIT_PATH, payload)[0] == 400
    assert set(server.PROOF_DIR.iterdir()) == before
    with ThreadPoolExecutor(max_workers=4) as pool:
        results = list(pool.map(lambda _: Client(port).request(documents.SUBMIT_PATH, payload), range(4)))
    assert sorted(status for status, _ in results) == [200, 200, 200, 201], results
    assert all(item['reference'] == reference for _, item in results)
    assert len(set(server.PROOF_DIR.iterdir()) - before) == 6
    assert guest.request(documents.REQUIREMENTS_PATH, {'token': token})[1]['alreadySubmitted']
    assert guest.request(documents.SUBMIT_PATH, {**payload, 'documents': {**files, 'registration': PNG}})[0] == 409
    saved = server.load_json_list(server.DATA_FILE)[0]['data']
    assert 'data:application' not in json.dumps(saved)
    assert saved['cargoApprovalStatus'] == 'pending_review', 'Documents do not grant cargo approval'
    filename = saved['verificationDocuments']['registration']['filename']
    download = documents.DOWNLOAD_PREFIX + filename
    for client in [guest, vendor]:
        assert raw_request(client, download)[0] == 403
    status, headers, raw = raw_request(owner, download)
    assert status == 200 and raw == PDF_BYTES
    assert headers['Content-Type'] == 'application/pdf' and headers['Cache-Control'] == 'private, no-store'
    assert headers['Content-Disposition'].startswith('attachment;') and headers['X-Content-Type-Options'] == 'nosniff'
    backup_records, backup_files = manage_database.load_source(server.DATA_DIR)
    assert 'submissions' in backup_records
    assert any(item[0] == filename and item[2] == 'application/pdf' for item in backup_files)
    assert raw_request(owner, '/data/proof/' + filename)[0] == 404
    assert raw_request(owner, documents.DOWNLOAD_PREFIX + '../accounts.json')[0] == 404
    assert raw_request(owner, '/partner_documents.py')[0] == 404
    assert raw_request(owner, '/partner-verification.html')[0] == 200
    assert raw_request(owner, '/partner-verification.js')[0] == 200
    assert owner.request(documents.REQUEST_PATH, {**request, 'expectedUpdatedAt': saved['updatedAt']})[0] == 409
    credentials = server.load_admin_credentials()
    for index, role in enumerate(['operations_manager', 'finance', 'dispatcher'], 2):
        credentials.append({'id': index, 'name': role, 'email': role+'@example.test', 'role': role,
                            'status': 'active', 'salt': 'test-salt', 'passwordHash': server.password_hash(PASSWORD, 'test-salt'), 'mfaEnabled': False})
    server.save_admin_credentials(credentials)
    for role, expected in [('operations_manager', 200), ('finance', 403), ('dispatcher', 403)]:
        assert raw_request(login(port, role+'@example.test', admin=True), download)[0] == expected
    # Expiry and application rejection revoke even a correctly signed bearer link.
    records = server.load_json_list(server.DATA_FILE)
    records[0]['data']['verificationRequest']['expiresAt'] = (datetime.now(timezone.utc) - timedelta(seconds=1)).isoformat()
    server.atomic_write_json(server.DATA_FILE, records)
    assert guest.request(documents.REQUIREMENTS_PATH, {'token': token})[0] == 400
    records[0]['data']['verificationRequest']['expiresAt'] = (datetime.now(timezone.utc) + timedelta(hours=1)).isoformat()
    records[0]['data']['status'] = 'not_selected'
    server.atomic_write_json(server.DATA_FILE, records)
    assert guest.request(documents.REQUIREMENTS_PATH, {'token': token})[0] == 400
    audit = server.load_json_list(server.AUDIT_LOG_FILE)
    assert any(row['action'] == 'vehicle_partner_documents_requested' for row in audit)
    assert any(row['action'] == 'vehicle_partner_documents_submitted' for row in audit)
    print('PASS: review gating, selected documents, token hashing/rotation/expiry, private downloads, permission checks, upload validation, concurrent retries, failure cleanup and pending cargo verification.', flush=True)


def rider_checks(port):
    server.LOGIN_ATTEMPTS.clear()
    guest = Client(port)
    before_riders = server.load_riders()
    before_files = set(server.PROOF_DIR.iterdir())
    status, result = guest.request('/api/rider-applications', application())
    assert status == 201
    assert set(server.PROOF_DIR.iterdir()) == before_files, 'Rider initial registration must not store photographs or documents'
    reference = result['reference']
    owner = login(port, 'owner@example.test', admin=True)
    row = owner.request('/api/admin/rider-applications?search=' + reference)[1]['applications'][0]
    assert row['dateOfBirth'] and row['emergencyContactName'] and row['declarationAcceptedAt']
    request = {'reference': reference, 'expectedUpdatedAt': row['updatedAt'], 'documentTypes': list(documents.RIDER_DOCUMENT_TYPES)}
    assert owner.request(documents.REQUEST_PATH, request)[0] == 400
    for next_status in ['reviewing', 'shortlisted']:
        assert owner.request('/api/admin/rider-applications/status', {'reference': reference, 'status': next_status, 'expectedUpdatedAt': row['updatedAt']})[0] == 200
        row = owner.request('/api/admin/rider-applications?search=' + reference)[1]['applications'][0]
        request['expectedUpdatedAt'] = row['updatedAt']
        if next_status == 'reviewing':
            assert owner.request(documents.REQUEST_PATH, request)[0] == 400, 'Reviewing does not yet mean screened'
    assert owner.request(documents.REQUEST_PATH, {**request, 'documentTypes': ['registration']})[0] == 400
    assert owner.request(documents.REQUEST_PATH, {**request, 'documentTypes': ['emergency_contact']})[0] == 400
    status, issued = owner.request(documents.REQUEST_PATH, request)
    assert status == 201
    token = issued['uploadPath'].split('#')[1]
    requirements = guest.request(documents.REQUIREMENTS_PATH, {'token': token})[1]
    assert len(requirements['documents']) == 8
    assert {item['type'] for item in requirements['documents'] if item['imageOnly']} == {'motorcycle_front', 'motorcycle_back'}
    files = {kind: PNG if kind in documents.PHOTO_DOCUMENT_TYPES else PDF for kind in documents.RIDER_DOCUMENT_TYPES}
    payload = {'token': token, 'documents': files, 'consent': True}
    assert guest.request(documents.SUBMIT_PATH, {**payload, 'documents': {**files, 'motorcycle_front': PDF}})[0] == 400
    assert set(server.PROOF_DIR.iterdir()) == before_files
    with ThreadPoolExecutor(max_workers=3) as pool:
        results = list(pool.map(lambda _: Client(port).request(documents.SUBMIT_PATH, payload), range(3)))
    assert sorted(code for code, _ in results) == [200, 200, 201], results
    assert len(set(server.PROOF_DIR.iterdir()) - before_files) == 8
    saved = owner.request('/api/admin/rider-applications?search=' + reference)[1]['applications'][0]
    assert 'vehiclePhotos' not in saved and 'tokenHash' not in json.dumps(saved)
    assert saved['status'] == 'shortlisted' and saved['verificationRequest']['status'] == 'submitted'
    assert set(saved['verificationDocuments']) == set(documents.RIDER_DOCUMENT_TYPES)
    for kind in ['identity', 'motorcycle_front']:
        path = documents.DOWNLOAD_PREFIX + saved['verificationDocuments'][kind]['filename']
        assert raw_request(guest, path)[0] == 403
        assert raw_request(login(port, 'finance@example.test', admin=True), path)[0] == 403
        code, _, body = raw_request(owner, path)
        assert code == 200 and body
    assert server.load_riders() == before_riders, 'Verification must not create a rider account'
    assert any(event['action'] == 'rider_application_documents_submitted' for event in server.load_json_list(server.AUDIT_LOG_FILE))
    print('PASS: rider screening gate, profile-specific documents, private motorcycle photographs and ID, no public uploads, restricted access and duplicate retry protection.', flush=True)


if __name__ == '__main__':
    with tempfile.TemporaryDirectory(prefix='apexwings-verification-') as directory, patch.object(server, 'DATABASE', None):
        fixtures(directory)
        httpd = server.ThreadingHTTPServer(('127.0.0.1', 0), server.FiableHandler)
        threading.Thread(target=httpd.serve_forever, daemon=True).start()
        try:
            checks(httpd.server_port)
            rider_checks(httpd.server_port)
        finally:
            httpd.shutdown()
            httpd.server_close()
