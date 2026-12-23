"""Local synthetic decision-support API. Run with uvicorn backend.app.main:app."""
import asyncio, csv, io, json, hashlib, secrets, time, math
from collections import OrderedDict
from contextlib import asynccontextmanager
from datetime import datetime, timedelta, timezone
from pathlib import Path
from fastapi import FastAPI, Depends, Request, Response, WebSocket, WebSocketDisconnect, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import StreamingResponse
from pydantic import ValidationError
from sqlalchemy import delete, select
from sqlalchemy.orm import Session as ReadSession
from .models import database, User, Session, Scenario, Incident, Team, Resource, Shelter, ShelterAssignment, Record, Allocation, now
from .schemas import IncidentInput, ScenarioInput
from . import service as s
from . import engine as cpp

db_engine, SessionLocal = database()
connections = {}
login_failures = OrderedDict()
LOGIN_WINDOW_SECONDS = 60
LOGIN_FAILURE_LIMIT = 10
STATE_VERSION = 0

async def simulation_loop():
    global STATE_VERSION
    last_version=-1
    loop=asyncio.get_running_loop()
    next_tick=loop.time()+1
    while True:
        await asyncio.sleep(max(0,next_tick-loop.time()))
        next_tick=max(next_tick+1,loop.time()+0.01)
        def advance():
            with s.LOCK, SessionLocal.begin() as db:
                sid=s.active_id(db);sim=s.config(db,'sim:'+sid) if sid else None
                changed=bool(sim and sim['status']=='running')
                if changed: sim=s.tick(db,sid,sim['speed'])
                return (sim['clock'] if sim else 0),changed
        clock,changed=await asyncio.to_thread(advance)
        if changed:STATE_VERSION+=1
        version=STATE_VERSION
        sockets=list(connections.items())
        if sockets:
            valid=await asyncio.to_thread(active_sessions,{key for _,key in sockets})
            for ws,key in sockets:
                if ws not in connections:continue
                try:
                    if key not in valid:
                        connections.pop(ws,None)
                        await ws.close(code=4401)
                    elif version!=last_version:
                        await asyncio.wait_for(ws.send_json({'type':'state_changed','clock':clock}),timeout=2)
                except (RuntimeError,TimeoutError,WebSocketDisconnect):
                    connections.pop(ws,None)
        last_version=version

@asynccontextmanager
async def lifespan(app):
    with s.LOCK, SessionLocal.begin() as db:s.seed(db)
    task=asyncio.create_task(simulation_loop())
    yield
    task.cancel()
    try:await task
    except asyncio.CancelledError:pass
    for ws in list(connections):await ws.close()

app=FastAPI(title='ResQ-Dispatch local synthetic operations API',version='1.0.0',lifespan=lifespan)
origins=['http://localhost:5173','http://127.0.0.1:5173','http://localhost:8000','http://127.0.0.1:8000','http://localhost:4173','http://127.0.0.1:4173']
app.add_middleware(CORSMiddleware,allow_origins=origins,allow_credentials=True,allow_methods=['GET','POST','PATCH','DELETE'],allow_headers=['Content-Type'])

@app.middleware('http')
async def same_origin(request,call_next):
    global STATE_VERSION
    if request.method in ['POST','PATCH','DELETE'] and request.headers.get('origin') and request.headers['origin'] not in origins:
        return Response('Untrusted request origin',status_code=403)
    response=await call_next(request)
    if request.method in ['POST','PATCH','DELETE'] and response.status_code<400:STATE_VERSION+=1
    response.headers['X-Content-Type-Options']='nosniff'
    response.headers['Cache-Control']='no-store'
    return response

@app.exception_handler(ValueError)
async def validation_error(request,error):
    from fastapi.responses import JSONResponse
    return JSONResponse(status_code=422,content={'detail':str(error)})

@app.exception_handler(RuntimeError)
async def service_unavailable(request,error):
    from fastapi.responses import JSONResponse
    return JSONResponse(status_code=503,content={'detail':str(error)})

def db_dep(request:Request):
    if request.method=='GET' and not request.url.path.startswith('/api/reports/'):
        with ReadSession(db_engine) as db:
            yield db
        return
    with s.LOCK, SessionLocal.begin() as db:
        yield db

def session_key(request):
    token=request.cookies.get('resq_session')
    return hashlib.sha256(token.encode()).hexdigest() if token else None

def active_sessions(keys):
    with ReadSession(db_engine) as db:
        return set(db.scalars(select(Session.id).where(Session.id.in_(keys),Session.expires>now())))

def authenticated(request:Request,db=Depends(db_dep,scope='function')):
    key=session_key(request)
    session=db.get(Session,key) if key else None
    if not session or session.expires<now():raise HTTPException(401,'Sign in required')
    return s.require(db,User,session.user_id)

def roles(*allowed):
    def check(user=Depends(authenticated)):
        if user.role!='admin' and user.role not in allowed:raise HTTPException(403,'Your role does not permit this action')
        return user
    return check

@app.get('/api/health')
def health():return {'status':'healthy','synthetic':True,'engine_available':cpp.executable() is not None}

@app.post('/api/auth/login')
def login(data:dict,response:Response,request:Request,db=Depends(db_dep,scope='function')):
    address=request.client.host if request.client else 'local'
    stamp=time.monotonic()
    while login_failures and next(iter(login_failures.values()))[0]<=stamp-LOGIN_WINDOW_SECONDS:
        login_failures.popitem(last=False)
    first_failure,failures=login_failures.get(address,(stamp,0))
    if failures>=LOGIN_FAILURE_LIMIT:
        raise HTTPException(429,'Too many sign-in attempts. Try again shortly.',
                            headers={'Retry-After':str(max(1,math.ceil(first_failure+LOGIN_WINDOW_SECONDS-stamp)))})
    username=data.get('username')
    password=data.get('password')
    user=db.scalar(select(User).where(User.username==username)) if isinstance(username,str) and len(username)<=50 else None
    if not user or not isinstance(password,str) or len(password)>1024 or not s.password_valid(password,user.password_hash):
        if address not in login_failures and len(login_failures)>=2048:
            login_failures.popitem(last=False)
        login_failures[address]=(first_failure,failures+1)
        raise HTTPException(401,'Invalid credentials')
    login_failures.pop(address,None)
    db.execute(delete(Session).where(Session.expires<=now()))
    token=secrets.token_urlsafe(32)
    db.add(Session(id=hashlib.sha256(token.encode()).hexdigest(),user_id=user.id,expires=(datetime.now(timezone.utc)+timedelta(hours=8)).isoformat()))
    response.set_cookie('resq_session',token,httponly=True,samesite='strict',secure=request.url.scheme=='https',max_age=28800)
    s.audit(db,user,'auth.login',user.id)
    return {'user':{'id':user.id,'username':user.username,'role':user.role}}

@app.post('/api/auth/logout')
def logout(request:Request,response:Response,db=Depends(db_dep,scope='function')):
    token=request.cookies.get('resq_session')
    if token:
        session=db.get(Session,hashlib.sha256(token.encode()).hexdigest())
        if session:db.delete(session)
    response.delete_cookie('resq_session');return {'ok':True}

@app.get('/api/auth/me')
def me(user=Depends(authenticated)):return {'id':user.id,'username':user.username,'role':user.role}

@app.get('/api/state')
def get_state(user=Depends(authenticated),db=Depends(db_dep,scope='function')):return s.state(db,user)

@app.get('/api/incidents')
def incidents(user=Depends(authenticated),db=Depends(db_dep,scope='function')):return [s.payload(i) for i in s.rows(db,Incident,s.active_id(db))]

@app.post('/api/incidents',status_code=201)
def create(data:IncidentInput,user=Depends(roles('dispatcher')),db=Depends(db_dep,scope='function')):
    sid=s.active_id(db)
    duplicates=[i.id for i in s.rows(db,Incident,sid) if i.data['node_id']==data.node_id and i.data['type']==data.type and i.status not in s.TERMINAL]
    inc=s.create_incident(db,data,sid)
    if duplicates:inc.data={**inc.data,'validation_warnings':['Potential duplicate: '+', '.join(duplicates)]}
    s.audit(db,user,'incident.create',inc.id,scenario_id=sid)
    return s.payload(inc)

@app.patch('/api/incidents/{incident_id}')
def update_incident(incident_id:str,data:dict,user=Depends(roles('dispatcher')),db=Depends(db_dep,scope='function')):
    inc=s.require(db,Incident,incident_id)
    if inc.status in s.TERMINAL:s.fail('Completed/cancelled incident is immutable')
    allowed={'title','description','severity','affected','location','note'}
    if set(data)-allowed:s.fail('Unsupported incident field',422)
    if 'severity' in data and data['severity'] not in ['CRITICAL','HIGH','MEDIUM','LOW']:s.fail('Invalid severity',422)
    if 'affected' in data and (not isinstance(data['affected'],int) or not 1<=data['affected']<=10000):s.fail('Affected must be 1..10000',422)
    for field in ['title','description','location','note']:
        if field in data and (not isinstance(data[field],str) or not 1<=len(data[field])<=3000):s.fail('Invalid text field',422)
    note=data.pop('note',None)
    inc.data={**inc.data,**data,'notes':inc.data.get('notes',[])+([{'text':note,'user':user.username,'time':now()}] if note else [])}
    clock=s.config(db,'sim:'+inc.scenario_id)['clock']
    inc.data={**inc.data,'priority_score':s.priority(inc.data['severity'],inc.data['affected'],max(0,clock-inc.data['arrival_time'])/60,s.config(db,'settings'))}
    s.add_history(inc,'Incident updated',user);s.audit(db,user,'incident.update',inc.id,json.dumps(data),inc.scenario_id)
    return s.payload(inc)

@app.delete('/api/incidents/{incident_id}')
def delete_incident(incident_id:str,user=Depends(roles('dispatcher')),db=Depends(db_dep,scope='function')):
    inc=s.require(db,Incident,incident_id)
    if inc.assigned_team:s.fail('Cancel active assignment before deletion')
    # Soft deletion preserves foreign-key references and audit history.
    if inc.status not in s.TERMINAL:s.transition(db,inc,'CANCELLED',user,'Incident deleted by operator')
    inc.data={**inc.data,'deleted':True};s.audit(db,user,'incident.delete',inc.id,scenario_id=inc.scenario_id)
    return {'ok':True}

@app.post('/api/incidents/{incident_id}/transition')
def status(incident_id:str,data:dict,user=Depends(roles('dispatcher')),db=Depends(db_dep,scope='function')):
    return s.transition(db,s.require(db,Incident,incident_id),str(data.get('status','')),user,str(data.get('note','')),release_assignment=data.get('release_assignment') is True)

@app.post('/api/incidents/{incident_id}/recommend')
def recommendation(incident_id:str,user=Depends(roles('dispatcher')),db=Depends(db_dep,scope='function')):
    return s.recommend(db,s.require(db,Incident,incident_id),user)

@app.post('/api/incidents/{incident_id}/dispatch')
def commit_dispatch(incident_id:str,data:dict,user=Depends(roles('dispatcher')),db=Depends(db_dep,scope='function')):
    return s.dispatch(db,s.require(db,Incident,incident_id),str(data.get('team_id','')),user,data.get('recommendation_id'))

@app.post('/api/incidents/{incident_id}/reassign')
def reassign(incident_id:str,data:dict,user=Depends(roles('dispatcher')),db=Depends(db_dep,scope='function')):
    inc=s.require(db,Incident,incident_id)
    if inc.status not in s.ACTIVE:s.fail('Only active assignments may be reassigned')
    return s.dispatch(db,inc,str(data.get('team_id','')),user,reassignment=True)

@app.post('/api/recommendations/{rec_id}/reject')
def reject(rec_id:str,data:dict,user=Depends(roles('dispatcher')),db=Depends(db_dep,scope='function')):
    rec=s.require(db,Record,rec_id)
    if rec.kind!='recommendation' or rec.data['status']!='proposed':s.fail('Recommendation is not pending')
    rec.data={**rec.data,'status':'rejected','reason':str(data.get('reason','Operator rejected'))}
    s.audit(db,user,'dispatch.reject',rec.id,rec.data['reason'],rec.scenario_id)
    return s.payload(rec)

@app.get('/api/scenarios')
def scenarios(user=Depends(authenticated),db=Depends(db_dep,scope='function')):
    return [{'id':x.id,'name':x.name,**x.data} for x in db.scalars(select(Scenario))]

@app.post('/api/scenarios/generate')
def generate(data:ScenarioInput,user=Depends(roles('dispatcher')),db=Depends(db_dep,scope='function')):
    sc=s.generate(db,data,user);return {'id':sc.id,'name':sc.name,**sc.data}

@app.post('/api/scenarios/{scenario_id}/activate')
def activate(scenario_id:str,user=Depends(roles('dispatcher')),db=Depends(db_dep,scope='function')):
    s.require(db,Scenario,scenario_id)
    old=s.active_id(db)
    old_sim=s.config(db,'sim:'+old)
    if old_sim and old_sim['status']=='running':s.put_config(db,'sim:'+old,{**old_sim,'status':'paused'})
    s.put_config(db,'active_scenario',{'id':scenario_id});s.audit(db,user,'scenario.activate',scenario_id,scenario_id=scenario_id)
    return {'ok':True}

@app.post('/api/simulation/control')
def control(data:dict,user=Depends(roles('dispatcher')),db=Depends(db_dep,scope='function')):
    sid=s.active_id(db);sim=s.config(db,'sim:'+sid);action=data.get('action');speed=data.get('speed',sim['speed'])
    if speed not in [.5,1,2,5,10]:s.fail('Invalid simulation speed',422)
    auto_stop=data.get('auto_stop',sim.get('auto_stop',False));duration=data.get('duration',sim.get('duration',3600))
    if not isinstance(auto_stop,bool):s.fail('auto_stop must be true or false',422)
    if isinstance(duration,bool) or not isinstance(duration,(int,float)) or not math.isfinite(duration) or not 60<=duration<=86400:s.fail('Timed duration must be 60..86400 seconds',422)
    if auto_stop and action in ['configure','start','resume'] and duration<=sim['clock']:s.fail('Timed end has already been reached. Choose a later end time, switch to Continuous, or reset the scenario.')
    sim={**sim,'speed':speed,'auto_stop':auto_stop,'duration':duration}
    states={'start':'running','resume':'running','pause':'paused','stop':'stopped'}
    if action in states:sim['status']=states[action]
    elif action=='step':
        if sim['status']=='running':s.fail('Pause before single stepping')
        s.put_config(db,'sim:'+sid,sim);sim=s.tick(db,sid,5*speed)
    elif action=='reset':
        old=s.require(db,Scenario,sid)
        s.put_config(db,'sim:'+sid,{**sim,'status':'stopped'})
        spec=ScenarioInput.model_validate({**{k:v for k,v in old.data.items() if k in ScenarioInput.model_fields},'auto_stop':sim['auto_stop'],'duration':sim['duration']})
        new=s.generate(db,spec,user)
        sid=new.id;sim=s.config(db,'sim:'+sid)
    elif action not in ['speed','configure']:s.fail('Unknown simulation action',422)
    s.put_config(db,'sim:'+sid,sim);s.record(db,'event',{'action':action,'clock':sim['clock'],'speed':speed,'auto_stop':sim['auto_stop'],'duration':sim['duration']},sid);s.audit(db,user,'simulation.'+str(action),sid,scenario_id=sid)
    return sim

@app.post('/api/resources',status_code=201)
def add_resource(data:dict,user=Depends(roles('resource_manager')),db=Depends(db_dep,scope='function')):
    total=data.get('total',0)
    if not isinstance(total,int) or not 0<=total<=1000000 or not data.get('name') or not data.get('category'):s.fail('Valid name, category and nonnegative total required',422)
    obj=Resource(id=s.uid('RES'),scenario_id=s.active_id(db),category=str(data['category']),total=total,available=total,data={'name':str(data['name']),'unit':'units','synthetic':True})
    db.add(obj);s.audit(db,user,'resource.create',obj.id,scenario_id=obj.scenario_id);return s.payload(obj)

@app.patch('/api/resources/{resource_id}')
def update_resource(resource_id:str,data:dict,user=Depends(roles('resource_manager')),db=Depends(db_dep,scope='function')):
    obj=s.require(db,Resource,resource_id);used=obj.total-obj.available;total=data.get('total',obj.total)
    if not isinstance(total,int) or total<used or total>1000000:s.fail('Stock cannot be lower than committed inventory',422)
    if 'available' in data and data['available']!=total-used:s.fail('Availability is derived from total minus active allocations',422)
    obj.total=total;obj.available=total-used
    if 'name' in data:obj.data={**obj.data,'name':str(data['name'])}
    if obj.available<5:s.notification(db,'Resource shortage: '+obj.data['name'],'warning',obj.id,obj.scenario_id)
    s.audit(db,user,'resource.update',obj.id,json.dumps(data),obj.scenario_id);return s.payload(obj)

@app.post('/api/teams',status_code=201)
def add_team(data:dict,user=Depends(roles('resource_manager')),db=Depends(db_dep,scope='function')):
    sid=s.active_id(db);nid=str(data.get('node_id','N40'));n=s.node(db,nid,sid);caps=data.get('capabilities',['rescue'])
    if not caps or not isinstance(caps,list) or not all(c in ['medical','rescue','fire'] for c in caps):s.fail('Invalid capabilities',422)
    if len(s.rows(db,Team,sid))>=200:s.fail('A scenario supports up to 200 response teams',422)
    obj=Team(id=s.uid('TEAM'),scenario_id=sid,available=True,data={'name':str(data.get('name','Relief unit')),'capabilities':caps,'node_id':nid,'x':n['x'],'y':n['y'],'vehicle':'rescue','synthetic':True})
    db.add(obj);s.audit(db,user,'team.create',obj.id,scenario_id=sid);return s.payload(obj)

@app.patch('/api/teams/{team_id}')
def update_team(team_id:str,data:dict,user=Depends(roles('resource_manager')),db=Depends(db_dep,scope='function')):
    obj=s.require(db,Team,team_id)
    if obj.assigned_incident and data.get('available'):s.fail('Cannot release a team with an active assignment')
    if 'available' in data:
        if not isinstance(data['available'],bool):s.fail('Availability must be boolean',422)
        obj.available=data['available']
    if 'name' in data:obj.data={**obj.data,'name':str(data['name'])}
    s.audit(db,user,'team.update',obj.id,json.dumps(data),obj.scenario_id);return s.payload(obj)

@app.patch('/api/shelters/{shelter_id}')
def update_shelter(shelter_id:str,data:dict,user=Depends(roles('resource_manager')),db=Depends(db_dep,scope='function')):
    obj=s.require(db,Shelter,shelter_id);capacity=data.get('capacity',obj.capacity)
    if not isinstance(capacity,int) or not obj.occupancy<=capacity<=100000:s.fail('Capacity cannot be below current occupancy',422)
    if data.get('status',obj.data['status']) not in ['OPEN','CLOSED']:s.fail('Invalid shelter status',422)
    obj.capacity=capacity;obj.data={**obj.data,'status':data.get('status',obj.data['status'])};s.audit(db,user,'shelter.update',obj.id,json.dumps(data),obj.scenario_id)
    return s.payload(obj)

@app.post('/api/shelters/{shelter_id}/allocate')
def shelter_allocate(shelter_id:str,data:dict,user=Depends(roles('resource_manager')),db=Depends(db_dep,scope='function')):
    obj=s.require(db,Shelter,shelter_id);people=data.get('people',0);group=str(data.get('group_id','')).strip()
    if not group or not isinstance(people,int) or isinstance(people,bool) or people<=0:s.fail('Positive group size and group_id required',422)
    if db.scalar(select(ShelterAssignment).where(ShelterAssignment.scenario_id==obj.scenario_id,ShelterAssignment.group_id==group,ShelterAssignment.active.is_(True))):s.fail('Group already has an assignment')
    if obj.data['status']!='OPEN' or people>obj.capacity-obj.occupancy:s.fail('Shelter closed or insufficient capacity')
    if data.get('accessible') and not obj.data['accessible']:s.fail('Shelter does not provide required accessibility')
    if not set(data.get('facilities',[])).issubset(obj.data['facilities']):s.fail('Shelter lacks required facilities')
    a=ShelterAssignment(id=s.uid('SA'),shelter_id=obj.id,scenario_id=obj.scenario_id,group_id=group,people=people,active=True);db.add(a);obj.occupancy+=people
    s.audit(db,user,'shelter.allocate',obj.id,f'{people} people, group {group}',obj.scenario_id)
    if obj.occupancy/obj.capacity>=.85:s.notification(db,'Shelter nearly full: '+obj.data['name'],'warning',obj.id,obj.scenario_id)
    return {'id':a.id,'shelter':s.payload(obj),'group_id':group,'people':people}

@app.delete('/api/shelter-assignments/{assignment_id}')
def shelter_release(assignment_id:str,user=Depends(roles('resource_manager')),db=Depends(db_dep,scope='function')):
    a=s.require(db,ShelterAssignment,assignment_id)
    if not a.active:s.fail('Group has already departed')
    shelter=s.require(db,Shelter,a.shelter_id);shelter.occupancy-=a.people;a.active=False
    s.audit(db,user,'shelter.release',shelter.id,a.group_id,shelter.scenario_id);return {'ok':True}

@app.patch('/api/roads/{road_id}')
def road_update(road_id:str,data:dict,user=Depends(roles('dispatcher')),db=Depends(db_dep,scope='function')):
    obj=s.require(db,Record,road_id)
    if obj.kind!='road':s.fail('Road not found',404)
    if not isinstance(data.get('blocked'),bool):s.fail('blocked must be a boolean',422)
    obj.data={**obj.data,'blocked':data['blocked']}
    # Invalidate proposed recommendations rather than silently changing approved plans.
    for rec in db.scalars(select(Record).where(Record.kind=='recommendation',Record.scenario_id==obj.scenario_id)):
        if rec.data['status']=='proposed':rec.data={**rec.data,'status':'stale'}
    if data['blocked']:
        for team in s.rows(db,Team,obj.scenario_id):
            if not team.assigned_incident:continue
            rt=team.data.get('route',{})
            if obj.id in rt.get('edge_ids',[]):
                inc=s.require(db,Incident,team.assigned_incident)
                if inc.status in ['ASSIGNED','EN_ROUTE'] or (inc.status=='ESCALATED' and inc.data.get('escalated_phase')!='ON_SITE'):
                    # Stop affected simulated movement and require an explicit new plan.
                    nearest=min(s.records(db,'node',obj.scenario_id),key=lambda n:(n['x']-team.data['x'])**2+(n['y']-team.data['y'])**2)
                    team.data={**team.data,'node_id':nearest['id'],'x':nearest['x'],'y':nearest['y']}
                    s.transition(db,inc,'BLOCKED',user,'Approved route blocked; resources released and operator replanning required.')
                    s.notification(db,'Assignment requires replanning after road blockage','warning',inc.id,obj.scenario_id)
    s.notification(db,'Road blocked: '+obj.data.get('name',obj.id) if data['blocked'] else 'Road reopened: '+obj.data.get('name',obj.id),'warning' if data['blocked'] else 'info',obj.id,obj.scenario_id)
    s.audit(db,user,'road.update',obj.id,str(data['blocked']),obj.scenario_id)
    return s.payload(obj)

@app.post('/api/routes')
def routing(data:dict,user=Depends(authenticated),db=Depends(db_dep,scope='function')):
    sid=s.active_id(db);s.node(db,str(data.get('start')),sid);s.node(db,str(data.get('goal')),sid)
    rt=s.route(db,sid,str(data['start']),str(data['goal']),str(data.get('algorithm','dijkstra')),data.get('vehicle'))
    s.record(db,'route',rt,sid);return rt

@app.post('/api/algorithms/run')
def algorithm(data:dict,request:Request):
    with ReadSession(db_engine) as db:
        authenticated(request,db)
        sid=s.active_id(db)
    started=time.perf_counter()
    result=cpp.run(data)
    elapsed=round((time.perf_counter()-started)*1000,3)
    with s.LOCK,SessionLocal.begin() as db:
        authenticated(request,db)
        s.record(db,'algorithm_result',{'input':data,'result':result,'execution_ms':elapsed},sid)
        if data.get('operation')=='deadlock' and result.get('deadlocked'):
            s.notification(db,'Deadlock detected in laboratory dependency graph','warning',scenario_id=sid)
        if data.get('operation')=='banker' and not result.get('safe',True):
            s.notification(db,'Unsafe allocation detected in laboratory safety model','warning',scenario_id=sid)
    return result

@app.get('/api/analytics')
def analytics(user=Depends(authenticated),db=Depends(db_dep,scope='function')):
    sid=s.active_id(db);return {**s.metrics(db,sid),'events':s.records(db,'event',sid),'algorithms':s.records(db,'algorithm_result',sid),'shelters':[s.payload(x) for x in s.rows(db,Shelter,sid)]}

@app.post('/api/what-if')
def whatif(data:dict,user=Depends(authenticated),db=Depends(db_dep,scope='function')):
    sid=s.active_id(db);incidents=s.rows(db,Incident,sid);teams=s.rows(db,Team,sid);mult=float(data.get('incident_multiplier',1));extra=int(data.get('extra_teams',0));stock=float(data.get('supply_multiplier',1));capacity=int(data.get('shelter_capacity_delta',0))
    if not .1<=mult<=10 or not -len(teams)+1<=extra<=100 or not 0<=stock<=10 or not -100000<=capacity<=100000:s.fail('Comparison parameters outside permitted range',422)
    import math
    jobs=[{'id':i.id,'arrival':max(0,math.ceil(i.data['arrival_time']/60)),'burst':max(1,math.ceil(i.data['service_duration'])),'priority':5-{'CRITICAL':4,'HIGH':3,'MEDIUM':2,'LOW':1}[i.data['severity']]} for i in incidents]
    count=max(1,min(1000,int(len(jobs)*mult))) if jobs else 0;alternate=[{**jobs[index%len(jobs)],'id':f'ALT-{index}'} for index in range(count)]
    policy=str(data.get('algorithm','PRIORITY'))
    baseline=cpp.run({'operation':'schedule','algorithm':policy,'jobs':jobs,'workers':max(1,len(teams)),'quantum':3})
    modified=cpp.run({'operation':'schedule','algorithm':policy,'jobs':alternate,'workers':len(teams)+extra,'quantum':3})
    baseline_stock={r.category:r.available for r in s.rows(db,Resource,sid)};alternate_stock={k:int(v*stock) for k,v in baseline_stock.items()}
    demand={k:sum(i.data['required_resources'].get(k,0) for i in incidents)*mult for k in baseline_stock}
    before_shelter=sum(x.capacity-x.occupancy for x in s.rows(db,Shelter,sid));affected=sum(i.data['affected'] for i in incidents)
    result={'baseline':baseline['metrics'],'modified':modified['metrics'],'parameters':data,'baseline_resources':baseline_stock,'modified_resources':alternate_stock,'shortages':{k:round(max(0,demand[k]-v)) for k,v in alternate_stock.items() if demand[k]>v},'baseline_unallocated_people':max(0,affected-before_shelter),'modified_unallocated_people':max(0,int(affected*mult)-max(0,before_shelter+capacity)),'explanation':'Independent educational schedule comparison. Arrival and service times are rounded up to whole simulated minutes; routing, capability constraints, and medically validated prioritization are not modeled by this scheduler. Operational assignments are unchanged.'}
    rec=s.record(db,'what_if',result,sid);s.audit(db,user,'analysis.what_if',rec.id,scenario_id=sid);return {'id':rec.id,**result}

@app.get('/api/what-if')
def comparisons(user=Depends(authenticated),db=Depends(db_dep,scope='function')):return s.records(db,'what_if',s.active_id(db))

@app.get('/api/audit')
def audit(user=Depends(authenticated),db=Depends(db_dep,scope='function')):return s.records(db,'audit',s.active_id(db))

@app.patch('/api/notifications/{notification_id}')
def notification_update(notification_id:str,data:dict,user=Depends(authenticated),db=Depends(db_dep,scope='function')):
    obj=s.require(db,Record,notification_id)
    if obj.kind!='notification':s.fail('Notification not found',404)
    if set(data)-{'read','dismissed'} or not all(isinstance(v,bool) for v in data.values()):s.fail('Invalid notification update',422)
    obj.data={**obj.data,**data};return s.payload(obj)

@app.patch('/api/settings')
def settings(data:dict,user=Depends(roles()),db=Depends(db_dep,scope='function')):
    current=s.config(db,'settings')
    if set(data)-set(current) or not all(isinstance(v,(float,int)) and 0<=v<=1000 for v in data.values()):s.fail('Invalid priority weights',422)
    current={**current,**data};s.put_config(db,'settings',current)
    sid=s.active_id(db);clock=s.config(db,'sim:'+sid)['clock']
    for inc in s.rows(db,Incident,sid):
        waiting=max(0,clock-inc.data['arrival_time'])/60
        inc.data={**inc.data,'priority_score':s.priority(inc.data['severity'],inc.data['affected'],waiting,current)}
    s.audit(db,user,'settings.update','settings',json.dumps(data),sid);return current

@app.get('/api/users')
def users(user=Depends(roles()),db=Depends(db_dep,scope='function')):return [{'id':u.id,'username':u.username,'role':u.role} for u in db.scalars(select(User))]

@app.post('/api/users',status_code=201)
def add_user(data:dict,user=Depends(roles()),db=Depends(db_dep,scope='function')):
    username=str(data.get('username','')).strip();password=str(data.get('password',''));role=data.get('role')
    if not 3<=len(username)<=50 or len(password)<12 or role not in ['admin','dispatcher','resource_manager','analyst']:s.fail('Username 3..50 chars, password >=12 chars and valid role required',422)
    if db.scalar(select(User).where(User.username==username)):s.fail('Username already exists')
    obj=User(id=s.uid('USR'),username=username,password_hash=s.password_hash(password),role=role);db.add(obj);s.audit(db,user,'user.create',obj.id);return {'id':obj.id,'username':obj.username,'role':obj.role}

@app.post('/api/auth/password')
def change_password(data:dict,response:Response,user=Depends(authenticated),db=Depends(db_dep,scope='function')):
    if not s.password_valid(str(data.get('current_password','')),user.password_hash):s.fail('Current password is incorrect',403)
    new=str(data.get('new_password',''))
    if len(new)<12:s.fail('New password must have at least 12 characters',422)
    user.password_hash=s.password_hash(new)
    db.execute(delete(Session).where(Session.user_id==user.id))
    response.delete_cookie('resq_session')
    s.audit(db,user,'user.password_change',user.id)
    return {'ok':True}

@app.patch('/api/users/{user_id}')
def update_user(user_id:str,data:dict,user=Depends(roles()),db=Depends(db_dep,scope='function')):
    obj=s.require(db,User,user_id)
    if set(data)-{'username','role','password'}:s.fail('Unsupported user field',422)
    if 'username' in data:
        username=str(data['username']).strip()
        if not 3<=len(username)<=50:s.fail('Username must have 3..50 characters',422)
        existing=db.scalar(select(User).where(User.username==username))
        if existing and existing.id!=obj.id:s.fail('Username already exists')
        obj.username=username
    if 'role' in data:
        if data['role'] not in ['admin','dispatcher','resource_manager','analyst']:s.fail('Invalid role',422)
        if obj.id==user.id and data['role']!='admin':s.fail('Cannot remove your own administrator role')
        obj.role=data['role']
    if 'password' in data:
        if len(str(data['password']))<12:s.fail('Password must have at least 12 characters',422)
        obj.password_hash=s.password_hash(str(data['password']))
        for session in db.scalars(select(Session).where(Session.user_id==obj.id)):db.delete(session)
    s.audit(db,user,'user.update',obj.id,','.join(data.keys()))
    return {'id':obj.id,'username':obj.username,'role':obj.role}

@app.delete('/api/users/{user_id}')
def remove_user(user_id:str,user=Depends(roles()),db=Depends(db_dep,scope='function')):
    obj=s.require(db,User,user_id)
    if obj.id==user.id:s.fail('Cannot delete your own administrator account')
    for session in db.scalars(select(Session).where(Session.user_id==obj.id)):db.delete(session)
    db.delete(obj);s.audit(db,user,'user.delete',user_id);return {'ok':True}

@app.patch('/api/warehouses/{warehouse_id}')
def warehouse_update(warehouse_id:str,data:dict,user=Depends(roles('resource_manager')),db=Depends(db_dep,scope='function')):
    obj=s.require(db,Record,warehouse_id)
    if obj.kind!='warehouse':s.fail('Warehouse not found',404)
    capacity=data.get('capacity',obj.data['capacity'])
    if not isinstance(capacity,int) or not obj.data['used']<=capacity<=10000000:s.fail('Capacity cannot be lower than committed storage',422)
    obj.data={**obj.data,'capacity':capacity,'name':str(data.get('name',obj.data['name']))}
    s.audit(db,user,'warehouse.update',obj.id,json.dumps(data),obj.scenario_id);return s.payload(obj)

@app.post('/api/warehouses/{warehouse_id}/storage')
def warehouse_storage(warehouse_id:str,data:dict,user=Depends(roles('resource_manager')),db=Depends(db_dep,scope='function')):
    obj=s.require(db,Record,warehouse_id)
    if obj.kind!='warehouse':s.fail('Warehouse not found',404)
    qty=data.get('quantity',0);action=data.get('action');label=str(data.get('label','Synthetic shipment'))
    if not isinstance(qty,int) or isinstance(qty,bool) or qty<=0 or action not in ['store','release']:s.fail('Positive quantity and store/release action required',422)
    used=obj.data['used']+(qty if action=='store' else -qty)
    if not 0<=used<=obj.data['capacity']:s.fail('Storage capacity exceeded or insufficient stored quantity')
    obj.data={**obj.data,'used':used,'storage_history':obj.data.get('storage_history',[])+[{'time':now(),'action':action,'quantity':qty,'label':label,'user':user.username}]}
    s.audit(db,user,'warehouse.'+action,obj.id,f'{qty} units: {label}',obj.scenario_id);return s.payload(obj)

@app.post('/api/import')
def imports(data:dict,user=Depends(roles('dispatcher')),db=Depends(db_dep,scope='function')):
    batch=data.get('incidents')
    if not isinstance(batch,list) or not 1<=len(batch)<=1000:s.fail('incidents must contain 1..1000 records',422)
    validated=[];errors=[];seen=set();sid=s.active_id(db)
    for index,item in enumerate(batch):
        try:
            value=IncidentInput.model_validate(item);s.node(db,value.node_id,sid)
            key=json.dumps(value.model_dump(),sort_keys=True,separators=(',',':'))
            if key in seen:raise ValueError('Duplicate row in import')
            seen.add(key)
            validated.append(value)
        except (ValidationError,ValueError,HTTPException) as error:errors.append({'row':index+1,'error':str(error)})
    if errors:raise HTTPException(422,errors)
    result=[s.create_incident(db,v,sid).id for v in validated];s.audit(db,user,'incident.import',sid,f'{len(result)} records',sid);return {'created':len(result),'ids':result}

@app.post('/api/import/csv')
async def import_csv(request:Request):
    def authorize():
        with ReadSession(db_engine) as db:
            roles('dispatcher')(authenticated(request,db))
    await asyncio.to_thread(authorize)
    body=bytearray()
    async for chunk in request.stream():
        if len(body)+len(chunk)>5_000_000:s.fail('CSV import is limited to 5 MB',413)
        body.extend(chunk)
    try:
        source=io.StringIO(body.decode('utf-8-sig'),newline='')
        if not source.readline().startswith('ResQ-Dispatch'):source.seek(0)
        parsed=[]
        for row in csv.DictReader(source,strict=True):
            item={key:value for key,value in row.items() if key in IncidentInput.model_fields and value not in ['',None]}
            for key in ['required_resources','capabilities']:
                if key in item:item[key]=json.loads(item[key])
            parsed.append(item)
            if len(parsed)>1000:s.fail('CSV import is limited to 1000 records',422)
        def persist():
            with s.LOCK,SessionLocal.begin() as db:
                user=roles('dispatcher')(authenticated(request,db))
                return imports({'incidents':parsed},user,db)
        return await asyncio.to_thread(persist)
    except (UnicodeDecodeError,csv.Error,json.JSONDecodeError) as error:s.fail('Malformed UTF-8 CSV: '+str(error),422)

def spreadsheet_cell(value):
    if isinstance(value,str) and value.lstrip().startswith(('=','+','-','@','Ã¯Â»Â¿')):
        return "'"+value
    return value

@app.get('/api/reports/{format}')
def report(format:str,user=Depends(authenticated),db=Depends(db_dep,scope='function')):
    data=s.state(db,user);stamp=now();header=f'ResQ-Dispatch | SYNTHETIC EDUCATIONAL DATA | {data["scenario"]["name"]} | {stamp}'
    if format=='json':content=json.dumps({'label':header,'assumptions':'Synthetic local operations; estimates are simulated minutes, not validated real dispatch predictions.','data':data},indent=2).encode();mime='application/json'
    elif format=='csv':
        output=io.StringIO();writer=csv.writer(output);writer.writerow([header]);writer.writerow(['id','type','severity','status','affected','location','assigned_team','synthetic','title','description','node_id','service_duration','mode','required_resources','capabilities'])
        for inc in data['incidents']:writer.writerow(map(spreadsheet_cell,[inc['id'],inc['type'],inc['severity'],inc['status'],inc['affected'],inc['location'],inc['assigned_team'],True,inc['title'],inc['description'],inc['node_id'],inc['service_duration'],inc['mode'],json.dumps(inc['required_resources']),json.dumps(inc['capabilities'])]))
        content=output.getvalue().encode('utf-8-sig');mime='text/csv'
    elif format=='pdf':
        from reportlab.pdfgen import canvas
        from reportlab.lib.pagesizes import A4
        output=io.BytesIO();pdf=canvas.Canvas(output,pagesize=A4);width,height=A4
        def title():
            pdf.setFont('Helvetica-Bold',18);pdf.drawString(36,height-45,'ResQ-Dispatch operations report');pdf.setFont('Helvetica',9);pdf.drawString(36,height-63,'SYNTHETIC EDUCATIONAL DATA - Not connected to emergency services');pdf.drawString(36,height-79,stamp);pdf.drawString(36,height-95,data['scenario']['name'])
        title();y=height-122;pdf.setFont('Helvetica',10)
        for key in ['total','active','critical','completed','available_responders','utilization','average_waiting','estimated_response_time']:
            pdf.drawString(36,y,f'{key.replace("_"," ").title()}: {data["metrics"][key]}');y-=16
        y-=14;pdf.setFont('Helvetica-Bold',10);pdf.drawString(36,y,'Incident summary');y-=20;pdf.setFont('Helvetica',8)
        for inc in data['incidents']:
            if y<50:pdf.showPage();title();y=height-125;pdf.setFont('Helvetica',8)
            text=f'{inc["id"]} | {inc["type"]} | {inc["severity"]} | {inc["status"]} | affected {inc["affected"]}'
            pdf.drawString(36,y,text[:120]);y-=14
        pdf.save();content=output.getvalue();mime='application/pdf'
    else:s.fail('Choose json, csv or pdf',422)
    s.record(db,'report',{'format':format,'generated_at':stamp,'bytes':len(content),'scenario':data['scenario']['id']},s.active_id(db));s.audit(db,user,'report.export',format,scenario_id=s.active_id(db))
    return Response(content,media_type=mime,headers={'Content-Disposition':f'attachment; filename="resq-operations.{format}"'})

@app.websocket('/ws')
async def websocket(ws:WebSocket):
    if ws.headers.get('origin') and ws.headers['origin'] not in origins:
        await ws.close(code=4403);return
    key=session_key(ws)
    def check_session():
        with ReadSession(db_engine) as db:
            session=db.get(Session,key) if key else None
            if session and session.expires>now():
                return s.config(db,'sim:'+s.active_id(db),{'clock':0})['clock']
    clock=await asyncio.to_thread(check_session)
    if clock is None:await ws.close(code=4401);return
    await ws.accept()
    try:
        await ws.send_json({'type':'state_changed','version':STATE_VERSION,'clock':clock})
        connections[ws]=key
        while True:await ws.receive_text()
    except WebSocketDisconnect:
        pass
    finally:
        connections.pop(ws,None)

if Path('frontend/dist').is_dir():
    from fastapi.staticfiles import StaticFiles
    app.mount('/',StaticFiles(directory='frontend/dist',html=True),name='frontend')
