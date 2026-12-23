"""Build a source-only ZIP from tracked paths in a Git checkout."""
from pathlib import Path
import subprocess
import zipfile

ROOT = Path(__file__).resolve().parents[1]
TARGET = ROOT / 'resq-dispatch-source.zip'

def main():
    files = subprocess.check_output(
        ['git', 'ls-files', '-z', '--cached'], cwd=ROOT
    ).decode('utf-8').split('\0')
    sources = sorted({Path(name) for name in files if name})
    for relative in sources:
        source = ROOT / relative
        if not source.is_file() or source.is_symlink() or not source.resolve().is_relative_to(ROOT):
            raise SystemExit(f'Cannot package tracked path: {relative}')
    with zipfile.ZipFile(TARGET, 'w', zipfile.ZIP_DEFLATED) as archive:
        for relative in sources:
            archive.write(ROOT / relative, (Path('resq-dispatch') / relative).as_posix())
    print(TARGET)

if __name__ == '__main__':
    main()
