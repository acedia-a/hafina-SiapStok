/**
 * Penghubung halaman dengan server kasir.
 *
 * Data bersama ("webkasir_*" selain sesi) disimpan di memori tab ini, bukan di localStorage browser.
 * Dengan begitu tab Pemilik dan tab Karyawan di browser yang sama tidak saling menimpa,
 * dan data toko tidak tertinggal di perangkat setelah tab ditutup.
 */
(function () {
  const nativeStorage = {
    getItem: Storage.prototype.getItem,
    setItem: Storage.prototype.setItem,
    removeItem: Storage.prototype.removeItem,
  };
  const memory = new Map();
  const pending = new Map();
  const queues = new Map();
  let stateVersion = "";

  const isShared = (storage, key) => storage === window.localStorage
    && String(key).startsWith("webkasir_") && !String(key).startsWith("webkasir_session");

  function leaveToLogin() {
    window.WebKasirAuth.clearSession();
    window.location.replace("index.html");
  }

  async function request(path, { method = "GET", body, timeoutMs = 12000 } = {}) {
    const controller = new AbortController();
    const timeout = window.setTimeout(() => controller.abort(), timeoutMs);
    let response;
    try {
      response = await fetch(path, {
        method,
        headers: {
          Authorization: `Bearer ${window.WebKasirAuth.getSession().token || ""}`,
          ...(body === undefined ? {} : { "Content-Type": "application/json" }),
        },
        body: body === undefined ? undefined : JSON.stringify(body),
        signal: controller.signal,
      });
    } catch (error) {
      throw new Error("Server kasir tidak merespons. Periksa koneksi jaringan lalu coba lagi.");
    } finally {
      window.clearTimeout(timeout);
    }
    const result = await response.json().catch(() => ({}));
    if (response.status === 401) leaveToLogin();
    if (!response.ok) {
      const message = result.error || result.detail;
      throw new Error(typeof message === "string" ? message : `Permintaan gagal (HTTP ${response.status})`);
    }
    return result;
  }

  function queueWrite(key, value) {
    pending.set(key, (pending.get(key) || 0) + 1);
    const previous = queues.get(key) || Promise.resolve();
    const next = previous.catch(() => {}).then(() => request("/api/shared", { method: "PUT", body: { key, value } }));
    queues.set(key, next);
    next.catch((error) => {
      stateVersion = ""; // perubahan ditolak server: ambil ulang data yang benar
      if (typeof showToast === "function") showToast(error.message);
    }).finally(() => {
      const count = pending.get(key) - 1;
      if (count) pending.set(key, count);
      else pending.delete(key);
    });
    return next;
  }

  Storage.prototype.getItem = function (key) {
    if (!isShared(this, key)) return nativeStorage.getItem.call(this, key);
    return memory.has(String(key)) ? memory.get(String(key)) : null;
  };
  Storage.prototype.setItem = function (key, value) {
    if (!isShared(this, key)) return nativeStorage.setItem.call(this, key, value);
    if (memory.get(String(key)) === String(value)) return;
    memory.set(String(key), String(value));
    queueWrite(String(key), String(value)).catch(() => {});
  };

  function applyState(state) {
    if (state.unchanged) return false;
    const dateChanged = window.WebKasirClock && window.WebKasirClock.businessDate !== state.clock.businessDate;
    window.WebKasirClock = state.clock;
    stateVersion = state.version;
    for (const key of new Set([...memory.keys(), ...Object.keys(state.shared)])) {
      if (pending.has(key)) continue; // tulisan lokal yang belum sampai server jangan ditimpa
      const oldValue = memory.has(key) ? memory.get(key) : null;
      const newValue = Object.hasOwn(state.shared, key) ? state.shared[key] : null;
      if (oldValue === newValue) continue;
      if (newValue === null) memory.delete(key);
      else memory.set(key, newValue);
      window.dispatchEvent(new StorageEvent("storage", { key, oldValue, newValue, storageArea: window.localStorage }));
    }
    if (dateChanged) window.location.reload();
    return true;
  }

  const refresh = async (timeoutMs) => applyState(
    await request(`/api/state?since=${encodeURIComponent(stateVersion)}`, { timeoutMs }),
  );

  const ready = refresh();

  function poll(onChange, interval = 2000) {
    let busy = false;
    let connectedAtStart = true;
    ready.catch(() => { connectedAtStart = false; });
    window.setInterval(async () => {
      if (busy || document.hidden) return;
      busy = true;
      try {
        const changed = await refresh();
        if (!connectedAtStart) window.location.reload(); // halaman tadi dibuka saat server belum siap
        else if (changed) onChange();
      } catch (error) {
        // Tampilan terakhir dipertahankan selama server belum terhubung lagi.
      } finally {
        busy = false;
      }
    }, interval);
  }

  /** Simpan satu data dan tunggu konfirmasi server. */
  async function saveShared(key, value) {
    window.localStorage.setItem(key, typeof value === "string" ? value : JSON.stringify(value));
    await queues.get(key);
  }

  async function send(path, body) {
    const result = await request(path, { method: "POST", body: body || {} });
    if (result.shared) applyState(result);
    return result;
  }

  window.WebKasirSync = {
    ready,
    refresh,
    request,
    poll,
    saveShared,
    // clientRequestId membuat pengiriman ulang aman: server tidak akan mencatat pesanan yang sama dua kali.
    createTransaction: (transaction) => send("/api/transactions", transaction),
    createProduct: (payload) => send("/api/products", payload),
    updateProductStock: (id, payload) => send(`/api/products/${encodeURIComponent(id)}/stock`, payload),
    createPromo: (payload) => send("/api/promos", payload),
    updatePromo: (id, payload) => request(`/api/promos/${encodeURIComponent(id)}`, { method: "PATCH", body: payload }).then((res) => { if (res.shared) applyState(res); return res; }),
    deletePromo: (id) => request(`/api/promos/${encodeURIComponent(id)}`, { method: "DELETE" }).then((res) => { if (res.shared) applyState(res); return res; }),
    requestDeletion: (transactionId) => send("/api/delete-requests", { transactionId }),
    decideDeletion: (id, approve) => send(`/api/delete-requests/${encodeURIComponent(id)}/${approve ? "approve" : "reject"}`),
    renameAccount: (name) => send("/api/account/name", { name }),
    changePassword: (payload) => send("/api/account/password", payload),
    changeEmail: (payload) => send("/api/account/email", payload),
    decideAccountChange: (id, approve, reviewNote = "") => send(`/api/account-changes/${encodeURIComponent(id)}/${approve ? "approve" : "reject"}`, { reviewNote }),
    resolveRecovery: (id, action, tempPassword = "") => send(`/api/recovery-requests/${encodeURIComponent(id)}/${action}`, { tempPassword }),
  };
})();
