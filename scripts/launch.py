"""Launch the built local application from run.bat; no downloads or state resets."""
import json
import os
from pathlib import Path
import socket
import subprocess
import sys
import time
import urllib.request
import webbrowser

ROOT = Path(__file__).resolve().parents[1]
URL = 'http://127.0.0.1:8000'


def healthy():
    try:
        with urllib.request.urlopen(URL + '/api/health', timeout=1) as response:
            data = json.load(response)
        return data.get('status') == 'healthy' and data.get('synthetic') is True
    except (OSError, ValueError):
        return False


def open_browser():
    if os.environ.get('RESQ_NO_BROWSER') != '1':
        webbrowser.open(URL)


def main():
    print('ResQ-Dispatch - local synthetic training environment', flush=True)
    if healthy():
        print('The application is already running at ' + URL, flush=True)
        open_browser()
        return 0

    with socket.socket() as probe:
        probe.settimeout(1)
        if probe.connect_ex(('127.0.0.1', 8000)) == 0:
            print('Port 8000 is occupied by another or unhealthy service. Close it and retry.')
            return 1

    if not (ROOT / 'frontend/dist/index.html').is_file():
        print('The frontend build is missing. Run scripts\\setup.ps1 first, or:')
        print('npm.cmd --prefix frontend run build')
        return 1

    print('Starting ' + URL + '\nKeep this window open. Press Ctrl+C to stop.', flush=True)
    server = subprocess.Popen(
        [sys.executable, '-m', 'uvicorn', 'backend.app.main:app',
         '--host', '127.0.0.1', '--port', '8000'],
        cwd=ROOT,
    )
    try:
        deadline = time.monotonic() + 30
        while time.monotonic() < deadline:
            if server.poll() is not None:
                return server.returncode or 1
            if healthy():
                open_browser()
                return server.wait()
            time.sleep(0.25)
        print('The server did not become ready within 30 seconds. Review its output above.')
        return 1
    except KeyboardInterrupt:
        print('\nStopping ResQ-Dispatch...')
        return 0
    finally:
        if server.poll() is None:
            server.terminate()
            try:
                server.wait(timeout=5)
            except subprocess.TimeoutExpired:
                server.kill()
                server.wait()


if __name__ == '__main__':
    raise SystemExit(main())
