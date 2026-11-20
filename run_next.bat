@echo off
cd /d %~dp0
if not exist node_modules (
  echo Installing packages. This takes a minute the first time...
  call npm install
)
start "" http://localhost:3000
call npm run dev
pause
