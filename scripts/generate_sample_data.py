"""Generate linked synthetic sample datasets without touching the running database."""
import os
import sys
import json
import csv
import tempfile
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))

def main():
    with tempfile.TemporaryDirectory(prefix='resq-samples-') as directory:
        os.environ['RESQ_DATABASE_URL'] = 'sqlite:///' + (Path(directory) / 'sample.db').as_posix()
        from fastapi.testclient import TestClient
        from backend.app.main import app, db_engine
        target = ROOT / 'data' / 'scenarios'
        target.mkdir(parents=True, exist_ok=True)
        with TestClient(app) as client:
            client.post('/api/auth/login', json={'username': 'admin', 'password': 'ResQ-Demo-2026!'}).raise_for_status()
            for count in [25, 50, 100, 500, 1000]:
                client.post('/api/scenarios/generate', json={'template': 'flood', 'count': count, 'seed': 42}).raise_for_status()
                state = client.get('/api/state').json()
                snapshot = {key: state[key] for key in ['scenario', 'incidents', 'teams', 'resources', 'shelters', 'warehouses', 'nodes', 'roads']}
                (target / f'flood-{count}-seed42.json').write_text(json.dumps(snapshot, indent=2), encoding='utf-8')
                print(f'Generated {count} linked synthetic incidents')
                if count == 25:
                    csv_target = ROOT / 'data' / 'sample-csv'
                    csv_target.mkdir(parents=True, exist_ok=True)
                    fields = ['type', 'title', 'description', 'node_id', 'severity', 'affected', 'service_duration', 'required_resources', 'capabilities', 'mode', 'location']
                    with (csv_target / 'incidents-25.csv').open('w', newline='', encoding='utf-8') as output:
                        writer = csv.DictWriter(output, fieldnames=fields)
                        writer.writeheader()
                        for incident in state['incidents']:
                            row = {key: incident[key] for key in fields}
                            for key in ['required_resources', 'capabilities']:
                                row[key] = json.dumps(row[key])
                            writer.writerow(row)
                    (csv_target / 'incidents-25.json').write_text(json.dumps({'incidents': [{key: i[key] for key in fields} for i in state['incidents']]}, indent=2), encoding='utf-8')
        db_engine.dispose()

if __name__ == '__main__':
    main()
