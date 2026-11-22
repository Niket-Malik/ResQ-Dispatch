"""Build a source-only ZIP without dependencies, runtime state or build caches."""
from pathlib import Path
import zipfile

ROOT = Path(__file__).resolve().parents[1]
TARGET = ROOT / 'resq-dispatch-source.zip'
EXCLUDED_DIRS = {'.git', '.venv', 'node_modules', '__pycache__', '.pytest_cache', 'build', 'dist', 'test-results', 'playwright-report'}
EXCLUDED_SUFFIXES = {'.zip', '.db', '.log', '.pyc', '.pyo', '.tsbuildinfo'}

with zipfile.ZipFile(TARGET, 'w', zipfile.ZIP_DEFLATED) as archive:
    for source in sorted(ROOT.rglob('*')):
        relative = source.relative_to(ROOT)
        if not source.is_file() or any(part in EXCLUDED_DIRS for part in relative.parts):
            continue
        if source.suffix in EXCLUDED_SUFFIXES or source.name.startswith('.env') or source.name.endswith(('.db-wal', '.db-shm')):
            continue
        archive.write(source, Path('resq-dispatch') / relative)
print(TARGET)

