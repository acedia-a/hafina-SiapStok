import { existsSync, readFileSync } from "node:fs";
import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

const gateway = `http://127.0.0.1:${process.env.API_PORT || 3001}`;
const httpsCertificate = "certs/server.crt";
const httpsKey = "certs/server.key";
const httpsOptions = existsSync(httpsCertificate) && existsSync(httpsKey)
  ? { key: readFileSync(httpsKey), cert: readFileSync(httpsCertificate) }
  : undefined;

/**
 * Skrip halaman dimuat LegacyPage lewat <script src="/nama.js">, jadi Vite tidak mengenalinya sebagai
 * bagian dari build. Plugin ini menyalinnya ke dist agar versi production tidak kehilangan logikanya.
 */
const PAGE_SCRIPTS = ["auth.js", "data-sync.js", "script.js", "app.js", "karyawan.js", "pemilik.js", "ai-assistant.js", "settings.js"];
const pageScripts = {
  name: "salin-skrip-halaman",
  apply: "build",
  generateBundle() {
    for (const fileName of PAGE_SCRIPTS) {
      this.emitFile({ type: "asset", fileName, source: readFileSync(fileName, "utf8") });
    }
  },
};

export default defineConfig({
  plugins: [react(), pageScripts],
  server: {
    host: "0.0.0.0",
    https: httpsOptions,
    proxy: { "/api": gateway, "/ai-api": gateway },
  },
  build: {
    rollupOptions: {
      input: { login: "index.html", employee: "karyawan.html", owner: "pemilik.html" },
    },
  },
});
