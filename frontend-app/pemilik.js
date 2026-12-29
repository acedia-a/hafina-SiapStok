const LOW_STOCK_LIMIT = 15;
const DAYS = ["Sen", "Sel", "Rab", "Kam", "Jum", "Sab", "Min"];
const TRANSACTION_DELETE_REQUESTS_KEY = "webkasir_transaction_delete_requests";
const SUMMARY_RANGES = {
  today: { days: 1, sub: "Omzet hari ini" },
  week: { days: 7, sub: "Omzet · 7 hari terakhir" },
  month: { days: 30, sub: "Omzet · 30 hari terakhir" },
};
let selectedSummaryRange = "today";

function renderChart(el, values, opts) {
  const max = opts.max;
  const lines = opts.lines.map((v) => `<div class="gl" style="bottom:${(v / max) * 100}%"><span>${v >= 1000000 ? "1,0 jt" : v / 1000 + " rb"}</span></div>`).join("");
  const bars = values.map((v, i) => `
    <div class="bar-col">
      <span class="tip" style="bottom:${(v / max) * 100}%">${rupiah(v)}</span>
      <div class="bar ${opts.pink ? "bar--pink" : ""} ${opts.sel === i ? "bar--sel" : ""}" style="height:${(v / max) * 100}%"></div>
      <em>${opts.labels?.[i] || DAYS[i]}</em>
    </div>`).join("");
  el.innerHTML = lines + `<div class="bars">${bars}</div>`;
}

function applyRange(key) {
  selectedSummaryRange = key;
  const range = SUMMARY_RANGES[key] || SUMMARY_RANGES.today;
  const today = new Date();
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
  const growth = (current, previous) => previous ? `${(((current - previous) / previous) * 100).toFixed(1).replace(".", ",")}%` : current ? "100,0%" : "0,0%";
  document.getElementById("rangeSub").textContent = range.sub;
  document.getElementById("statTotal").textContent = rupiah(currentTotal);
  document.getElementById("statOrders").textContent = currentRows.length;
  document.getElementById("statAvg").textContent = rupiah(currentAverage);
  document.getElementById("chgTotal").textContent = growth(currentTotal, previousTotal);
  document.getElementById("chgOrders").textContent = growth(currentRows.length, previousRows.length);
  document.getElementById("chgAvg").textContent = growth(currentAverage, previousAverage);
}

const predSelect = document.getElementById("predSelect");
function fillPredictionDates() {
  predSelect.innerHTML = "";
  for (let i = 1; i <= 30; i++) {
    const d = new Date();
    d.setDate(d.getDate() + i);
    const opt = document.createElement("option");
    opt.value = i;
    opt.dataset.dow = (d.getDay() + 6) % 7;
    opt.textContent = d.toLocaleDateString("id-ID", { day: "numeric", month: "long", year: "numeric" });
    predSelect.appendChild(opt);
  }
}
fillPredictionDates();

function applyPrediction() {
  const i = Number(predSelect.value);
  const dow = Number(predSelect.selectedOptions[0].dataset.dow);
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const start = new Date(today);
  start.setDate(start.getDate() - 29);
  const rows = ownerTransactions().filter((transaction) => transaction.date >= dateInputKey(start) && transaction.date <= dateInputKey(today));
  const totalsByDate = new Map();
  rows.forEach((transaction) => totalsByDate.set(transaction.date, (totalsByDate.get(transaction.date) || 0) + Number(transaction.total || 0)));
  const weekdayTotals = Array(7).fill(0);
  const weekdayDays = Array(7).fill(0);
  for (let offset = 0; offset < 30; offset++) {
    const day = new Date(start);
    day.setDate(day.getDate() + offset);
    const weekday = (day.getDay() + 6) % 7;
    weekdayTotals[weekday] += totalsByDate.get(dateInputKey(day)) || 0;
    weekdayDays[weekday] += 1;
  }
  const prediction = weekdayTotals.map((total, index) => weekdayDays[index] ? total / weekdayDays[index] : 0);
  const est = prediction[dow] || 0;
  const max = Math.max(250000, Math.ceil(Math.max(...prediction) / 250000) * 250000);
  document.getElementById("predValue").textContent = rupiah(est);
  renderChart(document.getElementById("predChart"), prediction, { max, lines: [max / 4, max / 2, max * 3 / 4], pink: true, sel: dow });
}

function renderActualChart() {
  const today = new Date();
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
  const today = dateInputKey(new Date());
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
  if (predSelect.options.length) applyPrediction();
}

document.getElementById("rangeSelect").addEventListener("change", (e) => applyRange(e.target.value));
predSelect.addEventListener("change", applyPrediction);
renderOwnerSummary();

const OWNER_PRODUCTS_KEY = "webkasir_products";
const DEFAULT_PRODUCTS = [
  { id: "p1", name: "Bolu Kemojo", description: "Kue tradisional pandan khas Riau, cocok untuk oleh-oleh", category: "Makanan", price: 25000, stock: 20, unit: "kotak", updated: "", icon: "🍰" },
  { id: "p2", name: "Pisang Kipas", description: "Pisang kepok goreng kipas renyah (isi 5 pcs per porsi)", category: "Makanan", price: 25000, stock: 24, unit: "porsi", updated: "", icon: "🍌" },
  { id: "p3", name: "Ketan Talam", description: "Ketan talam lembut lapis durian/pandan khas Melayu Riau", category: "Makanan", price: 45000, stock: 14, unit: "kotak", updated: "", icon: "🍮" },
  { id: "p4", name: "Lopek Bugi", description: "Kue ketan isi inti kelapa gula aren bungkus daun pisang", category: "Makanan", price: 12000, stock: 30, unit: "porsi", updated: "", icon: "🍃" },
  { id: "p5", name: "Es Laksamana Mengamuk", description: "Es mangga kweni, santan gurih, sirup gula & biji selasih", category: "Minuman", price: 18000, stock: 32, unit: "gelas", updated: "", icon: "🥭" },
  { id: "p6", name: "Es Tebak", description: "Es tebak, tape ketan hitam, kolang-kaling, sirup merah & SKM", category: "Minuman", price: 15000, stock: 28, unit: "gelas", updated: "", icon: "🍧" },
  { id: "p7", name: "Kopi Liberika Riau", description: "Kopi Liberika asli Meranti (panas/dingin atau kopi susu)", category: "Minuman", price: 16000, stock: 35, unit: "gelas", updated: "", icon: "☕" },
  { id: "p8", name: "Es Lancang Kuning", description: "Es mangga kweni segar, sirup jeruk, nata de coco & selasih", category: "Minuman", price: 18000, stock: 26, unit: "gelas", updated: "", icon: "🍹" },
  { id: "p9", name: "Roti Jala", description: "Roti jala lembut dengan Kuah Kari Ayam & Kinca Durian", category: "Makanan", price: 20000, stock: 18, unit: "porsi", updated: "", icon: "🥞" },
  { id: "p10", name: "Sagu Lempeng", description: "Sagu Meranti panggang dengan kelapa parut, tahan untuk oleh-oleh", category: "Tambahan", price: 15000, stock: 10, unit: "bungkus", updated: "", icon: "🫓" },
];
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
  "roti jala": ownerPxSprite(`<rect x="1" y="11" width="14" height="2" fill="#1A1614"/><rect x="2" y="10" width="12" height="2" fill="#FFFBF0"/><rect x="3" y="6" width="8" height="5" fill="#F5C438"/><rect x="4" y="7" width="2" height="1" fill="#C98A1A"/><rect x="7" y="7" width="2" height="1" fill="#C98A1A"/><rect x="5" y="9" width="2" height="1" fill="#C98A1A"/><rect x="8" y="9" width="2" height="1" fill="#C98A1A"/><rect x="10" y="4" width="4" height="4" fill="#D63B4C"/><rect x="11" y="5" width="2" height="2" fill="#FF8E53"/><rect x="2" y="4" width="3" height="3" fill="#D99B26"/>`),
  "sagu lempeng": ownerPxSprite(`<rect x="2" y="5" width="12" height="7" fill="#1A1614"/><rect x="3" y="6" width="10" height="5" fill="#E6D2B5"/><rect x="3" y="6" width="10" height="1" fill="#FFF6DF"/><rect x="4" y="8" width="1" height="1" fill="#9E7E58"/><rect x="7" y="7" width="1" height="1" fill="#9E7E58"/><rect x="10" y="9" width="1" height="1" fill="#9E7E58"/><rect x="6" y="10" width="2" height="1" fill="#9E7E58"/><rect x="11" y="7" width="1" height="1" fill="#FFFFFF"/><rect x="5" y="9" width="1" height="1" fill="#FFFFFF"/>`),
};

let productFilter = "Semua";
let productDraft = {};
let cropState = null;
let qrisDraft = null;

function loadProducts() {
  try {
    const saved = JSON.parse(localStorage.getItem(OWNER_PRODUCTS_KEY) || "null");
    return Array.isArray(saved) ? saved : DEFAULT_PRODUCTS.map((product) => ({ ...product }));
  } catch (e) { return DEFAULT_PRODUCTS.map((product) => ({ ...product })); }
}

function saveProducts(products) {
  localStorage.setItem(OWNER_PRODUCTS_KEY, JSON.stringify(products));
  window.WebKasirSync.saveProducts(products).catch(() => showToast("Perubahan belum tersinkron. Pastikan server kasir berjalan."));
}

function isValidProductPhoto(photo) {
  return typeof photo === "string" && /^data:image\/(?:jpeg|png|webp);base64,/i.test(photo);
}

function localDateLabel(date = new Date()) {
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

function openTransactionDeleteReview(requestId) {
  const request = readTransactionDeleteRequests().find((item) => item.id === requestId && item.status === "pending");
  const transaction = request && ownerTransactions().find((item) => item.id === request.transactionId);
  if (!request || !transaction) return showToast("Pesanan tidak ditemukan. Tolak permintaan ini untuk menutupnya.");
  const date = new Date(`${transaction.date}T${transaction.time}:00`).toLocaleDateString("id-ID", { day: "numeric", month: "long", year: "numeric" });
  const items = (transaction.items || []).map((item) => `<div class="owner-detail-item"><span><b>${escapeEmployeeHtml(item.name)}</b><small>${Number(item.qty) || 0} × ${rupiah(item.price)}</small></span><b>${rupiah((Number(item.qty) || 0) * (Number(item.price) || 0))}</b></div>`).join("");
  const cashDetails = transaction.paymentMethod === "Tunai" ? `<div class="owner-detail-line"><span>Uang diterima</span><b>${rupiah(transaction.cashReceived)}</b></div><div class="owner-detail-line"><span>Kembalian</span><b>${rupiah(transaction.change)}</b></div>` : "";
  const requestedAt = request.requestedAt ? new Date(request.requestedAt).toLocaleString("id-ID") : "Waktu tidak diketahui";
  renderOwnerModal(`<div class="owner-modal-backdrop" data-owner-close></div><section class="owner-dialog transaction-delete-review" role="dialog" aria-modal="true" aria-labelledby="transactionDeleteReviewTitle"><header class="owner-dialog-heading"><div><h2 id="transactionDeleteReviewTitle">Tinjau penghapusan pesanan</h2><p>Periksa rincian sebelum menyetujui. Penghapusan akan memperbarui riwayat dan laporan penjualan.</p></div></header><div class="owner-delete-request-meta"><b>${escapeEmployeeHtml(request.requesterName || "Karyawan")}</b><span>${escapeEmployeeHtml(request.requesterEmail || "Email tidak tersedia")} · ${requestedAt}</span></div><div class="owner-transaction-review-title"><b>${escapeEmployeeHtml(transaction.id)}</b><span>${date} · ${escapeEmployeeHtml(transaction.time)}</span></div><div class="owner-detail-columns"><section><h3>RINCIAN PESANAN</h3>${items || "Tidak ada rincian menu."}<div class="owner-detail-total"><b>Total pesanan</b><b>${rupiah(transaction.total)}</b></div></section><section><h3>PEMBAYARAN</h3><div class="owner-detail-line"><span>Metode pembayaran</span><b>${escapeEmployeeHtml(transaction.paymentMethod)}</b></div><div class="owner-detail-line"><span>Status pembayaran</span><b>Diterima</b></div>${cashDetails}</section></div><p class="owner-form-error" id="transactionDeleteReviewError" role="alert"></p><footer class="owner-dialog-actions"><button type="button" class="owner-outline-btn" data-owner-close>Kembali</button><button type="button" class="admin-delete-btn" data-transaction-delete-confirm="${escapeEmployeeHtml(request.id)}">Setujui &amp; hapus pesanan</button></footer></section>`);
}

async function approveTransactionDeleteRequest(requestId) {
  const button = document.querySelector("[data-transaction-delete-confirm]");
  const error = document.getElementById("transactionDeleteReviewError");
  const requests = readTransactionDeleteRequests();
  const request = requests.find((item) => item.id === requestId && item.status === "pending");
  const transactions = ownerTransactions();
  const transaction = request && transactions.find((item) => item.id === request.transactionId);
  if (!request || !transaction) {
    if (error) error.textContent = "Pesanan ini sudah tidak tersedia. Tutup dialog dan tolak permintaan untuk menutupnya.";
    return;
  }
  if (button) button.disabled = true;
  try {
    await window.WebKasirSync.saveShared("webkasir_transactions", transactions.filter((item) => item.id !== request.transactionId));
    request.status = "approved";
    request.reviewedAt = new Date().toISOString();
    request.reviewedBy = "pemilik";
    await window.WebKasirSync.saveShared(TRANSACTION_DELETE_REQUESTS_KEY, requests);
    closeOwnerModal();
    renderOwnerHistory();
    renderOwnerSummary();
    renderFinance();
    renderOwnerEmployees();
    showToast(`Pesanan ${request.transactionId} dihapus setelah disetujui.`);
  } catch (saveError) {
    if (error) error.textContent = saveError.message || "Penghapusan belum tersinkron. Coba lagi saat server kasir terhubung.";
    if (button) button.disabled = false;
  }
}

function dateInputKey(date) {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
}

function renderOwnerHistory() {
  const from = document.getElementById("historyFrom").value;
  const to = document.getElementById("historyTo").value;
  const transactions = ownerTransactions().filter((transaction) => transaction.date >= from && transaction.date <= to)
    .sort((a, b) => `${b.date} ${b.time}`.localeCompare(`${a.date} ${a.time}`));
  const total = transactions.reduce((sum, transaction) => sum + transaction.total, 0);
  document.getElementById("ownerSalesTotal").textContent = rupiah(total);
  document.getElementById("ownerOrderCount").textContent = transactions.length.toLocaleString("id-ID");
  document.getElementById("ownerAverageOrder").textContent = rupiah(transactions.length ? total / transactions.length : 0);
  document.getElementById("ownerSalesPeriod").textContent = `Selama ${new Date(`${from}T00:00:00`).toLocaleDateString("id-ID", { day: "numeric", month: "short" })}–${new Date(`${to}T00:00:00`).toLocaleDateString("id-ID", { day: "numeric", month: "short", year: "numeric" })}`;
  document.getElementById("ownerTransactionCount").textContent = `${transactions.length.toLocaleString("id-ID")} transaksi`;
  document.getElementById("ownerHistoryRows").innerHTML = transactions.length ? transactions.map((transaction) => {
    const d = new Date(`${transaction.date}T${transaction.time}:00`);
    return `<tr data-owner-transaction="${transaction.id}" tabindex="0"><td>${d.toLocaleDateString("id-ID", { day: "numeric", month: "short" })} · ${transaction.time}</td><td><b>${transaction.id}</b></td><td>${transaction.employee || "Karyawan"}</td><td><span class="history-payment">${transaction.paymentMethod}</span></td><td><b>${rupiah(transaction.total)}</b></td></tr>`;
  }).join("") : `<tr><td class="history-empty" colspan="5">Belum ada transaksi pada periode ini.</td></tr>`;
}

function renderOwnerProducts() {
  const q = document.getElementById("productSearch").value.trim().toLowerCase();
  const products = loadProducts().filter((product) => (productFilter === "Semua" || product.category === productFilter) && String(product.name || "").toLowerCase().includes(q));
  document.getElementById("productCount").textContent = `${products.length} produk`;
  renderLowStock();
  document.getElementById("productFooterCount").textContent = `Menampilkan ${products.length} produk`;
  document.getElementById("productRows").innerHTML = products.length ? products.map((product) => `
    <tr><td><div class="owner-product-name"><span class="owner-product-thumb">${isValidProductPhoto(product.photo) ? `<img src="${product.photo}" alt="" />` : OWNER_PRODUCT_SPRITES[String(product.name || "").trim().toLowerCase()] || product.icon || "🍽️"}</span><span><b>${product.name}</b><small>${product.description || ""}</small></span></div></td><td>${product.category}</td><td><b>${rupiah(product.price)}</b></td><td>${product.stock ?? 0} ${product.unit || "porsi"}</td><td>${product.updated || localDateLabel()}</td><td><button class="admin-delete-btn product-delete-btn" type="button" data-product-delete="${escapeEmployeeHtml(product.id)}" aria-label="Hapus ${escapeEmployeeHtml(product.name)}">Hapus</button></td></tr>`).join("") : `<tr><td class="history-empty" colspan="6">Produk tidak ditemukan.</td></tr>`;
}

function renderLowStock() {
  const low = loadProducts().filter((product) => Number(product.stock) <= LOW_STOCK_LIMIT)
    .sort((a, b) => Number(a.stock) - Number(b.stock)).slice(0, 4);
  document.getElementById("lowStockList").innerHTML = low.length
    ? low.map((product) => `<li><span class="dot" style="background:#b8643c;width:8px;height:8px"></span>${escapeEmployeeHtml(product.name)} tersisa ${Number(product.stock)} ${escapeEmployeeHtml(product.unit || "porsi")}.</li>`).join("")
    : "<li>Stok semua produk masih aman.</li>";
}

function readFinanceTransactions() {
  const today = dateInputKey(new Date());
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
  renderOwnerModal(`<div class="owner-modal-backdrop" data-owner-close></div><section class="owner-dialog expense-dialog" role="dialog" aria-modal="true" aria-labelledby="expenseTitle"><header class="owner-dialog-heading"><div><h2 id="expenseTitle">Tambah Pengeluaran</h2><p>Catat pengeluaran operasional toko.</p></div></header><form id="expenseForm"><label class="owner-form-field">Tanggal<input type="date" id="expenseDate" required value="${dateInputKey(new Date())}" /></label><label class="owner-form-field">Catatan pengeluaran<input type="text" id="expenseNote" maxlength="120" required placeholder="Contoh: Beli bahan baku" /></label><label class="owner-form-field">Nominal<div class="owner-price-input"><span>Rp</span><input type="number" id="expenseAmount" min="1" step="1" required placeholder="0" /></div></label><p class="owner-form-error" id="expenseError" role="alert"></p><footer class="owner-dialog-actions"><button type="button" class="owner-outline-btn" data-owner-close>Batal</button><button type="submit" class="owner-primary-btn">Simpan</button></footer></form></section>`);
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

function renderProductForm() {
  const imagePanel = productDraft.photo
    ? `<button class="product-photo-preview" type="button" data-owner-action="recrop"><img src="${productDraft.photo}" alt="Pratinjau foto produk" /><span><b>${productDraft.photoName || "Foto produk"}</b><small>Tekan untuk pratinjau</small></span></button>`
    : `<div class="product-photo-empty"><span class="photo-placeholder">▧</span><span><b>Pilih foto produk</b><small>PNG atau JPG, maksimal 5 MB · Wajib diisi</small></span><button type="button" class="owner-outline-btn" data-owner-action="browse">Pilih foto</button></div>`;
  renderOwnerModal(`
    <div class="owner-modal-backdrop" data-owner-close></div>
    <section class="owner-dialog product-dialog" role="dialog" aria-modal="true" aria-labelledby="productDialogTitle">
      <header class="owner-dialog-heading"><div><h2 id="productDialogTitle">Tambah produk</h2><p>Lengkapi informasi menu yang akan dijual.</p></div></header>
      <form id="productForm" novalidate>
        <label class="owner-form-field">Nama produk<input id="draftName" required maxlength="60" placeholder="Contoh: Bolu Kemojo Durian" value="${productDraft.name || ""}" /></label>
        <div class="owner-form-grid"><label class="owner-form-field">Kategori<select id="draftCategory" required><option value="">Pilih kategori</option>${["Makanan", "Minuman", "Tambahan"].map((category) => `<option ${productDraft.category === category ? "selected" : ""}>${category}</option>`).join("")}</select></label><label class="owner-form-field">Harga<div class="owner-price-input"><span>Rp</span><input id="draftPrice" type="number" min="1" required placeholder="0" value="${productDraft.price || ""}" /></div></label></div>
        <label class="owner-form-field">Deskripsi<textarea id="draftDescription" rows="3" maxlength="120" placeholder="Tulis keterangan produk...">${productDraft.description || ""}</textarea></label>
        <div class="owner-form-field">Foto produk${imagePanel}<input id="productPhotoInput" type="file" accept="image/png,image/jpeg" hidden /><p class="owner-form-error" id="productFormError" role="alert"></p></div>
        <footer class="owner-dialog-actions"><button type="button" class="owner-outline-btn" data-owner-close>Batal</button><button type="submit" class="owner-primary-btn">Simpan produk</button></footer>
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

function openProductForm() {
  productDraft = { name: "", category: "", price: "", description: "", photo: "", photoName: "" };
  renderProductForm();
}

function saveNewProduct() {
  const error = document.getElementById("productFormError");
  if (!productDraft.name.trim()) { error.textContent = "Nama produk wajib diisi."; return; }
  if (!productDraft.category) { error.textContent = "Pilih kategori produk."; return; }
  if (!(Number(productDraft.price) > 0)) { error.textContent = "Masukkan harga produk yang valid."; return; }
  if (!isValidProductPhoto(productDraft.photo)) { error.textContent = "Pilih foto produk dan pastikan pratinjau gambar berhasil dibuat."; return; }
  const products = loadProducts();
  products.unshift({ id: `p-${Date.now()}`, name: productDraft.name.trim(), description: productDraft.description.trim(), category: productDraft.category, price: Number(productDraft.price), stock: 0, unit: productDraft.category === "Minuman" ? "gelas" : "porsi", updated: localDateLabel(), photo: productDraft.photo });
  saveProducts(products);
  closeOwnerModal();
  renderOwnerProducts();
  showToast("Produk berhasil ditambahkan.");
}

function resetHistoryPeriod() {
  document.getElementById("historyFrom").value = dateInputKey(new Date(Date.now() - 6 * 86400000));
  document.getElementById("historyTo").value = dateInputKey(new Date());
}
resetHistoryPeriod();
document.getElementById("historyFrom").addEventListener("change", renderOwnerHistory);
document.getElementById("historyTo").addEventListener("change", renderOwnerHistory);
document.getElementById("downloadHistory").addEventListener("click", () => {
  const rows = ownerTransactions().filter((transaction) => transaction.date >= document.getElementById("historyFrom").value && transaction.date <= document.getElementById("historyTo").value);
  const csv = [["Tanggal", "Waktu", "No. Pesanan", "Karyawan", "Pembayaran", "Total"], ...rows.map((transaction) => [transaction.date, transaction.time, transaction.id, transaction.employee || "Karyawan", transaction.paymentMethod, transaction.total])]
    .map((row) => row.map((cell) => `"${String(cell).replace(/"/g, '""')}"`).join(",")).join("\n");
  const link = document.createElement("a");
  link.href = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" }));
  link.download = "riwayat-penjualan.csv";
  link.click();
  URL.revokeObjectURL(link.href);
});
document.getElementById("ownerHistoryRows").addEventListener("click", (e) => {
  const row = e.target.closest("[data-owner-transaction]");
  if (row) {
    const transaction = ownerTransactions().find((item) => item.id === row.dataset.ownerTransaction);
    if (!transaction) return;
    const date = new Date(`${transaction.date}T${transaction.time}:00`).toLocaleDateString("id-ID", { day: "numeric", month: "short", year: "numeric" });
    const itemRows = (transaction.items || []).map((item) => `<div class="owner-detail-item"><span><b>${item.name}</b><small>${item.qty} × ${rupiah(item.price)}</small></span><b>${rupiah(item.qty * item.price)}</b></div>`).join("");
    renderOwnerModal(`<div class="owner-modal-backdrop" data-owner-close></div><section class="owner-dialog owner-transaction-dialog" role="dialog" aria-modal="true"><header class="owner-dialog-heading"><div><h2>Detail pesanan</h2><p>${date} · ${transaction.time}</p></div><b class="owner-transaction-id">${transaction.id}</b></header><div class="owner-detail-columns"><section><h3>RINGKASAN MENU</h3>${itemRows || "Tidak ada rincian menu."}<div class="owner-detail-total"><b>Subtotal</b><b>${rupiah(transaction.total)}</b></div></section><section><h3>RINGKASAN PEMBAYARAN</h3><div class="owner-detail-line"><span>Karyawan</span><b>${transaction.employee || "Karyawan"}</b></div><div class="owner-detail-line"><span>Metode pembayaran</span><b>${transaction.paymentMethod}</b></div><div class="owner-detail-line"><span>Total dibayar</span><b>${rupiah(transaction.total)}</b></div>${transaction.paymentMethod === "Tunai" ? `<div class="owner-detail-line"><span>Uang diterima</span><b>${rupiah(transaction.cashReceived)}</b></div><div class="owner-detail-line"><span>Kembalian</span><b>${rupiah(transaction.change)}</b></div>` : `<div class="owner-detail-line"><span>Status pembayaran</span><b>Diterima</b></div>`}</section></div><footer class="owner-dialog-actions"><button class="owner-primary-btn" data-owner-close type="button">Tutup</button></footer></section>`);
  }
});
document.getElementById("ownerHistoryRows").addEventListener("keydown", (e) => {
  if (e.key === "Enter" && e.target.matches("[data-owner-transaction]")) e.target.click();
});
document.getElementById("productSearch").addEventListener("input", renderOwnerProducts);
document.getElementById("productRows").addEventListener("click", (event) => {
  const button = event.target.closest("[data-product-delete]");
  if (!button) return;
  const productId = button.dataset.productDelete;
  const products = loadProducts();
  const product = products.find((item) => String(item.id) === productId);
  if (!product) return;
  if (!window.confirm(`Hapus produk “${product.name}”? Produk ini tidak dapat dipulihkan.`)) return;
  saveProducts(products.filter((item) => String(item.id) !== productId));
  renderOwnerProducts();
  showToast(`Produk ${product.name} dihapus.`);
});
document.getElementById("productFilters").addEventListener("click", (e) => {
  const filter = e.target.closest("[data-product-filter]");
  if (!filter) return;
  productFilter = filter.dataset.productFilter;
  document.querySelectorAll("[data-product-filter]").forEach((button) => button.classList.toggle("active", button === filter));
  renderOwnerProducts();
});
document.getElementById("addProductButton").addEventListener("click", openProductForm);
document.getElementById("ownerModal").addEventListener("click", (e) => {
  const deleteConfirm = e.target.closest("[data-transaction-delete-confirm]");
  if (deleteConfirm) {
    void approveTransactionDeleteRequest(deleteConfirm.dataset.transactionDeleteConfirm);
    return;
  }
  const action = e.target.closest("[data-owner-action]")?.dataset.ownerAction;
  if (e.target.closest("[data-owner-close]")) return closeOwnerModal();
  if (action === "browse") return document.getElementById("productPhotoInput").click();
  if (action === "recrop") {
    const image = new Image();
    image.onload = () => openCrop(productDraft.photo, image, productDraft.photoName || "Foto produk");
    image.src = productDraft.photo;
    return;
  }
  if (action === "cancel-crop") return renderProductForm();
  if (action === "use-crop") return useCroppedPhoto();
});
document.getElementById("ownerModal").addEventListener("input", (e) => {
  if (e.target.id === "draftName") productDraft.name = e.target.value;
  if (e.target.id === "draftCategory") productDraft.category = e.target.value;
  if (e.target.id === "draftPrice") productDraft.price = e.target.value;
  if (e.target.id === "draftDescription") productDraft.description = e.target.value;
  if (e.target.id === "cropZoom") { cropState.zoom = Number(e.target.value); layoutCropImage(); }
});
document.getElementById("ownerModal").addEventListener("change", (e) => {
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
document.getElementById("ownerModal").addEventListener("submit", (e) => {
  if (e.target.id !== "productForm") return;
  e.preventDefault();
  productDraft.name = document.getElementById("draftName").value;
  productDraft.category = document.getElementById("draftCategory").value;
  productDraft.price = document.getElementById("draftPrice").value;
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
document.addEventListener("keydown", (e) => { if (e.key === "Escape" && document.getElementById("ownerModal").classList.contains("is-open")) closeOwnerModal(); });
document.getElementById("transactionDeleteRequestList").addEventListener("click", async (event) => {
  const approveButton = event.target.closest("[data-transaction-delete-approve]");
  const rejectButton = event.target.closest("[data-transaction-delete-reject]");
  if (!approveButton && !rejectButton) return;
  const requestId = approveButton?.dataset.transactionDeleteApprove || rejectButton.dataset.transactionDeleteReject;
  const requests = readTransactionDeleteRequests();
  const request = requests.find((item) => item.id === requestId && item.status === "pending");
  if (!request) return;
  if (approveButton) {
    return openTransactionDeleteReview(requestId);
  }
  request.status = "rejected";
  request.reviewedAt = new Date().toISOString();
  request.reviewedBy = "pemilik";
  try {
    await window.WebKasirSync.saveShared(TRANSACTION_DELETE_REQUESTS_KEY, requests);
    renderOwnerEmployees();
    showToast(`Permintaan hapus pesanan ${request.transactionId} ditolak.`);
  } catch (error) {
    showToast(error.message || "Keputusan belum tersinkron. Coba lagi saat server kasir terhubung.");
  }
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

window.addEventListener("daychange", () => {
  fillPredictionDates();
  resetHistoryPeriod();
  renderOwnerSummary();
  renderOwnerHistory();
  renderOwnerProducts();
  renderFinance();
});
window.addEventListener("ownerviewshow", (e) => {
  if (e.detail === "history") renderOwnerHistory();
  if (e.detail === "products") renderOwnerProducts();
  if (e.detail === "finance") renderFinance();
  if (e.detail === "employees") renderOwnerEmployees();
});
window.addEventListener("storage", (e) => {
  if (e.key === OWNER_PRODUCTS_KEY) renderOwnerProducts();
  if (["webkasir_transactions", "webkasir_expenses"].includes(e.key)) {
    renderFinance();
    renderOwnerHistory();
    if (e.key === "webkasir_transactions") renderOwnerSummary();
  }
  if (["webkasir_transactions", "webkasir_users", ACCOUNT_CHANGE_REQUESTS_KEY, PASSWORD_REQUESTS_KEY, TRANSACTION_DELETE_REQUESTS_KEY].includes(e.key)) renderOwnerEmployees();
});
window.addEventListener("focus", () => {
  renderFinance();
  renderOwnerHistory();
  renderOwnerEmployees();
});
document.addEventListener("visibilitychange", () => {
  if (!document.hidden) {
    renderOwnerSummary();
    renderFinance();
    renderOwnerHistory();
    renderOwnerEmployees();
  }
});
window.WebKasirSync.loadState().then(async (state) => {
  if (!state.productsInitialized) {
    await window.WebKasirSync.saveProducts(loadProducts());
  } else {
    localStorage.setItem(OWNER_PRODUCTS_KEY, JSON.stringify(state.products || []));
    renderOwnerProducts();
  }
  if (!state.transactionsInitialized) {
    try {
      await window.WebKasirSync.migrateTransactions(ownerTransactions());
    } catch (error) {
      if (error.message.includes("sudah tersimpan")) {
        const latest = await window.WebKasirSync.loadState();
        localStorage.setItem("webkasir_transactions", JSON.stringify(latest.transactions || []));
      }
    }
  } else {
    localStorage.setItem("webkasir_transactions", JSON.stringify(state.transactions || []));
  }
  renderFinance();
  renderOwnerHistory();
  renderOwnerSummary();
}).catch(() => showToast("Server bersama tidak terhubung. Data ini hanya tersimpan di laptop ini."));
window.WebKasirSync.poll((state) => {
  if (state.productsInitialized) {
    localStorage.setItem(OWNER_PRODUCTS_KEY, JSON.stringify(state.products || []));
    renderOwnerProducts();
  }
  if (state.transactionsInitialized) {
    localStorage.setItem("webkasir_transactions", JSON.stringify(state.transactions || []));
    renderFinance();
    renderOwnerHistory();
    renderOwnerSummary();
  }
});
renderOwnerHistory();
renderOwnerProducts();
renderFinance();
renderOwnerEmployees();
