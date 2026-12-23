import hashlib, hmac, secrets, random, math, json, threading
from datetime import datetime, timedelta, timezone
from sqlalchemy import delete, select
from fastapi import HTTPException
from .models import User, Session, Scenario, Incident, Team, Resource, Allocation, Shelter, ShelterAssignment, Record, now
from .schemas import IncidentInput, ScenarioInput
from . import engine as cpp

LOCK = threading.Lock()
ACTIVE = {'ASSIGNED','EN_ROUTE','ON_SITE'}
TERMINAL = {'COMPLETED','CANCELLED'}
TRANSITIONS = {
    'NEW': {'VALIDATING','CANCELLED','ESCALATED'}, 'VALIDATING': {'TRIAGED','CANCELLED','BLOCKED','ESCALATED'},
    'TRIAGED': {'PENDING','BLOCKED','ESCALATED','CANCELLED'}, 'PENDING': {'BLOCKED','ESCALATED','CANCELLED'},
    'ASSIGNED': {'EN_ROUTE','CANCELLED','BLOCKED','ESCALATED'}, 'EN_ROUTE': {'ON_SITE','BLOCKED','ESCALATED','CANCELLED'},
    'ON_SITE': {'COMPLETED','BLOCKED','ESCALATED','CANCELLED'}, 'BLOCKED': {'VALIDATING','PENDING','CANCELLED','ESCALATED'},
    'ESCALATED': {'VALIDATING','PENDING','EN_ROUTE','ON_SITE','COMPLETED','BLOCKED','CANCELLED'}, 'COMPLETED': set(), 'CANCELLED': set()
}

def uid(prefix): return f'{prefix}-{secrets.token_hex(5)}'
def fail(message, code=409): raise HTTPException(code, message)
def password_hash(password):
    salt = secrets.token_hex(16)
    return f'{salt}${hashlib.pbkdf2_hmac("sha256", password.encode(), bytes.fromhex(salt), 350000).hex()}'
def password_valid(password, stored):
    salt, expected = stored.split('$')
    return hmac.compare_digest(expected, hashlib.pbkdf2_hmac('sha256',password.encode(),bytes.fromhex(salt),350000).hex())
def record(db, kind, data, scenario_id=None):
    value = Record(id=uid(kind[:3].upper()),kind=kind,scenario_id=scenario_id,data={**data,'created_at':now()})
    db.add(value)
    return value
def audit(db, user, action, entity, details='', scenario_id=None):
    return record(db,'audit',{'user':user.username if hasattr(user,'username') else str(user),'action':action,'entity':entity,'details':details},scenario_id)
def notification(db, title, severity='info', entity=None, scenario_id=None):
    # Do not flood repeated identical unresolved alerts.
    existing = db.scalars(select(Record).where(Record.kind=='notification',Record.scenario_id==scenario_id)).all()
    if any(r.data.get('title')==title and not r.data.get('dismissed') for r in existing): return
    record(db,'notification',{'title':title,'severity':severity,'entity_id':entity,'read':False,'dismissed':False},scenario_id)
def config(db, key, default=None):
    r = db.get(Record,key)
    return r.data if r else default
def put_config(db,key,data):
    r=db.get(Record,key)
    if r: r.data=data
    else: db.add(Record(id=key,kind='config',data=data))
def active_id(db): return config(db,'active_scenario',{}) .get('id')
def require(db, model, entity_id):
    obj=db.get(model,entity_id)
    if not obj: fail('Record not found',404)
    return obj
def payload(obj):
    value = {'id':obj.id, **obj.data}
    if isinstance(obj,Incident): value.update(scenario_id=obj.scenario_id,status=obj.status,assigned_team=obj.assigned_team)
    elif isinstance(obj,Team): value.update(available=obj.available,assigned_incident=obj.assigned_incident)
    elif isinstance(obj,Resource): value.update(category=obj.category,total=obj.total,available=obj.available)
    elif isinstance(obj,Shelter): value.update(capacity=obj.capacity,occupancy=obj.occupancy,available=obj.capacity-obj.occupancy)
    return value
def rows(db,model,sid): return list(db.scalars(select(model).where(model.scenario_id==sid)))
def records(db,kind,sid,limit=None):
    query=select(Record).where(Record.kind==kind,Record.scenario_id==sid)
    if limit is None:
        return [payload(row) for row in db.scalars(query)]
    query=query.order_by(Record.data['created_at'].as_string().desc(),Record.id.desc()).limit(limit)
    return [payload(row) for row in reversed(db.scalars(query).all())]
def node(db,nid,sid):
    r=db.get(Record,f'{sid}:{nid}')
    if not r or r.kind!='node': fail('Unknown network node',422)
    return r.data

def create_incident(db, data, sid, identifier=None, arrival=None, status='NEW'):
    if not isinstance(data,IncidentInput): data=IncidentInput.model_validate(data)
    for category,qty in data.required_resources.items():
        if not category or isinstance(qty,bool) or qty <= 0 or qty>100000: fail('Resource quantities must be positive integers',422)
    n=node(db,data.node_id,sid)
    stamp=now()
    obj=Incident(id=identifier or uid('INC'),scenario_id=sid,status=status,data={**data.model_dump(),'x':n['x'],'y':n['y'],'arrival_time':arrival if arrival is not None else config(db,'sim:'+sid,{'clock':0})['clock'],'created_at':stamp,'updated_at':stamp,'synthetic':True,'assigned_operator':None,'priority_score':priority(data.severity,data.affected,0),'notes':[],'history':[{'time':stamp,'action':'Created','status':status}]})
    db.add(obj)
    if data.severity=='CRITICAL': notification(db,'Critical incident: '+data.title,'critical',obj.id,sid)
    return obj
def priority(severity,affected,waiting,weights=None):
    w=weights or {'severity_weight':20,'waiting_weight':.2,'population_weight':.5}
    return round({'CRITICAL':4,'HIGH':3,'MEDIUM':2,'LOW':1}[severity]*w['severity_weight']+waiting*w['waiting_weight']+affected*w['population_weight'],2)

def generate(db, spec, user='system'):
    rng=random.Random(spec.seed)
    sid=uid('SCN')
    title={'normal':'Metro operations','flood':'Don Valley flood response','earthquake':'Urban earthquake response','cyclone':'Coastal cyclone response','fire':'Downtown urban fire','event':'Waterfront festival operations','shortage':'Extreme resource shortage','roadblock':'Road blockage emergency','deadlock':'Deadlock laboratory','custom':'Custom city response'}[spec.template]
    scenario=Scenario(id=sid,name=title,data={**spec.model_dump(),'created_at':now(),'synthetic':True,'mode':'normal' if spec.template=='normal' else 'event' if spec.template=='event' else 'disaster'})
    db.add(scenario);db.flush()
    streets=['Bathurst St','Spadina Ave','University Ave','Bay St','Yonge St','Church St','Jarvis St','Sherbourne St','Parliament St']
    avenues=['Bloor St W','Harbord St','College St','Dundas St W','Queen St W','Richmond St','King St W','Front St','Queens Quay']
    for y in range(9):
        for x in range(9):
            nid=f'N{y*9+x}'
            db.add(Record(id=f'{sid}:{nid}',kind='node',scenario_id=sid,data={'id':nid,'x':80+x*105,'y':75+y*100,'name':f'{streets[x]} & {avenues[y]}'}))
    for y in range(9):
        for x in range(9):
            for dx,dy in [(1,0),(0,1)]:
                if x+dx>8 or y+dy>8: continue
                a,b=f'N{y*9+x}',f'N{(y+dy)*9+x+dx}';rid=uid('RD')
                db.add(Record(id=rid,kind='road',scenario_id=sid,data={'source':a,'target':b,'distance':round(rng.uniform(.35,.8),2),'travel_time':round(rng.uniform(1,3),2),'blocked':rng.random()<spec.road_blockage,'accessible':['ambulance','rescue','fire'],'name':streets[x] if dy else avenues[y]}))
    caps=[['medical'],['rescue'],['fire'],['medical','rescue']]
    for index in range(spec.teams):
        n=rng.randint(0,80);cap=caps[index%4];prefix='Medic' if 'medical' in cap else 'Fire' if 'fire' in cap else 'Rescue'
        db.add(Team(id=uid('TEAM'),scenario_id=sid,available=True,data={'name':f'{prefix} unit {index+1:02}','capabilities':cap,'node_id':f'N{n}','x':80+(n%9)*105,'y':75+(n//9)*100,'vehicle':'ambulance' if 'medical' in cap else 'fire' if 'fire' in cap else 'rescue','synthetic':True}))
    categories=[('medical_supplies','Medical supplies'),('food_kits','Food kits'),('water','Drinking water'),('fuel','Fuel reserves'),('rescue_equipment','Rescue equipment'),('ambulance','Ambulances'),('transport','Transport vehicles')]
    for cat,name in categories:
        qty=2 if spec.template=='shortage' else max(0,spec.supply_stock//(20 if cat in ['ambulance','transport'] else 1))
        db.add(Resource(id=uid('RES'),scenario_id=sid,category=cat,total=qty,available=qty,data={'name':name,'unit':'units','synthetic':True}))
    for index,n in enumerate([10,30,58,75]):
        db.add(Shelter(id=uid('SH'),scenario_id=sid,capacity=spec.shelter_capacity,occupancy=0,data={'name':['Trinity community shelter','Alexandra relief center','Riverdale reception hub','Harbourfront shelter'][index],'node_id':f'N{n}','x':80+n%9*105,'y':75+n//9*100,'accessible':index!=2,'facilities':['water','medical','families'] if index!=2 else ['water'],'status':'OPEN','synthetic':True}))
    record(db,'warehouse',{'name':'West logistics depot','capacity':max(2000,spec.supply_stock),'used':spec.supply_stock,'node_id':'N36','x':80,'y':475,'synthetic':True,'storage_history':[]},sid)
    db.flush()
    templates=[('Medical assistance','medical',{'medical_supplies':2},'Resident needs urgent medical assessment.'),('Road accident','rescue',{'rescue_equipment':1,'fuel':1},'Multi-vehicle collision reported at junction.'),('Structure fire','fire',{'rescue_equipment':2,'water':5},'Smoke and fire reported in residential building.'),('Evacuation request','rescue',{'food_kits':3,'water':3},'Residents request assisted evacuation to a safe shelter.'),('Utility failure','rescue',{'rescue_equipment':1},'Local power outage affecting vulnerable residents.'),('Crowd assistance','medical',{'medical_supplies':1},'Festival attendee requests assistance at medical station.')]
    for index in range(spec.count):
        typ,cap,resources,description=rng.choice(templates[:5] if spec.template!='event' else [templates[0],templates[5]])
        n=rng.randint(0,80);sev=rng.choices(['CRITICAL','HIGH','MEDIUM','LOW'],[12,30,40,18])[0]
        create_incident(db,IncidentInput(type=typ,title=typ,description=description,node_id=f'N{n}',severity=sev,affected=rng.randint(1,12),service_duration=rng.randint(8,35),required_resources=resources,capabilities=[cap],mode=scenario.data['mode'],location=f'{streets[n%9]} & {avenues[n//9]}'),sid,identifier=f'INC-{spec.seed:04}-{index+1:04}-{sid[-4:]}',arrival=index/spec.arrival_rate*60 if index>24 else 0,status='PENDING' if index<25 else 'NEW')
    put_config(db,'active_scenario',{'id':sid})
    put_config(db,'sim:'+sid,{'status':'stopped','clock':0,'speed':1,'tick':0,'seed':spec.seed,'duration':spec.duration,'auto_stop':spec.auto_stop})
    notification(db,f'{spec.count} synthetic incidents generated','info',sid,sid)
    audit(db,user,'scenario.generate',sid,f'{spec.template}, seed {spec.seed}, {spec.count} incidents',sid)
    return scenario

def seed(db):
    if not db.scalar(select(User.id).limit(1)):
        for role in ['admin','dispatcher','resource_manager','analyst']:
            db.add(User(id=uid('USR'),username=role,role=role,password_hash=password_hash('ResQ-Demo-2026!')))
    if not config(db,'settings'):
        put_config(db,'settings',{'severity_weight':20,'waiting_weight':.2,'population_weight':.5,'travel_weight':2})
    if not active_id(db): generate(db,ScenarioInput())

def route(db,sid,start,goal,algorithm='dijkstra',vehicle=None):
    if start==goal:return {'reachable':True,'path':[start],'edge_ids':[],'distance':0,'travel_time':0,'visited':1,'algorithm':algorithm}
    ns=records(db,'node',sid);rs=[{**e,'accessibility':e.get('accessibility',e.get('accessible',['ambulance','rescue','fire']))} for e in records(db,'road',sid)]
    request={'operation':'route','algorithm':algorithm,'nodes':ns,'edges':rs,'start':start,'goal':goal}
    if vehicle:request['vehicle']=vehicle
    return cpp.run(request)

def stock_feasible(db,inc):
    resources=rows(db,Resource,inc.scenario_id);need=inc.data['required_resources'];missing=[]
    for cat,qty in need.items():
        available=sum(r.available for r in resources if r.category==cat)
        if available<qty: missing.append(f'{cat}: need {qty}, available {available}')
    return missing

def dispatch_eligible(inc):
    if inc.status in {'TRIAGED','PENDING'}:
        return True
    if inc.status in {'ESCALATED','BLOCKED'}:
        for entry in reversed(inc.data.get('history',[])):
            if entry['status'] in {'TRIAGED','PENDING','VALIDATING','NEW'}:
                return entry['status'] in {'TRIAGED','PENDING'}
    return False

def recommend(db,inc,user):
    arrived=inc.data['arrival_time']<=config(db,'sim:'+inc.scenario_id)['clock']
    missing=stock_feasible(db,inc);rejected=[];choices=[]
    for team in rows(db,Team,inc.scenario_id):
        reason=None
        if not team.available: reason='Team unavailable'
        elif not set(inc.data['capabilities']).issubset(team.data['capabilities']): reason='Missing required capability'
        if reason:rejected.append({'team_id':team.id,'name':team.data['name'],'reason':reason});continue
        rt=route(db,inc.scenario_id,team.data['node_id'],inc.data['node_id'],vehicle=team.data.get('vehicle'))
        if not rt.get('reachable'):rejected.append({'team_id':team.id,'name':team.data['name'],'reason':'Road inaccessible'});continue
        choices.append({'team_id':team.id,'name':team.data['name'],'route':rt,'estimated_minutes':round(rt['travel_time'],2)})
    choices.sort(key=lambda x:x['estimated_minutes']);best=choices[0] if choices else None
    feasible=bool(arrived and best and not missing and not inc.assigned_team and dispatch_eligible(inc))
    explanation='; '.join(missing) if missing else f"{best['name']} has the required capability, is available, and has the shortest reachable travel time among eligible teams. Operator approval is required." if best else 'No compatible available team has an accessible route.'
    if not dispatch_eligible(inc):explanation=f'Incident must be validated and triaged before dispatch (current: {inc.status}). '+explanation
    if inc.assigned_team:explanation='Incident already has an active team. Review its progress or explicitly reassign to an eligible alternative. '+explanation
    if not arrived:explanation='Incident has not arrived on the simulation clock. Dispatch approval is blocked until its scheduled arrival. '+explanation
    shelters=[s for s in rows(db,Shelter,inc.scenario_id) if s.capacity-s.occupancy>=inc.data['affected'] and s.data['status']=='OPEN']
    travel_weight=config(db,'settings')['travel_weight']
    score=round(inc.data['priority_score']-(best['estimated_minutes']*travel_weight if best else 0),2)
    data={'incident_id':inc.id,'incident_updated_at':inc.data.get('updated_at'),'team_id':best['team_id'] if best else None,'route':best['route'] if best else None,'estimated_minutes':best['estimated_minutes'] if best else None,'alternatives':choices[1:],'feasible':feasible,'resource_feasible':not missing,'shortages':missing,'explanation':explanation,'rejected':rejected,'score':score,'score_explanation':f'Incident priority {inc.data["priority_score"]} minus travel minutes × travel weight {travel_weight}. Academic scoring only.','shelter':payload(shelters[0]) if shelters else None,'status':'proposed'}
    rec=record(db,'recommendation',data,inc.scenario_id)
    audit(db,user,'dispatch.recommend',inc.id,explanation,inc.scenario_id)
    return {'id':rec.id,**data}

def add_history(inc,action,user,status=None):
    inc.data={**inc.data,'updated_at':now(),'history':inc.data.get('history',[])+[{'time':now(),'action':action,'status':status or inc.status,'user':getattr(user,'username',str(user))}]}

def release(db,inc):
    for a in db.scalars(select(Allocation).where(Allocation.incident_id==inc.id,Allocation.active==True)):
        resource=require(db,Resource,a.resource_id);resource.available+=a.quantity;a.active=False
    if inc.assigned_team:
        team=require(db,Team,inc.assigned_team);team.available=True;team.assigned_incident=None
        team.data={k:v for k,v in team.data.items() if k not in ['route','route_progress','dispatch_clock']}
        inc.assigned_team=None

def dispatch(db,inc,team_id,user,recommendation_id=None,reassignment=False):
    if inc.data['arrival_time']>config(db,'sim:'+inc.scenario_id)['clock']:fail('Incident has not arrived on the simulation clock')
    if inc.assigned_team and not reassignment:fail('Incident already has an active assignment')
    if not reassignment and not dispatch_eligible(inc):fail('Validate and triage incident before dispatch')
    team=require(db,Team,team_id)
    if team.scenario_id!=inc.scenario_id or not team.available:fail('Team unavailable')
    if not set(inc.data['capabilities']).issubset(team.data['capabilities']):fail('Team lacks required capabilities')
    if reassignment: release(db,inc)
    missing=stock_feasible(db,inc)
    if missing:fail('Insufficient inventory: '+'; '.join(missing))
    rt=route(db,inc.scenario_id,team.data['node_id'],inc.data['node_id'],vehicle=team.data.get('vehicle'))
    if not rt['reachable']:fail('No accessible route')
    if recommendation_id:
        rec=require(db,Record,recommendation_id)
        if rec.kind!='recommendation' or rec.data['incident_id']!=inc.id or rec.data['status']!='proposed':fail('Recommendation is stale or already committed')
        reviewed=rec.data.get('route') or {}
        if not rec.data.get('feasible') or rec.data.get('team_id')!=team.id or rec.data.get('incident_updated_at')!=inc.data.get('updated_at'):
            fail('Recommendation does not match this dispatch. Request a new recommendation.')
        if any(reviewed.get(key)!=rt.get(key) for key in ('path','edge_ids','travel_time')):
            fail('The route changed. Request a new recommendation.')
        rec.data={**rec.data,'status':'approved','approved_by':user.username}
    for cat,qty in inc.data['required_resources'].items():
        remaining=qty
        for resource in rows(db,Resource,inc.scenario_id):
            if resource.category!=cat:continue
            take=min(remaining,resource.available)
            if take:
                resource.available-=take;remaining-=take
                db.add(Allocation(id=uid('AL'),incident_id=inc.id,resource_id=resource.id,quantity=take,active=True))
                if resource.available<5:notification(db,'Resource shortage: '+resource.data['name'],'warning',resource.id,inc.scenario_id)
            if not remaining:break
    sim=config(db,'sim:'+inc.scenario_id)
    team.available=False;team.assigned_incident=inc.id
    team.data={**team.data,'route':rt,'route_progress':0,'dispatch_clock':sim['clock'],'origin_node':team.data['node_id']}
    inc.assigned_team=team.id;inc.status='ASSIGNED';inc.data={**inc.data,'assigned_operator':user.username,'dispatch_clock':sim['clock'],'estimated_minutes':rt['travel_time'],'on_site_clock':None}
    add_history(inc,'Dispatch approved' if recommendation_id else 'Direct dispatch approved',user)
    record(db,'assignment',{'incident_id':inc.id,'team_id':team.id,'route':rt,'operator':user.username,'recommendation_id':recommendation_id},inc.scenario_id)
    audit(db,user,'dispatch.commit',inc.id,team.id,inc.scenario_id)
    return {'incident':payload(inc),'team':payload(team),'route':rt}

def transition(db,inc,status,user,note='',release_assignment=False,arrival_clock=None):
    if status not in TRANSITIONS.get(inc.status,set()):fail(f'Invalid transition: {inc.status} → {status}')
    if status in ['EN_ROUTE','ON_SITE','COMPLETED'] and not inc.assigned_team:fail('Active team assignment is required')
    if status=='COMPLETED' and inc.status=='ESCALATED' and inc.data.get('escalated_phase')!='ON_SITE':
        fail('The assigned team must be on site before completion.')
    if status=='TRIAGED' and (not inc.data['description'] or not inc.data['capabilities']):fail('Description and required capabilities must be validated')
    if inc.status=='ESCALATED' and status=='PENDING' and inc.assigned_team:fail('Use Restart validation in Triage before returning an assigned escalated incident to Pending.')
    if inc.status=='ESCALATED' and status=='VALIDATING' and inc.assigned_team:
        if not release_assignment:fail('Restarting validation releases the assigned team and reserved resources. Confirm Restart validation in Triage to continue.')
        release(db,inc)
        note=note or 'Escalated incident returned for validation; assigned team and reserved resources released.'
    if inc.status in {'ESCALATED','BLOCKED'} and status=='PENDING' and not dispatch_eligible(inc):
        fail('Restart validation and complete triage before returning to Pending.')
    if status=='ESCALATED' and inc.assigned_team:
        inc.data={**inc.data,'escalated_phase':inc.status}
    elif inc.status=='ESCALATED':
        inc.data={key:value for key,value in inc.data.items() if key!='escalated_phase'}
    if status=='ON_SITE':
        team=require(db,Team,inc.assigned_team)
        destination=node(db,inc.data['node_id'],inc.scenario_id)
        team.data={**team.data,'node_id':destination['id'],'x':destination['x'],'y':destination['y'],'route_progress':1}
        inc.data={**inc.data,'on_site_clock':arrival_clock if arrival_clock is not None else config(db,'sim:'+inc.scenario_id)['clock']}
    inc.status=status
    if status in TERMINAL: release(db,inc)
    if status=='BLOCKED' and inc.assigned_team:release(db,inc)
    add_history(inc,note or f'Status changed to {status}',user)
    audit(db,user,'incident.transition',inc.id,status,inc.scenario_id)
    if status=='COMPLETED':notification(db,'Resources returned after incident completion','success',inc.id,inc.scenario_id)
    return payload(inc)

def tick(db,sid,seconds=5):
    sim=config(db,'sim:'+sid)
    clock=sim['clock']+seconds
    # Legacy scenarios also default to continuous mode; only an explicit timed run ends automatically.
    if sim.get('auto_stop',False):clock=max(sim['clock'],min(clock,sim['duration']))
    sim={**sim,'clock':round(clock,2),'tick':sim['tick']+1}
    settings=config(db,'settings')
    for inc in rows(db,Incident,sid):
        if inc.status in TERMINAL: continue
        if inc.status=='NEW' and inc.data['arrival_time']<=sim['clock']:
            transition(db,inc,'VALIDATING','simulation','Synthetic incident arrived')
        if inc.assigned_team:
            team=require(db,Team,inc.assigned_team);rt=team.data.get('route',{});elapsed=(sim['clock']-inc.data.get('dispatch_clock',sim['clock']))/60
            travel=rt.get('travel_time',0)
            progress=min(1,elapsed/max(travel,.01));path=rt.get('path',[])
            on_site=inc.status=='ON_SITE' or (inc.status=='ESCALATED' and inc.data.get('escalated_phase')=='ON_SITE')
            if path and not on_site:
                position=progress*(len(path)-1);i=min(int(position),len(path)-1);a=node(db,path[i],sid);b=node(db,path[min(i+1,len(path)-1)],sid);part=position-i
                team.data={**team.data,'x':a['x']+(b['x']-a['x'])*part,'y':a['y']+(b['y']-a['y'])*part,'route_progress':progress}
            arrived_at=inc.data.get('dispatch_clock',sim['clock'])+travel*60
            if inc.status=='ASSIGNED':transition(db,inc,'EN_ROUTE','simulation')
            if not on_site and elapsed>=travel:
                if inc.status=='EN_ROUTE':
                    transition(db,inc,'ON_SITE','simulation',arrival_clock=arrived_at)
                elif inc.status=='ESCALATED':
                    destination=node(db,inc.data['node_id'],sid)
                    team.data={**team.data,'node_id':destination['id'],'x':destination['x'],'y':destination['y'],'route_progress':1}
                    inc.data={**inc.data,'escalated_phase':'ON_SITE','on_site_clock':arrived_at}
                on_site=True
            service_start=inc.data.get('on_site_clock')
            if on_site and sim['clock']-(service_start if service_start is not None else arrived_at)>=inc.data['service_duration']*60:
                transition(db,inc,'COMPLETED','simulation')
        waiting=max(0,sim['clock']-inc.data['arrival_time'])/60
        inc.data={**inc.data,'priority_score':priority(inc.data['severity'],inc.data['affected'],waiting,settings)}
        if waiting>30 and inc.status in ['PENDING','ESCALATED']:
            notification(db,'Incident waiting beyond 30 minutes','warning',inc.id,sid)
    if sim.get('auto_stop',False) and clock>=sim['duration']:
        sim['status']='completed';notification(db,'Simulation completed','success',sid,sid)
    put_config(db,'sim:'+sid,sim)
    record(db,'event',{'action':'tick','clock':sim['clock'],'seconds':seconds},sid)
    if sim['tick'] % 100 == 0:
        recent=select(Record.id).where(Record.kind=='event',Record.scenario_id==sid).order_by(
            Record.data['created_at'].as_string().desc(),Record.id.desc()).limit(1000)
        db.execute(delete(Record).where(Record.kind=='event',Record.scenario_id==sid,Record.id.not_in(recent)))
    return sim

def metrics(db,sid):
    incidents=rows(db,Incident,sid);teams=rows(db,Team,sid);resources=rows(db,Resource,sid);shelters=rows(db,Shelter,sid);clock=config(db,'sim:'+sid,{'clock':0})['clock']
    visible=[i for i in incidents if i.data['arrival_time']<=clock];active=[i for i in visible if i.status not in TERMINAL]
    by_severity={s:sum(i.data['severity']==s for i in visible) for s in ['CRITICAL','HIGH','MEDIUM','LOW']}
    by_type={typ:sum(i.data['type']==typ for i in visible) for typ in sorted({i.data['type'] for i in visible})}
    by_status={s:sum(i.status==s for i in visible) for s in TRANSITIONS}
    assigned=[i for i in incidents if i.data.get('dispatch_clock') is not None]
    response=[i.data.get('estimated_minutes',0) for i in assigned]
    waits=[max(0,(i.data.get('dispatch_clock',clock)-i.data['arrival_time'])/60) for i in visible]
    utilization=100*sum(not t.available for t in teams)/max(1,len(teams))
    return {'total':len(visible),'total_incidents':len(incidents),'active':len(active),'critical':sum(i.data['severity']=='CRITICAL' for i in active),'available_responders':sum(t.available for t in teams),'utilization':round(utilization,1),'operator_load':round(utilization,1),'completed':by_status['COMPLETED'],'pending':sum(i.status in ['NEW','VALIDATING','TRIAGED','PENDING','ESCALATED','BLOCKED'] for i in active),'unserved_demand':sum(i.data['affected'] for i in active if not i.assigned_team),'average_waiting':round(sum(waits)/max(1,len(waits)),2),'estimated_response_time':round(sum(response)/max(1,len(response)),2),'by_severity':by_severity,'by_type':by_type,'by_status':by_status,'shelter_occupancy':round(100*sum(s.occupancy for s in shelters)/max(1,sum(s.capacity for s in shelters)),1),'shortages':[r.data['name'] for r in resources if r.available<5],'assignment_success_rate':round(100*len(assigned)/max(1,len(visible)),1),'team_workload':[{'name':t.data['name'],'active':0 if t.available else 1} for t in teams],'resource_usage':[{'name':r.data['name'],'total':r.total,'used':r.total-r.available} for r in resources]}

def state(db,user):
    sid=active_id(db);scenario=require(db,Scenario,sid)
    ns=records(db,'node',sid)
    # Record identifiers are scenario-qualified internally; graph identifiers remain compact.
    for n in ns:n['id']=n['id'].split(':')[-1]
    return {'user':{'id':user.id,'username':user.username,'role':user.role},'scenario':{'id':sid,'name':scenario.name,**scenario.data},'scenarios':[{'id':s.id,'name':s.name,**s.data} for s in db.scalars(select(Scenario))],'incidents':[payload(i) for i in rows(db,Incident,sid)],'teams':[payload(t) for t in rows(db,Team,sid)],'resources':[payload(r) for r in rows(db,Resource,sid)],'shelters':[payload(s) for s in rows(db,Shelter,sid)],'shelter_assignments':[{'id':a.id,'shelter_id':a.shelter_id,'group_id':a.group_id,'people':a.people,'active':a.active} for a in db.scalars(select(ShelterAssignment).where(ShelterAssignment.scenario_id==sid))],'warehouses':records(db,'warehouse',sid),'nodes':ns,'roads':records(db,'road',sid),'notifications':records(db,'notification',sid),'audit':records(db,'audit',sid,limit=250),'events':records(db,'event',sid,limit=250),'simulation':config(db,'sim:'+sid),'metrics':metrics(db,sid),'settings':config(db,'settings'),'engine_available':cpp.executable() is not None}
