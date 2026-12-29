/** Gateway Hafina: sesi & hak akses, data kasir, penghubung ke backend AI, dan (saat production) halaman web. */
import { createAiClient } from "./server/ai-client.js";
import { createApp } from "./server/app.js";
import { config } from "./server/config.js";
import { createSessions } from "./server/session.js";
import { createStore } from "./server/store.js";

const SYNC_INTERVAL_MS = 15_000;
const RETRY_MS = 1_000;

const ai = createAiClient(config);
const store = createStore({ ...config, ai });
const sessions = createSessions(config.sessionSecret, config.sessionHours);

await store.load();
createApp({ store, ai, sessions, distDir: config.distDir, serveDist: config.production })
  .listen(config.port, config.host, () => console.log(`Gateway Hafina berjalan di http://${config.host}:${config.port}`));

async function keepInSync() {
  const wasReady = store.isReady();
  try {
    await store.syncWithBackend();
    await store.flushAiQueue();
    if (!wasReady) console.log("Data kasir siap dipakai.");
  } catch (error) {
    if (wasReady) console.warn("Backend AI belum menjawab:", error.message);
  }
  setTimeout(keepInSync, store.isReady() ? SYNC_INTERVAL_MS : RETRY_MS);
}
keepInSync();
