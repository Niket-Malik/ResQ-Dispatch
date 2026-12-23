param([string]$PythonPath)
$ErrorActionPreference = 'Stop'
$projectRoot = Split-Path -Parent $PSScriptRoot
Set-Location -LiteralPath $projectRoot
$candidates = if ($PythonPath) {
    @(@{Command=$PythonPath; Arguments=@()})
} else {
    @(@{Command='py'; Arguments=@('-3')}, @{Command='python'; Arguments=@()})
}
$interpreter = $null
foreach ($candidate in $candidates) {
    if (-not (Get-Command $candidate.Command -ErrorAction SilentlyContinue)) { continue }
    $arguments = $candidate.Arguments
    $probe = & $candidate.Command @arguments -c 'import sys; print(sys.executable) if sys.version_info >= (3, 10) else sys.exit(1)' 2>$null
    if ($LASTEXITCODE -eq 0 -and $probe) {
        $interpreter = $probe
        break
    }
}
if (-not $interpreter) {
    throw 'Python 3.10+ was not found. Install Python and its launcher, or pass -PythonPath with the full path to python.exe.'
}
& $interpreter -m venv .venv
if ($LASTEXITCODE -ne 0) { throw 'Python environment setup failed' }
& .\.venv\Scripts\python.exe -m pip install --upgrade 'pip>=26.2,<27'
if ($LASTEXITCODE -ne 0) { throw 'Python installer update failed' }
& .\.venv\Scripts\python.exe -m pip install --require-hashes -r requirements.txt
if ($LASTEXITCODE -ne 0) { throw 'Python dependency installation failed' }
& .\.venv\Scripts\python.exe -m alembic -c backend/alembic.ini upgrade head
if ($LASTEXITCODE -ne 0) { throw 'Database migration failed' }
npm.cmd --prefix frontend ci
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

