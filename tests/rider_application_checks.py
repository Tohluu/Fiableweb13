"""Recruitment integration checks against temporary storage only."""
from concurrent.futures import ThreadPoolExecutor
import copy
import json
from pathlib import Path
import secrets
import sys
import tempfile
import threading
import urllib.error
import urllib.request
from unittest.mock import patch

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
import server
from batch_delivery_checks import fixtures, login, PASSWORD
from rider_portal_checks import Client, PNG


def application(**changes):
    return {"requestId": secrets.token_hex(16), "name": "Recruitment Test Rider",
            "phone": "08000000001", "email": "", "area": "A Lagos area outside the suggestions",
            "experience": "1_3", "hasLicence": True, "hasSmartphone": True,
            "hasGuarantor": True, "availability": "weekdays", "notes": "",
            "dateOfBirth": "1998-03-15", "emergencyContactName": "Test Emergency Contact",
            "emergencyContactPhone": "08000000002", "emergencyContactRelationship": "Sibling",
            "ownsDispatchMotorcycle": False, "motorcycleOwnership": "rented", "motorcycleType": "Dispatch motorcycle",
            "motorcycleRegistrationNumber": "TEST-BIKE-123", "hasDeliveryBox": True, "motorcycleRoadworthy": True,
            "coverage": "both", "excludedLocations": "", "lagosRouteFamiliarity": "very_familiar",
            "employmentPreference": "independent_partner", "workingHours": "flexible", "sameDayAvailable": True,
            "multipleDeliveriesAvailable": True, "earliestStartDate": "2026-12-20", "canUseGoogleMaps": True,
            "comfortableWithWhatsApp": True, "declarationAccepted": True,
            "consent": True, "website": "", **changes}


def checks(port):
    guest = Client(port)
    initial = server.save_submission("contact", {"name": "Existing contact", "email": "contact@example.test"})
    riders_before = copy.deepcopy(server.load_riders())
    payload = application()
    with ThreadPoolExecutor(max_workers=4) as pool:
        results = list(pool.map(lambda _: Client(port).request('/api/rider-applications', payload), range(4)))
    assert sorted(status for status, _ in results) == [200, 200, 200, 201], results
    references = {result['reference'] for _, result in results}
    assert len(references) == 1 and len(server.load_rider_applications()) == 1
    reference = references.pop()
    assert all(set(result) == {'reference', 'message'} for _, result in results)
    assert server.load_json_list(server.DATA_FILE)[0] == initial
    assert server.load_riders() == riders_before, 'Applying must not create a rider account'
    saved = server.load_rider_applications()[0]['data']
    assert 'vehiclePhotos' not in saved and 'verificationDocuments' not in saved
    assert not server.PROOF_DIR.exists() or not list(server.PROOF_DIR.iterdir()), 'The public application must not save files'
    assert saved['declarationAccepted'] and saved['declarationVersion'] == 'rider-declaration-v1' and saved['declarationAcceptedAt']
    assert saved['ownsDispatchMotorcycle'] is False and saved['motorcycleOwnership'] == 'rented'
    assert guest.request('/api/rider-applications', {**payload, 'area': 'Changed after submission'})[0] == 409
    server.LOGIN_ATTEMPTS.clear()
    assert guest.request('/api/rider-applications', application(hasLicence=False, hasSmartphone=False))[0] == 201
    # Missing optional email is accepted; optional text is not allowed to bypass validation.
    for change in [dict(name=''), dict(phone='javascript:alert(1)'), dict(phone='123'),
                   dict(email='invalid'), dict(area=''), dict(experience='invalid'),
                   dict(hasGuarantor=False), dict(hasGuarantor='yes'), dict(hasLicence=None),
                   dict(hasSmartphone='true'), dict(consent=False), dict(consent='true'),
                   dict(availability='invalid'), dict(notes='x' * 601), dict(name=['wrong type']),
                   dict(website='spam'), dict(requestId='bad'), dict(dateOfBirth=''), dict(dateOfBirth='2030-01-01'),
                   dict(dateOfBirth='2000-02-30'), dict(dateOfBirth=True), dict(emergencyContactName=''),
                   dict(emergencyContactPhone='123'), dict(emergencyContactRelationship=''), dict(ownsDispatchMotorcycle='no'),
                   dict(motorcycleOwnership='borrowed'), dict(motorcycleType=''), dict(motorcycleRegistrationNumber=''),
                   dict(hasDeliveryBox=None), dict(motorcycleRoadworthy='yes'), dict(coverage='invalid'),
                   dict(excludedLocations='x'*301), dict(lagosRouteFamiliarity='invalid'), dict(employmentPreference='invalid'),
                   dict(workingHours='invalid'), dict(sameDayAvailable=None), dict(multipleDeliveriesAvailable='yes'),
                   dict(earliestStartDate='2026-02-30'), dict(canUseGoogleMaps='yes'), dict(comfortableWithWhatsApp=None),
                   dict(declarationAccepted=False), dict(declarationAccepted='true'),
                   dict(vehiclePhotos={'front':PNG,'back':PNG}), dict(documents={}), dict(verificationDocuments={})]:
        assert guest.request('/api/rider-applications', application(**change))[0] == 400, change
    assert len(server.load_rider_applications()) == 2, 'Invalid applications must never be saved'
    owner = login(port, 'owner@example.test', admin=True)
    vendor = login(port)
    assert guest.request('/api/admin/rider-applications')[0] == 403
    assert vendor.request('/api/admin/rider-applications')[0] == 403
    credentials = server.load_admin_credentials()
    for index, role in enumerate(['dispatcher', 'analyst', 'finance', 'customer_support', 'operations_manager'], 2):
        credentials.append({'id':index, 'name':role, 'email':role+'@example.test', 'role':role,
                            'status':'active', 'salt':'test-salt',
                            'passwordHash':server.password_hash(PASSWORD, 'test-salt'), 'mfaEnabled':False})
    server.save_admin_credentials(credentials)
    status, data = owner.request('/api/admin/rider-applications')
    assert status == 200 and data['total'] == 2 and data['page'] == 1
    assert 'requestId' not in json.dumps(data)
    row = next(item for item in data['applications'] if item['reference'] == reference)
    assert row['status'] == 'new' and row['consent'] and row['consentedAt']
    for key in ('dateOfBirth', 'emergencyContactName', 'emergencyContactPhone', 'motorcycleOwnership', 'motorcycleType', 'coverage',
                'employmentPreference', 'workingHours', 'earliestStartDate', 'declarationVersion'):
        assert row[key] == payload.get(key, saved.get(key))
    update = {'reference':reference, 'status':'shortlisted', 'expectedUpdatedAt':row['updatedAt']}
    for client in [guest, vendor] + [login(port, role+'@example.test', admin=True)
                                    for role in ['dispatcher', 'analyst', 'finance', 'customer_support']]:
        assert client.request('/api/admin/rider-applications')[0] == 403
        assert client.request('/api/admin/rider-applications/status', update)[0] == 403
    manager = login(port, 'operations_manager@example.test', admin=True)
    assert manager.request('/api/admin/rider-applications')[0] == 200
    assert manager.request('/api/admin/rider-applications/status', update)[0] == 200
    assert owner.request('/api/admin/rider-applications/status', {**update, 'status':'hired'})[0] == 409
    assert owner.request('/api/admin/rider-applications/status', {**update, 'status':'invalid'})[0] == 400
    assert owner.request('/api/admin/rider-applications/status', {**update, 'reference':'missing'})[0] == 404
    events = server.load_json_list(server.AUDIT_LOG_FILE)
    event = next(event for event in events if event['action'] == 'rider_application_status_changed')
    assert event['previousValue'] == 'new' and event['newValue'] == 'shortlisted'
    filtered = owner.request('/api/admin/rider-applications?status=shortlisted&search='+reference)[1]
    assert filtered['total'] == 1 and filtered['applications'][0]['reviewedBy'] == 'operations_manager@example.test'
    assert owner.request('/api/admin/rider-applications?search=nomatch')[1]['total'] == 0
    assert server.load_riders() == riders_before
    # CSRF applies to session-authenticated requests, including applications from signed-in users.
    request = urllib.request.Request(owner.base+'/api/admin/rider-applications/status',
                                     data=json.dumps(update).encode(), headers={'Content-Type':'application/json'})
    try:
        owner.opener.open(request)
    except urllib.error.HTTPError as error:
        assert error.code == 403 and 'CSRF' in error.read().decode()
    else:
        raise AssertionError('Session request without CSRF should fail')
    server.LOGIN_ATTEMPTS.clear()
    for _ in range(server.LOGIN_ATTEMPT_MAX):
        assert guest.request('/api/rider-applications', application())[0] == 201
    assert guest.request('/api/rider-applications', application())[0] == 429
    assert guest.request('/api/rider-applications', payload)[0] == 200, 'Confirmed retries must work even when rate limited'
    server.LOGIN_ATTEMPTS.clear()
    for index in range(23):
        saved = application(name=f'Pagination Rider {index}')
        assert guest.request('/api/rider-applications', saved)[0] == 201
        server.LOGIN_ATTEMPTS.clear()
    page1 = owner.request('/api/admin/rider-applications?search=Pagination')[1]
    page2 = owner.request('/api/admin/rider-applications?search=Pagination&page=2')[1]
    assert page1['total'] == 23 and len(page1['applications']) == 20 and len(page2['applications']) == 3
    assert not {item['reference'] for item in page1['applications']} & {item['reference'] for item in page2['applications']}
    assert owner.request('/api/admin/rider-applications?page=bad')[0] == 200
    with owner.opener.open(owner.base+'/api/admin/rider-applications') as response:
        assert response.headers['Cache-Control'] == 'private, no-store'
    for page in ['careers.html', 'rider-application.html', 'haulage-registration.html', 'index.html', 'contact.html', 'about.html', 'services.html', 'get-started.html', 'track.html']:
        with urllib.request.urlopen(owner.base+'/'+page) as response:
            html = response.read().decode()
            assert response.status == 200 and 'href="careers.html"' in html
    print('PASS: consent and guarantor validation, optional email, all-area entry, concurrent retry deduplication, persistence, private permissions, CSRF, audited review and stale edits, rate limits, search and pagination.', flush=True)


if __name__ == '__main__':
    serve = '--serve' in sys.argv
    with tempfile.TemporaryDirectory(prefix='apexwings-recruitment-') as directory, patch.object(server, 'DATABASE', None):
        fixtures(directory)
        httpd = server.ThreadingHTTPServer(('127.0.0.1', 8097 if serve else 0), server.FiableHandler)
        threading.Thread(target=httpd.serve_forever, daemon=True).start()
        try:
            if serve:
                server.save_submission('rider_application', {
                    **server.rider_application_payload(application(name='Example Rider', area='Egbeda')),
                    'reference':'AW-APP-PREVIEW', 'status':'new', 'updatedAt':server.now_iso(),
                    'consentedAt':server.now_iso(),
                })
                print('Isolated preview: http://127.0.0.1:8097/careers.html', flush=True)
                print('Admin preview: owner@example.test / ' + PASSWORD, flush=True)
                threading.Event().wait()
            else:
                checks(httpd.server_port)
        finally:
            httpd.shutdown()
            httpd.server_close()
