/* Asisten AI SiapStok — terhubung ke backend FastAPI melalui gateway /ai-api (khusus Pemilik). */
(function () {
  "use strict";

  const API_BASE = "/ai-api";
  const STATUS_INTERVAL_MS = 30000;

  const $ = (id) => document.getElementById(id);
  const view = $("ownerAiView");
  const modal = $("aiKeyModal");
  const actionModal = $("aiActionModal");
  const fab = $("aiFab");
  const drawer = $("aiDrawer");
  if (!view || !modal) return;

  function syncFabVisibility() {
    if (fab) fab.hidden = view.hidden;
  }

  const esc = (v) =>
    String(v ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const rp = (n) => {
    const v = Math.round(Number(n) || 0);
    const s = Math.abs(v).toString().replace(/\B(?=(\d{3})+(?!\d))/g, ".");
    return v < 0 ? `-Rp${s}` : `Rp${s}`;
  };
  const notify = (msg) => {
    if (typeof showToast === "function") showToast(msg);
  };

  function formatReadableText(raw) {
    const safe = esc(raw || "").replace(/\*\*(.+?)\*\*/g, "<strong>$1</strong>");
    const lines = safe.split(/\r?\n/);
    let html = "";
    let inList = false;
    for (const line of lines) {
      const trimmed = line.trim();
      if (!trimmed) {
        if (inList) {
          html += "</ul>";
          inList = false;
        }
        continue;
      }
      if (/^[-•*]\s+/.test(trimmed)) {
        if (!inList) {
          html += "<ul>";
          inList = true;
        }
        html += `<li>${trimmed.replace(/^[-•*]\s+/, "")}</li>`;
      } else {
        if (inList) {
          html += "</ul>";
          inList = false;
        }
        html += `<p>${trimmed}</p>`;
      }
    }
    if (inList) html += "</ul>";
    return html || "<p>Selesai.</p>";
  }

  let pollTimer = null;

  const api = (path, { method, body } = {}) =>
    window.WebKasirSync.request(API_BASE + path, { method, body, timeoutMs: 60000 });

  const formatDateTime = (iso) =>
    iso ? new Date(iso).toLocaleString("id-ID", { day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" }) : "-";

  // Modal verifikasi dan penolakan
  function openActionModal(title, bodyHtml) {
    if (!actionModal) return;
    $("aiActionTitle").textContent = title;
    $("aiActionBody").innerHTML = bodyHtml;
    actionModal.classList.add("is-open");
    actionModal.setAttribute("aria-hidden", "false");
  }

  function closeActionModal() {
    if (!actionModal) return;
    actionModal.classList.remove("is-open");
    actionModal.setAttribute("aria-hidden", "true");
    $("aiActionBody").innerHTML = "";
  }

  // Status dan pemuatan data
  async function refreshStatus() {
    const badge = $("aiStatusBadge");
    const text = $("aiStatusText");
    const pendingBadge = $("aiPendingBadge");
    try {
      const s = await api("/api/status");
      if (badge && text) {
        if (s.llm_enabled) {
          badge.classList.add("is-on");
          text.textContent = `Groq Terhubung (${s.key_masked || "LLM"}) · Mode LLM`;
        } else {
          badge.classList.remove("is-on");
          text.textContent = "Backend SiapStok Aktif · Mode Perencana Aturan";
        }
        // Di server demo kunci API dipasang pengelola, jadi tombol pengaturannya disembunyikan.
        const keyButton = view.querySelector('[data-ai-action="open-key"]');
        if (keyButton) keyButton.hidden = Boolean(s.llm_config_locked);
      }
      if (pendingBadge) {
        const n = Number(s.pending_approvals || 0);
        pendingBadge.textContent = String(n);
        pendingBadge.style.display = n > 0 ? "inline-flex" : "none";
      }
    } catch {
      if (badge && text) {
        badge.classList.remove("is-on");
        text.textContent = "Layanan AI belum terhubung";
      }
    }
  }

  async function refreshAll({ showSkeleton = false } = {}) {
    if (showSkeleton) window.HafinaMotion?.showPageSkeleton();
    try {
      await Promise.all([refreshStatus(), loadDashboard(), loadApprovals(), loadDataView(), loadLogs()]);
    } finally {
      if (showSkeleton) window.HafinaMotion?.hidePageSkeleton();
    }
  }

  // Ringkasan dan dasbor
  async function loadDashboard() {
    const box = $("aiDashboardResult");
    const sub = $("aiDashSub");
    if (!box) return;
    try {
      const d = await api("/api/dashboard");
      const s = d.sales || {};
      const fc = d.forecast || {};
      if (sub) sub.textContent = `${d.business_name} · ${s.tanggal_teks || d.business_date}`;

      const lowItems = (d.inventory?.items || []).filter((i) => i.status === "menipis");
      const anomHtml = (d.anomalies?.preview || [])
        .map(
          (a) =>
            `<div style="padding:8px 10px;border:1px solid #e2e8f0;border-radius:8px;margin-bottom:6px;font-size:0.86rem;">
              <strong>[${esc(a.tingkat).toUpperCase()}] ${esc(a.label_jenis)}</strong>
              <div style="opacity:.85;margin-top:2px;">${esc(a.detail)}</div>
            </div>`
        )
        .join("");

      const lowHtml = lowItems.length
        ? lowItems
            .map(
              (it) =>
                `<tr><td><strong>${esc(it.nama)}</strong></td><td class="ai-num">${esc(it.stok_saat_ini)} ${esc(it.satuan)}</td><td class="ai-num">${esc(it.stok_minimum)} ${esc(it.satuan)}</td><td>${esc(it.nama_pemasok)}</td></tr>`
            )
            .join("")
        : '<tr><td colspan="4">Semua stok bahan baku aman.</td></tr>';

      box.innerHTML = `
        <div class="ai-metrics">
          <div class="ai-metric"><small>Omzet Tercatat Hari Ini</small><b>${esc(s.omzet_tercatat_teks || "-")}</b><small>${s.jumlah_transaksi || 0} trx · ${s.total_porsi || 0} porsi${s.transaksi_nominal_kosong ? ` · ${s.transaksi_nominal_kosong} nominal kosong` : ""}</small></div>
          <div class="ai-metric"><small>Catatan Transaksi</small><b>${d.anomalies?.jumlah_anomali || 0} temuan</b><small>Tinggi: ${d.anomalies?.ringkasan_tingkat?.tinggi || 0} · Sedang: ${d.anomalies?.ringkasan_tingkat?.sedang || 0}</small></div>
          <div class="ai-metric"><small>Stok Menipis</small><b>${d.inventory?.jumlah_menipis || 0} bahan</b><small>${d.reconciliation?.jumlah_selisih || 0} selisih resep · ${d.counts?.purchase_orders || 0} PO</small></div>
          <div class="ai-metric"><small>Perkiraan Besok</small><b>${fc.total_prediksi_porsi || 0} porsi</b><small>Est. ${esc(fc.total_prediksi_omzet_teks || "-")}</small></div>
        </div>
        <div class="ai-two-col">
          <div>
            <h3 style="margin:0 0 8px;font-size:0.95rem;">Sorotan Catatan Hari Ini</h3>
            ${anomHtml || '<p class="ai-sub">Tidak ada kejanggalan transaksi hari ini.</p>'}
          </div>
          <div>
            <h3 style="margin:0 0 8px;font-size:0.95rem;">Bahan Baku Menipis (${lowItems.length})</h3>
            <div class="ai-scroll">
              <table class="ai-table">
                <thead><tr><th>Bahan</th><th class="ai-num">Stok</th><th class="ai-num">Min</th><th>Pemasok</th></tr></thead>
                <tbody>${lowHtml}</tbody>
              </table>
            </div>
          </div>
        </div>
      `;
    } catch (e) {
      box.innerHTML = `<div class="ai-alert ai-alert--err">${esc(e.message)}</div>`;
    }
  }

  // Antrean persetujuan
  async function loadApprovals() {
    const box = $("aiApprovalsResult");
    if (!box) return;
    try {
      const res = await api("/api/approvals");
      const items = res.approvals || [];
      if (!items.length) {
        box.innerHTML = '<p class="ai-sub">Belum ada usulan yang menunggu. Klik tombol <strong>Agen AI</strong> di pojok kanan bawah untuk mulai.</p>';
        return;
      }
      box.innerHTML = items
        .map((apv) => {
          const isPending = apv.status === "pending";
          const isPO = apv.kind === "purchase_order";
          const payload = apv.edited_payload || apv.payload || {};
          const statusText =
            { pending: "Menunggu Keputusan", approved: "Disetujui", edited: "Disetujui (Diubah)", rejected: "Ditolak" }[apv.status] || apv.status;

          const poRows = isPO
            ? (payload.items || [])
                .map(
                  (it) => `
                  <tr>
                    <td><strong>${esc(it.nama)}</strong> <span style="opacity:.7">(${esc(it.satuan)})</span></td>
                    <td class="ai-num">${esc(it.unit_price_teks || rp(it.unit_price))}</td>
                    <td class="ai-num">
                      ${
                        isPending
                          ? `<input type="number" min="0" step="${it.pack_size || 1}" data-po-qty="${esc(apv.id)}" data-ing-id="${esc(it.ingredient_id)}" value="${it.qty}" style="width:76px;padding:3px 6px;text-align:right;border:1px solid #cbd5e1;border-radius:6px;" />`
                          : `<strong>${it.qty} ${esc(it.satuan)}</strong>`
                      }
                    </td>
                    <td class="ai-num"><strong>${esc(it.subtotal_teks || rp(it.subtotal))}</strong></td>
                  </tr>`
                )
                .join("")
            : "";

          return `
            <div style="border:1px solid var(--line);border-left:4px solid ${isPending ? "#e0a526" : "#1f6f50"};border-radius:10px;padding:12px 14px;margin-bottom:10px;background:#fff;">
              <div style="display:flex;justify-content:space-between;flex-wrap:wrap;gap:6px;margin-bottom:6px;">
                <strong>${esc(apv.title)}</strong>
                <span style="font-size:0.78rem;padding:2px 8px;border-radius:99px;background:#f4f1ee;">${esc(statusText)}</span>
              </div>
              <p style="margin:0 0 8px;font-size:0.88rem;">${esc(apv.summary)}</p>
              ${
                isPO
                  ? `<div class="ai-scroll" style="margin-bottom:8px;">
                      <table class="ai-table">
                        <thead><tr><th>Bahan</th><th class="ai-num">Harga</th><th class="ai-num">Jumlah</th><th class="ai-num">Subtotal</th></tr></thead>
                        <tbody>${poRows}</tbody>
                      </table>
                    </div>`
                  : ""
              }
              ${
                isPending
                  ? `<div class="ai-apv-controls">
                      <div class="ai-apv-actions">
                        <button type="button" class="ai-btn" data-ai-approve="${esc(apv.id)}" data-ai-kind="${esc(apv.kind)}" data-ai-title="${esc(apv.title)}">${isPO ? "Setujui &amp; Kirim Pesanan" : "Setujui Tutup Buku"}</button>
                        <button type="button" class="owner-outline-btn" data-ai-reject="${esc(apv.id)}" data-ai-title="${esc(apv.title)}">Tolak</button>
                      </div>
                      <input type="text" id="note-${esc(apv.id)}" class="ai-input ai-apv-note" value="${esc(payload.note || "")}" placeholder="Catatan tambahan (opsional)..." />
                    </div>`
                  : `<div style="font-size:0.8rem;opacity:.75;">Diputuskan: ${esc(formatDateTime(apv.decided_at))}${apv.decision_note ? ` · Catatan: "${esc(apv.decision_note)}"` : ""}</div>`
              }
            </div>`;
        })
        .join("");
    } catch (e) {
      box.innerHTML = `<div class="ai-alert ai-alert--err">${esc(e.message)}</div>`;
    }
  }

  async function executeApprove(id, kind) {
    try {
      const note = ($("note-" + id)?.value || "").trim();
      let body = { payload: { note }, note };
      if (kind === "purchase_order") {
        const inputs = view.querySelectorAll(`input[data-po-qty="${id}"]`);
        const items = Array.from(inputs).map((el) => ({
          ingredient_id: el.dataset.ingId,
          qty: Number(el.value || 0),
        }));
        body = { payload: { items, note }, note };
      }
      const res = await api(`/api/approvals/${encodeURIComponent(id)}/approve`, {
        method: "POST",
        body,
      });
      closeActionModal();
      notify(res.purchase_order ? "Pesanan disetujui dan dikirim ke pemasok!" : "Tutup buku bulanan resmi disetujui!");
      await refreshAll();
    } catch (e) {
      notify(e.message || "Gagal menyetujui usulan.");
    }
  }

  function promptApprove(id, kind, title) {
    if (kind === "daily_closing") {
      openActionModal(
        "Verifikasi Tutup Buku Bulanan",
        `<div class="ai-action-warn"><strong>Perhatian:</strong> Tutup buku merekap satu bulan penuh dan hanya dapat dilakukan <strong>1 kali per bulan</strong>. Pastikan seluruh catatan transaksi dan stok bulan ini sudah Anda periksa.</div>
         <p class="ai-action-desc">Apakah Anda yakin ingin menyetujui <strong>${esc(title)}</strong> sekarang?</p>
         <div class="ai-action-footer">
           <button type="button" class="owner-outline-btn" data-ai-action-close>Batal</button>
           <button type="button" class="ai-btn" data-ai-confirm-closing="${esc(id)}">Ya, Setujui Tutup Buku</button>
         </div>`
      );
      return;
    }
    executeApprove(id, kind);
  }

  function promptReject(id, title) {
    openActionModal(
      "Tolak Usulan Persetujuan",
      `<p class="ai-action-desc">Tuliskan alasan penolakan untuk <strong>${esc(title)}</strong>. Tidak ada aksi yang akan dijalankan setelah ditolak.</p>
       <div class="ai-field" style="margin-bottom:8px;">
         <label for="aiRejectReasonInput">Alasan Penolakan</label>
         <textarea id="aiRejectReasonInput" class="ai-input" rows="3" placeholder="Contoh: Stok masih cukup dari pembelian pasar pagi"></textarea>
         <div id="aiRejectErr" style="color:#b42318;font-size:12px;margin-top:4px;"></div>
       </div>
       <div class="ai-action-footer">
         <button type="button" class="owner-outline-btn" data-ai-action-close>Batal</button>
         <button type="button" class="ai-btn" data-ai-confirm-reject="${esc(id)}">Konfirmasi Tolak</button>
       </div>`
    );
    setTimeout(() => $("aiRejectReasonInput")?.focus(), 100);
  }

  async function executeReject(id) {
    const reason = ($("aiRejectReasonInput")?.value || "").trim();
    const errEl = $("aiRejectErr");
    if (reason.length < 3) {
      if (errEl) errEl.textContent = "Mohon tuliskan alasan penolakan minimal 3 karakter.";
      return;
    }
    try {
      await api(`/api/approvals/${encodeURIComponent(id)}/reject`, {
        method: "POST",
        body: { reason },
      });
      closeActionModal();
      notify("Usulan berhasil ditolak.");
      await refreshAll();
    } catch (e) {
      if (errEl) errEl.textContent = e.message || "Gagal menolak usulan.";
    }
  }

  function promptResetDemo() {
    openActionModal(
      "Reset Data Demo",
      `<div class="ai-action-warn"><strong>Perhatian:</strong> Semua pesanan, persetujuan, dan riwayat agen akan dikembalikan ke data awal demo.</div>
       <p class="ai-action-desc">Apakah Anda yakin ingin mereset seluruh data demo sekarang?</p>
       <div class="ai-action-footer">
         <button type="button" class="owner-outline-btn" data-ai-action-close>Batal</button>
         <button type="button" class="owner-danger-btn" data-ai-confirm-reset>Ya, Reset Demo</button>
       </div>`
    );
  }

  async function executeResetDemo(btnEl) {
    if (btnEl) {
      btnEl.disabled = true;
      btnEl.textContent = "Mereset...";
    }
    try {
      await api("/api/demo/reset", { method: "POST", body: {} });
      await window.WebKasirSync?.refresh?.();
      window.dispatchEvent(new Event("demoreset"));
      closeActionModal();
      notify("Data demo berhasil dikembalikan ke awal.");
      await refreshAll({ showSkeleton: true });
    } catch (err) {
      if (btnEl) {
        btnEl.disabled = false;
        btnEl.textContent = "Ya, Reset Demo";
      }
      notify(err.message || "Gagal mereset demo.");
    }
  }

  // Stok fisik dan riwayat pemasok
  async function loadDataView() {
    const box = $("aiDataResult");
    if (!box) return;
    try {
      const [invRes, inboxRes, poRes] = await Promise.all([api("/api/inventory"), api("/api/mock-supplier/inbox"), api("/api/purchase-orders")]);
      const bdate = invRes.business_date;
      const reconItems = invRes.reconciliation?.items || [];
      const inbox = inboxRes.inbox || [];
      const orderStatus = new Map((poRes.purchase_orders || []).map((po) => [po.id, po.status]));

      const stockRows = reconItems
        .map(
          (it) => `
          <tr>
            <td><strong>${esc(it.nama)}</strong> (${esc(it.satuan)})</td>
            <td class="ai-num">${it.stok_awal}</td>
            <td class="ai-num"><input type="number" min="0" step="0.1" id="stk-${esc(it.ingredient_id)}" value="${it.stok_akhir}" style="width:72px;padding:3px 6px;text-align:right;border:1px solid #cbd5e1;border-radius:6px;" /></td>
            <td class="ai-num">${it.selisih > 0 ? "+" + it.selisih : it.selisih} (${it.selisih_persen}%)</td>
            <td><button type="button" class="owner-outline-btn" data-ai-save-stock="${esc(it.ingredient_id)}" data-ai-date="${esc(bdate)}">Simpan</button></td>
          </tr>`
        )
        .join("");

      const inboxHtml = inbox.length
        ? inbox
            .map((item) => {
              const itemsText = (item.payload?.items || []).map((x) => `${x.nama} (${x.qty} ${x.satuan})`).join(", ");
              const receipt = orderStatus.get(item.po_id) === "received"
                ? '<div style="opacity:.75;font-size:0.8rem;margin-top:6px;">Barang sudah diterima, stok sudah bertambah.</div>'
                : `<button type="button" class="owner-outline-btn" style="margin-top:8px;" data-ai-receive="${esc(item.po_id)}">Barang sudah diterima</button>`;
              return `
              <div style="padding:10px 12px;border:1px solid var(--line);border-radius:8px;margin-bottom:8px;font-size:0.86rem;background:#fcfbfa;">
                <strong>${esc(item.supplier_name || "Pemasok")}</strong> · Total: <strong>${esc(item.payload?.total_amount_teks || "-")}</strong>
                <div style="opacity:.85;margin-top:3px;">Daftar: ${esc(itemsText || "-")}</div>
                ${item.payload?.note ? `<div style="opacity:.75;font-size:0.8rem;margin-top:2px;">Catatan: "${esc(item.payload.note)}"</div>` : ""}
                ${receipt}
              </div>`;
            })
            .join("")
        : '<p class="ai-sub">Belum ada pesanan yang terkirim ke pemasok.</p>';

      box.innerHTML = `
        <div class="ai-two-col">
          <div>
            <h3 style="margin:0 0 8px;font-size:0.95rem;">Stok Fisik Harian</h3>
            <div class="ai-scroll">
              <table class="ai-table">
                <thead><tr><th>Bahan</th><th class="ai-num">Awal</th><th class="ai-num">Akhir</th><th class="ai-num">Selisih</th><th>Aksi</th></tr></thead>
                <tbody>${stockRows}</tbody>
              </table>
            </div>
          </div>
          <div>
            <h3 style="margin:0 0 8px;font-size:0.95rem;">Pesanan Terkirim ke Pemasok (${inbox.length})</h3>
            ${inboxHtml}
          </div>
        </div>
      `;
    } catch (e) {
      box.innerHTML = `<div class="ai-alert ai-alert--err">${esc(e.message)}</div>`;
    }
  }

  // Riwayat aktivitas AI
  async function loadLogs() {
    const box = $("aiLogsResult");
    if (!box) return;
    try {
      const res = await api("/api/runs?limit=15");
      const runs = res.runs || [];
      if (!runs.length) {
        box.innerHTML = '<p class="ai-sub">Belum ada riwayat tindakan AI.</p>';
        return;
      }
      const statusMap = {
        completed: { label: "Selesai", cls: "is-done" },
        awaiting_approval: { label: "Menunggu Persetujuan", cls: "is-wait" },
        running: { label: "Berjalan", cls: "" },
        failed: { label: "Gagal", cls: "" },
      };
      box.innerHTML = `<div class="ai-log-list">${runs
        .map((r) => {
          const st = statusMap[r.status] || { label: r.status, cls: "" };
          const timeShort = (r.created_at || "").replace("T", " ").slice(0, 16);
          return `
            <div class="ai-log-row">
              <button type="button" class="ai-log-trigger" data-ai-toggle-log="${esc(r.id)}">
                <span class="ai-log-cmd">${esc(r.command)}</span>
                <span class="ai-log-meta">
                  <span>${esc(timeShort)}</span>
                  <span class="ai-log-pill ${st.cls}">${esc(st.label)}</span>
                </span>
              </button>
              <div class="ai-log-body" id="log-body-${esc(r.id)}" hidden>Memuat detail...</div>
            </div>`;
        })
        .join("")}</div>`;
    } catch (e) {
      box.innerHTML = `<div class="ai-alert ai-alert--err">${esc(e.message)}</div>`;
    }
  }

  async function toggleLogRow(runId) {
    const body = $("log-body-" + runId);
    if (!body) return;
    const willOpen = body.hidden;
    body.hidden = !willOpen;
    if (!willOpen || body.dataset.loaded === "1") return;
    try {
      const detail = await api(`/api/runs/${encodeURIComponent(runId)}`);
      const planHtml = (detail.plan || []).length
        ? `<div style="margin-top:8px;"><strong>Rencana Kerja:</strong><ol>${detail.plan.map((p) => `<li>${esc(p)}</li>`).join("")}</ol></div>`
        : "";
      const stepsHtml = (detail.steps || [])
        .map((st) => `<li><strong>${esc(st.title)}</strong> (${st.duration_ms || 0} ms)</li>`)
        .join("");
      body.innerHTML = `
        ${detail.summary ? `<div>${formatReadableText(detail.summary)}</div>` : ""}
        ${planHtml}
        <div style="margin-top:8px;"><strong>Riwayat Aksi:</strong><ol>${stepsHtml || "<li>Selesai tanpa langkah tambahan.</li>"}</ol></div>
      `;
      body.dataset.loaded = "1";
    } catch {
      body.textContent = "Gagal memuat detail log.";
    }
  }

  // Jendela mengambang Agen AI
  function openDrawer() {
    if (!drawer) return;
    drawer.classList.add("is-open");
    drawer.setAttribute("aria-hidden", "false");
    document.body.classList.add("ai-drawer-open");
    setTimeout(() => $("aiCommandInput")?.focus(), 180);
  }

  function closeDrawer() {
    if (!drawer) return;
    drawer.classList.remove("is-open");
    drawer.setAttribute("aria-hidden", "true");
    document.body.classList.remove("ai-drawer-open");
  }

  // Geser dan ubah ukuran jendela Agen AI
  const DRAWER_MIN_W = 320;
  const DRAWER_MIN_H = 360;
  const DRAWER_PAD = 8;

  function isMobileViewport() {
    return window.matchMedia("(max-width: 600px)").matches;
  }

  function resetDrawerGeometry() {
    if (!drawer) return;
    drawer.style.left = "";
    drawer.style.top = "";
    drawer.style.right = "";
    drawer.style.bottom = "";
    drawer.style.width = "";
    drawer.style.height = "";
    drawer.style.maxHeight = "";
  }

  function clampDrawerToViewport() {
    if (!drawer || !drawer.style.left || isMobileViewport()) return;
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const w = Math.min(Math.max(drawer.offsetWidth, DRAWER_MIN_W), vw - DRAWER_PAD * 2);
    const h = Math.min(Math.max(drawer.offsetHeight, DRAWER_MIN_H), vh - DRAWER_PAD * 2);
    const left = Math.min(Math.max(parseFloat(drawer.style.left) || DRAWER_PAD, DRAWER_PAD), vw - w - DRAWER_PAD);
    const top = Math.min(Math.max(parseFloat(drawer.style.top) || DRAWER_PAD, DRAWER_PAD), vh - h - DRAWER_PAD);
    drawer.style.width = `${w}px`;
    drawer.style.height = `${h}px`;
    drawer.style.left = `${left}px`;
    drawer.style.top = `${top}px`;
  }

  function initDrawerDragAndResize() {
    const head = $("aiDrawerHead");
    if (!drawer || !head) return;

    let state = null;

    function lockCurrentRect() {
      const rect = drawer.getBoundingClientRect();
      drawer.style.left = `${rect.left}px`;
      drawer.style.top = `${rect.top}px`;
      drawer.style.width = `${rect.width}px`;
      drawer.style.height = `${rect.height}px`;
      drawer.style.right = "auto";
      drawer.style.bottom = "auto";
      drawer.style.maxHeight = "none";
      return rect;
    }

    head.addEventListener("pointerdown", (e) => {
      if (isMobileViewport() || e.button !== 0) return;
      if (e.target.closest("button, a, input")) return;
      const rect = lockCurrentRect();
      state = {
        mode: "drag",
        pointerId: e.pointerId,
        startX: e.clientX,
        startY: e.clientY,
        left: rect.left,
        top: rect.top,
        width: rect.width,
        height: rect.height,
      };
      drawer.classList.add("is-interacting", "is-dragging");
      head.setPointerCapture(e.pointerId);
    });

    head.addEventListener("dblclick", (e) => {
      if (e.target.closest("button, a, input")) return;
      resetDrawerGeometry();
    });

    drawer.addEventListener("pointerdown", (e) => {
      const handle = e.target.closest("[data-ai-resize]");
      if (!handle || isMobileViewport() || e.button !== 0) return;
      e.preventDefault();
      const rect = lockCurrentRect();
      state = {
        mode: "resize",
        dir: handle.dataset.aiResize,
        pointerId: e.pointerId,
        startX: e.clientX,
        startY: e.clientY,
        left: rect.left,
        top: rect.top,
        width: rect.width,
        height: rect.height,
        target: handle,
      };
      drawer.classList.add("is-interacting");
      handle.setPointerCapture(e.pointerId);
    });

    window.addEventListener("pointermove", (e) => {
      if (!state || e.pointerId !== state.pointerId) return;
      const dx = e.clientX - state.startX;
      const dy = e.clientY - state.startY;
      const vw = window.innerWidth;
      const vh = window.innerHeight;

      if (state.mode === "drag") {
        const nextLeft = Math.min(Math.max(state.left + dx, DRAWER_PAD), vw - state.width - DRAWER_PAD);
        const nextTop = Math.min(Math.max(state.top + dy, DRAWER_PAD), vh - state.height - DRAWER_PAD);
        drawer.style.left = `${nextLeft}px`;
        drawer.style.top = `${nextTop}px`;
        return;
      }

      let left = state.left;
      let top = state.top;
      let width = state.width;
      let height = state.height;
      const maxW = vw - DRAWER_PAD * 2;
      const maxH = vh - DRAWER_PAD * 2;
      const dir = state.dir;

      if (dir.includes("e")) {
        width = Math.min(Math.max(state.width + dx, DRAWER_MIN_W), vw - left - DRAWER_PAD);
      }
      if (dir.includes("s")) {
        height = Math.min(Math.max(state.height + dy, DRAWER_MIN_H), vh - top - DRAWER_PAD);
      }
      if (dir.includes("w")) {
        const rightEdge = state.left + state.width;
        const clampedLeft = Math.min(Math.max(state.left + dx, DRAWER_PAD), rightEdge - DRAWER_MIN_W);
        left = clampedLeft;
        width = Math.min(rightEdge - clampedLeft, maxW);
      }
      if (dir.includes("n")) {
        const bottomEdge = state.top + state.height;
        const clampedTop = Math.min(Math.max(state.top + dy, DRAWER_PAD), bottomEdge - DRAWER_MIN_H);
        top = clampedTop;
        height = Math.min(bottomEdge - clampedTop, maxH);
      }

      drawer.style.left = `${left}px`;
      drawer.style.top = `${top}px`;
      drawer.style.width = `${width}px`;
      drawer.style.height = `${height}px`;
    });

    const endInteraction = (e) => {
      if (!state || e.pointerId !== state.pointerId) return;
      drawer.classList.remove("is-interacting", "is-dragging");
      state = null;
    };

    window.addEventListener("pointerup", endInteraction);
    window.addEventListener("pointercancel", endInteraction);
    window.addEventListener("resize", () => {
      if (isMobileViewport()) resetDrawerGeometry();
      else clampDrawerToViewport();
    });
  }

  initDrawerDragAndResize();

  function appendChat(role, html) {
    const stream = $("aiChatStream");
    if (!stream) return null;
    const div = document.createElement("div");
    div.className = `ai-msg ai-msg--${role}`;
    div.innerHTML = html;
    stream.appendChild(div);
    stream.scrollTop = stream.scrollHeight;
    return div;
  }

  function stopPolling() {
    if (pollTimer) {
      clearInterval(pollTimer);
      pollTimer = null;
    }
  }

  async function submitAgentCommand(e) {
    if (e) e.preventDefault();
    const input = $("aiCommandInput");
    const btn = $("aiRunBtn");
    const cmd = (input?.value || "").trim();
    if (cmd.length < 2 || btn?.disabled) return;

    appendChat("user", esc(cmd));
    input.value = "";
    if (btn) {
      btn.disabled = true;
    }
    const botBubble = appendChat(
      "bot",
      `<div class="ai-typing-wave" role="status" aria-label="Agen AI sedang memproses"><span></span><span></span><span></span></div>`
    );
    if (botBubble) botBubble.classList.add("ai-msg--loading");

    try {
      const created = await api("/api/runs?wait=false", {
        method: "POST",
        body: { command: cmd },
      });

      stopPolling();
      pollTimer = setInterval(async () => {
        try {
          const detail = await api(`/api/runs/${encodeURIComponent(created.id)}`);
          if (detail.status !== "running") {
            stopPolling();
            if (btn) {
              btn.disabled = false;
            }
            const pendingCount = (detail.approvals || []).filter((a) => a.status === "pending").length;
            const ctaHtml =
              pendingCount > 0
                ? `<div class="ai-msg-cta"><span>Ada <strong>${pendingCount} usulan</strong> baru.</span><button type="button" class="ai-btn" style="padding:6px 12px;font-size:12px;" data-ai-scroll="aiSecApprovals">Lihat Persetujuan</button></div>`
                : "";
            if (botBubble) {
              botBubble.classList.remove("ai-msg--loading");
              botBubble.innerHTML = detail.error
                ? `<div class="ai-alert ai-alert--err" style="margin:0;">${esc(detail.error)}</div>`
                : `${formatReadableText(detail.summary || "Permintaan selesai diproses.")}${ctaHtml}`;
            }
            const stream = $("aiChatStream");
            if (stream) stream.scrollTop = stream.scrollHeight;
            refreshAll();
          }
        } catch {
          stopPolling();
          if (botBubble) {
            botBubble.classList.remove("ai-msg--loading");
            botBubble.innerHTML = `<div class="ai-alert ai-alert--err" style="margin:0;">Koneksi terputus saat memproses permintaan. Silakan coba lagi.</div>`;
          }
          if (btn) {
            btn.disabled = false;
          }
        }
      }, 1100);
    } catch (err) {
      if (botBubble) {
        botBubble.classList.remove("ai-msg--loading");
        botBubble.innerHTML = `<div class="ai-alert ai-alert--err" style="margin:0;">${esc(err.message)}</div>`;
      }
      if (btn) {
        btn.disabled = false;
      }
    }
  }

  // Modal konfigurasi kunci API Groq
  function openKeyModal() {
    modal.classList.add("is-open");
    modal.setAttribute("aria-hidden", "false");
    const alertBox = $("aiModalAlert");
    if (alertBox) alertBox.innerHTML = "";
    $("aiKeyInput")?.focus();
  }
  function closeKeyModal() {
    modal.classList.remove("is-open");
    modal.setAttribute("aria-hidden", "true");
  }

  async function saveGroqKey() {
    const input = $("aiKeyInput");
    const alertBox = $("aiModalAlert");
    const key = (input?.value || "").trim();
    if (!key) {
      if (alertBox) alertBox.innerHTML = '<div class="ai-alert ai-alert--err">Masukkan kunci API Groq (diawali gsk_...).</div>';
      return;
    }
    if (alertBox) alertBox.innerHTML = '<div class="ai-alert">Memverifikasi koneksi ke Groq...</div>';
    try {
      const res = await api("/api/llm/config", {
        method: "POST",
        body: { api_key: key, persist_env: true, verify_first: true },
      });
      if (input) input.value = "";
      if (alertBox) alertBox.innerHTML = `<div class="ai-alert ai-alert--ok">Berhasil terhubung! (${esc(res.key_masked)}) — Mode LLM aktif.</div>`;
      notify("Groq API Key berhasil diverifikasi & diaktifkan!");
      await refreshStatus();
    } catch (e) {
      if (alertBox) alertBox.innerHTML = `<div class="ai-alert ai-alert--err">${esc(e.message)}</div>`;
    }
  }

  // Pengikatan event halaman
  $("aiAgentForm")?.addEventListener("submit", submitAgentCommand);

  async function handleAiClick(e) {
    const logBtn = e.target.closest("[data-ai-toggle-log]");
    if (logBtn) return toggleLogRow(logBtn.dataset.aiToggleLog);

    const quickBtn = e.target.closest("[data-ai-cmd]");
    if (quickBtn) {
      const input = $("aiCommandInput");
      if (input) {
        input.value = quickBtn.dataset.aiCmd;
        input.focus();
      }
      return;
    }

    const scrollBtn = e.target.closest("[data-ai-scroll]");
    if (scrollBtn) {
      $(scrollBtn.dataset.aiScroll)?.scrollIntoView({ behavior: "smooth", block: "start" });
      return;
    }

    const apvBtn = e.target.closest("[data-ai-approve]");
    if (apvBtn) return promptApprove(apvBtn.dataset.aiApprove, apvBtn.dataset.aiKind, apvBtn.dataset.aiTitle);

    const rejBtn = e.target.closest("[data-ai-reject]");
    if (rejBtn) return promptReject(rejBtn.dataset.aiReject, rejBtn.dataset.aiTitle);

    const receiveBtn = e.target.closest("[data-ai-receive]");
    if (receiveBtn) {
      receiveBtn.disabled = true;
      try {
        await api(`/api/purchase-orders/${encodeURIComponent(receiveBtn.dataset.aiReceive)}/receive`, { method: "POST", body: {} });
        await window.WebKasirSync?.refresh?.();
        window.dispatchEvent(new CustomEvent("hafina:inventory-updated"));
        notify("Stok bahan baku bertambah sesuai PO! Kapasitas pembuatan produk di menu Produk ikut diperbarui.");
      } catch (err) {
        notify(err.message);
      }
      await refreshAll();
      return;
    }

    const stkBtn = e.target.closest("[data-ai-save-stock]");
    if (stkBtn) {
      const iid = stkBtn.dataset.aiSaveStock;
      const dt = stkBtn.dataset.aiDate;
      const val = Number($("stk-" + iid)?.value || 0);
      try {
        await api(`/api/stock-counts/${encodeURIComponent(dt)}/${encodeURIComponent(iid)}`, {
          method: "PATCH",
          body: { closing: val },
        });
        notify("Stok akhir berhasil diperbarui.");
        await refreshAll();
      } catch (err) {
        notify(err.message || "Gagal memperbarui stok.");
      }
      return;
    }

    const actionBtn = e.target.closest("[data-ai-action]");
    if (!actionBtn) return;
    const act = actionBtn.dataset.aiAction;
    if (act === "open-key") openKeyModal();
    if (act === "toggle-drawer") drawer?.classList.contains("is-open") ? closeDrawer() : openDrawer();
    if (act === "close-drawer") closeDrawer();
    if (act === "refresh-all") refreshAll({ showSkeleton: true });
    if (act === "refresh-approvals") loadApprovals();
    if (act === "refresh-data") loadDataView();
    if (act === "refresh-logs") loadLogs();
    if (act === "reset-drawer") resetDrawerGeometry();
    if (act === "reset-demo") return promptResetDemo();
  }

  view.addEventListener("click", handleAiClick);
  fab?.addEventListener("click", handleAiClick);
  drawer?.addEventListener("click", handleAiClick);

  document.addEventListener("keydown", (e) => {
    if (e.key !== "Escape") return;
    if (actionModal?.classList.contains("is-open")) return closeActionModal();
    if (modal.classList.contains("is-open")) return closeKeyModal();
    if (drawer?.classList.contains("is-open")) closeDrawer();
  });

  modal.addEventListener("click", (e) => {
    if (e.target === modal || e.target.closest("[data-ai-close]")) closeKeyModal();
    if (e.target.closest("[data-ai-save-key]")) saveGroqKey();
  });

  actionModal?.addEventListener("click", (e) => {
    if (e.target === actionModal || e.target.closest("[data-ai-action-close]")) return closeActionModal();
    const confirmClosing = e.target.closest("[data-ai-confirm-closing]");
    if (confirmClosing) return executeApprove(confirmClosing.dataset.aiConfirmClosing, "daily_closing");
    const confirmReject = e.target.closest("[data-ai-confirm-reject]");
    if (confirmReject) return executeReject(confirmReject.dataset.aiConfirmReject);
    const confirmReset = e.target.closest("[data-ai-confirm-reset]");
    if (confirmReset) return executeResetDemo(confirmReset);
  });

  window.addEventListener("ownerviewshow", (e) => {
    syncFabVisibility();
    if (e.detail === "ai") refreshAll({ showSkeleton: true });
    else closeDrawer();
  });

  syncFabVisibility();
  if (!view.hidden) refreshAll({ showSkeleton: true });
  setInterval(refreshStatus, STATUS_INTERVAL_MS);
})();
