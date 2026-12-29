const chicken = (x, y, s = 1) => `<g transform="translate(${x} ${y}) scale(${s})"><path d="M-22 -4c0-12 12-18 24-15 10 2 18 10 15 20-3 9-14 12-24 10-9-2-15-7-15-15z" fill="#b5653f"/><path d="M-16 -6c2-7 10-10 18-8" stroke="#d48a5e" stroke-width="3" fill="none" stroke-linecap="round"/></g>`;
const rice = (x, y) => `<g transform="translate(${x} ${y})"><ellipse rx="22" ry="13" fill="#fbf7ee"/><circle cx="-6" cy="-2" r="2.4" fill="#f2df8a"/><circle cx="5" cy="3" r="2.4" fill="#f2df8a"/><circle cx="8" cy="-4" r="2" fill="#f2df8a"/></g>`;
const veg = (x, y) => `<g transform="translate(${x} ${y})"><path d="M-14 0c-2-10 8-16 16-12 10-2 16 8 10 16-6 8-22 6-26-4z" fill="#3f6b3a"/><circle cx="-2" cy="-2" r="2" fill="#2e5229"/><circle cx="6" cy="3" r="1.8" fill="#2e5229"/></g>`;
const plate = (inner) => `<svg viewBox="0 0 200 120"><ellipse cx="100" cy="64" rx="74" ry="44" fill="#fff"/><ellipse cx="100" cy="64" rx="58" ry="33" fill="#f6f1ea"/>${inner}</svg>`;
const glass = (fill, top) => `<svg viewBox="0 0 200 120"><path d="M78 26h44l-6 76H84z" fill="#fff"/><path d="M82 52h36l-3 46H85z" fill="${fill}"/><circle cx="92" cy="74" r="4" fill="#fbe4a0"/><circle cx="106" cy="86" r="4" fill="#fbe4a0"/>${top}</svg>`;
const bowl = `<svg viewBox="0 0 200 120"><circle cx="100" cy="62" r="40" fill="#fff"/><circle cx="100" cy="62" r="31" fill="#bf5a3a"/><path d="M84 58c8 10 24 10 32 0" stroke="#e99a62" stroke-width="5" fill="none" stroke-linecap="round"/><path d="M90 72c6 5 14 5 20 0" stroke="#e99a62" stroke-width="4" fill="none" stroke-linecap="round"/><path d="M128 26c6-8 16-8 18-6-2 6-10 10-18 6z" fill="#4f7a45"/></svg>`;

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
  if (products === null) return MENU.map((item) => ({ ...item, stock: 20, unit: item.cat === "Minuman" ? "gelas" : "porsi" }));
  return products.map((product) => {
    const existing = MENU.find((item) => item.name.toLowerCase() === String(product.name || "").toLowerCase());
    const description = product.description || existing?.desc || "";
    const cat = product.category || existing?.cat || "Makanan";
    const stock = Number.isFinite(Number(product.stock)) ? Math.max(0, Number(product.stock)) : 0;
    const unit = product.unit || (cat === "Minuman" ? "gelas" : "porsi");
    return {
      id: product.id,
      name: product.name,
      desc: description,
      short: description,
      price: Number(product.price) || existing?.price || 0,
      cat,
      stock,
      unit,
      img: isValidProductPhoto(product.photo) ? `<img src="${product.photo}" alt="${product.name}" />` : existing?.img || `<span>${product.icon || "🍽️"}</span>`,
    };
  });
}

const cart = new Map();
let activeCat = "Semua";

const icPlus = `<svg class="i" viewBox="0 0 24 24"><path d="M12 5v14M5 12h14"/></svg>`;

function getStockBadgeMeta(item, inCart = 0) {
  const remaining = Math.max(0, item.stock - inCart);
  if (item.stock <= 0) return { label: "Stok habis", cls: "item__stock--out" };
  if (remaining <= 0) return { label: `Maks di keranjang (${item.stock} ${item.unit})`, cls: "item__stock--out" };
  if (item.stock <= 5 || remaining <= 3) return { label: `Stok: ${remaining}/${item.stock} ${item.unit}`, cls: "item__stock--low" };
  return { label: `Stok: ${item.stock} ${item.unit}`, cls: "" };
}

function loadActivePromos() {
  try {
    const raw = JSON.parse(localStorage.getItem("webkasir_promos") || "[]");
    return Array.isArray(raw) ? raw.filter((p) => p && p.active !== false) : [];
  } catch {
    return [];
  }
}

function getBestUnitPromoFor(item, promos) {
  const normalPrice = Number(item?.price) || 0;
  return promos
    .filter((p) => p.type === "unit" && String(p.productId) === String(item?.id) && Number(p.promoPrice) > 0 && Number(p.promoPrice) < normalPrice)
    .sort((a, b) => Number(a.promoPrice) - Number(b.promoPrice))[0] || null;
}

function computeCartPricing(items, catalog = getMenuCatalog()) {
  const productById = new Map(catalog.map((p) => [String(p.id), p]));
  const remaining = new Map();
  const priceById = new Map();
  let subtotal = 0;

  for (const item of items) {
    const id = String(item.id);
    const qty = Number(item.qty) || 0;
    const price = Number(item.price) || 0;
    subtotal += qty * price;
    remaining.set(id, (remaining.get(id) || 0) + qty);
    priceById.set(id, price);
  }

  const activePromos = loadActivePromos();
  const appliedPromos = [];

  const bundles = activePromos
    .filter((p) => p.type === "bundle" && Array.isArray(p.items) && p.items.length)
    .map((p) => {
      let normalTotal = 0;
      const normItems = [];
      for (const bi of p.items) {
        const prod = productById.get(String(bi.productId));
        const bQty = Number(bi.qty) || 0;
        if (!prod || bQty <= 0) return null;
        normalTotal += (Number(prod.price) || 0) * bQty;
        normItems.push({ productId: String(bi.productId), qty: bQty });
      }
      const bundlePrice = Math.round(Number(p.bundlePrice) || 0);
      const saving = normalTotal - bundlePrice;
      if (bundlePrice <= 0 || saving <= 0) return null;
      return { promo: p, items: normItems, normalTotal, bundlePrice, saving };
    })
    .filter(Boolean)
    .sort((a, b) => b.saving - a.saving);

  for (const b of bundles) {
    let times = Infinity;
    for (const bi of b.items) {
      times = Math.min(times, Math.floor((remaining.get(bi.productId) || 0) / bi.qty));
    }
    if (!Number.isFinite(times) || times <= 0) continue;
    for (const bi of b.items) {
      remaining.set(bi.productId, (remaining.get(bi.productId) || 0) - bi.qty * times);
    }
    appliedPromos.push({ id: b.promo.id, type: "bundle", name: b.promo.name, count: times, discount: b.saving * times });
  }

  const unitPromos = activePromos.filter((p) => p.type === "unit");
  for (const [id, remQty] of remaining.entries()) {
    if (remQty <= 0) continue;
    const normalPrice = priceById.get(id) || 0;
    const best = unitPromos
      .filter((p) => String(p.productId) === id && Number(p.promoPrice) > 0 && Number(p.promoPrice) < normalPrice)
      .sort((a, b) => Number(a.promoPrice) - Number(b.promoPrice))[0];
    if (!best) continue;
    appliedPromos.push({
      id: best.id,
      type: "unit",
      name: best.name,
      count: remQty,
      discount: (normalPrice - Math.round(Number(best.promoPrice))) * remQty,
    });
  }

  const discountTotal = Math.min(subtotal, appliedPromos.reduce((s, p) => s + p.discount, 0));
  return { subtotal, discountTotal, total: Math.max(0, subtotal - discountTotal), appliedPromos };
}

function renderBundleShelf() {
  const shelf = document.getElementById("kasirBundleShelf");
  if (!shelf) return;
  const catalog = getMenuCatalog();
  const byId = new Map(catalog.map((p) => [String(p.id), p]));
  const bundles = loadActivePromos().filter((p) => p.type === "bundle" && Array.isArray(p.items) && p.items.length);
  const cards = bundles.map((b) => {
    let normalTotal = 0;
    let canAdd = true;
    const parts = [];
    for (const bi of b.items) {
      const prod = byId.get(String(bi.productId));
      if (!prod) { canAdd = false; continue; }
      normalTotal += prod.price * Number(bi.qty);
      const avail = Math.max(0, prod.stock - (cart.get(String(prod.id)) || 0));
      if (avail < Number(bi.qty)) canAdd = false;
      parts.push(`${Number(bi.qty)}× ${prod.name}`);
    }
    const bundlePrice = Math.round(Number(b.bundlePrice) || 0);
    const saving = Math.max(0, normalTotal - bundlePrice);
    if (!parts.length || saving <= 0) return "";
    return `
      <article class="kasir-bundle-card">
        <div class="kasir-bundle-card__info">
          <span class="kasir-bundle-tag">🎁 BUNDLING · HEMAT ${rupiah(saving)}</span>
          <b>${b.name}</b>
          <small>${parts.join(" + ")}</small>
        </div>
        <div class="kasir-bundle-card__cta">
          <div class="kasir-bundle-prices"><span class="price--old">${rupiah(normalTotal)}</span><b>${rupiah(bundlePrice)}</b></div>
          <button type="button" class="kasir-bundle-btn" data-add-bundle="${b.id}" ${canAdd ? "" : "disabled"}>${canAdd ? "+ Tambah Paket" : "Stok kurang"}</button>
        </div>
      </article>`;
  }).filter(Boolean);

  shelf.hidden = cards.length === 0;
  shelf.innerHTML = cards.length
    ? `<div class="kasir-bundles__head"><b>Promo Paket Bundling</b><span>Klik untuk langsung masukkan paket ke keranjang</span></div><div class="kasir-bundles__grid">${cards.join("")}</div>`
    : "";
}

function renderMenu({ animate = false } = {}) {
  const q = document.getElementById("searchInput").value.trim().toLowerCase();
  const list = getMenuCatalog().filter((m) => (activeCat === "Semua" || m.cat === activeCat) && m.name.toLowerCase().includes(q));
  const promos = loadActivePromos();
  document.getElementById("menuCount").textContent = `${list.length} menu tersedia`;
  renderBundleShelf();
  const grid = document.getElementById("menuGrid");
  grid.innerHTML = list.length
    ? list.map((m) => {
      const inCart = cart.get(String(m.id)) || 0;
      const meta = getStockBadgeMeta(m, inCart);
      const out = m.stock <= 0;
      const maxed = inCart >= m.stock;
      const unitPromo = getBestUnitPromoFor(m, promos);
      const priceHtml = unitPromo
        ? `<span class="price-stack"><span class="price--old">${rupiah(m.price)}</span><span class="price price--promo">${rupiah(unitPromo.promoPrice)}</span></span>`
        : `<span class="price">${rupiah(m.price)}</span>`;
      return `
      <article class="card item ${out ? "item--out" : ""}" data-testid="menu-item-${m.id}" data-menu-id="${m.id}">
        <div class="thumb">${unitPromo ? `<span class="item__promo-tag">PROMO</span>` : ""}${m.img}</div>
        <h3>${m.name}</h3>
        <p>${m.desc}</p>
        <div class="item__stock ${meta.cls}" data-stock-label="${m.id}">${meta.label}</div>
        <div class="item__foot">${priceHtml}
          <button class="add" data-add="${m.id}" ${out || maxed ? "disabled" : ""} aria-label="Tambah ${m.name}" data-testid="add-${m.id}-button">${icPlus}</button></div>
      </article>`;
    }).join("")
    : `<div class="empty">Menu tidak ditemukan.</div>`;
  if (animate) window.HafinaMotion?.applyStaircase(grid, ".item");
}

function syncMenuStockUI() {
  const catalog = getMenuCatalog();
  const byId = new Map(catalog.map((m) => [String(m.id), m]));
  document.querySelectorAll("[data-menu-id]").forEach((card) => {
    const id = String(card.dataset.menuId);
    const item = byId.get(id);
    if (!item) return;
    const inCart = cart.get(id) || 0;
    const meta = getStockBadgeMeta(item, inCart);
    card.classList.toggle("item--out", item.stock <= 0);
    const labelEl = card.querySelector("[data-stock-label]");
    if (labelEl) {
      labelEl.textContent = meta.label;
      labelEl.className = `item__stock ${meta.cls}`.trim();
    }
    const addBtn = card.querySelector("[data-add]");
    if (addBtn) addBtn.disabled = item.stock <= 0 || inCart >= item.stock;
  });
}

function renderCart() {
  const catalog = getMenuCatalog();
  const items = [...cart.entries()].map(([id, qty]) => {
    const item = catalog.find((menu) => String(menu.id) === String(id));
    if (!item || item.stock <= 0) {
      cart.delete(id);
      return null;
    }
    const clampedQty = Math.min(qty, item.stock);
    if (clampedQty !== qty) cart.set(id, clampedQty);
    return { ...item, price: Number(item.price) || 0, qty: clampedQty };
  }).filter(Boolean);

  const pricing = computeCartPricing(items, catalog);
  const total = pricing.total;
  document.getElementById("cartCount").textContent = `${items.length} menu dipilih`;
  document.getElementById("cartTotal").textContent = rupiah(total);
  document.getElementById("payBtn").disabled = items.length === 0;
  const promoBox = document.getElementById("cartPromoBox");
  if (promoBox) {
    if (pricing.discountTotal > 0) {
      promoBox.hidden = false;
      promoBox.innerHTML = `
        <div class="cart__promo-row"><span>Subtotal normal</span><span>${rupiah(pricing.subtotal)}</span></div>
        ${pricing.appliedPromos.map((p) => `<div class="cart__promo-row is-saving"><span>${p.type === "bundle" ? "🎁" : "🏷️"} ${p.name}${p.count > 1 ? ` ×${p.count}` : ""}</span><b>−${rupiah(p.discount)}</b></div>`).join("")}`;
    } else {
      promoBox.hidden = true;
      promoBox.innerHTML = "";
    }
  }

  const listEl = document.getElementById("cartList");
  renderBundleShelf();
  if (!items.length) {
    listEl.innerHTML = `<div class="cart__empty">Belum ada menu dipilih.</div>`;
    return;
  }

  listEl.querySelector(".cart__empty")?.remove();
  const activeIds = new Set(items.map((it) => String(it.id)));
  listEl.querySelectorAll(".ci[data-cart-id]").forEach((node) => {
    if (!activeIds.has(node.dataset.cartId)) node.remove();
  });

  for (const it of items) {
    const idStr = String(it.id);
    const existing = listEl.querySelector(`.ci[data-cart-id="${CSS.escape(idStr)}"]`);
    const priceText = rupiah(it.price * it.qty);
    const stockNote = `Maks ${it.stock} ${it.unit}`;
    if (existing) {
      const priceEl = existing.querySelector(".ci__info .price");
      if (priceEl && priceEl.textContent !== priceText) priceEl.textContent = priceText;
      const nameEl = existing.querySelector(".ci__info b");
      if (nameEl && nameEl.textContent !== it.name) nameEl.textContent = it.name;
      const stockEl = existing.querySelector(".ci__stock");
      if (stockEl && stockEl.textContent !== stockNote) stockEl.textContent = stockNote;
      const qtySpan = existing.querySelector(".qty span");
      if (qtySpan && qtySpan.textContent !== String(it.qty)) {
        qtySpan.textContent = String(it.qty);
        qtySpan.classList.remove("qty-bump");
        void qtySpan.offsetWidth;
        qtySpan.classList.add("qty-bump");
      }
      const incBtn = existing.querySelector("[data-inc]");
      if (incBtn) incBtn.disabled = it.qty >= it.stock;
      continue;
    }

    const row = document.createElement("div");
    row.className = "ci ci--enter";
    row.dataset.cartId = idStr;
    row.dataset.testid = `cart-item-${it.id}`;
    row.innerHTML = `
      <div class="ci__thumb">${it.img}</div>
      <div class="ci__info"><b>${it.name}</b><small class="ci__stock">${stockNote}</small><span class="price">${priceText}</span></div>
      <div class="qty"><button type="button" data-dec="${it.id}" aria-label="Kurangi" data-testid="cart-dec-${it.id}">−</button><span>${it.qty}</span><button type="button" data-inc="${it.id}" ${it.qty >= it.stock ? "disabled" : ""} aria-label="Tambah" data-testid="cart-inc-${it.id}">+</button></div>`;
    row.addEventListener("animationend", () => row.classList.remove("ci--enter"), { once: true });
    listEl.appendChild(row);
  }
}

function syncCartWithCatalog({ notify = false } = {}) {
  const catalog = getMenuCatalog();
  const byId = new Map(catalog.map((item) => [String(item.id), item]));
  for (const [id, qty] of [...cart.entries()]) {
    const item = byId.get(String(id));
    if (!item || item.stock <= 0) {
      cart.delete(id);
      if (notify && item) showToast(`${item.name} dihapus karena stok habis.`);
      continue;
    }
    if (qty > item.stock) {
      cart.set(id, item.stock);
      if (notify) showToast(`Jumlah ${item.name} disesuaikan ke stok tersisa (${item.stock} ${item.unit}).`);
    }
  }
}

document.getElementById("kasirBundleShelf")?.addEventListener("click", (e) => {
  const btn = e.target.closest("[data-add-bundle]");
  if (!btn) return;
  const bundle = loadActivePromos().find((p) => p.type === "bundle" && p.id === btn.dataset.addBundle);
  if (!bundle) return renderBundleShelf();
  const catalog = getMenuCatalog();
  const byId = new Map(catalog.map((p) => [String(p.id), p]));
  for (const bi of bundle.items || []) {
    const prod = byId.get(String(bi.productId));
    if (!prod || (cart.get(String(prod.id)) || 0) + Number(bi.qty) > prod.stock) {
      renderBundleShelf();
      return showToast(`Stok tidak cukup untuk menambah paket ${bundle.name}.`);
    }
  }
  for (const bi of bundle.items || []) {
    const id = String(bi.productId);
    cart.set(id, (cart.get(id) || 0) + Number(bi.qty));
  }
  renderCart();
  syncMenuStockUI();
  showToast(`Paket ${bundle.name} ditambahkan ke keranjang!`);
});

document.getElementById("menuGrid").addEventListener("click", (e) => {
  const btn = e.target.closest("[data-add]");
  if (!btn) return;
  const id = String(btn.dataset.add);
  const item = getMenuCatalog().find((menu) => String(menu.id) === id);
  if (!item) {
    renderMenu({ animate: false });
    return showToast("Menu sudah berubah. Silakan pilih menu yang tersedia.");
  }
  if (item.stock <= 0) {
    syncMenuStockUI();
    return showToast(`Stok ${item.name} sedang habis.`);
  }
  const currentQty = cart.get(id) || 0;
  if (currentQty >= item.stock) {
    syncMenuStockUI();
    return showToast(`Jumlah ${item.name} sudah mencapai batas stok tersedia (${item.stock} ${item.unit}).`);
  }
  cart.set(id, currentQty + 1);
  renderCart();
  syncMenuStockUI();
  showToast(`${item.name} ditambahkan.`);
});

document.getElementById("cartList").addEventListener("click", (e) => {
  const inc = e.target.closest("[data-inc]");
  const dec = e.target.closest("[data-dec]");
  if (inc) {
    const id = String(inc.dataset.inc);
    const item = getMenuCatalog().find((menu) => String(menu.id) === id);
    const currentQty = cart.get(id) || 0;
    if (!item || item.stock <= 0) {
      cart.delete(id);
      showToast("Stok produk sudah habis.");
    } else if (currentQty >= item.stock) {
      showToast(`Jumlah ${item.name} tidak bisa melebihi stok (${item.stock} ${item.unit}).`);
    } else {
      cart.set(id, currentQty + 1);
    }
  }
  if (dec) {
    const id = String(dec.dataset.dec);
    const q = (cart.get(id) || 0) - 1;
    if (q <= 0) cart.delete(id); else cart.set(id, q);
  }
  renderCart();
  syncMenuStockUI();
});

document.getElementById("chips").addEventListener("click", (e) => {
  const chip = e.target.closest(".chip");
  if (!chip) return;
  document.querySelectorAll(".chip").forEach((c) => c.classList.toggle("active", c === chip));
  activeCat = chip.dataset.cat;
  renderMenu({ animate: true });
});

document.getElementById("searchInput").addEventListener("input", () => renderMenu({ animate: true }));
window.addEventListener("storage", (e) => {
  if (["webkasir_transactions", TRANSACTION_DELETE_REQUESTS_KEY].includes(e.key)) renderHistory();
  if (e.key === "webkasir_products" || e.key === "webkasir_promos") {
    syncCartWithCatalog({ notify: e.key === "webkasir_products" });
    renderMenu({ animate: false });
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
  renderMenu({ animate: true });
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
  const items = [...cart.entries()].map(([id, qty]) => {
    const item = catalog.find((menu) => String(menu.id) === String(id));
    if (!item) return null;
    return { id: item.id, qty, price: Number(item.price) || 0 };
  }).filter(Boolean);
  return computeCartPricing(items, catalog).total;
}

function localDateKey() {
  return window.WebKasirAuth.formatLocalDate();
}

function storedTransactions() {
  try { return JSON.parse(localStorage.getItem("webkasir_transactions") || "[]"); }
  catch (e) { return []; }
}

const TRANSACTION_DELETE_REQUESTS_KEY = "webkasir_transaction_delete_requests";

function currentEmployeeSession() {
  return window.WebKasirAuth.getSession("karyawan");
}

function employeeOwnsTransaction(transaction, session = currentEmployeeSession()) {
  if (!session || session.role !== "karyawan") return false;
  const email = String(session.email || "").trim().toLowerCase();
  const transactionEmail = String(transaction.employeeEmail || "").trim().toLowerCase();
  if (transactionEmail && email) return transactionEmail === email;
  return String(transaction.employee || "").trim().toLowerCase() === String(session.name || "").trim().toLowerCase();
}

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

async function requestTransactionDeletion(transactionId) {
  const session = currentEmployeeSession();
  const transaction = historyTransactions().find((item) => item.id === transactionId);
  if (!transaction || !employeeOwnsTransaction(transaction, session)) return;
  if (!window.confirm(`Kirim permintaan hapus pesanan ${transactionId}? Pesanan baru dihapus setelah disetujui Pemilik.`)) return;
  try {
    await window.WebKasirSync.requestDeletion(transactionId);
    showToast("Permintaan hapus dikirim. Tunggu persetujuan Pemilik.");
  } catch (error) {
    showToast(error.message);
  }
  renderHistory();
}

function renderHistory() {
  const dateInput = document.getElementById("historyDate");
  if (!dateInput) return;
  const selectedDate = dateInput.value || localDateKey();
  const rows = historyTransactions().filter((transaction) => transaction.date === selectedDate)
    .sort((a, b) => `${b.date} ${window.WebKasirAuth.normalizeTime(b.time)}`.localeCompare(`${a.date} ${window.WebKasirAuth.normalizeTime(a.time)}`));
  const total = rows.reduce((sum, transaction) => sum + (Number(transaction.total) || 0), 0);
  const isToday = selectedDate === localDateKey();
  document.getElementById("historyPeriodLabel").textContent = isToday ? "TRANSAKSI HARI INI" : "TRANSAKSI TANGGAL TERPILIH";
  document.getElementById("historyOrderCount").textContent = `${rows.length} pesanan`;
  document.getElementById("historySalesTotal").textContent = rupiah(total);
  document.querySelector(".history-panel-heading h2").textContent = isToday
    ? "Pesanan hari ini"
    : `Pesanan ${window.WebKasirAuth.formatTxDate(selectedDate, "00:00", { day: "numeric", month: "long", year: "numeric" })}`;
  document.getElementById("historyDescription").textContent = isToday ? "Daftar ini hanya menampilkan transaksi hari ini." : "Daftar transaksi pada tanggal yang dipilih.";
  document.getElementById("historyRows").innerHTML = rows.length ? rows.map((transaction) => {
    const summary = (transaction.items || []).map((item) => `${item.name}${item.qty > 1 ? ` × ${item.qty}` : ""}`).join(", ");
    const session = currentEmployeeSession();
    const previousRequest = readTransactionDeleteRequests()
      .filter((request) => request.transactionId === transaction.id && String(request.requesterEmail || "").toLowerCase() === String(session.email || "").toLowerCase())
      .sort((a, b) => (b.requestedAt || "").localeCompare(a.requestedAt || ""))[0];
    const pending = previousRequest?.status === "pending";
    const deleteAction = employeeOwnsTransaction(transaction, session)
      ? `<button class="history-delete-request" type="button" data-request-transaction-delete="${transaction.id}" ${pending ? "disabled" : ""}>${pending ? "Menunggu persetujuan" : previousRequest?.status === "rejected" ? "Ajukan lagi" : "Minta hapus"}</button>`
      : "";
    const cleanTime = window.WebKasirAuth.normalizeTime(transaction.time);
    return `<tr data-testid="history-row-${transaction.id}" data-history-detail="${transaction.id}"><td>${cleanTime}</td><td><b>${transaction.id}</b></td><td>${summary}</td><td><span class="history-payment">${transaction.paymentMethod}</span></td><td><b>${rupiah(transaction.total)}</b></td><td><button class="history-detail-button" type="button" data-history-detail="${transaction.id}">Detail</button>${deleteAction}</td></tr>`;
  }).join("") : `<tr><td class="history-empty" colspan="6">Belum ada transaksi pada tanggal ini.</td></tr>`;
  document.getElementById("historyFooter").textContent = `Menampilkan ${rows.length} pesanan • ${isToday ? "Hari ini" : selectedDate}`;
}

function cashPaymentBreakdown(transaction) {
  const total = Math.max(0, Number(transaction?.total) || 0);
  const rawReceived = Number(transaction?.cashReceived);
  const received = Number.isFinite(rawReceived) && rawReceived >= total ? rawReceived : total;
  const rawChange = Number(transaction?.change);
  const change = Number.isFinite(rawChange) && rawChange >= 0 ? rawChange : Math.max(0, received - total);
  return { received, change };
}

function openHistoryDetail(transactionId) {
  const transaction = historyTransactions().find((item) => item.id === transactionId);
  if (!transaction) return;
  const cleanTime = window.WebKasirAuth.normalizeTime(transaction.time);
  const date = window.WebKasirAuth.formatTxDate(transaction.date, cleanTime, { day: "numeric", month: "long", year: "numeric" });
  const items = (transaction.items || []).map((item) => `<div class="detail-item"><div><b>${item.name}</b><small>${item.qty} × ${rupiah(item.price)}</small></div><b>${rupiah(item.qty * item.price)}</b></div>`).join("");
  const promoLines = Number(transaction.discountTotal) > 0
    ? `<div class="detail-cash"><span>Subtotal normal</span><b>${rupiah(transaction.subtotal || (transaction.total + transaction.discountTotal))}</b></div>${(transaction.appliedPromos || []).map((p) => `<div class="detail-cash detail-promo"><span>${p.type === "bundle" ? "🎁" : "🏷️"} ${p.name}${p.count > 1 ? ` ×${p.count}` : ""}</span><b>−${rupiah(p.discount)}</b></div>`).join("")}`
    : "";
  const cash = transaction.paymentMethod === "Tunai" ? cashPaymentBreakdown(transaction) : null;
  const detailModal = document.getElementById("historyDetailModal");
  detailModal.innerHTML = `
    <div class="detail-backdrop" data-detail-close></div>
    <section class="history-detail-dialog" role="dialog" aria-modal="true" aria-labelledby="detailTitle" data-testid="history-detail-dialog">
      <header class="detail-heading"><div><h2 id="detailTitle">Detail Pesanan</h2><p>${transaction.id} &nbsp;•&nbsp; ${date}, ${cleanTime}</p></div></header>
      <h3>Ringkasan menu</h3><div class="detail-items">${items}</div>
      ${promoLines}
      <div class="detail-total"><b>Total pesanan</b><b>${rupiah(transaction.total)}</b></div>
      <h3 class="detail-method-title">Metode pembayaran</h3><div class="detail-payment-method">${transaction.paymentMethod}</div>
      ${cash ? `<div class="detail-cash"><span>Uang diterima</span><b>${rupiah(cash.received)}</b></div><div class="detail-cash"><span>Kembalian</span><b>${rupiah(cash.change)}</b></div>` : ""}
      <footer class="detail-actions"><button type="button" class="payment-secondary" data-detail-close>Tutup</button><button type="button" class="payment-primary" data-detail-print>Cetak ulang struk</button></footer>
    </section>`;
  detailModal.classList.add("is-open");
  detailModal.setAttribute("aria-hidden", "false");
}

async function saveCurrentTransaction() {
  const catalog = getMenuCatalog();
  const items = [...cart.entries()].map(([id, qty]) => {
    const item = catalog.find((menu) => String(menu.id) === String(id));
    if (!item) return null;
    return { id: item.id, qty };
  }).filter(Boolean);
  if (!items.length) throw new Error("Keranjang kosong. Pilih menu terlebih dahulu.");
  pendingTransactionRequestId ||= `ORDER-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  const clientRequestId = pendingTransactionRequestId;
  const transaction = {
    clientRequestId,
    items,
    paymentMethod: paymentMethod === "cash" ? "Tunai" : noncashMethod,
    cashReceived: paymentMethod === "cash" ? cashReceived : 0,
    receipt: receiptAfterPayment,
  };
  await window.WebKasirSync.createTransaction(transaction);
  pendingTransactionRequestId = null;
  renderHistory();
  renderMenu();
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
  renderHistory();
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
  if (e.target.closest("[data-detail-print]")) showToast("Fitur cetak ulang struk belum tersedia.");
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

const menuReadyAt = performance.now();
let initialMenuRendered = false;

function renderMenuAfterShimmer() {
  const remaining = Math.max(0, menuReadyAt - performance.now());
  setTimeout(() => {
    initialMenuRendered = true;
    renderMenu();
  }, remaining);
}

window.HafinaMotion?.showPageSkeleton();
window.HafinaMotion?.renderProductSkeletons(document.getElementById("menuGrid"), 6);
renderCart();
renderHistory();

renderMenu({ animate: true });
window.WebKasirSync.ready
  .then(() => {
    syncCartWithCatalog({ notify: false });
    renderMenu({ animate: true });
    renderCart();
  })
  .catch(() => showToast("Server kasir belum terhubung. Menunggu sambungan..."))
  .finally(() => window.HafinaMotion?.hidePageSkeleton());

window.WebKasirSync.poll(() => {
  syncCartWithCatalog({ notify: true });
  renderMenu({ animate: false });
  renderCart();
  renderHistory();
});
