# Asistente de inventario de laboratorio con MCP + LLM local (Ollama)

Práctica de Ingeniería Web (ITC). Asistente de consola en **TypeScript/Node.js** donde un LLM local (Ollama) decide cuándo invocar herramientas propias expuestas por un **servidor MCP vía HTTP**.

```
usuario -> chat (cliente) -> LLM local (Ollama /api/chat) -> llamada MCP -> herramienta -> LLM local -> respuesta
```

## Herramientas MCP (servidor `inventario-laboratorio`)

| Herramienta | Parámetros | Descripción |
|---|---|---|
| `listar_productos` | `categoria?` (computo, almacenamiento, electronica, medicion) | Lista productos con clave, nombre y existencia |
| `consultar_existencia` | `clave` (formato `AAA-000`) | Unidades disponibles de un producto |
| `apartar_producto` | `clave`, `cantidad` (entero 1..10), `solicitante` | Reserva unidades, descuenta existencia y genera folio |
| `listar_apartados` | `solicitante?` | Consulta apartados registrados |

**Validaciones** (devuelven `isError: true` y `{"error": "..."}`): clave vacía o con formato inválido, producto inexistente, categoría inexistente, cantidad no entera, ≤ 0 o > 10, solicitante vacío, existencia insuficiente.

Los datos se guardan en `data/inventario.json`.

## Estructura

```
src/config.ts              Carga de configuración (archivo + variables de entorno + argumentos)
src/server/index.ts        Servidor MCP HTTP (Express + Streamable HTTP)
src/server/inventario.ts   Lógica y validaciones del inventario
src/client/index.ts        Chat: descubre herramientas, llama a Ollama y ejecuta llamadas MCP
config.example.json        Configuración de ejemplo (sin secretos)
data/inventario.json       Datos iniciales
evidencias/                Transcripciones de la demostración
```

## Requisitos

- Node.js 20+ (probado con v24)
- [Ollama](https://ollama.com) en ejecución

## Instalación

```bash
npm install
ollama pull qwen3.5:9b
copy config.example.json config.json   # (Linux/Mac: cp)
```

## Configuración

Prioridad: **argumentos CLI > variables de entorno > config.json > valores por defecto**.

| Dato | config.json | Variable de entorno | Argumento |
|---|---|---|---|
| Host del servidor | `server.host` | `MCP_HOST` | `--host=` |
| Puerto del servidor | `server.port` | `MCP_PORT` | `--port=` |
| Ruta del servidor | `server.path` | `MCP_PATH` | `--path=` |
| URL MCP (cliente) | `mcp.url` | `MCP_URL` | `--mcp-url=` |
| URL base del LLM | `llm.baseUrl` | `LLM_BASE_URL` | `--llm-url=` |
| Ruta del chat | `llm.chatPath` | `LLM_CHAT_PATH` | `--llm-path=` |
| Modelo | `llm.model` | `LLM_MODEL` | `--model=` |
| Archivo de datos | `dataFile` | `DATA_FILE` | `--data=` |
| Archivo de config | | `CONFIG_FILE` | `--config=` |
| Modo detallado (JSON del LLM) | `client.verbose` | `CHAT_VERBOSE` | `--verbose=false` |

Ejemplo: `npm run chat -- --model=llama3.1:8b --mcp-url=http://192.168.1.20:5000/mcp`

Para exponer el servidor en la red: `npm run server -- --host=0.0.0.0 --port=5000`.

Verificar que el servidor está arriba: abrir `http://localhost:5000/health` en el navegador.

## Ejecución

Terminal 1 (servidor MCP):
```bash
npm run server
```
Terminal 2 (chat):
```bash
npm run chat
```
Comandos del chat: `/nuevo` reinicia la conversación, `/salir` termina. Se pueden hacer varias preguntas seguidas.

Demo no interactiva (genera la transcripción):
```bash
npx tsx src/client/index.ts < evidencias/preguntas-demo.txt
```

## Flujo implementado (src/client/index.ts)

1. Conexión MCP y `client.listTools()` (equivale a `ListToolsAsync`) al iniciar.
2. Las herramientas MCP se convierten al formato `tools` de Ollama y se envían con la conversación a `POST /api/chat`.
3. Si la respuesta trae `tool_calls`, por cada una se muestra nombre y argumentos y se ejecuta `client.callTool()` (equivale a `CallToolAsync`), mostrando el resultado.
4. El resultado se agrega al historial como mensaje `role: "tool"`.
5. Nueva llamada al LLM con el historial actualizado. Se repite hasta obtener una respuesta sin llamadas pendientes (máximo 8 rondas).

La decisión de qué herramienta usar y con qué argumentos la toma el LLM; no hay reglas if/else sobre las preguntas.

Con `client.verbose = true` (valor por defecto) el chat imprime, igual que el Apéndice B del documento, el cuerpo JSON enviado a `/api/chat`, la respuesta con `tool_calls`, el historial de la segunda llamada (con el mensaje `tool`) y la respuesta final sin `tool_calls`.

## Elección del modelo

Se compararon tres modelos locales con la misma demo (`node scripts/bench.mjs qwen2.5:7b qwen3.5:9b gemma4:12b`, resultado en `evidencias/03-comparativa-modelos.txt`). En una RTX 4060 (8 GB) los tres resolvieron las consultas; se eligió `qwen3.5:9b` por la calidad de sus respuestas y su manejo de errores. En una prueba anterior `gemma4:12b` afirmó haber apartado sin llamar a la herramienta, y además no cabe completo en 8 GB de VRAM. Con poca memoria, `qwen2.5:7b` es una alternativa válida (`--model=qwen2.5:7b`).

## Evidencias

**Reporte con capturas de pantalla:** `docs/Reporte-LLM-MCP.odt` (LibreOffice) y `docs/Reporte-LLM-MCP.pdf`. Las capturas están en `evidencias/capturas/`.

Para regenerar capturas y reporte (Windows, con el servidor corriendo):
```bash
powershell -ExecutionPolicy Bypass -File scripts/capturar-demo.ps1 -Preguntas evidencias\capturas\preguntas\p2-apartado.txt -Nombre 04-chat-apartado -Lineas 27
node scripts/generar-reporte.mjs
```

| # | Evidencia | Archivo |
|---|---|---|
| 1 | Servidor MCP iniciado y accesible | `evidencias/01-servidor.txt`, `evidencias/01-health.json` |
| 2 | Cliente mostrando modelo, URL del LLM y URL MCP | `evidencias/02-chat-demo.txt` (inicio, "Configuración efectiva") |
| 3 | Descubrimiento de herramientas MCP | `evidencias/02-chat-demo.txt` (inicio) |
| 4 | Conversación del Apéndice B (LAP-001) con JSON enviado/recibido, y conversación con llamadas encadenadas (`consultar_existencia` → `apartar_producto`) | `evidencias/02-chat-demo.txt` (preguntas 1 y 2) |
| 5 | Error controlado (producto `CAM-999` inexistente) | `evidencias/02-chat-demo.txt` (pregunta 3) |

Extracto:
```
Tú: ¿Cuántas unidades quedan del producto USB-010 y puedo apartar dos? Me llamo Jorge Moya.
[MCP] El modelo solicita: consultar_existencia
[MCP] Argumentos: {"clave":"USB-010"}
[MCP] Resultado MCP: {"clave":"USB-010",...,"existencia":4,"disponible":true}
[MCP] El modelo solicita: apartar_producto
[MCP] Argumentos: {"clave":"USB-010","cantidad":2,"solicitante":"Jorge Moya"}
[MCP] Resultado MCP: {"ok":true,"apartado":{"folio":"AP-0001",...},"existenciaRestante":2}
Asistente: Se han apartado 2 unidades del producto USB-010 ... Ahora quedan 2 unidades disponibles.
```

> Nota: la demo modifica `data/inventario.json`. Para reiniciar los datos: `git checkout data/inventario.json`.
