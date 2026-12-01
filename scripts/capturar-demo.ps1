param([string]$Preguntas, [string]$Nombre, [string]$Detallado = "false", [int]$Lineas = 40, [int]$Cols = 130)
# Abre una terminal nueva (sin quitar el foco a la ventana actual), corre el chat con las preguntas
# del archivo y captura la ventana al terminar. No envía teclas ni cambia el foco.
$root = Split-Path $PSScriptRoot -Parent
$titulo = "Demo-terminada-$Nombre"
$cmd = "mode con cols=$Cols lines=$Lineas & scripts\demo-chat.cmd $Preguntas $titulo $Detallado"
$p = Start-Process conhost.exe -ArgumentList "cmd /s /k `"$cmd`"" -WorkingDirectory $root -WindowStyle Normal -PassThru
$t0 = Get-Date
do {
  Start-Sleep -Seconds 2
  $w = Get-Process | Where-Object { $_.MainWindowTitle -eq $titulo }
} until ($w -or ((Get-Date) - $t0).TotalSeconds -gt 300)
if (-not $w) { Write-Error "La demo no termino a tiempo"; exit 1 }
& "$PSScriptRoot\captura.ps1" -Title $titulo -Out "$root\evidencias\capturas\$Nombre.png" -Delay 800
$w | Stop-Process -Force
