import { pbkdf2Sync, randomBytes, randomUUID, timingSafeEqual } from "node:crypto";
import { copyFile, mkdir, readFile, rename, writeFile } from "node:fs/promises";
import { dirname } from "node:path";

export const DEMO_ACCOUNTS = {
  pemilik: { email: "pemilik@demo.com", name: "Pemilik Hafina" },
  karyawan: { email: "karyawan@demo.com", name: "Karyawan Hafina" },
};

/** Data yang boleh ditulis langsung oleh Pemilik. Transaksi dan permintaan hapus punya endpoint sendiri. */
export const OWNER_KEYS = new Set([
  "webkasir_products",
  "webkasir_promos",
  "webkasir_users",
  "webkasir_expenses",
  "webkasir_qris",
  "webkasir_bank_account",
]);

const PAYMENT_METHODS = { tunai: "Tunai", qris: "QRIS" };
const DEFAULT_DEMO_SECRET = "123456";
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const SECRET_FIELDS = [
  "passwordHash", "passwordSalt", "passwordHistory", "defaultPassword",
  "adminPinHash", "adminPinSalt", "adminPinHistory", "defaultAdminPin",
];

function hashSecret(plain, salt = randomBytes(16).toString("hex")) {
  const hash = pbkdf2Sync(String(plain), salt, 100_000, 32, "sha256").toString("hex");
  return { salt, hash };
}

function verifySecret(plain, record) {
  if (!record) return String(plain) === DEFAULT_DEMO_SECRET;
  const candidate = Buffer.from(hashSecret(plain, record.salt).hash, "hex");
  const expected = Buffer.from(record.hash, "hex");
  return candidate.length === expected.length && timingSafeEqual(candidate, expected);
}

export class StoreError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

function cleanName(value) {
  return String(value || "").replace(/[<>]/g, "").replace(/\s+/g, " ").trim().slice(0, 80);
}

function stripSecrets(users) {
  return Object.fromEntries(Object.entries(users).map(([email, user]) => {
    const safe = { ...user };
    for (const field of SECRET_FIELDS) delete safe[field];
    return [email.toLowerCase(), safe];
  }));
}

function normalizePayment(method) {
  const raw = String(method || "").trim().toLowerCase();
  if (raw.includes("transfer")) return "Transfer Bank";
  return PAYMENT_METHODS[raw] || "QRIS";
}

const SHORT_MONTHS_ID = ["Jan", "Feb", "Mar", "Apr", "Mei", "Jun", "Jul", "Agu", "Sep", "Okt", "Nov", "Des"];

function formatShortDateId(isoDate) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(isoDate || ""));
  if (!m) return "";
  return `${Number(m[3])} ${SHORT_MONTHS_ID[Number(m[2]) - 1]} ${m[1]}`;
}

function wibTime(now = new Date()) {
  return now.toLocaleTimeString("en-GB", { timeZone: "Asia/Jakarta", hour: "2-digit", minute: "2-digit" });
}

function normalizeOrderCash(order) {
  const total = Math.max(0, Number(order.total) || 0);
  if (order.paymentMethod === "Tunai") {
    const rawReceived = Number(order.cashReceived);
    const cashReceived = Number.isFinite(rawReceived) && rawReceived >= total ? rawReceived : total;
    const rawChange = Number(order.change);
    const change = Number.isFinite(rawChange) && rawChange >= 0 ? rawChange : Math.max(0, cashReceived - total);
    return { ...order, cashReceived, change };
  }
  return { ...order, cashReceived: 0, change: 0 };
}

/** Hitung harga keranjang setelah promo bundling (prioritas hemat terbesar) lalu promo harga satuan. */
function evaluateCartPromos(items, promos, products) {
  const productById = new Map((products || []).map((p) => [String(p.id), p]));
  const remaining = new Map();
  const baseLineById = new Map();
  const subtotalById = new Map();
  let subtotal = 0;

  for (const item of items) {
    const id = String(item.id);
    const qty = Number(item.qty) || 0;
    const price = Number(item.price) || 0;
    const lineTotal = qty * price;
    subtotal += lineTotal;
    remaining.set(id, (remaining.get(id) || 0) + qty);
    baseLineById.set(id, (baseLineById.get(id) || 0) + lineTotal);
    subtotalById.set(id, price);
  }

  const activePromos = (Array.isArray(promos) ? promos : []).filter((p) => p && p.active !== false);
  const appliedPromos = [];
  const discountById = new Map();
  const addDiscount = (id, amount) => {
    if (amount <= 0) return;
    discountById.set(String(id), (discountById.get(String(id)) || 0) + amount);
  };

  // 1. Promo Bundling (urut penghematan terbesar per paket)
  const bundles = activePromos
    .filter((p) => p.type === "bundle" && Array.isArray(p.items) && p.items.length)
    .map((p) => {
      const normalizedItems = [];
      let normalTotal = 0;
      for (const bi of p.items) {
        const prod = productById.get(String(bi.productId));
        const bQty = Number(bi.qty) || 0;
        if (!prod || bQty <= 0) return null;
        normalTotal += (Number(prod.price) || 0) * bQty;
        normalizedItems.push({ productId: String(bi.productId), qty: bQty, price: Number(prod.price) || 0 });
      }
      const bundlePrice = Math.round(Number(p.bundlePrice) || 0);
      const saving = normalTotal - bundlePrice;
      if (bundlePrice <= 0 || saving <= 0) return null;
      return { promo: p, items: normalizedItems, normalTotal, bundlePrice, saving };
    })
    .filter(Boolean)
    .sort((a, b) => b.saving - a.saving);

  for (const b of bundles) {
    let times = Infinity;
    for (const bi of b.items) {
      const avail = remaining.get(bi.productId) || 0;
      times = Math.min(times, Math.floor(avail / bi.qty));
    }
    if (!Number.isFinite(times) || times <= 0) continue;

    for (const bi of b.items) {
      remaining.set(bi.productId, (remaining.get(bi.productId) || 0) - bi.qty * times);
    }
    const totalSaving = b.saving * times;
    // Alokasikan diskon bundling proporsional ke item agar jumlah baris SQLite persis = total bayar
    let allocated = 0;
    b.items.forEach((bi, idx) => {
      const share = idx === b.items.length - 1
        ? totalSaving - allocated
        : Math.round((totalSaving * (bi.price * bi.qty)) / b.normalTotal);
      allocated += share;
      addDiscount(bi.productId, share);
    });
    appliedPromos.push({
      id: b.promo.id,
      type: "bundle",
      name: b.promo.name,
      count: times,
      discount: totalSaving,
    });
  }

  // 2. Promo Harga Satuan (ambil promo termurah untuk sisa qty)
  const unitPromos = activePromos.filter((p) => p.type === "unit");
  for (const [id, remQty] of remaining.entries()) {
    if (remQty <= 0) continue;
    const normalPrice = subtotalById.get(id) || 0;
    const best = unitPromos
      .filter((p) => String(p.productId) === id && Number(p.promoPrice) > 0 && Number(p.promoPrice) < normalPrice)
      .sort((a, b) => Number(a.promoPrice) - Number(b.promoPrice))[0];
    if (!best) continue;
    const savingPerUnit = normalPrice - Math.round(Number(best.promoPrice));
    const totalSaving = savingPerUnit * remQty;
    addDiscount(id, totalSaving);
    appliedPromos.push({
      id: best.id,
      type: "unit",
      name: best.name,
      count: remQty,
      discount: totalSaving,
    });
  }

  const discountTotal = Math.min(subtotal, appliedPromos.reduce((s, p) => s + p.discount, 0));
  const total = Math.max(0, subtotal - discountTotal);
  const itemFinalAmounts = items.map((item) => {
    const id = String(item.id);
    const lineNormal = (Number(item.qty) || 0) * (Number(item.price) || 0);
    const d = Math.min(lineNormal, discountById.get(id) || 0);
    discountById.set(id, (discountById.get(id) || 0) - d);
    return Math.max(0, Math.round(lineNormal - d));
  });

  return { subtotal, discountTotal, total, appliedPromos, itemFinalAmounts };
}

export function createStore({ storePath, seedPath, ai, log = console }) {
  const bootId = randomUUID().slice(0, 8);
  let version = 0;
  let writeQueue = Promise.resolve();
  let syncing = null;
  let flushing = null;
  let clock = null;
  let state = {
    datasetId: null,
    lastOrderNumber: 0,
    transactions: [],
    data: {},
    deleteRequests: [],
    accountChangeRequests: [],
    recoveryRequests: [],
    credentials: {},
    pendingSecrets: {},
    aiQueue: [],
  };

  async function load() {
    try {
      const saved = JSON.parse(await readFile(storePath, "utf8"));
      // Berkas dari versi lama tidak punya datasetId: simpan salinannya, lalu mulai dari data simulasi.
      if (saved.datasetId) {
        state = { ...state, ...saved };
        state.transactions = Array.isArray(state.transactions) ? state.transactions.map(normalizeOrderCash) : [];
      } else await copyFile(storePath, `${storePath}.versi-lama`);
    } catch (error) {
      if (error.code !== "ENOENT") log.error("Penyimpanan kasir tidak terbaca, memakai data awal:", error.message);
    }
  }

  function save() {
    version += 1;
    const snapshot = JSON.stringify(state);
    writeQueue = writeQueue.catch(() => {}).then(async () => {
      await mkdir(dirname(storePath), { recursive: true });
      await writeFile(`${storePath}.tmp`, snapshot, "utf8");
      await rename(`${storePath}.tmp`, storePath);
    });
    return writeQueue;
  }

  async function importDataset(datasetId, businessDate) {
    const [seedRaw, exported] = await Promise.all([
      readFile(seedPath, "utf8"),
      ai.json("/api/transactions/export", { timeoutMs: 30_000 }),
    ]);
    const seedData = JSON.parse(seedRaw);
    const updatedLabel = formatShortDateId(businessDate);
    if (Array.isArray(seedData.webkasir_products)) {
      let capacityByName = null;
      try {
        const inv = await ai.json("/api/inventory", { timeoutMs: 10_000 });
        if (Array.isArray(inv?.menu_capacities)) {
          capacityByName = new Map(
            inv.menu_capacities.map((m) => [String(m.nama || "").trim().toLowerCase(), Math.max(0, Math.floor(Number(m.max_portions) || 0))]),
          );
        }
      } catch {
        // Lewati clamping bila mock/backend belum menyediakan /api/inventory
      }
      for (const product of seedData.webkasir_products) {
        if (!product.updated && updatedLabel) product.updated = updatedLabel;
        const key = String(product.name || "").trim().toLowerCase();
        if (capacityByName && capacityByName.has(key)) {
          const cap = capacityByName.get(key);
          const initialStock = Number.isFinite(Number(product.stock)) ? Math.max(0, Number(product.stock)) : 0;
          product.stock = Math.min(initialStock, cap);
        }
      }
    }
    const { email, name } = DEMO_ACCOUNTS.karyawan;
    const numbers = exported.orders.map((order) => Number(/^TRX-(\d{4,6})$/.exec(order.id)?.[1] || 0));
    state = {
      datasetId,
      lastOrderNumber: Math.max(0, ...numbers),
      transactions: exported.orders.map((order) => normalizeOrderCash({ ...order, employee: name, employeeEmail: email })),
      data: seedData,
      deleteRequests: [],
      accountChangeRequests: [],
      recoveryRequests: [],
      credentials: {},
      pendingSecrets: {},
      aiQueue: [],
    };
    await save();
  }

  /** Samakan tanggal bisnis dan dataset dengan backend. Dataset baru (reset demo) mengganti seluruh isi kasir. */
  function syncWithBackend() {
    syncing ||= (async () => {
      const latest = await ai.json("/api/clock", { timeoutMs: 5_000 });
      if (latest.dataset_id !== state.datasetId) await importDataset(latest.dataset_id, latest.business_date);
      if (clock?.businessDate !== latest.business_date) version += 1;
      clock = { businessDate: latest.business_date, demo: latest.demo };
    })().finally(() => { syncing = null; });
    return syncing;
  }

  /** Kirim perubahan transaksi ke backend secara berurutan. Yang gagal karena jaringan dicoba lagi. */
  function flushAiQueue() {
    flushing ||= (async () => {
      while (state.aiQueue.length) {
        const job = state.aiQueue[0];
        const response = job.type === "create"
          ? await ai.request("/api/transactions", { method: "POST", body: JSON.stringify(job.order) })
          : await ai.request(`/api/transactions/${encodeURIComponent(job.id)}`, { method: "DELETE" });
        if (response.status >= 500) throw new Error(`HTTP ${response.status}`);
        if (!response.ok) log.error(`Backend AI menolak ${job.type} ${job.id}: HTTP ${response.status}`);
        if (state.aiQueue[0] === job) state.aiQueue.shift();
        await save();
      }
    })()
      .catch((error) => log.warn("Sinkronisasi ke backend AI ditunda:", error.message))
      .finally(() => { flushing = null; });
    return flushing;
  }

  const read = (key, fallback) => (state.data[key] === undefined ? fallback : state.data[key]);
  const users = () => read("webkasir_users", {});

  function changeProductStock(items, direction) {
    for (const item of items) {
      const product = read("webkasir_products", []).find((p) => String(p.id) === String(item.id));
      if (product && Number.isFinite(Number(product.stock))) {
        product.stock = Math.max(0, Number(product.stock) + direction * item.qty);
      }
    }
  }

  function removeOrder(id) {
    const index = state.transactions.findIndex((order) => order.id === id);
    if (index < 0) throw new StoreError(404, "Pesanan tidak ditemukan.");
    const [order] = state.transactions.splice(index, 1);
    if (order.clientRequestId && order.date === clock.businessDate) changeProductStock(order.items, 1);
    state.aiQueue.push({ type: "delete", id });
  }

  return {
    load,
    syncWithBackend,
    flushAiQueue,
    idle: () => writeQueue,
    isReady: () => Boolean(clock && state.datasetId),
    account: (email) => users()[email] || null,

    /** Masuk lewat tombol demo. Bila email default pernah diganti, pakai akun aktif dengan peran itu. */
    async openDemoAccount(role) {
      const { email, name } = DEMO_ACCOUNTS[role];
      const all = users();
      let targetEmail = email;
      const saved = all[email];
      const healthy = saved && !saved.deleted && !saved.frozen && saved.approved !== false && saved.role === role;
      if (!healthy) {
        const existingRole = Object.entries(all).find(
          ([, u]) => u && u.role === role && !u.deleted && !u.frozen && u.approved !== false,
        );
        if (existingRole) {
          targetEmail = existingRole[0];
        } else {
          state.data.webkasir_users = {
            ...all,
            [email]: { ...(saved || {}), name: saved?.name || name, role, approved: true, frozen: false, deleted: false },
          };
          await save();
        }
      }
      return { email: targetEmail, name: users()[targetEmail].name };
    },

    /** Isi yang boleh dilihat tiap peran. Karyawan tidak menerima pengeluaran, akun lain, maupun pesanan orang lain. */
    view(session, since) {
      const tag = `${bootId}:${version}`;
      if (since === tag) return { unchanged: true, version: tag };
      const owner = session.role === "pemilik";
      const own = (row, field) => String(row[field] || "").toLowerCase() === session.email;
      const shared = {};
      const put = (key, value) => { if (value !== undefined) shared[key] = typeof value === "string" ? value : JSON.stringify(value); };
      const visible = owner ? [...OWNER_KEYS] : ["webkasir_products", "webkasir_promos", "webkasir_qris", "webkasir_bank_account"];
      for (const key of visible) put(key, state.data[key]);
      if (!owner) put("webkasir_users", { [session.email]: users()[session.email] });
      put("webkasir_transactions", owner ? state.transactions : state.transactions.filter((t) => own(t, "employeeEmail")));
      put("webkasir_transaction_delete_requests",
        owner ? state.deleteRequests : state.deleteRequests.filter((r) => own(r, "requesterEmail")));
      put("webkasir_account_change_requests",
        owner ? (state.accountChangeRequests || []) : (state.accountChangeRequests || []).filter((r) => own(r, "email")));
      if (owner) put("webkasir_recovery_requests", state.recoveryRequests || []);
      return { version: tag, clock, shared };
    },

    async write(key, raw) {
      if (!OWNER_KEYS.has(key)) throw new StoreError(403, "Data ini tidak dapat diubah langsung.");
      if (key === "webkasir_qris") {
        if (!/^data:image\/(png|jpeg|webp);base64,/i.test(raw)) throw new StoreError(400, "Gambar QRIS tidak valid.");
        state.data[key] = raw;
        return save();
      }
      let value;
      try { value = JSON.parse(raw); } catch { throw new StoreError(400, "Isi data tidak valid."); }
      const wantsArray = key === "webkasir_products" || key === "webkasir_promos" || key === "webkasir_expenses";
      if (!value || typeof value !== "object" || Array.isArray(value) !== wantsArray) throw new StoreError(400, "Isi data tidak valid.");
      if (key === "webkasir_users") {
        value = stripSecrets(value);
        const activeOwner = Object.values(value).some((u) => u.role === "pemilik" && !u.deleted && !u.frozen && u.approved !== false);
        if (!activeOwner) throw new StoreError(409, "Harus ada minimal satu Pemilik aktif.");
      }
      state.data[key] = value;
      return save();
    },

    async rename(session, rawName) {
      const name = cleanName(rawName);
      if (!name) throw new StoreError(400, "Nama baru wajib diisi.");
      const user = users()[session.email];
      if (user.name !== name) {
        const history = Array.isArray(user.nameHistory) ? user.nameHistory : [];
        history.push({ oldName: user.name, newName: name, date: new Date().toISOString(), action: "Nama diubah oleh pengguna" });
        Object.assign(user, { name, nameHistory: history });
        await save();
      }
      return { name };
    },

    async changePassword(session, input) {
      const current = String(input.currentPassword || "");
      const next = String(input.newPassword || "");
      if (!current) throw new StoreError(400, "Kata sandi saat ini wajib diisi.");
      if (next.length < 6) throw new StoreError(400, "Kata sandi baru minimal 6 karakter.");
      state.credentials ||= {};
      state.pendingSecrets ||= {};
      state.accountChangeRequests ||= [];
      const user = users()[session.email];
      if (!verifySecret(current, state.credentials[session.email])) {
        throw new StoreError(400, "Kata sandi saat ini tidak sesuai.");
      }
      const nowIso = new Date().toISOString();
      if (session.role === "pemilik") {
        state.credentials[session.email] = hashSecret(next);
        const history = Array.isArray(user.securityHistory) ? user.securityHistory : [];
        history.push({ action: "Kata sandi diperbarui oleh Pemilik", date: nowIso });
        user.securityHistory = history;
        await save();
        return { applied: true, pending: false };
      }
      if (state.accountChangeRequests.some((r) => r.email === session.email && r.type === "sandi" && r.status === "pending")) {
        throw new StoreError(409, "Permintaan perubahan kata sandi Anda masih menunggu persetujuan Pemilik.");
      }
      const id = `CHG-${randomUUID()}`;
      state.pendingSecrets[id] = hashSecret(next);
      state.accountChangeRequests.push({
        id,
        type: "sandi",
        email: session.email,
        name: user.name || session.email,
        role: session.role,
        requestedAt: nowIso,
        status: "pending",
      });
      await save();
      return { applied: false, pending: true, requestId: id };
    },

    async changeEmail(session, input) {
      const current = String(input.currentPassword || "");
      const newEmail = String(input.newEmail || "").trim().toLowerCase();
      if (!current) throw new StoreError(400, "Kata sandi saat ini wajib diisi.");
      if (!EMAIL_RE.test(newEmail)) throw new StoreError(400, "Format email baru tidak valid.");
      if (newEmail === session.email) throw new StoreError(400, "Email baru sama dengan email saat ini.");
      state.credentials ||= {};
      state.accountChangeRequests ||= [];
      const all = users();
      if (all[newEmail] && !all[newEmail].deleted) {
        throw new StoreError(409, "Email tersebut sudah digunakan oleh akun lain.");
      }
      const user = all[session.email];
      if (!verifySecret(current, state.credentials[session.email])) {
        throw new StoreError(400, "Kata sandi saat ini tidak sesuai.");
      }
      const nowIso = new Date().toISOString();
      if (session.role === "pemilik") {
        const emailHistory = Array.isArray(user.emailHistory) ? [...user.emailHistory] : [{ email: session.email, action: "Email awal", date: nowIso }];
        emailHistory.push({ email: newEmail, action: "Email diubah oleh Pemilik", date: nowIso });
        all[newEmail] = { ...user, emailHistory };
        delete all[session.email];
        if (state.credentials[session.email]) {
          state.credentials[newEmail] = state.credentials[session.email];
          delete state.credentials[session.email];
        }
        await save();
        return { applied: true, pending: false, email: newEmail };
      }
      if (state.accountChangeRequests.some((r) => r.email === session.email && r.type === "email" && r.status === "pending")) {
        throw new StoreError(409, "Permintaan perubahan email Anda masih menunggu persetujuan Pemilik.");
      }
      const id = `CHG-${randomUUID()}`;
      state.accountChangeRequests.push({
        id,
        type: "email",
        email: session.email,
        newEmail,
        name: user.name || session.email,
        role: session.role,
        requestedAt: nowIso,
        status: "pending",
      });
      await save();
      return { applied: false, pending: true, requestId: id };
    },

    async decideAccountChange(session, requestId, approve, reviewNote = "") {
      state.accountChangeRequests ||= [];
      state.credentials ||= {};
      state.pendingSecrets ||= {};
      const request = state.accountChangeRequests.find((r) => r.id === requestId);
      if (!request) throw new StoreError(404, "Permintaan perubahan akun tidak ditemukan.");
      if (request.status !== "pending") throw new StoreError(409, "Permintaan ini sudah diputuskan.");
      const nowIso = new Date().toISOString();
      if (approve) {
        const all = users();
        const target = all[request.email];
        if (!target || target.deleted) throw new StoreError(404, "Akun pemohon sudah tidak tersedia.");
        if (request.type === "sandi") {
          const pendingHash = state.pendingSecrets[requestId];
          if (!pendingHash) throw new StoreError(409, "Data kata sandi sementara tidak ditemukan.");
          state.credentials[request.email] = pendingHash;
          const history = Array.isArray(target.securityHistory) ? target.securityHistory : [];
          history.push({ action: "Kata sandi diperbarui (disetujui Pemilik)", date: nowIso });
          target.securityHistory = history;
        } else if (request.type === "email") {
          const newEmail = String(request.newEmail || "").toLowerCase();
          if (!EMAIL_RE.test(newEmail)) throw new StoreError(400, "Email baru tidak valid.");
          if (all[newEmail] && !all[newEmail].deleted) throw new StoreError(409, "Email baru sudah dipakai akun lain.");
          const emailHistory = Array.isArray(target.emailHistory) ? [...target.emailHistory] : [{ email: request.email, action: "Email awal", date: nowIso }];
          emailHistory.push({ email: newEmail, action: "Email diubah (disetujui Pemilik)", date: nowIso });
          all[newEmail] = { ...target, emailHistory };
          delete all[request.email];
          if (state.credentials[request.email]) {
            state.credentials[newEmail] = state.credentials[request.email];
            delete state.credentials[request.email];
          }
          for (const tx of state.transactions) {
            if (String(tx.employeeEmail || "").toLowerCase() === request.email) tx.employeeEmail = newEmail;
          }
          for (const del of state.deleteRequests) {
            if (String(del.requesterEmail || "").toLowerCase() === request.email) del.requesterEmail = newEmail;
          }
        }
      }
      delete state.pendingSecrets[requestId];
      Object.assign(request, {
        status: approve ? "approved" : "rejected",
        reviewNote: String(reviewNote || "").trim().slice(0, 160),
        reviewedAt: nowIso,
        reviewedBy: session.email,
      });
      await save();
    },

    async resolveRecovery(session, requestId, { action, tempPassword = "" }) {
      state.recoveryRequests ||= [];
      state.credentials ||= {};
      const request = state.recoveryRequests.find((r) => r.id === requestId);
      if (!request) throw new StoreError(404, "Permintaan pemulihan tidak ditemukan.");
      if (request.status !== "pending") throw new StoreError(409, "Permintaan ini sudah diputuskan.");
      const nowIso = new Date().toISOString();
      if (action === "reset") {
        const cleanTemp = String(tempPassword || "");
        if (cleanTemp.length < 6) throw new StoreError(400, "Kata sandi sementara minimal 6 karakter.");
        const targetEmail = String(request.email || "").toLowerCase();
        const target = users()[targetEmail];
        if (!target || target.deleted) throw new StoreError(404, "Akun belum terdaftar atau sudah dihapus.");
        state.credentials[targetEmail] = hashSecret(cleanTemp);
        const history = Array.isArray(target.securityHistory) ? target.securityHistory : [];
        history.push({ action: "Kata sandi direset oleh Pemilik", date: nowIso });
        target.securityHistory = history;
        Object.assign(request, { status: "resolved", resolvedAt: nowIso, resolvedBy: session.email });
      } else {
        Object.assign(request, { status: "dismissed", resolvedAt: nowIso, resolvedBy: session.email });
      }
      await save();
    },

    /** Harga, total, tanggal, dan nama kasir ditentukan server, bukan dari kiriman browser. */
    async createOrder(session, input) {
      const requestId = String(input.clientRequestId || "").slice(0, 80);
      if (!requestId) throw new StoreError(400, "Data pesanan tidak valid.");
      const existing = state.transactions.find((order) => order.clientRequestId === requestId);
      if (existing) return existing;
      if (!Array.isArray(input.items) || !input.items.length) throw new StoreError(400, "Keranjang kosong.");

      const products = read("webkasir_products", []);
      const requestedTotals = new Map();
      const items = input.items.map((item) => {
        const product = products.find((p) => String(p.id) === String(item.id));
        const qty = Number(item.qty);
        if (!product) throw new StoreError(409, "Ada menu yang sudah tidak tersedia. Muat ulang halaman kasir.");
        if (!Number.isInteger(qty) || qty < 1 || qty > 1000) throw new StoreError(400, `Jumlah ${product.name} tidak valid.`);
        const totalRequested = (requestedTotals.get(String(product.id)) || 0) + qty;
        requestedTotals.set(String(product.id), totalRequested);
        const available = Number.isFinite(Number(product.stock)) ? Math.max(0, Number(product.stock)) : 0;
        if (available <= 0) throw new StoreError(409, `Stok ${product.name} sedang habis.`);
        if (totalRequested > available) {
          throw new StoreError(409, `Stok ${product.name} hanya tersisa ${available} ${product.unit || "porsi"}.`);
        }
        return { id: product.id, name: product.name, qty, price: Number(product.price) || 0 };
      });
      const pricing = evaluateCartPromos(items, read("webkasir_promos", []), products);
      const total = pricing.total;
      const paymentMethod = normalizePayment(input.paymentMethod);
      const cashReceived = paymentMethod === "Tunai" ? Number(input.cashReceived) || 0 : 0;
      if (paymentMethod === "Tunai" && cashReceived < total) throw new StoreError(400, "Uang diterima kurang dari total pesanan.");

      state.lastOrderNumber += 1;
      const order = {
        id: `TRX-${String(state.lastOrderNumber).padStart(4, "0")}`,
        clientRequestId: requestId,
        date: clock.businessDate,
        time: wibTime(),
        items,
        subtotal: pricing.subtotal,
        discountTotal: pricing.discountTotal,
        appliedPromos: pricing.appliedPromos,
        total,
        paymentMethod,
        cashReceived,
        change: Math.max(0, cashReceived - total),
        receipt: Boolean(input.receipt),
        employee: users()[session.email].name,
        employeeEmail: session.email,
      };
      state.transactions.push(order);
      changeProductStock(items, -1);
      const aiItems = items.map((item, idx) => ({ ...item, amount: pricing.itemFinalAmounts[idx] }));
      const promoNote = pricing.appliedPromos.length
        ? pricing.appliedPromos.map((p) => (p.count > 1 ? `${p.name} x${p.count}` : p.name)).join(", ")
        : "";
      state.aiQueue.push({
        type: "create",
        id: order.id,
        order: { ...order, items: aiItems, promoNote, deductIngredients: false },
      });
      await save();
      return order;
    },

    async requestDeletion(session, orderId) {
      const order = state.transactions.find((item) => item.id === orderId && item.employeeEmail === session.email);
      if (!order) throw new StoreError(404, "Pesanan tidak ditemukan.");
      if (state.deleteRequests.some((r) => r.transactionId === orderId && r.status === "pending")) {
        throw new StoreError(409, "Permintaan hapus pesanan ini masih menunggu keputusan Pemilik.");
      }
      state.deleteRequests.push({
        id: `DEL-${randomUUID()}`,
        transactionId: orderId,
        requesterEmail: session.email,
        requesterName: users()[session.email].name,
        requestedAt: new Date().toISOString(),
        status: "pending",
      });
      await save();
    },

    async decideDeletion(session, requestId, approve) {
      const request = state.deleteRequests.find((r) => r.id === requestId);
      if (!request) throw new StoreError(404, "Permintaan tidak ditemukan.");
      if (request.status !== "pending") throw new StoreError(409, "Permintaan ini sudah diputuskan.");
      if (approve) removeOrder(request.transactionId);
      Object.assign(request, {
        status: approve ? "approved" : "rejected",
        reviewedAt: new Date().toISOString(),
        reviewedBy: session.email,
      });
      await save();
    },

    /** CRUD Promo Toko (khusus Pemilik): harga satuan & bundling. */
    async createPromo(input = {}) {
      const type = String(input.type || "").trim().toLowerCase();
      const name = cleanName(input.name);
      if (!["unit", "bundle"].includes(type)) throw new StoreError(400, "Jenis promo harus 'unit' atau 'bundle'.");
      const products = read("webkasir_products", []);
      const promos = Array.isArray(state.data.webkasir_promos) ? state.data.webkasir_promos : [];
      const nowIso = new Date().toISOString();

      let promo;
      if (type === "unit") {
        const product = products.find((p) => String(p.id) === String(input.productId));
        if (!product) throw new StoreError(404, "Produk promo tidak ditemukan.");
        const normalPrice = Math.round(Number(product.price) || 0);
        const promoPrice = Math.round(Number(input.promoPrice));
        if (!Number.isFinite(promoPrice) || promoPrice <= 0) throw new StoreError(400, "Masukkan harga promo yang valid.");
        if (promoPrice >= normalPrice) {
          throw new StoreError(400, `Harga promo harus lebih rendah dari harga normal (${normalPrice}).`);
        }
        promo = {
          id: `PRM-${randomUUID().slice(0, 8)}`,
          type: "unit",
          name: name || `Promo ${product.name}`,
          productId: String(product.id),
          productName: product.name,
          normalPrice,
          promoPrice,
          active: true,
          createdAt: nowIso,
        };
      } else {
        if (!name) throw new StoreError(400, "Nama paket bundling wajib diisi.");
        const rawItems = Array.isArray(input.items) ? input.items : [];
        if (!rawItems.length) throw new StoreError(400, "Tambahkan minimal 1 menu ke dalam paket bundling.");
        const merged = new Map();
        for (const it of rawItems) {
          const product = products.find((p) => String(p.id) === String(it.productId));
          const qty = Number(it.qty);
          if (!product) throw new StoreError(404, "Salah satu menu paket tidak ditemukan.");
          if (!Number.isInteger(qty) || qty < 1 || qty > 100) throw new StoreError(400, `Jumlah ${product.name} tidak valid.`);
          const key = String(product.id);
          const prev = merged.get(key) || { productId: key, productName: product.name, price: Math.round(Number(product.price) || 0), qty: 0 };
          prev.qty += qty;
          merged.set(key, prev);
        }
        const items = [...merged.values()];
        const totalQty = items.reduce((s, it) => s + it.qty, 0);
        if (totalQty < 2) throw new StoreError(400, "Paket bundling minimal berisi 2 porsi/item.");
        const normalTotal = items.reduce((s, it) => s + it.price * it.qty, 0);
        const bundlePrice = Math.round(Number(input.bundlePrice));
        if (!Number.isFinite(bundlePrice) || bundlePrice <= 0) throw new StoreError(400, "Masukkan harga paket bundling yang valid.");
        if (bundlePrice >= normalTotal) {
          throw new StoreError(400, `Harga paket harus lebih murah dari total harga normal (${normalTotal}).`);
        }
        promo = {
          id: `PRM-${randomUUID().slice(0, 8)}`,
          type: "bundle",
          name,
          items,
          normalTotal,
          bundlePrice,
          active: true,
          createdAt: nowIso,
        };
      }

      promos.unshift(promo);
      state.data.webkasir_promos = promos;
      await save();
      return promo;
    },

    async updatePromo(promoId, patch = {}) {
      const promos = Array.isArray(state.data.webkasir_promos) ? state.data.webkasir_promos : [];
      const promo = promos.find((p) => p.id === promoId);
      if (!promo) throw new StoreError(404, "Promo tidak ditemukan.");
      if (typeof patch.active === "boolean") promo.active = patch.active;
      if (typeof patch.name === "string" && cleanName(patch.name)) promo.name = cleanName(patch.name);
      state.data.webkasir_promos = promos;
      await save();
      return promo;
    },

    async deletePromo(promoId) {
      const promos = Array.isArray(state.data.webkasir_promos) ? state.data.webkasir_promos : [];
      const idx = promos.findIndex((p) => p.id === promoId);
      if (idx < 0) throw new StoreError(404, "Promo tidak ditemukan.");
      promos.splice(idx, 1);
      state.data.webkasir_promos = promos;
      await save();
    },

    /** Tambah produk baru beserta resepnya ke database AI (otomatis membuat bahan baru bila belum ada). */
    async createProduct(input = {}) {
      const name = String(input.name || "").trim();
      const category = String(input.category || "").trim();
      const description = String(input.description || "").trim();
      const price = Math.round(Number(input.price));
      const stock = Number(input.stock);
      const photo = String(input.photo || "");
      const recipe = Array.isArray(input.recipe) ? input.recipe : [];
      if (!name) throw new StoreError(400, "Nama produk wajib diisi.");
      if (!category) throw new StoreError(400, "Pilih kategori produk.");
      if (!Number.isFinite(price) || price <= 0) throw new StoreError(400, "Masukkan harga produk yang valid.");
      if (!Number.isInteger(stock) || stock < 0) throw new StoreError(400, "Masukkan stok awal berupa angka bulat (minimal 0).");
      if (!photo.startsWith("data:image/")) throw new StoreError(400, "Pilih foto produk yang valid.");
      if (!recipe.length) throw new StoreError(400, "Tambahkan minimal 1 bahan baku pada resep produk.");

      let response;
      try {
        response = await ai.request("/api/menus", {
          method: "POST",
          body: JSON.stringify({ name, price, category, initial_stock: stock, recipe }),
          timeoutMs: 20_000,
        });
      } catch {
        throw new StoreError(502, "Layanan dapur belum dapat dihubungi untuk menyimpan resep produk.");
      }
      const menuResult = await response.json().catch(() => ({}));
      if (!response.ok) {
        const msg = menuResult?.detail || menuResult?.error || "Gagal menyimpan resep produk baru.";
        throw new StoreError(response.status, typeof msg === "string" ? msg : "Gagal menyimpan resep produk baru.");
      }

      const products = read("webkasir_products", []);
      const product = {
        id: `p-${Date.now()}`,
        name: menuResult?.menu?.name || name,
        description,
        category,
        price,
        stock,
        unit: category === "Minuman" ? "gelas" : "porsi",
        updated: formatShortDateId(clock?.businessDate),
        photo,
      };
      products.unshift(product);
      state.data.webkasir_products = products;
      await save();
      return { product, ...menuResult };
    },

    /** Tambah stok produk siap jual via produksi dapur (tidak boleh dikurangi dari stok saat ini). */
    async updateProductStock(productId, { stock } = {}) {
      const nextStock = Number(stock);
      if (!Number.isInteger(nextStock) || nextStock < 0) {
        throw new StoreError(400, "Masukkan jumlah stok berupa angka bulat (minimal 0).");
      }
      const products = read("webkasir_products", []);
      const product = products.find((p) => String(p.id) === String(productId));
      if (!product) throw new StoreError(404, "Produk tidak ditemukan.");

      const before = Number.isFinite(Number(product.stock)) ? Math.max(0, Number(product.stock)) : 0;
      const unit = product.unit || "porsi";
      if (nextStock < before) {
        throw new StoreError(
          400,
          `Stok produk tidak dapat dikurangi dari stok saat ini (${before} ${unit}). Stok produk hanya berkurang melalui penjualan kasir.`,
        );
      }
      const delta = nextStock - before;
      if (delta === 0) return { product, delta: 0, has_recipe: false, ingredients_used: [] };

      let response;
      try {
        response = await ai.request("/api/production", {
          method: "POST",
          body: JSON.stringify({ product_name: product.name, qty: delta }),
          timeoutMs: 15_000,
        });
      } catch {
        throw new StoreError(502, "Layanan dapur belum dapat dihubungi untuk memotong bahan baku.");
      }
      const prodResult = await response.json().catch(() => ({}));
      if (!response.ok) {
        const msg = prodResult?.detail || prodResult?.error || "Stok bahan baku tidak mencukupi.";
        throw new StoreError(response.status, typeof msg === "string" ? msg : "Stok bahan baku tidak mencukupi.");
      }

      product.stock = nextStock;
      const updatedLabel = formatShortDateId(clock?.businessDate);
      if (updatedLabel) product.updated = updatedLabel;
      await save();
      return { product, delta, ...prodResult };
    },
  };
}
