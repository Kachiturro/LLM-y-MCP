@echo off
cd /d %~dp0..
echo %CD%^> npm run chat %*
npm run chat -- %*
