(function () {
  function expectedRoleForPage() {
    const path = String(window.location.pathname || "").toLowerCase();
    if (path.includes("pemilik")) return "pemilik";
    if (path.includes("karyawan")) return "karyawan";
    return null;
  }

  function safeParseSession(raw) {
    try {
      const parsed = JSON.parse(raw || "null");
      if (parsed && typeof parsed === "object" && parsed.email && parsed.role && parsed.token) {
        return parsed;
      }
    } catch (e) {}
    return null;
  }

  function getSession(expectedRole = expectedRoleForPage()) {
    const tabSession = safeParseSession(sessionStorage.getItem("webkasir_session"));
    if (tabSession && (!expectedRole || tabSession.role === expectedRole)) return tabSession;

    const latest = safeParseSession(localStorage.getItem("webkasir_session"));
    if (latest && (!expectedRole || latest.role === expectedRole)) {
      sessionStorage.setItem("webkasir_session", JSON.stringify(latest));
      return latest;
    }

    if (expectedRole) {
      const roleSession = safeParseSession(localStorage.getItem(`webkasir_session_${expectedRole}`));
      if (roleSession && roleSession.role === expectedRole) {
        sessionStorage.setItem("webkasir_session", JSON.stringify(roleSession));
        return roleSession;
      }
    }
    return {};
  }

  function setSession(session) {
    if (!session?.email || !session.role || !session.token) return;
    const serialized = JSON.stringify(session);
    sessionStorage.setItem("webkasir_session", serialized);
    localStorage.setItem(`webkasir_session_${session.role}`, serialized);
    localStorage.setItem("webkasir_session", serialized);
  }

  function clearSession(role = null) {
    const current = getSession(role);
    const targetRole = role || current.role || expectedRoleForPage();
    sessionStorage.removeItem("webkasir_session");
    if (targetRole) localStorage.removeItem(`webkasir_session_${targetRole}`);
    const latest = safeParseSession(localStorage.getItem("webkasir_session"));
    if (!targetRole || !latest || latest.role === targetRole) {
      localStorage.removeItem("webkasir_session");
    }
  }

  function formatLocalDate(date = now()) {
    const y = date.getFullYear();
    const m = String(date.getMonth() + 1).padStart(2, "0");
    const d = String(date.getDate()).padStart(2, "0");
    return `${y}-${m}-${d}`;
  }

  function normalizeTime(timeStr) {
    const raw = String(timeStr || "").trim().replace(/\./g, ":");
    const match = raw.match(/^(\d{1,2}):(\d{2})(?::(\d{2}))?$/);
    if (!match) return "00:00";
    return `${match[1].padStart(2, "0")}:${match[2]}`;
  }

  function parseDateTime(dateStr, timeStr = "00:00") {
    const cleanDate = String(dateStr || "").trim();
    const match = cleanDate.match(/^(\d{4})-(\d{2})-(\d{2})$/);
    const cleanTime = normalizeTime(timeStr);
    const [hh, mm] = cleanTime.split(":").map(Number);
    if (match) {
      return new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3]), hh || 0, mm || 0, 0);
    }
    const fallback = new Date(`${cleanDate}T${cleanTime}:00`);
    return Number.isNaN(fallback.getTime()) ? new Date() : fallback;
  }

  function formatTxDate(dateStr, timeStr = "00:00", opts = { day: "numeric", month: "short", year: "numeric" }) {
    const parsed = parseDateTime(dateStr, timeStr);
    return parsed.toLocaleDateString("id-ID", opts).replace(/\./g, "");
  }

  /** Waktu sekarang pada tanggal bisnis dari server, supaya semua halaman memakai tanggal yang sama. */
  function now() {
    const real = new Date();
    const [year, month, day] = String(window.WebKasirClock?.businessDate || "").split("-").map(Number);
    return year ? new Date(year, month - 1, day, real.getHours(), real.getMinutes(), real.getSeconds()) : real;
  }

  function addNameHistory(user, oldName, newName, action) {
    const history = Array.isArray(user.nameHistory) ? user.nameHistory : [];
    history.push({ oldName, newName, date: new Date().toISOString(), action });
    user.nameHistory = history;
  }

  window.WebKasirAuth = {
    getSession,
    setSession,
    clearSession,
    now,
    formatLocalDate,
    normalizeTime,
    formatTxDate,
    addNameHistory,
  };
})();
