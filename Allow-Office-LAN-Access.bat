@echo off
:: Self-elevate to Administrator if not already elevated
net session >nul 2>&1
if %errorLevel% neq 0 (
    echo Requesting Administrator privileges to configure Windows Firewall...
    powershell -Command "Start-Process cmd -ArgumentList '/c \"%~f0\"' -Verb RunAs"
    exit /b
)

title C17 - Allow Office LAN and Wi-Fi Access
color 1F
echo ====================================================================
echo   C17 - CONFIGURE OFFICE NETWORK AND FIREWALL ACCESS
echo ====================================================================
echo.

echo 1. Adding Windows Firewall Rule for Port 7170...
netsh advfirewall firewall delete rule name="C17 Central Server Port 7170" >nul 2>&1
netsh advfirewall firewall add rule name="C17 Central Server Port 7170" dir=in action=allow protocol=TCP localport=7170
echo    [DONE] Port 7170 is now allowed through Windows Firewall.
echo.

echo 2. Setting Network Profile to Private (Trusted Office Network)...
powershell -Command "Get-NetConnectionProfile | Set-NetConnectionProfile -NetworkCategory Private -ErrorAction SilentlyContinue"
echo    [DONE] Office network category set to Private.
echo.

echo ====================================================================
echo   SETUP COMPLETE!
echo ====================================================================
echo.
echo Your computer IP address is: 10.5.56.19
echo.
echo Tell the Wi-Fi user to open Chrome or Edge and enter:
echo   http://10.5.56.19:7170
echo.
echo (Make sure the Wi-Fi user is connected to the same office Wi-Fi
echo  network: @DepEd Escalante)
echo.
echo Press any key to close this window.
pause >nul
