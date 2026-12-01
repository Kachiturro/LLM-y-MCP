param([int]$Lineas = 20, [int]$Cols = 110)
# Abre una terminal nueva con el chat web (sin cambiar el foco).
$root = Split-Path $PSScriptRoot -Parent
Start-Process conhost.exe -ArgumentList "cmd /s /k `"mode con cols=$Cols lines=$Lineas & title Chat web - biblioteca & npm run web`"" -WorkingDirectory $root
