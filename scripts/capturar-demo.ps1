param([string]$Preguntas, [string]$Nombre, [string]$Detallado = "false", [int]$Lineas = 50, [int]$Cols = 140)
# Abre una terminal nueva, corre el chat con las preguntas del archivo y captura la ventana al terminar.
$root = Split-Path $PSScriptRoot -Parent
$titulo = "Demo-terminada-$Nombre"
$cmd = "mode con cols=$Cols lines=$Lineas & scripts\demo-chat.cmd $Preguntas $titulo $Detallado"
Start-Process conhost.exe -ArgumentList "cmd /s /k `"$cmd`"" -WorkingDirectory $root
$t0 = Get-Date
do {
  Start-Sleep -Seconds 2
  $p = Get-Process | Where-Object { $_.MainWindowTitle -eq $titulo }
} until ($p -or ((Get-Date) - $t0).TotalSeconds -gt 300)
if (-not $p) { Write-Error "La demo no terminó a tiempo"; exit 1 }
Start-Sleep -Seconds 1
& "$PSScriptRoot\captura.ps1" -Title $titulo -Out "$root\evidencias\capturas\$Nombre.png" -Delay 800
