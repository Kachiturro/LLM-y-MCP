import express from "express";
import { z } from "zod";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/streamableHttp.js";
import { loadConfig } from "../config.js";
import { Biblioteca } from "./biblioteca.js";

const config = loadConfig();
process.title = "Servidor MCP - biblioteca";
const biblioteca = new Biblioteca(config.dataFile);
const HERRAMIENTAS = ["buscar_libros", "consultar_disponibilidad", "prestar_libro", "devolver_libro", "listar_prestamos"];

/** Ejecuta la lógica y la convierte en resultado MCP; los errores de validación se devuelven con isError. */
function run(fn: () => unknown) {
  try {
    return { content: [{ type: "text" as const, text: JSON.stringify(fn()) }] };
  } catch (e) {
    return { isError: true, content: [{ type: "text" as const, text: JSON.stringify({ error: (e as Error).message }) }] };
  }
}

/** Crea un servidor MCP con las herramientas de la biblioteca (nombre, descripción y esquema de parámetros). */
function buildServer() {
  const server = new McpServer({ name: "biblioteca-prestamos", version: "1.0.0" });

  server.registerTool("buscar_libros", {
    description: "Busca libros en el catálogo de la biblioteca por título, autor o saga, y/o por categoría. Devuelve clave, título, autor y ejemplares disponibles.",
    inputSchema: {
      texto: z.string().optional().describe("Texto a buscar en título, autor o saga, por ejemplo 'Lovecraft' o 'hielo y fuego'"),
      categoria: z.string().optional().describe("Categoría: fantasia, terror, poesia, aventura o filosofia"),
    },
  }, ({ texto, categoria }) => run(() => biblioteca.buscar(texto, categoria)));

  server.registerTool("consultar_disponibilidad", {
    description: "Consulta cuántos ejemplares de un libro están disponibles a partir de su clave. Si no hay, indica la fecha de devolución más próxima.",
    inputSchema: { clave: z.string().describe("Clave del libro con formato AAA-000, por ejemplo HYF-001") },
  }, ({ clave }) => run(() => biblioteca.consultar(clave)));

  server.registerTool("prestar_libro", {
    description: "Registra el préstamo de un libro a un usuario y genera un folio. Máximo 3 préstamos activos por usuario; duración de 1 a 21 días (14 por omisión).",
    inputSchema: {
      clave: z.string().describe("Clave del libro, por ejemplo SKG-002"),
      usuario: z.string().describe("Nombre completo de la persona que se lleva el libro"),
      dias: z.number().optional().describe("Días de préstamo, entero de 1 a 21 (opcional, 14 por omisión)"),
    },
  }, ({ clave, usuario, dias }) => run(() => biblioteca.prestar(clave, usuario, dias)));

  server.registerTool("devolver_libro", {
    description: "Registra la devolución de un préstamo a partir de su folio e indica si hubo días de retraso.",
    inputSchema: { folio: z.string().describe("Folio del préstamo con formato PR-0000, por ejemplo PR-0002") },
  }, ({ folio }) => run(() => biblioteca.devolver(folio)));

  server.registerTool("listar_prestamos", {
    description: "Lista los préstamos activos (y opcionalmente los devueltos), con fecha límite y si están vencidos. Se puede filtrar por usuario.",
    inputSchema: {
      usuario: z.string().optional().describe("Nombre del usuario para filtrar (opcional)"),
      incluirDevueltos: z.boolean().optional().describe("true para incluir también los préstamos ya devueltos"),
    },
  }, ({ usuario, incluirDevueltos }) => run(() => biblioteca.listarPrestamos(usuario, incluirDevueltos)));

  return server;
}

const app = express();
app.use(express.json());

// Verificación rápida desde el navegador o curl: GET /health
app.get("/health", (_req, res) => {
  res.json({ status: "ok", servidor: "biblioteca-prestamos",
    mcp: `http://${config.server.host}:${config.server.port}${config.server.path}`, herramientas: HERRAMIENTAS });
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
  console.log(`Servidor MCP 'biblioteca-prestamos' escuchando en http://${config.server.host}:${config.server.port}${config.server.path}`);
  console.log(`Datos: ${config.dataFile}`);
  console.log(`Herramientas: ${HERRAMIENTAS.join(", ")}`);
});
