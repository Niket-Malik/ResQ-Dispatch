#!/usr/bin/env python3
"""Run the compiled engine against known results, invariants and timed workloads."""
import concurrent.futures
import json
import os
import pathlib
import subprocess
import sys
import time
import unittest

ROOT = pathlib.Path(__file__).resolve().parents[1]
BUILD = ROOT / 'build'
CANDIDATES = [BUILD / 'resq-engine.exe', BUILD / 'Release' / 'resq-engine.exe'] if sys.platform == 'win32' else [BUILD / 'resq-engine']
if len(sys.argv) > 1 and not sys.argv[1].startswith('-'):
    ENGINE = pathlib.Path(sys.argv.pop(1))
elif os.environ.get('RESQ_ENGINE'):
    ENGINE = pathlib.Path(os.environ['RESQ_ENGINE'])
else:
    ENGINE = next((path for path in CANDIDATES if path.is_file()), CANDIDATES[0])

def run(operation, **payload):
    process = subprocess.run([str(ENGINE)], input=json.dumps(dict(operation=operation, **payload)), capture_output=True, text=True, timeout=30)
    result = json.loads(process.stdout)
    if process.returncode:
        raise ValueError(result.get('error'))
    return result

JOBS = [dict(id='A', arrival=0, burst=8, priority=3), dict(id='B', arrival=1, burst=4, priority=1), dict(id='C', arrival=2, burst=2, priority=2)]

class EngineTests(unittest.TestCase):
    def test_fcfs_known_metrics(self):
        out = run('schedule', jobs=JOBS, algorithm='FCFS')
        self.assertEqual([j['completion'] for j in out['jobs']], [8,12,14])
        self.assertEqual(out['metrics']['average_waiting'], 17/3)
        self.assertEqual(out['metrics']['average_response'], 17/3)
        self.assertEqual(out['metrics']['utilization'], 100)

    def test_sjf_known_order(self):
        out = run('schedule', jobs=JOBS, algorithm='SJF')
        self.assertEqual([j['completion'] for j in out['jobs']], [8,14,10])

    def test_srtf_preempts(self):
        out = run('schedule', jobs=JOBS, algorithm='SRTF')
        self.assertEqual([j['completion'] for j in out['jobs']], [14,7,4])
        self.assertEqual(out['metrics']['average_waiting'], 8/3)

    def test_priority_preemption(self):
        out = run('schedule', jobs=JOBS, algorithm='PREEMPTIVE_PRIORITY')
        self.assertEqual([j['completion'] for j in out['jobs']], [14,5,7])

    def test_round_robin_known(self):
        out = run('schedule', jobs=[dict(id='A',burst=4),dict(id='B',burst=3)], algorithm='RR', quantum=2)
        self.assertEqual([j['completion'] for j in out['jobs']], [6,7])
        self.assertEqual([j['job'] for j in out['gantt']], ['A','B','A','B'])

    def test_every_schedule_matches_gantt(self):
        for algorithm in ['FCFS','SJF','PRIORITY','RR','SRTF','PREEMPTIVE_PRIORITY','MLFQ']:
            for workers in [1,3]:
                with self.subTest(algorithm=algorithm,workers=workers):
                    jobs = [dict(id=str(i), arrival=i%5, burst=i%7+1, priority=i%3) for i in range(16)]
                    out = run('schedule',jobs=jobs,algorithm=algorithm,workers=workers,context_switch=1,quantum=2,aging=4)
                    for job in out['jobs']:
                        segs=[g for g in out['gantt'] if g['job']==job['id']]
                        self.assertEqual(sum(g['end']-g['start'] for g in segs),job['burst'])
                        self.assertEqual(min(g['start'] for g in segs),job['start'])
                        self.assertEqual(max(g['end'] for g in segs),job['completion'])
                        self.assertEqual(job['turnaround'],job['waiting']+job['burst'])
                        self.assertGreaterEqual(job['waiting'],0)
                        for a in segs:
                            for b in segs:
                                if a is not b:
                                    self.assertTrue(a['end']<=b['start'] or b['end']<=a['start'])
                    for worker in range(workers):
                        segs=sorted([g for g in out['gantt'] if g['worker']==worker],key=lambda g:g['start'])
                        self.assertTrue(all(a['end']<=b['start'] for a,b in zip(segs,segs[1:])))

    def test_context_overhead(self):
        out=run('schedule',jobs=[dict(id='a',burst=1),dict(id='b',burst=1)],context_switch=2)
        self.assertEqual(out['metrics']['makespan'],4)
        self.assertEqual(out['jobs'][1]['response'],3)
        self.assertEqual(out['metrics']['utilization'],50)

    def test_empty_schedule(self):
        self.assertEqual(run('schedule',jobs=[])['metrics']['makespan'],0)

    def test_validation(self):
        with self.assertRaises(ValueError):run('schedule',jobs=[dict(id='x',burst=0)])
        with self.assertRaises(ValueError):run('schedule',jobs=[dict(id='x'),dict(id='x')])
        with self.assertRaises(ValueError):run('banker',available=[-1],maximum=[[1]],allocation=[[0]])

    def test_banker_known_safe(self):
        out=run('banker',available=[3,3,2],maximum=[[7,5,3],[3,2,2],[9,0,2],[2,2,2],[4,3,3]],allocation=[[0,1,0],[2,0,0],[3,0,2],[2,1,1],[0,0,2]])
        self.assertTrue(out['safe'])
        self.assertEqual(out['safe_sequence'],[1,3,4,0,2])
        self.assertEqual(out['need'][0],[7,4,3])

    def test_banker_rejects_unsafe_request_unchanged(self):
        out=run('banker',available=[1],maximum=[[2],[2]],allocation=[[1],[0]],request=dict(process=1,resources=[1]))
        self.assertFalse(out['request_granted'])
        self.assertEqual(out['available'],[1])
        self.assertEqual(out['allocation'],[[1],[0]])

    def test_banker_grants_safe_request(self):
        out=run('banker',available=[2],maximum=[[2],[1]],allocation=[[0],[0]],request=dict(process=1,resources=[1]))
        self.assertTrue(out['request_granted'])
        self.assertEqual(out['available'],[1])

    def test_deadlock_cycle_recovery(self):
        graph={'A':['B'],'B':['C'],'C':['A'],'D':[]}
        out=run('deadlock',graph=graph,recover=True)
        self.assertEqual(set(out['blocked_tasks']),{'A','B','C'})
        self.assertTrue(out['deadlocked'])
        self.assertFalse(run('deadlock',graph=out['graph'])['deadlocked'])
        self.assertFalse(run('deadlock',graph={'a':['b'],'b':[]})['deadlocked'])

    def test_allocation_policies(self):
        expected={'FIRST_FIT':[1,4,1], 'BEST_FIT':[3,1,2,4], 'WORST_FIT':[4,1,4], 'NEXT_FIT':[1,4,4]}
        # Classic capacities and groups: all quantities are derived, never overbooked.
        for algorithm in expected:
            out=run('allocate',algorithm=algorithm,capacities=[100,500,200,300,600],demands=[212,417,112,426])
            self.assertEqual(out['used_capacity']+sum(out['remaining']),1700)
            self.assertTrue(all(c>=0 for c in out['remaining']))
            self.assertEqual(len(out['placements'])+len(out['unallocated']),4)
            self.assertEqual([x['shelter'] for x in out['placements']],expected[algorithm])
        out=run('allocate',algorithm='BEST_FIT',capacities=[100,500,200,300,600],demands=[212,417,112,426])
        self.assertEqual([x['shelter'] for x in out['placements']],[3,1,2,4])

    def test_disk_known(self):
        values=dict(requests=[98,183,37,122,14,124,65,67],head=53,max_cylinder=199)
        for algo,cost in [('FCFS',640),('SSTF',236),('SCAN',331),('C_SCAN',382)]:
            out=run('disk',algorithm=algo,**values)
            self.assertEqual(out['total_movement'],cost)
            self.assertEqual(sorted(out['order']),sorted(values['requests']))

    def test_route_algorithms_and_blockage(self):
        nodes=[dict(id=str(i),x=i,y=0) for i in range(4)]
        edges=[dict(id='a',source='0',target='1',distance=1,travel_time=2),dict(id='b',source='1',target='3',distance=2,travel_time=2),dict(id='c',source='0',target='2',distance=2,travel_time=3),dict(id='d',source='2',target='3',distance=1,travel_time=3)]
        for algorithm in ['DIJKSTRA','A*']:
            out=run('route',algorithm=algorithm,nodes=nodes,edges=edges,start='0',goal='3')
            self.assertEqual(out['path'],['0','1','3'])
            self.assertEqual(out['travel_time'],4)
        edges[1]['blocked']=True
        out=run('route',nodes=nodes,edges=edges,start='0',goal='3')
        self.assertEqual(out['path'],['0','2','3'])
        edges[3]['blocked']=True
        self.assertFalse(run('route',nodes=nodes,edges=edges,start='0',goal='3')['reachable'])

    def test_concurrency_atomic_resources_and_cancellation(self):
        with concurrent.futures.ThreadPoolExecutor(max_workers=4) as executor:
            results=list(executor.map(lambda _:run('concurrency',jobs=100,workers=8,resources=2),range(4)))
        for out in results:
            self.assertEqual(out['completed'],100)
            self.assertEqual(out['violations'],0)
            self.assertLessEqual(out['peak_allocations'],2)
            self.assertTrue(out['exactly_once'])
            self.assertTrue(out['resources_released'])
        out=run('concurrency',jobs=100,workers=4,resources=2,cancel_after=20)
        self.assertEqual(out['completed'],20)
        self.assertEqual(out['cancelled'],80)

    def test_schedule_worker_limit_and_large_banker_totals(self):
        job = {'id':'task','arrival':0,'burst':1,'priority':1}
        self.assertEqual(run('schedule',jobs=[job],workers=300)['jobs'][0]['completion'],1)
        self.assertTrue(run('banker',available=[2147483647],
                            maximum=[[2147483647],[1]],allocation=[[2147483647],[0]])['safe'])

    def test_native_inputs_require_integral_quantities(self):
        with self.assertRaises(ValueError):
            run('disk', requests=[12.5])
        with self.assertRaises(ValueError):
            run('allocate', capacities=[2**32 + 75], demands=[10])

    def test_deadlock_walks_long_dependency_chain(self):
        graph = {f'T{index:04}': [f'T{index+1:04}'] for index in range(1500)}
        self.assertFalse(run('deadlock', graph=graph)['deadlocked'])
        graph['T1500'] = ['T1498']
        self.assertEqual(run('deadlock', graph=graph)['cycle'], ['T1498', 'T1499', 'T1500', 'T1498'])

if __name__=='__main__':unittest.main()


