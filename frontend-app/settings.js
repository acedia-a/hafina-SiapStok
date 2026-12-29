const settingsEmailRe = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const SETTINGS_REQUEST_KEY = "webkasir_account_change_requests";

function settingsReadSession() {
  return window.WebKasirAuth ? window.WebKasirAuth.getSession() : {};
}

function settingsReadRequests() {
  try {
    const requests = JSON.parse(localStorage.getItem(SETTINGS_REQUEST_KEY) || "[]");
    return Array.isArray(requests) ? requests : [];
  } catch (e) { return []; }
}

function settingsShowError(id, message) {
  const element = document.getElementById(id);
  if (!element) return;
  element.textContent = message;
  element.classList.toggle("show", Boolean(message));
}

function settingsRequestStatus(type, email) {
  const target = document.getElementById(type === "email" ? "emailRequestStatus" : "passwordRequestStatus");
  if (!target) return;
  const reqType = type === "email" ? "email" : "sandi";
  const request = settingsReadRequests()
    .filter((item) => String(item.email || "").toLowerCase() === String(email || "").toLowerCase() && item.type === reqType)
    .sort((a, b) => (b.requestedAt || "").localeCompare(a.requestedAt || ""))[0];
  if (!request) { target.textContent = ""; return; }
  const message = request.status === "pending"
    ? "Menunggu persetujuan Pemilik. Perubahan belum diterapkan."
    : request.status === "approved"
      ? type === "email" ? `Disetujui Pemilik. Silakan masuk lagi dengan email ${request.newEmail}.` : "Disetujui Pemilik. Kata sandi baru sudah aktif."
      : request.status === "rejected"
        ? `Permintaan ditolak Pemilik${request.reviewNote ? `: ${request.reviewNote}` : "."}`
        : "";
  target.textContent = message;
  target.classList.toggle("is-pending", request.status === "pending");
  target.classList.toggle("is-rejected", request.status === "rejected");
  target.classList.toggle("is-approved", request.status === "approved");
}

function refreshAllSettingsStatuses() {
  const email = String(settingsReadSession().email || "").toLowerCase();
  const currentEmailEl = document.getElementById("settingsCurrentEmail");
  if (currentEmailEl && email) currentEmailEl.textContent = email;
  settingsRequestStatus("email", email);
  settingsRequestStatus("password", email);
}

function closeAccountActionModal(modal) {
  if (!modal) return;
  modal.classList.remove("is-open");
  modal.setAttribute("aria-hidden", "true");
  document.body.classList.remove("account-action-open");
  const form = modal.querySelector("form");
  if (form) form.reset();
  modal.querySelectorAll(".account-settings-error").forEach((error) => { error.textContent = ""; error.classList.remove("show"); });
}

function showAccountNotice() {
  const modal = document.getElementById("accountNoticeModal");
  if (!modal) return;
  modal.classList.add("is-open");
  modal.setAttribute("aria-hidden", "false");
  document.body.classList.add("account-notice-open");
  document.getElementById("accountNoticeOk")?.focus();
}

function closeAccountNotice() {
  const modal = document.getElementById("accountNoticeModal");
  if (!modal) return;
  modal.classList.remove("is-open");
  modal.setAttribute("aria-hidden", "true");
  document.body.classList.remove("account-notice-open");
}

document.getElementById("accountNoticeOk")?.addEventListener("click", closeAccountNotice);

document.querySelectorAll(".account-settings").forEach((settingsView) => {
  settingsView.addEventListener("click", (event) => {
    const tabBtn = event.target.closest("[data-settings-tab]");
    if (tabBtn) {
      const targetTab = tabBtn.dataset.settingsTab;
      settingsView.querySelectorAll("[data-settings-tab]").forEach((btn) => {
        const active = btn.dataset.settingsTab === targetTab;
        btn.classList.toggle("active", active);
        btn.setAttribute("aria-selected", String(active));
      });
      settingsView.querySelectorAll("[data-settings-panel]").forEach((panel) => {
        panel.hidden = panel.dataset.settingsPanel !== targetTab;
      });
      return;
    }
    const openButton = event.target.closest("[data-open-account-action]");
    if (openButton) {
      const modalId = { password: "changePasswordModal", email: "changeEmailModal", name: "changeNameModal" }[openButton.dataset.openAccountAction];
      const modal = modalId ? document.getElementById(modalId) : null;
      if (!modal) return;
      if (modalId === "changeNameModal") document.getElementById("settingsNewName").value = settingsReadSession().name || "";
      if (modalId === "changeEmailModal") refreshAllSettingsStatuses();
      modal.classList.add("is-open");
      modal.setAttribute("aria-hidden", "false");
      document.body.classList.add("account-action-open");
      modal.querySelector("input")?.focus();
      return;
    }
    const closeButton = event.target.closest("[data-close-account-action]");
    if (closeButton) closeAccountActionModal(closeButton.closest(".account-action-modal"));
  });
});

document.addEventListener("keydown", (event) => {
  if (event.key !== "Escape") return;
  const noticeModal = document.querySelector(".account-notice-modal.is-open");
  if (noticeModal) {
    event.preventDefault();
    event.stopImmediatePropagation();
    closeAccountNotice();
    return;
  }
  const openModal = document.querySelector(".account-action-modal.is-open");
  if (!openModal) return;
  event.preventDefault();
  event.stopImmediatePropagation();
  closeAccountActionModal(openModal);
}, true);

document.getElementById("changePasswordForm")?.addEventListener("submit", async (event) => {
  event.preventDefault();
  const errorId = "passwordSettingsError";
  const currentPassword = document.getElementById("settingsCurrentPassword").value;
  const newPassword = document.getElementById("settingsNewPassword").value;
  const confirmPassword = document.getElementById("settingsConfirmPassword").value;
  if (!currentPassword) return settingsShowError(errorId, "Kata sandi saat ini wajib diisi.");
  if (newPassword.length < 6) return settingsShowError(errorId, "Kata sandi baru minimal 6 karakter.");
  if (newPassword !== confirmPassword) return settingsShowError(errorId, "Konfirmasi kata sandi baru tidak cocok.");
  try {
    const res = await window.WebKasirSync.changePassword({ currentPassword, newPassword });
    closeAccountActionModal(document.getElementById("changePasswordModal"));
    refreshAllSettingsStatuses();
    if (res.applied) showToast("Kata sandi berhasil diperbarui.");
    else showAccountNotice();
  } catch (error) {
    settingsShowError(errorId, error.message || "Kata sandi belum dapat diperbarui.");
  }
});

document.getElementById("changeEmailForm")?.addEventListener("submit", async (event) => {
  event.preventDefault();
  const errorId = "emailSettingsError";
  const session = settingsReadSession();
  const currentPassword = document.getElementById("emailCurrentPassword").value;
  const newEmail = document.getElementById("settingsNewEmail").value.trim().toLowerCase();
  if (!currentPassword) return settingsShowError(errorId, "Kata sandi saat ini wajib diisi.");
  if (!settingsEmailRe.test(newEmail)) return settingsShowError(errorId, "Masukkan alamat email baru yang valid.");
  if (newEmail === String(session.email || "").toLowerCase()) return settingsShowError(errorId, "Email baru sama dengan email saat ini.");
  try {
    const res = await window.WebKasirSync.changeEmail({ currentPassword, newEmail });
    closeAccountActionModal(document.getElementById("changeEmailModal"));
    if (res.applied) {
      window.WebKasirAuth.setSession({ ...session, email: res.email, token: res.token || session.token });
      window.dispatchEvent(new CustomEvent("accountemailchange", { detail: { email: res.email, token: res.token } }));
      refreshAllSettingsStatuses();
      showToast("Email akun berhasil diperbarui.");
    } else {
      refreshAllSettingsStatuses();
      showAccountNotice();
    }
  } catch (error) {
    settingsShowError(errorId, error.message || "Email belum dapat diperbarui.");
  }
});

document.getElementById("changeNameForm")?.addEventListener("submit", async (event) => {
  event.preventDefault();
  const errorId = "nameSettingsError";
  const requestedName = document.getElementById("settingsNewName").value.trim();
  if (!requestedName) return settingsShowError(errorId, "Nama baru wajib diisi.");
  try {
    const { name } = await window.WebKasirSync.renameAccount(requestedName);
    window.WebKasirAuth.setSession({ ...settingsReadSession(), name });
    const nameElement = document.getElementById("userName");
    const avatarElement = document.getElementById("userAvatar");
    if (nameElement) nameElement.textContent = name;
    if (avatarElement) avatarElement.textContent = name.split(/\s+/).map((part) => part[0]).join("").slice(0, 2).toUpperCase();
    closeAccountActionModal(document.getElementById("changeNameModal"));
    showToast("Nama akun berhasil diperbarui.");
  } catch (error) {
    settingsShowError(errorId, error.message);
  }
});

window.addEventListener("storage", (event) => {
  if (event.key === SETTINGS_REQUEST_KEY || event.key === "webkasir_users") refreshAllSettingsStatuses();
});
refreshAllSettingsStatuses();
