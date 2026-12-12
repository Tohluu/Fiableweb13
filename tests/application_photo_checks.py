"""Vehicle photo upload checks using isolated storage and synthetic images."""
import base64
from concurrent.futures import ThreadPoolExecutor
import copy
import json
from pathlib import Path
import secrets
import struct
import sys
import tempfile
import threading
import urllib.error
from unittest.mock import patch
import zlib

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
import server
from batch_delivery_checks import fixtures, login, PASSWORD
from rider_portal_checks import Client, PNG
from rider_application_checks import application
from haulage_partner_checks import registration


def large_photo():
    def chunk(kind, data):
        return struct.pack('>I', len(data)) + kind + data + struct.pack('>I', zlib.crc32(kind + data))
    rows = b''.join(b'\0' + secrets.token_bytes(256 * 3) for _ in range(256))
    raw = (b'\x89PNG\r\n\x1a\n' + chunk(b'IHDR', struct.pack('>IIBBBBB', 256, 256, 8, 2, 0, 0, 0))
           + chunk(b'IDAT', zlib.compress(rows)) + chunk(b'IEND', b''))
    return 'data:image/png;base64,' + base64.b64encode(raw).decode(), raw


def raw_request(client, path):
    try:
        response = client.opener.open(client.base + path)
    except urllib.error.HTTPError as error:
        response = error
    with response:
        return response.status, response.headers, response.read()


def checks(port):
    guest = Client(port)
    large, raw = large_photo()
    assert len(large) > 100000, 'Exercise the larger photo-enabled request body limit'
    payload = registration(vehicleType='van', vehiclePhotos={'front': large, 'back': PNG, 'interior': PNG})
    with ThreadPoolExecutor(max_workers=4) as pool:
        results = list(pool.map(lambda _: Client(port).request('/api/haulage-partners', payload), range(4)))
    assert sorted(status for status, _ in results) == [200, 200, 200, 201], results
    reference = results[0][1]['reference']
    records = server.load_json_list(server.DATA_FILE)
    assert len(records) == 1
    photos = records[0]['data']['vehiclePhotos']
    assert set(photos) == {'front', 'back', 'interior'}
    assert len(list(server.PROOF_DIR.iterdir())) == 3, 'Retries must not duplicate image files'
    assert 'data:image' not in json.dumps(records), 'Application JSON stores photo metadata, not image bodies'
    assert (server.PROOF_DIR / photos['front']['filename']).read_bytes() == raw
    assert guest.request('/api/haulage-partners', {**payload, 'vehiclePhotos': {'front': PNG, 'back': PNG, 'interior': PNG}})[0] == 409
    for endpoint, make in [('/api/rider-applications', application), ('/api/haulage-partners', registration)]:
        before = copy.deepcopy(server.load_json_list(server.DATA_FILE))
        files_before = set(server.PROOF_DIR.iterdir())
        for invalid in [None, [], {}, {'front': PNG}, {'front': PNG, 'back': ''},
                        {'front': PNG, 'back': 'data:image/svg+xml;base64,PHN2Zz4='},
                        {'front': PNG, 'back': 'data:image/png;base64,SGVsbG8='},
                        {'front': PNG, 'back': 'data:image/jpeg;base64,SGVsbG8='},
                        {'front': PNG, 'back': 'data:image/webp;base64,SGVsbG8='},
                        {'front': PNG, 'back': 'data:image/png;base64,!!!!'},
                        {'front': PNG, 'back': 123}, {'front': PNG, 'back': PNG, 'unknown': PNG}]:
            assert guest.request(endpoint, make(vehiclePhotos=invalid))[0] == 400
        assert server.load_json_list(server.DATA_FILE) == before
        assert set(server.PROOF_DIR.iterdir()) == files_before, 'Invalid uploads must not save partial photos'
    too_large = 'data:image/png;base64,' + base64.b64encode(b'x' * (server.MAX_APPLICATION_PHOTO_BYTES + 1)).decode()
    assert guest.request('/api/haulage-partners', registration(vehiclePhotos={'front': too_large, 'back': PNG}))[0] == 400
    assert guest.request('/api/rider-applications', application(vehiclePhotos={'front': PNG, 'back': PNG, 'interior': PNG}))[0] == 400
    server.LOGIN_ATTEMPTS.clear()
    assert guest.request('/api/rider-applications', application())[0] == 201
    owner = login(port, 'owner@example.test', admin=True)
    vendor = login(port)
    credentials = server.load_admin_credentials()
    for index, role in enumerate(['operations_manager', 'dispatcher', 'finance'], 2):
        credentials.append({'id': index, 'name': role, 'email': role+'@example.test', 'role': role,
                            'status': 'active', 'salt': 'test-salt',
                            'passwordHash': server.password_hash(PASSWORD, 'test-salt'), 'mfaEnabled': False})
    server.save_admin_credentials(credentials)
    path = '/api/admin/application-photos/' + photos['front']['filename']
    for client in [guest, vendor] + [login(port, role+'@example.test', admin=True) for role in ['dispatcher', 'finance']]:
        assert raw_request(client, path)[0] == 403
    for client in [owner, login(port, 'operations_manager@example.test', admin=True)]:
        status, headers, body = raw_request(client, path)
        assert status == 200 and body == raw
        assert headers['Content-Type'] == 'image/png' and headers['Cache-Control'] == 'private, no-store'
        assert headers['X-Content-Type-Options'] == 'nosniff'
    rows = owner.request('/api/admin/rider-applications')[1]['applications']
    assert any(row['reference'] == reference and row['vehiclePhotos'] == photos for row in rows)
    assert 'data:image' not in json.dumps(rows)
    assert raw_request(owner, '/data/proof/' + photos['front']['filename'])[0] == 404
    assert raw_request(owner, '/api/proof/' + photos['front']['filename'])[0] == 404
    assert raw_request(owner, '/api/admin/application-photos/application-'+'0'*32+'.png')[0] == 404
    assert raw_request(owner, '/api/admin/application-photos/../accounts.json')[0] == 404
    # Older applications still load without being rewritten to require photos.
    server.save_submission('rider_application', {'name': 'Legacy Rider', 'reference': 'AW-APP-LEGACY'})
    legacy = owner.request('/api/admin/rider-applications?search=AW-APP-LEGACY')[1]['applications'][0]
    assert 'vehiclePhotos' not in legacy
    # A failed local record write must clean up the photos made for that attempt.
    server.LOGIN_ATTEMPTS.clear()
    before = set(server.PROOF_DIR.iterdir())
    with patch.object(server, 'atomic_write_json', side_effect=ValueError('Simulated save failure')):
        assert guest.request('/api/haulage-partners', registration())[0] == 400
    assert set(server.PROOF_DIR.iterdir()) == before
    print('PASS: required front/back photos, optional interior, large real PNG uploads, image validation, concurrent retry deduplication, local cleanup, private permission-checked photo retrieval and legacy records.', flush=True)


if __name__ == '__main__':
    with tempfile.TemporaryDirectory(prefix='apexwings-photos-') as directory, patch.object(server, 'DATABASE', None):
        fixtures(directory)
        httpd = server.ThreadingHTTPServer(('127.0.0.1', 0), server.FiableHandler)
        threading.Thread(target=httpd.serve_forever, daemon=True).start()
        try:
            checks(httpd.server_port)
        finally:
            httpd.shutdown()
            httpd.server_close()
