"""Minimal stdlib-only Chrome DevTools Protocol client (no Node, no pip)."""
import base64, json, os, socket, struct, urllib.request, time

def http_json(port, path, method='GET'):
    req = urllib.request.Request('http://127.0.0.1:%d%s' % (port, path), method=method)
    with urllib.request.urlopen(req, timeout=10) as r:
        return json.loads(r.read().decode())

class CDP:
    def __init__(self, ws_url):
        # ws://127.0.0.1:9261/devtools/page/XXXX
        rest = ws_url.split('://', 1)[1]
        hostport, path = rest.split('/', 1)
        host, port = hostport.split(':')
        self.sock = socket.create_connection((host, int(port)), timeout=60)
        key = base64.b64encode(os.urandom(16)).decode()
        hs = ('GET /%s HTTP/1.1\r\nHost: %s\r\nUpgrade: websocket\r\nConnection: Upgrade\r\n'
              'Sec-WebSocket-Key: %s\r\nSec-WebSocket-Version: 13\r\n\r\n') % (path, hostport, key)
        self.sock.sendall(hs.encode())
        buf = b''
        while b'\r\n\r\n' not in buf:
            chunk = self.sock.recv(4096)
            if not chunk: raise RuntimeError('handshake failed')
            buf += chunk
        head, self._buf = buf.split(b'\r\n\r\n', 1)
        if b' 101 ' not in head.split(b'\r\n')[0]:
            raise RuntimeError('bad handshake: %r' % head[:200])
        self.next_id = 0
        self.events = []

    def _recv_exact(self, n):
        while len(self._buf) < n:
            chunk = self.sock.recv(1 << 20)
            if not chunk: raise RuntimeError('socket closed')
            self._buf += chunk
        out, self._buf = self._buf[:n], self._buf[n:]
        return out

    def _recv_msg(self):
        data = b''
        while True:
            b1, b2 = self._recv_exact(2)
            fin, op = b1 & 0x80, b1 & 0x0f
            ln = b2 & 0x7f
            if ln == 126: ln = struct.unpack('>H', self._recv_exact(2))[0]
            elif ln == 127: ln = struct.unpack('>Q', self._recv_exact(8))[0]
            payload = self._recv_exact(ln)
            if op == 8: raise RuntimeError('ws closed')
            if op == 9:  # ping
                self._send_frame(payload, 0xA); continue
            data += payload
            if fin: return data.decode('utf-8')

    def _send_frame(self, payload, op=0x1):
        hdr = bytes([0x80 | op])
        n = len(payload)
        if n < 126: hdr += bytes([0x80 | n])
        elif n < 65536: hdr += bytes([0x80 | 126]) + struct.pack('>H', n)
        else: hdr += bytes([0x80 | 127]) + struct.pack('>Q', n)
        mask = os.urandom(4)
        masked = bytes(b ^ mask[i % 4] for i, b in enumerate(payload))
        self.sock.sendall(hdr + mask + masked)

    def send(self, method, params=None):
        self.next_id += 1
        mid = self.next_id
        self._send_frame(json.dumps({'id': mid, 'method': method, 'params': params or {}}).encode())
        while True:
            msg = json.loads(self._recv_msg())
            if msg.get('id') == mid:
                if 'error' in msg: raise RuntimeError('%s: %s' % (method, msg['error']))
                return msg.get('result', {})
            self.events.append(msg)

    def eval(self, expr, await_promise=True):
        r = self.send('Runtime.evaluate', {'expression': expr, 'awaitPromise': await_promise,
                                           'returnByValue': True})
        if r.get('exceptionDetails'):
            ex = r['exceptionDetails']
            raise RuntimeError('JS exception: %s' % (ex.get('exception', {}).get('description') or ex.get('text')))
        return r.get('result', {}).get('value')

    def wait_for(self, expr, timeout=20):
        t0 = time.time()
        while time.time() - t0 < timeout:
            try:
                if self.eval(expr): return True
            except RuntimeError:
                pass
            time.sleep(0.25)
        raise RuntimeError('timeout waiting for: ' + expr)
