/** Mode production: gateway menyajikan hasil build dan API di satu port publik; backend AI hanya di localhost. */
import { existsSync } from "node:fs";
import { join } from "node:path";
import { backendProcess, frontendDir, gatewayProcess, runTogether } from "./server/launcher.js";

if (!existsSync(join(frontendDir, "dist", "index.html"))) {
  console.error("Folder dist belum ada. Jalankan `npm run build` dulu.");
  process.exit(1);
}
runTogether([
  backendProcess(),
  gatewayProcess({ PORT: process.env.PORT || "3000", NODE_ENV: "production" }),
]);
