"""Loopback preview using only the two named public logs from a local archive mirror."""
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import urlsplit
import os

ROOT = Path(__file__).resolve().parents[1]
ARCHIVE = Path(os.environ.get("SH6_ARCHIVE", ROOT.parent / "Hamradio-Contest-logs-Archives"))
SAMPLES = {f'/preview/{name}.log': ARCHIVE / f'CQWW/cw/2026/{name}.log' for name in ('tk0c', '3b9kw')}


class Preview(SimpleHTTPRequestHandler):
    def do_GET(self):
        if self.path == '/':
            self.send_response(302)
            self.send_header('Location', '/?demo=1')
            self.end_headers()
            return
        super().do_GET()

    def translate_path(self, path):
        return str(SAMPLES.get(urlsplit(path).path, super().translate_path(path)))

    def end_headers(self):
        self.send_header('Cache-Control', 'no-store')
        super().end_headers()


if __name__ == '__main__':
    os.chdir(ROOT)
    print('http://127.0.0.1:18882/', flush=True)
    ThreadingHTTPServer(('127.0.0.1', 18882), Preview).serve_forever()
