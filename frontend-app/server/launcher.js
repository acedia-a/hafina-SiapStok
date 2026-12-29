import { execSync, spawn } from "node:child_process";
import { randomBytes } from "node:crypto";
import { existsSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

export const frontendDir = resolve(dirname(fileURLToPath(import.meta.url)), "..");
export const backendDir = resolve(frontendDir, "..", "backend");

/** Python dari .venv/venv proyek bila ada, selain itu Python sistem. */
function findPython() {
  for (const dir of [backendDir, resolve(frontendDir, "..")]) {
    for (const env of [".venv", "venv"]) {
      for (const bin of [join("Scripts", "python.exe"), join("bin", "python")]) {
        const candidate = join(dir, env, bin);
        if (existsSync(candidate)) return candidate;
      }
    }
  }
  return process.platform === "win32" ? "python" : "python3";
}

/** Rahasia antar-proses dibuat baru setiap kali aplikasi dijalankan, kecuali sudah diatur di environment. */
const aiPort = process.env.AI_PORT || "8000";
const sharedEnv = {
  ...process.env,
  PYTHONUTF8: "1",
  AI_BACKEND_URL: `http://127.0.0.1:${aiPort}`,
  INTERNAL_API_TOKEN: process.env.INTERNAL_API_TOKEN || randomBytes(24).toString("hex"),
};

export function backendProcess({ reload = false } = {}) {
  return {
    name: "backend AI",
    command: findPython(),
    args: ["-m", "uvicorn", "app.main:app", ...(reload ? ["--reload", "--reload-dir", "app"] : []), "--host", "127.0.0.1", "--port", aiPort],
    cwd: backendDir,
    env: {
      ...sharedEnv,
      PORT: aiPort, // PORT dari hosting milik gateway, bukan backend
      WEBHOOK_SECRET: process.env.WEBHOOK_SECRET || randomBytes(24).toString("hex"),
    },
  };
}

export const gatewayProcess = (env = {}) => ({
  name: "gateway",
  command: process.execPath,
  args: ["api-server.js"],
  cwd: frontendDir,
  env: { ...sharedEnv, ...env },
});

/** Jalankan semua proses. Bila satu berhenti, semuanya dihentikan supaya kegagalan tidak tersembunyi. */
export function runTogether(processes) {
  const children = [];
  let stopping = false;

  function stop(code) {
    if (stopping) return;
    stopping = true;
    for (const child of children) {
      if (!child.pid || child.exitCode !== null) continue;
      try {
        if (process.platform === "win32") execSync(`taskkill /pid ${child.pid} /T /F`, { stdio: "ignore" });
        else child.kill("SIGTERM");
      } catch {
        // proses sudah berhenti
      }
    }
    process.exitCode = code;
  }

  for (const { name, command, args, cwd, env } of processes) {
    const child = spawn(command, args, { cwd, env, stdio: "inherit" });
    children.push(child);
    child.on("error", (error) => {
      console.error(`Gagal menjalankan ${name}: ${error.message}`);
      stop(1);
    });
    child.on("exit", (code) => {
      if (!stopping) console.error(`Proses ${name} berhenti (kode ${code}). Aplikasi dihentikan.`);
      stop(code || 1);
    });
  }
  process.on("SIGINT", () => stop(0));
  process.on("SIGTERM", () => stop(0));
}
