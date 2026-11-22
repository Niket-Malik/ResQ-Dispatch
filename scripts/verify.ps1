$ErrorActionPreference = 'Stop'
Set-Location -LiteralPath (Split-Path -Parent $PSScriptRoot)
& .\.venv\Scripts\python.exe cpp-engine/tests/test_engine.py
if ($LASTEXITCODE -ne 0) { throw 'Engine tests failed' }
& .\.venv\Scripts\python.exe -m pytest tests/backend -q
if ($LASTEXITCODE -ne 0) { throw 'Backend tests failed' }
npm.cmd --prefix frontend run test:unit
if ($LASTEXITCODE -ne 0) { throw 'Frontend regression tests failed' }
npm.cmd --prefix frontend run build
if ($LASTEXITCODE -ne 0) { throw 'Frontend build failed' }
Write-Host 'Engine/backend/frontend-unit/build checks passed. Browser workflows and Ubuntu portability require their own verification.'
