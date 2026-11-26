import * as readline from "node:readline/promises";
import { stdin, stdout } from "node:process";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import { loadConfig } from "../config.js";

interface ToolCall { function: { name: string; arguments: Record<string, unknown> } }
interface Message { role: "system" | "user" | "assistant" | "tool"; content: string; tool_calls?: ToolCall[]; tool_name?: string }

const config = loadConfig();
const chatUrl = config.llm.baseUrl.replace(/\/$/, "") + config.llm.chatPath;
const colors = { gray: "\x1b[90m", cyan: "\x1b[36m", yellow: "\x1b[33m", green: "\x1b[32m", red: "\x1b[31m", reset: "\x1b[0m" };
const c = process.env.NO_COLOR ? Object.fromEntries(Object.keys(colors).map(k => [k, ""])) as typeof colors : colors;

console.log(`${c.cyan}=== Asistente de inventario (MCP + LLM local) ===${c.reset}`);
console.log(`Modelo LLM   : ${config.llm.model}`);
console.log(`URL del LLM  : ${chatUrl} (${config.llm.provider})`);
console.log(`Servidor MCP : ${config.mcp.url}\n`);

// 1. Conectar al servidor MCP y descubrir herramientas (equivalente a ListToolsAsync).
const mcp = new Client({ name: "chat-inventario", version: "1.0.0" });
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
    "Eres un asistente del inventario de un laboratorio. Responde en español. " +
    "Usa las herramientas disponibles para consultar o modificar el inventario; nunca inventes existencias ni claves. " +
    "Si no conoces la clave de un producto, usa listar_productos primero. " +
    "Si el usuario pide apartar y da su nombre, verifica la existencia y realiza el apartado sin pedir confirmación. " +
    "Si una herramienta devuelve un error, explícalo al usuario de forma clara.",
};
let messages: Message[] = [systemPrompt];

async function chat(): Promise<Message> {
  const res = await fetch(chatUrl, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ model: config.llm.model, messages, tools: ollamaTools, stream: false, options: { temperature: 0 } }),
  });
  if (!res.ok) throw new Error(`LLM respondió ${res.status}: ${await res.text()}`);
  return (await res.json()).message as Message;
}

async function procesar(pregunta: string) {
  messages.push({ role: "user", content: pregunta });
  for (let ronda = 1; ronda <= 8; ronda++) {
    console.log(`${c.gray}[LLM] Enviando conversación (${messages.length} mensajes) y ${ollamaTools.length} herramientas...${c.reset}`);
    const resp = await chat();
    messages.push({ role: "assistant", content: resp.content ?? "", tool_calls: resp.tool_calls });
    if (!resp.tool_calls?.length) {
      console.log(`\n${c.green}Asistente:${c.reset} ${resp.content}\n`);
      return;
    }
    for (const call of resp.tool_calls) {
      const { name, arguments: args } = call.function;
      console.log(`${c.yellow}[MCP] Llamando herramienta: ${name}${c.reset}`);
      console.log(`${c.yellow}[MCP] Argumentos: ${JSON.stringify(args)}${c.reset}`);
      let texto: string;
      try {
        const result = await mcp.callTool({ name, arguments: args }); // equivalente a CallToolAsync
        const content = result.content as { type: string; text?: string }[];
        texto = content.map(x => x.text ?? "").join("\n") || "Sin resultado.";
        console.log(`${result.isError ? c.red : c.yellow}[MCP] Resultado${result.isError ? " (error)" : ""}: ${texto}${c.reset}`);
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
const rl = readline.createInterface({ input: stdin, output: stdout, terminal: stdin.isTTY });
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
