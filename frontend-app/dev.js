/* Satu perintah untuk semua: backend AI (8000), API kasir (3001), dan Vite (5173). */
import { execSync, spawn } from "node:child_process";
import { existsSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const frontendDir = dirname(fileURLToPath(import.meta.url));
const backendDir = resolve(frontendDir, "..", "backend");
const isWindows = process.platform === "win32";

/** Python dari backend/.venv bila ada, selain itu Python sistem. */
function findPython() {
  for (const bin of [join("Scripts", "python.exe"), join("bin", "python")]) {
    const candidate = join(backendDir, ".venv", bin);
    if (existsSync(candidate)) return candidate;
  }
  return isWindows ? "python" : "python3";
}

const processes = [
  { name: "backend AI", command: findPython(), args: ["-m", "uvicorn", "app.main:app", "--host", "127.0.0.1", "--port", "8000"], cwd: backendDir },
  { name: "API kasir", command: process.execPath, args: ["api-server.js"], cwd: frontendDir },
  { name: "Vite", command: process.execPath, args: ["node_modules/vite/bin/vite.js", "--host", "0.0.0.0"], cwd: frontendDir },
];
const children = [];
let stopping = false;

function stop(code = 0) {
  if (stopping) return;
  stopping = true;
  for (const child of children) {
    if (!child.pid || child.exitCode !== null) continue;
    try {
      if (isWindows) execSync(`taskkill /pid ${child.pid} /T /F`, { stdio: "ignore" });
      else child.kill("SIGTERM");
    } catch {
      // proses sudah berhenti
    }
  }
  process.exitCode = code;
}

for (const { name, command, args, cwd } of processes) {
  const child = spawn(command, args, { cwd, stdio: "inherit", env: { ...process.env, PYTHONUTF8: "1" } });
  children.push(child);
  child.on("error", (error) => {
    console.error(`Gagal menjalankan ${name}: ${error.message}`);
    stop(1);
  });
  child.on("exit", (code) => {
    if (stopping) return;
    console.error(`Proses ${name} berhenti (kode ${code}).`);
    if (name === "backend AI") console.error("Pastikan dependensi terpasang: cd backend, lalu pip install -r requirements.txt");
    stop(code || 1);
  });
}
process.on("SIGINT", () => stop(0));
process.on("SIGTERM", () => stop(0));
