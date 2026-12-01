import { readFileSync, existsSync } from "node:fs";
import { resolve } from "node:path";

/** Configuración del proyecto. Prioridad: argumentos CLI (--clave=valor) > variables de entorno
 *  (incluido el archivo .env) > config.json opcional > valores por omisión. */
export interface AppConfig {
  server: { host: string; port: number; path: string };
  mcp: { url: string };
  llm: { provider: string; baseUrl: string; chatPath: string; model: string };
  client: { verbose: boolean };
  web: { host: string; port: number };
  dataFile: string;
}

const defaults: AppConfig = {
  server: { host: "localhost", port: 5000, path: "/mcp" },
  mcp: { url: "http://localhost:5000/mcp" },
  llm: { provider: "ollama", baseUrl: "http://localhost:11434", chatPath: "/api/chat", model: "qwen3.5:9b" },
  client: { verbose: true },
  web: { host: "localhost", port: 8080 },
  dataFile: "data/biblioteca.json",
};

function cliArgs(): Record<string, string> {
  const out: Record<string, string> = {};
  for (const a of process.argv.slice(2)) {
    const m = a.match(/^--([^=]+)=(.*)$/);
    if (m) out[m[1]] = m[2];
  }
  return out;
}

export function loadConfig(): AppConfig {
  const args = cliArgs();
  // Carga .env (o el archivo indicado con --env=) en process.env. Las variables ya definidas en el sistema no se sobrescriben.
  const envFile = resolve(args.env ?? ".env");
  if (existsSync(envFile)) process.loadEnvFile(envFile);
  const file = resolve(args.config ?? process.env.CONFIG_FILE ?? "config.json");
  const fromFile = existsSync(file) ? JSON.parse(readFileSync(file, "utf8").replace(/^\uFEFF/, "")) : {};
  const c: AppConfig = {
    server: { ...defaults.server, ...fromFile.server },
    mcp: { ...defaults.mcp, ...fromFile.mcp },
    llm: { ...defaults.llm, ...fromFile.llm },
    client: { ...defaults.client, ...fromFile.client },
    web: { ...defaults.web, ...fromFile.web },
    dataFile: fromFile.dataFile ?? defaults.dataFile,
  };
  const env = process.env;
  c.server.host = args["host"] ?? env.MCP_HOST ?? c.server.host;
  c.server.port = Number(args["port"] ?? env.MCP_PORT ?? c.server.port);
  c.server.path = args["path"] ?? env.MCP_PATH ?? c.server.path;
  c.mcp.url = args["mcp-url"] ?? env.MCP_URL ?? c.mcp.url;
  c.llm.baseUrl = args["llm-url"] ?? env.LLM_BASE_URL ?? c.llm.baseUrl;
  c.llm.chatPath = args["llm-path"] ?? env.LLM_CHAT_PATH ?? c.llm.chatPath;
  c.llm.model = args["model"] ?? env.LLM_MODEL ?? c.llm.model;
  const verbose = args["verbose"] ?? env.CHAT_VERBOSE;
  if (verbose !== undefined) c.client.verbose = !/^(false|0|no)$/i.test(verbose);
  c.web.host = args["web-host"] ?? env.WEB_HOST ?? c.web.host;
  c.web.port = Number(args["web-port"] ?? env.WEB_PORT ?? c.web.port);
  c.dataFile = args["data"] ?? env.DATA_FILE ?? c.dataFile;
  return c;
}
