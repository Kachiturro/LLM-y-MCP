import * as readline from "node:readline/promises";
import { stdin, stdout } from "node:process";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import { loadConfig } from "../config.js";

interface ToolCall { function: { name: string; arguments: Record<string, unknown> } }
interface Message { role: "system" | "user" | "assistant" | "tool"; content: string; tool_calls?: ToolCall[]; tool_name?: string }

const config = loadConfig();
process.title = "Chat MCP - asistente";
const chatUrl = config.llm.baseUrl.replace(/\/$/, "") + config.llm.chatPath;
const colors = { gray: "\x1b[90m", cyan: "\x1b[36m", yellow: "\x1b[33m", green: "\x1b[32m", red: "\x1b[31m", reset: "\x1b[0m" };
const c = process.env.NO_COLOR ? Object.fromEntries(Object.keys(colors).map(k => [k, ""])) as typeof colors : colors;

console.log(`${c.cyan}=== Asistente de biblioteca (MCP + LLM local) ===${c.reset}`);
console.log("Configuración efectiva");
console.log(`  Modelo local : ${config.llm.model}`);
console.log(`  API del LLM  : ${chatUrl} (${config.llm.provider})`);
console.log(`  Servidor MCP : ${config.mcp.url}`);
console.log(`  Modo detallado: ${config.client.verbose ? "sí (muestra JSON enviado/recibido del LLM)" : "no"}\n`);

// Imprime JSON indentado en gris (solo en modo detallado).
const dump = (titulo: string, obj: unknown) => {
  if (!config.client.verbose) return;
  console.log(`${c.gray}${titulo}\n${JSON.stringify(obj, null, 2)}${c.reset}`);
};

// 1. Conectar al servidor MCP y descubrir herramientas (equivalente a ListToolsAsync).
console.log("Conectando al servidor MCP...");
const mcp = new Client({ name: "chat-biblioteca", version: "1.0.0" });
try {
  await mcp.connect(new StreamableHTTPClientTransport(new URL(config.mcp.url)));
} catch (e) {
  console.error(`${c.red}No se pudo conectar al servidor MCP en ${config.mcp.url}: ${(e as Error).message}${c.reset}`);
  process.exit(1);
}
const { tools } = await mcp.listTools();
console.log("Herramientas MCP descubiertas:");
for (const t of tools) console.log(`  - ${t.name}: ${t.description}`);

// Convertir definiciones MCP al formato "tools" de Ollama.
const ollamaTools = tools.map(t => ({
  type: "function",
  function: { name: t.name, description: t.description ?? "", parameters: t.inputSchema },
}));

const systemPrompt: Message = {
  role: "system",
  content:
    "Eres el asistente de préstamos de una biblioteca. Responde en español. " +
    `La fecha de hoy es ${new Date().toISOString().slice(0, 10)}. ` +
    "Usa las herramientas disponibles para buscar libros, consultar disponibilidad, prestar, devolver y listar préstamos; nunca inventes claves, folios ni disponibilidad. " +
    "Si no conoces la clave de un libro, usa buscar_libros primero. " +
    "Si el usuario pide un préstamo y da su nombre, registra el préstamo con prestar_libro sin pedir confirmación; el servidor valida la disponibilidad y las reglas. " +
    "Si una herramienta devuelve un error, explícalo al usuario de forma clara.",
};
let messages: Message[] = [systemPrompt];

async function chat(ronda: number): Promise<Message> {
  const body = { model: config.llm.model, stream: false, think: false, messages, tools: ollamaTools, options: { temperature: 0 } };
  if (ronda === 1) {
    // Primera llamada: cuerpo completo (sin el mensaje system, para legibilidad).
    dump(`Extracto del cuerpo enviado al LLM (POST ${config.llm.chatPath}):`,
      { ...body, messages: messages.filter(m => m.role !== "system") });
  } else {
    dump(`Extracto del historial enviado en la llamada ${ronda} al LLM (tools: las mismas ${ollamaTools.length} herramientas):`,
      messages.slice(messages.map(m => m.role).lastIndexOf("user")));
  }
  const res = await fetch(chatUrl, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  if (!res.ok) throw new Error(`LLM respondió ${res.status}: ${await res.text()}`);
  const data = await res.json();
  const { role, content, tool_calls } = data.message;
  dump(tool_calls?.length ? "Respuesta del LLM: aún no responde al usuario; solicita herramienta(s)." : "Respuesta final del LLM, sin tool_calls:",
    { message: { role, content, ...(tool_calls ? { tool_calls } : {}) }, done: data.done });
  return data.message as Message;
}

async function procesar(pregunta: string) {
  messages.push({ role: "user", content: pregunta });
  for (let ronda = 1; ronda <= 8; ronda++) {
    console.log(`${c.gray}[LLM] Llamada ${ronda}: enviando conversación (${messages.length} mensajes) y ${ollamaTools.length} herramientas...${c.reset}`);
    const resp = await chat(ronda);
    messages.push({ role: "assistant", content: resp.content ?? "", tool_calls: resp.tool_calls });
    if (!resp.tool_calls?.length) {
      // Respaldo: algunos modelos ocasionalmente devuelven contenido vacío; se le pide que redacte la respuesta.
      if (!resp.content?.trim() && ronda < 8) {
        messages.pop();
        console.log(`${c.gray}[LLM] Respuesta vacía; se solicita al modelo que redacte la respuesta final.${c.reset}`);
        messages.push({ role: "user", content: "Con base en los resultados de las herramientas, responde al usuario." });
        continue;
      }
      console.log(`\n${c.green}Asistente:${c.reset} ${resp.content}\n`);
      return;
    }
    for (const call of resp.tool_calls) {
      const { name, arguments: args } = call.function;
      console.log(`${c.yellow}[MCP] El modelo solicita: ${name}${c.reset}`);
      console.log(`${c.yellow}[MCP] Argumentos: ${JSON.stringify(args)}${c.reset}`);
      console.log(`${c.yellow}[MCP] Llamando al servidor MCP (tools/call)...${c.reset}`);
      let texto: string;
      try {
        const result = await mcp.callTool({ name, arguments: args }); // equivalente a CallToolAsync
        const content = result.content as { type: string; text?: string }[];
        texto = content.map(x => x.text ?? "").join("\n") || "Sin resultado.";
        console.log(`${result.isError ? c.red : c.yellow}[MCP] Resultado MCP${result.isError ? " (error)" : ""}: ${texto}${c.reset}`);
      } catch (e) {
        texto = JSON.stringify({ error: (e as Error).message });
        console.log(`${c.red}[MCP] Falló la llamada: ${texto}${c.reset}`);
      }
      messages.push({ role: "tool", tool_name: name, content: texto });
    }
  }
  console.log(`${c.red}Se alcanzó el límite de rondas de herramientas.${c.reset}`);
}

console.log(`\nEscribe tu pregunta. Comandos: ${c.cyan}/nuevo${c.reset} (nueva conversación), ${c.cyan}/salir${c.reset}.\n`);
const rl = readline.createInterface({ input: stdin, output: stdin.isTTY ? stdout : undefined, terminal: stdin.isTTY });
rl.setPrompt("Tú: ");
const prompt = () => { if (stdin.isTTY) rl.prompt(); else stdout.write("Tú: "); };
// Si la entrada viene de un archivo (demo/evidencias) se leen todas las líneas primero.
const lines: AsyncIterable<string> | string[] = stdin.isTTY ? rl : await (async () => {
  const all: string[] = []; for await (const l of rl) all.push(l); return all;
})();
prompt();
for await (const line of lines) {
  const q = line.trim();
  if (!stdin.isTTY) console.log(q); // eco cuando la entrada viene de un archivo
  if (!q) { prompt(); continue; }
  if (q === "/salir") break;
  if (q === "/nuevo") { messages = [systemPrompt]; console.log("Conversación reiniciada.\n"); prompt(); continue; }
  try { await procesar(q); } catch (e) { console.log(`${c.red}Error: ${(e as Error).message}${c.reset}\n`); }
  prompt();
}
rl.close();
await mcp.close();
