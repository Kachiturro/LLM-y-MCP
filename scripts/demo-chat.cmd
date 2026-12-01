@echo off
rem Uso: demo-chat.cmd <archivo_preguntas> <titulo_final> <detallado: true|false>
rem Ejecuta el chat con preguntas leidas de un archivo (para capturas reproducibles).
cd /d %~dp0..
set "PREG=%~1"
set "TIT=%~2"
set "CHAT_VERBOSE=%~3"
echo %CD%^> npm run chat ^< %PREG%
call npm run chat < "%PREG%"
title %TIT%
