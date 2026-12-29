/* Manajemen akun: seluruh tugas Admin kini dikerjakan Pemilik dari menu Karyawan. */
const ACCOUNT_CHANGE_REQUESTS_KEY = "webkasir_account_change_requests";
const PASSWORD_REQUESTS_KEY = "webkasir_password_requests";

function ownerCurrentSession() {
  try { return JSON.parse(localStorage.getItem("webkasir_session") || "{}"); } catch (e) { return {}; }
}

/** Akun demo bawaan digabung dengan akun tersimpan; akun Admin lama terbaca sebagai Pemilik. */
function managedUsers() {
  const merged = { ...window.WebKasirAuth.demoUsers, ...ownerUsers() };
  return Object.fromEntries(Object.entries(merged).filter(([, user]) => user).map(([email, user]) => [email, window.WebKasirAuth.normalizeUser({ ...user })]));
}

function getAllManagedAccounts() {
  return Object.entries(managedUsers())
    .filter(([, user]) => !user.deleted)
    .map(([email, user]) => ({ ...user, email, approved: user.approved !== false }));
}

function readRequestList(key) {
  try {
    const requests = JSON.parse(localStorage.getItem(key) || "[]");
    return Array.isArray(requests) ? requests : [];
  } catch (error) { return []; }
}
const readAccountChangeRequests = () => readRequestList(ACCOUNT_CHANGE_REQUESTS_KEY);
const readPasswordRequests = () => readRequestList(PASSWORD_REQUESTS_KEY);

function resolveOwnerAccount(email) {
  const target = String(email || "").toLowerCase();
  const accounts = getAllManagedAccounts();
  const direct = accounts.find((item) => item.email.toLowerCase() === target);
  if (direct) return { email: direct.email, user: direct };
  const moved = accounts.find((item) => Array.isArray(item.emailHistory) && item.emailHistory.some((h) => String(h.email || "").toLowerCase() === target));
  return moved ? { email: moved.email, user: moved } : null;
}

async function reviewOwnerAccountChange(requestId, approve) {
  const requests = readAccountChangeRequests();
  const request = requests.find((item) => item.id === requestId && item.status === "pending");
  if (!request) return;
  try {
    if (approve) await applyAccountChange(request);
    request.status = approve ? "approved" : "rejected";
    request.reviewedAt = new Date().toISOString();
    request.reviewedBy = ownerCurrentSession().email || "pemilik";
    if (!approve) request.reviewNote = "Silakan hubungi Pemilik untuk informasi lebih lanjut.";
    localStorage.setItem(ACCOUNT_CHANGE_REQUESTS_KEY, JSON.stringify(requests));
    closeOwnerModal();
    renderOwnerEmployees();
    showToast(approve ? "Perubahan akun disetujui dan diterapkan." : "Permintaan perubahan akun ditolak.");
  } catch (error) {
    showToast(error.message);
  }
}

async function applyAccountChange(request) {
  const account = resolveOwnerAccount(request.email);
  if (!account) throw new Error("Akun pemohon tidak ditemukan.");
  const users = managedUsers();
  const updated = { ...users[account.email] };
  if (request.type === "email") {
    const newEmail = String(request.newEmail || "").trim().toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(newEmail)) throw new Error("Alamat email baru tidak valid.");
    if (users[newEmail] && !users[newEmail].deleted) throw new Error("Email baru sudah digunakan akun lain.");
    if (!Array.isArray(updated.emailHistory) || !updated.emailHistory.length) window.WebKasirAuth.addEmailHistory(updated, account.email, "Email sebelum perubahan");
    window.WebKasirAuth.addEmailHistory(updated, newEmail, "Email disetujui Pemilik");
    if (request.migrationPasswordRecord && !updated.passwordHash) Object.assign(updated, request.migrationPasswordRecord);
    delete updated.defaultPassword;
    users[account.email] = { deleted: true };
    users[newEmail] = updated;
  } else {
    if (!request.newPasswordRecord?.passwordHash) throw new Error("Data permintaan kata sandi tidak lengkap.");
    Object.assign(updated, request.newPasswordRecord);
    delete updated.defaultPassword;
    window.WebKasirAuth.addPasswordHistory(updated, "Perubahan kata sandi disetujui Pemilik");
    users[account.email] = updated;
  }
  localStorage.setItem("webkasir_users", JSON.stringify(users));
}

/** Tutup permintaan lupa sandi; bila `password` diisi, sandi sementara dipasang ke akunnya. */
async function resolvePasswordRequest(requestId, password = "") {
  const requests = readPasswordRequests();
  const request = requests.find((item) => item.id === requestId && item.status === "pending");
  if (!request) throw new Error("Permintaan sudah tidak tersedia.");
  if (password) {
    if (password.length < 6) throw new Error("Kata sandi sementara minimal 6 karakter.");
    const account = resolveOwnerAccount(request.email);
    if (!account) throw new Error("Akun pemohon tidak ditemukan.");
    const users = managedUsers();
    const updated = { ...users[account.email], ...(await window.WebKasirAuth.createPasswordRecord(password)) };
    delete updated.defaultPassword;
    window.WebKasirAuth.addPasswordHistory(updated, "Kata sandi diatur ulang oleh Pemilik");
    users[account.email] = updated;
    localStorage.setItem("webkasir_users", JSON.stringify(users));
  }
  request.status = password ? "completed" : "closed";
  request.resolvedAt = new Date().toISOString();
  localStorage.setItem(PASSWORD_REQUESTS_KEY, JSON.stringify(requests));
}

function accountHistoryMarkup(user, currentEmail) {
  const emailHistory = Array.isArray(user.emailHistory) ? user.emailHistory : [];
  const nameHistory = Array.isArray(user.nameHistory) ? user.nameHistory : [];
  const passwordHistory = Array.isArray(user.passwordHistory) ? user.passwordHistory : [];
  const emails = emailHistory.length ? emailHistory : [{ email: currentEmail, action: "Email saat ini", date: "" }];
  const emailItems = emails.map((entry) => `<li><b>${escapeEmployeeHtml(entry.email)}</b><small>${escapeEmployeeHtml(entry.action || "Email")}${entry.date ? ` · ${new Date(entry.date).toLocaleString("id-ID")}` : ""}</small></li>`).join("");
  const nameItems = nameHistory.length ? nameHistory.slice().reverse().map((entry) => `<li><b>${escapeEmployeeHtml(entry.oldName || "—")} → ${escapeEmployeeHtml(entry.newName || "—")}</b><small>${escapeEmployeeHtml(entry.action || "Nama diubah")}${entry.date ? ` · ${new Date(entry.date).toLocaleString("id-ID")}` : ""}</small></li>`).join("") : `<li><small>Belum ada riwayat perubahan nama.</small></li>`;
  const secItems = passwordHistory.length ? passwordHistory.slice().reverse().map((entry) => `<li><b>${escapeEmployeeHtml(entry.action || "Perubahan kata sandi")}</b><small>${entry.date ? new Date(entry.date).toLocaleString("id-ID") : "Waktu tidak tersedia"}</small></li>`).join("") : `<li><small>Belum ada riwayat perubahan.</small></li>`;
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
  const requests = readPasswordRequests().filter((request) => request.status === "pending").sort((a, b) => (b.requestedAt || "").localeCompare(a.requestedAt || ""));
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

function openOwnerPasswordReset(requestId) {
  const request = readPasswordRequests().find((item) => item.id === requestId && item.status === "pending");
  if (!request) return;
  renderOwnerModal(`<div class="owner-modal-backdrop" data-owner-close></div><section class="owner-dialog" role="dialog" aria-modal="true"><header class="owner-dialog-heading"><div><h2>Reset Kata Sandi</h2><p>${escapeEmployeeHtml(request.email)}</p></div></header><form id="ownerPasswordResetForm" data-recovery-id="${escapeEmployeeHtml(request.id)}"><label class="owner-form-field">Kata sandi sementara<input name="tempPassword" type="password" minlength="6" autocomplete="new-password" required placeholder="Minimal 6 karakter" /></label><p class="owner-form-error" id="ownerResetError" role="alert"></p><footer class="owner-dialog-actions"><button type="button" class="owner-outline-btn" data-owner-close>Batal</button><button type="submit" class="owner-primary-btn">Simpan Sandi</button></footer></form></section>`);
}

function openOwnerAccountEdit(email) {
  const account = getAllManagedAccounts().find((item) => item.email.toLowerCase() === String(email).toLowerCase());
  if (!account) return;
  const roleLabels = { pemilik: "Pemilik", karyawan: "Karyawan" };
  renderOwnerModal(`<div class="owner-modal-backdrop" data-owner-close></div><section class="owner-dialog" role="dialog" aria-modal="true" aria-labelledby="ownerEditTitle"><header class="owner-dialog-heading"><div><h2 id="ownerEditTitle">Edit akun</h2><p>${escapeEmployeeHtml(account.email)}</p></div></header><form id="ownerAccountEditForm" data-edit-email="${escapeEmployeeHtml(account.email)}"><label class="owner-form-field">Nama<input name="name" value="${escapeEmployeeHtml(account.name || "")}" maxlength="80" required /></label><label class="owner-form-field">Peran<select name="role" required>${Object.entries(roleLabels).map(([value, label]) => `<option value="${value}" ${account.role === value ? "selected" : ""}>${label}</option>`).join("")}</select></label><p class="owner-form-error" id="ownerEditError" role="alert"></p><footer class="owner-dialog-actions"><button class="owner-outline-btn" type="button" data-owner-close>Batal</button><button class="owner-primary-btn" type="submit">Simpan perubahan</button></footer></form></section>`);
}

function openOwnerDeleteAccountModal(email) {
  const normalizedEmail = String(email || "").toLowerCase();
  const account = getAllManagedAccounts().find((item) => item.email.toLowerCase() === normalizedEmail);
  if (!account) return;
  const roleLabel = account.role === "pemilik" ? "Pemilik" : "Karyawan";
  renderOwnerModal(`<div class="owner-modal-backdrop" data-owner-close></div><section class="owner-dialog product-delete-dialog" role="dialog" aria-modal="true" aria-labelledby="deleteAccountTitle"><header class="owner-dialog-heading"><div style="display:flex;align-items:flex-start;gap:12px;"><span class="product-delete-badge" aria-hidden="true">!</span><div><h2 id="deleteAccountTitle">Hapus Akun ${roleLabel}</h2><p>Akun <b>${escapeEmployeeHtml(account.name || normalizedEmail)}</b> (${escapeEmployeeHtml(normalizedEmail)}) tidak bisa masuk lagi. Riwayat transaksi tetap tersimpan.</p></div></div></header><footer class="owner-dialog-actions"><button type="button" class="owner-outline-btn" data-owner-close>Batal</button><button type="button" class="owner-danger-btn" data-owner-account-delete-confirm="${escapeEmployeeHtml(normalizedEmail)}">Ya, Hapus Akun</button></footer></section>`);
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

document.getElementById("employeeAccountRows").addEventListener("click", async (event) => {
  const editBtn = event.target.closest("[data-owner-account-edit]");
  if (editBtn) return openOwnerAccountEdit(editBtn.dataset.ownerAccountEdit);
  const deleteBtn = event.target.closest("[data-delete-owner-account]");
  if (deleteBtn) return openOwnerDeleteAccountModal(deleteBtn.dataset.deleteOwnerAccount);
  const freezeBtn = event.target.closest("[data-owner-freeze]");
  if (!freezeBtn) return;
  const email = freezeBtn.dataset.ownerFreeze.toLowerCase();
  const currentEmail = String(ownerCurrentSession().email || "").toLowerCase();
  if (email === currentEmail) return;
  const users = managedUsers();
  const user = users[email];
  if (!user || user.deleted) return;
  const effectiveRole = user.role;
  const activeOwners = getAllManagedAccounts().filter((acc) => acc.role === "pemilik" && acc.approved && acc.frozen !== true);
  if (effectiveRole === "pemilik" && user.frozen !== true && activeOwners.length <= 1) {
    return showToast("Pemilik terakhir tidak bisa dibekukan.");
  }
  const frozen = user.frozen !== true;
  const updated = { ...user, role: effectiveRole, approved: true, frozen };
  users[email] = updated;
  localStorage.setItem("webkasir_users", JSON.stringify(users));
  renderOwnerEmployees();
  showToast(frozen ? `Akun ${user.name || email} dibekukan.` : `Akun ${user.name || email} diaktifkan kembali.`);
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
    await resolvePasswordRequest(dismissBtn.dataset.ownerPasswordDismiss);
    showToast("Permintaan pemulihan ditutup.");
    renderOwnerEmployees();
  } catch (error) {
    showToast(error.message);
  }
});

document.getElementById("ownerModal").addEventListener("click", async (event) => {
  const approveEmployeeConfirm = event.target.closest("[data-approve-employee-confirm]");
  if (approveEmployeeConfirm) {
    const email = approveEmployeeConfirm.dataset.approveEmployeeConfirm.toLowerCase();
    const users = managedUsers();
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
    const users = managedUsers();
    const user = users[email];
    if (!user || email === currentEmail) { closeOwnerModal(); return; }
    const effectiveRole = user.role;
    const activeOwners = getAllManagedAccounts().filter((acc) => acc.role === "pemilik" && acc.approved && acc.frozen !== true);
    if (effectiveRole === "pemilik" && user.frozen !== true && activeOwners.length <= 1) {
      closeOwnerModal();
      return showToast("Pemilik terakhir tidak bisa dihapus.");
    }
    if (window.WebKasirAuth.demoUsers[email]) users[email] = { ...user, deleted: true };
    else delete users[email];
    localStorage.setItem("webkasir_users", JSON.stringify(users));
    closeOwnerModal();
    renderOwnerEmployees();
    showToast(`Akun ${user.name || email} dihapus.`);
  }
});

document.getElementById("ownerModal").addEventListener("submit", async (event) => {
  if (event.target.id === "ownerPasswordResetForm") {
    event.preventDefault();
    const id = event.target.dataset.recoveryId;
    const tempPassword = event.target.elements.tempPassword.value;
    const errEl = document.getElementById("ownerResetError");
    try {
      await resolvePasswordRequest(id, tempPassword);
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
  const users = managedUsers();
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
