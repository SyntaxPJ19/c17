@echo off
title C17 Client Workstation
cd /d "%~dp0"
echo ====================================================================
echo   C17 - CLIENT WORKSTATION (Computer 2 / Computer 3)
echo ====================================================================
echo.
set /p SERVER_IP="Enter Central C17 Server IP (e.g. 10.5.56.19:7170 or press Enter for default): "

if "%SERVER_IP%"=="" (
    start "" "%~dp0C17.exe" --client
) else (
    start "" "%~dp0C17.exe" --client --server "http://%SERVER_IP%"
)
