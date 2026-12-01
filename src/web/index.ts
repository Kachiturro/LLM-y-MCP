import express from "express";
import { readFileSync } from "node:fs";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import { loadConfig } from "../config.js";

/**
 * Chat web mínimo (opcional). Hace lo mismo que el cliente de consola (src/client/index.ts):
 * descubre las herramientas MCP, conversa con Ollama y ejecuta las llamadas MCP que pide el modelo,
 * pero atiende a un navegador por HTTP. Cada pestaña del navegador tiene su propia conversación.
 */
interface ToolCall { function: { name: string; arguments: Record<string, unknown> } }
interface Message { role: "system" | "user" | "assistant" | "tool"; content: string; tool_calls?: ToolCall[]; tool_name?: string }
interface Paso { herramienta: string; argumentos: unknown; resultado?: string; error?: boolean }
interface Sesion { messages: Message[]; cola: Promise<unknown>; usado: number }

const config = loadConfig();
process.title = "Chat web - biblioteca";
const chatUrl = config.llm.baseUrl.replace(/\/$/, "") + config.llm.chatPath;
const PAGINA = readFileSync(new URL("./index.html", import.meta.url), "utf8");

// 1. Conectar al servidor MCP y descubrir herramientas.
const mcp = new Client({ name: "chat-web-biblioteca", version: "1.0.0" });
try {
  await mcp.connect(new StreamableHTTPClientTransport(new URL(config.mcp.url)));
} catch (e) {
  console.error(`No se pudo conectar al servidor MCP en ${config.mcp.url}: ${(e as Error).message}`);
  console.error("Inicie primero el servidor con: npm run server");
  process.exit(1);
}
const { tools } = await mcp.listTools();
const ollamaTools = tools.map(t => ({
  type: "function",
  function: { name: t.name, description: t.description ?? "", parameters: t.inputSchema },
}));

const sistema = (): Message => ({
  role: "system",
  content:
    "Eres el asistente de préstamos de una biblioteca. Responde en español, de forma breve. " +
    `La fecha de hoy es ${new Date().toISOString().slice(0, 10)}. ` +
    "Usa las herramientas disponibles para buscar libros, consultar disponibilidad, prestar, devolver y listar préstamos; nunca inventes claves, folios ni disponibilidad. " +
    "Si no conoces la clave de un libro, usa buscar_libros primero. " +
    "Si el usuario pide un préstamo y da su nombre, registra el préstamo con prestar_libro sin pedir confirmación; el servidor valida la disponibilidad y las reglas. " +
    "Si una herramienta devuelve un error, explícalo al usuario de forma clara.",
});

async function llm(messages: Message[]): Promise<Message> {
  const res = await fetch(chatUrl, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ model: config.llm.model, stream: false, think: false, messages, tools: ollamaTools, options: { temperature: 0 } }),
  });
  if (!res.ok) throw new Error(`El LLM respondió ${res.status}`);
  return (await res.json()).message as Message;
}

// 2. Ciclo: LLM -> herramientas MCP -> LLM, hasta obtener una respuesta sin tool_calls.
async function responder(messages: Message[], pregunta: string, pasos: Paso[]): Promise<string> {
  messages.push({ role: "user", content: pregunta });
  for (let ronda = 1; ronda <= 8; ronda++) {
    const resp = await llm(messages);
    messages.push({ role: "assistant", content: resp.content ?? "", tool_calls: resp.tool_calls });
    if (!resp.tool_calls?.length) {
      if (!resp.content?.trim() && ronda < 8) {
        messages.pop();
        messages.push({ role: "user", content: "Con base en los resultados de las herramientas, responde al usuario." });
        continue;
      }
      return resp.content;
    }
    for (const call of resp.tool_calls) {
      const { name, arguments: args } = call.function;
      const paso: Paso = { herramienta: name, argumentos: args };
      pasos.push(paso);
      let texto: string;
      try {
        const r = await mcp.callTool({ name, arguments: args });
        texto = (r.content as { text?: string }[]).map(x => x.text ?? "").join("\n") || "Sin resultado.";
        paso.error = Boolean(r.isError);
      } catch (e) {
        texto = JSON.stringify({ error: (e as Error).message });
        paso.error = true;
      }
      paso.resultado = texto;
      messages.push({ role: "tool", tool_name: name, content: texto });
    }
  }
  throw new Error("Se alcanzó el límite de rondas de herramientas.");
}

// 3. Servidor web.
const sesiones = new Map<string, Sesion>();
const HORAS_SESION = 2;
const sesion = (id: string): Sesion => {
  const ahora = Date.now();
  for (const [k, s] of sesiones) if (ahora - s.usado > HORAS_SESION * 3600_000) sesiones.delete(k);
  let s = sesiones.get(id);
  if (!s) { s = { messages: [sistema()], cola: Promise.resolve(), usado: ahora }; sesiones.set(id, s); }
  s.usado = ahora;
  return s;
};
const idValido = (v: unknown): v is string => typeof v === "string" && /^[a-z0-9-]{8,64}$/i.test(v);

const app = express();
app.use(express.json({ limit: "20kb" }));
app.get("/", (_req, res) => { res.type("html").send(PAGINA); });
app.get("/api/info", (_req, res) => { res.json({ modelo: config.llm.model, herramientas: tools.map(t => t.name) }); });

app.post("/api/chat", async (req, res) => {
  const { sesion: id, mensaje } = req.body ?? {};
  if (!idValido(id)) { res.status(400).json({ error: "Sesión inválida." }); return; }
  if (typeof mensaje !== "string" || !mensaje.trim() || mensaje.length > 2000) {
    res.status(400).json({ error: "Escriba un mensaje de 1 a 2000 caracteres." }); return;
  }
  const s = sesion(id);
  const pasos: Paso[] = [];
  // Las preguntas de una misma conversación se atienden en orden.
  const tarea = s.cola.then(() => responder(s.messages, mensaje.trim(), pasos));
  s.cola = tarea.catch(() => undefined);
  try {
    const respuesta = await tarea;
    console.log(`[web] ${id.slice(0, 6)} -> ${pasos.map(p => p.herramienta).join(", ") || "sin herramientas"}`);
    res.json({ respuesta, pasos });
  } catch (e) {
    res.status(500).json({ error: (e as Error).message, pasos });
  }
});

app.post("/api/nuevo", (req, res) => {
  const id = req.body?.sesion;
  if (idValido(id)) sesiones.delete(id);
  res.json({ ok: true });
});

app.listen(config.web.port, config.web.host, () => {
  console.log(`Chat web en http://${config.web.host}:${config.web.port}`);
  console.log(`Modelo: ${config.llm.model} (${chatUrl}) | Servidor MCP: ${config.mcp.url}`);
  console.log(`Herramientas: ${tools.map(t => t.name).join(", ")}`);
});
