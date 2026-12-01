# Prepara las carpetas de entrega junto a la carpeta del repositorio (en la carpeta padre):
#   ..\Entrega-Practica-MCP\      (lo que se sube)
#   ..\Explicacion-del-codigo\    (PDF que explica el código)
$root = Split-Path $PSScriptRoot -Parent
$base = Split-Path $root -Parent
$ent = Join-Path $base "Entrega-Practica-MCP"
$exp = Join-Path $base "Explicacion-del-codigo"
foreach ($d in $ent, $exp) { if (Test-Path $d) { Remove-Item $d -Recurse -Force }; New-Item -ItemType Directory $d | Out-Null }

# 1. Reporte
Copy-Item "$root\docs\Reporte-Practica-MCP-LLM.pdf" "$ent\1-Reporte-Practica-MCP-LLM.pdf"
Copy-Item "$root\docs\Reporte-Practica-MCP-LLM.odt" "$ent\1-Reporte-Practica-MCP-LLM.odt"

# 2. Evidencias (capturas + transcripción + link al repositorio)
$ev = New-Item -ItemType Directory "$ent\2-Evidencias"
Copy-Item "$root\evidencias\capturas\*.png" $ev
Copy-Item "$root\evidencias\transcripcion-chat.txt", "$root\evidencias\health.json" $ev
@"
Repositorio del proyecto (código fuente, configuración de ejemplo, datos y evidencias):
https://github.com/Kachiturro/LLM-y-MCP

Evidencias en el repositorio:
https://github.com/Kachiturro/LLM-y-MCP/tree/main/evidencias

Relación con lo solicitado:
1. Servidor MCP iniciado y accesible ............ 01-servidor.png, 02-health.png, 08-servidor-peticiones.png
2. Cliente con modelo, URL del LLM y URL MCP .... 03-chat-inicio.png
3. Descubrimiento de herramientas MCP ........... 03-chat-inicio.png
4. Conversación con llamada MCP y respuesta ..... 04-chat-prestamo.png, 05-detalle-json.png, 07-chat-varias.png
5. Validación / error controlado ................ 06-chat-error.png, 07-chat-varias.png
Transcripción en texto: transcripcion-chat.txt
"@ | Set-Content "$ev\LEEME-evidencias.txt" -Encoding utf8
@"
[InternetShortcut]
URL=https://github.com/Kachiturro/LLM-y-MCP
"@ | Set-Content "$ev\Repositorio-GitHub.url" -Encoding ascii

# 3. Código fuente (sin node_modules ni archivos generados)
$src = New-Item -ItemType Directory "$ent\3-Codigo-fuente"
foreach ($f in "package.json", "package-lock.json", "tsconfig.json", ".env.example", "config.example.json", "README.md", ".gitignore") { Copy-Item "$root\$f" $src }
Copy-Item "$root\src" $src -Recurse
New-Item -ItemType Directory "$src\data" | Out-Null
# Copia byte a byte desde git (sin BOM ni cambios de codificación)
cmd /c "git -C `"$root`" show HEAD:data/biblioteca.json > `"$src\data\biblioteca.json`""
$zip = "$ent\3-Codigo-fuente.zip"
Compress-Archive -Path "$src\*" -DestinationPath $zip -Force

@"
ENTREGA - Práctica: asistente con MCP y un LLM local (Ingeniería Web)
Alumno: Jorge Luis Rodriguez Campos (22170794)
Profesor: Jorge Guillermo Moya Plazuelos
Repositorio: https://github.com/Kachiturro/LLM-y-MCP

1-Reporte-Practica-MCP-LLM.pdf / .odt   Reporte con instrucciones y evidencias
2-Evidencias\                           Capturas de pantalla, transcripción y link al repositorio
3-Codigo-fuente\ y 3-Codigo-fuente.zip  Código, .env.example, datos iniciales y README

Para ejecutar: npm install, ollama pull qwen3.5:9b, copy .env.example .env,
luego 'npm run server' en una terminal y 'npm run chat' en otra.
"@ | Set-Content "$ent\LEEME.txt" -Encoding utf8

# Explicación del código
Copy-Item "$root\docs\Explicacion-del-codigo.pdf" $exp
Copy-Item "$root\docs\Explicacion-del-codigo.odt" $exp

Get-ChildItem $ent -Recurse -File | Select-Object @{n="Archivo";e={$_.FullName.Substring($base.Length+1)}}, @{n="KB";e={[math]::Round($_.Length/1KB)}} | Format-Table -AutoSize
Get-ChildItem $exp -File | Select-Object Name, @{n="KB";e={[math]::Round($_.Length/1KB)}} | Format-Table -AutoSize
