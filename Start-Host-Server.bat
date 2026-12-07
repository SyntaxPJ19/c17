@echo off
title C17 Central Host Server (Office Network)
cd /d "%~dp0"
echo ====================================================================
echo   C17 - CENTRAL HOST SERVER (Computer 1)
echo   Office Local Network Database Service
echo ====================================================================
echo.
echo Starting C17 in HOST SERVER mode on port 7170...
echo Keep this window running so client workstations can connect.
echo.
"%~dp0C17.exe" --host
pause
