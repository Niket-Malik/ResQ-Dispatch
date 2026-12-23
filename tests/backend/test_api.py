"""Integration tests use isolated SQLite and the actual compiled C++ subprocess."""
import os
import csv
import io
import tempfile
from secrets import token_urlsafe
from pathlib import Path
from concurrent.futures import ThreadPoolExecutor
import pytest

test_db_dir = Path(tempfile.mkdtemp(prefix='resq-pytest-'))
os.environ['RESQ_DATABASE_URL'] = 'sqlite:///' + (test_db_dir / 'test.db').as_posix()
from backend.app.main import app, SessionLocal, db_engine
from backend.app.models import User, Incident, Resource, Team
from backend.app import service as s
from backend.app import engine as cpp
from fastapi.testclient import TestClient

@pytest.fixture(scope='module')
def client():
    with TestClient(app) as c:
        r=c.post('/api/auth/login',json={'username':'admin','password':'ResQ-Demo-2026!'})
        assert r.status_code==200
        yield c

def state(c):
    r=c.get('/api/state');assert r.status_code==200
    return r.json()

def new_incident(c,**values):
    base={'title':'Test medical call','description':'Synthetic test incident for verification.','type':'Medical assistance','node_id':'N40','capabilities':['medical'],'required_resources':{'medical_supplies':1},'severity':'HIGH','affected':2}
    r=c.post('/api/incidents',json={**base,**values});assert r.status_code==201,r.text
    return r.json()

def prepare(c,inc):
    for status in ['VALIDATING','TRIAGED','PENDING']:
        r=c.post('/api/incidents/'+inc['id']+'/transition',json={'status':status});assert r.status_code==200,r.text

def test_auth_and_rbac(client):
    with TestClient(app) as anon:
        assert anon.get('/api/state').status_code==401
        assert anon.post('/api/auth/login',json={'username':'admin','password':'wrong'}).status_code==401
        assert anon.post('/api/auth/login',json={'username':'analyst','password':'ResQ-Demo-2026!'}).status_code==200
        assert anon.post('/api/incidents',json={}).status_code==403
        assert anon.patch('/api/settings',json={'severity_weight':99}).status_code==403
        assert anon.get('/api/users').status_code==403
        assert anon.get('/api/state').status_code==200

def test_seed_and_state(client):
    data=state(client)
    assert len(data['incidents'])==50
    assert len(data['nodes'])==81 and len(data['roads'])==144
    assert len(data['teams'])==14
    assert data['metrics']['total']==25
    assert all(i['synthetic'] for i in data['incidents'])
    assert data['engine_available']

def test_validation_duplicate_and_lifecycle(client):
    assert client.post('/api/incidents',json={'affected':-2}).status_code==422
    assert client.post('/api/incidents',json={'required_resources':{'water':-1}}).status_code==422
    assert client.post('/api/incidents',json={'node_id':'UNKNOWN'}).status_code==422
    inc=new_incident(client)
    assert client.post(f'/api/incidents/{inc["id"]}/transition',json={'status':'COMPLETED'}).status_code==409
    duplicate=new_incident(client)
    assert duplicate['validation_warnings']
    prepare(client,inc)
    assert client.patch(f'/api/incidents/{inc["id"]}',json={'note':'Checked synthetic caller details.'}).status_code==200
    assert client.patch(f'/api/incidents/{inc["id"]}',json={'status':'COMPLETED'}).status_code==422

def test_normal_workflow_atomic_dispatch_and_release(client):
    inc=new_incident(client);prepare(client,inc)
    before=state(client)
    response=client.post(f'/api/incidents/{inc["id"]}/recommend')
    assert response.status_code==200,response.text
    rec=response.json();assert rec['feasible'],rec
    assert rec['route']['reachable'] and rec['explanation']
    body={'team_id':rec['team_id'],'recommendation_id':rec['id']}
    approved=client.post(f'/api/incidents/{inc["id"]}/dispatch',json=body)
    assert approved.status_code==200,approved.text
    assert client.post(f'/api/incidents/{inc["id"]}/dispatch',json=body).status_code==409
    assigned=state(client)
    assert not next(t for t in assigned['teams'] if t['id']==rec['team_id'])['available']
    assert sum(r['available'] for r in assigned['resources'])==sum(r['available'] for r in before['resources'])-1
    for status in ['EN_ROUTE','ON_SITE','COMPLETED']:
        result=client.post(f'/api/incidents/{inc["id"]}/transition',json={'status':status});assert result.status_code==200,result.text
    after=state(client)
    assert sum(r['available'] for r in after['resources'])==sum(r['available'] for r in before['resources'])
    assert next(t for t in after['teams'] if t['id']==rec['team_id'])['available']

def test_concurrent_dispatch_no_double_assignment(client):
    first=new_incident(client);second=new_incident(client);prepare(client,first);prepare(client,second)
    team=next(t for t in state(client)['teams'] if t['available'] and 'medical' in t['capabilities'])
    def commit(inc):return client.post(f'/api/incidents/{inc["id"]}/dispatch',json={'team_id':team['id']}).status_code
    with ThreadPoolExecutor(max_workers=2) as pool:codes=list(pool.map(commit,[first,second]))
    assert sorted(codes)==[200,409]
    data=state(client)
    assert sum(i['assigned_team']==team['id'] for i in data['incidents'])==1
    assert all(r['available']>=0 for r in data['resources'])
    winner=next(i for i in data['incidents'] if i['assigned_team']==team['id'])
    assert client.post(f'/api/incidents/{winner["id"]}/transition',json={'status':'CANCELLED'}).status_code==200

def test_shortage_prevents_partial_commit(client):
    inc=new_incident(client,required_resources={'medical_supplies':100000});prepare(client,inc)
    before=state(client);team=next(t for t in before['teams'] if t['available'] and 'medical' in t['capabilities'])
    rec=client.post(f'/api/incidents/{inc["id"]}/recommend').json();assert not rec['feasible'] and rec['shortages']
    assert client.post(f'/api/incidents/{inc["id"]}/dispatch',json={'team_id':team['id']}).status_code==409
    after=state(client)
    assert before['resources']==after['resources']
    assert next(t for t in after['teams'] if t['id']==team['id'])['available']

def test_shelter_capacity_suitability_release(client):
    data=state(client);shelter=data['shelters'][0];sid=shelter['id']
    assert client.post(f'/api/shelters/{sid}/allocate',json={'group_id':'too-many','people':shelter['capacity']+1}).status_code==409
    assert client.post(f'/api/shelters/{sid}/allocate',json={'group_id':'facilities','people':1,'facilities':['unavailable-facility']}).status_code==409
    response=client.post(f'/api/shelters/{sid}/allocate',json={'group_id':'TEST-FAMILY','people':12,'accessible':True})
    assert response.status_code==200,response.text
    assignment=response.json();assert assignment['shelter']['occupancy']==12
    assert client.post(f'/api/shelters/{sid}/allocate',json={'group_id':'TEST-FAMILY','people':12}).status_code==409
    assert client.patch(f'/api/shelters/{sid}',json={'capacity':5}).status_code==422
    assert client.delete('/api/shelter-assignments/'+assignment['id']).status_code==200
    assert client.delete('/api/shelter-assignments/'+assignment['id']).status_code==409

def test_route_replanning_and_invalidation(client):
    original=client.post('/api/routes',json={'start':'N0','goal':'N80'}).json()
    assert original['reachable']
    road_id=original['edge_ids'][len(original['edge_ids'])//2]
    assert client.patch('/api/roads/'+road_id,json={'blocked':True}).status_code==200
    altered=client.post('/api/routes',json={'start':'N0','goal':'N80'}).json()
    assert altered['reachable'] and road_id not in altered['edge_ids']
    assert altered['path']!=original['path']
    assert client.patch('/api/roads/'+road_id,json={'blocked':False}).status_code==200

def test_algorithms_and_what_if_do_not_mutate_baseline(client):
    result=client.post('/api/algorithms/run',json={'operation':'schedule','algorithm':'FCFS','jobs':[{'id':'A','arrival':0,'burst':4,'priority':1},{'id':'B','arrival':1,'burst':2,'priority':2}],'workers':1})
    assert result.status_code==200,result.text
    assert result.json()['metrics']['average_waiting']==1.5
    before=state(client)
    comparison=client.post('/api/what-if',json={'extra_teams':2,'incident_multiplier':1.5,'supply_multiplier':.5,'algorithm':'PRIORITY'})
    assert comparison.status_code==200,comparison.text
    assert comparison.json()['baseline']['makespan']>0
    after=state(client)
    assert before['incidents']==after['incidents'] and before['resources']==after['resources']

def test_reports_real_data(client):
    for format in ['json','csv','pdf']:
        response=client.get('/api/reports/'+format)
        assert response.status_code==200,response.text
        assert len(response.content)>100
        assert 'attachment' in response.headers['content-disposition']
        if format=='json':assert response.json()['data']['incidents']
        if format=='pdf':
            from pypdf import PdfReader

            report=PdfReader(io.BytesIO(response.content),strict=True)
            assert len(report.pages)>1
            texts=[page.extract_text() for page in report.pages]
            assert all('SYNTHETIC EDUCATIONAL DATA' in page for page in texts)
            assert 'Incident summary' in texts[0]
            assert all(row['id'] in '\n'.join(texts) for row in state(client)['incidents'])

def test_import_atomic_validation(client):
    before=len(state(client)['incidents'])
    response=client.post('/api/import',json={'incidents':[{'description':'Valid synthetic incident.'},{'affected':-5}]})
    assert response.status_code==422
    assert len(state(client)['incidents'])==before
    assert client.post('/api/import',json={'incidents':[{'description':'Imported synthetic incident.'}]}).status_code==200

def test_simulation_clock_controls_and_persistence(client):
    assert client.post('/api/simulation/control',json={'action':'pause'}).status_code==200
    before=state(client)['simulation']['clock']
    step=client.post('/api/simulation/control',json={'action':'step','speed':2})
    assert step.status_code==200 and step.json()['clock']==before+10
    assert client.post('/api/simulation/control',json={'action':'speed','speed':3}).status_code==422
    assert client.post('/api/simulation/control',json={'action':'start'}).json()['status']=='running'
    assert client.post('/api/simulation/control',json={'action':'pause'}).json()['status']=='paused'
    assert client.post('/api/simulation/control',json={'action':'resume'}).json()['status']=='running'
    assert client.post('/api/simulation/control',json={'action':'stop'}).json()['status']=='stopped'
    # A separate ORM connection observes persisted committed API state.
    persisted_id=state(client)['incidents'][-1]['id']
    with SessionLocal() as db:
        assert db.get(Incident,persisted_id) is not None

def test_scenario_determinism_and_preservation(client):
    baseline=state(client);spec={'template':'earthquake','count':50,'seed':123,'teams':8}
    first=client.post('/api/scenarios/generate',json=spec);assert first.status_code==200,first.text
    a=state(client)
    second=client.post('/api/scenarios/generate',json=spec);assert second.status_code==200
    b=state(client)
    fields=lambda data:[(i['type'],i['node_id'],i['severity'],i['affected'],i['service_duration']) for i in data['incidents']]
    assert fields(a)==fields(b)
    assert client.post('/api/scenarios/'+baseline['scenario']['id']+'/activate').status_code==200
    assert len(state(client)['incidents'])==len(baseline['incidents'])

def test_notification_and_audit(client):
    data=state(client);notification=data['notifications'][0]
    assert client.patch('/api/notifications/'+notification['id'],json={'read':True}).status_code==200
    assert client.get('/api/audit').json()

def test_csrf_origin_rejected(client):
    assert client.post('/api/incidents',json={},headers={'Origin':'https://untrusted.example'}).status_code==403

def test_csv_import_and_warehouse_storage(client):
    csv_text='type,title,description,node_id,severity,affected\nMedical assistance,CSV incident,Synthetic CSV verification incident.,N3,LOW,2\n'
    response=client.post('/api/import/csv',content=csv_text,headers={'Content-Type':'text/csv'})
    assert response.status_code==200,response.text
    assert response.json()['created']==1
    before=state(client);wh=before['warehouses'][0]
    response=client.post('/api/warehouses/'+wh['id']+'/storage',json={'action':'store','quantity':10,'label':'Test shipment'})
    assert response.status_code==200 and response.json()['used']==wh['used']+10
    assert client.post('/api/warehouses/'+wh['id']+'/storage',json={'action':'store','quantity':wh['capacity']+1}).status_code==409
    assert client.post('/api/warehouses/'+wh['id']+'/storage',json={'action':'release','quantity':10}).status_code==200
    assert client.patch('/api/warehouses/'+wh['id'],json={'capacity':1}).status_code==422

def test_admin_user_management(client):
    response=client.post('/api/users',json={'username':'test_analyst','password':'Test-password-2026!','role':'analyst'})
    assert response.status_code==201,response.text
    user=response.json()
    assert client.patch('/api/users/'+user['id'],json={'role':'dispatcher'}).status_code==200
    assert client.patch('/api/users/'+user['id'],json={'password':'Reset-password-2026!'}).status_code==200
    assert client.delete('/api/users/'+user['id']).status_code==200
    assert client.delete('/api/users/'+state(client)['user']['id']).status_code==409

def test_websocket_authenticated_push(client):
    with client.websocket_connect('/ws') as ws:
        message=ws.receive_json()
        assert message['type']=='state_changed'
        assert isinstance(message['clock'],(int,float))

def test_blocking_active_route_halts_assignment_for_operator_replanning(client):
    inc=new_incident(client,node_id='N80');prepare(client,inc)
    before=state(client)
    team=next(t for t in before['teams'] if t['available'] and 'medical' in t['capabilities'] and t['node_id']!='N80')
    approved=client.post(f'/api/incidents/{inc["id"]}/dispatch',json={'team_id':team['id']})
    assert approved.status_code==200,approved.text
    road=approved.json()['route']['edge_ids'][0]
    assert client.patch('/api/roads/'+road,json={'blocked':True}).status_code==200
    data=state(client);blocked=next(i for i in data['incidents'] if i['id']==inc['id'])
    assert blocked['status']=='BLOCKED' and blocked['assigned_team'] is None
    assert next(t for t in data['teams'] if t['id']==team['id'])['available']
    assert sum(r['available'] for r in data['resources'])==sum(r['available'] for r in before['resources'])
    assert client.patch('/api/roads/'+road,json={'blocked':False}).status_code==200

def test_scheduled_incident_cannot_dispatch_before_arrival(client):
    data=state(client)
    inc=next(i for i in data['incidents'] if i['arrival_time']>data['simulation']['clock'] and i['status']=='NEW')
    prepare(client,inc)
    recommendation=client.post(f'/api/incidents/{inc["id"]}/recommend')
    assert recommendation.status_code==200,recommendation.text
    assert not recommendation.json()['feasible']
    assert 'not arrived' in recommendation.json()['explanation']
    team=next(t for t in data['teams'] if t['available'] and set(inc['capabilities']).issubset(t['capabilities']))
    before=state(client)
    response=client.post(f'/api/incidents/{inc["id"]}/dispatch',json={'team_id':team['id']})
    assert response.status_code==409 and 'not arrived' in response.json()['detail']
    after=state(client)
    assert before['resources']==after['resources'] and before['teams']==after['teams']


def test_unassigned_escalation_can_restart_validation(client):
    inc=new_incident(client)
    assert client.post(f'/api/incidents/{inc["id"]}/transition',json={'status':'ESCALATED'}).status_code==200
    response=client.post(f'/api/incidents/{inc["id"]}/transition',json={'status':'VALIDATING'})
    assert response.status_code==200,response.text
    assert response.json()['status']=='VALIDATING'
    assert response.json()['assigned_team'] is None


def test_assigned_escalation_restart_requires_confirmation_and_releases_atomically(client):
    inc=new_incident(client,required_resources={'medical_supplies':2,'water':3})
    prepare(client,inc)
    before=state(client)
    recommendation=client.post(f'/api/incidents/{inc["id"]}/recommend').json()
    assert recommendation['feasible'],recommendation
    team_id=recommendation['team_id']
    approved=client.post(f'/api/incidents/{inc["id"]}/dispatch',json={'team_id':team_id,'recommendation_id':recommendation['id']})
    assert approved.status_code==200,approved.text
    assert client.post(f'/api/incidents/{inc["id"]}/transition',json={'status':'ESCALATED'}).status_code==200
    reserved=state(client)
    for body in [{'status':'VALIDATING'},{'status':'VALIDATING','release_assignment':'true'},{'status':'PENDING'}]:
        rejected=client.post(f'/api/incidents/{inc["id"]}/transition',json=body)
        assert rejected.status_code==409,rejected.text
    unchanged=state(client)
    assert unchanged['resources']==reserved['resources']
    assert unchanged['teams']==reserved['teams']
    assert next(i for i in unchanged['incidents'] if i['id']==inc['id'])['status']=='ESCALATED'
    restarted=client.post(f'/api/incidents/{inc["id"]}/transition',json={'status':'VALIDATING','release_assignment':True})
    assert restarted.status_code==200,restarted.text
    assert restarted.json()['status']=='VALIDATING' and restarted.json()['assigned_team'] is None
    released=state(client)
    assert released['resources']==before['resources']
    team=next(t for t in released['teams'] if t['id']==team_id)
    assert team['available'] and team['assigned_incident'] is None
    assert 'resources released' in restarted.json()['history'][-1]['action']
    for status in ['TRIAGED','PENDING']:
        assert client.post(f'/api/incidents/{inc["id"]}/transition',json={'status':status}).status_code==200
    fresh=client.post(f'/api/incidents/{inc["id"]}/recommend').json()
    assert fresh['feasible'],fresh
    assert client.post(f'/api/incidents/{inc["id"]}/dispatch',json={'team_id':fresh['team_id'],'recommendation_id':fresh['id']}).status_code==200
    assert client.post(f'/api/incidents/{inc["id"]}/transition',json={'status':'CANCELLED'}).status_code==200
    assert state(client)['resources']==before['resources']


@pytest.fixture
def clock_scenario(client):
    original=state(client)['scenario']['id']
    response=client.post('/api/scenarios/generate',json={'template':'normal','count':1,'seed':909,'teams':1})
    assert response.status_code==200,response.text
    sid=response.json()['id']
    yield sid
    assert client.post('/api/scenarios/'+original+'/activate').status_code==200


def set_test_clock(sid,**values):
    with s.LOCK, SessionLocal.begin() as db:
        s.put_config(db,'sim:'+sid,{**s.config(db,'sim:'+sid),**values})


def test_continuous_clock_crosses_one_hour_and_can_pause_stop_resume(client,clock_scenario):
    assert state(client)['simulation']['auto_stop'] is False
    set_test_clock(clock_scenario,clock=3599,status='paused')
    step=client.post('/api/simulation/control',json={'action':'step'})
    assert step.status_code==200,step.text
    assert step.json()['clock']==3604 and step.json()['status']=='paused'
    assert client.post('/api/simulation/control',json={'action':'resume'}).json()['status']=='running'
    assert client.post('/api/simulation/control',json={'action':'pause'}).json()['clock']>=3604
    assert client.post('/api/simulation/control',json={'action':'stop'}).json()['status']=='stopped'
    assert client.post('/api/simulation/control',json={'action':'start'}).json()['status']=='running'
    client.post('/api/simulation/control',json={'action':'pause'})
    assert not any(n['title']=='Simulation completed' for n in state(client)['notifications'])


def test_legacy_completed_one_hour_run_can_continue_without_reset(client,clock_scenario):
    with s.LOCK, SessionLocal.begin() as db:
        legacy={**s.config(db,'sim:'+clock_scenario),'clock':3600,'status':'completed'}
        legacy.pop('auto_stop',None)
        s.put_config(db,'sim:'+clock_scenario,legacy)
    started=client.post('/api/simulation/control',json={'action':'start'})
    assert started.status_code==200 and started.json()['status']=='running'
    assert started.json()['clock']>=3600 and started.json()['auto_stop'] is False
    with s.LOCK, SessionLocal.begin() as db:
        advanced=s.tick(db,clock_scenario,1)
        assert advanced['clock']>=3601 and advanced['status']=='running'
    client.post('/api/simulation/control',json={'action':'pause'})


def test_auto_stop_is_explicit_and_clamps_fast_steps_at_the_end(client,clock_scenario):
    configured=client.post('/api/simulation/control',json={'action':'configure','auto_stop':True,'duration':60})
    assert configured.status_code==200 and configured.json()['auto_stop'] is True
    set_test_clock(clock_scenario,clock=59,status='paused')
    ended=client.post('/api/simulation/control',json={'action':'step','speed':10})
    assert ended.status_code==200 and ended.json()['clock']==60
    assert ended.json()['status']=='completed'
    assert client.post('/api/simulation/control',json={'action':'start'}).status_code==409
    continuous=client.post('/api/simulation/control',json={'action':'configure','auto_stop':False})
    assert continuous.status_code==200 and continuous.json()['clock']==60
    assert client.post('/api/simulation/control',json={'action':'start'}).json()['status']=='running'
    client.post('/api/simulation/control',json={'action':'pause'})


def test_simulation_mode_validation_does_not_overwrite_state(client,clock_scenario):
    before=state(client)['simulation']
    for body in [{'auto_stop':'false'},{'duration':0},{'duration':86401},{'duration':True},{'duration':'60'}]:
        response=client.post('/api/simulation/control',json={'action':'configure',**body})
        assert response.status_code==422,response.text
    assert state(client)['simulation']==before
    set_test_clock(clock_scenario,clock=3601)
    assert client.post('/api/simulation/control',json={'action':'configure','auto_stop':True,'duration':3600}).status_code==409


def test_reset_preserves_selected_run_mode_and_duration(client,clock_scenario):
    assert client.post('/api/simulation/control',json={'action':'configure','auto_stop':True,'duration':120}).status_code==200
    reset=client.post('/api/simulation/control',json={'action':'reset'})
    assert reset.status_code==200,reset.text
    assert reset.json()['clock']==0 and reset.json()['status']=='stopped'
    assert reset.json()['auto_stop'] is True and reset.json()['duration']==120


def test_escalated_inflight_completes_and_releases(client):
    before = state(client)
    inc = new_incident(client)
    prepare(client, inc)
    url = f'/api/incidents/{inc["id"]}'
    proposal = client.post(url+'/recommend').json()
    team_id = proposal['team_id']
    approval = client.post(url+'/dispatch', json={'team_id':team_id,'recommendation_id':proposal['id']})
    assert approval.status_code == 200, approval.text
    assert client.post(url+'/transition',json={'status':'ESCALATED'}).status_code == 200
    with s.LOCK, SessionLocal.begin() as db:
        s.tick(db,inc['scenario_id'],7200)
    after=state(client)
    assert next(row for row in after['incidents'] if row['id']==inc['id'])['status']=='COMPLETED'
    assert after['resources']==before['resources']
    team=next(row for row in after['teams'] if row['id']==team_id)
    assert team['available'] and team['node_id']==inc['node_id']


def test_released_shelter_group_can_return(client):
    shelter=state(client)['shelters'][0]
    url=f'/api/shelters/{shelter["id"]}/allocate'
    group={'group_id':'returning-family','people':3}
    first=client.post(url,json=group)
    assert first.status_code==200,first.text
    assert client.delete('/api/shelter-assignments/'+first.json()['id']).status_code==200
    second=client.post(url,json=group)
    assert second.status_code==200,second.text
    assignments=[a for a in state(client)['shelter_assignments'] if a['group_id']==group['group_id']]
    assert {a['id']:a['active'] for a in assignments}=={first.json()['id']:False,second.json()['id']:True}


@pytest.mark.parametrize('extension',['csv','json'])
def test_bundled_samples_import(client,extension):
    source=Path('data/sample-csv')/f'incidents-25.{extension}'
    url='/api/import/csv' if extension=='csv' else '/api/import'
    response=client.post(url,content=source.read_bytes(),
                         headers={'Content-Type':'text/csv' if extension=='csv' else 'application/json'})
    assert response.status_code==200,response.text
    assert response.json()['created']==25


@pytest.mark.parametrize('teams,extra',[(64,1),(65,0),(200,100)])
def test_what_if_worker_boundary(client,teams,extra):
    previous=state(client)['scenario']['id']
    generated=client.post('/api/scenarios/generate',json={'count':2,'teams':teams})
    assert generated.status_code==200,generated.text
    try:
        response=client.post('/api/what-if',json={'extra_teams':extra})
        assert response.status_code==200,response.text
    finally:
        assert client.post(f'/api/scenarios/{previous}/activate').status_code==200


def test_escalation_does_not_bypass_triage_or_bind_wrong_team(client):
    inc=new_incident(client)
    url=f'/api/incidents/{inc["id"]}'
    assert client.post(url+'/transition',json={'status':'ESCALATED'}).status_code==200
    rec=client.post(url+'/recommend').json()
    assert not rec['feasible']
    assert client.post(url+'/dispatch',json={'team_id':rec['team_id']}).status_code==409
    assert client.post(url+'/transition',json={'status':'PENDING'}).status_code==409
    prepare(client,inc)
    rec=client.post(url+'/recommend').json()
    assert rec['feasible'] and rec['alternatives']
    mismatch=client.post(url+'/dispatch',json={'team_id':rec['alternatives'][0]['team_id'],'recommendation_id':rec['id']})
    assert mismatch.status_code==409
    assert client.post(url+'/dispatch',json={'team_id':rec['team_id'],'recommendation_id':rec['id']}).status_code==200
    assert client.post(url+'/transition',json={'status':'CANCELLED'}).status_code==200


def test_csv_multiline_size_and_spreadsheet_export(client):
    text='First line.\nSecond line.'
    buffer=io.StringIO(newline='')
    writer=csv.writer(buffer)
    writer.writerow(['title','description'])
    writer.writerow(['=Synthetic CSV safety marker',text])
    response=client.post('/api/import/csv',content=buffer.getvalue().encode())
    assert response.status_code==200,response.text
    identifier=response.json()['ids'][0]
    incident=next(row for row in state(client)['incidents'] if row['id']==identifier)
    assert incident['description']==text
    response=client.get('/api/reports/csv')
    source=io.StringIO(response.content.decode('utf-8-sig'),newline='')
    source.readline()
    row=next(row for row in csv.DictReader(source) if row['id']==identifier)
    assert row['title']=="'=Synthetic CSV safety marker" and row['description']==text
    oversized=client.post('/api/import/csv',content=b' '*5_000_001)
    assert oversized.status_code==413


def test_password_change_revokes_other_sessions_and_websocket(client):
    from starlette.websockets import WebSocketDisconnect

    username='session-regression'
    old_password=token_urlsafe(18)
    new_password=token_urlsafe(18)
    assert client.post('/api/users',json={'username':username,'password':old_password,'role':'analyst'}).status_code==201
    with TestClient(app) as first, TestClient(app) as second:
        for browser in (first,second):
            assert browser.post('/api/auth/login',json={'username':username,'password':old_password}).status_code==200
        with second.websocket_connect('/ws') as ws:
            assert ws.receive_json()['type']=='state_changed'
            change=first.post('/api/auth/password',json={'current_password':old_password,'new_password':new_password})
            assert change.status_code==200,change.text
            assert first.get('/api/auth/me').status_code==401
            assert second.get('/api/auth/me').status_code==401
            with pytest.raises(WebSocketDisconnect) as ended:
                while True:
                    ws.receive_json()
            assert ended.value.code==4401
        assert second.post('/api/auth/login',json={'username':username,'password':new_password}).status_code==200


def test_event_retention_during_continuous_simulation(client):
    previous=state(client)['scenario']['id']
    generated=client.post('/api/scenarios/generate',json={'count':2,'teams':2})
    assert generated.status_code==200,generated.text
    sid=generated.json()['id']
    try:
        for _ in range(11):
            with s.LOCK, SessionLocal.begin() as db:
                for _ in range(100):
                    s.tick(db,sid,10)
        current=state(client)
        assert current['simulation']['clock']==11_000
        assert len(current['events'])==250
        assert current['events'][-1]['clock']==11_000
        with SessionLocal() as db:
            assert len(s.records(db,'event',sid))==1000
    finally:
        assert client.post(f'/api/scenarios/{previous}/activate').status_code==200

def test_repeated_failed_sign_in_returns_retry_after(client, monkeypatch):
    from collections import OrderedDict
    from backend.app import main

    monkeypatch.setattr(main,'login_failures',OrderedDict())
    credentials={'username':'sign-in-rate-test','password':'invalid-test-password'}
    for _ in range(main.LOGIN_FAILURE_LIMIT):
        assert client.post('/api/auth/login',json=credentials).status_code==401
    blocked=client.post('/api/auth/login',json=credentials)
    assert blocked.status_code==429
    assert 1<=int(blocked.headers['Retry-After'])<=main.LOGIN_WINDOW_SECONDS

def test_login_session_is_committed_before_response_headers(client):
    import asyncio
    from hashlib import sha256
    from http.cookies import SimpleCookie

    import httpx
    from sqlalchemy.orm import Session as ReadSession
    from backend.app.models import Session
    from backend.app.main import db_engine

    committed_sessions = []

    async def inspect_response(scope, receive, send):
        async def observe(message):
            if message['type'] == 'http.response.start':
                for name, value in message['headers']:
                    if name == b'set-cookie':
                        cookie = SimpleCookie(value.decode())['resq_session'].value
                        with ReadSession(db_engine) as db:
                            committed_sessions.append(db.get(Session, sha256(cookie.encode()).hexdigest()) is not None)
            await send(message)
        await app(scope, receive, observe)

    async def login():
        async with httpx.AsyncClient(transport=httpx.ASGITransport(app=inspect_response), base_url='http://testserver') as browser:
            response = await browser.post('/api/auth/login', json={'username':'admin','password':'ResQ-Demo-2026!'})
            assert response.status_code == 200, response.text

    asyncio.run(login())
    assert committed_sessions == [True]
