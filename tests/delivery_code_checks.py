"""Delivery QR identity, scoped lookup and completion checks with temporary data."""
import copy
import json
from pathlib import Path
import sys
import tempfile
import threading
from unittest.mock import patch

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
import server
from batch_delivery_checks import fixtures, login, PASSWORD
from rider_portal_checks import Client, PNG


def seed(directory):
    fixtures(directory)
    server.RIDER_SESSIONS.clear()
    server.LOGIN_ATTEMPTS.clear()
    server.save_riders([{
        'id':index, 'name':f'Test rider {index}', 'email':f'rider{index}@example.test',
        'phone':'08000000001', 'status':'available', 'vehicle':'Motorcycle',
        'salt':'test-salt', 'passwordHash':server.password_hash(PASSWORD,'test-salt'),
    } for index in (1, 2)])
    orders=[]
    for index in range(3):
        order=server.create_delivery('batch@example.test' if index < 2 else 'unpaid@example.test',
                                     'yaba','ikeja',2,details={'recipientName':'Example recipient'},delivery_records=orders)
        order.update(riderId=1 if index==0 else 2,status='on_delivery',deliveryOtp='654321')
    server.save_deliveries(orders)
    return orders


def checks(port, orders):
    guest=Client(port)
    owner=login(port,'owner@example.test',admin=True)
    vendor=login(port)
    other=login(port,'unpaid@example.test')
    rider=Client(port)
    assert rider.request('/api/rider/login',{'email':'rider1@example.test','password':PASSWORD})[0]==200
    code=orders[0]['trackingCode']
    url='/api/deliveries/scan?code='+code+'&context='
    assert guest.request(url+'vendor')[0]==401
    assert guest.request(url+'rider')[0]==401
    assert guest.request(url+'admin')[0]==403
    assert vendor.request(url+'admin')[0]==403
    assert owner.request(url+'vendor')[0]==401, 'Sessions must use the requested role context'
    before=copy.deepcopy(server.load_deliveries())
    for client, context in [(owner,'admin'),(vendor,'vendor'),(rider,'rider')]:
        status,result=client.request(url+context)
        assert status==200 and result['orderId']==orders[0]['id'],result
        assert result['trackingCode']==code
        if context=='rider':
            assert 'deliveryOtp' not in result['delivery'] and result['delivery']['proofRequirements']
        else:
            assert set(result)=={'orderId','trackingCode','status'}, 'Scan lookup must not expose private order fields'
    assert server.load_deliveries()==before, 'Scanning alone must never change delivery status or proof'
    assert other.request(url+'vendor')[0]==404
    assert rider.request('/api/deliveries/scan?context=rider&code='+orders[1]['trackingCode'])[0]==404
    assert vendor.request('/api/deliveries/scan?context=vendor&code='+orders[2]['trackingCode'])[0]==404
    assert owner.request('/api/deliveries/scan?context=wrong&code='+code)[0]==400
    assert owner.request('/api/deliveries/scan?context=admin&code=bad!')[0]==400
    assert owner.request('/api/deliveries/scan?context=admin&code=NOTFOUND')[0]==404
    with vendor.opener.open(vendor.base+url+'vendor') as response:
        assert response.headers['Cache-Control']=='private, no-store'
    completion={'orderId':orders[0]['id'],'recipientName':'Example recipient','photo':PNG,'scannedCode':code}
    assert rider.request('/api/rider/delivery/complete',{**completion,'scannedCode':orders[1]['trackingCode']})[0]==400
    assert rider.request('/api/rider/delivery/complete',{**completion,'orderId':orders[1]['id']})[0]==403
    assert rider.request('/api/rider/delivery/complete',{**completion,'photo':None})[0]==400
    with patch.dict(server.PROOF_OF_DELIVERY_REQUIREMENTS,{'requireOtp':True}):
        assert rider.request('/api/rider/delivery/complete',completion)[0]==400
        assert rider.request('/api/rider/delivery/complete',{**completion,'otp':'wrong'})[0]==400
        status,result=rider.request('/api/rider/delivery/complete',{**completion,'otp':'654321'})
        assert status==200,result
    delivered=server.load_deliveries()[0]
    assert delivered['status']=='delivered' and delivered['proofOfDelivery']['scannedTrackingCode']==code
    assert delivered['trackingCode']==code and delivered['proofOfDelivery']['otpVerified']
    assert rider.request('/api/rider/delivery/complete',completion)[0]==400
    assert vendor.request('/api/track?code='+code)[1]['status']=='Delivered'
    # Enforce uniqueness even when the random generator produces a collision.
    with patch.object(server,'generate_tracking_code',side_effect=[code,'ABCDEF1234']):
        created=server.create_delivery('batch@example.test','yaba','ikeja',2)
        assert created['trackingCode']=='ABCDEF1234'
    all_orders=server.load_deliveries()
    legacy={'id':90,'orderRef':'LEGACY','status':'requested','trackingCode':code.lower(),'createdAt':server.now_iso()}
    all_orders.extend([legacy,{'id':91,'orderRef':'MISSING','status':'requested'}])
    server.save_deliveries(all_orders)
    server.migrate_deliveries()
    migrated=server.load_deliveries()
    codes=[order['trackingCode'].upper() for order in migrated]
    assert len(codes)==len(set(codes)) and migrated[0]['trackingCode']==code
    snapshot=copy.deepcopy(migrated)
    server.migrate_deliveries()
    assert server.load_deliveries()==snapshot,'Migration must keep valid existing identities unchanged'
    assert all('trackingCode' in order for order in migrated)
    print('PASS: unique and persistent identities, collision handling, legacy migration, scoped vendor/rider/admin scans, no scan-only mutation, OTP/photo checks, matching-label completion and duplicate-completion rejection.',flush=True)


if __name__=='__main__':
    with tempfile.TemporaryDirectory(prefix='apexwings-delivery-codes-') as directory, patch.object(server,'DATABASE',None):
        orders=seed(directory)
        httpd=server.ThreadingHTTPServer(('127.0.0.1',8098 if '--serve' in sys.argv else 0),server.FiableHandler)
        threading.Thread(target=httpd.serve_forever,daemon=True).start()
        try:
            if '--serve' in sys.argv:
                print('Isolated QR preview: http://127.0.0.1:8098/portal.html',flush=True)
                print('Test vendor: batch@example.test; admin: owner@example.test; rider: rider1@example.test. Password: '+PASSWORD,flush=True)
                threading.Event().wait()
            else:checks(httpd.server_port,orders)
        finally:
            httpd.shutdown();httpd.server_close()
