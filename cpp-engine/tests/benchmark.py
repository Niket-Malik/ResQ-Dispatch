#!/usr/bin/env python3
"""Measure actual engine subprocess wall time separately from simulated timings."""
import json, pathlib, platform, statistics, subprocess, sys, time
root=pathlib.Path(__file__).resolve().parents[1]
engine=root/'build'/('resq-engine.exe' if sys.platform=='win32' else 'resq-engine')
rows=[]
for count in [50,100,500,1000]:
    jobs=[dict(id=f'I-{i}',arrival=i//5,burst=2+i%12,priority=i%5) for i in range(count)]
    for policy in ['FCFS','SJF','PRIORITY','RR','SRTF','PREEMPTIVE_PRIORITY','MLFQ']:
        elapsed=[]; engine_ms=[]
        for repeat in range(3):
            start=time.perf_counter()
            proc=subprocess.run([str(engine)],input=json.dumps(dict(operation='schedule',algorithm=policy,jobs=jobs,workers=4,quantum=2)),text=True,capture_output=True,timeout=30,check=True)
            elapsed.append((time.perf_counter()-start)*1000)
            data=json.loads(proc.stdout)
            engine_ms.append(data['execution_ms'])
            assert len(data['jobs'])==count
        rows.append(dict(incidents=count,algorithm=policy,workers=4,repetitions=3,wall_ms_median=round(statistics.median(elapsed),3),engine_ms_median=round(statistics.median(engine_ms),3),under_two_seconds=statistics.median(elapsed)<2000))
report=dict(platform=platform.platform(),python=platform.python_version(),compiler='g++ 6.3.0 MinGW -std=c++17 -O2' if sys.platform=='win32' else 'Host C++17 compiler',model='Integer simulated service times; measured milliseconds are real software execution wall time. Includes subprocess launch, JSON input/output and computation. Local synthetic workloads; not an emergency response performance claim.',results=rows)
(root/'tests'/'benchmark-results.json').write_text(json.dumps(report,indent=2)+'\n')
print(json.dumps(report,indent=2))
