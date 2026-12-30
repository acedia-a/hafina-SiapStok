const DAYS = ["Sen", "Sel", "Rab", "Kam", "Jum", "Sab", "Min"];
const TRANSACTION_DELETE_REQUESTS_KEY = "webkasir_transaction_delete_requests";
const ACCOUNT_CHANGE_REQUESTS_KEY = "webkasir_account_change_requests";
const RECOVERY_REQUESTS_KEY = "webkasir_recovery_requests";
const SUMMARY_RANGES = {
  today: { days: 1, sub: "Omzet hari ini" },
  week: { days: 7, sub: "Omzet · 7 hari terakhir" },
  month: { days: 30, sub: "Omzet · 30 hari terakhir" },
};
const OWNER_PRODUCTS_KEY = "webkasir_products";
const LOW_STOCK_LIMIT = 10;
let selectedSummaryRange = "today";
let kitchenInventoryState = { items: [], capacitiesByName: new Map(), loaded: false, loading: false };
let bundlePromoDraft = { name: "", bundlePrice: "", items: [{ productId: "", qty: 1 }, { productId: "", qty: 1 }] };

function loadPromos() {
  try {
    const raw = JSON.parse(localStorage.getItem("webkasir_promos") || "[]");
    return Array.isArray(raw) ? raw : [];
  } catch {
    return [];
  }
}

function getActiveUnitPromoForProduct(product) {
  const normalPrice = Number(product?.price) || 0;
  return loadPromos()
    .filter((p) => p && p.active !== false && p.type === "unit" && String(p.productId) === String(product?.id) && Number(p.promoPrice) > 0 && Number(p.promoPrice) < normalPrice)
    .sort((a, b) => Number(a.promoPrice) - Number(b.promoPrice))[0] || null;
}

function renderOwnerPromos() {
  const list = document.getElementById("ownerPromoList");
  if (!list) return;
  const promos = loadPromos();
  const products = loadProducts();
  const byId = new Map(products.map((p) => [String(p.id), p]));
  if (!promos.length) {
    list.innerHTML = `<div class="promo-empty">Belum ada promo aktif. Klik <b>Buat Promo Satuan</b> atau <b>Buat Promo Bundling</b> di atas untuk membuat promo baru.</div>`;
    return;
  }
  list.innerHTML = promos.map((p) => {
    const isActive = p.active !== false;
    if (p.type === "unit") {
      const prod = byId.get(String(p.productId));
      const normal = Math.round(Number(prod?.price ?? p.normalPrice) || 0);
      const promoP = Math.round(Number(p.promoPrice) || 0);
      const save = Math.max(0, normal - promoP);
      const pct = normal > 0 ? Math.round((save / normal) * 100) : 0;
      return `
        <article class="promo-card ${isActive ? "" : "is-off"}">
          <div class="promo-card__top">
            <span class="promo-badge">Harga Satuan</span>
            <span class="promo-status ${isActive ? "" : "is-off"}">${isActive ? "Aktif" : "Nonaktif"}</span>
          </div>
          <h3>${escapeEmployeeHtml(p.name)}</h3>
          <p class="promo-card__desc">Produk: <b>${escapeEmployeeHtml(prod?.name || p.productName || "Menu")}</b></p>
          <div class="promo-card__prices">
            <span class="price--old">${rupiah(normal)}</span>
            <b>${rupiah(promoP)}</b>
            <span class="promo-save-pill">Hemat ${rupiah(save)} (${pct}%)</span>
          </div>
          <div class="promo-card__actions">
            <button type="button" class="owner-outline-btn" data-toggle-promo="${escapeEmployeeHtml(p.id)}" data-promo-active="${isActive ? "true" : "false"}">${isActive ? "Nonaktifkan" : "Aktifkan"}</button>
            <button type="button" class="admin-delete-btn" data-delete-promo="${escapeEmployeeHtml(p.id)}">Hapus</button>
          </div>
        </article>`;
    }
    const items = Array.isArray(p.items) ? p.items : [];
    const normalTotal = items.reduce((s, bi) => {
      const prod = byId.get(String(bi.productId));
      return s + (Number(prod?.price ?? bi.price) || 0) * (Number(bi.qty) || 0);
    }, 0);
    const bundlePrice = Math.round(Number(p.bundlePrice) || 0);
    const save = Math.max(0, normalTotal - bundlePrice);
    const pct = normalTotal > 0 ? Math.round((save / normalTotal) * 100) : 0;
    const desc = items.map((bi) => `${bi.qty}× ${byId.get(String(bi.productId))?.name || bi.productName || "Menu"}`).join(" + ");
    return `
      <article class="promo-card ${isActive ? "" : "is-off"}">
        <div class="promo-card__top">
          <span class="promo-badge promo-badge--bundle">Bundling</span>
          <span class="promo-status ${isActive ? "" : "is-off"}">${isActive ? "Aktif" : "Nonaktif"}</span>
        </div>
        <h3>${escapeEmployeeHtml(p.name)}</h3>
        <p class="promo-card__desc">${escapeEmployeeHtml(desc)}</p>
        <div class="promo-card__prices">
          <span class="price--old">${rupiah(normalTotal)}</span>
          <b>${rupiah(bundlePrice)}</b>
          <span class="promo-save-pill">Hemat ${rupiah(save)} (${pct}%)</span>
        </div>
        <div class="promo-card__actions">
          <button type="button" class="owner-outline-btn" data-toggle-promo="${escapeEmployeeHtml(p.id)}" data-promo-active="${isActive ? "true" : "false"}">${isActive ? "Nonaktifkan" : "Aktifkan"}</button>
          <button type="button" class="admin-delete-btn" data-delete-promo="${escapeEmployeeHtml(p.id)}">Hapus</button>
        </div>
      </article>`;
  }).join("");
}

function openUnitPromoModal() {
  const products = loadProducts();
  if (!products.length) return showToast("Tambahkan produk terlebih dahulu.");
  const options = products.map((p) => `<option value="${escapeEmployeeHtml(p.id)}" data-price="${Number(p.price) || 0}">${escapeEmployeeHtml(p.name)} — ${rupiah(p.price)}</option>`).join("");
  renderOwnerModal(`
    <div class="owner-modal-backdrop" data-owner-close></div>
    <section class="owner-dialog stock-dialog" role="dialog" aria-modal="true" aria-labelledby="unitPromoTitle">
      <header class="owner-dialog-heading">
        <div>
          <h2 id="unitPromoTitle">Buat Promo Harga Satuan</h2>
          <p>Turunkan harga jual satuan produk tertentu. Otomatis aktif di kasir Karyawan.</p>
        </div>
      </header>
      <form id="unitPromoForm">
        <label class="owner-form-field">Pilih produk
          <select id="unitPromoProduct" required>${options}</select>
        </label>
        <label class="owner-form-field">Nama promo (opsional)
          <input id="unitPromoName" type="text" maxlength="60" placeholder="Contoh: Promo Spesial Akhir Pekan" />
        </label>
        <label class="owner-form-field">Harga promo (harus lebih murah dari <b id="unitPromoNormalText">${rupiah(products[0].price)}</b>)
          <div class="owner-price-input"><span>Rp</span><input id="unitPromoPrice" type="number" min="1" step="100" required placeholder="0" /></div>
        </label>
        <div class="stock-deduct-preview" id="unitPromoPreview" hidden></div>
        <p class="owner-form-error" id="unitPromoError" role="alert"></p>
        <footer class="owner-dialog-actions">
          <button type="button" class="owner-outline-btn" data-owner-close>Batal</button>
          <button type="submit" class="owner-primary-btn" id="unitPromoSubmitBtn">Simpan promo</button>
        </footer>
      </form>
    </section>`);
}

function updateUnitPromoPreview() {
  const sel = document.getElementById("unitPromoProduct");
  const priceInput = document.getElementById("unitPromoPrice");
  const normalEl = document.getElementById("unitPromoNormalText");
  const preview = document.getElementById("unitPromoPreview");
  const errEl = document.getElementById("unitPromoError");
  if (!sel || !priceInput || !preview) return;
  const normal = Number(sel.selectedOptions[0]?.dataset.price) || 0;
  if (normalEl) normalEl.textContent = rupiah(normal);
  const val = Math.round(Number(priceInput.value) || 0);
  if (errEl) errEl.textContent = "";
  if (!val) { preview.hidden = true; return; }
  if (val >= normal) {
    preview.hidden = false;
    preview.classList.add("is-error");
    preview.innerHTML = `<b>Harga promo harus lebih rendah dari ${rupiah(normal)}!</b>`;
    return;
  }
  const save = normal - val;
  const pct = normal > 0 ? Math.round((save / normal) * 100) : 0;
  preview.hidden = false;
  preview.classList.remove("is-error");
  preview.innerHTML = `<b>Hemat ${rupiah(save)} (${pct}%) per porsi</b><span>${rupiah(normal)} → ${rupiah(val)}</span>`;
}

function renderBundlePromoRowsHtml() {
  const products = loadProducts();
  const rows = bundlePromoDraft.items || [];
  return rows.map((row, idx) => `
    <div class="bundle-item-row">
      <select data-bundle-field="productId" data-bundle-idx="${idx}" aria-label="Pilih menu paket ${idx + 1}">
        <option value="">Pilih menu...</option>
        ${products.map((p) => `<option value="${escapeEmployeeHtml(p.id)}" ${String(row.productId) === String(p.id) ? "selected" : ""}>${escapeEmployeeHtml(p.name)} — ${rupiah(p.price)}</option>`).join("")}
      </select>
      <input type="number" min="1" max="100" step="1" data-bundle-field="qty" data-bundle-idx="${idx}" value="${row.qty ?? 1}" aria-label="Jumlah menu ${idx + 1}" />
      <button type="button" class="recipe-row__remove" data-bundle-remove="${idx}" ${rows.length <= 1 ? "disabled" : ""}>×</button>
    </div>`).join("");
}

function updateBundlePromoPreview() {
  const preview = document.getElementById("bundlePromoPreview");
  const normalEl = document.getElementById("bundleNormalTotalText");
  const priceInput = document.getElementById("bundlePromoPrice");
  if (!preview) return;
  const byId = new Map(loadProducts().map((p) => [String(p.id), p]));
  let normalTotal = 0;
  let totalQty = 0;
  for (const r of bundlePromoDraft.items || []) {
    const prod = byId.get(String(r.productId));
    const q = Math.max(0, Math.floor(Number(r.qty) || 0));
    if (prod && q > 0) {
      normalTotal += Number(prod.price) * q;
      totalQty += q;
    }
  }
  if (normalEl) normalEl.textContent = rupiah(normalTotal);
  const val = Math.round(Number(priceInput?.value) || 0);
  if (!normalTotal || !val) { preview.hidden = true; return; }
  if (totalQty < 2) {
    preview.hidden = false;
    preview.classList.add("is-error");
    preview.innerHTML = `<b>Minimal 2 porsi/item dalam 1 paket bundling.</b>`;
    return;
  }
  if (val >= normalTotal) {
    preview.hidden = false;
    preview.classList.add("is-error");
    preview.innerHTML = `<b>Harga paket harus lebih murah dari total normal (${rupiah(normalTotal)})!</b>`;
    return;
  }
  const save = normalTotal - val;
  const pct = Math.round((save / normalTotal) * 100);
  preview.hidden = false;
  preview.classList.remove("is-error");
  preview.innerHTML = `<b>Hemat ${rupiah(save)} (${pct}%) per paket</b><span>Total normal ${rupiah(normalTotal)} → Paket ${rupiah(val)}</span>`;
}

function openBundlePromoModal() {
  const products = loadProducts();
  if (!products.length) return showToast("Tambahkan produk terlebih dahulu.");
  bundlePromoDraft = {
    name: "",
    bundlePrice: "",
    items: [
      { productId: String(products[0].id), qty: 1 },
      { productId: String((products[1] || products[0]).id), qty: 1 },
    ],
  };
  renderOwnerModal(`
    <div class="owner-modal-backdrop" data-owner-close></div>
    <section class="owner-dialog product-dialog" role="dialog" aria-modal="true" aria-labelledby="bundlePromoTitle">
      <header class="owner-dialog-heading">
        <div>
          <h2 id="bundlePromoTitle">Buat Promo Bundling</h2>
          <p>Gabungkan beberapa menu menjadi satu paket hemat yang otomatis berlaku di kasir Karyawan.</p>
        </div>
      </header>
      <form id="bundlePromoForm">
        <label class="owner-form-field">Nama paket bundling
          <input id="bundlePromoName" type="text" required maxlength="60" placeholder="Contoh: Paket Oleh-oleh Santai" />
        </label>
        <section class="product-recipe-section">
          <div class="product-recipe-head"><div><h3>Isi Paket Bundling</h3><p>Total normal paket saat ini: <b id="bundleNormalTotalText">Rp0</b></p></div></div>
          <div class="recipe-rows" id="bundlePromoRows">${renderBundlePromoRowsHtml()}</div>
          <button type="button" class="owner-outline-btn recipe-add-btn" data-owner-action="add-bundle-row">＋ Tambah menu ke paket</button>
        </section>
        <label class="owner-form-field">Harga paket bundling
          <div class="owner-price-input"><span>Rp</span><input id="bundlePromoPrice" type="number" min="1" step="100" required placeholder="0" /></div>
        </label>
        <div class="stock-deduct-preview" id="bundlePromoPreview" hidden></div>
        <p class="owner-form-error" id="bundlePromoError" role="alert"></p>
        <footer class="owner-dialog-actions">
          <button type="button" class="owner-outline-btn" data-owner-close>Batal</button>
          <button type="submit" class="owner-primary-btn" id="bundlePromoSubmitBtn">Simpan paket promo</button>
        </footer>
      </form>
    </section>`);
  updateBundlePromoPreview();
}

function getKitchenCapacityForProduct(product) {
  const key = String(product?.name || "").trim().toLowerCase();
  return kitchenInventoryState.capacitiesByName.get(key) || null;
}

function formatKitchenQty(value) {
  const num = Number(value) || 0;
  return Number.isInteger(num) ? String(num) : num.toFixed(2).replace(/\.?0+$/, "").replace(".", ",");
}

function renderStockBridge() {
  const productsEl = document.getElementById("stockBridgeProducts");
  const ingEl = document.getElementById("stockBridgeIngredients");
  if (!productsEl || !ingEl) return;
  const products = loadProducts();
  const readyCount = products.filter((p) => Number(p.stock ?? 0) > 0).length;
  productsEl.textContent = `${readyCount} / ${products.length}`;
  if (!kitchenInventoryState.loaded) {
    ingEl.textContent = "—";
    ingEl.classList.remove("is-warn", "is-ok");
    return;
  }
  const lowCount = kitchenInventoryState.items.filter((it) => it.status === "menipis").length;
  ingEl.textContent = lowCount > 0 ? `${lowCount} bahan` : "Aman";
  ingEl.classList.toggle("is-warn", lowCount > 0);
  ingEl.classList.toggle("is-ok", lowCount === 0);
}

async function loadKitchenInventory({ rerender = true } = {}) {
  if (kitchenInventoryState.loading) return;
  kitchenInventoryState.loading = true;
  try {
    const data = await window.WebKasirSync.request("/ai-api/api/inventory", { timeoutMs: 12000 });
    const items = Array.isArray(data?.inventory?.items) ? data.inventory.items : [];
    const caps = Array.isArray(data?.menu_capacities) ? data.menu_capacities : [];
    const map = new Map();
    for (const c of caps) {
      map.set(String(c.nama || "").trim().toLowerCase(), c);
    }
    kitchenInventoryState = { items, capacitiesByName: map, loaded: true, loading: false };
    renderStockBridge();
    if (rerender) renderOwnerProducts();
  } catch (err) {
    kitchenInventoryState.loading = false;
    renderStockBridge();
  }
}

function renderChart(el, values, opts) {
  const max = opts.max;
  const lines = opts.lines.map((v) => `<div class="gl" style="bottom:${(v / max) * 100}%"><span>${v >= 1000000 ? `${(v / 1000000).toFixed(1).replace(".", ",")} jt` : `${Math.round(v / 1000)} rb`}</span></div>`).join("");
  const bars = values.map((v, i) => `
    <div class="bar-col">
      <span class="tip" style="bottom:${(v / max) * 100}%">${rupiah(v)}</span>
      <div class="bar ${opts.pink ? "bar--pink" : ""}" style="height:${(v / max) * 100}%"></div>
      <em>${opts.labels?.[i] || DAYS[i]}</em>
    </div>`).join("");
  el.innerHTML = lines + `<div class="bars">${bars}</div>`;
}

function updateTrendBadge(elementId, current, previous) {
  const el = document.getElementById(elementId);
  if (!el) return;
  const rawPct = previous ? ((current - previous) / previous) * 100 : (current ? 100 : 0);
  const rounded = Math.round(rawPct * 10) / 10;
  const pct = Math.abs(rounded) < 0.05 ? 0 : rounded;
  el.textContent = `${pct > 0 ? "+" : ""}${pct.toFixed(1).replace(".", ",")}%`;
  const badge = el.closest(".badge");
  if (!badge) return;
  badge.classList.toggle("badge--up", pct > 0);
  badge.classList.toggle("badge--down", pct < 0);
  badge.classList.toggle("badge--flat", pct === 0);
  const icon = badge.querySelector("svg");
  if (icon) {
    if (pct > 0) icon.innerHTML = `<path d="M3 17l6-6 4 4 8-8"/><path d="M15 7h6v6"/>`;
    else if (pct < 0) icon.innerHTML = `<path d="M3 7l6 6 4-4 8 8"/><path d="M15 17h6v-6"/>`;
    else icon.innerHTML = `<path d="M4 12h16"/>`;
  }
}

function applyRange(key) {
  selectedSummaryRange = key;
  const range = SUMMARY_RANGES[key] || SUMMARY_RANGES.today;
  const today = window.WebKasirAuth.now();
  today.setHours(0, 0, 0, 0);
  const start = new Date(today);
  start.setDate(start.getDate() - range.days + 1);
  const previousStart = new Date(start);
  previousStart.setDate(previousStart.getDate() - range.days);
  const previousEnd = new Date(start);
  previousEnd.setDate(previousEnd.getDate() - 1);
  const currentRows = ownerTransactions().filter((transaction) => transaction.date >= dateInputKey(start) && transaction.date <= dateInputKey(today));
  const previousRows = ownerTransactions().filter((transaction) => transaction.date >= dateInputKey(previousStart) && transaction.date <= dateInputKey(previousEnd));
  const currentTotal = currentRows.reduce((sum, transaction) => sum + Number(transaction.total || 0), 0);
  const previousTotal = previousRows.reduce((sum, transaction) => sum + Number(transaction.total || 0), 0);
  const currentAverage = currentRows.length ? currentTotal / currentRows.length : 0;
  const previousAverage = previousRows.length ? previousTotal / previousRows.length : 0;
  document.getElementById("rangeSub").textContent = range.sub;
  document.getElementById("statTotal").textContent = rupiah(currentTotal);
  document.getElementById("statOrders").textContent = currentRows.length;
  document.getElementById("statAvg").textContent = rupiah(currentAverage);
  updateTrendBadge("chgTotal", currentTotal, previousTotal);
  updateTrendBadge("chgOrders", currentRows.length, previousRows.length);
  updateTrendBadge("chgAvg", currentAverage, previousAverage);
}

const predSelect = document.getElementById("predSelect");
const PREDICTION_WINDOW = 7;
let forecastDays = [];

/** Ambil prediksi 30 hari dari model Random Forest di backend, sumber yang sama dengan Agen AI. */
async function loadForecast() {
  const note = document.getElementById("predNote");
  try {
    const forecast = await window.WebKasirSync.request("/ai-api/api/forecast?days=30", { timeoutMs: 30000 });
    forecastDays = forecast.prediksi_harian;
    const selected = predSelect.value;
    predSelect.innerHTML = forecastDays.map((day) => `<option value="${day.tanggal}">${window.WebKasirAuth.formatTxDate(day.tanggal, "00:00", { day: "numeric", month: "long", year: "numeric" })}</option>`).join("");
    if (forecastDays.some((day) => day.tanggal === selected)) predSelect.value = selected;
    note.textContent = "Perkiraan omzet harian";
    applyPrediction();
  } catch (error) {
    note.textContent = "Prediksi belum tersedia karena layanan AI belum terhubung.";
  }
}

function applyPrediction() {
  const index = forecastDays.findIndex((day) => day.tanggal === predSelect.value);
  if (index < 0) return;
  const start = Math.min(Math.max(0, index - 3), Math.max(0, forecastDays.length - PREDICTION_WINDOW));
  const days = forecastDays.slice(start, start + PREDICTION_WINDOW);
  const values = days.map((day) => day.prediksi_omzet);
  const max = Math.max(250000, Math.ceil(Math.max(...values) / 250000) * 250000);
  document.getElementById("predValue").textContent = rupiah(forecastDays[index].prediksi_omzet);
  renderChart(document.getElementById("predChart"), values, {
    max,
    lines: [max / 4, max / 2, max * 3 / 4],
    labels: days.map((day) => `${DAYS[day.day_of_week]} ${Number(day.tanggal.slice(8))}`),
    pink: true,
  });
}

function renderLowStock() {
  const low = loadProducts().filter((product) => Number(product.stock) <= LOW_STOCK_LIMIT)
    .sort((a, b) => Number(a.stock) - Number(b.stock)).slice(0, 4);
  document.getElementById("lowStockList").innerHTML = low.length
    ? low.map((product) => `<li><span class="dot" style="background:#b8643c;width:8px;height:8px"></span>${escapeEmployeeHtml(product.name)} tersisa ${Number(product.stock)} ${escapeEmployeeHtml(product.unit || "porsi")}.</li>`).join("")
    : "<li>Stok semua produk masih aman.</li>";
}

function renderActualChart() {
  const today = window.WebKasirAuth.now();
  today.setHours(0, 0, 0, 0);
  const days = Array.from({ length: 7 }, (_, index) => {
    const date = new Date(today);
    date.setDate(date.getDate() - 6 + index);
    return date;
  });
  const totals = new Map();
  ownerTransactions().forEach((transaction) => totals.set(transaction.date, (totals.get(transaction.date) || 0) + Number(transaction.total || 0)));
  const values = days.map((date) => totals.get(dateInputKey(date)) || 0);
  const max = Math.max(250000, Math.ceil(Math.max(...values) / 250000) * 250000);
  renderChart(document.getElementById("actualChart"), values, {
    max,
    lines: [max / 4, max / 2, max * 3 / 4],
    labels: days.map((date) => DAYS[(date.getDay() + 6) % 7]),
  });
}

let paymentSummaryStats = {
  totalCount: 0,
  totalAmount: 0,
  cash: { label: "Tunai", count: 0, total: 0 },
  qris: { label: "QRIS", count: 0, total: 0 },
  transfer: { label: "Transfer", count: 0, total: 0 },
};

function normalizePaymentMethod(method) {
  const raw = String(method || "").trim().toLowerCase();
  if (raw === "tunai") return "Tunai";
  if (raw.includes("transfer")) return "Transfer";
  return "QRIS";
}

function buildDonutSlicePath(cx, cy, rOuter, rInner, startAngle, endAngle) {
  const sweep = endAngle - startAngle;
  if (sweep >= Math.PI * 2 - 0.0005) {
    return [
      `M ${cx - rOuter} ${cy}`,
      `A ${rOuter} ${rOuter} 0 1 0 ${cx + rOuter} ${cy}`,
      `A ${rOuter} ${rOuter} 0 1 0 ${cx - rOuter} ${cy} Z`,
      `M ${cx - rInner} ${cy}`,
      `A ${rInner} ${rInner} 0 1 1 ${cx + rInner} ${cy}`,
      `A ${rInner} ${rInner} 0 1 1 ${cx - rInner} ${cy} Z`,
    ].join(" ");
  }
  const largeArc = sweep > Math.PI ? 1 : 0;
  const x1 = cx + rOuter * Math.cos(startAngle);
  const y1 = cy + rOuter * Math.sin(startAngle);
  const x2 = cx + rOuter * Math.cos(endAngle);
  const y2 = cy + rOuter * Math.sin(endAngle);
  const x3 = cx + rInner * Math.cos(endAngle);
  const y3 = cy + rInner * Math.sin(endAngle);
  const x4 = cx + rInner * Math.cos(startAngle);
  const y4 = cy + rInner * Math.sin(startAngle);
  return [
    `M ${x1.toFixed(2)} ${y1.toFixed(2)}`,
    `A ${rOuter} ${rOuter} 0 ${largeArc} 1 ${x2.toFixed(2)} ${y2.toFixed(2)}`,
    `L ${x3.toFixed(2)} ${y3.toFixed(2)}`,
    `A ${rInner} ${rInner} 0 ${largeArc} 0 ${x4.toFixed(2)} ${y4.toFixed(2)}`,
    "Z",
  ].join(" ");
}

function hideDonutTooltip() {
  const svg = document.getElementById("paymentDonutSvg");
  const tooltip = document.getElementById("donutTooltip");
  if (svg) {
    svg.classList.remove("has-hover");
    svg.querySelectorAll(".donut-slice.is-hovered").forEach((el) => el.classList.remove("is-hovered"));
  }
  if (tooltip) {
    tooltip.classList.remove("is-visible");
    tooltip.setAttribute("aria-hidden", "true");
  }
}

function showDonutTooltip(sliceEl) {
  const key = sliceEl?.dataset?.sliceKey;
  const info = key ? paymentSummaryStats[key] : null;
  const svg = document.getElementById("paymentDonutSvg");
  const tooltip = document.getElementById("donutTooltip");
  if (!info || !svg || !tooltip) return;
  svg.classList.add("has-hover");
  svg.querySelectorAll(".donut-slice").forEach((el) => el.classList.toggle("is-hovered", el === sliceEl));
  const pct = paymentSummaryStats.totalCount ? Math.round((info.count / paymentSummaryStats.totalCount) * 100) : 0;
  tooltip.innerHTML = `
    <div class="donut-tooltip__head">
      <span class="dot" style="background:${info.color}"></span>
      <b>${info.label}</b>
      <span class="donut-tooltip__pct">${pct}%</span>
    </div>
    <div class="donut-tooltip__row"><span>Jumlah pesanan</span><b>${info.count} pesanan</b></div>
    <div class="donut-tooltip__row"><span>Total pembayaran</span><b>${rupiah(info.total)}</b></div>`;
  tooltip.classList.add("is-visible");
  tooltip.setAttribute("aria-hidden", "false");
}

function renderPaymentSummary() {
  const today = dateInputKey(window.WebKasirAuth.now());
  const rows = ownerTransactions().filter((transaction) => transaction.date === today);
  const stats = {
    totalCount: rows.length,
    totalAmount: 0,
    cash: { key: "cash", label: "Tunai", color: "#a82536", count: 0, total: 0 },
    qris: { key: "qris", label: "QRIS", color: "#ff8e53", count: 0, total: 0 },
    transfer: { key: "transfer", label: "Transfer bank", color: "#e8ddd7", count: 0, total: 0 },
  };
  rows.forEach((transaction) => {
    const amount = Number(transaction.total || 0);
    stats.totalAmount += amount;
    const method = normalizePaymentMethod(transaction.paymentMethod);
    if (method === "Tunai") { stats.cash.count++; stats.cash.total += amount; }
    else if (method === "QRIS") { stats.qris.count++; stats.qris.total += amount; }
    else { stats.transfer.count++; stats.transfer.total += amount; }
  });
  paymentSummaryStats = stats;
  const share = (count) => rows.length ? `${Math.round(count / rows.length * 100)}%` : "0%";
  document.getElementById("donutCount").textContent = stats.totalCount;
  const donutLabel = document.querySelector(".donut-center small");
  if (donutLabel) donutLabel.textContent = "pesanan";
  document.getElementById("payTotal").textContent = rupiah(stats.totalAmount);
  document.getElementById("paymentCashShare").textContent = share(stats.cash.count);
  document.getElementById("paymentQrisShare").textContent = share(stats.qris.count);
  document.getElementById("paymentTransferShare").textContent = share(stats.transfer.count);

  const svg = document.getElementById("paymentDonutSvg");
  if (!svg) return;
  hideDonutTooltip();
  if (!stats.totalCount) {
    svg.innerHTML = `
      <circle cx="70" cy="70" r="49" fill="none" stroke="#eee7e3" stroke-width="22" />
      <circle cx="70" cy="70" r="60" fill="none" stroke="#1a1614" stroke-width="3" />
      <circle cx="70" cy="70" r="38" fill="none" stroke="#1a1614" stroke-width="2.5" />`;
    return;
  }
  const activeSlices = [stats.cash, stats.qris, stats.transfer].filter((s) => s.count > 0);
  let angle = -Math.PI / 2;
  svg.innerHTML = activeSlices.map((slice) => {
    const sweep = (slice.count / stats.totalCount) * Math.PI * 2;
    const endAngle = angle + sweep;
    const pathD = buildDonutSlicePath(70, 70, 60, 38, angle, endAngle);
    const mid = angle + sweep / 2;
    const isFull = activeSlices.length === 1;
    const dx = isFull ? "0" : (Math.cos(mid) * 5).toFixed(2);
    const dy = isFull ? "0" : (Math.sin(mid) * 5).toFixed(2);
    angle = endAngle;
    return `<path class="donut-slice" tabindex="0" data-slice-key="${slice.key}" d="${pathD}" fill="${slice.color}" fill-rule="evenodd" stroke="#1a1614" stroke-width="2.5" stroke-linejoin="round" style="--pop-x:${dx}px;--pop-y:${dy}px;" aria-label="${slice.label}: ${slice.count} pesanan, ${rupiah(slice.total)}" />`;
  }).join("");
}

const paymentDonutSvgEl = document.getElementById("paymentDonutSvg");
if (paymentDonutSvgEl) {
  paymentDonutSvgEl.addEventListener("pointerover", (e) => {
    const slice = e.target.closest(".donut-slice[data-slice-key]");
    if (slice) showDonutTooltip(slice);
  });
  paymentDonutSvgEl.addEventListener("focusin", (e) => {
    const slice = e.target.closest(".donut-slice[data-slice-key]");
    if (slice) showDonutTooltip(slice);
  });
  paymentDonutSvgEl.addEventListener("pointerleave", hideDonutTooltip);
  paymentDonutSvgEl.addEventListener("focusout", (e) => {
    if (!paymentDonutSvgEl.contains(e.relatedTarget)) hideDonutTooltip();
  });
}

function renderOwnerSummary() {
  applyRange(selectedSummaryRange);
  renderActualChart();
  renderPaymentSummary();
  renderLowStock();
}

document.getElementById("rangeSelect").addEventListener("change", (e) => applyRange(e.target.value));
predSelect.addEventListener("change", applyPrediction);

const OWNER_PRODUCT_PHOTOS = {
  "bolu kemojo": "/kue kemojo.jpeg",
  "pisang kipas": "/pisang goreng kipas.jpeg",
  "ketan talam": "/ketan talam durian.jpeg",
  "lopek bugi": "/Lopek Bugis.jpeg",
  "es laksamana mengamuk": "/Es Laksamana Mengamuk.jpeg",
  "es tebak": "/es tebak.jpeg",
  "kopi liberika riau": "/liberika kopi riau.jpeg",
  "es lancang kuning": "/Es lancang kuning.jpeg",
  "roti jala kari ayam": "/roti jala kari.jpeg",
  "roti jala kinca durian": "/Roti Jala Kuah Durian.jpeg",
  "sagu lempeng": "/lempeng sagu.jpeg",
};

const ownerPxSprite = (rects) => `<svg class="px-svg px-food-sprite" viewBox="0 0 16 16" shape-rendering="crispEdges" aria-hidden="true">${rects}</svg>`;
const OWNER_PRODUCT_SPRITES = {
  "bolu kemojo": ownerPxSprite(`<rect x="4" y="3" width="8" height="2" fill="#1A1614"/><rect x="2" y="5" width="12" height="6" fill="#1A1614"/><rect x="4" y="11" width="8" height="2" fill="#1A1614"/><rect x="4" y="4" width="8" height="8" fill="#2EA05F"/><rect x="3" y="5" width="10" height="6" fill="#3CC476"/><rect x="6" y="6" width="4" height="4" fill="#1A1614"/><rect x="7" y="7" width="2" height="2" fill="#FFF6DF"/><rect x="4" y="6" width="1" height="1" fill="#F5C438"/><rect x="11" y="6" width="1" height="1" fill="#F5C438"/><rect x="5" y="10" width="1" height="1" fill="#F5C438"/><rect x="10" y="9" width="1" height="1" fill="#F5C438"/><rect x="7" y="4" width="2" height="1" fill="#90E6AD"/>`),
  "pisang kipas": ownerPxSprite(`<rect x="2" y="11" width="12" height="2" fill="#1A1614"/><rect x="3" y="10" width="10" height="2" fill="#FFFBF0"/><rect x="3" y="6" width="4" height="5" fill="#D98A1C"/><rect x="4" y="4" width="2" height="6" fill="#F5C438"/><rect x="6" y="5" width="4" height="6" fill="#C97914"/><rect x="7" y="3" width="2" height="7" fill="#FFDC66"/><rect x="9" y="6" width="4" height="5" fill="#D98A1C"/><rect x="10" y="4" width="2" height="6" fill="#F5C438"/><rect x="6" y="10" width="4" height="1" fill="#7D4912"/>`),
  "ketan talam": ownerPxSprite(`<rect x="2" y="4" width="12" height="9" fill="#1A1614"/><rect x="3" y="5" width="10" height="3" fill="#F5C438"/><rect x="4" y="5" width="4" height="1" fill="#FFF0A8"/><rect x="3" y="8" width="10" height="1" fill="#2EA05F"/><rect x="3" y="9" width="10" height="3" fill="#FFFBF0"/><rect x="4" y="10" width="2" height="1" fill="#E6D8BE"/><rect x="9" y="11" width="2" height="1" fill="#E6D8BE"/><rect x="1" y="12" width="14" height="1" fill="#1A1614"/>`),
  "lopek bugi": ownerPxSprite(`<rect x="7" y="2" width="2" height="2" fill="#1A1614"/><rect x="6" y="4" width="4" height="2" fill="#2EA05F"/><rect x="4" y="6" width="8" height="3" fill="#24854E"/><rect x="2" y="9" width="12" height="4" fill="#1E6B3E"/><rect x="2" y="12" width="12" height="1" fill="#1A1614"/><rect x="7" y="3" width="2" height="9" fill="#52C982"/><rect x="4" y="9" width="8" height="1" fill="#F5C438"/><rect x="6" y="10" width="4" height="1" fill="#B5653F"/>`),
  "es laksamana mengamuk": ownerPxSprite(`<rect x="10" y="1" width="2" height="4" fill="#2EA05F"/><rect x="4" y="4" width="8" height="10" fill="#1A1614"/><rect x="5" y="5" width="6" height="2" fill="#FFFBF0"/><rect x="5" y="7" width="6" height="6" fill="#F5B82E"/><rect x="6" y="8" width="2" height="2" fill="#FFE885"/><rect x="9" y="9" width="1" height="1" fill="#1A1614"/><rect x="6" y="11" width="1" height="1" fill="#1A1614"/><rect x="9" y="12" width="1" height="1" fill="#1A1614"/><rect x="5" y="6" width="2" height="1" fill="#BCE3FA"/>`),
  "es tebak": ownerPxSprite(`<rect x="9" y="1" width="2" height="4" fill="#D63B4C"/><rect x="4" y="4" width="8" height="10" fill="#1A1614"/><rect x="5" y="5" width="6" height="2" fill="#FFFFFF"/><rect x="5" y="7" width="6" height="6" fill="#E84D67"/><rect x="6" y="8" width="2" height="2" fill="#4A2545"/><rect x="9" y="9" width="1" height="2" fill="#FFF6DF"/><rect x="6" y="11" width="3" height="1" fill="#FFEBA8"/><rect x="5" y="7" width="6" height="1" fill="#FF9BAD"/>`),
  "kopi liberika riau": ownerPxSprite(`<rect x="5" y="2" width="1" height="2" fill="#B8AA9E"/><rect x="8" y="1" width="1" height="3" fill="#B8AA9E"/><rect x="3" y="5" width="9" height="8" fill="#1A1614"/><rect x="12" y="6" width="2" height="5" fill="#1A1614"/><rect x="12" y="7" width="1" height="3" fill="#FFF6DF"/><rect x="4" y="6" width="7" height="6" fill="#FFFBF0"/><rect x="4" y="6" width="7" height="2" fill="#5E361E"/><rect x="5" y="6" width="3" height="1" fill="#B57B52"/><rect x="2" y="13" width="11" height="1" fill="#1A1614"/>`),
  "es lancang kuning": ownerPxSprite(`<rect x="10" y="1" width="2" height="4" fill="#FF8E53"/><rect x="8" y="2" width="3" height="2" fill="#F5C438"/><rect x="4" y="4" width="8" height="10" fill="#1A1614"/><rect x="5" y="5" width="6" height="8" fill="#F7CE46"/><rect x="5" y="5" width="6" height="2" fill="#FFF3B0"/><rect x="6" y="8" width="2" height="2" fill="#FFFFFF"/><rect x="9" y="10" width="1" height="1" fill="#FFFFFF"/><rect x="7" y="11" width="1" height="1" fill="#1A1614"/><rect x="9" y="7" width="1" height="1" fill="#1A1614"/>`),
  "roti jala kari ayam": ownerPxSprite(`<rect x="1" y="11" width="14" height="2" fill="#1A1614"/><rect x="2" y="10" width="12" height="2" fill="#FFFBF0"/><rect x="3" y="6" width="8" height="5" fill="#F5C438"/><rect x="4" y="7" width="2" height="1" fill="#C98A1A"/><rect x="7" y="7" width="2" height="1" fill="#C98A1A"/><rect x="5" y="9" width="2" height="1" fill="#C98A1A"/><rect x="8" y="9" width="2" height="1" fill="#C98A1A"/><rect x="10" y="4" width="4" height="4" fill="#D63B4C"/><rect x="11" y="5" width="2" height="2" fill="#FF8E53"/><rect x="2" y="4" width="3" height="3" fill="#D99B26"/>`),
  "roti jala kinca durian": ownerPxSprite(`<rect x="1" y="11" width="14" height="2" fill="#1A1614"/><rect x="2" y="10" width="12" height="2" fill="#FFFBF0"/><rect x="3" y="6" width="8" height="5" fill="#F5C438"/><rect x="4" y="7" width="2" height="1" fill="#C98A1A"/><rect x="7" y="7" width="2" height="1" fill="#C98A1A"/><rect x="5" y="9" width="2" height="1" fill="#C98A1A"/><rect x="8" y="9" width="2" height="1" fill="#C98A1A"/><rect x="10" y="4" width="4" height="4" fill="#E0A526"/><rect x="11" y="5" width="2" height="2" fill="#FFF3B0"/><rect x="2" y="4" width="3" height="3" fill="#D99B26"/>`),
  "sagu lempeng": ownerPxSprite(`<rect x="2" y="5" width="12" height="7" fill="#1A1614"/><rect x="3" y="6" width="10" height="5" fill="#E6D2B5"/><rect x="3" y="6" width="10" height="1" fill="#FFF6DF"/><rect x="4" y="8" width="1" height="1" fill="#9E7E58"/><rect x="7" y="7" width="1" height="1" fill="#9E7E58"/><rect x="10" y="9" width="1" height="1" fill="#9E7E58"/><rect x="6" y="10" width="2" height="1" fill="#9E7E58"/><rect x="11" y="7" width="1" height="1" fill="#FFFFFF"/><rect x="5" y="9" width="1" height="1" fill="#FFFFFF"/>`),
};

function renderOwnerProductVisual(product) {
  const key = String(product.name || "").trim().toLowerCase();
  const src = isValidProductPhoto(product.photo) ? product.photo : OWNER_PRODUCT_PHOTOS[key];
  if (src) {
    const safeSrc = src.startsWith("/") ? encodeURI(src) : src;
    return `<img src="${escapeEmployeeHtml(safeSrc)}" alt="${escapeEmployeeHtml(product.name)}" />`;
  }
  const sprite = OWNER_PRODUCT_SPRITES[key];
  if (sprite) return sprite;
  return ownerPxSprite(`<rect x="2" y="9" width="12" height="3" fill="#1A1614"/><rect x="3" y="10" width="10" height="1" fill="#FFFBF0"/><rect x="4" y="5" width="8" height="4" fill="#E0A526"/><rect x="5" y="6" width="6" height="2" fill="#FFF3B0"/>`);
}

function loadProducts() {
  try {
    const saved = JSON.parse(localStorage.getItem(OWNER_PRODUCTS_KEY) || "[]");
    return Array.isArray(saved) ? saved : [];
  } catch (e) { return []; }
}

function saveProducts(products) {
  localStorage.setItem(OWNER_PRODUCTS_KEY, JSON.stringify(products));
}

let productFilter = "Semua";
let productDeleteMode = false;
const selectedProductIds = new Set();
let productDraft = {};
let cropState = null;
let qrisDraft = null;

function isValidProductPhoto(photo) {
  if (typeof photo !== "string") return false;
  if (/^data:image\/(?:jpeg|png|webp);base64,/i.test(photo)) return true;
  return /^\/(?!\/)[^\\?#]+\.(?:jpe?g|png|webp)$/i.test(photo) && !photo.includes("..");
}

function localDateLabel(date = window.WebKasirAuth.now()) {
  return date.toLocaleDateString("id-ID", { day: "numeric", month: "short", year: "numeric" }).replace(/\./g, "");
}

function ownerTransactions() {
  try { return JSON.parse(localStorage.getItem("webkasir_transactions") || "[]"); }
  catch (e) { return []; }
}

function ownerUsers() {
  try {
    const users = JSON.parse(localStorage.getItem("webkasir_users") || "{}");
    return users && typeof users === "object" ? users : {};
  } catch (e) { return {}; }
}

function readTransactionDeleteRequests() {
  try {
    const requests = JSON.parse(localStorage.getItem(TRANSACTION_DELETE_REQUESTS_KEY) || "[]");
    return Array.isArray(requests) ? requests : [];
  } catch (error) { return []; }
}

function renderTransactionDeleteRequests() {
  const panel = document.getElementById("transactionDeleteRequestPanel");
  const list = document.getElementById("transactionDeleteRequestList");
  if (!panel || !list) return;
  const requests = readTransactionDeleteRequests()
    .filter((request) => request.status === "pending")
    .sort((a, b) => (b.requestedAt || "").localeCompare(a.requestedAt || ""));
  panel.hidden = requests.length === 0;
  document.getElementById("transactionDeleteRequestCount").textContent = `${requests.length.toLocaleString("id-ID")} permintaan`;
  const transactions = ownerTransactions();
  list.innerHTML = requests.map((request) => {
    const transaction = transactions.find((item) => item.id === request.transactionId);
    const time = request.requestedAt ? new Date(request.requestedAt).toLocaleString("id-ID") : "Waktu tidak diketahui";
    const summary = transaction ? (transaction.items || []).map((item) => `${item.name}${item.qty > 1 ? ` × ${item.qty}` : ""}`).join(", ") : "Pesanan sudah tidak ditemukan";
    const total = transaction ? rupiah(transaction.total) : "—";
    return `<article class="employee-pending-card"><span class="employee-avatar">${escapeEmployeeHtml(String(request.requesterName || "K").trim().slice(0, 1).toUpperCase())}</span><span class="employee-pending-identity"><b>${escapeEmployeeHtml(request.requesterName || "Karyawan")} · ${escapeEmployeeHtml(request.transactionId)}</b><small>${escapeEmployeeHtml(request.requesterEmail)} · ${time}<br>${escapeEmployeeHtml(summary)} · ${total}</small></span><button type="button" class="owner-primary-btn" data-transaction-delete-approve="${escapeEmployeeHtml(request.id)}" ${transaction ? "" : "disabled"}>Setujui &amp; hapus</button><button type="button" class="admin-delete-btn" data-transaction-delete-reject="${escapeEmployeeHtml(request.id)}">Tolak</button></article>`;
  }).join("");
}

function cashPaymentBreakdown(transaction) {
  const total = Math.max(0, Number(transaction?.total) || 0);
  const rawReceived = Number(transaction?.cashReceived);
  const received = Number.isFinite(rawReceived) && rawReceived >= total ? rawReceived : total;
  const rawChange = Number(transaction?.change);
  const change = Number.isFinite(rawChange) && rawChange >= 0 ? rawChange : Math.max(0, received - total);
  return { received, change };
}

function openTransactionDeleteReview(requestId) {
  const request = readTransactionDeleteRequests().find((item) => item.id === requestId && item.status === "pending");
  const transaction = request && ownerTransactions().find((item) => item.id === request.transactionId);
  if (!request || !transaction) return showToast("Pesanan tidak ditemukan. Tolak permintaan ini untuk menutupnya.");
  const cleanTime = window.WebKasirAuth.normalizeTime(transaction.time);
  const date = window.WebKasirAuth.formatTxDate(transaction.date, cleanTime, { day: "numeric", month: "long", year: "numeric" });  
  const items = (transaction.items || []).map((item) => `<div class="owner-detail-item"><span><b>${escapeEmployeeHtml(item.name)}</b><small>${Number(item.qty) || 0} × ${rupiah(item.price)}</small></span><b>${rupiah((Number(item.qty) || 0) * (Number(item.price) || 0))}</b></div>`).join("");
  const promoReviewHtml = Number(transaction.discountTotal) > 0
    ? `<div class="owner-detail-line"><span>Subtotal normal</span><b>${rupiah(transaction.subtotal || (transaction.total + transaction.discountTotal))}</b></div><div class="owner-detail-line detail-promo"><span>Potongan promo</span><b>−${rupiah(transaction.discountTotal)}</b></div>`
    : "";
  const cash = transaction.paymentMethod === "Tunai" ? cashPaymentBreakdown(transaction) : null;
  const cashDetails = cash ? `<div class="owner-detail-line"><span>Uang diterima</span><b>${rupiah(cash.received)}</b></div><div class="owner-detail-line"><span>Kembalian</span><b>${rupiah(cash.change)}</b></div>` : "";
  const requestedAt = request.requestedAt ? new Date(request.requestedAt).toLocaleString("id-ID") : "Waktu tidak diketahui";
  renderOwnerModal(`<div class="owner-modal-backdrop" data-owner-close></div><section class="owner-dialog transaction-delete-review" role="dialog" aria-modal="true" aria-labelledby="transactionDeleteReviewTitle"><header class="owner-dialog-heading"><div><h2 id="transactionDeleteReviewTitle">Tinjau penghapusan pesanan</h2><p>Periksa rincian sebelum menyetujui. Penghapusan akan memperbarui riwayat dan laporan penjualan.</p></div></header><div class="owner-delete-request-meta"><b>${escapeEmployeeHtml(request.requesterName || "Karyawan")}</b><span>${escapeEmployeeHtml(request.requesterEmail || "Email tidak tersedia")} · ${requestedAt}</span></div><div class="owner-transaction-review-title"><b>${escapeEmployeeHtml(transaction.id)}</b><span>${date} · ${escapeEmployeeHtml(transaction.time)}</span></div><div class="owner-detail-columns"><section><h3>RINCIAN PESANAN</h3>${items || "Tidak ada rincian menu."}${promoReviewHtml}<div class="owner-detail-total"><b>Total pesanan</b><b>${rupiah(transaction.total)}</b></div></section><section><h3>PEMBAYARAN</h3><div class="owner-detail-line"><span>Metode pembayaran</span><b>${escapeEmployeeHtml(transaction.paymentMethod)}</b></div><div class="owner-detail-line"><span>Status pembayaran</span><b>Diterima</b></div>${cashDetails}</section></div><p class="owner-form-error" id="transactionDeleteReviewError" role="alert"></p><footer class="owner-dialog-actions"><button type="button" class="owner-outline-btn" data-owner-close>Kembali</button><button type="button" class="admin-delete-btn" data-transaction-delete-confirm="${escapeEmployeeHtml(request.id)}">Setujui &amp; hapus pesanan</button></footer></section>`);
}

async function approveTransactionDeleteRequest(requestId) {
  const button = document.querySelector("[data-transaction-delete-confirm]");
  const error = document.getElementById("transactionDeleteReviewError");
  const orderId = readTransactionDeleteRequests().find((item) => item.id === requestId)?.transactionId;
  if (button) button.disabled = true;
  try {
    await window.WebKasirSync.decideDeletion(requestId, true);
    closeOwnerModal();
    renderOwnerPages();
    showToast(`Pesanan ${orderId} dihapus setelah disetujui.`);
  } catch (saveError) {
    if (error) error.textContent = saveError.message;
    if (button) button.disabled = false;
  }
}

function ownerCurrentSession() {
  return window.WebKasirAuth.getSession("pemilik");
}

function getAllManagedAccounts() {
  const accounts = ownerUsers();
  return Object.entries(accounts)
    .filter(([, user]) => user && !user.deleted)
    .map(([email, user]) => ({
      ...user,
      email,
      role: user.role,
      approved: user.approved !== false,
    }));
}

function readAccountChangeRequests() {
  try {
    const requests = JSON.parse(localStorage.getItem(ACCOUNT_CHANGE_REQUESTS_KEY) || "[]");
    return Array.isArray(requests) ? requests : [];
  } catch (error) { return []; }
}

function readRecoveryRequests() {
  try {
    const requests = JSON.parse(localStorage.getItem(RECOVERY_REQUESTS_KEY) || "[]");
    return Array.isArray(requests) ? requests : [];
  } catch (error) { return []; }
}

function resolveOwnerAccount(email) {
  const target = String(email || "").toLowerCase();
  const accounts = getAllManagedAccounts();
  const direct = accounts.find((item) => item.email.toLowerCase() === target);
  if (direct) return { email: direct.email, user: direct };
  const moved = accounts.find((item) => Array.isArray(item.emailHistory) && item.emailHistory.some((h) => String(h.email || "").toLowerCase() === target));
  return moved ? { email: moved.email, user: moved } : null;
}

function accountHistoryMarkup(user, currentEmail) {
  const emailHistory = Array.isArray(user.emailHistory) ? user.emailHistory : [];
  const nameHistory = Array.isArray(user.nameHistory) ? user.nameHistory : [];
  const securityHistory = Array.isArray(user.securityHistory) ? user.securityHistory : [];
  const emails = emailHistory.length ? emailHistory : [{ email: currentEmail, action: "Email saat ini", date: "" }];
  const emailItems = emails.map((entry) => `<li><b>${escapeEmployeeHtml(entry.email)}</b><small>${escapeEmployeeHtml(entry.action || "Email")}${entry.date ? ` · ${new Date(entry.date).toLocaleString("id-ID")}` : ""}</small></li>`).join("");
  const nameItems = nameHistory.length ? nameHistory.slice().reverse().map((entry) => `<li><b>${escapeEmployeeHtml(entry.oldName || "—")} → ${escapeEmployeeHtml(entry.newName || "—")}</b><small>${escapeEmployeeHtml(entry.action || "Nama diubah")}${entry.date ? ` · ${new Date(entry.date).toLocaleString("id-ID")}` : ""}</small></li>`).join("") : `<li><small>Belum ada riwayat perubahan nama.</small></li>`;
  const secItems = securityHistory.length ? securityHistory.slice().reverse().map((entry) => `<li><b>${escapeEmployeeHtml(entry.action || "Perubahan kata sandi")}</b><small>${entry.date ? new Date(entry.date).toLocaleString("id-ID") : "Waktu tidak tersedia"}</small></li>`).join("") : `<li><small>Belum ada riwayat perubahan.</small></li>`;
  return `<div class="admin-account-history"><b>Email terdaftar</b><ul>${emailItems}</ul><details><summary>Riwayat perubahan nama</summary><div><ul>${nameItems}</ul></div></details><details><summary>Riwayat kata sandi</summary><div><p class="admin-history-note">Kata sandi asli tidak disimpan atau ditampilkan; hanya perubahan yang dicatat.</p><ul>${secItems}</ul></div></details></div>`;
}

function renderOwnerAccountChangeRequests() {
  const panel = document.getElementById("ownerAccountChangePanel");
  const list = document.getElementById("ownerAccountChangeList");
  if (!panel || !list) return 0;
  const requests = readAccountChangeRequests().filter((request) => request.status === "pending").sort((a, b) => (b.requestedAt || "").localeCompare(a.requestedAt || ""));
  panel.hidden = requests.length === 0;
  document.getElementById("ownerAccountChangeCount").textContent = `${requests.length.toLocaleString("id-ID")} permintaan`;
  list.innerHTML = requests.map((request) => {
    const label = request.type === "email" ? "Perubahan email" : "Perubahan kata sandi";
    const resolved = resolveOwnerAccount(request.email);
    const accountIdentity = resolved && resolved.email !== String(request.email).toLowerCase() ? `${request.email} · akun kini ${resolved.email}` : request.email;
    const details = request.type === "email" ? `<small>Email baru: ${escapeEmployeeHtml(request.newEmail)}</small>` : `<small>Kata sandi baru menunggu persetujuan.</small>`;
    const time = request.requestedAt ? new Date(request.requestedAt).toLocaleString("id-ID") : "Waktu tidak diketahui";
    return `<article class="employee-pending-card"><span class="employee-avatar">${request.type === "email" ? "@" : "••"}</span><span class="employee-pending-identity"><b>${escapeEmployeeHtml(request.name || request.email)} · ${label}</b><small>${escapeEmployeeHtml(accountIdentity)} · ${time}</small>${details}</span><button type="button" class="owner-primary-btn" data-owner-change-approve="${escapeEmployeeHtml(request.id)}">Tinjau</button><button type="button" class="admin-delete-btn" data-owner-change-reject="${escapeEmployeeHtml(request.id)}">Tolak</button></article>`;
  }).join("");
  return requests.length;
}

function renderOwnerPasswordRequests() {
  const panel = document.getElementById("ownerPasswordRequestPanel");
  const list = document.getElementById("ownerPasswordRequestList");
  if (!panel || !list) return 0;
  const requests = readRecoveryRequests().filter((request) => request.status === "pending").sort((a, b) => (b.requestedAt || "").localeCompare(a.requestedAt || ""));
  panel.hidden = requests.length === 0;
  document.getElementById("ownerPasswordRequestCount").textContent = `${requests.length.toLocaleString("id-ID")} permintaan`;
  list.innerHTML = requests.map((request) => {
    const email = escapeEmployeeHtml(request.email);
    const account = resolveOwnerAccount(request.email);
    const time = request.requestedAt ? new Date(request.requestedAt).toLocaleString("id-ID") : "Waktu tidak diketahui";
    return `<article class="employee-pending-card"><span class="employee-avatar">?</span><span class="employee-pending-identity"><b>${email}</b><small>Permintaan ${time}${account ? ` · ${escapeEmployeeHtml(account.user.name)}` : " · Email belum terdaftar"}</small></span><button type="button" class="owner-primary-btn" data-owner-password-reset="${escapeEmployeeHtml(request.id)}" ${account ? "" : "disabled"}>Reset sandi</button><button type="button" class="admin-delete-btn" data-owner-password-dismiss="${escapeEmployeeHtml(request.id)}">Tutup</button></article>`;
  }).join("");
  return requests.length;
}

function openPendingAccountReview(email) {
  const account = getAllManagedAccounts().find((item) => item.email.toLowerCase() === String(email).toLowerCase());
  if (!account) return;
  const roleLabel = account.role === "pemilik" ? "Pemilik" : "Karyawan";
  renderOwnerModal(`<div class="owner-modal-backdrop" data-owner-close></div><section class="owner-dialog" role="dialog" aria-modal="true"><header class="owner-dialog-heading"><div><h2>Verifikasi Akun ${roleLabel}</h2><p>Setujui akun <b>${escapeEmployeeHtml(account.name || account.email)}</b> (${escapeEmployeeHtml(account.email)}) agar dapat masuk ke aplikasi?</p></div></header><footer class="owner-dialog-actions"><button type="button" class="owner-outline-btn" data-owner-close>Batal</button><button type="button" class="owner-primary-btn" data-approve-employee-confirm="${escapeEmployeeHtml(account.email)}">Ya, Verifikasi</button></footer></section>`);
}

function openAccountChangeReview(requestId) {
  const request = readAccountChangeRequests().find((item) => item.id === requestId && item.status === "pending");
  if (!request) return;
  const label = request.type === "email" ? "Perubahan Email" : "Perubahan Kata Sandi";
  const info = request.type === "email"
    ? `<p>Ubah email <b>${escapeEmployeeHtml(request.email)}</b> menjadi <b>${escapeEmployeeHtml(request.newEmail)}</b>?</p>`
    : `<p>Setujui kata sandi baru yang diajukan oleh <b>${escapeEmployeeHtml(request.name || request.email)}</b> (${escapeEmployeeHtml(request.email)})?</p>`;
  renderOwnerModal(`<div class="owner-modal-backdrop" data-owner-close></div><section class="owner-dialog" role="dialog" aria-modal="true"><header class="owner-dialog-heading"><div><h2>Tinjau ${label}</h2><p>Pastikan permintaan berasal dari pemilik akun yang sah.</p></div></header>${info}<footer class="owner-dialog-actions"><button type="button" class="owner-outline-btn" data-owner-close>Batal</button><button type="button" class="owner-primary-btn" data-owner-change-confirm="${escapeEmployeeHtml(request.id)}">Setujui Perubahan</button></footer></section>`);
}

async function reviewOwnerAccountChange(requestId, approve) {
  try {
    await window.WebKasirSync.decideAccountChange(requestId, approve);
    closeOwnerModal();
    renderOwnerEmployees();
    showToast(approve ? "Perubahan akun disetujui dan diterapkan." : "Permintaan perubahan akun ditolak.");
  } catch (error) {
    showToast(error.message);
  }
}

function openOwnerPasswordReset(requestId) {
  const request = readRecoveryRequests().find((item) => item.id === requestId && item.status === "pending");
  if (!request) return;
  renderOwnerModal(`<div class="owner-modal-backdrop" data-owner-close></div><section class="owner-dialog" role="dialog" aria-modal="true"><header class="owner-dialog-heading"><div><h2>Reset Kata Sandi</h2><p>${escapeEmployeeHtml(request.email)}</p></div></header><form id="ownerPasswordResetForm" data-recovery-id="${escapeEmployeeHtml(request.id)}"><label class="owner-form-field">Kata sandi sementara<input name="tempPassword" type="password" minlength="6" autocomplete="new-password" required placeholder="Minimal 6 karakter" /></label><p class="owner-form-error" id="ownerResetError" role="alert"></p><footer class="owner-dialog-actions"><button type="button" class="owner-outline-btn" data-owner-close>Batal</button><button type="submit" class="owner-primary-btn">Simpan Sandi</button></footer></form></section>`);
}

function openOwnerAccountEdit(email) {
  const account = getAllManagedAccounts().find((item) => item.email.toLowerCase() === String(email).toLowerCase());
  if (!account) return;
  const roleLabels = { pemilik: "Pemilik", karyawan: "Karyawan" };
  renderOwnerModal(`<div class="owner-modal-backdrop" data-owner-close></div><section class="owner-dialog" role="dialog" aria-modal="true" aria-labelledby="ownerEditTitle"><header class="owner-dialog-heading"><div><h2 id="ownerEditTitle">Edit akun</h2><p>${escapeEmployeeHtml(account.email)}</p></div></header><form id="ownerAccountEditForm" data-edit-email="${escapeEmployeeHtml(account.email)}"><label class="owner-form-field">Nama<input name="name" value="${escapeEmployeeHtml(account.name || "")}" maxlength="80" required /></label><label class="owner-form-field">Role<select name="role" required>${Object.entries(roleLabels).map(([value, label]) => `<option value="${value}" ${account.role === value ? "selected" : ""}>${label}</option>`).join("")}</select></label><p class="owner-form-error" id="ownerEditError" role="alert"></p><footer class="owner-dialog-actions"><button class="owner-outline-btn" type="button" data-owner-close>Batal</button><button class="owner-primary-btn" type="submit">Simpan perubahan</button></footer></form></section>`);
}

function openOwnerDeleteAccountModal(email) {
  const normalizedEmail = String(email || "").toLowerCase();
  const account = getAllManagedAccounts().find((item) => item.email.toLowerCase() === normalizedEmail);
  if (!account) return;
  const roleLabel = account.role === "pemilik" ? "Pemilik" : "Karyawan";
  renderOwnerModal(`<div class="owner-modal-backdrop" data-owner-close></div><section class="owner-dialog product-delete-dialog" role="dialog" aria-modal="true" aria-labelledby="deleteAccountTitle"><header class="owner-dialog-heading"><div style="display:flex;align-items:flex-start;gap:12px;"><span class="product-delete-badge" aria-hidden="true">!</span><div><h2 id="deleteAccountTitle">Hapus Akun ${roleLabel}</h2><p>Akun <b>${escapeEmployeeHtml(account.name || normalizedEmail)}</b> (${escapeEmployeeHtml(normalizedEmail)}) tidak bisa masuk lagi. Riwayat transaksi tetap tersimpan.</p></div></div></header><footer class="owner-dialog-actions"><button type="button" class="owner-outline-btn" data-owner-close>Batal</button><button type="button" class="owner-danger-btn" data-owner-account-delete-confirm="${escapeEmployeeHtml(normalizedEmail)}">Ya, Hapus Akun</button></footer></section>`);
}

function openOwnerFreezeAccountModal(email) {
  const normalizedEmail = String(email || "").toLowerCase();
  const currentEmail = String(ownerCurrentSession().email || "").toLowerCase();
  if (!normalizedEmail || normalizedEmail === currentEmail) return;
  const account = getAllManagedAccounts().find((item) => item.email.toLowerCase() === normalizedEmail);
  if (!account || account.deleted) return;
  const willFreeze = account.frozen !== true;
  const activeOwners = getAllManagedAccounts().filter((acc) => acc.role === "pemilik" && acc.approved && acc.frozen !== true);
  if (account.role === "pemilik" && willFreeze && activeOwners.length <= 1) {
    return showToast("Pemilik terakhir tidak bisa dibekukan.");
  }
  const roleLabel = account.role === "pemilik" ? "Pemilik" : "Karyawan";
  const displayName = escapeEmployeeHtml(account.name || normalizedEmail);
  const safeEmail = escapeEmployeeHtml(normalizedEmail);
  const title = willFreeze ? `Bekukan Akun ${roleLabel}` : `Aktifkan Akun ${roleLabel}`;
  const desc = willFreeze
    ? `Akun <b>${displayName}</b> (${safeEmail}) sementara tidak dapat masuk ke aplikasi sampai diaktifkan kembali. Riwayat transaksi tetap tersimpan.`
    : `Akun <b>${displayName}</b> (${safeEmail}) akan diaktifkan kembali dan dapat masuk serta menggunakan aplikasi seperti biasa.`;
  const btnClass = willFreeze ? "owner-danger-btn" : "owner-primary-btn";
  const btnLabel = willFreeze ? "Ya, Bekukan Akun" : "Ya, Aktifkan Akun";
  renderOwnerModal(`<div class="owner-modal-backdrop" data-owner-close></div><section class="owner-dialog product-delete-dialog" role="dialog" aria-modal="true" aria-labelledby="freezeAccountTitle"><header class="owner-dialog-heading"><div style="display:flex;align-items:flex-start;gap:12px;"><span class="product-delete-badge" aria-hidden="true">!</span><div><h2 id="freezeAccountTitle">${title}</h2><p>${desc}</p></div></div></header><footer class="owner-dialog-actions"><button type="button" class="owner-outline-btn" data-owner-close>Batal</button><button type="button" class="${btnClass}" data-owner-account-freeze-confirm="${safeEmail}">${btnLabel}</button></footer></section>`);
}

function escapeEmployeeHtml(value) {
  return String(value ?? "").replace(/[&<>"']/g, (character) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[character]);
}

function renderOwnerEmployees() {
  const allAccounts = getAllManagedAccounts();
  const approved = allAccounts.filter((user) => user.approved);
  const activeApproved = approved.filter((user) => user.frozen !== true);
  const activeOwnersCount = activeApproved.filter((user) => user.role === "pemilik").length;
  const currentEmail = String(ownerCurrentSession().email || "").toLowerCase();
  const transactions = ownerTransactions();
  const employees = new Map();
  const byEmail = new Map();
  const byName = new Map();

  activeApproved.filter((user) => user.role === "karyawan").forEach((user) => {
    const employee = { email: user.email, name: user.name || user.email, orders: 0, sales: 0 };
    employees.set(`email:${user.email.toLowerCase()}`, employee);
    byEmail.set(user.email.toLowerCase(), employee);
    byName.set(String(user.name || "").trim().toLowerCase(), employee);
  });

  transactions.forEach((transaction) => {
    const email = String(transaction.employeeEmail || "").trim().toLowerCase();
    const name = String(transaction.employee || "Karyawan").trim();
    let employee = email ? byEmail.get(email) : null;
    if (!email) employee = byName.get(name.toLowerCase());
    if (!employee) return;
    employee.orders += 1;
    employee.sales += Number(transaction.total) || 0;
  });

  const pending = allAccounts.filter((user) => !user.approved);
  const changePendingCount = renderOwnerAccountChangeRequests();
  const recoveryPendingCount = renderOwnerPasswordRequests();
  const deletePendingCount = readTransactionDeleteRequests().filter((r) => r.status === "pending").length;
  const totalPendingReview = pending.length + changePendingCount + recoveryPendingCount + deletePendingCount;

  document.getElementById("employeeActiveCount").textContent = activeApproved.length.toLocaleString("id-ID");
  document.getElementById("employeePendingCount").textContent = totalPendingReview.toLocaleString("id-ID");
  document.getElementById("employeeOrdersCount").textContent = transactions.length.toLocaleString("id-ID");
  const pendingLabel = document.getElementById("employeePendingLabel");
  if (pendingLabel) pendingLabel.textContent = `${pending.length.toLocaleString("id-ID")} akun`;
  const activeLabel = document.getElementById("ownerActiveAccountsLabel");
  if (activeLabel) activeLabel.textContent = `${approved.length.toLocaleString("id-ID")} akun`;
  const badge = document.getElementById("adminRecoveryBadge");
  if (badge) {
    badge.hidden = totalPendingReview === 0;
    badge.textContent = totalPendingReview > 9 ? "9+" : String(totalPendingReview);
  }

  const pendingList = document.getElementById("employeePendingList");
  if (pendingList) {
    pendingList.innerHTML = pending.length ? pending.map((user) => {
      const safeEmail = escapeEmployeeHtml(user.email);
      const roleLabel = user.role === "pemilik" ? "Pemilik" : "Karyawan";
      const safeName = escapeEmployeeHtml(user.name || `${roleLabel} baru`);
      const initials = escapeEmployeeHtml(String(user.name || roleLabel).trim().split(/\s+/).map((word) => word[0]).join("").slice(0, 2).toUpperCase());
      return `<article class="employee-pending-card"><span class="employee-avatar">${initials}</span><span class="employee-pending-identity"><b>${safeName}</b><small>${safeEmail} · ${roleLabel}</small></span><span class="employee-pending-status">Menunggu</span><button type="button" class="admin-state-btn" data-owner-account-edit="${safeEmail}">Edit</button><button type="button" class="owner-primary-btn" data-approve-employee="${safeEmail}">Verifikasi</button><button type="button" class="admin-delete-btn" data-delete-owner-account="${safeEmail}">Hapus</button></article>`;
    }).join("") : `<p class="employee-empty">Tidak ada akun baru yang menunggu verifikasi.</p>`;
  }

  renderTransactionDeleteRequests();

  const roleOrder = { pemilik: 0, karyawan: 1 };
  document.getElementById("employeeAccountRows").innerHTML = approved.length ? approved.sort((a, b) => roleOrder[a.role] - roleOrder[b.role] || String(a.name || "").localeCompare(String(b.name || ""), "id")).map((user) => {
    const email = escapeEmployeeHtml(user.email);
    const roleLabel = user.role === "pemilik" ? "Pemilik" : "Karyawan";
    const isSelf = user.email.toLowerCase() === currentEmail;
    const isOnlyOwner = user.role === "pemilik" && user.frozen !== true && activeOwnersCount <= 1;
    const status = user.frozen === true ? `<span class="admin-frozen-status">Dibekukan</span>` : `<span class="admin-active-status">Aktif</span>`;
    const editBtn = `<button type="button" class="admin-state-btn" data-owner-account-edit="${email}">Edit</button>`;
    const tail = (isSelf || isOnlyOwner)
      ? `<span class="admin-self-note">${isSelf ? "Akun Anda" : "Pemilik terakhir"}</span>`
      : `<button type="button" class="admin-state-btn" data-owner-freeze="${email}">${user.frozen === true ? "Aktifkan" : "Bekukan"}</button><button type="button" class="admin-delete-btn" data-delete-owner-account="${email}">Hapus</button>`;
    return `<tr><td><b>${escapeEmployeeHtml(user.name || roleLabel)}</b></td><td>${email}${accountHistoryMarkup(user, user.email)}</td><td><span class="admin-role-tag">${roleLabel}</span></td><td>${status}</td><td><div class="admin-account-actions">${editBtn}${tail}</div></td></tr>`;
  }).join("") : `<tr><td class="history-empty" colspan="5">Belum ada akun yang terverifikasi.</td></tr>`;

  const leaderboard = [...employees.values()].sort((a, b) => b.orders - a.orders || b.sales - a.sales || a.name.localeCompare(b.name, "id"));
  document.getElementById("employeeLeaderboardRows").innerHTML = leaderboard.length ? leaderboard.map((employee, index) => {
    const initials = escapeEmployeeHtml(String(employee.name || "K").trim().split(/\s+/).map((w) => w[0]).join("").slice(0, 2).toUpperCase());
    return `<tr><td><span class="employee-rank ${index < 3 ? `employee-rank-top employee-rank-${index + 1}` : ""}">${index + 1}</span></td><td><div class="leaderboard-employee"><span class="leaderboard-avatar">${initials}</span><b>${escapeEmployeeHtml(employee.name)}</b></div></td><td><b>${employee.orders.toLocaleString("id-ID")}</b></td><td><b>${rupiah(employee.sales)}</b></td></tr>`;
  }).join("") : `<tr><td class="history-empty" colspan="4">Belum ada karyawan atau transaksi tercatat.</td></tr>`;
}

function dateInputKey(date) {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
}

function renderOwnerHistory() {
  const from = document.getElementById("historyFrom").value;
  const to = document.getElementById("historyTo").value;
  const transactions = ownerTransactions().filter((transaction) => transaction.date >= from && transaction.date <= to)
    .sort((a, b) => `${b.date} ${window.WebKasirAuth.normalizeTime(b.time)}`.localeCompare(`${a.date} ${window.WebKasirAuth.normalizeTime(a.time)}`));
  const total = transactions.reduce((sum, transaction) => sum + (Number(transaction.total) || 0), 0);
  document.getElementById("ownerSalesTotal").textContent = rupiah(total);
  document.getElementById("ownerOrderCount").textContent = transactions.length.toLocaleString("id-ID");
  document.getElementById("ownerAverageOrder").textContent = rupiah(transactions.length ? total / transactions.length : 0);
  document.getElementById("ownerSalesPeriod").textContent = `Selama ${window.WebKasirAuth.formatTxDate(from, "00:00", { day: "numeric", month: "short" })}–${window.WebKasirAuth.formatTxDate(to, "00:00", { day: "numeric", month: "short", year: "numeric" })}`;
  document.getElementById("ownerTransactionCount").textContent = `${transactions.length.toLocaleString("id-ID")} transaksi`;
  document.getElementById("ownerHistoryRows").innerHTML = transactions.length ? transactions.map((transaction) => {
    const cleanTime = window.WebKasirAuth.normalizeTime(transaction.time);
    const dateLabel = window.WebKasirAuth.formatTxDate(transaction.date, cleanTime, { day: "numeric", month: "short" });
    return `<tr data-owner-transaction="${escapeEmployeeHtml(transaction.id)}" tabindex="0"><td>${dateLabel} · ${cleanTime}</td><td><b>${escapeEmployeeHtml(transaction.id)}</b></td><td>${escapeEmployeeHtml(transaction.employee || "Karyawan")}</td><td><span class="history-payment">${escapeEmployeeHtml(transaction.paymentMethod)}</span></td><td><b>${rupiah(transaction.total)}</b></td></tr>`;
  }).join("") : `<tr><td class="history-empty" colspan="5">Belum ada transaksi pada periode ini.</td></tr>`;
}

function getFilteredOwnerProducts() {
  const q = document.getElementById("productSearch").value.trim().toLowerCase();
  return loadProducts().filter((product) => (productFilter === "Semua" || product.category === productFilter) && String(product.name || "").toLowerCase().includes(q));
}

function updateProductDeleteUI() {
  const allIds = new Set(loadProducts().map((product) => String(product.id)));
  for (const id of selectedProductIds) {
    if (!allIds.has(id)) selectedProductIds.delete(id);
  }
  const view = document.getElementById("ownerProductsView");
  const grid = document.getElementById("productGrid");
  const toggleBtn = document.getElementById("toggleDeleteProductsBtn");
  const bar = document.getElementById("productDeleteBar");
  const countEl = document.getElementById("productSelectedCount");
  const confirmBtn = document.getElementById("confirmDeleteProductsBtn");
  const selectAllBtn = document.getElementById("selectAllVisibleProductsBtn");
  const footerHint = document.getElementById("productFooterHint");
  const visible = getFilteredOwnerProducts();
  const allVisibleSelected = visible.length > 0 && visible.every((product) => selectedProductIds.has(String(product.id)));

  view?.classList.toggle("is-delete-mode", productDeleteMode);
  grid?.classList.toggle("is-delete-mode", productDeleteMode);
  if (toggleBtn) {
    toggleBtn.classList.toggle("is-active", productDeleteMode);
    toggleBtn.textContent = productDeleteMode ? "Selesai pilih" : "Hapus produk";
    toggleBtn.setAttribute("aria-pressed", String(productDeleteMode));
  }
  if (bar) bar.hidden = !productDeleteMode;
  if (countEl) {
    countEl.textContent = selectedProductIds.size > 0
      ? `${selectedProductIds.size} produk dipilih untuk dihapus`
      : "Mode hapus aktif — klik kartu produk yang ingin dihapus";
  }
  if (confirmBtn) {
    confirmBtn.disabled = selectedProductIds.size === 0;
    confirmBtn.textContent = `Hapus terpilih (${selectedProductIds.size})`;
  }
  if (selectAllBtn) {
    selectAllBtn.disabled = visible.length === 0;
    selectAllBtn.textContent = allVisibleSelected ? "Batal pilih semua" : "Pilih semua";
  }
  if (footerHint) {
    footerHint.textContent = productDeleteMode
      ? "Klik kartu produk untuk memilih, lalu tekan Hapus terpilih"
      : 'Klik "Hapus produk" di atas untuk memilih dan menghapus produk';
  }
}

function setProductDeleteMode(active) {
  productDeleteMode = Boolean(active);
  if (!productDeleteMode) selectedProductIds.clear();
  renderOwnerProducts();
}

function renderOwnerProducts() {
  const allIds = new Set(loadProducts().map((product) => String(product.id)));
  for (const id of selectedProductIds) {
    if (!allIds.has(id)) selectedProductIds.delete(id);
  }
  const products = getFilteredOwnerProducts();
  document.getElementById("productCount").textContent = `${products.length} produk`;
  document.getElementById("productFooterCount").textContent = `Menampilkan ${products.length} produk`;
  const grid = document.getElementById("productGrid");
  grid.innerHTML = products.length ? products.map((product) => {
    const id = String(product.id);
    const isSelected = productDeleteMode && selectedProductIds.has(id);
    const unitLabel = escapeEmployeeHtml(product.unit || "porsi");
    const cap = getKitchenCapacityForProduct(product);
    let kitchenNoteHtml = `<div class="owner-product-card__kitchen is-manual">Stok diatur manual</div>`;
    if (cap) {
      const lim = cap.limiting_ingredient;
      if (cap.max_portions <= 0) {
        kitchenNoteHtml = `<div class="owner-product-card__kitchen is-low">Bahan habis (${escapeEmployeeHtml(lim?.nama || "cek dapur")}) · restok dulu</div>`;
      } else if (cap.max_portions <= 5) {
        kitchenNoteHtml = `<div class="owner-product-card__kitchen is-low">Bisa buat +${cap.max_portions} ${unitLabel} lagi (${escapeEmployeeHtml(lim?.nama || "")})</div>`;
      } else {
        kitchenNoteHtml = `<div class="owner-product-card__kitchen is-ok">Bisa buat +${cap.max_portions} ${unitLabel} lagi</div>`;
      }
    }
    return `
      <article class="owner-product-card ${isSelected ? "is-selected" : ""}" data-product-card="${escapeEmployeeHtml(id)}" ${productDeleteMode ? `tabindex="0" role="checkbox" aria-checked="${isSelected ? "true" : "false"}"` : ""}>
        <div class="owner-product-card__thumb">
          <span class="owner-product-card__cat">${escapeEmployeeHtml(product.category || "Makanan")}</span>
          ${productDeleteMode ? `<span class="owner-product-card__check" aria-hidden="true">${isSelected ? "✓" : ""}</span>` : ""}
          ${renderOwnerProductVisual(product)}
        </div>
        <div class="owner-product-card__body">
          <h3>${escapeEmployeeHtml(product.name)}</h3>
          <p>${escapeEmployeeHtml(product.description || "Menu khas Hafina.")}</p>
          <div class="owner-product-card__meta">
            ${(() => {
              const up = getActiveUnitPromoForProduct(product);
              return up
                ? `<span class="price-stack"><span class="price--old">${rupiah(product.price)}</span><span class="owner-product-card__price price--promo">${rupiah(up.promoPrice)}</span></span>`
                : `<span class="owner-product-card__price">${rupiah(product.price)}</span>`;
            })()}
            ${
              productDeleteMode
                ? `<span class="owner-product-card__stock">${Number(product.stock ?? 0)} ${unitLabel}</span>`
                : `<button type="button" class="owner-product-card__stock-btn" data-edit-product-stock="${escapeEmployeeHtml(id)}" title="Klik untuk ubah stok produk">${Number(product.stock ?? 0)} ${unitLabel} · Atur</button>`
            }
          </div>
          ${kitchenNoteHtml}
          <small class="owner-product-card__updated">Diperbarui: ${escapeEmployeeHtml(product.updated || localDateLabel())}</small>
        </div>
      </article>`;
  }).join("") : `<div class="product-empty-state">Produk tidak ditemukan.</div>`;
  renderStockBridge();
  renderOwnerPromos();
  window.HafinaMotion?.applyStaircase(grid, ".owner-product-card");
  updateProductDeleteUI();
  if (!productDeleteMode) {
    window.HafinaMotion?.applyStaircase(grid, ".owner-product-card");
  }
}

function openProductDeleteVerification() {
  const selected = loadProducts().filter((item) => selectedProductIds.has(String(item.id)));
  if (!selected.length) {
    showToast("Pilih minimal 1 produk yang ingin dihapus.");
    return;
  }
  const listHtml = selected.map((item) => `
    <div class="product-delete-item">
      <div class="product-delete-item__thumb">${renderOwnerProductVisual(item)}</div>
      <div class="product-delete-item__info">
        <b>${escapeEmployeeHtml(item.name)}</b>
        <small>${escapeEmployeeHtml(item.category || "Makanan")} · ${rupiah(item.price)}</small>
      </div>
    </div>`).join("");
  renderOwnerModal(`
    <div class="owner-modal-backdrop" data-owner-close></div>
    <section class="owner-dialog product-delete-dialog" role="dialog" aria-modal="true" aria-labelledby="deleteProductVerifyTitle">
      <header class="owner-dialog-heading">
        <div style="display:flex;align-items:flex-start;gap:12px;">
          <span class="product-delete-badge" aria-hidden="true">!</span>
          <div>
            <h2 id="deleteProductVerifyTitle">Verifikasi Hapus Produk</h2>
            <p>Produk yang dihapus tidak dapat dipulihkan dan akan langsung hilang dari menu kasir.</p>
          </div>
        </div>
      </header>
      <div class="product-delete-list">${listHtml}</div>
      <label class="product-delete-verify-check">
        <input type="checkbox" id="confirmProductDeleteCheck" />
        <span>Saya memverifikasi dan yakin ingin menghapus <b>${selected.length} produk</b> di atas dari daftar menu Hafina.</span>
      </label>
      <footer class="owner-dialog-actions">
        <button type="button" class="owner-outline-btn" data-owner-close>Batal</button>
        <button type="button" class="owner-danger-btn" id="executeProductDeleteBtn" data-owner-action="confirm-delete-products" disabled>Ya, Hapus (${selected.length})</button>
      </footer>
    </section>`);
}

function executeSelectedProductDeletion() {
  const products = loadProducts();
  const toDelete = products.filter((item) => selectedProductIds.has(String(item.id)));
  const remaining = products.filter((item) => !selectedProductIds.has(String(item.id)));
  if (!toDelete.length) {
    closeOwnerModal();
    return;
  }
  saveProducts(remaining);
  selectedProductIds.clear();
  productDeleteMode = false;
  closeOwnerModal();
  renderOwnerProducts();
  showToast(toDelete.length === 1
    ? `Produk "${toDelete[0].name}" berhasil dihapus.`
    : `${toDelete.length} produk berhasil dihapus.`);
}

function readFinanceTransactions() {
  const today = dateInputKey(window.WebKasirAuth.now());
  return ownerTransactions().filter((transaction) => transaction.date === today).sort((a, b) => b.time.localeCompare(a.time));
}

function readOwnerExpenses() {
  try {
    const expenses = JSON.parse(localStorage.getItem("webkasir_expenses") || "[]");
    return Array.isArray(expenses) ? expenses : [];
  } catch (e) { return []; }
}

function renderOwnerExpenses() {
  const expenses = readOwnerExpenses().sort((a, b) => `${b.date} ${b.createdAt || ""}`.localeCompare(`${a.date} ${a.createdAt || ""}`));
  const total = expenses.reduce((sum, expense) => sum + Number(expense.amount || 0), 0);
  document.getElementById("expenseTotal").textContent = rupiah(total);
  document.getElementById("expenseRows").innerHTML = expenses.length ? expenses.map((expense) => `
    <tr><td>${new Date(`${expense.date}T00:00:00`).toLocaleDateString("id-ID", { day: "numeric", month: "short", year: "numeric" })}</td><td>${expense.note}</td><td><b class="expense-amount">− ${rupiah(expense.amount)}</b></td></tr>`).join("") : `<tr><td class="finance-empty" colspan="3">Belum ada pengeluaran yang dicatat.</td></tr>`;
  renderStoreCash();
}

function renderStoreCash() {
  const cashIn = ownerTransactions().reduce((sum, transaction) => sum + Number(transaction.total || 0), 0);
  const cashOut = readOwnerExpenses().reduce((sum, expense) => sum + Number(expense.amount || 0), 0);
  const balance = cashIn - cashOut;
  const balanceEl = document.getElementById("storeCashBalance");
  balanceEl.textContent = balance < 0 ? `− ${rupiah(Math.abs(balance))}` : rupiah(balance);
  balanceEl.classList.toggle("is-negative", balance < 0);
  const narrativeEl = document.getElementById("storeCashNarrative");
  if (narrativeEl) {
    narrativeEl.classList.remove("is-positive", "is-negative", "is-neutral");
    if (balance > 0) {
      narrativeEl.classList.add("is-positive");
      narrativeEl.textContent = "Kas toko dalam kondisi sehat dan surplus. Pertahankan performa penjualan serta efisiensi pengeluaran agar usaha terus bertumbuh.";
    } else if (balance < 0) {
      narrativeEl.classList.add("is-negative");
      narrativeEl.textContent = "Perhatian: Kas toko sedang minus. Evaluasi pengeluaran dan tingkatkan pemasukan agar arus kas toko tetap sehat.";
    } else {
      narrativeEl.classList.add("is-neutral");
      narrativeEl.textContent = "Kas toko saat ini impas (Rp0). Tingkatkan transaksi dan jaga pengeluaran agar kas segera surplus.";
    }
  }
  document.getElementById("storeCashIn").textContent = rupiah(cashIn);
  document.getElementById("storeCashOut").textContent = rupiah(cashOut);
}

let financeMethodFilter = "Semua";

function renderFinance() {
  const transactions = readFinanceTransactions();
  const total = transactions.reduce((sum, transaction) => sum + transaction.total, 0);
  const cash = transactions.filter((transaction) => normalizePaymentMethod(transaction.paymentMethod) === "Tunai");
  const qris = transactions.filter((transaction) => normalizePaymentMethod(transaction.paymentMethod) === "QRIS");
  const transfer = transactions.filter((transaction) => normalizePaymentMethod(transaction.paymentMethod) === "Transfer");
  document.getElementById("financeTotal").textContent = rupiah(total);
  document.getElementById("financeTransactionCount").textContent = `${transactions.length} transaksi tercatat`;
  document.getElementById("financeCashTotal").textContent = rupiah(cash.reduce((sum, transaction) => sum + transaction.total, 0));
  document.getElementById("financeCashCount").textContent = `${cash.length} transaksi`;
  const qrisTotalEl = document.getElementById("financeQrisTotal");
  const qrisCountEl = document.getElementById("financeQrisCount");
  if (qrisTotalEl) qrisTotalEl.textContent = rupiah(qris.reduce((sum, transaction) => sum + transaction.total, 0));
  if (qrisCountEl) qrisCountEl.textContent = `${qris.length} transaksi`;
  const transferTotalEl = document.getElementById("financeTransferTotal");
  const transferCountEl = document.getElementById("financeTransferCount");
  if (transferTotalEl) transferTotalEl.textContent = rupiah(transfer.reduce((sum, transaction) => sum + transaction.total, 0));
  if (transferCountEl) transferCountEl.textContent = `${transfer.length} transaksi`;

  const groupsMeta = [
    { key: "Tunai", label: "Tunai", dotClass: "finance-method-dot--cash", items: cash },
    { key: "QRIS", label: "QRIS", dotClass: "finance-method-dot--qris", items: qris },
    { key: "Transfer", label: "Transfer Bank", dotClass: "finance-method-dot--transfer", items: transfer },
  ];
  const visibleGroups = financeMethodFilter === "Semua"
    ? groupsMeta
    : groupsMeta.filter((group) => group.key === financeMethodFilter);
  const groupsBox = document.getElementById("financeActivityGroups");
  if (groupsBox) {
    groupsBox.innerHTML = visibleGroups.map((group) => {
      const subtotal = group.items.reduce((sum, transaction) => sum + transaction.total, 0);
      const rowsHtml = group.items.length
        ? group.items.map((transaction) => {
            const summary = (transaction.items || []).map((item) => `${item.name}${item.qty > 1 ? ` × ${item.qty}` : ""}`).join(", ");
            return `<tr><td><b>${escapeEmployeeHtml(transaction.time)} · ${escapeEmployeeHtml(transaction.id)}</b></td><td><span class="finance-actor-pill">${escapeEmployeeHtml(transaction.employee || "Karyawan")}</span></td><td class="finance-detail-cell">${escapeEmployeeHtml(summary || "Transaksi")}</td><td class="col-right"><b class="finance-incoming">+ ${rupiah(transaction.total)}</b></td></tr>`;
          }).join("")
        : `<tr><td colspan="4" class="finance-empty">Belum ada transaksi ${group.label} hari ini.</td></tr>`;
      return `
        <div class="finance-method-group">
          <div class="finance-method-group__head">
            <div class="finance-method-group__title">
              <span class="finance-method-dot ${group.dotClass}" aria-hidden="true"></span>
              <h3>${group.label}</h3>
              <span class="finance-method-group__count">${group.items.length} transaksi</span>
            </div>
            <strong class="finance-method-group__subtotal">${rupiah(subtotal)}</strong>
          </div>
          <div class="owner-table-scroll">
            <table class="owner-table finance-activity-table">
              <colgroup>
                <col class="col-fin-tx" />
                <col class="col-fin-actor" />
                <col class="col-fin-detail" />
                <col class="col-fin-amount" />
              </colgroup>
              <thead><tr><th>WAKTU &amp; TRANSAKSI</th><th>KASIR</th><th>RINCIAN</th><th class="col-right">MASUK</th></tr></thead>
              <tbody>${rowsHtml}</tbody>
            </table>
          </div>
        </div>`;
    }).join("");
  }

  let qrisImg = "/qris-hafina.svg";
  try { qrisImg = localStorage.getItem("webkasir_qris") || qrisImg; } catch (e) {}
  document.getElementById("financeQrisImage").src = qrisImg;
  let account = null;
  try { account = JSON.parse(localStorage.getItem("webkasir_bank_account") || "null"); } catch (e) {}
  document.getElementById("financeBankBadge").textContent = account?.bank || "BANK";
  document.getElementById("financeAccountNumber").textContent = account?.number || "Belum ditambahkan";
  document.getElementById("financeAccountOwner").textContent = account?.owner ? `a.n. ${account.owner}` : "a.n. Pemilik";
  document.getElementById("financeAccountHint").textContent = account ? "Rekening transfer sudah tersedia untuk pelanggan." : "Rekening ini akan muncul di popup pembayaran.";
  document.getElementById("addAccount").textContent = account ? "Ubah Rekening" : "Tambah Rekening";
  renderOwnerExpenses();
}

function openExpenseForm() {
  renderOwnerModal(`<div class="owner-modal-backdrop" data-owner-close></div><section class="owner-dialog expense-dialog" role="dialog" aria-modal="true" aria-labelledby="expenseTitle"><header class="owner-dialog-heading"><div><h2 id="expenseTitle">Tambah Pengeluaran</h2><p>Catatan pengeluaran operasional toko.</p></div></header><form id="expenseForm"><label class="owner-form-field">Tanggal<input type="date" id="expenseDate" required value="${dateInputKey(window.WebKasirAuth.now())}" /></label><label class="owner-form-field">Catatan pengeluaran<input type="text" id="expenseNote" maxlength="120" required placeholder="Contoh: Beli bahan baku" /></label><label class="owner-form-field">Nominal<div class="owner-price-input"><span>Rp</span><input type="number" id="expenseAmount" min="1" step="1" required placeholder="0" /></div></label><p class="owner-form-error" id="expenseError" role="alert"></p><footer class="owner-dialog-actions"><button type="button" class="owner-outline-btn" data-owner-close>Batal</button><button type="submit" class="owner-primary-btn">Simpan</button></footer></form></section>`);
}

function openQrisPreview(editing = false) {
  const current = document.getElementById("financeQrisImage").src;
  if (!editing) {
    renderOwnerModal(`<div class="owner-modal-backdrop" data-owner-close></div><section class="owner-dialog finance-qris-dialog" role="dialog" aria-modal="true"><header class="owner-dialog-heading"><div><h2>QRIS toko</h2><p>Hafina</p></div></header><img class="finance-qris-large" src="${current}" alt="Kode QRIS toko" /><footer class="owner-dialog-actions"><button type="button" class="owner-primary-btn" data-owner-close>Tutup</button></footer></section>`);
    return;
  }
  renderOwnerModal(`<div class="owner-modal-backdrop" data-owner-close></div><section class="owner-dialog finance-qris-dialog" role="dialog" aria-modal="true"><header class="owner-dialog-heading"><div><h2>Ganti QRIS</h2><p>Pratinjau gambar yang akan digunakan pada pembayaran.</p></div></header><button class="finance-qris-drop" type="button" data-owner-action="browse-qris"><img id="qrisDraftPreview" src="${current}" alt="Pratinjau QRIS" /><span><b>Pilih gambar QRIS</b><small>Unggah gambar QRIS toko (PNG/JPG, maksimal 5 MB)</small></span></button><input id="qrisFileInput" type="file" accept="image/png,image/jpeg" hidden /><p class="owner-form-error" id="qrisError" role="alert"></p><footer class="owner-dialog-actions"><button type="button" class="owner-outline-btn" data-owner-close>Batal</button><button type="button" class="owner-primary-btn" data-owner-action="save-qris">Simpan</button></footer></section>`);
  qrisDraft = null;
}

function openAccountForm() {
  let account = {};
  try { account = JSON.parse(localStorage.getItem("webkasir_bank_account") || "{}") || {}; } catch (e) {}
  renderOwnerModal(`<div class="owner-modal-backdrop" data-owner-close></div><section class="owner-dialog finance-account-dialog" role="dialog" aria-modal="true"><header class="owner-dialog-heading"><div><h2>${account.bank ? "Ubah rekening" : "Tambah rekening"}</h2><p>Masukkan informasi rekening untuk pembayaran transfer.</p></div></header><form id="bankAccountForm"><label class="owner-form-field">Pilih bank<select id="accountBank" required><option value="">Pilih bank</option>${["BCA", "BRI", "BNI", "Mandiri", "BSI", "CIMB Niaga"].map((bank) => `<option ${account.bank === bank ? "selected" : ""}>${bank}</option>`).join("")}</select></label><label class="owner-form-field">Nomor rekening<input id="accountNumber" inputmode="numeric" required maxlength="30" placeholder="Masukkan nomor rekening" value="${account.number || ""}" /></label><label class="owner-form-field">Atas nama rekening<input id="accountOwner" required maxlength="70" placeholder="Masukkan nama pemilik rekening" value="${account.owner || ""}" /></label><p class="owner-form-error" id="accountError" role="alert"></p><footer class="owner-dialog-actions"><button type="button" class="owner-outline-btn" data-owner-close>Batal</button><button type="submit" class="owner-primary-btn">Simpan</button></footer></form></section>`);
}

function renderOwnerModal(content) {
  const modal = document.getElementById("ownerModal");
  modal.innerHTML = content;
  modal.classList.add("is-open");
  modal.setAttribute("aria-hidden", "false");
  document.body.classList.add("owner-modal-open");
}

function closeOwnerModal() {
  const modal = document.getElementById("ownerModal");
  modal.classList.remove("is-open");
  modal.setAttribute("aria-hidden", "true");
  modal.innerHTML = "";
  document.body.classList.remove("owner-modal-open");
  cropState = null;
}

function updateStockModalPreview(productId) {
  const form = document.getElementById("ownerProductStockForm");
  const input = document.getElementById("editStockInput");
  const previewEl = document.getElementById("stockDeductPreview");
  const submitBtn = document.getElementById("saveStockSubmitBtn");
  const errEl = document.getElementById("editStockError");
  if (!form || !input || !previewEl) return;

  const product = loadProducts().find((item) => String(item.id) === String(productId));
  if (!product) return;
  const currentStock = Number.isFinite(Number(product.stock)) ? Math.max(0, Number(product.stock)) : 0;
  const unit = product.unit || (product.category === "Minuman" ? "gelas" : "porsi");
  const cap = getKitchenCapacityForProduct(product);
  const rawVal = Number(input.value);
  const val = Number.isFinite(rawVal) ? rawVal : currentStock;
  const delta = val - currentStock;

  if (errEl) errEl.textContent = "";
  if (submitBtn) submitBtn.disabled = false;

  if (delta < 0) {
    previewEl.hidden = false;
    previewEl.classList.add("is-error");
    previewEl.innerHTML = `<b>Tidak boleh dikurangi!</b><span>Stok tidak boleh dikurangi dari stok saat ini (<strong>${currentStock} ${escapeEmployeeHtml(unit)}</strong>). Stok produk hanya berkurang melalui penjualan kasir.</span>`;
    if (submitBtn) submitBtn.disabled = true;
    return;
  }

  if (!cap || delta === 0) {
    previewEl.hidden = true;
    previewEl.innerHTML = "";
    previewEl.classList.remove("is-error");
    return;
  }

  if (delta > cap.max_portions) {
    previewEl.hidden = false;
    previewEl.classList.add("is-error");
    const lim = cap.limiting_ingredient;
    previewEl.innerHTML = `<b>Melebihi bahan dapur!</b><span>Maksimal tambah <strong>+${cap.max_portions} ${escapeEmployeeHtml(unit)}</strong> (terbatas oleh ${escapeEmployeeHtml(lim?.nama || "bahan pokok")}).</span>`;
    if (submitBtn) submitBtn.disabled = true;
    return;
  }

  const itemsHtml = (cap.recipe || []).map((r) => {
    const used = Number(r.takaran) * delta;
    return `<li><span>${escapeEmployeeHtml(r.nama)}</span><b>−${formatKitchenQty(used)} ${escapeEmployeeHtml(r.satuan)}</b></li>`;
  }).join("");
  previewEl.hidden = false;
  previewEl.classList.remove("is-error");
  previewEl.innerHTML = `<b>Bahan baku yang akan berkurang (+${delta} ${escapeEmployeeHtml(unit)}):</b><ul>${itemsHtml}</ul>`;
}

function openProductStockModal(productId) {
  const product = loadProducts().find((item) => String(item.id) === String(productId));
  if (!product) return;
  const currentStock = Number.isFinite(Number(product.stock)) ? Math.max(0, Number(product.stock)) : 0;
  const unit = product.unit || (product.category === "Minuman" ? "gelas" : "porsi");
  const cap = getKitchenCapacityForProduct(product);
  const maxAllowed = cap ? currentStock + Math.max(0, Number(cap.max_portions) || 0) : null;
  const summaryCards = cap
    ? `<div class="stock-modal-summary">
         <div><small>Stok kue di etalase</small><b>${currentStock} ${escapeEmployeeHtml(unit)}</b></div>
         <div><small>Maksimal bisa dibuat lagi</small><b>+${cap.max_portions} ${escapeEmployeeHtml(unit)}</b></div>
       </div>
       ${cap.limiting_ingredient ? `<p class="stock-modal-limit">Bahan pembatas saat ini: <b>${escapeEmployeeHtml(cap.limiting_ingredient.nama)}</b> (sisa ${formatKitchenQty(cap.limiting_ingredient.stok_saat_ini)} ${escapeEmployeeHtml(cap.limiting_ingredient.satuan)}).</p>` : ""}`
    : `<div class="stock-modal-summary">
         <div><small>Stok di etalase</small><b>${currentStock} ${escapeEmployeeHtml(unit)}</b></div>
         <div><small>Bahan dapur</small><b>Diatur manual</b></div>
       </div>`;
  const quickButtons = `
    <div class="stock-quick-btns">
      <button type="button" data-stock-add="1" ${cap && cap.max_portions < 1 ? "disabled" : ""}>+1</button>
      <button type="button" data-stock-add="5" ${cap && cap.max_portions < 5 ? "disabled" : ""}>+5</button>
      <button type="button" data-stock-add="10" ${cap && cap.max_portions < 10 ? "disabled" : ""}>+10</button>
      ${cap ? `<button type="button" class="is-accent" data-stock-set="${maxAllowed}" ${cap.max_portions <= 0 ? "disabled" : ""}>Maks (+${cap.max_portions})</button>` : ""}
    </div>`;
  const recipeDetails = cap?.recipe?.length
    ? `<details class="stock-recipe-details">
         <summary>Lihat takaran bahan per 1 ${escapeEmployeeHtml(unit)} (${cap.recipe.length} bahan)</summary>
         <ul>${cap.recipe.map((r) => `<li><span>${escapeEmployeeHtml(r.nama)}</span><b>${formatKitchenQty(r.takaran)} ${escapeEmployeeHtml(r.satuan)} · sisa ${formatKitchenQty(r.stok_saat_ini)}</b></li>`).join("")}</ul>
       </details>`
    : "";
  renderOwnerModal(`
    <div class="owner-modal-backdrop" data-owner-close></div>
    <section class="owner-dialog stock-dialog" role="dialog" aria-modal="true" aria-labelledby="editStockTitle">
      <header class="owner-dialog-heading">
        <div>
          <h2 id="editStockTitle">Atur / Produksi Stok Produk</h2>
          <p>${escapeEmployeeHtml(product.name)} · Stok langsung diperbarui di kasir Karyawan.</p>
        </div>
      </header>
      ${summaryCards}
      <form id="ownerProductStockForm" data-stock-product-id="${escapeEmployeeHtml(product.id)}" data-current-stock="${currentStock}" data-max-stock="${maxAllowed === null ? "" : maxAllowed}">
        <span class="stock-quick-label">Tambah cepat</span>
        ${quickButtons}
        <label class="owner-form-field">Stok kue tersedia (${escapeEmployeeHtml(unit)})${maxAllowed !== null ? ` · min ${currentStock}, maks ${maxAllowed}` : ` · min ${currentStock}`}
          <input type="number" id="editStockInput" min="${currentStock}" ${maxAllowed !== null ? `max="${maxAllowed}"` : ""} step="1" required value="${currentStock}" />
        </label>
        <div class="stock-deduct-preview" id="stockDeductPreview" hidden></div>
        <p class="stock-modal-hint">Hanya bisa menambah stok (produksi baru). Penambahan otomatis memotong bahan baku sesuai resep; stok produk hanya berkurang dari penjualan kasir.</p>
        ${recipeDetails}
        <p class="owner-form-error" id="editStockError" role="alert"></p>
        <footer class="owner-dialog-actions">
          <button type="button" class="owner-outline-btn" data-owner-close>Batal</button>
          <button type="submit" class="owner-primary-btn" id="saveStockSubmitBtn">Simpan stok</button>
        </footer>
      </form>
    </section>`);
  updateStockModalPreview(product.id);
  setTimeout(() => document.getElementById("editStockInput")?.select(), 60);
}

async function openIngredientsRestockModal() {
  if (!kitchenInventoryState.loaded) await loadKitchenInventory({ rerender: false });
  const items = kitchenInventoryState.items;
  const rowsHtml = items.length ? items.map((it) => {
    const isLow = it.status === "menipis";
    const pack = Number(it.ukuran_kemasan) || 1;
    return `
      <div class="ingredient-restock-row ${isLow ? "is-low" : ""}">
        <div class="ingredient-restock-info">
          <b>${escapeEmployeeHtml(it.nama)}</b>
          <small>Sisa: <strong>${formatKitchenQty(it.stok_saat_ini)} ${escapeEmployeeHtml(it.satuan)}</strong> · Minimal ${formatKitchenQty(it.stok_minimum)} ${escapeEmployeeHtml(it.satuan)}</small>
        </div>
        <span class="ingredient-status-pill ${isLow ? "is-low" : "is-ok"}">${isLow ? "Menipis" : "Aman"}</span>
        <div class="ingredient-restock-controls">
          <button type="button" class="owner-outline-btn ingredient-pack-btn" data-restock-ing="${escapeEmployeeHtml(it.ingredient_id)}" data-restock-qty="${pack}">+${formatKitchenQty(pack)} ${escapeEmployeeHtml(it.satuan)}</button>
          <input type="number" min="0.1" step="any" class="ingredient-custom-input" id="ingAdd-${escapeEmployeeHtml(it.ingredient_id)}" placeholder="Jumlah" aria-label="Jumlah restok ${escapeEmployeeHtml(it.nama)}" />
          <button type="button" class="owner-primary-btn ingredient-add-btn" data-restock-ing-custom="${escapeEmployeeHtml(it.ingredient_id)}">Tambah</button>
          <button type="button" class="ingredient-deduct-btn" data-deduct-ing-open="${escapeEmployeeHtml(it.ingredient_id)}" title="Kurangi bahan rusak / kecelakaan kerja">− Rusak</button>
        </div>
      </div>`;
  }).join("") : `<div class="product-empty-state">Data bahan dapur belum tersedia. Pastikan layanan AI sedang berjalan.</div>`;

  renderOwnerModal(`
    <div class="owner-modal-backdrop" data-owner-close></div>
    <section class="owner-dialog ingredient-dialog" role="dialog" aria-modal="true" aria-labelledby="ingredientsModalTitle">
      <header class="owner-dialog-heading">
        <div>
          <h2 id="ingredientsModalTitle">Kelola &amp; Restok Bahan Baku Dapur</h2>
          <p>Tambah stok saat belanja masuk, atau gunakan <b>− Rusak</b> untuk mencatat bahan rusak/tumpah karena kecelakaan kerja sebelum digunakan.</p>
        </div>
      </header>
      <div class="ingredient-restock-list">${rowsHtml}</div>
      <footer class="owner-dialog-actions">
        <button type="button" class="owner-primary-btn" data-owner-close>Selesai</button>
      </footer>
    </section>`);
}

function openIngredientDeductModal(ingredientId, prefillQty = "") {
  const ing = kitchenInventoryState.items.find((it) => it.ingredient_id === ingredientId);
  if (!ing) return showToast("Bahan baku tidak ditemukan.");
  const maxStock = Math.max(0, Number(ing.stok_saat_ini) || 0);
  renderOwnerModal(`
    <div class="owner-modal-backdrop" data-owner-close></div>
    <section class="owner-dialog stock-dialog" role="dialog" aria-modal="true" aria-labelledby="deductIngTitle">
      <header class="owner-dialog-heading">
        <div>
          <h2 id="deductIngTitle">Catat Bahan Rusak / Berkurang</h2>
          <p>${escapeEmployeeHtml(ing.nama)} · Sisa stok saat ini: <b>${formatKitchenQty(maxStock)} ${escapeEmployeeHtml(ing.satuan)}</b></p>
        </div>
      </header>
      <form id="ingredientDeductForm" data-deduct-ing-id="${escapeEmployeeHtml(ing.ingredient_id)}" data-max-qty="${maxStock}">
        <label class="owner-form-field">Jumlah dikurangi (${escapeEmployeeHtml(ing.satuan)}) · maks ${formatKitchenQty(maxStock)}
          <input type="number" id="deductIngQty" min="0.01" max="${maxStock}" step="any" required placeholder="Contoh: 0.5" value="${escapeEmployeeHtml(String(prefillQty || ""))}" />
        </label>
        <span class="stock-quick-label">Pilih alasan cepat</span>
        <div class="deduct-reason-chips">
          <button type="button" data-deduct-reason="Tumpah / jatuh di dapur">Tumpah / jatuh</button>
          <button type="button" data-deduct-reason="Basi / kualitas rusak">Basi / rusak</button>
          <button type="button" data-deduct-reason="Kecelakaan kerja">Kecelakaan kerja</button>
        </div>
        <label class="owner-form-field">Alasan pengurangan
          <input type="text" id="deductIngReason" required maxlength="240" placeholder="Jelaskan singkat penyebab bahan berkurang..." value="Kecelakaan kerja / bahan rusak" />
        </label>
        <p class="owner-form-error" id="deductIngError" role="alert"></p>
        <footer class="owner-dialog-actions">
          <button type="button" class="owner-outline-btn" data-owner-action="back-to-ingredients">Kembali</button>
          <button type="submit" class="owner-danger-btn" id="deductIngSubmitBtn">Catat pengurangan</button>
        </footer>
      </form>
    </section>`);
  setTimeout(() => document.getElementById("deductIngQty")?.focus(), 60);
}

async function handleIngredientRestock(ingredientId, addQty, buttonEl) {
  const qty = Number(addQty);
  if (!Number.isFinite(qty) || qty <= 0) {
    return showToast("Masukkan jumlah bahan yang ingin ditambahkan (lebih dari 0).");
  }
  if (buttonEl) buttonEl.disabled = true;
  try {
    const res = await window.WebKasirSync.request(`/ai-api/api/ingredients/${encodeURIComponent(ingredientId)}/restock`, {
      method: "POST",
      body: { add_qty: qty },
      timeoutMs: 15000,
    });
    const items = Array.isArray(res?.inventory?.items) ? res.inventory.items : [];
    const caps = Array.isArray(res?.menu_capacities) ? res.menu_capacities : [];
    const map = new Map();
    for (const c of caps) map.set(String(c.nama || "").trim().toLowerCase(), c);
    kitchenInventoryState = { items, capacitiesByName: map, loaded: true, loading: false };
    await window.WebKasirSync.refresh();
    renderOwnerProducts();
    renderLowStock();
    const ing = res?.ingredient;
    const grown = Array.isArray(res?.affected_menus) ? res.affected_menus.filter((m) => m.added_portions > 0) : [];
    const extra = grown.length ? ` Kapasitas buat naik: ${grown.map((m) => `${m.nama} (+${m.added_portions})`).join(", ")}.` : "";
    showToast(`${ing?.nama || "Bahan"} +${formatKitchenQty(qty)} ${ing?.satuan || ""} ditambahkan.${extra}`);
    await openIngredientsRestockModal();
  } catch (err) {
    showToast(err.message || "Gagal menambah stok bahan baku.");
    if (buttonEl) buttonEl.disabled = false;
  }
}

function emptyRecipeRow() {
  return {
    mode: "existing",
    ingredientId: "",
    qty: "",
    newName: "",
    newUnit: "kg",
    newStock: 0,
    newMinStock: 2,
    newPackSize: 1,
    newPrice: 15000,
  };
}

function renderRecipeRowsHtml() {
  const rows = Array.isArray(productDraft.recipe) && productDraft.recipe.length ? productDraft.recipe : [emptyRecipeRow()];
  productDraft.recipe = rows;
  const ingredients = kitchenInventoryState.items || [];
  return rows.map((row, idx) => {
    const isNew = row.mode === "new";
    const selectedIng = !isNew ? ingredients.find((it) => it.ingredient_id === row.ingredientId) : null;
    const unitLabel = isNew ? (row.newUnit || "unit") : (selectedIng?.satuan || "unit");
    const optionsHtml = [
      `<option value="">Pilih bahan baku...</option>`,
      ...ingredients.map((it) => `<option value="${escapeEmployeeHtml(it.ingredient_id)}" ${!isNew && row.ingredientId === it.ingredient_id ? "selected" : ""}>${escapeEmployeeHtml(it.nama)} (sisa ${formatKitchenQty(it.stok_saat_ini)} ${escapeEmployeeHtml(it.satuan)})</option>`),
      `<option value="__new__" ${isNew ? "selected" : ""}>＋ Buat bahan baku baru</option>`,
    ].join("");
    const newBoxHtml = isNew
      ? `<div class="recipe-new-box">
           <label class="recipe-new-name">Nama bahan baku baru
             <input type="text" data-recipe-field="newName" data-recipe-idx="${idx}" placeholder="Contoh: Keju Cheddar" value="${escapeEmployeeHtml(row.newName || "")}" />
           </label>
           <label>Satuan
             <select data-recipe-field="newUnit" data-recipe-idx="${idx}">
               ${["kg", "gram", "liter", "ml", "butir", "pcs", "sisir", "bungkus"].map((u) => `<option value="${u}" ${row.newUnit === u ? "selected" : ""}>${u}</option>`).join("")}
             </select>
           </label>
           <label>Stok awal dapur
             <input type="number" min="0" step="any" data-recipe-field="newStock" data-recipe-idx="${idx}" value="${row.newStock ?? 0}" />
           </label>
           <label>Batas minimum
             <input type="number" min="0" step="any" data-recipe-field="newMinStock" data-recipe-idx="${idx}" value="${row.newMinStock ?? 2}" />
           </label>
           <label>Ukuran kemasan
             <input type="number" min="0.1" step="any" data-recipe-field="newPackSize" data-recipe-idx="${idx}" value="${row.newPackSize ?? 1}" />
           </label>
           <label>Harga / satuan (Rp)
             <input type="number" min="0" step="100" data-recipe-field="newPrice" data-recipe-idx="${idx}" value="${row.newPrice ?? 15000}" />
           </label>
         </div>`
      : "";
    return `
      <div class="recipe-row" data-recipe-row="${idx}">
        <div class="recipe-row__main">
          <select data-recipe-field="ingredientSelect" data-recipe-idx="${idx}" aria-label="Pilih bahan resep ${idx + 1}">${optionsHtml}</select>
          <input type="number" min="0.001" step="any" placeholder="Takaran" data-recipe-field="qty" data-recipe-idx="${idx}" value="${escapeEmployeeHtml(String(row.qty ?? ""))}" aria-label="Takaran per porsi ${idx + 1}" />
          <span class="recipe-row__unit">${escapeEmployeeHtml(unitLabel)}</span>
          <button type="button" class="recipe-row__remove" data-recipe-remove="${idx}" title="Hapus bahan ini" ${rows.length <= 1 ? "disabled" : ""}>×</button>
        </div>
        ${newBoxHtml}
      </div>`;
  }).join("");
}

function renderProductForm() {
  const imagePanel = productDraft.photo
    ? `<button class="product-photo-preview" type="button" data-owner-action="recrop"><img src="${productDraft.photo}" alt="Pratinjau foto produk" /><span><b>${productDraft.photoName || "Foto produk"}</b><small>Tekan untuk pratinjau</small></span></button>`
    : `<div class="product-photo-empty"><span class="photo-placeholder">▧</span><span><b>Pilih foto produk</b><small>PNG atau JPG, maksimal 5 MB · Wajib diisi</small></span><button type="button" class="owner-outline-btn" data-owner-action="browse">Pilih foto</button></div>`;
  renderOwnerModal(`
    <div class="owner-modal-backdrop" data-owner-close></div>
    <section class="owner-dialog product-dialog" role="dialog" aria-modal="true" aria-labelledby="productDialogTitle">
      <header class="owner-dialog-heading"><div><h2 id="productDialogTitle">Tambah produk</h2><p>Lengkapi informasi menu beserta takaran resep bahan bakunya.</p></div></header>
      <form id="productForm" novalidate>
        <label class="owner-form-field">Nama produk<input id="draftName" required maxlength="60" placeholder="Contoh: Bolu Kemojo" value="${escapeEmployeeHtml(productDraft.name || "")}" /></label>
        <div class="owner-form-grid"><label class="owner-form-field">Kategori<select id="draftCategory" required><option value="">Pilih kategori</option>${["Makanan", "Minuman", "Tambahan"].map((category) => `<option ${productDraft.category === category ? "selected" : ""}>${category}</option>`).join("")}</select></label><label class="owner-form-field">Harga<div class="owner-price-input"><span>Rp</span><input id="draftPrice" type="number" min="1" required placeholder="0" value="${productDraft.price || ""}" /></div></label></div>
        <label class="owner-form-field">Stok awal (akan memotong bahan resep sesuai jumlah)<input id="draftStock" type="number" min="0" step="1" required value="${productDraft.stock ?? 0}" /></label>
        <label class="owner-form-field">Deskripsi<textarea id="draftDescription" rows="2" maxlength="120" placeholder="Tulis keterangan produk...">${escapeEmployeeHtml(productDraft.description || "")}</textarea></label>
        <section class="product-recipe-section">
          <div class="product-recipe-head">
            <div>
              <h3>Resep Bahan Baku (per 1 porsi)</h3>
              <p>Pilih bahan baku yang tersedia atau pilih <b>＋ Buat bahan baku baru</b> jika belum terdaftar.</p>
            </div>
          </div>
          <div class="recipe-rows" id="productRecipeRows">${renderRecipeRowsHtml()}</div>
          <button type="button" class="owner-outline-btn recipe-add-btn" data-owner-action="add-recipe-row">＋ Tambah bahan resep</button>
        </section>
        <div class="owner-form-field">Foto produk${imagePanel}<input id="productPhotoInput" type="file" accept="image/png,image/jpeg" hidden /><p class="owner-form-error" id="productFormError" role="alert"></p></div>
        <footer class="owner-dialog-actions"><button type="button" class="owner-outline-btn" data-owner-close>Batal</button><button type="submit" class="owner-primary-btn" id="saveNewProductBtn">Simpan produk</button></footer>
      </form>
    </section>`);
}

function renderCropDialog() {
  renderOwnerModal(`
    <div class="owner-modal-backdrop"></div>
    <section class="owner-dialog crop-dialog" role="dialog" aria-modal="true" aria-labelledby="cropTitle">
      <header class="owner-dialog-heading"><div><h2 id="cropTitle">Pratinjau &amp; potong foto</h2><p>Sesuaikan bagian foto yang akan digunakan pada menu.</p></div></header>
      <div class="crop-stage" id="cropStage"><img id="cropImage" alt="Area potong foto" draggable="false" /></div>
      <label class="crop-zoom">Perbesar foto<input id="cropZoom" type="range" min="1" max="2.5" step="0.05" value="1" /></label>
      <p class="crop-hint">Area bingkai menunjukkan bagian foto yang digunakan.</p>
      <footer class="owner-dialog-actions"><button type="button" class="owner-outline-btn" data-owner-action="cancel-crop">Batal</button><button type="button" class="owner-primary-btn" data-owner-action="use-crop">Gunakan foto</button></footer>
    </section>`);
  const image = document.getElementById("cropImage");
  image.onload = initializeCrop;
  image.src = cropState.src;
}

function initializeCrop() {
  const stage = document.getElementById("cropStage");
  const bounds = stage.getBoundingClientRect();
  cropState.stageWidth = Math.round(bounds.width || stage.clientWidth || 480);
  cropState.stageHeight = Math.round(bounds.height || stage.clientHeight || 310);
  if (!cropState.naturalWidth || !cropState.naturalHeight) {
    showToast("Foto tidak dapat dibaca. Pilih gambar PNG atau JPG lain.");
    return;
  }
  cropState.baseScale = Math.min(cropState.stageWidth / cropState.naturalWidth, cropState.stageHeight / cropState.naturalHeight);
  cropState.zoom = 1;
  cropState.offsetX = 0;
  cropState.offsetY = 0;
  layoutCropImage();
}

function layoutCropImage() {
  if (!cropState || !document.getElementById("cropImage")) return;
  const img = document.getElementById("cropImage");
  const scale = cropState.baseScale * cropState.zoom;
  cropState.scale = scale;
  cropState.renderedWidth = cropState.naturalWidth * scale;
  cropState.renderedHeight = cropState.naturalHeight * scale;
  const minX = cropState.stageWidth - cropState.renderedWidth;
  const minY = cropState.stageHeight - cropState.renderedHeight;
  cropState.offsetX = Math.min(0, Math.max(minX, cropState.offsetX));
  cropState.offsetY = Math.min(0, Math.max(minY, cropState.offsetY));
  cropState.left = (cropState.stageWidth - cropState.renderedWidth) / 2 + cropState.offsetX;
  cropState.top = (cropState.stageHeight - cropState.renderedHeight) / 2 + cropState.offsetY;
  img.style.width = `${cropState.renderedWidth}px`;
  img.style.height = `${cropState.renderedHeight}px`;
  img.style.left = `${cropState.left}px`;
  img.style.top = `${cropState.top}px`;
}

function useCroppedPhoto() {
  if (!cropState?.image || !cropState.naturalWidth || !cropState.naturalHeight) {
    showToast("Foto belum selesai dimuat. Pilih atau buka ulang fotonya.");
    return;
  }
  const stage = document.getElementById("cropStage");
  const bounds = stage?.getBoundingClientRect();
  cropState.stageWidth = Math.max(1, Math.round(cropState.stageWidth || bounds?.width || 480));
  cropState.stageHeight = Math.max(1, Math.round(cropState.stageHeight || bounds?.height || 310));
  if (!Number.isFinite(cropState.scale) || cropState.scale <= 0) {
    cropState.baseScale = Math.min(cropState.stageWidth / cropState.naturalWidth, cropState.stageHeight / cropState.naturalHeight);
    cropState.zoom = Number(cropState.zoom) || 1;
    layoutCropImage();
  }
  const canvas = document.createElement("canvas");
  canvas.width = 640;
  canvas.height = Math.max(1, Math.round(640 * cropState.stageHeight / cropState.stageWidth));
  const ctx = canvas.getContext("2d");
  if (!ctx) {
    if (isValidProductPhoto(cropState.src)) {
      productDraft.photo = cropState.src;
      productDraft.photoName = cropState.fileName;
      renderProductForm();
    } else {
      showToast("Foto tidak dapat diproses oleh browser ini.");
    }
    return;
  }
  ctx.fillStyle = "#fffdf9";
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  const outputScale = canvas.width / cropState.stageWidth;
  try {
    ctx.drawImage(
      cropState.image,
      cropState.left * outputScale,
      cropState.top * outputScale,
      cropState.renderedWidth * outputScale,
      cropState.renderedHeight * outputScale,
    );
  } catch (error) {
    if (isValidProductPhoto(cropState.src)) {
      productDraft.photo = cropState.src;
      productDraft.photoName = cropState.fileName;
      renderProductForm();
    } else {
      showToast("Foto tidak dapat dipotong. Pilih gambar lain lalu coba lagi.");
    }
    return;
  }
  const photo = canvas.toDataURL("image/jpeg", .86);
  if (!isValidProductPhoto(photo)) {
    showToast("Foto gagal diproses. Pilih gambar lain lalu coba kembali.");
    return;
  }
  productDraft.photo = photo;
  productDraft.photoName = cropState.fileName;
  renderProductForm();
}

function openCrop(src, image, fileName) {
  cropState = { src, image, naturalWidth: image.naturalWidth, naturalHeight: image.naturalHeight, fileName };
  renderCropDialog();
}

async function openProductForm() {
  if (!kitchenInventoryState.loaded) await loadKitchenInventory({ rerender: false });
  productDraft = { name: "", category: "", price: "", stock: 0, description: "", photo: "", photoName: "", recipe: [emptyRecipeRow()] };
  renderProductForm();
}

async function saveNewProduct() {
  const error = document.getElementById("productFormError");
  const submitBtn = document.getElementById("saveNewProductBtn");
  const stockValue = Number(productDraft.stock);
  if (!productDraft.name.trim()) { error.textContent = "Nama produk wajib diisi."; return; }
  if (!productDraft.category) { error.textContent = "Pilih kategori produk."; return; }
  if (!(Number(productDraft.price) > 0)) { error.textContent = "Masukkan harga produk yang valid."; return; }
  if (!Number.isInteger(stockValue) || stockValue < 0) { error.textContent = "Masukkan stok awal berupa angka bulat (minimal 0)."; return; }
  if (!isValidProductPhoto(productDraft.photo)) { error.textContent = "Pilih foto produk dan pastikan pratinjau gambar berhasil dibuat."; return; }

  const recipePayload = [];
  for (let i = 0; i < (productDraft.recipe || []).length; i += 1) {
    const r = productDraft.recipe[i];
    const qty = Number(r.qty);
    if (!Number.isFinite(qty) || qty <= 0) {
      error.textContent = `Masukkan takaran valid (> 0) pada bahan resep baris ${i + 1}.`;
      return;
    }
    if (r.mode === "new") {
      if (!String(r.newName || "").trim()) {
        error.textContent = `Nama bahan baku baru wajib diisi pada baris ${i + 1}.`;
        return;
      }
      recipePayload.push({
        name: String(r.newName).trim(),
        qty_per_portion: qty,
        unit: r.newUnit || "kg",
        initial_stock: Math.max(0, Number(r.newStock) || 0),
        min_stock: Math.max(0, Number(r.newMinStock) || 0),
        pack_size: Math.max(0.1, Number(r.newPackSize) || 1),
        unit_price: Math.max(0, Math.round(Number(r.newPrice) || 0)),
      });
    } else {
      if (!r.ingredientId) {
        error.textContent = `Pilih bahan baku pada baris resep ${i + 1}.`;
        return;
      }
      recipePayload.push({
        ingredient_id: r.ingredientId,
        qty_per_portion: qty,
      });
    }
  }
  if (!recipePayload.length) {
    error.textContent = "Tambahkan minimal 1 bahan baku pada resep produk.";
    return;
  }

  if (submitBtn) submitBtn.disabled = true;
  error.textContent = "";
  try {
    const res = await window.WebKasirSync.createProduct({
      name: productDraft.name.trim(),
      category: productDraft.category,
      price: Number(productDraft.price),
      stock: stockValue,
      description: productDraft.description.trim(),
      photo: productDraft.photo,
      recipe: recipePayload,
    });
    if (Array.isArray(res?.inventory?.items) && Array.isArray(res?.menu_capacities)) {
      const map = new Map();
      for (const c of res.menu_capacities) map.set(String(c.nama || "").trim().toLowerCase(), c);
      kitchenInventoryState = { items: res.inventory.items, capacitiesByName: map, loaded: true, loading: false };
    }
    closeOwnerModal();
    renderOwnerProducts();
    renderLowStock();
    const createdIngs = Array.isArray(res?.created_ingredients) ? res.created_ingredients : [];
    const extra = createdIngs.length ? ` Bahan baru dibuat: ${createdIngs.map((it) => it.nama).join(", ")}.` : "";
    showToast(`Produk ${res?.product?.name || productDraft.name.trim()} & resep berhasil disimpan.${extra}`);
  } catch (err) {
    error.textContent = err.message || "Gagal menyimpan produk dan resep.";
    if (submitBtn) submitBtn.disabled = false;
  }
}

document.getElementById("historyFrom").value = dateInputKey(new Date(window.WebKasirAuth.now().getTime() - 6 * 86400000));
document.getElementById("historyTo").value = dateInputKey(window.WebKasirAuth.now());
document.getElementById("historyFrom").addEventListener("change", renderOwnerHistory);
document.getElementById("historyTo").addEventListener("change", renderOwnerHistory);
function createCrc32Table() {
  const table = new Uint32Array(256);
  for (let i = 0; i < 256; i += 1) {
    let c = i;
    for (let k = 0; k < 8; k += 1) c = (c & 1) ? (0xedb88320 ^ (c >>> 1)) : (c >>> 1);
    table[i] = c >>> 0;
  }
  return table;
}

const CRC32_TABLE = createCrc32Table();

function crc32(bytes) {
  let c = 0xffffffff;
  for (let i = 0; i < bytes.length; i += 1) c = CRC32_TABLE[(c ^ bytes[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

function buildStoredZip(files) {
  const enc = new TextEncoder();
  const localParts = [];
  const centralParts = [];
  let offset = 0;

  for (const file of files) {
    const nameBytes = enc.encode(file.name);
    const data = file.data instanceof Uint8Array ? file.data : enc.encode(file.data);
    const checksum = crc32(data);

    const local = new Uint8Array(30 + nameBytes.length);
    const lv = new DataView(local.buffer);
    lv.setUint32(0, 0x04034b50, true);
    lv.setUint16(4, 20, true);
    lv.setUint16(6, 0x0800, true);
    lv.setUint16(8, 0, true);
    lv.setUint16(10, 0, true);
    lv.setUint16(12, 0x21, true);
    lv.setUint32(14, checksum, true);
    lv.setUint32(18, data.length, true);
    lv.setUint32(22, data.length, true);
    lv.setUint16(26, nameBytes.length, true);
    lv.setUint16(28, 0, true);
    local.set(nameBytes, 30);

    localParts.push(local, data);

    const central = new Uint8Array(46 + nameBytes.length);
    const cv = new DataView(central.buffer);
    cv.setUint32(0, 0x02014b50, true);
    cv.setUint16(4, 20, true);
    cv.setUint16(6, 20, true);
    cv.setUint16(8, 0x0800, true);
    cv.setUint16(10, 0, true);
    cv.setUint16(12, 0, true);
    cv.setUint16(14, 0x21, true);
    cv.setUint32(16, checksum, true);
    cv.setUint32(20, data.length, true);
    cv.setUint32(24, data.length, true);
    cv.setUint16(28, nameBytes.length, true);
    cv.setUint16(30, 0, true);
    cv.setUint16(32, 0, true);
    cv.setUint16(34, 0, true);
    cv.setUint16(36, 0, true);
    cv.setUint32(38, 0, true);
    cv.setUint32(42, offset, true);
    central.set(nameBytes, 46);

    centralParts.push(central);
    offset += local.length + data.length;
  }

  const centralSize = centralParts.reduce((sum, part) => sum + part.length, 0);
  const end = new Uint8Array(22);
  const ev = new DataView(end.buffer);
  ev.setUint32(0, 0x06054b50, true);
  ev.setUint16(4, 0, true);
  ev.setUint16(6, 0, true);
  ev.setUint16(8, files.length, true);
  ev.setUint16(10, files.length, true);
  ev.setUint32(12, centralSize, true);
  ev.setUint32(16, offset, true);
  ev.setUint16(20, 0, true);

  const totalSize = offset + centralSize + end.length;
  const out = new Uint8Array(totalSize);
  let pos = 0;
  for (const part of [...localParts, ...centralParts, end]) {
    out.set(part, pos);
    pos += part.length;
  }
  return out;
}

function xmlEsc(value) {
  return String(value ?? "")
    .replace(/[\x00-\x08\x0B\x0C\x0E-\x1F]/g, "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}

function colLetter(index1Based) {
  let n = index1Based;
  let s = "";
  while (n > 0) {
    const r = (n - 1) % 26;
    s = String.fromCharCode(65 + r) + s;
    n = Math.floor((n - 1) / 26);
  }
  return s;
}

function buildStyledXlsx({ sheetName, colWidths, rows, merges = [] }) {
  const contentTypesXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
  <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
  <Default Extension="xml" ContentType="application/xml"/>
  <Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>
  <Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>
  <Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>
</Types>`;

  const rootRelsXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/>
</Relationships>`;

  const workbookXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">
  <sheets>
    <sheet name="${xmlEsc(sheetName)}" sheetId="1" r:id="rId1"/>
  </sheets>
</workbook>`;

  const workbookRelsXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/>
  <Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>
</Relationships>`;

  const stylesXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">
  <numFmts count="2">
    <numFmt numFmtId="164" formatCode="&quot;Rp &quot;#,##0"/>
    <numFmt numFmtId="165" formatCode="#,##0"/>
  </numFmts>
  <fonts count="4">
    <font><sz val="11"/><color rgb="FF1A1614"/><name val="Calibri"/></font>
    <font><b/><sz val="14"/><color rgb="FFFFFFFF"/><name val="Calibri"/></font>
    <font><b/><sz val="11"/><color rgb="FF1A1614"/><name val="Calibri"/></font>
    <font><b/><sz val="11"/><color rgb="FFFFFFFF"/><name val="Calibri"/></font>
  </fonts>
  <fills count="8">
    <fill><patternFill patternType="none"/></fill>
    <fill><patternFill patternType="gray125"/></fill>
    <fill><patternFill patternType="solid"><fgColor rgb="FFA82536"/><bgColor indexed="64"/></patternFill></fill>
    <fill><patternFill patternType="solid"><fgColor rgb="FFF5C438"/><bgColor indexed="64"/></patternFill></fill>
    <fill><patternFill patternType="solid"><fgColor rgb="FFFFEBA8"/><bgColor indexed="64"/></patternFill></fill>
    <fill><patternFill patternType="solid"><fgColor rgb="FFFFF6DF"/><bgColor indexed="64"/></patternFill></fill>
    <fill><patternFill patternType="solid"><fgColor rgb="FFFFFBF0"/><bgColor indexed="64"/></patternFill></fill>
    <fill><patternFill patternType="solid"><fgColor rgb="FFFFFFFF"/><bgColor indexed="64"/></patternFill></fill>
  </fills>
  <borders count="3">
    <border><left/><right/><top/><bottom/><diagonal/></border>
    <border>
      <left style="thin"><color rgb="FFD6C5A3"/></left>
      <right style="thin"><color rgb="FFD6C5A3"/></right>
      <top style="thin"><color rgb="FFD6C5A3"/></top>
      <bottom style="thin"><color rgb="FFD6C5A3"/></bottom>
      <diagonal/>
    </border>
    <border>
      <left style="thin"><color rgb="FF1A1614"/></left>
      <right style="thin"><color rgb="FF1A1614"/></right>
      <top style="thin"><color rgb="FF1A1614"/></top>
      <bottom style="thin"><color rgb="FF1A1614"/></bottom>
      <diagonal/>
    </border>
  </borders>
  <cellStyleXfs count="1">
    <xf numFmtId="0" fontId="0" fillId="0" borderId="0"/>
  </cellStyleXfs>
  <cellXfs count="21">
    <xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/>
    <xf numFmtId="0" fontId="1" fillId="2" borderId="2" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="center"/></xf>
    <xf numFmtId="0" fontId="2" fillId="3" borderId="2" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="left" vertical="center"/></xf>
    <xf numFmtId="0" fontId="3" fillId="2" borderId="2" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="center" wrapText="1"/></xf>
    <xf numFmtId="0" fontId="2" fillId="6" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="left" vertical="center"/></xf>
    <xf numFmtId="0" fontId="0" fillId="7" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="left" vertical="center"/></xf>
    <xf numFmtId="0" fontId="0" fillId="7" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="left" vertical="center" wrapText="1"/></xf>
    <xf numFmtId="0" fontId="0" fillId="7" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="center"/></xf>
    <xf numFmtId="165" fontId="0" fillId="7" borderId="1" xfId="0" applyNumberFormat="1" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="center"/></xf>
    <xf numFmtId="164" fontId="0" fillId="7" borderId="1" xfId="0" applyNumberFormat="1" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="right" vertical="center"/></xf>
    <xf numFmtId="0" fontId="0" fillId="6" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="left" vertical="center"/></xf>
    <xf numFmtId="0" fontId="0" fillId="6" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="left" vertical="center" wrapText="1"/></xf>
    <xf numFmtId="0" fontId="0" fillId="6" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="center"/></xf>
    <xf numFmtId="165" fontId="0" fillId="6" borderId="1" xfId="0" applyNumberFormat="1" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="center"/></xf>
    <xf numFmtId="164" fontId="0" fillId="6" borderId="1" xfId="0" applyNumberFormat="1" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="right" vertical="center"/></xf>
    <xf numFmtId="0" fontId="2" fillId="5" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="left" vertical="center"/></xf>
    <xf numFmtId="165" fontId="2" fillId="5" borderId="1" xfId="0" applyNumberFormat="1" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="center"/></xf>
    <xf numFmtId="164" fontId="2" fillId="5" borderId="1" xfId="0" applyNumberFormat="1" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="right" vertical="center"/></xf>
    <xf numFmtId="0" fontId="2" fillId="4" borderId="2" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="left" vertical="center"/></xf>
    <xf numFmtId="165" fontId="2" fillId="4" borderId="2" xfId="0" applyNumberFormat="1" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="center"/></xf>
    <xf numFmtId="164" fontId="2" fillId="4" borderId="2" xfId="0" applyNumberFormat="1" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="right" vertical="center"/></xf>
  </cellXfs>
  <cellStyles count="1">
    <cellStyle name="Normal" xfId="0" builtinId="0"/>
  </cellStyles>
</styleSheet>`;

  const colsXml = colWidths
    .map((w, i) => `<col min="${i + 1}" max="${i + 1}" width="${w}" customWidth="1"/>`)
    .join("");

  const rowsXml = rows.map((row, rIdx) => {
    const rowNum = rIdx + 1;
    const heightAttr = row.height ? ` ht="${row.height}" customHeight="1"` : "";
    const cellsXml = (row.cells || []).map((cell, cIdx) => {
      if (!cell) return "";
      const ref = `${colLetter(cIdx + 1)}${rowNum}`;
      const styleAttr = cell.s !== undefined ? ` s="${cell.s}"` : "";
      if (cell.v === undefined || cell.v === null || cell.v === "") {
        return `<c r="${ref}"${styleAttr}/>`;
      }
      if (cell.t === "n") {
        return `<c r="${ref}"${styleAttr}><v>${Number(cell.v)}</v></c>`;
      }
      return `<c r="${ref}"${styleAttr} t="inlineStr"><is><t xml:space="preserve">${xmlEsc(cell.v)}</t></is></c>`;
    }).join("");
    return `<row r="${rowNum}"${heightAttr}>${cellsXml}</row>`;
  }).join("");

  const mergeXml = merges.length
    ? `<mergeCells count="${merges.length}">${merges.map((ref) => `<mergeCell ref="${ref}"/>`).join("")}</mergeCells>`
    : "";

  const sheetXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">
  <sheetViews><sheetView workbookViewId="0"/></sheetViews>
  <sheetFormatPr defaultRowHeight="21"/>
  <cols>${colsXml}</cols>
  <sheetData>${rowsXml}</sheetData>
  ${mergeXml}
</worksheet>`;

  return buildStoredZip([
    { name: "[Content_Types].xml", data: contentTypesXml },
    { name: "_rels/.rels", data: rootRelsXml },
    { name: "xl/workbook.xml", data: workbookXml },
    { name: "xl/_rels/workbook.xml.rels", data: workbookRelsXml },
    { name: "xl/styles.xml", data: stylesXml },
    { name: "xl/worksheets/sheet1.xml", data: sheetXml },
  ]);
}

document.getElementById("downloadHistory").addEventListener("click", () => {
  const from = document.getElementById("historyFrom").value;
  const to = document.getElementById("historyTo").value;
  const rows = ownerTransactions()
    .filter((transaction) => transaction.date >= from && transaction.date <= to)
    .sort((a, b) => `${b.date} ${window.WebKasirAuth.normalizeTime(b.time)}`.localeCompare(`${a.date} ${window.WebKasirAuth.normalizeTime(a.time)}`));

  const totalAmount = rows.reduce((sum, tx) => sum + (Number(tx.total) || 0), 0);
  const avgAmount = rows.length ? Math.round(totalAmount / rows.length) : 0;
  const methodTotals = {
    Tunai: { count: 0, total: 0 },
    QRIS: { count: 0, total: 0 },
    Transfer: { count: 0, total: 0 },
  };
  rows.forEach((tx) => {
    const key = normalizePaymentMethod(tx.paymentMethod);
    methodTotals[key].count += 1;
    methodTotals[key].total += Number(tx.total) || 0;
  });

  const fromLabel = window.WebKasirAuth.formatTxDate(from, "00:00", { day: "numeric", month: "long", year: "numeric" });
  const toLabel = window.WebKasirAuth.formatTxDate(to, "00:00", { day: "numeric", month: "long", year: "numeric" });
  const downloadedAt = new Date().toLocaleString("id-ID", {
    day: "numeric",
    month: "long",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  }).replace(/\./g, ":");

  const fillRange = (count, s, firstVal = "") =>
    Array.from({ length: count }, (_, i) => ({ v: i === 0 ? firstVal : "", s }));

  const sheetRows = [];
  const merges = [];
  const pushRow = (cells, height) => {
    sheetRows.push({ cells, height });
    return sheetRows.length;
  };

  const rBanner = pushRow(fillRange(9, 1, "LAPORAN RIWAYAT PENJUALAN — TOKO HAFINA"), 32);
  merges.push(`A${rBanner}:I${rBanner}`);

  const rPeriode = pushRow([
    { v: "Periode", s: 4 }, { v: "", s: 4 },
    { v: `${fromLabel} - ${toLabel}`, s: 5 }, { v: "", s: 5 },
  ], 22);
  merges.push(`A${rPeriode}:B${rPeriode}`, `C${rPeriode}:D${rPeriode}`);

  const rUnduh = pushRow([
    { v: "Tanggal Unduh", s: 4 }, { v: "", s: 4 },
    { v: downloadedAt, s: 5 }, { v: "", s: 5 },
  ], 22);
  merges.push(`A${rUnduh}:B${rUnduh}`, `C${rUnduh}:D${rUnduh}`);

  pushRow([], 10);

  const rSumHead = pushRow(fillRange(4, 2, "RINGKASAN PERIODE"), 24);
  merges.push(`A${rSumHead}:D${rSumHead}`);

  const rTotTrx = pushRow([
    { v: "Total Transaksi", s: 4 }, { v: "", s: 4 },
    { v: `${rows.length} pesanan`, s: 7 }, { v: "", s: 7 },
  ], 21);
  merges.push(`A${rTotTrx}:B${rTotTrx}`, `C${rTotTrx}:D${rTotTrx}`);

  const rTotSales = pushRow([
    { v: "Total Penjualan", s: 4 }, { v: "", s: 4 },
    { t: "n", v: Math.round(totalAmount), s: 9 }, { v: "", s: 9 },
  ], 21);
  merges.push(`A${rTotSales}:B${rTotSales}`, `C${rTotSales}:D${rTotSales}`);

  const rAvg = pushRow([
    { v: "Rata-rata Pesanan", s: 4 }, { v: "", s: 4 },
    { t: "n", v: avgAmount, s: 9 }, { v: "", s: 9 },
  ], 21);
  merges.push(`A${rAvg}:B${rAvg}`, `C${rAvg}:D${rAvg}`);

  for (const [label, key] of [["Tunai", "Tunai"], ["QRIS", "QRIS"], ["Transfer Bank", "Transfer"]]) {
    const rMethod = pushRow([
      { v: label, s: 4 }, { v: "", s: 4 },
      { v: `${methodTotals[key].count} transaksi`, s: 7 },
      { t: "n", v: Math.round(methodTotals[key].total), s: 9 },
    ], 21);
    merges.push(`A${rMethod}:B${rMethod}`);
  }

  pushRow([], 12);

  const rDetHead = pushRow(fillRange(9, 2, "RINCIAN TRANSAKSI"), 24);
  merges.push(`A${rDetHead}:I${rDetHead}`);

  pushRow(
    ["No", "Tanggal", "Waktu", "No. Pesanan", "Rincian Menu", "Qty", "Karyawan", "Metode Pembayaran", "Total (Rp)"]
      .map((title) => ({ v: title, s: 3 })),
    28,
  );

  if (!rows.length) {
    const rEmpty = pushRow(fillRange(9, 7, "Belum ada transaksi pada periode ini."), 26);
    merges.push(`A${rEmpty}:I${rEmpty}`);
  } else {
    const grouped = new Map();
    rows.forEach((tx) => {
      if (!grouped.has(tx.date)) grouped.set(tx.date, []);
      grouped.get(tx.date).push(tx);
    });

    let index = 0;
    let grandQty = 0;
    for (const [dateKey, dayRows] of grouped.entries()) {
      const dateLabel = window.WebKasirAuth.formatTxDate(dateKey, "00:00", { day: "numeric", month: "short", year: "numeric" });
      let dayQty = 0;
      let dayTotal = 0;

      for (const tx of dayRows) {
        index += 1;
        const zebra = index % 2 === 0;
        const sText = zebra ? 10 : 5;
        const sWrap = zebra ? 11 : 6;
        const sCenter = zebra ? 12 : 7;
        const sInt = zebra ? 13 : 8;
        const sRp = zebra ? 14 : 9;

        const cleanTime = window.WebKasirAuth.normalizeTime(tx.time);
        const items = Array.isArray(tx.items) ? tx.items : [];
        const menuSummary = items.length ? items.map((item) => `${item.name} (${item.qty}x)`).join("; ") : "-";
        const totalQty = items.reduce((sum, item) => sum + (Number(item.qty) || 0), 0);
        const txTotal = Math.round(Number(tx.total) || 0);
        dayQty += totalQty;
        dayTotal += txTotal;
        grandQty += totalQty;

        pushRow([
          { t: "n", v: index, s: sInt },
          { v: dateLabel, s: sCenter },
          { v: cleanTime, s: sCenter },
          { v: tx.id, s: sCenter },
          { v: menuSummary, s: sWrap },
          { t: "n", v: totalQty, s: sInt },
          { v: tx.employee || "Karyawan", s: sText },
          { v: tx.paymentMethod, s: sCenter },
          { t: "n", v: txTotal, s: sRp },
        ], menuSummary.length > 42 ? 32 : 22);
      }

      pushRow([
        { v: "", s: 15 },
        { v: `Subtotal ${dateLabel}`, s: 15 },
        { v: "", s: 15 },
        { v: "", s: 15 },
        { v: `${dayRows.length} transaksi`, s: 15 },
        { t: "n", v: dayQty, s: 16 },
        { v: "", s: 15 },
        { v: "", s: 15 },
        { t: "n", v: Math.round(dayTotal), s: 17 },
      ], 24);
      pushRow([], 8);
    }

    pushRow([
      { v: "", s: 18 },
      { v: "TOTAL KESELURUHAN", s: 18 },
      { v: "", s: 18 },
      { v: "", s: 18 },
      { v: `${rows.length} transaksi`, s: 18 },
      { t: "n", v: grandQty, s: 19 },
      { v: "", s: 18 },
      { v: "", s: 18 },
      { t: "n", v: Math.round(totalAmount), s: 20 },
    ], 26);
  }

  const xlsxBytes = buildStyledXlsx({
    sheetName: "Laporan Penjualan",
    colWidths: [7, 22, 16, 22, 44, 9, 20, 20, 20],
    rows: sheetRows,
    merges,
  });
  const url = URL.createObjectURL(
    new Blob([xlsxBytes], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" }),
  );
  const link = document.createElement("a");
  link.href = url;
  link.download = `laporan-penjualan-${from}_sd_${to}.xlsx`;
  link.click();
  URL.revokeObjectURL(url);
  showToast("Laporan Excel (.xlsx) berhasil diunduh.");
});
document.getElementById("ownerHistoryRows").addEventListener("click", (e) => {
  const row = e.target.closest("[data-owner-transaction]");
  if (row) {
    const transaction = ownerTransactions().find((item) => item.id === row.dataset.ownerTransaction);
    if (!transaction) return;
    const cleanTime = window.WebKasirAuth.normalizeTime(transaction.time);
    const date = window.WebKasirAuth.formatTxDate(transaction.date, cleanTime, { day: "numeric", month: "short", year: "numeric" });
    const itemRows = (transaction.items || []).map((item) => `<div class="owner-detail-item"><span><b>${item.name}</b><small>${item.qty} × ${rupiah(item.price)}</small></span><b>${rupiah(item.qty * item.price)}</b></div>`).join("");
    const promoRows = Number(transaction.discountTotal) > 0
      ? `<div class="owner-detail-line"><span>Subtotal normal</span><b>${rupiah(transaction.subtotal || (transaction.total + transaction.discountTotal))}</b></div>${(transaction.appliedPromos || []).map((p) => `<div class="owner-detail-line detail-promo"><span>${escapeEmployeeHtml(p.name)}${p.count > 1 ? ` ×${p.count}` : ""}</span><b>−${rupiah(p.discount)}</b></div>`).join("")}`
      : "";
    const cash = transaction.paymentMethod === "Tunai" ? cashPaymentBreakdown(transaction) : null;
    renderOwnerModal(`<div class="owner-modal-backdrop" data-owner-close></div><section class="owner-dialog owner-transaction-dialog" role="dialog" aria-modal="true"><header class="owner-dialog-heading"><div><h2>Detail pesanan</h2><p>${date} · ${transaction.time}</p></div><b class="owner-transaction-id">${transaction.id}</b></header><div class="owner-detail-columns"><section><h3>RINGKASAN MENU</h3>${itemRows || "Tidak ada rincian menu."}${promoRows}<div class="owner-detail-total"><b>Total pesanan</b><b>${rupiah(transaction.total)}</b></div></section><section><h3>RINGKASAN PEMBAYARAN</h3><div class="owner-detail-line"><span>Karyawan</span><b>${transaction.employee || "Karyawan"}</b></div><div class="owner-detail-line"><span>Metode pembayaran</span><b>${transaction.paymentMethod}</b></div><div class="owner-detail-line"><span>Total dibayar</span><b>${rupiah(transaction.total)}</b></div>${cash ? `<div class="owner-detail-line"><span>Uang diterima</span><b>${rupiah(cash.received)}</b></div><div class="owner-detail-line"><span>Kembalian</span><b>${rupiah(cash.change)}</b></div>` : `<div class="owner-detail-line"><span>Status pembayaran</span><b>Diterima</b></div>`}</section></div><footer class="owner-dialog-actions"><button class="owner-primary-btn" data-owner-close type="button">Tutup</button></footer></section>`);
  }
});
document.getElementById("ownerHistoryRows").addEventListener("keydown", (e) => {
  if (e.key === "Enter" && e.target.matches("[data-owner-transaction]")) e.target.click();
});
document.getElementById("productSearch").addEventListener("input", renderOwnerProducts);
document.getElementById("toggleDeleteProductsBtn").addEventListener("click", () => setProductDeleteMode(!productDeleteMode));
document.getElementById("cancelDeleteProductsBtn").addEventListener("click", () => setProductDeleteMode(false));
document.getElementById("selectAllVisibleProductsBtn").addEventListener("click", () => {
  const visible = getFilteredOwnerProducts();
  if (!visible.length) return;
  const allSelected = visible.every((product) => selectedProductIds.has(String(product.id)));
  visible.forEach((product) => {
    const id = String(product.id);
    if (allSelected) selectedProductIds.delete(id);
    else selectedProductIds.add(id);
  });
  renderOwnerProducts();
});
document.getElementById("confirmDeleteProductsBtn").addEventListener("click", openProductDeleteVerification);
document.getElementById("productGrid").addEventListener("click", (event) => {
  const stockBtn = event.target.closest("[data-edit-product-stock]");
  if (stockBtn && !productDeleteMode) {
    openProductStockModal(stockBtn.dataset.editProductStock);
    return;
  }
  if (!productDeleteMode) return;
  const card = event.target.closest("[data-product-card]");
  if (!card) return;
  const id = String(card.dataset.productCard);
  const isSelected = !selectedProductIds.has(id);
  if (isSelected) selectedProductIds.add(id);
  else selectedProductIds.delete(id);
  card.classList.toggle("is-selected", isSelected);
  card.setAttribute("aria-checked", String(isSelected));
  const check = card.querySelector(".owner-product-card__check");
  if (check) check.textContent = isSelected ? "✓" : "";
  updateProductDeleteUI();
});
document.getElementById("productGrid").addEventListener("keydown", (event) => {
  if (!productDeleteMode) return;
  if (event.key !== "Enter" && event.key !== " ") return;
  const card = event.target.closest("[data-product-card]");
  if (!card) return;
  event.preventDefault();
  card.click();
});
document.getElementById("productFilters").addEventListener("click", (e) => {
  const filter = e.target.closest("[data-product-filter]");
  if (!filter) return;
  productFilter = filter.dataset.productFilter;
  document.querySelectorAll("[data-product-filter]").forEach((button) => button.classList.toggle("active", button === filter));
  renderOwnerProducts();
});
document.getElementById("addProductButton").addEventListener("click", openProductForm);
document.getElementById("addUnitPromoBtn")?.addEventListener("click", openUnitPromoModal);
document.getElementById("addBundlePromoBtn")?.addEventListener("click", openBundlePromoModal);
document.getElementById("ownerPromoList")?.addEventListener("click", async (e) => {
  const toggleBtn = e.target.closest("[data-toggle-promo]");
  if (toggleBtn) {
    const id = toggleBtn.dataset.togglePromo;
    const active = toggleBtn.dataset.promoActive === "true";
    try {
      await window.WebKasirSync.updatePromo(id, { active: !active });
      renderOwnerProducts();
      showToast(active ? "Promo dinonaktifkan." : "Promo diaktifkan kembali.");
    } catch (err) {
      showToast(err.message || "Gagal memperbarui promo.");
    }
    return;
  }
  const delBtn = e.target.closest("[data-delete-promo]");
  if (delBtn) {
    try {
      await window.WebKasirSync.deletePromo(delBtn.dataset.deletePromo);
      renderOwnerProducts();
      showToast("Promo dihapus.");
    } catch (err) {
      showToast(err.message || "Gagal menghapus promo.");
    }
  }
});
document.getElementById("openIngredientsModalBtn")?.addEventListener("click", () => { void openIngredientsRestockModal(); });
document.getElementById("ownerModal").addEventListener("click", (e) => {
  const stockAddBtn = e.target.closest("[data-stock-add]");
  if (stockAddBtn) {
    const form = document.getElementById("ownerProductStockForm");
    const input = document.getElementById("editStockInput");
    if (form && input) {
      const maxAttr = form.dataset.maxStock;
      const next = Math.max(0, (Number(input.value) || 0) + Number(stockAddBtn.dataset.stockAdd));
      input.value = String(maxAttr !== "" ? Math.min(Number(maxAttr), next) : next);
      updateStockModalPreview(form.dataset.stockProductId);
    }
    return;
  }
  const stockSetBtn = e.target.closest("[data-stock-set]");
  if (stockSetBtn) {
    const form = document.getElementById("ownerProductStockForm");
    const input = document.getElementById("editStockInput");
    if (form && input) {
      input.value = String(Math.max(0, Math.floor(Number(stockSetBtn.dataset.stockSet) || 0)));
      updateStockModalPreview(form.dataset.stockProductId);
    }
    return;
  }
  const restockBtn = e.target.closest("[data-restock-ing]");
  if (restockBtn) {
    void handleIngredientRestock(restockBtn.dataset.restockIng, restockBtn.dataset.restockQty, restockBtn);
    return;
  }
  const restockCustomBtn = e.target.closest("[data-restock-ing-custom]");
  if (restockCustomBtn) {
    const iid = restockCustomBtn.dataset.restockIngCustom;
    const input = document.getElementById(`ingAdd-${iid}`);
    void handleIngredientRestock(iid, input?.value, restockCustomBtn);
    return;
  }
  const deductOpenBtn = e.target.closest("[data-deduct-ing-open]");
  if (deductOpenBtn) {
    const iid = deductOpenBtn.dataset.deductIngOpen;
    const prefill = document.getElementById(`ingAdd-${iid}`)?.value || "";
    openIngredientDeductModal(iid, prefill);
    return;
  }
  const reasonChip = e.target.closest("[data-deduct-reason]");
  if (reasonChip) {
    const input = document.getElementById("deductIngReason");
    if (input) input.value = reasonChip.dataset.deductReason;
    return;
  }
  const recipeRemoveBtn = e.target.closest("[data-recipe-remove]");
  if (recipeRemoveBtn) {
    const idx = Number(recipeRemoveBtn.dataset.recipeRemove);
    if (Array.isArray(productDraft.recipe) && productDraft.recipe.length > 1) {
      productDraft.recipe.splice(idx, 1);
      const container = document.getElementById("productRecipeRows");
      if (container) container.innerHTML = renderRecipeRowsHtml();
    }
    return;
  }
  const deleteConfirm = e.target.closest("[data-transaction-delete-confirm]");
  if (deleteConfirm) {
    void approveTransactionDeleteRequest(deleteConfirm.dataset.transactionDeleteConfirm);
    return;
  }
  const action = e.target.closest("[data-owner-action]")?.dataset.ownerAction;
  if (e.target.closest("[data-owner-close]")) return closeOwnerModal();
  if (action === "back-to-ingredients") return void openIngredientsRestockModal();
  const bundleRemoveBtn = e.target.closest("[data-bundle-remove]");
  if (bundleRemoveBtn) {
    const idx = Number(bundleRemoveBtn.dataset.bundleRemove);
    if (bundlePromoDraft.items.length > 1) {
      bundlePromoDraft.items.splice(idx, 1);
      const c = document.getElementById("bundlePromoRows");
      if (c) c.innerHTML = renderBundlePromoRowsHtml();
      updateBundlePromoPreview();
    }
    return;
  }
  if (action === "add-bundle-row") {
    const products = loadProducts();
    bundlePromoDraft.items.push({ productId: products[0] ? String(products[0].id) : "", qty: 1 });
    const c = document.getElementById("bundlePromoRows");
    if (c) c.innerHTML = renderBundlePromoRowsHtml();
    updateBundlePromoPreview();
    return;
  }
  if (action === "add-recipe-row") {
    productDraft.recipe = [...(productDraft.recipe || []), emptyRecipeRow()];
    const container = document.getElementById("productRecipeRows");
    if (container) container.innerHTML = renderRecipeRowsHtml();
    return;
  }
  if (action === "browse") return document.getElementById("productPhotoInput").click();
  if (action === "recrop") {
    const image = new Image();
    image.onload = () => openCrop(productDraft.photo, image, productDraft.photoName || "Foto produk");
    image.src = productDraft.photo;
    return;
  }
  if (action === "cancel-crop") return renderProductForm();
  if (action === "use-crop") return useCroppedPhoto();
  if (action === "confirm-delete-products") return executeSelectedProductDeletion();
});
document.getElementById("ownerModal").addEventListener("input", (e) => {
  if (e.target.id === "editStockInput") {
    const form = document.getElementById("ownerProductStockForm");
    if (form) updateStockModalPreview(form.dataset.stockProductId);
    return;
  }
  if (e.target.dataset?.recipeField && productDraft.recipe) {
    const idx = Number(e.target.dataset.recipeIdx);
    const field = e.target.dataset.recipeField;
    const row = productDraft.recipe[idx];
    if (row && field !== "ingredientSelect") {
      row[field] = e.target.value;
    }
    return;
  }
  if (e.target.id === "unitPromoPrice") { updateUnitPromoPreview(); return; }
  if (e.target.id === "bundlePromoPrice") { updateBundlePromoPreview(); return; }
  if (e.target.dataset?.bundleField && bundlePromoDraft.items) {
    const idx = Number(e.target.dataset.bundleIdx);
    const row = bundlePromoDraft.items[idx];
    if (row && e.target.dataset.bundleField === "qty") {
      row.qty = Number(e.target.value) || 0;
      updateBundlePromoPreview();
    }
    return;
  }
  if (e.target.id === "draftName") productDraft.name = e.target.value;
  if (e.target.id === "draftCategory") productDraft.category = e.target.value;
  if (e.target.id === "draftPrice") productDraft.price = e.target.value;
  if (e.target.id === "draftStock") productDraft.stock = e.target.value;
  if (e.target.id === "draftDescription") productDraft.description = e.target.value;
  if (e.target.id === "cropZoom") { cropState.zoom = Number(e.target.value); layoutCropImage(); }
});
document.getElementById("ownerModal").addEventListener("change", (e) => {
  if (e.target.dataset?.recipeField && productDraft.recipe) {
    const idx = Number(e.target.dataset.recipeIdx);
    const field = e.target.dataset.recipeField;
    const row = productDraft.recipe[idx];
    if (row) {
      if (field === "ingredientSelect") {
        if (e.target.value === "__new__") {
          row.mode = "new";
          row.ingredientId = "";
        } else {
          row.mode = "existing";
          row.ingredientId = e.target.value;
        }
        const container = document.getElementById("productRecipeRows");
        if (container) container.innerHTML = renderRecipeRowsHtml();
      } else if (field === "newUnit") {
        row.newUnit = e.target.value;
        const container = document.getElementById("productRecipeRows");
        if (container) container.innerHTML = renderRecipeRowsHtml();
      }
    }
    return;
  }
  if (e.target.id === "unitPromoProduct") { updateUnitPromoPreview(); return; }
  if (e.target.dataset?.bundleField === "productId" && bundlePromoDraft.items) {
    const idx = Number(e.target.dataset.bundleIdx);
    if (bundlePromoDraft.items[idx]) bundlePromoDraft.items[idx].productId = e.target.value;
    updateBundlePromoPreview();
    return;
  }
  if (e.target.id === "confirmProductDeleteCheck") {
    const btn = document.getElementById("executeProductDeleteBtn");
    if (btn) btn.disabled = !e.target.checked;
    return;
  }
  if (e.target.id !== "productPhotoInput") return;
  const file = e.target.files[0];
  if (!file) return;
  if (!/^image\/(png|jpeg)$/.test(file.type) || file.size > 5 * 1024 * 1024) {
    document.getElementById("productFormError").textContent = "Pilih gambar PNG/JPG dengan ukuran maksimal 5 MB.";
    return;
  }
  const reader = new FileReader();
  reader.onload = () => {
    const image = new Image();
    image.onload = () => openCrop(reader.result, image, file.name);
    image.src = reader.result;
  };
  reader.readAsDataURL(file);
});
document.getElementById("ownerModal").addEventListener("submit", async (e) => {
  if (e.target.id === "unitPromoForm") {
    e.preventDefault();
    const productId = document.getElementById("unitPromoProduct")?.value;
    const name = String(document.getElementById("unitPromoName")?.value || "").trim();
    const promoPrice = Number(document.getElementById("unitPromoPrice")?.value);
    const errEl = document.getElementById("unitPromoError");
    const submitBtn = document.getElementById("unitPromoSubmitBtn");
    if (submitBtn) submitBtn.disabled = true;
    if (errEl) errEl.textContent = "";
    try {
      const res = await window.WebKasirSync.createPromo({ type: "unit", productId, name, promoPrice });
      closeOwnerModal();
      renderOwnerProducts();
      showToast(`Promo satuan "${res.promo.name}" aktif di kasir Karyawan.`);
    } catch (err) {
      if (errEl) errEl.textContent = err.message || "Gagal membuat promo satuan.";
      if (submitBtn) submitBtn.disabled = false;
    }
    return;
  }
  if (e.target.id === "bundlePromoForm") {
    e.preventDefault();
    const name = String(document.getElementById("bundlePromoName")?.value || "").trim();
    const bundlePrice = Number(document.getElementById("bundlePromoPrice")?.value);
    const errEl = document.getElementById("bundlePromoError");
    const submitBtn = document.getElementById("bundlePromoSubmitBtn");
    const items = (bundlePromoDraft.items || []).filter((it) => it.productId && Number(it.qty) > 0).map((it) => ({ productId: it.productId, qty: Math.floor(Number(it.qty)) }));
    if (submitBtn) submitBtn.disabled = true;
    if (errEl) errEl.textContent = "";
    try {
      const res = await window.WebKasirSync.createPromo({ type: "bundle", name, items, bundlePrice });
      closeOwnerModal();
      renderOwnerProducts();
      showToast(`Promo bundling "${res.promo.name}" aktif di kasir Karyawan.`);
    } catch (err) {
      if (errEl) errEl.textContent = err.message || "Gagal membuat promo bundling.";
      if (submitBtn) submitBtn.disabled = false;
    }
    return;
  }
  if (e.target.id === "ingredientDeductForm") {
    e.preventDefault();
    const form = e.target;
    const iid = form.dataset.deductIngId;
    const maxQty = Number(form.dataset.maxQty) || 0;
    const qty = Number(document.getElementById("deductIngQty")?.value);
    const reason = String(document.getElementById("deductIngReason")?.value || "").trim();
    const errEl = document.getElementById("deductIngError");
    const submitBtn = document.getElementById("deductIngSubmitBtn");
    if (!Number.isFinite(qty) || qty <= 0) {
      if (errEl) errEl.textContent = "Masukkan jumlah pengurangan lebih dari 0.";
      return;
    }
    if (qty > maxQty + 1e-9) {
      if (errEl) errEl.textContent = `Jumlah pengurangan tidak boleh melebihi sisa stok (${formatKitchenQty(maxQty)}).`;
      return;
    }
    if (reason.length < 2) {
      if (errEl) errEl.textContent = "Tuliskan alasan pengurangan bahan.";
      return;
    }
    if (submitBtn) submitBtn.disabled = true;
    if (errEl) errEl.textContent = "";
    try {
      const res = await window.WebKasirSync.request(`/ai-api/api/ingredients/${encodeURIComponent(iid)}/deduct`, {
        method: "POST",
        body: { qty, reason },
        timeoutMs: 15000,
      });
      const items = Array.isArray(res?.inventory?.items) ? res.inventory.items : [];
      const caps = Array.isArray(res?.menu_capacities) ? res.menu_capacities : [];
      const map = new Map();
      for (const c of caps) map.set(String(c.nama || "").trim().toLowerCase(), c);
      kitchenInventoryState = { items, capacitiesByName: map, loaded: true, loading: false };
      renderOwnerProducts();
      renderLowStock();
      showToast(`${res?.ingredient?.nama || "Bahan"} dikurangi ${formatKitchenQty(qty)} ${res?.ingredient?.satuan || ""} (${reason}).`);
      await openIngredientsRestockModal();
    } catch (err) {
      if (errEl) errEl.textContent = err.message || "Gagal mencatat pengurangan bahan baku.";
      if (submitBtn) submitBtn.disabled = false;
    }
    return;
  }
  if (e.target.id === "ownerProductStockForm") {
    e.preventDefault();
    const form = e.target;
    const productId = String(form.dataset.stockProductId);
    const currentStock = Math.max(0, Number(form.dataset.currentStock) || 0);
    const val = Number(document.getElementById("editStockInput").value);
    const errEl = document.getElementById("editStockError");
    const submitBtn = document.getElementById("saveStockSubmitBtn");
    if (!Number.isInteger(val) || val < 0) {
      if (errEl) errEl.textContent = "Masukkan jumlah stok berupa angka bulat (minimal 0).";
      return;
    }
    if (val < currentStock) {
      if (errEl) errEl.textContent = `Stok tidak boleh dikurangi dari stok saat ini (${currentStock}). Stok produk hanya berkurang melalui penjualan kasir.`;
      return;
    }
    if (submitBtn) submitBtn.disabled = true;
    if (errEl) errEl.textContent = "";
    try {
      const res = await window.WebKasirSync.updateProductStock(productId, { stock: val });
      if (Array.isArray(res?.inventory?.items) && Array.isArray(res?.menu_capacities)) {
        const map = new Map();
        for (const c of res.menu_capacities) map.set(String(c.nama || "").trim().toLowerCase(), c);
        kitchenInventoryState = { items: res.inventory.items, capacitiesByName: map, loaded: true, loading: false };
      }
      closeOwnerModal();
      renderOwnerProducts();
      renderLowStock();
      const prod = res?.product;
      const unit = prod?.unit || "porsi";
      if (res?.delta > 0 && res?.has_recipe) {
        showToast(`Stok ${prod.name} naik +${res.delta} ${unit} & bahan baku otomatis dikurangi.`);
      } else {
        showToast(`Stok ${prod?.name || "produk"} diperbarui menjadi ${val} ${unit}.`);
      }
    } catch (err) {
      if (errEl) errEl.textContent = err.message || "Gagal memperbarui stok produk.";
      if (submitBtn) submitBtn.disabled = false;
    }
    return;
  }
  if (e.target.id !== "productForm") return;
  e.preventDefault();
  productDraft.name = document.getElementById("draftName").value;
  productDraft.category = document.getElementById("draftCategory").value;
  productDraft.price = document.getElementById("draftPrice").value;
  productDraft.stock = document.getElementById("draftStock").value;
  productDraft.description = document.getElementById("draftDescription").value;
  saveNewProduct();
});
document.getElementById("financeQrisPreview").addEventListener("click", () => openQrisPreview(false));
document.getElementById("changeQris").addEventListener("click", () => openQrisPreview(true));
document.getElementById("addAccount").addEventListener("click", openAccountForm);
document.getElementById("addExpenseButton").addEventListener("click", openExpenseForm);
document.getElementById("ownerModal").addEventListener("click", (e) => {
  const action = e.target.closest("[data-owner-action]")?.dataset.ownerAction;
  if (action === "browse-qris") return document.getElementById("qrisFileInput").click();
  if (action === "save-qris") {
    if (!qrisDraft) { document.getElementById("qrisError").textContent = "Pilih gambar QRIS terlebih dahulu."; return; }
    localStorage.setItem("webkasir_qris", qrisDraft);
    renderFinance();
    closeOwnerModal();
    showToast("Gambar QRIS berhasil diperbarui.");
  }
});
document.getElementById("ownerModal").addEventListener("change", (e) => {
  if (e.target.id !== "qrisFileInput") return;
  const file = e.target.files[0];
  if (!file) return;
  if (!/^image\/(png|jpeg)$/.test(file.type) || file.size > 5 * 1024 * 1024) {
    document.getElementById("qrisError").textContent = "Pilih gambar PNG/JPG dengan ukuran maksimal 5 MB.";
    return;
  }
  const reader = new FileReader();
  reader.onload = () => {
    const image = new Image();
    image.onload = () => {
      const scale = Math.min(1, 1200 / Math.max(image.naturalWidth, image.naturalHeight));
      const canvas = document.createElement("canvas");
      canvas.width = Math.round(image.naturalWidth * scale);
      canvas.height = Math.round(image.naturalHeight * scale);
      canvas.getContext("2d").drawImage(image, 0, 0, canvas.width, canvas.height);
      qrisDraft = canvas.toDataURL("image/png");
      document.getElementById("qrisDraftPreview").src = qrisDraft;
      document.getElementById("qrisError").textContent = "";
    };
    image.src = reader.result;
  };
  reader.readAsDataURL(file);
});
document.getElementById("ownerModal").addEventListener("submit", (e) => {
  if (e.target.id !== "bankAccountForm") return;
  e.preventDefault();
  const number = document.getElementById("accountNumber").value.trim();
  const owner = document.getElementById("accountOwner").value.trim();
  const bank = document.getElementById("accountBank").value;
  if (!/^\d{6,30}$/.test(number)) { document.getElementById("accountError").textContent = "Masukkan nomor rekening yang valid (6–30 digit)."; return; }
  if (!owner) { document.getElementById("accountError").textContent = "Nama pemilik rekening wajib diisi."; return; }
  localStorage.setItem("webkasir_bank_account", JSON.stringify({ bank, number, owner }));
  renderFinance();
  closeOwnerModal();
  showToast("Informasi rekening berhasil disimpan.");
});
document.getElementById("ownerModal").addEventListener("submit", (e) => {
  if (e.target.id !== "expenseForm") return;
  e.preventDefault();
  const date = document.getElementById("expenseDate").value;
  const note = document.getElementById("expenseNote").value.trim();
  const amount = Number(document.getElementById("expenseAmount").value);
  if (!date || !note || !(amount > 0)) {
    document.getElementById("expenseError").textContent = "Lengkapi tanggal, catatan, dan nominal pengeluaran.";
    return;
  }
  const expenses = readOwnerExpenses();
  expenses.push({ id: `EXP-${Date.now()}`, date, note, amount, createdAt: new Date().toISOString() });
  localStorage.setItem("webkasir_expenses", JSON.stringify(expenses));
  renderOwnerExpenses();
  closeOwnerModal();
  showToast("Pengeluaran berhasil dicatat.");
});
document.getElementById("ownerModal").addEventListener("pointerdown", (e) => {
  if (!e.target.closest("#cropImage")) return;
  cropState.dragging = true;
  cropState.startX = e.clientX;
  cropState.startY = e.clientY;
  cropState.initialX = cropState.offsetX;
  cropState.initialY = cropState.offsetY;
  e.target.setPointerCapture(e.pointerId);
});
document.getElementById("ownerModal").addEventListener("pointermove", (e) => {
  if (!cropState?.dragging) return;
  cropState.offsetX = cropState.initialX + e.clientX - cropState.startX;
  cropState.offsetY = cropState.initialY + e.clientY - cropState.startY;
  layoutCropImage();
});
document.getElementById("ownerModal").addEventListener("pointerup", () => { if (cropState) cropState.dragging = false; });
document.addEventListener("keydown", (e) => {
  if (e.key !== "Escape") return;
  if (document.getElementById("ownerModal").classList.contains("is-open")) closeOwnerModal();
  else if (productDeleteMode) setProductDeleteMode(false);
});
document.getElementById("financeMethodTabs")?.addEventListener("click", (e) => {
  const tab = e.target.closest("[data-finance-method]");
  if (!tab) return;
  financeMethodFilter = tab.dataset.financeMethod;
  document.querySelectorAll("[data-finance-method]").forEach((btn) => {
    const active = btn === tab;
    btn.classList.toggle("active", active);
    btn.setAttribute("aria-selected", String(active));
  });
  renderFinance();
});

document.getElementById("employeeAccountRows").addEventListener("click", async (event) => {
  const editBtn = event.target.closest("[data-owner-account-edit]");
  if (editBtn) return openOwnerAccountEdit(editBtn.dataset.ownerAccountEdit);
  const deleteBtn = event.target.closest("[data-delete-owner-account]");
  if (deleteBtn) return openOwnerDeleteAccountModal(deleteBtn.dataset.deleteOwnerAccount);
  const freezeBtn = event.target.closest("[data-owner-freeze]");
  if (!freezeBtn) return;
  openOwnerFreezeAccountModal(freezeBtn.dataset.ownerFreeze);
});

document.getElementById("employeePendingList")?.addEventListener("click", (event) => {
  const editBtn = event.target.closest("[data-owner-account-edit]");
  if (editBtn) return openOwnerAccountEdit(editBtn.dataset.ownerAccountEdit);
  const approveBtn = event.target.closest("[data-approve-employee]");
  if (approveBtn) return openPendingAccountReview(approveBtn.dataset.approveEmployee);
  const deleteBtn = event.target.closest("[data-delete-owner-account]");
  if (deleteBtn) return openOwnerDeleteAccountModal(deleteBtn.dataset.deleteOwnerAccount);
});

document.getElementById("ownerAccountChangeList")?.addEventListener("click", (event) => {
  const approveBtn = event.target.closest("[data-owner-change-approve]");
  if (approveBtn) return openAccountChangeReview(approveBtn.dataset.ownerChangeApprove);
  const rejectBtn = event.target.closest("[data-owner-change-reject]");
  if (rejectBtn) return reviewOwnerAccountChange(rejectBtn.dataset.ownerChangeReject, false);
});

document.getElementById("ownerPasswordRequestList")?.addEventListener("click", async (event) => {
  const resetBtn = event.target.closest("[data-owner-password-reset]");
  if (resetBtn) return openOwnerPasswordReset(resetBtn.dataset.ownerPasswordReset);
  const dismissBtn = event.target.closest("[data-owner-password-dismiss]");
  if (!dismissBtn) return;
  try {
    await window.WebKasirSync.resolveRecovery(dismissBtn.dataset.ownerPasswordDismiss, "dismiss");
    showToast("Permintaan pemulihan ditutup.");
    renderOwnerEmployees();
  } catch (error) {
    showToast(error.message);
  }
});

document.getElementById("transactionDeleteRequestList").addEventListener("click", async (event) => {
  const approveButton = event.target.closest("[data-transaction-delete-approve]");
  const rejectButton = event.target.closest("[data-transaction-delete-reject]");
  if (!approveButton && !rejectButton) return;
  const requestId = approveButton?.dataset.transactionDeleteApprove || rejectButton.dataset.transactionDeleteReject;
  if (approveButton) return openTransactionDeleteReview(requestId);
  try {
    await window.WebKasirSync.decideDeletion(requestId, false);
    showToast("Permintaan hapus pesanan ditolak.");
  } catch (error) {
    showToast(error.message);
  }
  renderOwnerEmployees();
});

document.getElementById("ownerModal").addEventListener("click", async (event) => {
  const approveEmployeeConfirm = event.target.closest("[data-approve-employee-confirm]");
  if (approveEmployeeConfirm) {
    const email = approveEmployeeConfirm.dataset.approveEmployeeConfirm.toLowerCase();
    const users = ownerUsers();
    if (!users[email]) { closeOwnerModal(); return; }
    users[email] = { ...users[email], approved: true, frozen: false };
    try {
      await window.WebKasirSync.saveShared("webkasir_users", users);
      closeOwnerModal();
      renderOwnerEmployees();
      showToast(`Akun ${users[email].name || email} telah diverifikasi.`);
    } catch (error) {
      showToast(error.message);
    }
    return;
  }
  const changeConfirm = event.target.closest("[data-owner-change-confirm]");
  if (changeConfirm) return reviewOwnerAccountChange(changeConfirm.dataset.ownerChangeConfirm, true);
  const deleteConfirm = event.target.closest("[data-owner-account-delete-confirm]");
  if (deleteConfirm) {
    const email = deleteConfirm.dataset.ownerAccountDeleteConfirm.toLowerCase();
    const currentEmail = String(ownerCurrentSession().email || "").toLowerCase();
    const users = ownerUsers();
    const user = users[email];
    if (!user || email === currentEmail) { closeOwnerModal(); return; }
    const effectiveRole = user.role;
    const activeOwners = getAllManagedAccounts().filter((acc) => acc.role === "pemilik" && acc.approved && acc.frozen !== true);
    if (effectiveRole === "pemilik" && user.frozen !== true && activeOwners.length <= 1) {
      closeOwnerModal();
      return showToast("Pemilik terakhir tidak bisa dihapus.");
    }
    delete users[email];
    localStorage.setItem("webkasir_users", JSON.stringify(users));
    closeOwnerModal();
    renderOwnerEmployees();
    showToast(`Akun ${user.name || email} dihapus.`);
    return;
  }
  const freezeConfirm = event.target.closest("[data-owner-account-freeze-confirm]");
  if (freezeConfirm) {
    const email = freezeConfirm.dataset.ownerAccountFreezeConfirm.toLowerCase();
    const currentEmail = String(ownerCurrentSession().email || "").toLowerCase();
    const users = ownerUsers();
    const user = users[email];
    if (!user || user.deleted || email === currentEmail) { closeOwnerModal(); return; }
    const effectiveRole = user.role;
    const frozen = user.frozen !== true;
    const activeOwners = getAllManagedAccounts().filter((acc) => acc.role === "pemilik" && acc.approved && acc.frozen !== true);
    if (effectiveRole === "pemilik" && frozen && activeOwners.length <= 1) {
      closeOwnerModal();
      return showToast("Pemilik terakhir tidak bisa dibekukan.");
    }
    users[email] = { ...user, role: effectiveRole, approved: true, frozen };
    localStorage.setItem("webkasir_users", JSON.stringify(users));
    closeOwnerModal();
    renderOwnerEmployees();
    showToast(frozen ? `Akun ${user.name || email} dibekukan.` : `Akun ${user.name || email} diaktifkan kembali.`);
  }
});

document.getElementById("ownerModal").addEventListener("submit", async (event) => {
  if (event.target.id === "ownerPasswordResetForm") {
    event.preventDefault();
    const id = event.target.dataset.recoveryId;
    const tempPassword = event.target.elements.tempPassword.value;
    const errEl = document.getElementById("ownerResetError");
    try {
      await window.WebKasirSync.resolveRecovery(id, "reset", tempPassword);
      closeOwnerModal();
      renderOwnerEmployees();
      showToast("Kata sandi sementara berhasil disimpan.");
    } catch (error) {
      if (errEl) errEl.textContent = error.message;
    }
    return;
  }
  if (event.target.id !== "ownerAccountEditForm") return;
  event.preventDefault();
  const form = event.target;
  const email = form.dataset.editEmail.toLowerCase();
  const name = form.elements.name.value.trim();
  const role = form.elements.role.value;
  const error = document.getElementById("ownerEditError");
  const users = ownerUsers();
  const current = users[email];
  if (!current || !name) { error.textContent = "Nama wajib diisi."; return; }
  if (!["pemilik", "karyawan"].includes(role)) { error.textContent = "Role tidak valid."; return; }
  if (email === String(ownerCurrentSession().email || "").toLowerCase() && role !== "pemilik") {
    error.textContent = "Anda tidak dapat mengubah role akun sendiri.";
    return;
  }
  const updated = { ...current, name, role };
  if (name !== String(current.name || "")) window.WebKasirAuth.addNameHistory(updated, current.name || "—", name, "Nama diubah oleh Pemilik");
  users[email] = updated;
  try {
    await window.WebKasirSync.saveShared("webkasir_users", users);
    closeOwnerModal();
    renderOwnerEmployees();
    showToast("Perubahan akun berhasil disimpan.");
  } catch (saveError) {
    error.textContent = saveError.message;
  }
});
window.addEventListener("ownerviewshow", (e) => {
  if (e.detail !== "products" && productDeleteMode) {
    productDeleteMode = false;
    selectedProductIds.clear();
  }
  if (e.detail === "history") renderOwnerHistory();
  if (e.detail === "products") {
    renderOwnerProducts();
    void loadKitchenInventory();
  }
  if (e.detail === "finance") renderFinance();
  if (e.detail === "employees") renderOwnerEmployees();
});
function renderOwnerPages() {
  renderOwnerSummary();
  renderOwnerProducts();
  renderFinance();
  renderOwnerHistory();
  renderOwnerEmployees();
}

window.HafinaMotion?.showPageSkeleton();
window.HafinaMotion?.renderProductSkeletons(document.getElementById("productGrid"), 6);
window.WebKasirSync.ready
  .then(() => Promise.all([loadForecast(), loadKitchenInventory({ rerender: false })]))
  .catch(() => showToast("Server kasir belum terhubung. Menunggu sambungan..."))
  .finally(() => {
    renderOwnerPages();
    window.HafinaMotion?.hidePageSkeleton();
  });

window.addEventListener("storage", (e) => {
  if ([ACCOUNT_CHANGE_REQUESTS_KEY, RECOVERY_REQUESTS_KEY, TRANSACTION_DELETE_REQUESTS_KEY, "webkasir_users"].includes(e.key)) {
    renderOwnerEmployees();
  }
});
window.addEventListener("hafina:inventory-updated", () => { void loadKitchenInventory(); });
window.WebKasirSync.poll(() => {
  renderOwnerPages();
  void loadKitchenInventory({ rerender: true });
});
// Dipicu halaman Asisten AI setelah Reset Demo.
window.addEventListener("demoreset", () => { void loadForecast(); void loadKitchenInventory(); });
