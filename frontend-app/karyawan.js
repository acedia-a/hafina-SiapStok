const pxSprite = (rects) => `<svg class="px-svg px-food-sprite" viewBox="0 0 16 16" shape-rendering="crispEdges" aria-hidden="true">${rects}</svg>`;

const MENU = [
  { id: "bolu-kemojo", name: "Bolu Kemojo", desc: "Kue tradisional pandan khas Riau, cocok untuk oleh-oleh", short: "Bolu pandan khas Riau", price: 25000, cat: "Makanan", img: pxSprite(`<rect x="4" y="3" width="8" height="2" fill="#1A1614"/><rect x="2" y="5" width="12" height="6" fill="#1A1614"/><rect x="4" y="11" width="8" height="2" fill="#1A1614"/><rect x="4" y="4" width="8" height="8" fill="#2EA05F"/><rect x="3" y="5" width="10" height="6" fill="#3CC476"/><rect x="6" y="6" width="4" height="4" fill="#1A1614"/><rect x="7" y="7" width="2" height="2" fill="#FFF6DF"/><rect x="4" y="6" width="1" height="1" fill="#F5C438"/><rect x="11" y="6" width="1" height="1" fill="#F5C438"/><rect x="5" y="10" width="1" height="1" fill="#F5C438"/><rect x="10" y="9" width="1" height="1" fill="#F5C438"/><rect x="7" y="4" width="2" height="1" fill="#90E6AD"/>`) },
  { id: "pisang-kipas", name: "Pisang Kipas", desc: "Pisang kepok goreng kipas renyah (isi 5 pcs per porsi)", short: "Isi 5 pcs per porsi", price: 25000, cat: "Makanan", img: pxSprite(`<rect x="2" y="11" width="12" height="2" fill="#1A1614"/><rect x="3" y="10" width="10" height="2" fill="#FFFBF0"/><rect x="3" y="6" width="4" height="5" fill="#D98A1C"/><rect x="4" y="4" width="2" height="6" fill="#F5C438"/><rect x="6" y="5" width="4" height="6" fill="#C97914"/><rect x="7" y="3" width="2" height="7" fill="#FFDC66"/><rect x="9" y="6" width="4" height="5" fill="#D98A1C"/><rect x="10" y="4" width="2" height="6" fill="#F5C438"/><rect x="6" y="10" width="4" height="1" fill="#7D4912"/>`) },
  { id: "ketan-talam", name: "Ketan Talam", desc: "Ketan talam lembut lapis durian/pandan khas Melayu Riau", short: "Lapis durian/pandan", price: 45000, cat: "Makanan", img: pxSprite(`<rect x="2" y="4" width="12" height="9" fill="#1A1614"/><rect x="3" y="5" width="10" height="3" fill="#F5C438"/><rect x="4" y="5" width="4" height="1" fill="#FFF0A8"/><rect x="3" y="8" width="10" height="1" fill="#2EA05F"/><rect x="3" y="9" width="10" height="3" fill="#FFFBF0"/><rect x="4" y="10" width="2" height="1" fill="#E6D8BE"/><rect x="9" y="11" width="2" height="1" fill="#E6D8BE"/><rect x="1" y="12" width="14" height="1" fill="#1A1614"/>`) },
  { id: "lopek-bugi", name: "Lopek Bugi", desc: "Kue ketan isi inti kelapa gula aren bungkus daun pisang", short: "Bungkus daun pisang", price: 12000, cat: "Makanan", img: pxSprite(`<rect x="7" y="2" width="2" height="2" fill="#1A1614"/><rect x="6" y="4" width="4" height="2" fill="#2EA05F"/><rect x="4" y="6" width="8" height="3" fill="#24854E"/><rect x="2" y="9" width="12" height="4" fill="#1E6B3E"/><rect x="2" y="12" width="12" height="1" fill="#1A1614"/><rect x="7" y="3" width="2" height="9" fill="#52C982"/><rect x="4" y="9" width="8" height="1" fill="#F5C438"/><rect x="6" y="10" width="4" height="1" fill="#B5653F"/>`) },
  { id: "es-laksamana-mengamuk", name: "Es Laksamana Mengamuk", desc: "Es mangga kweni, santan gurih, sirup gula & biji selasih", short: "Mangga kweni & santan", price: 18000, cat: "Minuman", img: pxSprite(`<rect x="10" y="1" width="2" height="4" fill="#2EA05F"/><rect x="4" y="4" width="8" height="10" fill="#1A1614"/><rect x="5" y="5" width="6" height="2" fill="#FFFBF0"/><rect x="5" y="7" width="6" height="6" fill="#F5B82E"/><rect x="6" y="8" width="2" height="2" fill="#FFE885"/><rect x="9" y="9" width="1" height="1" fill="#1A1614"/><rect x="6" y="11" width="1" height="1" fill="#1A1614"/><rect x="9" y="12" width="1" height="1" fill="#1A1614"/><rect x="5" y="6" width="2" height="1" fill="#BCE3FA"/>`) },
  { id: "es-tebak", name: "Es Tebak", desc: "Es tebak, tape ketan hitam, kolang-kaling, sirup merah & SKM", short: "Sirup merah & tape ketan", price: 15000, cat: "Minuman", img: pxSprite(`<rect x="9" y="1" width="2" height="4" fill="#D63B4C"/><rect x="4" y="4" width="8" height="10" fill="#1A1614"/><rect x="5" y="5" width="6" height="2" fill="#FFFFFF"/><rect x="5" y="7" width="6" height="6" fill="#E84D67"/><rect x="6" y="8" width="2" height="2" fill="#4A2545"/><rect x="9" y="9" width="1" height="2" fill="#FFF6DF"/><rect x="6" y="11" width="3" height="1" fill="#FFEBA8"/><rect x="5" y="7" width="6" height="1" fill="#FF9BAD"/>`) },
  { id: "kopi-liberika-riau", name: "Kopi Liberika Riau", desc: "Kopi Liberika asli Meranti (panas/dingin atau kopi susu)", short: "Kopi asli Meranti", price: 16000, cat: "Minuman", img: pxSprite(`<rect x="5" y="2" width="1" height="2" fill="#B8AA9E"/><rect x="8" y="1" width="1" height="3" fill="#B8AA9E"/><rect x="3" y="5" width="9" height="8" fill="#1A1614"/><rect x="12" y="6" width="2" height="5" fill="#1A1614"/><rect x="12" y="7" width="1" height="3" fill="#FFF6DF"/><rect x="4" y="6" width="7" height="6" fill="#FFFBF0"/><rect x="4" y="6" width="7" height="2" fill="#5E361E"/><rect x="5" y="6" width="3" height="1" fill="#B57B52"/><rect x="2" y="13" width="11" height="1" fill="#1A1614"/>`) },
  { id: "es-lancang-kuning", name: "Es Lancang Kuning", desc: "Es mangga kweni segar, sirup jeruk, nata de coco & selasih", short: "Segar kuning cerah", price: 18000, cat: "Minuman", img: pxSprite(`<rect x="10" y="1" width="2" height="4" fill="#FF8E53"/><rect x="8" y="2" width="3" height="2" fill="#F5C438"/><rect x="4" y="4" width="8" height="10" fill="#1A1614"/><rect x="5" y="5" width="6" height="8" fill="#F7CE46"/><rect x="5" y="5" width="6" height="2" fill="#FFF3B0"/><rect x="6" y="8" width="2" height="2" fill="#FFFFFF"/><rect x="9" y="10" width="1" height="1" fill="#FFFFFF"/><rect x="7" y="11" width="1" height="1" fill="#1A1614"/><rect x="9" y="7" width="1" height="1" fill="#1A1614"/>`) },
  { id: "roti-jala", name: "Roti Jala", desc: "Roti jala lembut dengan Kuah Kari Ayam & Kinca Durian", short: "Kari ayam & kinca durian", price: 20000, cat: "Makanan", img: pxSprite(`<rect x="1" y="11" width="14" height="2" fill="#1A1614"/><rect x="2" y="10" width="12" height="2" fill="#FFFBF0"/><rect x="3" y="6" width="8" height="5" fill="#F5C438"/><rect x="4" y="7" width="2" height="1" fill="#C98A1A"/><rect x="7" y="7" width="2" height="1" fill="#C98A1A"/><rect x="5" y="9" width="2" height="1" fill="#C98A1A"/><rect x="8" y="9" width="2" height="1" fill="#C98A1A"/><rect x="10" y="4" width="4" height="4" fill="#D63B4C"/><rect x="11" y="5" width="2" height="2" fill="#FF8E53"/><rect x="2" y="4" width="3" height="3" fill="#D99B26"/>`) },
  { id: "sagu-lempeng", name: "Sagu Lempeng", desc: "Sagu Meranti panggang dengan kelapa parut, tahan untuk oleh-oleh", short: "Oleh-oleh tahan lama", price: 15000, cat: "Tambahan", img: pxSprite(`<rect x="2" y="5" width="12" height="7" fill="#1A1614"/><rect x="3" y="6" width="10" height="5" fill="#E6D2B5"/><rect x="3" y="6" width="10" height="1" fill="#FFF6DF"/><rect x="4" y="8" width="1" height="1" fill="#9E7E58"/><rect x="7" y="7" width="1" height="1" fill="#9E7E58"/><rect x="10" y="9" width="1" height="1" fill="#9E7E58"/><rect x="6" y="10" width="2" height="1" fill="#9E7E58"/><rect x="11" y="7" width="1" height="1" fill="#FFFFFF"/><rect x="5" y="9" width="1" height="1" fill="#FFFFFF"/>`) },
];

function isValidProductPhoto(photo) {
  return typeof photo === "string" && /^data:image\/(?:jpeg|png|webp);base64,/i.test(photo);
}

function getMenuCatalog() {
  let products = null;
  try {
    const raw = localStorage.getItem("webkasir_products");
    if (raw !== null) {
      const saved = JSON.parse(raw);
      if (Array.isArray(saved)) products = saved;
    }
  } catch (e) {}
  if (products === null) return MENU.map((item) => ({ ...item }));
  return products.map((product) => {
    const existing = MENU.find((item) => item.name.toLowerCase() === String(product.name || "").toLowerCase());
    const description = product.description || existing?.desc || "";
    return {
      id: product.id,
      name: product.name,
      desc: description,
      short: description,
      price: Number(product.price) || existing?.price || 0,
      cat: product.category || existing?.cat || "Makanan",
      img: isValidProductPhoto(product.photo) ? `<img src="${product.photo}" alt="${product.name}" />` : existing?.img || `<span>${product.icon || "🍽️"}</span>`,
    };
  });
}

const cart = new Map();
let activeCat = "Semua";

const icPlus = `<svg class="i" viewBox="0 0 24 24"><path d="M12 5v14M5 12h14"/></svg>`;

function renderMenu() {
  const q = document.getElementById("searchInput").value.trim().toLowerCase();
  const list = getMenuCatalog().filter((m) => (activeCat === "Semua" || m.cat === activeCat) && m.name.toLowerCase().includes(q));
  document.getElementById("menuCount").textContent = `${list.length} menu tersedia`;
  document.getElementById("menuGrid").innerHTML = list.length
    ? list.map((m) => `
      <article class="card item" data-testid="menu-item-${m.id}">
        <div class="thumb">${m.img}</div>
        <h3>${m.name}</h3>
        <p>${m.desc}</p>
        <div class="item__foot"><span class="price">${rupiah(m.price)}</span>
          <button class="add" data-add="${m.id}" aria-label="Tambah ${m.name}" data-testid="add-${m.id}-button">${icPlus}</button></div>
      </article>`).join("")
    : `<div class="empty">Menu tidak ditemukan.</div>`;
}

function renderCart() {
  const catalog = getMenuCatalog();
  const items = [...cart.entries()].map(([id, qty]) => {
    const item = catalog.find((menu) => String(menu.id) === String(id));
    if (!item) {
      cart.delete(id);
      return null;
    }
    return { ...item, price: Number(item.price) || 0, qty };
  }).filter(Boolean);
  const total = items.reduce((sum, item) => sum + item.price * item.qty, 0);
  document.getElementById("cartCount").textContent = `${items.length} menu dipilih`;
  document.getElementById("cartTotal").textContent = rupiah(total);
  document.getElementById("payBtn").disabled = items.length === 0;
  document.getElementById("cartList").innerHTML = items.length
    ? items.map((it) => `
      <div class="ci" data-testid="cart-item-${it.id}">
        <div class="ci__thumb">${it.img}</div>
        <div class="ci__info"><b>${it.name}</b><small>${it.short}</small><span class="price">${rupiah(it.price * it.qty)}</span></div>
        <div class="qty"><button data-dec="${it.id}" aria-label="Kurangi" data-testid="cart-dec-${it.id}">−</button><span>${it.qty}</span><button data-inc="${it.id}" aria-label="Tambah" data-testid="cart-inc-${it.id}">+</button></div>
      </div>`).join("")
    : `<div class="cart__empty">Belum ada menu dipilih.</div>`;
}

function removeUnavailableCartItems() {
  const availableIds = new Set(getMenuCatalog().map((item) => item.id));
  for (const id of cart.keys()) {
    if (!availableIds.has(id)) cart.delete(id);
  }
}

document.getElementById("menuGrid").addEventListener("click", (e) => {
  const btn = e.target.closest("[data-add]");
  if (!btn) return;
  const id = btn.dataset.add;
  const item = getMenuCatalog().find((menu) => String(menu.id) === String(id));
  if (!item) {
    renderMenu();
    return showToast("Menu sudah berubah. Silakan pilih menu yang tersedia.");
  }
  cart.set(id, (cart.get(id) || 0) + 1);
  renderCart();
  showToast(`${item.name} ditambahkan.`);
});

document.getElementById("cartList").addEventListener("click", (e) => {
  const inc = e.target.closest("[data-inc]");
  const dec = e.target.closest("[data-dec]");
  if (inc) cart.set(inc.dataset.inc, cart.get(inc.dataset.inc) + 1);
  if (dec) {
    const id = dec.dataset.dec;
    const q = cart.get(id) - 1;
    if (q <= 0) cart.delete(id); else cart.set(id, q);
  }
  renderCart();
});

document.getElementById("chips").addEventListener("click", (e) => {
  const chip = e.target.closest(".chip");
  if (!chip) return;
  document.querySelectorAll(".chip").forEach((c) => c.classList.toggle("active", c === chip));
  activeCat = chip.dataset.cat;
  renderMenu();
});

document.getElementById("searchInput").addEventListener("input", renderMenu);
window.addEventListener("storage", (e) => {
  if (["webkasir_transactions", TRANSACTION_DELETE_REQUESTS_KEY].includes(e.key)) renderHistory();
  if (e.key === "webkasir_products") {
    renderMenu();
    renderCart();
  }
  if (["webkasir_qris", "webkasir_bank_account"].includes(e.key)) {
    const modal = document.getElementById("paymentModal");
    const qrisViewOpen = modal.querySelector('[data-testid="qris-modal"]');
    const noncashViewOpen = modal.querySelector('[data-testid="payment-dialog"]') && paymentMethod === "noncash";
    if (modal.classList.contains("is-open") && (qrisViewOpen || noncashViewOpen)) {
      renderPaymentModal(qrisViewOpen ? "qris" : "payment");
    }
  }
});
document.getElementById("clearSearch").addEventListener("click", () => {
  document.getElementById("searchInput").value = "";
  renderMenu();
});

let paymentMethod = "cash";
let noncashMethod = "";
let cashReceived = 0;
let receiptAfterPayment = true;
let paymentSuccessTimer;
let paymentSuccessDeadline = 0;
let pendingTransactionRequestId = null;

function cartTotalAmount() {
  const catalog = getMenuCatalog();
  return [...cart.entries()].reduce((sum, [id, qty]) => {
    const item = catalog.find((menu) => menu.id === id);
    return sum + item.price * qty;
  }, 0);
}

function localDateKey(date = new Date()) {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

function storedTransactions() {
  try { return JSON.parse(localStorage.getItem("webkasir_transactions") || "[]"); }
  catch (e) { return []; }
}

const TRANSACTION_DELETE_REQUESTS_KEY = "webkasir_transaction_delete_requests";

function historyTransactions() {
  const session = currentEmployeeSession();
  return storedTransactions().filter((transaction) => employeeOwnsTransaction(transaction, session));
}

function readTransactionDeleteRequests() {
  try {
    const requests = JSON.parse(localStorage.getItem(TRANSACTION_DELETE_REQUESTS_KEY) || "[]");
    return Array.isArray(requests) ? requests : [];
  } catch (error) { return []; }
}

function currentEmployeeSession() {
  try { return JSON.parse(localStorage.getItem("webkasir_session") || "{}"); }
  catch (error) { return {}; }
}

function employeeOwnsTransaction(transaction, session = currentEmployeeSession()) {
  if (session.role !== "karyawan") return false;
  const email = String(session.email || "").toLowerCase();
  const transactionEmail = String(transaction.employeeEmail || "").toLowerCase();
  if (transactionEmail) return transactionEmail === email;
  return String(transaction.employee || "").trim().toLowerCase() === String(session.name || "").trim().toLowerCase();
}

async function requestTransactionDeletion(transactionId) {
  const session = currentEmployeeSession();
  const transaction = historyTransactions().find((item) => item.id === transactionId);
  if (!transaction || !employeeOwnsTransaction(transaction, session)) return;
  const requests = readTransactionDeleteRequests();
  if (requests.some((request) => request.transactionId === transactionId && request.status === "pending")) return;
  if (!window.confirm(`Kirim permintaan hapus pesanan ${transactionId}? Pesanan baru dihapus setelah disetujui Pemilik.`)) return;
  requests.push({
    id: `DEL-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
    transactionId,
    requesterEmail: String(session.email || "").toLowerCase(),
    requesterName: session.name || "Karyawan",
    requestedAt: new Date().toISOString(),
    status: "pending",
  });
  try {
    await window.WebKasirSync.saveShared(TRANSACTION_DELETE_REQUESTS_KEY, requests);
    renderHistory();
    showToast("Permintaan hapus dikirim. Tunggu persetujuan Pemilik.");
  } catch (error) {
    requests.pop();
    localStorage.setItem(TRANSACTION_DELETE_REQUESTS_KEY, JSON.stringify(requests));
    renderHistory();
    showToast(error.message || "Permintaan belum tersimpan. Coba lagi.");
  }
}

function renderHistory() {
  const dateInput = document.getElementById("historyDate");
  if (!dateInput) return;
  const selectedDate = dateInput.value || localDateKey();
  const rows = historyTransactions().filter((transaction) => transaction.date === selectedDate)
    .sort((a, b) => `${b.date} ${b.time}`.localeCompare(`${a.date} ${a.time}`));
  const total = rows.reduce((sum, transaction) => sum + transaction.total, 0);
  const isToday = selectedDate === localDateKey();
  document.getElementById("historyPeriodLabel").textContent = isToday ? "TRANSAKSI HARI INI" : "TRANSAKSI TANGGAL TERPILIH";
  document.getElementById("historyOrderCount").textContent = `${rows.length} pesanan`;
  document.getElementById("historySalesTotal").textContent = rupiah(total);
  document.querySelector(".history-panel-heading h2").textContent = isToday ? "Pesanan hari ini" : `Pesanan ${new Date(`${selectedDate}T00:00:00`).toLocaleDateString("id-ID", { day: "numeric", month: "long", year: "numeric" })}`;
  document.getElementById("historyDescription").textContent = isToday ? "Daftar ini hanya menampilkan transaksi hari ini." : "Daftar transaksi pada tanggal yang dipilih.";
  document.getElementById("historyRows").innerHTML = rows.length ? rows.map((transaction) => {
    const summary = transaction.items.map((item) => `${item.name}${item.qty > 1 ? ` × ${item.qty}` : ""}`).join(", ");
    const session = currentEmployeeSession();
    const previousRequest = readTransactionDeleteRequests()
      .filter((request) => request.transactionId === transaction.id && String(request.requesterEmail || "").toLowerCase() === String(session.email || "").toLowerCase())
      .sort((a, b) => (b.requestedAt || "").localeCompare(a.requestedAt || ""))[0];
    const pending = previousRequest?.status === "pending";
    const deleteAction = employeeOwnsTransaction(transaction, session)
      ? `<button class="history-delete-request" type="button" data-request-transaction-delete="${transaction.id}" ${pending ? "disabled" : ""}>${pending ? "Menunggu persetujuan" : previousRequest?.status === "rejected" ? "Ajukan lagi" : "Minta hapus"}</button>`
      : "";
    return `<tr data-testid="history-row-${transaction.id}" data-history-detail="${transaction.id}"><td>${transaction.time}</td><td><b>${transaction.id}</b></td><td>${summary}</td><td><span class="history-payment">${transaction.paymentMethod}</span></td><td><b>${rupiah(transaction.total)}</b></td><td><button class="history-detail-button" type="button" data-history-detail="${transaction.id}">Detail</button>${deleteAction}</td></tr>`;
  }).join("") : `<tr><td class="history-empty" colspan="6">Belum ada transaksi pada tanggal ini.</td></tr>`;
  document.getElementById("historyFooter").textContent = `Menampilkan ${rows.length} pesanan • ${isToday ? "Hari ini" : selectedDate}`;
}

function openHistoryDetail(transactionId) {
  const transaction = historyTransactions().find((item) => item.id === transactionId);
  if (!transaction) return;
  const date = new Date(`${transaction.date}T${transaction.time}:00`).toLocaleDateString("id-ID", { day: "numeric", month: "long", year: "numeric" });
  const items = transaction.items.map((item) => `<div class="detail-item"><div><b>${item.name}</b><small>${item.qty} × ${rupiah(item.price)}</small></div><b>${rupiah(item.qty * item.price)}</b></div>`).join("");
  const detailModal = document.getElementById("historyDetailModal");
  detailModal.innerHTML = `
    <div class="detail-backdrop" data-detail-close></div>
    <section class="history-detail-dialog" role="dialog" aria-modal="true" aria-labelledby="detailTitle" data-testid="history-detail-dialog">
      <header class="detail-heading"><div><h2 id="detailTitle">Detail Pesanan</h2><p>${transaction.id} &nbsp;•&nbsp; ${date}, ${transaction.time}</p></div></header>
      <h3>Ringkasan menu</h3><div class="detail-items">${items}</div>
      <div class="detail-total"><b>Total pesanan</b><b>${rupiah(transaction.total)}</b></div>
      <h3 class="detail-method-title">Metode pembayaran</h3><div class="detail-payment-method">${transaction.paymentMethod}</div>
      ${transaction.paymentMethod === "Tunai" ? `<div class="detail-cash"><span>Uang diterima</span><b>${rupiah(transaction.cashReceived)}</b></div><div class="detail-cash"><span>Kembalian</span><b>${rupiah(transaction.change)}</b></div>` : ""}
      <footer class="detail-actions"><button type="button" class="payment-secondary" data-detail-close>Tutup</button><button type="button" class="payment-primary" data-detail-print>Cetak ulang struk</button></footer>
    </section>`;
  detailModal.classList.add("is-open");
  detailModal.setAttribute("aria-hidden", "false");
}

function saveCurrentTransaction() {
  const now = new Date();
  let employee = "Karyawan";
  let employeeEmail = "";
  try {
    const session = JSON.parse(localStorage.getItem("webkasir_session") || "{}");
    employee = session.name || employee;
    employeeEmail = session.email || "";
  } catch (e) {}
  const catalog = getMenuCatalog();
  const items = [...cart.entries()].map(([id, qty]) => {
    const item = catalog.find((menu) => menu.id === id);
    return { name: item.name, qty, price: item.price };
  });
  const total = items.reduce((sum, item) => sum + item.price * item.qty, 0);
  pendingTransactionRequestId ||= `ORDER-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  const clientRequestId = pendingTransactionRequestId;
  const transaction = {
    clientRequestId,
    date: localDateKey(now),
    time: now.toLocaleTimeString("id-ID", { hour: "2-digit", minute: "2-digit", hour12: false }),
    items,
    total,
    employee,
    employeeEmail,
    paymentMethod: paymentMethod === "cash" ? "Tunai" : noncashMethod,
    cashReceived: paymentMethod === "cash" ? cashReceived : 0,
    change: paymentMethod === "cash" ? Math.max(0, cashReceived - total) : 0,
    receipt: receiptAfterPayment,
  };
  window.WebKasirSync.createTransaction(transaction).catch(() => {});
  return window.WebKasirSync.waitForTransaction(clientRequestId).then(() => {
    pendingTransactionRequestId = null;
  });
}

function closePaymentModal() {
  clearTimeout(paymentSuccessTimer);
  paymentSuccessTimer = undefined;
  paymentSuccessDeadline = 0;
  const modal = document.getElementById("paymentModal");
  if (!modal) return;
  modal.classList.remove("is-open");
  modal.setAttribute("aria-hidden", "true");
  modal.innerHTML = "";
  document.body.classList.remove("payment-open");
}

function finishSavedOrder() {
  if (!paymentSuccessDeadline) return;
  closePaymentModal();
  cart.clear();
  renderCart();
}

function showSavedOrder() {
  clearTimeout(paymentSuccessTimer);
  const modal = document.getElementById("paymentModal");
  modal.innerHTML = `
    <section class="saved-dialog" role="status" aria-live="polite" data-testid="payment-success">
      <h2>Pesanan Disimpan</h2>
      <div class="saved-check" aria-hidden="true"><svg viewBox="0 0 48 48"><path d="m8 25 10 10L40 12"/></svg></div>
      <p>Transaksi berhasil disimpan.</p>
      <small>Menutup otomatis...</small>
      <div class="saved-progress"><span></span></div>
    </section>`;
  paymentSuccessDeadline = Date.now() + 2800;
  paymentSuccessTimer = setTimeout(finishSavedOrder, 2800);
}

document.addEventListener("visibilitychange", () => {
  if (document.visibilityState === "visible" && paymentSuccessDeadline && Date.now() >= paymentSuccessDeadline) {
    finishSavedOrder();
  }
});

function renderPaymentModal(view = "payment") {
  const modal = document.getElementById("paymentModal");
  const total = cartTotalAmount();
  const isCash = paymentMethod === "cash";
  const change = Math.max(0, cashReceived - total);
  let qrisImage = "/qris-hafina.svg";
  let bankAccount = null;
  try {
    qrisImage = localStorage.getItem("webkasir_qris") || qrisImage;
    bankAccount = JSON.parse(localStorage.getItem("webkasir_bank_account") || "null");
  } catch (e) {}
  modal.classList.add("is-open");
  modal.setAttribute("aria-hidden", "false");
  document.body.classList.add("payment-open");

  if (view === "qris") {
    modal.innerHTML = `
      <div class="payment-backdrop" data-payment-close></div>
      <section class="payment-dialog qris-dialog" role="dialog" aria-modal="true" aria-labelledby="paymentTitle" data-testid="qris-modal">
        <header class="payment-heading"><div><h2 id="paymentTitle">Kode QRIS</h2><p>Pindai kode ini untuk menyelesaikan pembayaran.</p></div></header>
        <div class="payment-total"><span>Total yang harus dibayar</span><b>${rupiah(total)}</b></div>
        <img class="qris-image" src="${qrisImage}" alt="Kode QRIS untuk pembayaran" />
        <button class="payment-primary" type="button" data-payment-action="close-qris">Tutup</button>
      </section>`;
    return;
  }

  modal.innerHTML = `
    <div class="payment-backdrop" data-payment-close></div>
    <section class="payment-dialog" role="dialog" aria-modal="true" aria-labelledby="paymentTitle" data-testid="payment-dialog">
      <header class="payment-heading"><div><h2 id="paymentTitle">Pembayaran</h2><p>Pilih metode pembayaran untuk menyelesaikan pesanan.</p></div></header>
      <div class="payment-total"><span>Total yang harus dibayar</span><b>${rupiah(total)}</b></div>
      ${isCash ? `
        <div class="payment-field"><label for="cashReceived">Uang diterima</label><div class="payment-input-wrap"><span>Rp</span><input id="cashReceived" type="number" min="0" step="1000" placeholder="Masukkan nominal" value="${cashReceived || ""}" data-testid="cash-received-input" /></div></div>
        <div class="payment-field"><span class="payment-label">Kembalian</span><div class="payment-change"><b id="cashChange">${rupiah(change)}</b><small>Terhitung otomatis</small></div></div>
      ` : `
        <div class="payment-field"><span class="payment-label">QRIS</span><button class="payment-option qris-option" type="button" data-payment-action="show-qris"><span class="qr-icon">▦</span><span><b>Tampilkan QRIS</b><small>Buka kode QR untuk pembayaran</small></span><span class="option-arrow">›</span></button></div>
        <div class="payment-field"><span class="payment-label">Nomor rekening</span><div class="bank-card"><b class="bank-badge">${bankAccount?.bank || "BCA"}</b><span><b>a.n. ${bankAccount?.owner || "Pemilik"}</b><small>${bankAccount?.number || "Nomor rekening menyusul"}</small></span><button class="transfer-select ${noncashMethod === "Transfer" ? "selected" : ""}" type="button" data-payment-action="select-transfer">${noncashMethod === "Transfer" ? "Dipilih" : "Pilih"}</button></div></div>
      `}
      <h3 class="method-title">Metode pembayaran</h3>
      <div class="method-options">
        <button class="method-option ${isCash ? "selected" : ""}" type="button" data-payment-method="cash"><span class="radio-dot"></span><b>Tunai</b></button>
        <button class="method-option ${!isCash ? "selected" : ""}" type="button" data-payment-method="noncash"><span class="radio-dot"></span><span><b>Non-tunai</b><small>QRIS / Transfer Bank</small></span></button>
      </div>
      <div class="receipt-section"><h3>Cetak struk</h3><p>Cetak bukti pembayaran setelah transaksi selesai.</p><label class="receipt-toggle"><span class="receipt-icon">▤</span><span><b>Cetak struk setelah pembayaran</b><small>Struk akan dicetak melalui printer kasir.</small></span><input type="checkbox" id="receiptToggle" ${receiptAfterPayment ? "checked" : ""} /><span class="toggle-ui"></span></label></div>
      <p class="payment-error" id="paymentError" role="alert"></p>
      <footer class="payment-actions"><button class="payment-secondary" type="button" data-payment-close>Kembali</button><button class="payment-primary" type="button" data-payment-action="complete">Selesaikan Pembayaran</button></footer>
    </section>`;
}

document.getElementById("payBtn").addEventListener("click", () => {
  paymentMethod = "cash";
  noncashMethod = "";
  cashReceived = 0;
  renderPaymentModal();
});

document.getElementById("paymentModal").addEventListener("click", async (e) => {
  const method = e.target.closest("[data-payment-method]");
  const action = e.target.closest("[data-payment-action]");
  if (e.target.closest("[data-payment-close]")) return closePaymentModal();
  if (method) {
    paymentMethod = method.dataset.paymentMethod;
    if (paymentMethod === "cash") noncashMethod = "";
    renderPaymentModal();
    return;
  }
  if (action?.dataset.paymentAction === "show-qris") {
    noncashMethod = "QRIS";
    return renderPaymentModal("qris");
  }
  if (action?.dataset.paymentAction === "select-transfer") {
    noncashMethod = "Transfer";
    renderPaymentModal();
    return;
  }
  if (action?.dataset.paymentAction === "close-qris") return renderPaymentModal();
  if (action?.dataset.paymentAction === "complete") {
    const err = document.getElementById("paymentError");
    if (paymentMethod === "cash" && cashReceived < cartTotalAmount()) {
      err.textContent = "Nominal uang diterima belum mencukupi total pembayaran.";
      document.getElementById("cashReceived").focus();
      return;
    }
    if (paymentMethod === "noncash" && !noncashMethod) {
      err.textContent = "Pilih QRIS atau Transfer terlebih dahulu.";
      return;
    }
    const originalLabel = action.textContent;
    action.disabled = true;
    action.textContent = "Menyimpan pesanan…";
    try {
      await saveCurrentTransaction();
      showSavedOrder();
    } catch (error) {
      const paymentError = document.getElementById("paymentError");
      if (paymentError) paymentError.textContent = error.message || "Pesanan belum tersimpan. Periksa koneksi ke server kasir lalu coba lagi.";
      action.disabled = false;
      action.textContent = originalLabel;
    }
  }
});

document.getElementById("paymentModal").addEventListener("input", (e) => {
  if (e.target.id === "cashReceived") {
    cashReceived = Number(e.target.value) || 0;
    const change = document.getElementById("cashChange");
    if (change) change.textContent = rupiah(Math.max(0, cashReceived - cartTotalAmount()));
    const err = document.getElementById("paymentError");
    if (err) err.textContent = "";
  }
});

document.getElementById("paymentModal").addEventListener("change", (e) => {
  if (e.target.id === "receiptToggle") receiptAfterPayment = e.target.checked;
});

const historyDateInput = document.getElementById("historyDate");
historyDateInput.value = localDateKey();
window.addEventListener("daychange", () => {
  historyDateInput.value = localDateKey();
  renderHistory();
});
historyDateInput.addEventListener("change", renderHistory);
window.addEventListener("historyviewshow", renderHistory);
document.getElementById("historyRows").addEventListener("click", (e) => {
  const requestButton = e.target.closest("[data-request-transaction-delete]");
  if (requestButton) {
    e.stopPropagation();
    void requestTransactionDeletion(requestButton.dataset.requestTransactionDelete);
    return;
  }
  const detail = e.target.closest("[data-history-detail]");
  if (detail) openHistoryDetail(detail.dataset.historyDetail);
});

document.getElementById("historyDetailModal").addEventListener("click", (e) => {
  if (e.target.closest("[data-detail-close]")) {
    const modal = document.getElementById("historyDetailModal");
    modal.classList.remove("is-open");
    modal.setAttribute("aria-hidden", "true");
    modal.innerHTML = "";
  }
  if (e.target.closest("[data-detail-print]")) showToast("Fitur cetak ulang struk segera hadir (demo).");
});

document.addEventListener("keydown", (e) => {
  if (e.key === "Escape" && document.getElementById("paymentModal").classList.contains("is-open")) closePaymentModal();
  if (e.key === "Escape") {
    const modal = document.getElementById("historyDetailModal");
    modal.classList.remove("is-open");
    modal.setAttribute("aria-hidden", "true");
    modal.innerHTML = "";
  }
});

renderMenu();
renderCart();
window.WebKasirSync.loadState().then((state) => {
  if (state.productsInitialized) {
    localStorage.setItem("webkasir_products", JSON.stringify(state.products || []));
    removeUnavailableCartItems();
    renderMenu();
    renderCart();
  }
  if (state.transactionsInitialized) localStorage.setItem("webkasir_transactions", JSON.stringify(state.transactions || []));
}).catch(() => {});
window.WebKasirSync.poll((state) => {
  if (state.productsInitialized) {
    localStorage.setItem("webkasir_products", JSON.stringify(state.products || []));
    removeUnavailableCartItems();
    renderMenu();
    renderCart();
  }
  if (state.transactionsInitialized) localStorage.setItem("webkasir_transactions", JSON.stringify(state.transactions || []));
});
