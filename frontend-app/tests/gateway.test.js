import assert from "node:assert/strict";
import { mkdtemp } from "node:fs/promises";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { after, before, beforeEach, test } from "node:test";
import { createAiClient } from "../server/ai-client.js";
import { createApp } from "../server/app.js";
import { createSessions } from "../server/session.js";
import { createStore } from "../server/store.js";

const quiet = { log() {}, warn() {}, error() {} };
const seedPath = resolve(import.meta.dirname, "../seed/demo-store.json");
const sessions = createSessions("kunci-uji", 1);
let backend;
let calls;
let failWrites;
let datasetId = "data-1";
let app;
let base;
let store;

before(async () => {
  backend = createServer(async (request, response) => {
    let body = "";
    for await (const chunk of request) body += chunk;
    const path = request.url.split("?")[0];
    calls.push({ method: request.method, path, token: request.headers["x-internal-token"], body: body && JSON.parse(body) });
    const reply = {
      "/api/clock": { business_date: "2027-01-08", demo: true, dataset_id: datasetId },
      "/api/transactions/export": { orders: [{ id: "TRX-20270108-001", date: "2027-01-08", time: "09:00", items: [{ name: "Es Tebak", qty: 1, price: 15000 }], total: 15000, paymentMethod: "Tunai" }] },
      "/api/purchase-orders/PO-0001/receive": {
        id: "PO-0001",
        status: "received",
        affected_menus: [{ menu_id: "M01", nama: "Bolu Kemojo", before_portions: 15, after_portions: 25, added_portions: 10 }],
      },
      "/api/ingredients/I11/restock": {
        ingredient: { ingredient_id: "I11", nama: "Telur ayam", satuan: "butir", stok_saat_ini: 60 },
        affected_menus: [{ menu_id: "M01", nama: "Bolu Kemojo", before_portions: 20, after_portions: 30, added_portions: 10 }],
      },
    }[path] || { ok: true };
    if (path === "/api/demo/reset") datasetId = `data-${Date.now()}`;
    if (path === "/api/production") {
      const payload = body ? JSON.parse(body) : {};
      if (Number(payload.qty) > 10) {
        response.writeHead(409, { "Content-Type": "application/json" });
        response.end(JSON.stringify({ detail: "Bahan baku tidak cukup. Maksimal tambah saat ini: +10." }));
        return;
      }
      response.writeHead(200, { "Content-Type": "application/json" });
      response.end(JSON.stringify({ has_recipe: true, produced_qty: Number(payload.qty), ingredients_used: [] }));
      return;
    }
    if (path === "/api/menus") {
      const payload = body ? JSON.parse(body) : {};
      if (Number(payload.initial_stock) > 50) {
        response.writeHead(409, { "Content-Type": "application/json" });
        response.end(JSON.stringify({ detail: "Bahan baku tidak cukup untuk stok awal." }));
        return;
      }
      response.writeHead(200, { "Content-Type": "application/json" });
      response.end(JSON.stringify({
        menu: { id: "M11", name: payload.name, price: payload.price, category: "makanan" },
        created_ingredients: [{ ingredient_id: "I19", nama: "Keju Cheddar" }],
        recipe: payload.recipe,
      }));
      return;
    }
    response.writeHead(failWrites && path.startsWith("/api/transactions") && request.method !== "GET" ? 503 : 200);
    response.end(JSON.stringify(reply));
  }).listen(0, "127.0.0.1");
  await new Promise((done) => backend.once("listening", done));
});

beforeEach(async () => {
  app?.close();
  calls = [];
  failWrites = false;
  const ai = createAiClient({ aiBackendUrl: `http://127.0.0.1:${backend.address().port}`, internalToken: "internal" });
  store = createStore({ storePath: join(await mkdtemp(join(tmpdir(), "hafina-")), "store.json"), seedPath, ai, log: quiet });
  await store.load();
  await store.syncWithBackend();
  app = createApp({ store, ai, sessions, distDir: resolve(import.meta.dirname, "../seed"), serveDist: true, log: quiet }).listen(0, "127.0.0.1");
  await new Promise((done) => app.once("listening", done));
  base = `http://127.0.0.1:${app.address().port}`;
});

after(() => { app.close(); backend.close(); });

async function call(method, path, { token, body } = {}) {
  const response = await fetch(base + path, {
    method,
    headers: { "Content-Type": "application/json", ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    body: body && JSON.stringify(body),
  });
  return { status: response.status, body: await response.json().catch(() => null) };
}
const login = async (role) => (await call("POST", "/api/session", { body: { role } })).body.token;
const order = (extra = {}) => ({ clientRequestId: `R-${Math.random()}`, items: [{ id: "p1", qty: 2 }], paymentMethod: "Tunai", cashReceived: 60000, ...extra });
const shared = (body, key) => JSON.parse(body.shared[key] || "null");

test("tanpa sesi semua data ditolak", async () => {
  for (const [method, path] of [["GET", "/api/state"], ["PUT", "/api/shared"], ["POST", "/api/transactions"], ["GET", "/ai-api/api/approvals"], ["DELETE", "/ai-api/api/llm/config"]]) {
    assert.equal((await call(method, path, { body: method === "GET" ? undefined : {} })).status, 401, `${method} ${path}`);
  }
  assert.equal((await call("DELETE", "/api/transactions")).status, 404);
});

test("token yang diubah atau kedaluwarsa ditolak", async () => {
  const token = await login("karyawan");
  const forged = Buffer.from(JSON.stringify({ email: "pemilik@demo.com", role: "pemilik", exp: Date.now() + 1e6 })).toString("base64url");
  assert.equal((await call("GET", "/api/state", { token: `${forged}.${token.split(".")[1]}` })).status, 401);
  assert.equal(sessions.verify(sessions.issue("a", "pemilik", Date.now() - 2 * 3_600_000)), null);
});

test("karyawan tidak bisa menyetujui PO, mengubah produk, atau melihat data pemilik", async () => {
  const token = await login("karyawan");
  assert.equal((await call("POST", "/ai-api/api/approvals/APV-1/approve", { token, body: {} })).status, 403);
  assert.equal((await call("PUT", "/api/shared", { token, body: { key: "webkasir_products", value: "[]" } })).status, 403);
  const { body } = await call("GET", "/api/state", { token });
  assert.equal(body.shared.webkasir_expenses, undefined);
  assert.deepEqual(Object.keys(shared(body, "webkasir_users")), ["karyawan@demo.com"]);
});

test("pemilik hanya bisa memanggil jalur AI yang diizinkan dan token internal ikut terkirim", async () => {
  const token = await login("pemilik");
  assert.equal((await call("GET", "/ai-api/api/approvals", { token })).status, 200);
  assert.equal(calls.at(-1).token, "internal");
  assert.equal((await call("DELETE", "/ai-api/api/transactions/TRX-0001", { token })).status, 404);
  assert.equal((await call("POST", "/ai-api/api/mock-supplier/webhook", { token, body: {} })).status, 404);
});

test("harga, tanggal, dan kasir ditentukan server", async () => {
  const token = await login("karyawan");
  const { status, body } = await call("POST", "/api/transactions", {
    token, body: order({ items: [{ id: "p1", qty: 2, price: 1 }], total: 1, date: "2020-01-01", employee: "Orang Lain" }),
  });
  assert.equal(status, 201);
  assert.equal(body.transaction.total, 50000);
  assert.equal(body.transaction.change, 10000);
  assert.equal(body.transaction.date, "2027-01-08");
  assert.equal(body.transaction.employee, "Karyawan Hafina");
  assert.equal(shared(body, "webkasir_products").find((p) => p.id === "p1").stock, 18);
  await store.flushAiQueue();
  assert.equal(calls.find((c) => c.method === "POST" && c.path === "/api/transactions").body.date, "2027-01-08");
});

test("pesanan tidak valid ditolak dan kiriman ulang tidak dobel", async () => {
  const token = await login("karyawan");
  const post = (body) => call("POST", "/api/transactions", { token, body });
  assert.equal((await post(order({ items: [{ id: "p1", qty: -1 }] }))).status, 400);
  assert.equal((await post(order({ items: [{ id: "tidak-ada", qty: 1 }] }))).status, 409);
  assert.equal((await post(order({ cashReceived: 1000 }))).status, 400);
  const same = order();
  assert.equal((await post(same)).body.transaction.id, (await post(same)).body.transaction.id);
});

test("hapus pesanan perlu persetujuan, stok kembali, dan nomor tidak dipakai ulang", async () => {
  const staff = await login("karyawan");
  const boss = await login("pemilik");
  const { transaction } = (await call("POST", "/api/transactions", { token: staff, body: order() })).body;
  assert.equal((await call("POST", "/api/delete-requests", { token: staff, body: { transactionId: transaction.id } })).status, 201);
  assert.equal((await call("POST", "/api/delete-requests", { token: staff, body: { transactionId: transaction.id } })).status, 409);
  const request = shared((await call("GET", "/api/state", { token: boss })).body, "webkasir_transaction_delete_requests")[0];
  assert.equal((await call("POST", `/api/delete-requests/${request.id}/approve`, { token: staff, body: {} })).status, 403);
  const { body } = await call("POST", `/api/delete-requests/${request.id}/approve`, { token: boss, body: {} });
  assert.equal(shared(body, "webkasir_transactions").length, 1);
  assert.equal(shared(body, "webkasir_products").find((p) => p.id === "p1").stock, 20);
  const next = (await call("POST", "/api/transactions", { token: staff, body: order() })).body.transaction;
  assert.notEqual(next.id, transaction.id);
});

test("pesanan yang gagal terkirim ke backend AI dicoba lagi", async () => {
  const token = await login("karyawan");
  failWrites = true;
  await call("POST", "/api/transactions", { token, body: order() });
  await store.flushAiQueue();
  failWrites = false;
  calls = [];
  await store.flushAiQueue();
  assert.equal(calls.filter((c) => c.path === "/api/transactions").length, 1);
});

test("akun beku kehilangan akses, lalu pulih lewat tombol masuk", async () => {
  const staff = await login("karyawan");
  const boss = await login("pemilik");
  const users = shared((await call("GET", "/api/state", { token: boss })).body, "webkasir_users");
  users["karyawan@demo.com"].frozen = true;
  await call("PUT", "/api/shared", { token: boss, body: { key: "webkasir_users", value: JSON.stringify(users) } });
  assert.equal((await call("POST", "/api/transactions", { token: staff, body: order() })).status, 403);
  assert.equal((await call("POST", "/api/transactions", { token: await login("karyawan"), body: order() })).status, 201);
});

test("pemilik terakhir tidak bisa dihapus dan sandi tidak pernah disimpan", async () => {
  const token = await login("pemilik");
  const write = (value) => call("PUT", "/api/shared", { token, body: { key: "webkasir_users", value: JSON.stringify(value) } });
  assert.equal((await write({ "karyawan@demo.com": { role: "karyawan" } })).status, 409);
  await write({ "pemilik@demo.com": { name: "P", role: "pemilik", passwordHash: "x" } });
  assert.doesNotMatch(JSON.stringify((await call("GET", "/api/state", { token })).body), /password/i);
});

test("reset demo mengosongkan pesanan kasir juga", async () => {
  const token = await login("karyawan");
  await call("POST", "/api/transactions", { token, body: order() });
  assert.equal((await call("POST", "/ai-api/api/demo/reset", { token: await login("pemilik"), body: {} })).status, 200);
  assert.equal(shared((await call("GET", "/api/state", { token })).body, "webkasir_transactions").length, 1);
});

test("server statis tidak membocorkan berkas di luar dist", async () => {
  for (const path of ["/..%2fpackage.json", "/%2e%2e/package.json", "/.env"]) {
    assert.equal((await fetch(base + path)).status, 404, path);
  }
});

test("pemilik dapat mengganti kata sandi dan email langsung tanpa membocorkan hash", async () => {
  const token = await login("pemilik");
  const bad = await call("POST", "/api/account/password", { token, body: { currentPassword: "salah", newPassword: "baru123" } });
  assert.equal(bad.status, 400);

  const okPwd = await call("POST", "/api/account/password", { token, body: { currentPassword: "123456", newPassword: "baru123" } });
  assert.equal(okPwd.status, 200);
  assert.equal(okPwd.body.applied, true);

  const okEmail = await call("POST", "/api/account/email", { token, body: { currentPassword: "baru123", newEmail: "boss@hafina.id" } });
  assert.equal(okEmail.status, 200);
  assert.equal(okEmail.body.applied, true);
  assert.equal(okEmail.body.email, "boss@hafina.id");
  assert.ok(okEmail.body.token);

  const stateRes = await call("GET", "/api/state", { token: okEmail.body.token });
  assert.equal(stateRes.status, 200);
  assert.doesNotMatch(JSON.stringify(stateRes.body), /password/i);
  assert.doesNotMatch(JSON.stringify(stateRes.body), /baru123/);
});

test("karyawan mengajukan ganti kata sandi dan email, lalu disetujui pemilik", async () => {
  const staff = await login("karyawan");
  const boss = await login("pemilik");

  const reqPwd = await call("POST", "/api/account/password", { token: staff, body: { currentPassword: "123456", newPassword: "stafbaru1" } });
  assert.equal(reqPwd.status, 200);
  assert.equal(reqPwd.body.pending, true);
  assert.doesNotMatch(JSON.stringify(reqPwd.body), /password/i);
  assert.doesNotMatch(JSON.stringify(reqPwd.body), /stafbaru1/);

  const reqEmail = await call("POST", "/api/account/email", { token: staff, body: { currentPassword: "123456", newEmail: "staf@hafina.id" } });
  assert.equal(reqEmail.status, 200);
  assert.equal(reqEmail.body.pending, true);

  assert.equal((await call("POST", `/api/account-changes/${reqPwd.body.requestId}/approve`, { token: staff, body: {} })).status, 403);
  assert.equal((await call("POST", `/api/account-changes/${reqPwd.body.requestId}/approve`, { token: boss, body: {} })).status, 200);
  assert.equal((await call("POST", `/api/account-changes/${reqEmail.body.requestId}/approve`, { token: boss, body: {} })).status, 200);

  const stateBoss = await call("GET", "/api/state", { token: boss });
  assert.ok(shared(stateBoss.body, "webkasir_users")["staf@hafina.id"]);
  assert.equal(shared(stateBoss.body, "webkasir_users")["karyawan@demo.com"], undefined);
});

test("pesanan karyawan tidak boleh melebihi stok produk yang diatur pemilik", async () => {
  const boss = await login("pemilik");
  const staff = await login("karyawan");

  const products = shared((await call("GET", "/api/state", { token: boss })).body, "webkasir_products");
  const target = products.find((p) => p.id === "p1");
  target.stock = 2;
  assert.equal((await call("PUT", "/api/shared", { token: boss, body: { key: "webkasir_products", value: JSON.stringify(products) } })).status, 200);

  const over = await call("POST", "/api/transactions", {
    token: staff,
    body: order({ items: [{ id: "p1", qty: 3 }], cashReceived: 100000 }),
  });
  assert.equal(over.status, 409);

  const ok = await call("POST", "/api/transactions", {
    token: staff,
    body: order({ items: [{ id: "p1", qty: 2 }], cashReceived: 100000 }),
  });
  assert.equal(ok.status, 201);
  assert.equal(shared(ok.body, "webkasir_products").find((p) => p.id === "p1").stock, 0);

  const empty = await call("POST", "/api/transactions", {
    token: staff,
    body: order({ items: [{ id: "p1", qty: 1 }], cashReceived: 100000 }),
  });
  assert.equal(empty.status, 409);
});

test("pesanan tunai impor dan baru selalu memiliki uang diterima dan kembalian numerik", async () => {
  const staff = await login("karyawan");
  const initialState = await call("GET", "/api/state", { token: staff });
  const imported = shared(initialState.body, "webkasir_transactions").find((t) => t.id === "TRX-20270108-001");
  assert.equal(imported.paymentMethod, "Tunai");
  assert.equal(imported.cashReceived, 15000);
  assert.equal(imported.change, 0);

  const created = await call("POST", "/api/transactions", {
    token: staff,
    body: order({ items: [{ id: "p1", qty: 2 }], cashReceived: 100000 }),
  });
  assert.equal(created.status, 201);
  assert.equal(created.body.transaction.total, 50000);
  assert.equal(created.body.transaction.cashReceived, 100000);
  assert.equal(created.body.transaction.change, 50000);
  await store.flushAiQueue();
  const synced = calls.find((c) => c.method === "POST" && c.path === "/api/transactions").body;
  assert.equal(synced.cashReceived, 100000);
  assert.equal(synced.change, 50000);
});

test("tambah stok produk memotong bahan, menolak jika kurang, dan restok tidak menaikkan kue otomatis", async () => {
  const boss = await login("pemilik");
  const staff = await login("karyawan");

  // Restok bahan / terima PO tidak otomatis menaikkan stok produk jadi (tetap 20)
  const poRes = await call("POST", "/ai-api/api/purchase-orders/PO-0001/receive", { token: boss, body: {} });
  assert.equal(poRes.status, 200);
  const afterPo = shared((await call("GET", "/api/state", { token: staff })).body, "webkasir_products").find((p) => p.id === "p1").stock;
  assert.equal(afterPo, 20);

  // Mengurangi stok produk di bawah stok saat ini (20 -> 15) wajib ditolak 400 dan stok tetap 20
  const reduced = await call("POST", "/api/products/p1/stock", { token: boss, body: { stock: 15 } });
  assert.equal(reduced.status, 400);
  const unchanged = shared((await call("GET", "/api/state", { token: staff })).body, "webkasir_products").find((p) => p.id === "p1").stock;
  assert.equal(unchanged, 20);

  // Tambah stok melebihi bahan baku (+15 -> 35) ditolak 409 dan stok produk tetap 20
  const over = await call("POST", "/api/products/p1/stock", { token: boss, body: { stock: 35 } });
  assert.equal(over.status, 409);
  const stillTwenty = shared((await call("GET", "/api/state", { token: staff })).body, "webkasir_products").find((p) => p.id === "p1").stock;
  assert.equal(stillTwenty, 20);

  // Tambah stok dalam batas bahan (+5 -> 25) berhasil dan memanggil /api/production
  const ok = await call("POST", "/api/products/p1/stock", { token: boss, body: { stock: 25 } });
  assert.equal(ok.status, 200);
  assert.equal(ok.body.product.stock, 25);
  assert.equal(calls.filter((c) => c.path === "/api/production" && c.body?.qty === 5).length, 1);

  // Penjualan kasir berikutnya mengirim deductIngredients: false agar tidak double-deduct
  const sale = await call("POST", "/api/transactions", {
    token: staff,
    body: order({ items: [{ id: "p1", qty: 4 }], cashReceived: 100000 }),
  });
  assert.equal(sale.status, 201);
  assert.equal(shared(sale.body, "webkasir_products").find((p) => p.id === "p1").stock, 21);
  await store.flushAiQueue();
  const syncedTx = calls.find((c) => c.method === "POST" && c.path === "/api/transactions").body;
  assert.equal(syncedTx.deductIngredients, false);
});

test("pengurangan bahan rusak dan tambah produk dengan resep tersambung ke backend", async () => {
  const boss = await login("pemilik");
  const staff = await login("karyawan");

  // Pengurangan bahan rusak hanya boleh oleh Pemilik
  assert.equal((await call("POST", "/ai-api/api/ingredients/I11/deduct", { token: staff, body: { qty: 2, reason: "Jatuh" } })).status, 403);
  assert.equal((await call("POST", "/ai-api/api/ingredients/I11/deduct", { token: boss, body: { qty: 2, reason: "Jatuh" } })).status, 200);

  // Tambah produk gagal bila bahan tidak cukup (409) dan tidak masuk store
  const bad = await call("POST", "/api/products", {
    token: boss,
    body: { name: "Bolu Keju", category: "Makanan", price: 30000, stock: 99, photo: "data:image/png;base64,abc", recipe: [{ name: "Keju Cheddar", qty_per_portion: 0.2 }] },
  });
  assert.equal(bad.status, 409);

  // Tambah produk valid berhasil dan tersimpan ke webkasir_products
  const ok = await call("POST", "/api/products", {
    token: boss,
    body: { name: "Bolu Keju", category: "Makanan", price: 30000, stock: 5, photo: "data:image/png;base64,abc", recipe: [{ name: "Keju Cheddar", qty_per_portion: 0.2 }] },
  });
  assert.equal(ok.status, 201);
  assert.equal(ok.body.product.name, "Bolu Keju");
  assert.ok(shared((await call("GET", "/api/state", { token: staff })).body, "webkasir_products").some((p) => p.name === "Bolu Keju"));
});

test("promo harga satuan dan bundling dikelola pemilik penuh dan otomatis memotong total kasir", async () => {
  const boss = await login("pemilik");
  const staff = await login("karyawan");

  // Karyawan ditolak 403 saat mencoba membuat promo
  assert.equal((await call("POST", "/api/promos", { token: staff, body: { type: "unit", productId: "p1", promoPrice: 20000 } })).status, 403);

  // Harga promo >= harga normal ditolak 400
  assert.equal((await call("POST", "/api/promos", { token: boss, body: { type: "unit", productId: "p1", promoPrice: 25000 } })).status, 400);

  // Promo satuan p1 (Bolu Kemojo 25.000 -> 20.000)
  const unitRes = await call("POST", "/api/promos", {
    token: boss,
    body: { type: "unit", name: "Promo Kemojo", productId: "p1", promoPrice: 20000 },
  });
  assert.equal(unitRes.status, 201);

  // Promo bundling: 1x p1 (25.000) + 1x p6 (15.000) = 40.000 -> paket 32.000 (hemat 8.000)
  const bundleRes = await call("POST", "/api/promos", {
    token: boss,
    body: { type: "bundle", name: "Paket Santai", items: [{ productId: "p1", qty: 1 }, { productId: "p6", qty: 1 }], bundlePrice: 32000 },
  });
  assert.equal(bundleRes.status, 201);

  // Keranjang: 2x p1 + 1x p6 -> 1 paket (32.000) + 1 sisa p1 promo satuan (20.000) = 52.000
  const tx = await call("POST", "/api/transactions", {
    token: staff,
    body: order({ items: [{ id: "p1", qty: 2 }, { id: "p6", qty: 1 }], cashReceived: 60000 }),
  });
  assert.equal(tx.status, 201);
  assert.equal(tx.body.transaction.subtotal, 65000);
  assert.equal(tx.body.transaction.discountTotal, 13000);
  assert.equal(tx.body.transaction.total, 52000);
  assert.equal(tx.body.transaction.change, 8000);
  await store.flushAiQueue();
  const synced = calls.find((c) => c.method === "POST" && c.path === "/api/transactions").body;
  assert.equal(synced.items.reduce((s, it) => s + it.amount, 0), 52000);

  // Karyawan tidak bisa menonaktifkan atau menghapus promo
  assert.equal((await call("PATCH", `/api/promos/${bundleRes.body.promo.id}`, { token: staff, body: { active: false } })).status, 403);
  assert.equal((await call("DELETE", `/api/promos/${bundleRes.body.promo.id}`, { token: staff })).status, 403);

  // Pemilik menonaktifkan kedua promo -> harga kembali normal
  assert.equal((await call("PATCH", `/api/promos/${bundleRes.body.promo.id}`, { token: boss, body: { active: false } })).status, 200);
  assert.equal((await call("DELETE", `/api/promos/${unitRes.body.promo.id}`, { token: boss })).status, 200);
  const normalTx = await call("POST", "/api/transactions", {
    token: staff,
    body: order({ items: [{ id: "p1", qty: 1 }], cashReceived: 30000 }),
  });
  assert.equal(normalTx.body.transaction.total, 25000);
  assert.equal(normalTx.body.transaction.discountTotal, 0);
});
