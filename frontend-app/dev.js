/** Mode pengembangan: backend AI (8000), gateway (3001), dan Vite (5173) dalam satu perintah. */
import { backendProcess, frontendDir, gatewayProcess, runTogether } from "./server/launcher.js";

runTogether([
  backendProcess({ reload: true }),
  gatewayProcess({ PORT: process.env.API_PORT || "3001", NODE_ENV: "development" }),
  { name: "Vite", command: process.execPath, args: ["node_modules/vite/bin/vite.js"], cwd: frontendDir, env: process.env },
]);
