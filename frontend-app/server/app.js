import { createServer } from "node:http";
import { DEMO_ACCOUNTS, StoreError } from "./store.js";
import { serveStatic } from "./static.js";

const MAX_BODY = 8_000_000;

// Jalur backend AI yang boleh dipanggil dari halaman Pemilik. Selain ini ditolak.
const AI_ROUTES = [
  ["GET", /^\/api\/(status|dashboard|guardrails|inventory|forecast|runs|approvals|purchase-orders|webhook-events|llm\/status|mock-supplier\/inbox)$/],
  ["GET", /^\/api\/runs\/[\w-]+$/],
  ["POST", /^\/api\/runs$/],
  ["POST", /^\/api\/approvals\/[\w-]+\/(approve|reject)$/],
  ["POST", /^\/api\/purchase-orders\/[\w-]+\/(resend|receive)$/],
  ["POST", /^\/api\/ingredients\/[\w-]+\/(restock|deduct)$/],
  ["PATCH", /^\/api\/stock-counts\/[\d-]+\/\w+$/],
  ["POST", /^\/api\/llm\/(verify|config)$/],
  ["DELETE", /^\/api\/llm\/config$/],
  ["POST", /^\/api\/demo\/reset$/],
];

async function readBody(request) {
  const chunks = [];
  let size = 0;
  for await (const chunk of request) {
    size += chunk.length;
    if (size > MAX_BODY) throw new StoreError(413, "Ukuran data terlalu besar.");
    chunks.push(chunk);
  }
  return Buffer.concat(chunks).toString("utf8");
}

async function readJson(request) {
  try {
    const value = JSON.parse((await readBody(request)) || "{}");
    if (value && typeof value === "object") return value;
  } catch (error) {
    if (error instanceof StoreError) throw error;
  }
  throw new StoreError(400, "Isi permintaan tidak valid.");
}

function send(response, status, body) {
  response.writeHead(status, { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" });
  response.end(JSON.stringify(body));
}

export function createApp({ store, ai, sessions, distDir, serveDist, log = console }) {
  function authenticate(request, { roles, allowFrozen = false } = {}) {
    const session = sessions.verify(/^Bearer (.+)$/.exec(request.headers.authorization || "")?.[1]);
    const account = session && store.account(session.email);
    if (!account || account.deleted || account.approved === false || account.role !== session.role) {
      throw new StoreError(401, "Sesi berakhir. Silakan masuk lagi.");
    }
    if (account.frozen && !allowFrozen) throw new StoreError(403, "Akun sedang dibekukan Pemilik.");
    if (roles && !roles.includes(session.role)) throw new StoreError(403, "Peran Anda tidak boleh melakukan aksi ini.");
    return session;
  }
  const owner = (request) => authenticate(request, { roles: ["pemilik"] });
  const employee = (request) => authenticate(request, { roles: ["karyawan"] });

  async function proxyAi(request, response, url) {
    owner(request);
    const path = url.pathname.slice("/ai-api".length);
    if (!AI_ROUTES.some(([method, pattern]) => method === request.method && pattern.test(path))) {
      throw new StoreError(404, "Endpoint tidak ditemukan.");
    }
    const body = request.method === "GET" ? undefined : await readBody(request);
    // Pesanan kasir yang masih antre dikirim dulu supaya agen membaca data terbaru.
    if (request.method === "POST") await store.flushAiQueue();
    let upstream;
    try {
      upstream = await ai.request(path + url.search, { method: request.method, body, timeoutMs: 60_000 });
    } catch (error) {
      log.error("Backend AI tidak terjangkau:", error.message);
      throw new StoreError(502, "Asisten AI belum dapat dihubungi. Coba lagi sebentar.");
    }
    const text = await upstream.text();
    if (path === "/api/demo/reset" && upstream.ok) await store.syncWithBackend();
    response.writeHead(upstream.status, { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" });
    response.end(text);
  }

  async function handleApi(request, response, url) {
    const route = `${request.method} ${url.pathname}`;
    if (!store.isReady()) throw new StoreError(503, "Server sedang menyiapkan data. Coba lagi beberapa detik.");

    if (route === "POST /api/session") {
      const { role } = await readJson(request);
      if (!Object.hasOwn(DEMO_ACCOUNTS, role)) throw new StoreError(400, "Peran tidak dikenal.");
      const { email, name } = await store.openDemoAccount(role);
      return send(response, 200, { email, name, role, token: sessions.issue(email, role) });
    }
    if (route === "GET /api/state") {
      const session = authenticate(request, { allowFrozen: true });
      return send(response, 200, store.view(session, url.searchParams.get("since")));
    }
    if (route === "PUT /api/shared") {
      owner(request);
      const { key, value } = await readJson(request);
      if (typeof value !== "string") throw new StoreError(400, "Isi data tidak valid.");
      await store.write(key, value);
      return send(response, 200, { ok: true });
    }
    if (route === "POST /api/account/name") {
      const session = authenticate(request);
      return send(response, 200, await store.rename(session, (await readJson(request)).name));
    }
    if (route === "POST /api/account/password") {
      const session = authenticate(request);
      const res = await store.changePassword(session, await readJson(request));
      return send(response, 200, { ...res, ...store.view(session) });
    }
    if (route === "POST /api/account/email") {
      const session = authenticate(request);
      const res = await store.changeEmail(session, await readJson(request));
      if (res.applied) {
        const nextSession = { ...session, email: res.email };
        const token = sessions.issue(res.email, session.role);
        return send(response, 200, { ...res, token, ...store.view(nextSession) });
      }
      return send(response, 200, { ...res, ...store.view(session) });
    }
    const accountDecision = /^POST \/api\/account-changes\/([\w-]+)\/(approve|reject)$/.exec(route);
    if (accountDecision) {
      const session = owner(request);
      const body = await readJson(request);
      await store.decideAccountChange(session, accountDecision[1], accountDecision[2] === "approve", body.reviewNote);
      return send(response, 200, store.view(session));
    }
    const recoveryDecision = /^POST \/api\/recovery-requests\/([\w-]+)\/(reset|dismiss)$/.exec(route);
    if (recoveryDecision) {
      const session = owner(request);
      const body = await readJson(request);
      await store.resolveRecovery(session, recoveryDecision[1], { action: recoveryDecision[2], tempPassword: body.tempPassword });
      return send(response, 200, store.view(session));
    }
    if (route === "POST /api/products") {
      const session = owner(request);
      const res = await store.createProduct(await readJson(request));
      return send(response, 201, { ...res, ...store.view(session) });
    }
    if (route === "POST /api/promos") {
      const session = owner(request);
      const promo = await store.createPromo(await readJson(request));
      return send(response, 201, { promo, ...store.view(session) });
    }
    const promoRoute = /^(PATCH|DELETE) \/api\/promos\/([\w-]+)$/.exec(route);
    if (promoRoute) {
      const session = owner(request);
      if (promoRoute[1] === "PATCH") {
        const promo = await store.updatePromo(promoRoute[2], await readJson(request));
        return send(response, 200, { promo, ...store.view(session) });
      }
      await store.deletePromo(promoRoute[2]);
      return send(response, 200, { ok: true, ...store.view(session) });
    }
    const productStockRoute = /^POST \/api\/products\/([\w-]+)\/stock$/.exec(route);
    if (productStockRoute) {
      const session = owner(request);
      const res = await store.updateProductStock(productStockRoute[1], await readJson(request));
      return send(response, 200, { ...res, ...store.view(session) });
    }
    if (route === "POST /api/transactions") {
      const session = employee(request);
      const transaction = await store.createOrder(session, await readJson(request));
      void store.flushAiQueue();
      return send(response, 201, { transaction, ...store.view(session) });
    }
    if (route === "POST /api/delete-requests") {
      const session = employee(request);
      await store.requestDeletion(session, String((await readJson(request)).transactionId || ""));
      return send(response, 201, store.view(session));
    }
    const decision = /^POST \/api\/delete-requests\/([\w-]+)\/(approve|reject)$/.exec(route);
    if (decision) {
      const session = owner(request);
      await store.decideDeletion(session, decision[1], decision[2] === "approve");
      void store.flushAiQueue();
      return send(response, 200, store.view(session));
    }
    throw new StoreError(404, "Endpoint tidak ditemukan.");
  }

  return createServer(async (request, response) => {
    response.setHeader("X-Content-Type-Options", "nosniff");
    response.setHeader("X-Frame-Options", "SAMEORIGIN");
    response.setHeader("Referrer-Policy", "same-origin");
    try {
      const url = new URL(request.url, "http://localhost");
      if (url.pathname === "/healthz") return send(response, store.isReady() ? 200 : 503, { ready: store.isReady() });
      if (url.pathname.startsWith("/ai-api/")) return await proxyAi(request, response, url);
      if (url.pathname.startsWith("/api/")) return await handleApi(request, response, url);
      const readable = request.method === "GET" || request.method === "HEAD";
      if (serveDist && readable && await serveStatic(distDir, url.pathname, response, request.method === "HEAD")) return;
      send(response, 404, { error: "Halaman tidak ditemukan." });
    } catch (error) {
      if (!(error instanceof StoreError)) log.error("Kesalahan server:", error);
      if (response.headersSent) return response.end();
      send(response, error.status || 500, { error: error instanceof StoreError ? error.message : "Terjadi kesalahan server." });
    }
  });
}
