import { randomBytes } from "node:crypto";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const production = process.env.NODE_ENV === "production";

export const config = {
  production,
  port: Number(process.env.PORT || process.env.API_PORT || 3001),
  host: process.env.HOST || (production ? "0.0.0.0" : "127.0.0.1"),
  aiBackendUrl: (process.env.AI_BACKEND_URL || "http://127.0.0.1:8000").replace(/\/$/, ""),
  internalToken: process.env.INTERNAL_API_TOKEN || "",
  // Tanpa SESSION_SECRET, sesi tetap aman tetapi pengguna harus masuk lagi setelah server dimulai ulang.
  sessionSecret: process.env.SESSION_SECRET || randomBytes(32).toString("hex"),
  sessionHours: 12,
  storePath: resolve(process.env.STORE_PATH || resolve(root, "data/shared-store.json")),
  seedPath: resolve(root, "seed/demo-store.json"),
  distDir: resolve(root, "dist"),
};
