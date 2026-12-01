@echo off
cd /d %~dp0..
echo %CD%^> npm run server
npm run server
