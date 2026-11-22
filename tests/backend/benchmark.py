"""Run separately: python tests/backend/benchmark.py from the repository root."""
import sys, os, tempfile, time, json, platform
from pathlib import Path
root=Path(__file__).resolve().parents[2]
sys.path.insert(0,str(root))
temporary=tempfile.TemporaryDirectory(prefix='resq-benchmark-')
os.environ['RESQ_DATABASE_URL']='sqlite:///'+str(Path(temporary.name)/'benchmark.db')
from backend.app.main import app,db_engine
from fastapi.testclient import TestClient

output={'platform':platform.platform(),'python':platform.python_version(),'method':'Single measured API call per size; includes HTTP TestClient overhead, SQLite persistence, JSON serialization. Not a statistical production load test.','results':[]}
with TestClient(app) as client:
    client.post('/api/auth/login',json={'username':'admin','password':'ResQ-Demo-2026!'}).raise_for_status()
    for count in [50,100,500,1000]:
        start=time.perf_counter();response=client.post('/api/scenarios/generate',json={'template':'flood','count':count,'seed':42,'teams':14});response.raise_for_status();generation=time.perf_counter()-start
        start=time.perf_counter();response=client.get('/api/state');response.raise_for_status();fetch=time.perf_counter()-start;data=response.json()
        jobs=[{'id':i['id'],'arrival':int(i['arrival_time']//60),'burst':int(i['service_duration']),'priority':1} for i in data['incidents']]
        start=time.perf_counter();response=client.post('/api/algorithms/run',json={'operation':'schedule','algorithm':'PRIORITY','jobs':jobs,'workers':4});response.raise_for_status();algorithm=time.perf_counter()-start
        output['results'].append({'incidents':count,'generation_seconds':round(generation,4),'state_seconds':round(fetch,4),'schedule_api_seconds':round(algorithm,4),'engine_execution_ms':response.json()['execution_ms']})
db_engine.dispose()
temporary.cleanup()
target=root/'docs/backend/BENCHMARKS.json'
target.write_text(json.dumps(output,indent=2),encoding='utf-8')
print(json.dumps(output,indent=2))
