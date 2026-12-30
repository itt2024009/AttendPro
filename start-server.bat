@echo off
title AttendPro - Smart Attendance Server
cd /d "%~dp0"

where node >nul 2>nul
if %errorlevel%==0 (
  echo Starting AttendPro Live Sync Server with Node.js...
  start "" http://localhost:3000
  node server.js
  goto :eof
)

where python >nul 2>nul
if %errorlevel%==0 (
  echo Node.js not found. Starting static web server with Python on port 3000...
  for /f "tokens=2 delims=:" %%a in ('ipconfig ^| findstr /i "IPv4"') do echo Mobile Wi-Fi URL: http://%%a:3000
  start "" http://localhost:3000
  python -m http.server 3000 --bind 0.0.0.0
  goto :eof
)

echo Opening AttendPro directly in your browser (LocalStorage mode)...
start "" "%~dp0index.html"
