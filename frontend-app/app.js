const rupiah = (n) => "Rp" + Math.round(n).toLocaleString("id-ID");
let toastTimer;

function showToast(msg) {
  const t = document.getElementById("toast");
  if (!t) return;
  t.textContent = msg;
  t.classList.add("show");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => t.classList.remove("show"), 2600);
}

const HAFINA_LOGO_SVG = `
  <svg class="px-svg hafina-logo-svg" viewBox="0 0 96 44" shape-rendering="crispEdges" aria-hidden="true">
    <rect x="2" y="2" width="92" height="40" rx="4" fill="#FFFBF0" stroke="#1A1614" stroke-width="3"/>
    <rect x="4" y="4" width="88" height="10" fill="#D63B4C"/>
    <rect x="4" y="13" width="88" height="2" fill="#F5C438"/>
    <!-- Pixel Selembayung Crown -->
    <g fill="#F5C438">
      <rect x="42" y="5" width="2" height="6"/>
      <rect x="44" y="7" width="2" height="4"/>
      <rect x="52" y="5" width="2" height="6"/>
      <rect x="50" y="7" width="2" height="4"/>
      <rect x="47" y="4" width="2" height="7"/>
      <rect x="45" y="6" width="6" height="2"/>
    </g>
    <text x="48" y="29" text-anchor="middle" font-family="Silkscreen, monospace" font-size="13" font-weight="700" fill="#1A1614" letter-spacing="1">HAFINA</text>
    <text x="48" y="38" text-anchor="middle" font-family="Space Grotesk, sans-serif" font-size="6.2" font-weight="700" fill="#2EA05F" letter-spacing="1.2">MELAYU RIAU</text>
  </svg>`;

const ARC_WHEEL_ICON = `
  <svg class="px-svg arc-hub-icon" viewBox="0 0 24 24" shape-rendering="crispEdges" aria-hidden="true">
    <rect x="10" y="2" width="4" height="4" fill="currentColor"/>
    <rect x="10" y="18" width="4" height="4" fill="currentColor"/>
    <rect x="2" y="10" width="4" height="4" fill="currentColor"/>
    <rect x="18" y="10" width="4" height="4" fill="currentColor"/>
    <rect x="5" y="5" width="3" height="3" fill="currentColor"/>
    <rect x="16" y="5" width="3" height="3" fill="currentColor"/>
    <rect x="5" y="16" width="3" height="3" fill="currentColor"/>
    <rect x="16" y="16" width="3" height="3" fill="currentColor"/>
    <rect x="8" y="8" width="8" height="8" fill="#FFFBF0" stroke="currentColor" stroke-width="2"/>
    <rect x="10" y="10" width="4" height="4" fill="#D63B4C"/>
  </svg>`;

function triggerViewEnter(el) {
  if (!el || el.hidden) return;
  el.classList.remove("view-enter");
  void el.offsetWidth;
  el.classList.add("view-enter");
  el.addEventListener("animationend", () => el.classList.remove("view-enter"), { once: true });
}

(function initShell() {
  document.querySelectorAll(".logo").forEach((el) => { el.innerHTML = HAFINA_LOGO_SVG; });

  const topbar = document.querySelector(".topbar");
  if (topbar && !topbar.querySelector(".topbar-logo")) {
    const headerLogo = document.createElement("div");
    headerLogo.className = "topbar-logo";
    headerLogo.setAttribute("role", "img");
    headerLogo.setAttribute("aria-label", "Hafina");
    headerLogo.innerHTML = HAFINA_LOGO_SVG;
    topbar.insertBefore(headerLogo, topbar.firstChild);
  }

  let session = {};
  try { session = JSON.parse(localStorage.getItem("webkasir_session") || "{}"); } catch (e) { session = {}; }
  const getSessionAccount = () => {
    if (!session.email) return null;
    try {
      const users = JSON.parse(localStorage.getItem("webkasir_users") || "{}");
      return users[session.email.toLowerCase()] || window.WebKasirAuth?.demoUsers[session.email.toLowerCase()] || null;
    } catch (e) { return null; }
  };
  const showFrozenOverlay = () => {
    if (document.querySelector(".account-frozen-overlay")) return;
    const overlay = document.createElement("div");
    overlay.className = "account-frozen-overlay";
    overlay.innerHTML = `<section class="account-frozen-dialog" role="alertdialog" aria-modal="true" aria-labelledby="frozenTitle" aria-describedby="frozenDescription"><span class="account-frozen-icon" aria-hidden="true">!</span><h1 id="frozenTitle">Akun dibekukan</h1><p id="frozenDescription">Akses sementara dihentikan oleh Pemilik. Hubungi Pemilik untuk membuka kembali akun.</p><button type="button" class="owner-primary-btn" data-frozen-logout>Keluar</button></section>`;
    overlay.addEventListener("click", (event) => {
      if (!event.target.closest("[data-frozen-logout]")) return;
      localStorage.removeItem("webkasir_session");
      window.location.href = "index.html";
    });
    document.body.classList.add("account-frozen");
    document.querySelectorAll(".sidebar, .main, .arc-hub-trigger").forEach((element) => { element.inert = true; });
    document.body.append(overlay);
    overlay.querySelector("[data-frozen-logout]").focus();
  };
  const hideFrozenOverlay = () => {
    document.querySelector(".account-frozen-overlay")?.remove();
    document.body.classList.remove("account-frozen");
    document.querySelectorAll(".sidebar, .main, .arc-hub-trigger").forEach((element) => { element.inert = false; });
  };
  const account = getSessionAccount();
  if (!account || account.deleted || account.approved === false) {
    localStorage.removeItem("webkasir_session");
    window.location.replace("index.html");
    return;
  }
  if (account?.frozen === true) showFrozenOverlay();
  const name = session.name || "Hafina";
  const initials = name.split(/\s+/).map((w) => w[0]).join("").slice(0, 2).toUpperCase();
  const nameEl = document.getElementById("userName");
  const avEl = document.getElementById("userAvatar");
  if (nameEl) nameEl.textContent = name;
  if (avEl) avEl.textContent = initials.length === 1 ? (name.slice(0, 2).toUpperCase()) : initials;

  // Tanggal di header ikut berganti saat lewat tengah malam, tanpa memuat ulang halaman
  let shownDay = "";
  function syncToday() {
    const today = new Date();
    if (today.toDateString() === shownDay) return;
    const isNewDay = shownDay !== "";
    shownDay = today.toDateString();
    const dateEl = document.getElementById("todayDate");
    if (dateEl) dateEl.textContent = today.toLocaleDateString("id-ID", { day: "numeric", month: "long", year: "numeric" });
    if (isNewDay) window.dispatchEvent(new Event("daychange"));
  }
  syncToday();
  setInterval(syncToday, 30000);
  document.addEventListener("visibilitychange", () => { if (!document.hidden) syncToday(); });

  // Navigasi menu melingkar
  const sidebar = document.querySelector(".sidebar");
  const backdrop = document.getElementById("backdrop");
  const sbHide = document.getElementById("sbHide");
  let arcTrigger = document.querySelector(".arc-hub-trigger");
  if (sidebar && !arcTrigger) {
    arcTrigger = document.createElement("button");
    arcTrigger.type = "button";
    arcTrigger.className = "arc-hub-trigger";
    arcTrigger.setAttribute("aria-label", "Buka menu radial Hafina");
    arcTrigger.setAttribute("aria-expanded", "false");
    arcTrigger.innerHTML = `${ARC_WHEEL_ICON}<span class="arc-hub-label">MENU</span>`;
    document.body.append(arcTrigger);
  }

  const navLinks = sidebar ? Array.from(sidebar.querySelectorAll(".nav a")) : [];
  const getActiveIndex = () => Math.max(0, navLinks.findIndex((el) => el.classList.contains("active")));
  let targetOffset = getActiveIndex();
  let currentOffset = targetOffset;
  let targetOpen = 0;
  let openProgress = 0;
  let openFrom = 0;
  let openStart = 0;
  let openDuration = 540;
  let lastRafTime = 0;
  let wheelRaf = null;
  let snapTimer = null;
  const prefersReduced = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  function renderArcWheel() {
    const count = navLinks.length;
    if (!count) return;
    const isSmall = window.matchMedia("(max-width: 600px)").matches;
    const hubOriginX = isSmall ? 26 : 36;
    const hubStartX = isSmall ? 48 : 76;
    const arcRadiusX = isSmall ? 72 : 96;
    const arcRadiusY = isSmall ? 156 : 206;
    const angleStep = (isSmall ? 28 : 30) * (Math.PI / 180);
    const fadeStart = count === 4 ? 1.45 : 1.95;
    const fadeEnd = count === 4 ? 1.95 : 2.48;
    const maxScale = isSmall ? 1.08 : 1.13;
    const minScale = 0.74;

    navLinks.forEach((link, i) => {
      let d;
      if (count >= 4) {
        d = ((i - currentOffset) % count + count) % count;
        if (d > count / 2) d -= count;
      } else {
        d = i - currentOffset;
      }
      const absD = Math.abs(d);
      const vis = absD <= fadeStart ? 1 : absD >= fadeEnd ? 0 : 1 - (absD - fadeStart) / (fadeEnd - fadeStart);
      const clampedTheta = Math.max(-1.32, Math.min(1.32, d * angleStep));
      const targetX = hubStartX + Math.cos(clampedTheta) * arcRadiusX;
      const targetY = Math.sin(clampedTheta) * arcRadiusY;
      const focus = Math.max(0, 1 - absD / 2.25);
      const slotScale = minScale + (maxScale - minScale) * Math.pow(focus, 1.35);

      const stagger = Math.min(0.22, absD * 0.065);
      const localOpen = Math.max(0, Math.min(1, (openProgress - stagger) / (1 - stagger)));

      const x = hubOriginX + (targetX - hubOriginX) * localOpen;
      const y = targetY * (0.35 + 0.65 * localOpen);
      const scale = 0.62 + (slotScale - 0.62) * localOpen;
      const alpha = vis * Math.pow(localOpen, 0.85);

      link.style.transform = `translate3d(${x.toFixed(1)}px, calc(${y.toFixed(1)}px - 50%), 0) scale(${scale.toFixed(3)})`;
      link.style.opacity = alpha.toFixed(3);
      link.style.zIndex = String(Math.round(30 - absD * 10));
      const interactive = localOpen > 0.65 && vis > 0.35;
      link.style.pointerEvents = interactive ? "auto" : "none";
      link.tabIndex = interactive ? 0 : -1;
      link.classList.toggle("is-wheel-center", absD < 0.45 && localOpen > 0.6);
    });
  }

  function tickArcWheel(now) {
    if (prefersReduced()) {
      currentOffset = targetOffset;
      openProgress = targetOpen;
      renderArcWheel();
      wheelRaf = null;
      return;
    }
    const dt = Math.min(0.05, Math.max(0.001, (now - lastRafTime) / 1000));
    lastRafTime = now;

    const rawT = openDuration > 0 ? Math.min(1, (now - openStart) / openDuration) : 1;
    const easedT = targetOpen === 1
      ? 1 - Math.pow(1 - rawT, 4)
      : rawT < 0.5
        ? 4 * rawT * rawT * rawT
        : 1 - Math.pow(-2 * rawT + 2, 3) / 2;
    openProgress = openFrom + (targetOpen - openFrom) * easedT;

    const smoothFactor = 1 - Math.exp(-11 * dt);
    currentOffset += (targetOffset - currentOffset) * smoothFactor;

    const offsetSettled = Math.abs(targetOffset - currentOffset) < 0.0015;
    const openSettled = rawT >= 1;
    if (offsetSettled) currentOffset = targetOffset;
    if (openSettled) openProgress = targetOpen;

    renderArcWheel();
    if (!offsetSettled || !openSettled) {
      wheelRaf = requestAnimationFrame(tickArcWheel);
    } else {
      wheelRaf = null;
    }
  }

  function startArcAnim() {
    if (wheelRaf === null) {
      lastRafTime = performance.now();
      wheelRaf = requestAnimationFrame(tickArcWheel);
    }
  }

  function clampTargetIfShort() {
    if (navLinks.length <= 3) {
      targetOffset = Math.max(0, Math.min(Math.max(0, navLinks.length - 1), targetOffset));
    }
  }

  function scheduleSnap() {
    clearTimeout(snapTimer);
    snapTimer = setTimeout(() => {
      targetOffset = Math.round(targetOffset);
      clampTargetIfShort();
      startArcAnim();
    }, 150);
  }

  function nudgeWheel(delta) {
    if (navLinks.length <= 1) return;
    targetOffset += delta;
    clampTargetIfShort();
    startArcAnim();
    scheduleSnap();
  }

  if (sidebar && navLinks.length > 3 && !sidebar.querySelector(".arc-scroll-cue")) {
    const upBtn = document.createElement("button");
    upBtn.type = "button";
    upBtn.className = "arc-scroll-cue arc-scroll-cue--up";
    upBtn.setAttribute("aria-label", "Putar menu ke atas");
    upBtn.textContent = "▲";
    upBtn.addEventListener("click", () => {
      clearTimeout(snapTimer);
      targetOffset = Math.round(targetOffset) - 1;
      clampTargetIfShort();
      startArcAnim();
    });

    const downBtn = document.createElement("button");
    downBtn.type = "button";
    downBtn.className = "arc-scroll-cue arc-scroll-cue--down";
    downBtn.setAttribute("aria-label", "Putar menu ke bawah");
    downBtn.textContent = "▼";
    downBtn.addEventListener("click", () => {
      clearTimeout(snapTimer);
      targetOffset = Math.round(targetOffset) + 1;
      clampTargetIfShort();
      startArcAnim();
    });

    sidebar.append(upBtn, downBtn);
  }

  function setArcOpen(open) {
    if (open && targetOpen === 0 && openProgress < 0.05) {
      targetOffset = getActiveIndex();
      currentOffset = targetOffset;
    }
    targetOpen = open ? 1 : 0;
    openFrom = openProgress;
    openStart = performance.now();
    openDuration = open ? 540 : 400;

    document.body.classList.toggle("arc-open", open);
    document.body.classList.toggle("sb-mobile-open", open);
    if (arcTrigger) {
      arcTrigger.setAttribute("aria-expanded", String(open));
      arcTrigger.setAttribute("aria-label", open ? "Tutup menu radial Hafina" : "Buka menu radial Hafina");
    }
    startArcAnim();
  }

  const toggleArc = () => setArcOpen(!document.body.classList.contains("arc-open"));
  renderArcWheel();
  let resizeTimer;
  window.addEventListener("resize", () => {
    clearTimeout(resizeTimer);
    resizeTimer = setTimeout(renderArcWheel, 80);
  });

  const handleArcWheel = (e) => {
    if (!document.body.classList.contains("arc-open") || navLinks.length <= 1) return;
    e.preventDefault();
    const step = Math.max(-1.2, Math.min(1.2, e.deltaY / 110));
    nudgeWheel(step);
  };
  sidebar?.addEventListener("wheel", handleArcWheel, { passive: false });
  backdrop?.addEventListener("wheel", handleArcWheel, { passive: false });

  let touchY = null;
  sidebar?.addEventListener("touchstart", (e) => {
    if (!document.body.classList.contains("arc-open")) return;
    touchY = e.touches[0]?.clientY ?? null;
  }, { passive: true });
  sidebar?.addEventListener("touchmove", (e) => {
    if (!document.body.classList.contains("arc-open") || touchY === null || navLinks.length <= 1) return;
    const nextY = e.touches[0]?.clientY;
    if (typeof nextY !== "number") return;
    const dy = touchY - nextY;
    touchY = nextY;
    if (Math.abs(dy) > 1) {
      e.preventDefault();
      nudgeWheel(dy / 64);
    }
  }, { passive: false });
  sidebar?.addEventListener("touchend", () => {
    if (touchY !== null) {
      touchY = null;
      scheduleSnap();
    }
  }, { passive: true });

  arcTrigger?.addEventListener("click", toggleArc);
  sbHide?.addEventListener("click", () => setArcOpen(false));
  backdrop?.addEventListener("click", () => setArcOpen(false));
  document.addEventListener("keydown", (e) => {
    if (!document.body.classList.contains("arc-open")) return;
    if (e.key === "Escape") {
      setArcOpen(false);
    } else if (e.key === "ArrowDown") {
      e.preventDefault();
      nudgeWheel(1);
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      nudgeWheel(-1);
    }
  });

  document.querySelectorAll("main").forEach((m) => {
    if (!m.hidden) triggerViewEnter(m);
  });

  document.querySelectorAll(".nav a").forEach((a) => {
    a.addEventListener("click", (e) => {
      if (a.id === "sbLogout") return;
      e.preventDefault();
      const dashboardView = document.getElementById("dashboardView");
      const ownerHistoryView = document.getElementById("ownerHistoryView");
      const ownerProductsView = document.getElementById("ownerProductsView");
      const ownerFinanceView = document.getElementById("ownerFinanceView");
      const ownerEmployeesView = document.getElementById("ownerEmployeesView");
      const ownerSettingsView = document.getElementById("ownerSettingsView");
      const ownerAiView = document.getElementById("ownerAiView");
      if (dashboardView && ownerHistoryView && ownerProductsView && ownerFinanceView && ownerEmployeesView && ownerSettingsView && ownerAiView && ["nav-ringkasan", "nav-riwayat", "nav-produk", "nav-ai", "nav-keuangan", "nav-karyawan", "nav-pengaturan"].includes(a.dataset.testid)) {
        const view = a.dataset.testid === "nav-riwayat" ? "history" : a.dataset.testid === "nav-produk" ? "products" : a.dataset.testid === "nav-ai" ? "ai" : a.dataset.testid === "nav-keuangan" ? "finance" : a.dataset.testid === "nav-karyawan" ? "employees" : a.dataset.testid === "nav-pengaturan" ? "settings" : "dashboard";
        dashboardView.hidden = view !== "dashboard";
        ownerHistoryView.hidden = view !== "history";
        ownerProductsView.hidden = view !== "products";
        ownerFinanceView.hidden = view !== "finance";
        ownerEmployeesView.hidden = view !== "employees";
        ownerSettingsView.hidden = view !== "settings";
        ownerAiView.hidden = view !== "ai";
        document.querySelectorAll(".nav a").forEach((link) => link.classList.toggle("active", link === a));
        triggerViewEnter([dashboardView, ownerHistoryView, ownerProductsView, ownerFinanceView, ownerEmployeesView, ownerSettingsView, ownerAiView].find((el) => !el.hidden));
        setArcOpen(false);
        window.dispatchEvent(new CustomEvent("ownerviewshow", { detail: view }));
        return;
      }
      const historyView = document.getElementById("historyView");
      const orderView = document.getElementById("orderView");
      const settingsView = document.getElementById("settingsView");
      if (historyView && orderView && settingsView && ["nav-buat-pesanan", "nav-riwayat", "nav-pengaturan"].includes(a.dataset.testid)) {
        const showingHistory = a.dataset.testid === "nav-riwayat";
        const showingSettings = a.dataset.testid === "nav-pengaturan";
        historyView.hidden = !showingHistory;
        orderView.hidden = showingHistory || showingSettings;
        settingsView.hidden = !showingSettings;
        document.querySelectorAll(".nav a").forEach((link) => link.classList.toggle("active", link === a));
        triggerViewEnter(showingHistory ? historyView : showingSettings ? settingsView : orderView);
        setArcOpen(false);
        if (showingHistory) window.dispatchEvent(new Event("historyviewshow"));
        return;
      }
      if (a.classList.contains("active")) return setArcOpen(false);
      showToast(`Halaman ${a.textContent.trim()} segera hadir (demo).`);
    });
  });

  function closeLogoutModal() {
    const modal = document.getElementById("logoutConfirmModal");
    if (!modal) return;
    modal.classList.remove("is-open");
    modal.setAttribute("aria-hidden", "true");
    document.body.classList.remove("logout-modal-open");
  }

  function ensureLogoutModal() {
    let modal = document.getElementById("logoutConfirmModal");
    if (modal) return modal;
    modal = document.createElement("div");
    modal.id = "logoutConfirmModal";
    modal.className = "logout-modal";
    modal.setAttribute("aria-hidden", "true");
    modal.innerHTML = `
      <div class="logout-modal__backdrop" data-logout-close></div>
      <section class="logout-modal__dialog" role="dialog" aria-modal="true" aria-labelledby="logoutConfirmTitle">
        <header class="logout-modal__bar" aria-hidden="true">
          <div class="logout-modal__dots">
            <span class="nb-dot nb-dot--red"></span>
            <span class="nb-dot nb-dot--gold"></span>
            <span class="nb-dot nb-dot--green"></span>
          </div>
          <span class="logout-modal__bar-title">SESI.EXE · KONFIRMASI</span>
          <span class="logout-modal__tag">8-BIT</span>
        </header>
        <div class="logout-modal__body">
          <div class="logout-modal__icon" aria-hidden="true">
            <svg class="i" viewBox="0 0 24 24"><path d="M10 17l5-5-5-5M15 12H3"/><path d="M12 3h6a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2h-6"/></svg>
          </div>
          <h2 id="logoutConfirmTitle">Keluar dari Hafina?</h2>
          <div class="logout-modal__user">
            <small>AKUN AKTIF</small>
            <b id="logoutConfirmName">Hafina</b>
          </div>
          <p class="logout-modal__desc">Sesi Anda akan diakhiri. Anda perlu masuk kembali untuk mengakses halaman ini.</p>
          <footer class="logout-modal__actions">
            <button type="button" class="owner-outline-btn" data-logout-close>Batal</button>
            <button type="button" class="owner-danger-btn" id="confirmLogoutBtn">Ya, Keluar</button>
          </footer>
        </div>
      </section>`;
    document.body.append(modal);
    modal.addEventListener("click", (ev) => {
      if (ev.target.closest("[data-logout-close]")) closeLogoutModal();
    });

    modal.querySelector("#confirmLogoutBtn")?.addEventListener("click", () => {
      localStorage.removeItem("webkasir_session");
      window.location.replace("index.html");
    });

    document.addEventListener("keydown", (ev) => {
      if (ev.key === "Escape" && modal.classList.contains("is-open")) {
        ev.preventDefault();
        closeLogoutModal();
      }
    });
    return modal;
  }

  const handleLogout = (event) => {
    event?.preventDefault();
    setArcOpen(false);
    const modal = ensureLogoutModal();
    const label = modal.querySelector("#logoutConfirmName");
    if (label) label.textContent = session.name || "Hafina";
    modal.classList.add("is-open");
    modal.setAttribute("aria-hidden", "false");
    document.body.classList.add("logout-modal-open");
    modal.querySelector("#confirmLogoutBtn")?.focus();
  };
  document.getElementById("sbLogout")?.addEventListener("click", handleLogout);
  window.addEventListener("storage", (e) => {
    if (e.key !== "webkasir_users") return;
    const updatedAccount = getSessionAccount();
    if (!updatedAccount || updatedAccount.deleted || updatedAccount.approved === false) {
      localStorage.removeItem("webkasir_session");
      window.location.replace("index.html");
    } else if (updatedAccount?.frozen === true) showFrozenOverlay();
    else hideFrozenOverlay();
  });
  // Tombol pada halaman Tentang membuka menu terkait
  document.addEventListener("click", (e) => {
    const target = e.target.closest("[data-about-goto]")?.dataset.aboutGoto;
    if (target) document.querySelector(`.sidebar .nav a[data-testid="${target}"]`)?.click();
  });
  window.addEventListener("accountemailchange", (e) => { session.email = e.detail.email; });
})();
