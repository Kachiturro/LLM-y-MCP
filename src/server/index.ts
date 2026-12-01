import express from "express";
import { z } from "zod";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/streamableHttp.js";
import { loadConfig } from "../config.js";
import { Inventario } from "./inventario.js";

const config = loadConfig();
process.title = "Servidor MCP - inventario";
const inv = new Inventario(config.dataFile);

/** Ejecuta la lógica y la convierte en resultado MCP; los errores de validación se devuelven con isError. */
function run(fn: () => unknown) {
  try {
    return { content: [{ type: "text" as const, text: JSON.stringify(fn()) }] };
  } catch (e) {
    return { isError: true, content: [{ type: "text" as const, text: JSON.stringify({ error: (e as Error).message }) }] };
  }
}

function buildServer() {
  const server = new McpServer({ name: "inventario-laboratorio", version: "1.0.0" });

  server.registerTool("listar_productos", {
    description: "Lista los productos del inventario del laboratorio con su clave, nombre, categoría y existencia. Opcionalmente filtra por categoría.",
    inputSchema: { categoria: z.string().optional().describe("Categoría opcional: computo, almacenamiento, electronica, medicion") },
  }, ({ categoria }) => run(() => inv.listar(categoria)));

  server.registerTool("consultar_existencia", {
    description: "Consulta las unidades disponibles de un producto del inventario a partir de su clave.",
    inputSchema: { clave: z.string().describe("Clave del producto con formato AAA-000, por ejemplo LAP-001") },
  }, ({ clave }) => run(() => inv.consultar(clave)));

  server.registerTool("apartar_producto", {
    description: "Aparta (reserva) unidades de un producto para un solicitante y descuenta la existencia. Máximo 10 unidades por solicitud.",
    inputSchema: {
      clave: z.string().describe("Clave del producto, por ejemplo LAP-001"),
      cantidad: z.number().describe("Número entero de unidades a apartar (1 a 10)"),
      solicitante: z.string().describe("Nombre de la persona que aparta"),
    },
  }, ({ clave, cantidad, solicitante }) => run(() => inv.apartar(clave, cantidad, solicitante)));

  server.registerTool("listar_apartados", {
    description: "Lista los apartados registrados, opcionalmente filtrados por solicitante.",
    inputSchema: { solicitante: z.string().optional().describe("Nombre del solicitante (opcional)") },
  }, ({ solicitante }) => run(() => inv.listarApartados(solicitante)));

  return server;
}

const app = express();
app.use(express.json());

// Verificación rápida desde el navegador o curl: GET /health
app.get("/health", (_req, res) => {
  res.json({ status: "ok", servidor: "inventario-laboratorio", mcp: `http://${config.server.host}:${config.server.port}${config.server.path}`,
    herramientas: ["listar_productos", "consultar_existencia", "apartar_producto", "listar_apartados"] });
});

// Modo sin estado: un servidor/transporte nuevo por petición.
app.post(config.server.path, async (req, res) => {
  const server = buildServer();
  const transport = new StreamableHTTPServerTransport({ sessionIdGenerator: undefined });
  res.on("close", () => { transport.close(); server.close(); });
  await server.connect(transport);
  await transport.handleRequest(req, res, req.body);
  console.log(`[MCP] ${req.body?.method ?? "?"}${req.body?.params?.name ? " -> " + req.body.params.name : ""}`);
});
const notAllowed = (_: express.Request, res: express.Response) =>
  res.status(405).json({ jsonrpc: "2.0", error: { code: -32000, message: "Método no permitido." }, id: null });
app.get(config.server.path, notAllowed);
app.delete(config.server.path, notAllowed);

app.listen(config.server.port, config.server.host, () => {
  console.log(`Servidor MCP 'inventario-laboratorio' escuchando en http://${config.server.host}:${config.server.port}${config.server.path}`);
  console.log(`Datos: ${config.dataFile}`);
  console.log("Herramientas: listar_productos, consultar_existencia, apartar_producto, listar_apartados");
});
