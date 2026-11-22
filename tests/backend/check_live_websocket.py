"""Verify a real Uvicorn HTTP login and WebSocket upgrade, using a temporary DB."""
import os,sys,tempfile,time,subprocess,json
from pathlib import Path
import httpx
from websockets.sync.client import connect

root=Path(__file__).resolve().parents[2]
with tempfile.TemporaryDirectory(prefix='resq-live-ws-') as temp:
    env={**os.environ,'RESQ_DATABASE_URL':'sqlite:///'+str(Path(temp)/'live.db')}
    process=subprocess.Popen([sys.executable,'-m','uvicorn','backend.app.main:app','--host','127.0.0.1','--port','8011','--log-level','error'],cwd=root,env=env,stdout=subprocess.PIPE,stderr=subprocess.PIPE)
    try:
        with httpx.Client(base_url='http://127.0.0.1:8011',timeout=10) as client:
            for attempt in range(100):
                try:
                    if client.get('/api/health').status_code==200:break
                except httpx.TransportError:pass
                time.sleep(.1)
            else:raise RuntimeError('Temporary Uvicorn did not start')
            client.post('/api/auth/login',json={'username':'admin','password':'ResQ-Demo-2026!'}).raise_for_status()
            cookie='; '.join(f'{key}={value}' for key,value in client.cookies.items())
            with connect('ws://127.0.0.1:8011/ws',additional_headers={'Cookie':cookie},origin='http://127.0.0.1:8000',open_timeout=10) as ws:
                message=json.loads(ws.recv(timeout=5))
                assert message['type']=='state_changed'
                client.post('/api/simulation/control',json={'action':'step'}).raise_for_status()
                update=json.loads(ws.recv(timeout=5))
                assert update['type']=='state_changed'
                print('PASS: real Uvicorn login, authenticated WebSocket upgrade, initial state, mutation invalidation.')
    finally:
        if os.name=='nt':subprocess.run(['taskkill','/PID',str(process.pid),'/T','/F'],capture_output=True)
        else:process.terminate()
        process.wait(timeout=10)
