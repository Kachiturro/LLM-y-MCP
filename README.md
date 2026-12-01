# Asistente de préstamos de biblioteca con MCP + LLM local (Ollama)

Práctica de **Ingeniería Web** (Instituto Tecnológico de Culiacán). Asistente de consola en **TypeScript/Node.js** donde un LLM local (Ollama) decide cuándo invocar herramientas propias expuestas por un **servidor MCP vía HTTP**.

- Alumno: Jorge Luis Rodriguez Campos (22170794)
- Profesor: Jorge Guillermo Moya Plazuelos

```
usuario -> chat (cliente) -> LLM local (Ollama /api/chat) -> llamada MCP -> herramienta -> LLM local -> respuesta
```

## Herramientas MCP (servidor `biblioteca-prestamos`)

El catálogo (`data/biblioteca.json`) incluye la saga *Canción de hielo y fuego*, obras de Stephen King, H. P. Lovecraft, Edgar Allan Poe y clásicos de filosofía.

| Herramienta | Parámetros | Descripción |
|---|---|---|
| `buscar_libros` | `texto?`, `categoria?` | Busca por título, autor o saga y/o categoría (fantasia, terror, poesia, aventura, filosofia) |
| `consultar_disponibilidad` | `clave` (formato `AAA-000`) | Ejemplares disponibles; si no hay, la devolución más próxima |
| `prestar_libro` | `clave`, `usuario`, `dias?` (1 a 21, 14 por omisión) | Registra el préstamo con folio `PR-0000` y fecha límite |
| `devolver_libro` | `folio` | Registra la devolución e indica días de retraso |
| `listar_prestamos` | `usuario?`, `incluirDevueltos?` | Préstamos activos con fecha límite y si están vencidos |

**Validaciones** (devuelven `isError: true` y `{"error": "..."}`): búsqueda sin criterios, categoría inválida, clave vacía o con formato inválido, libro inexistente, sin ejemplares disponibles, usuario vacío, días fuera de rango, más de 3 préstamos activos por usuario, préstamo duplicado del mismo libro, folio inválido, folio inexistente o ya devuelto.

## Estructura

```
src/config.ts              Carga de configuración (.env + variables de entorno + argumentos)
src/server/index.ts        Servidor MCP HTTP (Express + Streamable HTTP) y registro de herramientas
src/server/biblioteca.ts   Lógica y validaciones de la biblioteca
src/client/index.ts        Chat: descubre herramientas, llama a Ollama y ejecuta llamadas MCP
src/web/                   Chat web opcional (mismo flujo, en el navegador)
.env.example               Plantilla de configuración (se copia a .env, que no se sube)
config.example.json        Alternativa opcional en JSON (se copia a config.json, que no se sube)
data/biblioteca.json       Catálogo y préstamos iniciales
evidencias/                Capturas de pantalla y transcripción de la demostración
docs/                      Reporte (ODT/PDF) y explicación del código
scripts/                   Lanzadores, captura de evidencias, comparativa de modelos y generación de documentos
```

## Requisitos

- Node.js 20.12+ (probado con v24; se usa `process.loadEnvFile` para leer `.env`)
- [Ollama](https://ollama.com) en ejecución

## Instalación

```bash
npm install
ollama pull qwen3.5:9b
copy .env.example .env   # (Linux/Mac: cp)
```

## Configuración

Toda la configuración vive en **`.env`**, que está en `.gitignore` y nunca se sube al repositorio. En el repositorio solo está la plantilla `.env.example`. El proyecto no usa contraseñas ni llaves de API (Ollama y el servidor MCP corren localmente), pero si en el futuro se agrega alguna, debe ir en `.env`.

Prioridad: **argumentos CLI > variables de entorno del sistema > `.env` > `config.json` (opcional) > valores por defecto**.

| Dato | Variable (`.env`) | Argumento | config.json |
|---|---|---|---|
| Host del servidor | `MCP_HOST` | `--host=` | `server.host` |
| Puerto del servidor | `MCP_PORT` | `--port=` | `server.port` |
| Ruta del servidor | `MCP_PATH` | `--path=` | `server.path` |
| URL MCP (cliente) | `MCP_URL` | `--mcp-url=` | `mcp.url` |
| URL base del LLM | `LLM_BASE_URL` | `--llm-url=` | `llm.baseUrl` |
| Ruta del chat | `LLM_CHAT_PATH` | `--llm-path=` | `llm.chatPath` |
| Modelo | `LLM_MODEL` | `--model=` | `llm.model` |
| Archivo de datos | `DATA_FILE` | `--data=` | `dataFile` |
| Modo detallado (JSON del LLM) | `CHAT_VERBOSE` | `--verbose=` | `client.verbose` |
| Archivo .env alterno | | `--env=` | |
| Archivo JSON alterno | `CONFIG_FILE` | `--config=` | |

Con `npm run`, los argumentos van después de `--` (por ejemplo `npm run chat -- --model=qwen2.5:7b`).
Para exponer el servidor en la red: `npm run server -- --host=0.0.0.0`.

## Ejecución

Terminal 1 (servidor MCP):
```bash
npm run server
```
Comprobar en el navegador: `http://localhost:5000/health`.

Terminal 2 (chat):
```bash
npm run chat
```
Comandos del chat: `/nuevo` reinicia la conversación, `/salir` termina. Se pueden hacer varias preguntas seguidas.

Preguntas de ejemplo:
- ¿Está disponible El resplandor de Stephen King?
- ¿Está disponible La llamada de Cthulhu de Lovecraft? Si hay ejemplares, préstamela por favor, soy Jorge Rodriguez.
- ¿Qué libros de filosofía tienen disponibles?
- ¿Qué préstamos activos tengo? Soy Jorge Rodriguez.

Para regresar los datos al estado inicial: `git checkout data/biblioteca.json`.

## Acceso remoto desde otra laptop y otra red (Tailscale)

Para usar el LLM y el servidor MCP de esta PC desde otra laptop en otra red, sin abrir puertos del router ni exponerlos a internet, se usa [Tailscale](https://tailscale.com) (VPN privada gratuita). Solo los dispositivos de la misma cuenta de Tailscale pueden conectarse.

**En la PC que tiene Ollama y el servidor** (una sola vez; queda activo aunque se reinicie):
```bash
tailscale serve --bg --http 11434 http://127.0.0.1:11434
tailscale serve --bg --http 5000 http://localhost:5000
```
Después, como siempre: Ollama abierto y `npm run server`.

**En la otra laptop:**
1. Instalar Tailscale e iniciar sesión con la misma cuenta.
2. Clonar el repositorio, `npm install` y `copy .env.example .env`. No hace falta instalar Ollama ni descargar el modelo.
3. En `.env`, apuntar a la PC (usar el nombre corto de la máquina, el que aparece en la app de Tailscale):
   ```
   MCP_URL=http://nombre-de-la-pc:5000/mcp
   LLM_BASE_URL=http://nombre-de-la-pc:11434
   ```
4. `npm run chat`. El modelo se ejecuta en la GPU de la PC y la laptop solo envía y recibe texto.

Notas: en la laptop se puede usar el nombre corto de la PC; en el teléfono conviene el nombre completo que muestra Tailscale (`nombre-de-la-pc.<tu-red>.ts.net`). Ollama rechaza con 403 los nombres que no reconoce, por eso para el LLM se usa el nombre corto. Para quitar el acceso: `tailscale serve --http=11434 off` y `tailscale serve --http=5000 off`.

## Chat web opcional (URL privada)

Además del chat de consola hay una página web mínima, solo con el chat, que hace el mismo flujo (descubre las herramientas MCP, llama al LLM y ejecuta las herramientas que pide). Cada respuesta muestra, desplegables, las herramientas usadas con sus argumentos y resultado.

En la PC (con Ollama y `npm run server` corriendo):
```bash
npm run web                                   # abre http://localhost:8080
tailscale serve --bg --http 80 http://localhost:8080
```
Desde cualquier dispositivo con Tailscale y la misma cuenta (laptop o teléfono, en cualquier red) se abre **`http://nombre-de-la-pc/`** en el navegador (en iPhone, la dirección completa `http://nombre-de-la-pc.<tu-red>.ts.net/`). No se publica en internet: solo los dispositivos de la cuenta de Tailscale pueden entrar. Para quitarlo: `tailscale serve --http=80 off`.

## Flujo implementado (src/client/index.ts)

1. Conexión MCP y `client.listTools()` (equivale a `ListToolsAsync`) al iniciar.
2. Las herramientas MCP se convierten al formato `tools` de Ollama y se envían con la conversación a `POST /api/chat`.
3. Si la respuesta trae `tool_calls`, por cada una se muestra nombre y argumentos y se ejecuta `client.callTool()` (equivale a `CallToolAsync`), mostrando el resultado.
4. El resultado se agrega al historial como mensaje `role: "tool"`.
5. Nueva llamada al LLM con el historial actualizado. Se repite hasta obtener una respuesta sin llamadas pendientes (máximo 8 rondas).

La decisión de qué herramienta usar y con qué argumentos la toma el LLM; no hay reglas if/else sobre las preguntas. Con `client.verbose = true` el chat imprime, como el Apéndice B del documento, el JSON enviado a `/api/chat`, la respuesta con `tool_calls`, el historial con el mensaje `tool` y la respuesta final.

## Evidencias

Reporte completo: `docs/Reporte-LLM-MCP.pdf` (y `.odt`). Capturas en `evidencias/capturas/`:

| # | Evidencia | Archivo |
|---|---|---|
| 1 | Servidor MCP iniciado y accesible | `01-servidor.png`, `02-health.png`, `08-servidor-peticiones.png` |
| 2 | Cliente mostrando modelo, URL del LLM y URL MCP | `03-chat-inicio.png` |
| 3 | Descubrimiento de herramientas MCP | `03-chat-inicio.png` |
| 4 | Conversación con llamadas encadenadas (`buscar_libros` → `prestar_libro`) y respuesta final | `04-chat-prestamo.png`, `05-detalle-json.png`, `07-chat-varias.png` |
| 5 | Error controlado (sin ejemplares de HYF-005, folio inexistente) | `06-chat-error.png`, `07-chat-varias.png` |

Transcripción en texto: `evidencias/transcripcion-chat.txt`.

Para regenerar capturas y documentos (Windows, con el servidor abierto con `scripts/abrir-servidor.ps1`):
```bash
powershell -ExecutionPolicy Bypass -File scripts/capturar-todo.ps1
node scripts/generar-reporte.mjs
```

## Elección del modelo

Se compararon `qwen2.5:7b`, `qwen3.5:9b` y `gemma4:12b` con la misma demo (`node scripts/bench.mjs qwen2.5:7b qwen3.5:9b gemma4:12b`) en una RTX 4060 de 8 GB. Se eligió `qwen3.5:9b` por la calidad de sus respuestas y su manejo de errores; `qwen2.5:7b` es una alternativa más ligera (`--model=qwen2.5:7b`).
