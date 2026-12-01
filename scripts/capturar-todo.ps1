# Regenera todas las capturas del chat (requiere el servidor MCP corriendo en otra terminal).
# Restaura data/biblioteca.json antes de cada demo para que los resultados sean reproducibles.
$root = Split-Path $PSScriptRoot -Parent
Set-Location $root
$pregs = "evidencias\capturas\preguntas"
$demos = @(
  @{ f = "p1-consulta.txt"; n = "03-chat-inicio"; l = 34; d = "false" },
  @{ f = "p2-prestamo.txt"; n = "04-chat-prestamo"; l = 30; d = "false" },
  @{ f = "p3-error.txt";    n = "06-chat-error";    l = 24; d = "false" },
  @{ f = "p4-varias.txt";   n = "07-chat-varias";   l = 60; d = "false" },
  @{ f = "p5-detalle.txt";  n = "05-detalle-json";  l = 62; d = "true" }
)
foreach ($x in $demos) {
  git checkout -q data/biblioteca.json
  & "$PSScriptRoot\capturar-demo.ps1" -Preguntas "$pregs\$($x.f)" -Nombre $x.n -Lineas $x.l -Detallado $x.d
}
git checkout -q data/biblioteca.json
