// Genera docs/Reporte-LLM-MCP.odt y .pdf a partir de docs/reporte.html usando LibreOffice.
// Las capturas se incrustan como data URI para que queden dentro del documento.
import { readFileSync, writeFileSync, mkdirSync, rmSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { resolve, dirname, join } from "node:path";
import { tmpdir } from "node:os";

const soffice = process.env.SOFFICE ?? "C:\\Program Files\\LibreOffice\\program\\soffice.exe";
const src = resolve("docs/reporte.html");
let html = readFileSync(src, "utf8");
html = html.replace(/src="([^"]+\.png)"/g, (_, p) => {
  const b64 = readFileSync(resolve(dirname(src), p)).toString("base64");
  return `src="data:image/png;base64,${b64}"`;
});
const tmp = join(tmpdir(), "reporte-llm-mcp");
rmSync(tmp, { recursive: true, force: true });
mkdirSync(tmp, { recursive: true });
const tmpHtml = join(tmp, "Reporte-LLM-MCP.html");
writeFileSync(tmpHtml, html);

const run = (args) => execFileSync(soffice, ["--headless", "--norestore", ...args], { stdio: "inherit" });
run(["--infilter=HTML (StarWriter)", "--convert-to", "odt:writer8", "--outdir", tmp, tmpHtml]);
const odt = join(tmp, "Reporte-LLM-MCP.odt");
run(["--convert-to", "pdf:writer_pdf_Export", "--outdir", tmp, odt]);
mkdirSync("docs", { recursive: true });
for (const ext of ["odt", "pdf"]) writeFileSync(`docs/Reporte-LLM-MCP.${ext}`, readFileSync(join(tmp, `Reporte-LLM-MCP.${ext}`)));
console.log("Generados: docs/Reporte-LLM-MCP.odt y docs/Reporte-LLM-MCP.pdf");
