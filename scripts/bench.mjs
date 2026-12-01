// Compara modelos ejecutando la demo con cada uno. Uso: node scripts/bench.mjs qwen2.5:7b gemma4:12b ...
import { spawnSync, execSync } from "node:child_process";
import { readFileSync } from "node:fs";

const input = readFileSync("evidencias/preguntas-demo.txt");
for (const model of process.argv.slice(2)) {
  execSync("git checkout -q data/biblioteca.json");
  const t = Date.now();
  const r = spawnSync("npx.cmd", ["tsx", "src/client/index.ts", `--model=${model}`], {
    input, env: { ...process.env, NO_COLOR: "1" }, encoding: "utf8", shell: true, timeout: 600000,
  });
  const out = (r.stdout + r.stderr).split("\n").filter(l => /\[MCP\] (El modelo solicita|Argumentos|Resultado)|Asistente:|Error/.test(l));
  console.log(`\n===== ${model} (${((Date.now() - t) / 1000).toFixed(1)} s) =====\n${out.join("\n")}`);
}
execSync("git checkout -q data/biblioteca.json");
