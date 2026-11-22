$ErrorActionPreference = 'Stop'
$projectRoot = Split-Path -Parent $PSScriptRoot
Set-Location -LiteralPath $projectRoot
python -m venv .venv
if ($LASTEXITCODE -ne 0) { throw 'Python environment setup failed' }
& .\.venv\Scripts\python.exe -m pip install -r requirements.txt
if ($LASTEXITCODE -ne 0) { throw 'Python dependency installation failed' }
& .\.venv\Scripts\python.exe -m alembic -c backend/alembic.ini upgrade head
if ($LASTEXITCODE -ne 0) { throw 'Database migration failed' }
if (Test-Path -LiteralPath frontend\package-lock.json) {
    npm.cmd --prefix frontend ci
} else {
    npm.cmd --prefix frontend install
}
if ($LASTEXITCODE -ne 0) { throw 'Frontend dependency installation failed' }
New-Item -ItemType Directory -Force cpp-engine\build | Out-Null
if (Get-Command cmake -ErrorAction SilentlyContinue) {
    cmake -S cpp-engine -B cpp-engine/build -DCMAKE_BUILD_TYPE=Release
    if ($LASTEXITCODE -ne 0) { throw 'CMake configuration failed' }
    cmake --build cpp-engine/build --config Release
} else {
    g++ -std=c++17 -O2 -I cpp-engine/include cpp-engine/src/main.cpp -o cpp-engine/build/resq-engine.exe
}
if ($LASTEXITCODE -ne 0) { throw 'C++ engine build failed' }
npm.cmd --prefix frontend run build
if ($LASTEXITCODE -ne 0) { throw 'Frontend build failed' }
Write-Host 'Setup complete. Run: powershell -ExecutionPolicy Bypass -File scripts/run.ps1'

