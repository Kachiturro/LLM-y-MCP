# Asistente de inventario de laboratorio con MCP + LLM local (Ollama)

PrÃ¡ctica de IngenierÃ­a Web (ITC). Asistente de consola en **TypeScript/Node.js** donde un LLM local (Ollama) decide cuÃ¡ndo invocar herramientas propias expuestas por un **servidor MCP vÃ­a HTTP**.

```
usuario -> chat (cliente) -> LLM local (Ollama /api/chat) -> llamada MCP -> herramienta -> LLM local -> respuesta
```

## Herramientas MCP (servidor `inventario-laboratorio`)

| Herramienta | ParÃ¡metros | DescripciÃ³n |
|---|---|---|
| `listar_productos` | `categoria?` (computo, almacenamiento, electronica, medicion) | Lista productos con clave, nombre y existencia |
| `consultar_existencia` | `clave` (formato `AAA-000`) | Unidades disponibles de un producto |
| `apartar_producto` | `clave`, `cantidad` (entero 1..10), `solicitante` | Reserva unidades, descuenta existencia y genera folio |
| `listar_apartados` | `solicitante?` | Consulta apartados registrados |

**Validaciones** (devuelven `isError: true` y `{"error": "..."}`): clave vacÃ­a o con formato invÃ¡lido, producto inexistente, categorÃ­a inexistente, cantidad no entera, â‰¤ 0 o > 10, solicitante vacÃ­o, existencia insuficiente.

Los datos se guardan en `data/inventario.json`.

## Estructura

```
src/config.ts              Carga de configuraciÃ³n (archivo + variables de entorno + argumentos)
src/server/index.ts        Servidor MCP HTTP (Express + Streamable HTTP)
src/server/inventario.ts   LÃ³gica y validaciones del inventario
src/client/index.ts        Chat: descubre herramientas, llama a Ollama y ejecuta llamadas MCP
config.example.json        ConfiguraciÃ³n de ejemplo (sin secretos)
data/inventario.json       Datos iniciales
evidencias/                Transcripciones de la demostraciÃ³n
```

## Requisitos

- Node.js 20+ (probado con v24)
- [Ollama](https://ollama.com) en ejecuciÃ³n

## InstalaciÃ³n

```bash
npm install
ollama pull qwen3.5:9b
copy config.example.json config.json   # (Linux/Mac: cp)
```

## ConfiguraciÃ³n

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

Ejemplo: `npm run chat -- --model=llama3.1:8b --mcp-url=http://192.168.1.20:5000/mcp`

Para exponer el servidor en la red: `npm run server -- --host=0.0.0.0 --port=5000`.

## EjecuciÃ³n

Terminal 1 (servidor MCP):
```bash
npm run server
```
Terminal 2 (chat):
```bash
npm run chat
```
Comandos del chat: `/nuevo` reinicia la conversaciÃ³n, `/salir` termina. Se pueden hacer varias preguntas seguidas.

Demo no interactiva (genera la transcripciÃ³n):
```bash
npx tsx src/client/index.ts < evidencias/preguntas-demo.txt
```

## Flujo implementado (src/client/index.ts)

1. ConexiÃ³n MCP y `client.listTools()` (equivale a `ListToolsAsync`) al iniciar.
2. Las herramientas MCP se convierten al formato `tools` de Ollama y se envÃ­an con la conversaciÃ³n a `POST /api/chat`.
3. Si la respuesta trae `tool_calls`, por cada una se muestra nombre y argumentos y se ejecuta `client.callTool()` (equivale a `CallToolAsync`), mostrando el resultado.
4. El resultado se agrega al historial como mensaje `role: "tool"`.
5. Nueva llamada al LLM con el historial actualizado. Se repite hasta obtener una respuesta sin llamadas pendientes (mÃ¡ximo 8 rondas).

La decisiÃ³n de quÃ© herramienta usar y con quÃ© argumentos la toma el LLM; no hay reglas if/else sobre las preguntas.

## Evidencias

| # | Evidencia | Archivo |
|---|---|---|
| 1 | Servidor MCP iniciado y accesible | `evidencias/01-servidor.txt` |
| 2 | Cliente mostrando modelo, URL del LLM y URL MCP | `evidencias/02-chat-demo.txt` (inicio) |
| 3 | Descubrimiento de herramientas MCP | `evidencias/02-chat-demo.txt` (inicio) |
| 4 | ConversaciÃ³n con llamadas MCP encadenadas (`consultar_existencia` â†’ `apartar_producto`) y respuesta final | `evidencias/02-chat-demo.txt` (pregunta 1) |
| 5 | Error controlado (producto `CAM-999` inexistente) | `evidencias/02-chat-demo.txt` (pregunta 2) |

Extracto:
```
TÃº: Â¿CuÃ¡ntas unidades quedan del producto USB-010 y puedo apartar dos? Me llamo Jorge Moya.
[MCP] Llamando herramienta: consultar_existencia
[MCP] Argumentos: {"clave":"USB-010"}
[MCP] Resultado: {"clave":"USB-010",...,"existencia":4,"disponible":true}
[MCP] Llamando herramienta: apartar_producto
[MCP] Argumentos: {"cantidad":2,"solicitante":"Jorge Moya","clave":"USB-010"}
[MCP] Resultado: {"ok":true,"apartado":{"folio":"AP-0001",...},"existenciaRestante":2}
Asistente: Se han apartado 2 unidades del producto USB-010 ... Ahora quedan 2 unidades disponibles.
```

> Nota: la demo modifica `data/inventario.json`. Para reiniciar los datos: `git checkout data/inventario.json`.
