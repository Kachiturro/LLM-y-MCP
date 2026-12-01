param([int]$Lineas = 24, [int]$Cols = 118)
# Abre una terminal nueva con el servidor MCP (sin cambiar el foco).
$root = Split-Path $PSScriptRoot -Parent
Start-Process conhost.exe -ArgumentList "cmd /s /k `"mode con cols=$Cols lines=$Lineas & scripts\iniciar-servidor.cmd`"" -WorkingDirectory $root
