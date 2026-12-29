(function () {
  const demoUsers = {
    "pemilik@demo.com": { name: "Pemilik Hafina", role: "pemilik", defaultPassword: "123456" },
    "karyawan@demo.com": { name: "Karyawan Hafina", role: "karyawan", defaultPassword: "123456" },
  };

  function toBase64(bytes) {
    let binary = "";
    bytes.forEach((byte) => { binary += String.fromCharCode(byte); });
    return btoa(binary);
  }

  function fromBase64(value) {
    return Uint8Array.from(atob(value), (character) => character.charCodeAt(0));
  }

  async function createPasswordRecord(password) {
    if (!window.crypto?.subtle) throw new Error("Browser tidak mendukung penyimpanan sandi aman. Buka aplikasi melalui HTTPS atau localhost.");
    const salt = window.crypto.getRandomValues(new Uint8Array(16));
    const key = await window.crypto.subtle.importKey("raw", new TextEncoder().encode(password), "PBKDF2", false, ["deriveBits"]);
    const bits = await window.crypto.subtle.deriveBits({ name: "PBKDF2", salt, iterations: 120000, hash: "SHA-256" }, key, 256);
    return { passwordSalt: toBase64(salt), passwordHash: toBase64(new Uint8Array(bits)) };
  }

  // Akun Admin dari versi sebelumnya otomatis menjadi Pemilik
  function normalizeUser(user) {
    if (user?.role !== "admin") return user;
    const { adminPinHash, adminPinSalt, adminPinHistory, defaultAdminPin, ...rest } = user;
    return { ...rest, role: "pemilik" };
  }

  async function verifyPassword(password, user, isDemo = false) {
    if (user?.passwordHash && user?.passwordSalt) {
      if (!window.crypto?.subtle) throw new Error("Browser tidak mendukung verifikasi sandi aman. Buka aplikasi melalui HTTPS atau localhost.");
      const key = await window.crypto.subtle.importKey("raw", new TextEncoder().encode(password), "PBKDF2", false, ["deriveBits"]);
      const bits = await window.crypto.subtle.deriveBits({ name: "PBKDF2", salt: fromBase64(user.passwordSalt), iterations: 120000, hash: "SHA-256" }, key, 256);
      const actual = toBase64(new Uint8Array(bits));
      return actual === user.passwordHash;
    }
    if (user?.defaultPassword) return password === user.defaultPassword;
    return isDemo ? password === "123456" : password.length >= 6;
  }

  function addPasswordHistory(user, action) {
    const history = Array.isArray(user.passwordHistory) ? user.passwordHistory : [];
    history.push({ date: new Date().toISOString(), action });
    user.passwordHistory = history;
  }

  function addEmailHistory(user, email, action) {
    const history = Array.isArray(user.emailHistory) ? user.emailHistory : [];
    history.push({ email, date: new Date().toISOString(), action });
    user.emailHistory = history;
  }

  function addNameHistory(user, oldName, newName, action) {
    const history = Array.isArray(user.nameHistory) ? user.nameHistory : [];
    history.push({ oldName, newName, date: new Date().toISOString(), action });
    user.nameHistory = history;
  }

  window.WebKasirAuth = { demoUsers, createPasswordRecord, verifyPassword, normalizeUser, addPasswordHistory, addEmailHistory, addNameHistory };
})();
