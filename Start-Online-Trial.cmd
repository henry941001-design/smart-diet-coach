@echo off
setlocal
echo Smart Diet Coach - Online trial
echo Keep this window open while the trial website is in use.
echo https://desktop-7jrnv6m.tail97adb7.ts.net/
echo.
call "%~dp0Start-Diet.cmd" -NoBrowser -PublicOrigin "https://desktop-7jrnv6m.tail97adb7.ts.net"
exit /b %errorlevel%
