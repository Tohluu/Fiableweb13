"""Transport partner registration and private admin review with temporary records."""
from concurrent.futures import ThreadPoolExecutor
import copy
from pathlib import Path
import secrets
import sys
import tempfile
import threading
from unittest.mock import patch

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
import server
from batch_delivery_checks import fixtures, login, PASSWORD
from rider_portal_checks import Client, PNG
from rider_application_checks import application


def registration(**changes):
    return {"requestId": secrets.token_hex(16), "name": "Test Transport Owner",
            "phone": "08000000001", "email": "owner@example.test", "area": "Ikeja, Lagos", "registrationService": "bulk_haulage",
            "businessName": "Test Fleet", "vehicleType": "bus", "vehicleCount": 2, "passengerCapacity": 14,
            "vehicleDetails": "Two Toyota Hiace buses",
            "manufactureYear": 2020, "vehicleRegistrationNumber": "TEST-123", "vehicleColour": "White",
            "maxLoadKg": 1000, "vehicleCondition": "good", "isVehicleOwner": True, "partnerType": "business",
            "otherVehicleType": "Special purpose vehicle", "hasEnclosedCargoSpace": True, "seatsRemovable": "yes",
            "suitableForGoods": True, "operatingBase": "mainland", "preferredOperatingAreas": ["mainland", "island"],
            "interstateAvailable": True, "driverType": "owner", "goodsTypes": ["cartons", "packaged_goods"],
            "sameDayBookings": True, "loadingAssistance": False,
            "routes": "Lagos to Ibadan", "availability": "daily", "notes": "Driver available",
            "hasVehicleAccess": True, "consent": True, "website": "",
            "vehiclePhotos": {"front": PNG, "back": PNG}, **changes}


def checks(port):
    guest = Client(port)
    riders_before = copy.deepcopy(server.load_riders())
    accounts_before = copy.deepcopy(server.load_accounts())
    assert guest.request('/api/rider-applications', application())[0] == 201
    payload = registration()
    with ThreadPoolExecutor(max_workers=4) as pool:
        results = list(pool.map(lambda _: Client(port).request('/api/haulage-partners', payload), range(4)))
    assert sorted(status for status, _ in results) == [200, 200, 200, 201], results
    references = {result['reference'] for _, result in results}
    assert len(references) == 1
    reference = references.pop()
    assert reference.startswith('AW-HP-')
    assert guest.request('/api/haulage-partners', {**payload, 'vehicleCount': 3})[0] == 409
    assert guest.request('/api/haulage-partners', {**payload, 'passengerCapacity': 18})[0] == 409
    assert guest.request('/api/haulage-partners', {**payload, 'registrationService': 'both'})[0] == 409
    for index, vehicle_type in enumerate(server.HAULAGE_VEHICLE_TYPES):
        server.LOGIN_ATTEMPTS.clear()
        assert guest.request('/api/haulage-partners', registration(vehicleType=vehicle_type, registrationService=('bulk_haulage', 'charter', 'both')[index % 3]))[0] == 201
    before_invalid = copy.deepcopy(server.load_json_list(server.DATA_FILE))
    for change in [dict(name=''), dict(phone='123'), dict(email='invalid'), dict(area=''),
                   dict(vehicleType='unknown'), dict(vehicleType=[]), dict(registrationService=''),
                   dict(registrationService=None), dict(registrationService='invalid'), dict(registrationService=True), dict(registrationService=[]),
                   dict(vehicleCount=0), dict(vehicleCount=10001), dict(vehicleCount=1.5),
                   dict(vehicleCount=True), dict(vehicleCount='2'), dict(routes=''),
                   dict(routes='x'*301), dict(availability='invalid'), dict(maxLoadKg=[]),
                   dict(hasVehicleAccess=False), dict(hasVehicleAccess='true'),
                   dict(consent=False), dict(consent='true'), dict(notes='x'*601),
                   dict(website='spam'), dict(requestId='bad'), dict(passengerCapacity=None),
                   dict(passengerCapacity=0), dict(passengerCapacity=-1), dict(passengerCapacity=1001),
                   dict(passengerCapacity=14.5), dict(passengerCapacity=True), dict(passengerCapacity='14'),
                   dict(email=''), dict(partnerType='invalid'), dict(businessName=''), dict(isVehicleOwner='yes'),
                   dict(vehicleColour=''), dict(vehicleRegistrationNumber=''),
                   dict(manufactureYear=1899), dict(manufactureYear=server.datetime.now().year+1),
                   dict(manufactureYear=2020.5), dict(manufactureYear=True), dict(maxLoadKg=-1), dict(maxLoadKg=True),
                   dict(maxLoadKg=float('nan')), dict(maxLoadKg=float('inf')), dict(maxLoadKg=0),
                   dict(vehicleCondition='bad'), dict(hasEnclosedCargoSpace=None), dict(seatsRemovable='maybe'),
                   dict(suitableForGoods='yes'), dict(operatingBase='other', otherOperatingBase=''),
                   dict(preferredOperatingAreas=[]), dict(preferredOperatingAreas=['unknown']),
                   dict(preferredOperatingAreas=['mainland', 'mainland']), dict(goodsTypes=[]), dict(goodsTypes=['unknown']),
                   dict(interstateAvailable=None), dict(driverType='friend'), dict(sameDayBookings='yes'),
                   dict(loadingAssistance=None), dict(vehicleType='other', otherVehicleType='')]:
        assert guest.request('/api/haulage-partners', registration(**change))[0] == 400, change
    assert guest.request('/api/haulage-partners', registration(vehicleType='luxury_bus', passengerCapacity=None))[0] == 400
    assert server.load_json_list(server.DATA_FILE) == before_invalid
    owner = login(port, 'owner@example.test', admin=True)
    vendor = login(port)
    for client in [guest, vendor]:
        assert client.request('/api/admin/rider-applications?type=haulage_partner')[0] == 403
        assert client.request('/api/admin/rider-applications/status', {'reference': reference, 'status': 'hired'})[0] == 403
    all_rows = owner.request('/api/admin/rider-applications')[1]
    partners = owner.request('/api/admin/rider-applications?type=haulage_partner')[1]
    riders = owner.request('/api/admin/rider-applications?type=rider_application')[1]
    assert all_rows['total'] == partners['total'] + riders['total'] and riders['total'] == 1
    assert all(row['type'] == 'haulage_partner' and 'requestId' not in row for row in partners['applications'])
    for search in ['Ibadan', 'Hiace', 'Test%20Fleet', reference]:
        assert owner.request('/api/admin/rider-applications?type=haulage_partner&search='+search)[1]['total'] > 0
    row = next(item for item in partners['applications'] if item['reference'] == reference)
    assert row['vehicleCount'] == 2 and row['hasVehicleAccess'] and row['consentedAt']
    assert row['passengerCapacity'] == 14
    assert row['registrationService'] == 'bulk_haulage'
    assert {item['registrationService'] for item in partners['applications']} == {'bulk_haulage', 'charter', 'both'}
    assert any(item['vehicleType'] == 'luxury_bus' and item['passengerCapacity'] == 14 for item in partners['applications'])
    assert all('passengerCapacity' not in item for item in partners['applications'] if item['vehicleType'] not in server.PASSENGER_VEHICLE_TYPES)
    assert 'vehicleMake' not in row and 'vehicleModel' not in row and row['maxLoadKg'] == 1000
    assert row['preferredOperatingAreas'] == ['island', 'mainland']
    assert row['cargoApprovalStatus'] == 'pending_review'
    server.LOGIN_ATTEMPTS.clear()
    charter = registration(registrationService='charter', vehicleType='luxury_bus', partnerType='individual', businessName='', isVehicleOwner=False,
                           suitableForGoods=False, maxLoadKg=0, goodsTypes=[], seatsRemovable='no',
                           cargoApprovalStatus='approved', operatingBase='other', otherOperatingBase='Abuja')
    assert guest.request('/api/haulage-partners', charter)[0] == 201
    saved = owner.request('/api/admin/rider-applications?search=Abuja')[1]
    assert saved['total'] == 1
    saved_row = saved['applications'][0]
    assert saved_row['cargoApprovalStatus'] == 'pending_review' and saved_row['maxLoadKg'] == 0
    assert saved_row['isVehicleOwner'] is False and saved_row['suitableForGoods'] is False and saved_row['goodsTypes'] == []
    update = {'reference': reference, 'status': 'hired', 'expectedUpdatedAt': row['updatedAt']}
    assert owner.request('/api/admin/rider-applications/status', update)[0] == 200
    assert owner.request('/api/admin/rider-applications/status', {**update, 'status': 'contacted'})[0] == 409
    assert owner.request('/api/admin/rider-applications?type=haulage_partner&status=hired')[1]['total'] == 1
    assert any(event['action'] == 'haulage_partner_status_changed' and event['newValue'] == 'hired'
               for event in server.load_json_list(server.AUDIT_LOG_FILE))
    credentials = server.load_admin_credentials()
    for index, role in enumerate(['operations_manager', 'dispatcher', 'finance'], 2):
        credentials.append({'id': index, 'name': role, 'email': role+'@example.test', 'role': role,
                            'status': 'active', 'salt': 'test-salt',
                            'passwordHash': server.password_hash(PASSWORD, 'test-salt'), 'mfaEnabled': False})
    server.save_admin_credentials(credentials)
    for role, expected in [('operations_manager', 200), ('dispatcher', 403), ('finance', 403)]:
        assert login(port, role+'@example.test', admin=True).request('/api/admin/rider-applications?type=haulage_partner')[0] == expected
    server.LOGIN_ATTEMPTS.clear()
    for _ in range(server.LOGIN_ATTEMPT_MAX):
        assert guest.request('/api/haulage-partners', registration())[0] == 201
    assert guest.request('/api/haulage-partners', registration())[0] == 429
    assert guest.request('/api/haulage-partners', payload)[0] == 200
    assert server.load_riders() == riders_before and server.load_accounts() == accounts_before
    print('PASS: vehicle types, validation, consent, concurrent retries, saved registrations, type/route/fleet filters, private permissions, audited approval, stale edits and rate limits. No accounts created.', flush=True)


if __name__ == '__main__':
    with tempfile.TemporaryDirectory(prefix='apexwings-transport-') as directory, patch.object(server, 'DATABASE', None):
        fixtures(directory)
        httpd = server.ThreadingHTTPServer(('127.0.0.1', 0), server.FiableHandler)
        threading.Thread(target=httpd.serve_forever, daemon=True).start()
        try:
            checks(httpd.server_port)
        finally:
            httpd.shutdown()
            httpd.server_close()
