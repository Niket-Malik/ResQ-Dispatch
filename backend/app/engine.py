"""Bounded structured subprocess integration. No algorithm results are fabricated."""
import json, os, subprocess
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]

def executable():
    configured = os.environ.get('RESQ_ENGINE')
    candidates = [Path(configured)] if configured else [ROOT / 'cpp-engine/build/resq-engine.exe', ROOT / 'cpp-engine/build/resq-engine', ROOT / 'cpp-engine/build/Release/resq-engine.exe']
    return next((path for path in candidates if path.is_file()), None)

def run(payload):
    path = executable()
    if not path:
        raise RuntimeError('C++ engine is not built. Run the documented engine build command.')
    try:
        result = subprocess.run([str(path)], input=json.dumps(payload), text=True, capture_output=True, timeout=20)
    except subprocess.TimeoutExpired as error:
        raise RuntimeError('C++ engine did not finish within 20 seconds') from error
    if result.returncode:
        raise ValueError(result.stderr.strip() or result.stdout.strip() or 'Engine failed')
    try:
        parsed = json.loads(result.stdout)
    except json.JSONDecodeError as error:
        raise RuntimeError('Engine returned invalid JSON') from error
    if parsed.get('error'):
        raise ValueError(parsed['error'])
    return parsed
