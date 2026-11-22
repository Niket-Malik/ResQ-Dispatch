@echo off
setlocal
title ResQ-Dispatch
pushd "%~dp0"
if errorlevel 1 exit /b 1

if not exist ".venv\Scripts\python.exe" (
    echo Python environment is missing. Run this command from the project folder first:
    echo powershell -ExecutionPolicy Bypass -File scripts\setup.ps1
    echo.
    pause
    popd
    exit /b 1
)

".venv\Scripts\python.exe" "scripts\launch.py"
set "launchResult=%errorlevel%"
if not "%launchResult%"=="0" (
    echo.
    echo The application could not start. Review the message above.
    pause
)
popd
exit /b %launchResult%
