import http.server
import socketserver
import threading
import webbrowser
import sys
import os

CANDIDATE_PORTS = [8080, 8181, 8888, 5500, 3000, 0]
ROOT_DIR = os.path.dirname(os.path.abspath(__file__))


class ReusableTCPServer(socketserver.TCPServer):
    allow_reuse_address = True


class QuietHandler(http.server.SimpleHTTPRequestHandler):
    def __init__(self, *args, **kwargs):
        super().__init__(*args, directory=ROOT_DIR, **kwargs)

    def end_headers(self):
        self.send_header('Cache-Control', 'no-store')
        super().end_headers()


def create_server():
    last_err = None
    for port in CANDIDATE_PORTS:
        try:
            return ReusableTCPServer(('127.0.0.1', port), QuietHandler)
        except OSError as err:
            last_err = err
    raise last_err


if __name__ == '__main__':
    open_browser = '--no-browser' not in sys.argv
    with create_server() as httpd:
        port = httpd.server_address[1]
        url = f'http://127.0.0.1:{port}/index.html'
        print(f'STRIKE OPS running at {url}', flush=True)
        print('Press Ctrl+C to stop.', flush=True)
        if open_browser:
            threading.Timer(0.4, lambda: webbrowser.open(url)).start()
        try:
            httpd.serve_forever()
        except KeyboardInterrupt:
            print('\nServer stopped.')
