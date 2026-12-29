const $ = (id) => document.getElementById(id);
const modal = $("registerModal");
const toast = $("toast");
const emailRe = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
let toastTimer;
const DEMO_USERS = window.WebKasirAuth.demoUsers;
const forgotModal = $("forgotModal");
function getUsers() {
  try { return JSON.parse(localStorage.getItem("webkasir_users") || "{}"); } catch (e) { return {}; }
}

function findRecoveryAccount(email) {
  const normalized = String(email || "").toLowerCase();
  const users = getUsers();
  if (users[normalized] && !users[normalized].deleted) return { email: normalized, user: users[normalized] };
  const historical = Object.entries(users).find(([currentEmail, user]) => !user.deleted && Array.isArray(user.emailHistory) && user.emailHistory.some((entry) => String(entry.email || "").toLowerCase() === normalized));
  if (historical) return { email: historical[0], user: historical[1] };
  return DEMO_USERS[normalized] ? { email: normalized, user: DEMO_USERS[normalized] } : null;
}

function showToast(msg) {
  toast.textContent = msg;
  toast.classList.add("show");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => toast.classList.remove("show"), 2600);
}

function setError(el, msg) {
  el.textContent = msg;
  el.classList.toggle("show", Boolean(msg));
}

function openModal(e) {
  if (e) e.preventDefault();
  $("adminPinGroup").hidden = $("regRole").value !== "admin";
  $("regAdminPin").required = $("regRole").value === "admin";
  modal.classList.add("open");
  modal.setAttribute("aria-hidden", "false");
  setTimeout(() => $("regName").focus(), 150);
}

function closeModal(e) {
  if (e) e.preventDefault();
  modal.classList.remove("open");
  modal.setAttribute("aria-hidden", "true");
}

function closeForgotModal(e) {
  if (e) e.preventDefault();
  forgotModal.classList.remove("open");
  forgotModal.setAttribute("aria-hidden", "true");
}

document.querySelectorAll(".eye").forEach((btn) => {
  btn.addEventListener("click", () => {
    const input = $(btn.dataset.target);
    const show = input.type === "password";
    input.type = show ? "text" : "password";
    btn.classList.toggle("is-on", show);
  });
});

$("openRegister").addEventListener("click", openModal);
$("backToLogin").addEventListener("click", closeModal);
modal.addEventListener("click", (e) => { if (e.target === modal) closeModal(); });
document.addEventListener("keydown", (e) => { if (e.key === "Escape") closeModal(); });

$("forgotLink").addEventListener("click", (e) => {
  e.preventDefault();
  forgotModal.classList.add("open");
  forgotModal.setAttribute("aria-hidden", "false");
  $("forgotEmail").value = $("loginEmail").value.trim();
  const email = $("forgotEmail").value.trim().toLowerCase();
  const account = findRecoveryAccount(email)?.user;
  $("forgotModalSub").textContent = account?.role === "admin"
    ? "Permintaan lupa kata sandi Admin akan dikirim ke Pemilik untuk verifikasi."
    : "Kirim permintaan pemulihan. Admin akan memverifikasi identitasmu sebelum membantu mengatur ulang kata sandi.";
  setTimeout(() => $("forgotEmail").focus(), 100);
});
$("closeForgot").addEventListener("click", closeForgotModal);
forgotModal.addEventListener("click", (e) => { if (e.target === forgotModal) closeForgotModal(); });
document.addEventListener("keydown", (e) => { if (e.key === "Escape") closeForgotModal(); });

$("regRole").addEventListener("change", () => {
  const isAdmin = $("regRole").value === "admin";
  $("adminPinGroup").hidden = !isAdmin;
  $("regAdminPin").required = isAdmin;
  if (!isAdmin) $("regAdminPin").value = "";
});

$("forgotEmail").addEventListener("input", () => {
  const email = $("forgotEmail").value.trim().toLowerCase();
  const account = findRecoveryAccount(email)?.user;
  $("forgotModalSub").textContent = account?.role === "admin"
    ? "Permintaan lupa kata sandi Admin akan dikirim ke Pemilik untuk verifikasi."
    : "Kirim permintaan pemulihan. Admin akan memverifikasi identitasmu sebelum membantu mengatur ulang kata sandi.";
});

$("forgotForm").addEventListener("submit", (e) => {
  e.preventDefault();
  const email = $("forgotEmail").value.trim().toLowerCase();
  if (!emailRe.test(email)) return setError($("forgotError"), "Masukkan email yang valid.");
  const recoveryAccount = findRecoveryAccount(email);
  const account = recoveryAccount?.user;
  if (account?.role === "admin") {
    const requestEmail = recoveryAccount.email;
    let recoveryRequests = [];
    try {
      const saved = JSON.parse(localStorage.getItem("webkasir_admin_recovery_requests") || "[]");
      recoveryRequests = Array.isArray(saved) ? saved : [];
    } catch (error) {}
    if (!recoveryRequests.some((request) => request.email === requestEmail && request.type === "password" && request.status === "pending")) {
      recoveryRequests.push({ id: `ADMIN-REC-${Date.now()}`, type: "password", email: requestEmail, name: account.name || "Admin", role: "admin", requestedAt: new Date().toISOString(), status: "pending" });
      localStorage.setItem("webkasir_admin_recovery_requests", JSON.stringify(recoveryRequests));
    }
    setError($("forgotError"), "");
    e.target.reset();
    closeForgotModal();
    showToast("Permintaan reset kata sandi dikirim ke Pemilik untuk verifikasi.");
    return;
  }
  let requests = [];
  try {
    const savedRequests = JSON.parse(localStorage.getItem("webkasir_password_requests") || "[]");
    requests = Array.isArray(savedRequests) ? savedRequests : [];
  } catch (error) {}
  if (!requests.some((request) => request.email === email && request.status === "pending")) {
    requests.push({ id: `PWD-${Date.now()}`, email, requestedAt: new Date().toISOString(), status: "pending" });
    localStorage.setItem("webkasir_password_requests", JSON.stringify(requests));
  }
  setError($("forgotError"), "");
  e.target.reset();
  closeForgotModal();
  showToast("Permintaan tercatat. Hubungi admin untuk verifikasi identitas.");
});

const savedEmail = localStorage.getItem("webkasir_email");
if (savedEmail) { $("loginEmail").value = savedEmail; $("remember").checked = true; }

$("loginForm").addEventListener("submit", async (e) => {
  e.preventDefault();
  const email = $("loginEmail").value.trim();
  const pass = $("loginPassword").value;
  const err = $("loginError");
  if (!emailRe.test(email)) return setError(err, "Masukkan email yang valid.");
  if (pass.length < 6) return setError(err, "Kata sandi minimal 6 karakter.");
  const users = getUsers();
  const normalizedEmail = email.toLowerCase();
  const isDemo = !users[normalizedEmail] && Boolean(DEMO_USERS[normalizedEmail]);
  const user = users[normalizedEmail] || DEMO_USERS[normalizedEmail];
  if (user?.deleted) return setError(err, "Akun ini sudah dihapus. Hubungi admin jika perlu bantuan.");
  if (!user) return setError(err, "Akun belum terdaftar. Silakan Daftar terlebih dahulu.");
  if (user.frozen === true) return setError(err, "Akun sedang dibekukan admin. Hubungi admin untuk mengaktifkannya kembali.");
  if (user.approved === false) {
    const approver = user.role === "admin" ? "pemilik" : user.role === "karyawan" ? "pemilik atau admin" : "admin";
    return setError(err, `Akun menunggu verifikasi ${approver}. Coba masuk kembali setelah akun disetujui.`);
  }
  try {
    const matches = await window.WebKasirAuth.verifyPassword(pass, user, isDemo);
    if (!matches) return setError(err, "Kata sandi tidak sesuai.");
    if (!isDemo && !user.passwordHash) {
      Object.assign(user, await window.WebKasirAuth.createPasswordRecord(pass));
      window.WebKasirAuth.addPasswordHistory(user, "Migrasi akun lama");
      users[normalizedEmail] = user;
      localStorage.setItem("webkasir_users", JSON.stringify(users));
    }
  } catch (error) {
    return setError(err, error.message || "Kata sandi tidak dapat diverifikasi.");
  }
  setError(err, "");
  if ($("remember").checked) localStorage.setItem("webkasir_email", normalizedEmail);
  else localStorage.removeItem("webkasir_email");
  localStorage.setItem("webkasir_session", JSON.stringify({ name: user.name, role: user.role, email: normalizedEmail }));
  window.location.href = user.role === "pemilik" ? "pemilik.html" : user.role === "admin" ? "admin.html" : "karyawan.html";
});

$("registerForm").addEventListener("submit", async (e) => {
  e.preventDefault();
  const err = $("registerError");
  if (!$("regName").value.trim()) return setError(err, "Nama lengkap wajib diisi.");
  if (!emailRe.test($("regEmail").value.trim())) return setError(err, "Masukkan email yang valid.");
  if (!$("regRole").value) return setError(err, "Pilih peran terlebih dahulu.");
  const role = $("regRole").value;
  if (role === "admin" && !/^[0-9]{6}$/.test($("regAdminPin").value)) return setError(err, "PIN admin harus terdiri dari 6 angka.");
  if ($("regPassword").value.length < 6) return setError(err, "Kata sandi minimal 6 karakter.");
  setError(err, "");
  const users = getUsers();
  const email = $("regEmail").value.trim().toLowerCase();
  if ((users[email] && !users[email].deleted) || DEMO_USERS[email]) return setError(err, "Email ini sudah terdaftar. Silakan masuk dengan akun tersebut.");
  try {
    const user = { name: $("regName").value.trim(), role, approved: false, emailHistory: [], passwordHistory: [] };
    Object.assign(user, await window.WebKasirAuth.createPasswordRecord($("regPassword").value));
    if (role === "admin") {
      Object.assign(user, await window.WebKasirAuth.createPinRecord($("regAdminPin").value));
      window.WebKasirAuth.addPinHistory(user, "PIN Admin dibuat saat pendaftaran");
    }
    window.WebKasirAuth.addEmailHistory(user, email, "Pendaftaran");
    window.WebKasirAuth.addPasswordHistory(user, "Pembuatan akun");
    users[email] = user;
  } catch (error) {
    return setError(err, error.message || "Akun belum dapat dibuat.");
  }
  localStorage.setItem("webkasir_users", JSON.stringify(users));
  $("loginEmail").value = email;
  setError($("loginError"), "");
  e.target.reset();
  $("adminPinGroup").hidden = true;
  $("regAdminPin").required = false;
  closeModal();
  const approver = role === "admin" ? "pemilik" : role === "karyawan" ? "pemilik atau admin" : "admin";
  showToast(`Akun dibuat. Tunggu verifikasi ${approver} sebelum masuk.`);
});

(function initRumahAdatVoxel3D() {
  const canvas = document.getElementById("riauPixelCanvas");
  if (!canvas) return;
  const ctx = canvas.getContext("2d");
  if (!ctx) return;

  const toggleBtn = document.getElementById("pxTimeToggle");
  const W = 720;
  const H = 520;
  const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  let isNight = false;
  let timeSec = 0;
  let targetHoverX = 0;
  let targetHoverY = 0;
  let hoverX = 0;
  let hoverY = 0;

  function setupHiDPI() {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    if (canvas.width !== Math.round(W * dpr) || canvas.height !== Math.round(H * dpr)) {
      canvas.width = Math.round(W * dpr);
      canvas.height = Math.round(H * dpr);
    }
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }

  // Proyeksi kamera 3D
  let cam = { x: -4.2, y: 9.6, z: 33.2, fx: 0, fy: 0, fz: -1, rx: 1, ry: 0, rz: 0, ux: 0, uy: 1, uz: 0, focal: 645 };

  function updateCamera() {
    const idleX = reducedMotion ? 0 : Math.sin(timeSec * 0.45) * 0.45;
    const cx = -4.2 + hoverX * 2.6 + idleX;
    const cy = 9.7 + hoverY * 1.1;
    const cz = 33.2;
    const tx = 0.0;
    const ty = 4.4;
    const tz = 2.0;

    let fx = tx - cx;
    let fy = ty - cy;
    let fz = tz - cz;
    const flen = Math.hypot(fx, fy, fz);
    fx /= flen; fy /= flen; fz /= flen;

    let rx = -fz;
    let rz = fx;
    const rlen = Math.hypot(rx, rz);
    rx /= rlen; rz /= rlen;

    const ux = -rz * fy;
    const uy = rz * fx - rx * fz;
    const uz = rx * fy;

    cam = { x: cx, y: cy, z: cz, fx, fy, fz, rx, ry: 0, rz, ux, uy, uz, focal: 645 };
  }

  function project(x, y, z) {
    const dx = x - cam.x;
    const dy = y - cam.y;
    const dz = z - cam.z;
    const cx = dx * cam.rx + dy * cam.ry + dz * cam.rz;
    const cy = dx * cam.ux + dy * cam.uy + dz * cam.uz;
    const cz = dx * cam.fx + dy * cam.fy + dz * cam.fz;
    if (cz <= 0.2) return null;
    return [
      W * 0.5 + (cx / cz) * cam.focal,
      H * 0.56 - (cy / cz) * cam.focal,
      cz,
    ];
  }

  function strokeCol() {
    return isNight ? "#0E111B" : "#22262A";
  }

  function poly3D(pts, fill, stroke = strokeCol(), lineWidth = 1.1) {
    const projected = [];
    for (let i = 0; i < pts.length; i++) {
      const p = project(pts[i][0], pts[i][1], pts[i][2]);
      if (!p) return;
      projected.push(p);
    }
    ctx.beginPath();
    ctx.moveTo(projected[0][0], projected[0][1]);
    for (let i = 1; i < projected.length; i++) {
      ctx.lineTo(projected[i][0], projected[i][1]);
    }
    ctx.closePath();
    if (fill) {
      ctx.fillStyle = fill;
      ctx.fill();
    }
    if (stroke && lineWidth > 0) {
      ctx.strokeStyle = stroke;
      ctx.lineWidth = lineWidth;
      ctx.lineJoin = "round";
      ctx.stroke();
    }
  }

  function line3D(p1, p2, color, lineWidth = 1.1) {
    const a = project(p1[0], p1[1], p1[2]);
    const b = project(p2[0], p2[1], p2[2]);
    if (!a || !b) return;
    ctx.beginPath();
    ctx.moveTo(a[0], a[1]);
    ctx.lineTo(b[0], b[1]);
    ctx.strokeStyle = color;
    ctx.lineWidth = lineWidth;
    ctx.stroke();
  }

  /** Gambar balok voxel 3D sejajar sumbu dengan culling wajah otomatis. */
  function drawBox(x0, y0, z0, x1, y1, z1, colors, lineWidth = 1.05) {
    const stroke = colors.stroke === null ? null : (colors.stroke || strokeCol());
    if (cam.x < x0) {
      poly3D(
        [[x0, y0, z0], [x0, y0, z1], [x0, y1, z1], [x0, y1, z0]],
        colors.left || colors.side || colors.front,
        stroke,
        lineWidth
      );
    }
    if (cam.x > x1) {
      poly3D(
        [[x1, y0, z1], [x1, y0, z0], [x1, y1, z0], [x1, y1, z1]],
        colors.right || colors.side || colors.front,
        stroke,
        lineWidth
      );
    }
    if (cam.y < y0) {
      poly3D(
        [[x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1]],
        colors.bottom || colors.side || colors.front,
        stroke,
        lineWidth
      );
    }
    if (cam.y > y1) {
      poly3D(
        [[x0, y1, z0], [x1, y1, z0], [x1, y1, z1], [x0, y1, z1]],
        colors.top || colors.front,
        stroke,
        lineWidth
      );
    }
    if (cam.z > z1) {
      poly3D(
        [[x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1]],
        colors.front,
        stroke,
        lineWidth
      );
    }
  }

  function pal() {
    if (isNight) {
      return {
        skyTop: "#12172E",
        skyMid: "#22294C",
        skyBot: "#3A3762",
        mtnFar: "#252E4A",
        mtnNear: "#1E263F",
        cloudMain: "#464B75",
        cloudHi: "#5B6091",
        grass: "#1D4432",
        grassLight: "#255740",
        plaza: "#525360",
        plazaGrid: "#3E404D",
        shadow: "rgba(8, 10, 20, 0.45)",
        roofMain: "#181B22",
        roofSide: "#101318",
        roofRib: "#2B303D",
        gold: "#E8B93C",
        goldHi: "#FFE07D",
        goldDark: "#A6771A",
        crimson: "#A82A24",
        wallYel: "#C99F38",
        wallSide: "#9C7824",
        green: "#163B2E",
        greenHi: "#1F5441",
        pillar: "#8F5F42",
        pillarSide: "#6E462F",
        pillarTop: "#A87454",
        wood: "#7D3E1E",
        woodDark: "#4F2410",
        stepTop: "#9B7152",
        stepFront: "#7A553B",
        railDark: "#1D2028",
        kolong: "#0E0D14",
        stoneTop: "#6D707D",
        stoneFront: "#545763",
        stoneSide: "#414450",
        water: "#1C6E8C",
        waterHi: "#48A9C7",
        trunk: "#4A2E1B",
        trunkSide: "#362012",
        leaf1: "#173F28",
        leaf2: "#215938",
        leaf3: "#2E7349",
        leaf4: "#3F8E5B",
      };
    }
    return {
      skyTop: "#FAF8EE",
      skyMid: "#F7F5E9",
      skyBot: "#F1EEE0",
      mtnFar: "#D3DFDB",
      mtnNear: "#C2D3CE",
      cloudMain: "#EFE1CA",
      cloudHi: "#FFFDF6",
      grass: "#6AA84F",
      grassLight: "#82BE65",
      plaza: "#EAE4D6",
      plazaGrid: "#D3CCBC",
      shadow: "rgba(44, 52, 62, 0.18)",
      roofMain: "#2C2F34",
      roofSide: "#1E2024",
      roofRib: "#444952",
      gold: "#F5C438",
      goldHi: "#FFE57F",
      goldDark: "#C9931B",
      crimson: "#D8382B",
      wallYel: "#F7CB46",
      wallSide: "#DDA824",
      green: "#1C4D3B",
      greenHi: "#27664F",
      pillar: "#C9885D",
      pillarSide: "#A66A43",
      pillarTop: "#DF9F74",
      wood: "#B85C28",
      woodDark: "#7F3B17",
      stepTop: "#DFAA7A",
      stepFront: "#B87C4D",
      railDark: "#2A2E34",
      kolong: "#2A1F1A",
      stoneTop: "#CBC5B8",
      stoneFront: "#B1AB9E",
      stoneSide: "#979185",
      water: "#3BB7D8",
      waterHi: "#7DE0F7",
      trunk: "#6E472B",
      trunkSide: "#52331D",
      leaf1: "#2A6B3E",
      leaf2: "#3E8E52",
      leaf3: "#5BB868",
      leaf4: "#87D47A",
    };
  }

  // Latar langit dan pegunungan
  function drawSkyAndBackdrop(c) {
    const grad = ctx.createLinearGradient(0, 0, 0, H * 0.7);
    grad.addColorStop(0, c.skyTop);
    grad.addColorStop(0.55, c.skyMid);
    grad.addColorStop(1, c.skyBot);
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, W, H);

    if (isNight) {
      const stars = [
        [48, 34], [112, 62], [174, 28], [238, 52], [312, 24],
        [420, 38], [488, 22], [552, 54], [628, 30], [678, 68],
        [84, 108], [608, 102], [292, 82], [462, 76], [156, 94],
      ];
      stars.forEach(([sx, sy], i) => {
        const pulse = 0.55 + 0.45 * Math.sin(timeSec * 2.4 + i * 1.3);
        ctx.fillStyle = `rgba(255, 246, 212, ${pulse.toFixed(2)})`;
        ctx.fillRect(sx, sy, 3, 3);
        if (i % 4 === 0 && pulse > 0.78) {
          ctx.fillRect(sx - 2, sy + 1, 7, 1);
          ctx.fillRect(sx + 1, sy - 2, 1, 7);
        }
      });

      ctx.fillStyle = "#FFF2B2";
      ctx.beginPath();
      ctx.arc(102, 64, 22, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = c.skyTop;
      ctx.beginPath();
      ctx.arc(112, 58, 19, 0, Math.PI * 2);
      ctx.fill();
    }

    ctx.fillStyle = c.mtnFar;
    ctx.beginPath();
    ctx.moveTo(0, 310);
    ctx.lineTo(75, 228);
    ctx.lineTo(138, 194);
    ctx.lineTo(208, 218);
    ctx.lineTo(290, 266);
    ctx.lineTo(440, 275);
    ctx.lineTo(545, 226);
    ctx.lineTo(638, 248);
    ctx.lineTo(720, 214);
    ctx.lineTo(720, 340);
    ctx.lineTo(0, 340);
    ctx.closePath();
    ctx.fill();

    ctx.fillStyle = c.mtnNear;
    ctx.beginPath();
    ctx.moveTo(0, 325);
    ctx.lineTo(118, 250);
    ctx.lineTo(232, 286);
    ctx.lineTo(360, 294);
    ctx.lineTo(520, 264);
    ctx.lineTo(665, 282);
    ctx.lineTo(720, 260);
    ctx.lineTo(720, 350);
    ctx.lineTo(0, 350);
    ctx.closePath();
    ctx.fill();

    const drawVoxelCloud = (baseX, y, w, h) => {
      const drift = reducedMotion ? 0 : (timeSec * 8) % (W + 180);
      const x = ((baseX + drift) % (W + 180)) - 90;
      ctx.fillStyle = c.cloudMain;
      ctx.fillRect(x, y + 6, w, h);
      ctx.fillRect(x + 14, y, w * 0.56, h * 0.65);
      ctx.fillStyle = c.cloudHi;
      ctx.fillRect(x + 2, y + 6, w - 4, 4);
      ctx.fillRect(x + 16, y, w * 0.56 - 4, 4);
    };
    drawVoxelCloud(46, 56, 78, 16);
    drawVoxelCloud(498, 42, 92, 17);
    drawVoxelCloud(620, 92, 68, 14);

    if (!isNight) {
      const birds = [
        [458, 86, 0], [478, 95, 1.2], [496, 82, 2.3], [516, 91, 0.7],
      ];
      ctx.strokeStyle = "#333840";
      ctx.lineWidth = 1.7;
      birds.forEach(([bx, by, ph]) => {
        const x = ((bx + (reducedMotion ? 0 : timeSec * 12)) % (W + 60)) - 30;
        const flap = reducedMotion ? 2 : Math.sin(timeSec * 7 + ph) * 3;
        ctx.beginPath();
        ctx.moveTo(x - 6, by - flap);
        ctx.lineTo(x, by + 1);
        ctx.lineTo(x + 6, by - flap);
        ctx.stroke();
      });
    }
  }

  // Halaman dan bayangan
  function drawGroundAndPlaza(c) {
    poly3D([[-36, 0, -14], [36, 0, -14], [36, 0, 22], [-36, 0, 22]], c.grass, null, 0);
    poly3D([[-36, 0, -6], [-12.5, 0, -6], [-12.5, 0, 20], [-36, 0, 20]], c.grassLight, null, 0);
    poly3D([[12.5, 0, -6], [36, 0, -6], [36, 0, 20], [12.5, 0, 20]], c.grassLight, null, 0);

    poly3D([[-14.5, 0.01, -4.5], [14.5, 0.01, -4.5], [16.5, 0.01, 19.5], [-16.5, 0.01, 19.5]], c.plaza, strokeCol(), 1.1);

    for (let gx = -14; gx <= 14; gx += 2) {
      line3D([gx, 0.02, -4.5], [gx * 1.12, 0.02, 19.5], c.plazaGrid, 0.85);
    }
    for (let gz = -2; gz <= 18; gz += 1.8) {
      const halfW = 14.5 + ((gz + 4.5) / 24) * 2.0;
      line3D([-halfW, 0.02, gz], [halfW, 0.02, gz], c.plazaGrid, 0.85);
    }

    poly3D(
      [[-11.2, 0.03, -3.5], [11.2, 0.03, -3.5], [13.5, 0.03, 5.2], [-8.8, 0.03, 5.2]],
      c.shadow,
      null,
      0
    );
    poly3D(
      [[-2.5, 0.03, 2.5], [2.8, 0.03, 2.5], [4.8, 0.03, 7.6], [-1.5, 0.03, 7.6]],
      c.shadow,
      null,
      0
    );
  }

  // Pohon dan dedaunan
  function drawVoxelTree(cx, cz, scale, c) {
    poly3D(
      [
        [cx - 1.7 * scale, 0.03, cz - 1.3 * scale],
        [cx + 2.3 * scale, 0.03, cz - 1.3 * scale],
        [cx + 2.7 * scale, 0.03, cz + 1.9 * scale],
        [cx - 1.3 * scale, 0.03, cz + 1.9 * scale],
      ],
      c.shadow,
      null,
      0
    );

    const tw = 0.48 * scale;
    const th = 2.9 * scale;
    drawBox(cx - tw, 0, cz - tw, cx + tw, th, cz + tw, {
      front: c.trunk,
      left: c.trunkSide,
      right: c.trunkSide,
      top: c.trunk,
    }, 1.0);

    const clusters = [
      [-1.35, 2.5, -1.1, 1.35, 3.85, 1.1, c.leaf1, c.leaf2, c.leaf3],
      [-1.7, 3.3, -0.8, 0.1, 4.75, 1.25, c.leaf2, c.leaf1, c.leaf3],
      [-0.1, 3.35, -1.35, 1.7, 4.8, 0.9, c.leaf2, c.leaf1, c.leaf3],
      [-1.1, 4.45, -1.0, 1.15, 5.85, 1.05, c.leaf3, c.leaf2, c.leaf4],
      [-0.55, 5.55, -0.55, 0.6, 6.55, 0.55, c.leaf3, c.leaf2, c.leaf4],
    ];

    clusters.sort((a, b) => {
      const az = cz + (a[2] + a[5]) * 0.5 * scale;
      const bz = cz + (b[2] + b[5]) * 0.5 * scale;
      const ay = (a[1] + a[4]) * 0.5 * scale;
      const by = (b[1] + b[4]) * 0.5 * scale;
      if (Math.abs(az - bz) > 0.05) return az - bz;
      return ay - by;
    });

    clusters.forEach((b) => {
      drawBox(
        cx + b[0] * scale,
        b[1] * scale,
        cz + b[2] * scale,
        cx + b[3] * scale,
        b[4] * scale,
        cz + b[5] * scale,
        { front: b[6], left: b[7], right: b[7], top: b[8] },
        1.0
      );
    });
  }

  // Arsitektur Balai Adat Melayu Riau
  function drawWindowUnit(cx, yBase, w, h, zWall, c) {
    const hw = w * 0.5;
    poly3D(
      [[cx - hw - 0.16, yBase, zWall + 0.03], [cx + hw + 0.16, yBase, zWall + 0.03], [cx + hw + 0.16, yBase + h + 0.15, zWall + 0.03], [cx - hw - 0.16, yBase + h + 0.15, zWall + 0.03]],
      c.green,
      strokeCol(),
      0.9
    );
    poly3D(
      [
        [cx - hw - 0.25, yBase + h + 0.14, zWall + 0.05],
        [cx + hw + 0.25, yBase + h + 0.14, zWall + 0.05],
        [cx + hw * 0.65, yBase + h + 0.52, zWall + 0.05],
        [cx, yBase + h + 0.68, zWall + 0.05],
        [cx - hw * 0.65, yBase + h + 0.52, zWall + 0.05],
      ],
      c.green,
      c.gold,
      1.0
    );
    line3D([cx - hw * 0.7, yBase + h + 0.28, zWall + 0.06], [cx, yBase + h + 0.52, zWall + 0.06], c.goldHi, 1.0);
    line3D([cx + hw * 0.7, yBase + h + 0.28, zWall + 0.06], [cx, yBase + h + 0.52, zWall + 0.06], c.goldHi, 1.0);

    const paneFill = isNight ? "#FFCE54" : c.wood;
    poly3D(
      [[cx - hw, yBase + 0.06, zWall + 0.05], [cx + hw, yBase + 0.06, zWall + 0.05], [cx + hw, yBase + h, zWall + 0.05], [cx - hw, yBase + h, zWall + 0.05]],
      paneFill,
      c.woodDark,
      0.9
    );
    if (isNight) {
      poly3D(
        [[cx - hw * 0.8, yBase + 0.18, zWall + 0.06], [cx + hw * 0.8, yBase + 0.18, zWall + 0.06], [cx + hw * 0.8, yBase + h - 0.16, zWall + 0.06], [cx - hw * 0.8, yBase + h - 0.16, zWall + 0.06]],
        "#FFF0A6",
        null,
        0
      );
    }
    line3D([cx, yBase + 0.06, zWall + 0.07], [cx, yBase + h, zWall + 0.07], c.woodDark, 1.1);
    for (let k = 1; k <= 3; k++) {
      const ky = yBase + (h * k) / 4;
      line3D([cx - hw, ky, zWall + 0.07], [cx + hw, ky, zWall + 0.07], c.woodDark, 0.75);
    }
  }

  function drawBalaiAdatMelayu(c) {
    const colXs = [-10.0, -6.2, -2.5, 2.5, 6.2, 10.0];

    drawBox(-9.8, 0.05, -3.2, 9.8, 2.85, -1.6, { front: c.kolong, left: c.kolong, right: c.kolong, top: c.kolong, stroke: null }, 0);

    [-9.8, -6.2, -2.5, 2.5, 6.2, 9.8].forEach((px) => {
      drawBox(px - 0.34, 0, -2.2, px + 0.34, 2.9, -1.5, {
        front: c.pillarSide,
        left: c.kolong,
        right: c.kolong,
        top: c.pillarSide,
      }, 0.8);
    });

    drawBox(-10.5, 2.7, -3.4, 10.5, 3.35, 2.6, {
      front: c.green,
      left: c.green,
      right: c.green,
      top: c.stepTop,
    }, 1.0);

    for (let ox = -9.6; ox <= 9.6; ox += 1.2) {
      if (Math.abs(ox) < 2.2) continue;
      poly3D(
        [[ox - 0.32, 2.84, 2.63], [ox + 0.32, 2.84, 2.63], [ox + 0.32, 3.16, 2.63], [ox - 0.32, 3.16, 2.63]],
        c.gold,
        c.green,
        0.65
      );
    }

    drawBox(-9.9, 3.35, -3.2, 9.9, 7.35, 0.35, {
      front: c.wallYel,
      left: c.wallSide,
      right: c.wallSide,
      top: c.wallYel,
    }, 1.05);

    drawWindowUnit(-8.1, 3.9, 1.75, 1.85, 0.35, c);
    drawWindowUnit(-4.35, 3.9, 1.3, 1.85, 0.35, c);
    drawWindowUnit(4.35, 3.9, 1.3, 1.85, 0.35, c);
    drawWindowUnit(8.1, 3.9, 1.75, 1.85, 0.35, c);

    drawWindowUnit(0.0, 3.4, 2.15, 2.45, 0.35, c);

    if (isNight) {
      poly3D(
        [[-2.4, 3.38, 0.45], [2.4, 3.38, 0.45], [2.4, 3.38, 2.55], [-2.4, 3.38, 2.55]],
        "rgba(255, 212, 102, 0.25)",
        null,
        0
      );
    }

    const bays = [
      [-10.0, -6.2],
      [-6.2, -2.5],
      [2.5, 6.2],
      [6.2, 10.0],
    ];
    bays.forEach(([xL, xR]) => {
      const xm = (xL + xR) * 0.5;
      poly3D(
        [
          [xL + 0.35, 6.1, 2.42],
          [xL + 0.35, 7.25, 2.42],
          [xR - 0.35, 7.25, 2.42],
          [xR - 0.35, 6.1, 2.42],
          [xR - 0.9, 6.65, 2.42],
          [xm, 6.85, 2.42],
          [xL + 0.9, 6.65, 2.42],
        ],
        c.wallYel,
        c.green,
        1.2
      );
      drawBox(xL + 0.36, 3.42, 2.22, xR - 0.36, 4.48, 2.42, {
        front: c.wood,
        top: c.gold,
        left: c.woodDark,
        right: c.woodDark,
      }, 0.85);
      for (let rx = xL + 0.72; rx < xR - 0.45; rx += 0.38) {
        line3D([rx, 3.48, 2.44], [rx, 4.42, 2.44], c.woodDark, 0.8);
      }
      line3D([xL + 0.4, 3.95, 2.44], [xR - 0.4, 3.95, 2.44], c.gold, 0.75);
    });

    drawBox(-2.45, 6.18, 2.25, 2.45, 7.22, 2.55, {
      front: c.green,
      top: c.gold,
      left: c.green,
      right: c.green,
    }, 1.0);
    poly3D(
      [[-2.25, 6.32, 2.57], [2.25, 6.32, 2.57], [2.25, 7.08, 2.57], [-2.25, 7.08, 2.57]],
      c.green,
      c.gold,
      1.15
    );
    line3D([-1.55, 6.78, 2.58], [1.55, 6.78, 2.58], c.goldHi, 1.6);
    line3D([-1.05, 6.54, 2.58], [1.05, 6.54, 2.58], c.gold, 1.2);

    const sortedCols = [...colXs].sort((a, b) => Math.abs(b - cam.x) - Math.abs(a - cam.x));
    sortedCols.forEach((px) => {
      drawBox(px - 0.48, 0.0, 2.02, px + 0.48, 0.35, 2.62, {
        front: c.stoneFront,
        left: c.stoneSide,
        right: c.stoneSide,
        top: c.stoneTop,
      }, 0.85);
      drawBox(px - 0.38, 0.35, 2.08, px + 0.38, 6.25, 2.56, {
        front: c.pillar,
        left: c.pillarSide,
        right: c.pillarSide,
        top: c.pillarTop,
      }, 1.0);
      drawBox(px - 0.4, 6.25, 2.06, px + 0.4, 7.32, 2.58, {
        front: c.greenHi,
        left: c.green,
        right: c.green,
        top: c.gold,
      }, 0.95);
    });

    drawBox(-3.0, 0.0, 5.9, 3.0, 0.22, 6.75, {
      front: c.stoneFront,
      left: c.stoneSide,
      right: c.stoneSide,
      top: c.stoneTop,
    }, 0.95);

    const steps = 10;
    for (let s = 0; s < steps; s++) {
      const z0 = 2.5 + (s / steps) * 3.8;
      const z1 = 2.5 + ((s + 1) / steps) * 3.8;
      const yTop = 3.35 * (1 - s / steps);
      const yBot = Math.max(0, yTop - 0.42);
      drawBox(-2.22, yBot, z0, 2.22, yTop, z1, {
        front: c.stepFront,
        top: c.stepTop,
        left: c.pillarSide,
        right: c.pillarSide,
      }, 0.8);
    }

    const drawCurvedRail = (xIn, xOut) => {
      const segs = 9;
      for (let i = 0; i < segs; i++) {
        const t0 = i / segs;
        const t1 = (i + 1) / segs;
        const z0 = 2.45 + t0 * 3.85;
        const z1 = 2.45 + t1 * 3.85;
        const yTop0 = 1.05 + 3.55 * Math.pow(1 - t0, 1.72);
        const yTop1 = 1.05 + 3.55 * Math.pow(1 - t1, 1.72);
        const yBot0 = Math.max(0.05, 3.15 * (1 - t0) - 0.4);
        const yBot1 = Math.max(0.05, 3.15 * (1 - t1) - 0.4);

        poly3D(
          [[xOut, yBot0, z0], [xOut, yBot1, z1], [xOut, yTop1, z1], [xOut, yTop0, z0]],
          c.railDark,
          strokeCol(),
          0.9
        );
        poly3D(
          [[xIn, yBot0, z0], [xIn, yBot1, z1], [xIn, yTop1, z1], [xIn, yTop0, z0]],
          c.roofSide,
          strokeCol(),
          0.8
        );
        poly3D(
          [[xIn, yTop0, z0], [xOut, yTop0, z0], [xOut, yTop1, z1], [xIn, yTop1, z1]],
          c.roofRib,
          strokeCol(),
          0.85
        );
      }
      const pMin = Math.min(xIn, xOut) - 0.08;
      const pMax = Math.max(xIn, xOut) + 0.08;
      drawBox(pMin, 0.05, 6.12, pMax, 1.5, 6.56, {
        front: c.green,
        left: c.green,
        right: c.green,
        top: c.gold,
      }, 1.0);
      poly3D(
        [[pMin + 0.09, 0.25, 6.58], [pMax - 0.09, 0.25, 6.58], [pMax - 0.09, 1.32, 6.58], [pMin + 0.09, 1.32, 6.58]],
        c.greenHi,
        c.gold,
        0.95
      );
    };

    if (cam.x < 0) {
      drawCurvedRail(2.22, 2.58);
      drawCurvedRail(-2.22, -2.58);
    } else {
      drawCurvedRail(-2.22, -2.58);
      drawCurvedRail(2.22, 2.58);
    }

    const drawSideRoof = (sign) => {
      const xIn = sign * 5.6;
      const xOut = sign * 11.7;
      const xTop = sign * 6.5;
      poly3D(
        [[xIn, 8.65, -0.2], [xTop, 8.65, -0.2], [xOut, 7.28, 2.82], [xIn, 7.35, 2.82]],
        c.roofMain,
        strokeCol(),
        1.15
      );
      poly3D(
        [[xTop, 8.65, -0.2], [xTop, 8.65, -2.9], [xOut, 7.28, -3.5], [xOut, 7.28, 2.82]],
        c.roofSide,
        strokeCol(),
        1.1
      );
      for (let k = 1; k <= 5; k++) {
        const f = k / 6;
        const rxTop = xIn + (xTop - xIn) * f;
        const rxBot = xIn + (xOut - xIn) * f;
        line3D([rxTop, 8.65, -0.18], [rxBot, 7.32, 2.82], c.roofRib, 0.75);
      }
      poly3D(
        [[xIn, 7.12, 2.84], [xOut, 7.12, 2.84], [xOut, 7.34, 2.84], [xIn, 7.34, 2.84]],
        c.gold,
        strokeCol(),
        0.9
      );
      const step = 0.42 * sign;
      for (let x = xIn; sign > 0 ? x < xOut - 0.2 : x > xOut + 0.2; x += step) {
        poly3D(
          [[x, 7.12, 2.85], [x + step, 7.12, 2.85], [x + step * 0.5, 6.84, 2.85]],
          c.goldHi,
          c.goldDark,
          0.65
        );
      }
    };
    if (cam.x < 0) {
      drawSideRoof(1);
      drawSideRoof(-1);
    } else {
      drawSideRoof(-1);
      drawSideRoof(1);
    }

    if (cam.x < -6.4) {
      poly3D([[-6.8, 12.6, -1.6], [-7.5, 7.9, -3.8], [-7.5, 7.9, 1.75]], c.roofSide, strokeCol(), 1.15);
    }
    if (cam.x > 6.4) {
      poly3D([[6.8, 12.6, -1.6], [7.5, 7.9, 1.75], [7.5, 7.9, -3.8]], c.roofSide, strokeCol(), 1.15);
    }
    poly3D(
      [[-6.8, 12.6, -1.6], [6.8, 12.6, -1.6], [7.5, 7.9, 1.75], [-7.5, 7.9, 1.75]],
      c.roofMain,
      strokeCol(),
      1.3
    );
    for (let rx = -6.3; rx <= 6.3; rx += 0.55) {
      const bx = rx * (7.5 / 6.8);
      line3D([rx, 12.56, -1.58], [bx, 7.94, 1.74], c.roofRib, 0.8);
    }
    line3D([-6.85, 12.62, -1.6], [6.85, 12.62, -1.6], c.roofRib, 2.0);
    poly3D([[-6.85, 12.55, -1.6], [-7.05, 13.15, -1.6], [-6.55, 12.62, -1.6]], c.goldDark, strokeCol(), 0.8);
    poly3D([[6.85, 12.55, -1.6], [7.05, 13.15, -1.6], [6.55, 12.62, -1.6]], c.goldDark, strokeCol(), 0.8);

    poly3D(
      [[0.0, 12.65, -1.6], [0.0, 12.65, 2.95], [-2.5, 9.25, 2.95], [-2.5, 9.25, 0.2]],
      c.roofSide,
      strokeCol(),
      1.15
    );
    poly3D(
      [[0.0, 12.65, -1.6], [0.0, 12.65, 2.95], [2.5, 9.25, 2.95], [2.5, 9.25, 0.2]],
      c.roofMain,
      strokeCol(),
      1.15
    );
    poly3D(
      [[-2.5, 9.25, 0.2], [-2.5, 9.25, 2.95], [-6.65, 7.38, 2.95], [-6.65, 7.38, 1.2]],
      c.roofSide,
      strokeCol(),
      1.1
    );
    poly3D(
      [[2.5, 9.25, 0.2], [2.5, 9.25, 2.95], [6.65, 7.38, 2.95], [6.65, 7.38, 1.2]],
      c.roofMain,
      strokeCol(),
      1.1
    );

    const zG = 2.96;
    poly3D(
      [[-6.65, 7.35, zG], [-2.48, 9.22, zG], [0.0, 12.62, zG], [2.48, 9.22, zG], [6.65, 7.35, zG]],
      c.gold,
      strokeCol(),
      1.3
    );
    poly3D(
      [[-5.85, 7.48, zG + 0.02], [-2.22, 9.04, zG + 0.02], [0.0, 12.18, zG + 0.02], [2.22, 9.04, zG + 0.02], [5.85, 7.48, zG + 0.02]],
      c.goldDark,
      strokeCol(),
      0.85
    );
    poly3D(
      [[-5.3, 7.56, zG + 0.04], [-2.02, 8.9, zG + 0.04], [0.0, 11.78, zG + 0.04], [2.02, 8.9, zG + 0.04], [5.3, 7.56, zG + 0.04]],
      c.crimson,
      c.goldHi,
      0.95
    );

    const zU = zG + 0.06;
    poly3D([[0, 11.35, zU], [-0.55, 9.9, zU], [0, 9.2, zU], [0.55, 9.9, zU]], c.gold, c.goldDark, 0.7);
    poly3D([[0, 9.3, zU], [-1.35, 8.2, zU], [-0.45, 7.72, zU], [0, 8.35, zU], [0.45, 7.72, zU], [1.35, 8.2, zU]], c.gold, c.goldDark, 0.7);
    [-1, 1].forEach((s) => {
      poly3D(
        [[s * 0.85, 9.15, zU], [s * 1.95, 8.52, zU], [s * 3.45, 7.74, zU], [s * 2.1, 7.74, zU], [s * 1.35, 8.45, zU]],
        c.goldHi,
        c.goldDark,
        0.65
      );
      poly3D(
        [[s * 2.8, 8.15, zU], [s * 4.3, 7.68, zU], [s * 3.6, 7.64, zU]],
        c.gold,
        null,
        0
      );
    });

    drawBox(-6.65, 7.12, 2.75, 6.65, 7.38, 3.0, {
      front: c.gold,
      top: c.goldHi,
      left: c.goldDark,
      right: c.goldDark,
    }, 0.95);
    for (let x = -6.4; x < 6.4; x += 0.4) {
      poly3D(
        [[x, 7.12, 3.01], [x + 0.4, 7.12, 3.01], [x + 0.2, 6.8, 3.01]],
        c.goldHi,
        c.goldDark,
        0.65
      );
    }

    const zS = 2.95;
    [-1, 1].forEach((s) => {
      poly3D(
        [
          [0, 12.45, zS],
          [s * 0.42, 12.65, zS],
          [s * 1.35, 13.75, zS],
          [s * 1.55, 14.35, zS],
          [s * 0.95, 14.22, zS],
          [s * 0.35, 13.38, zS],
          [-s * 0.25, 12.75, zS],
        ],
        c.goldHi,
        strokeCol(),
        1.0
      );
      line3D([s * 0.28, 12.88, zS + 0.02], [s * 1.28, 14.08, zS + 0.02], c.goldDark, 1.1);
    });
    const glint = 0.45 + 0.55 * Math.sin(timeSec * 3.2);
    const gp = project(0, 13.15, zS + 0.05);
    if (gp && glint > 0.72) {
      ctx.fillStyle = "#FFFFFF";
      ctx.fillRect(gp[0] - 4, gp[1] - 1, 8, 2);
      ctx.fillRect(gp[0] - 1, gp[1] - 4, 2, 8);
    }
  }

  // Elemen halaman depan
  function drawReflectingPond(c) {
    const x0 = 3.5, x1 = 9.8, z0 = 8.4, z1 = 11.7;
    drawBox(x0 - 0.35, 0, z0 - 0.35, x1 + 0.35, 0.34, z1 + 0.35, {
      front: c.stoneFront,
      left: c.stoneSide,
      right: c.stoneSide,
      top: c.stoneTop,
    }, 1.0);
    poly3D(
      [[x0, 0.36, z0], [x1, 0.36, z0], [x1, 0.36, z1], [x0, 0.36, z1]],
      c.water,
      strokeCol(),
      0.95
    );
    const wave = reducedMotion ? 0 : Math.sin(timeSec * 2.2) * 0.25;
    line3D([x0 + 0.8 + wave, 0.38, z0 + 0.7], [x0 + 2.5 + wave, 0.38, z0 + 0.7], c.waterHi, 1.6);
    line3D([x0 + 3.1 - wave, 0.38, z0 + 1.6], [x0 + 5.1 - wave, 0.38, z0 + 1.6], c.waterHi, 1.5);
    line3D([x0 + 1.5 + wave, 0.38, z0 + 2.5], [x0 + 3.4 + wave, 0.38, z0 + 2.5], c.waterHi, 1.4);

    const kx1 = x0 + 2.0 + Math.sin(timeSec * 0.9) * 0.9;
    const kz1 = z0 + 1.2 + Math.cos(timeSec * 0.9) * 0.35;
    const kx2 = x0 + 4.4 + Math.cos(timeSec * 0.75) * 0.8;
    const kz2 = z0 + 2.1 + Math.sin(timeSec * 0.75) * 0.3;
    [[kx1, kz1, "#FF6E40"], [kx2, kz2, "#FFD54F"]].forEach(([kx, kz, col]) => {
      const p = project(kx, 0.39, kz);
      if (p) {
        ctx.fillStyle = col;
        ctx.fillRect(p[0] - 2.5, p[1] - 1.5, 5, 3);
      }
    });
  }

  function drawPlanter(x0, z0, x1, z1, c) {
    drawBox(x0, 0, z0, x1, 0.56, z1, {
      front: c.stoneFront,
      left: c.stoneSide,
      right: c.stoneSide,
      top: c.stoneTop,
    }, 0.95);
    const pad = 0.22;
    drawBox(x0 + pad, 0.52, z0 + pad, x1 - pad, 1.12, z1 - pad, {
      front: c.leaf2,
      left: c.leaf1,
      right: c.leaf1,
      top: c.leaf3,
    }, 0.9);
    const flowerCols = ["#FF5252", "#FFD740", "#FFFFFF", "#FF8A65"];
    let idx = 0;
    for (let fx = x0 + 0.55; fx < x1 - 0.35; fx += 0.72) {
      const p = project(fx, 1.18, (z0 + z1) * 0.5 + (idx % 2 === 0 ? -0.15 : 0.15));
      if (p) {
        ctx.fillStyle = flowerCols[idx % flowerCols.length];
        ctx.fillRect(p[0] - 2.2, p[1] - 2.2, 4.5, 4.5);
        ctx.strokeStyle = strokeCol();
        ctx.lineWidth = 0.7;
        ctx.strokeRect(p[0] - 2.2, p[1] - 2.2, 4.5, 4.5);
      }
      idx++;
    }
  }

  function drawBench(cx, cz, topColor, frontColor, c) {
    drawBox(cx - 0.85, 0, cz - 0.35, cx - 0.62, 0.42, cz + 0.35, { front: c.stoneSide, left: c.stoneSide, right: c.stoneSide, top: c.stoneTop }, 0.8);
    drawBox(cx + 0.62, 0, cz - 0.35, cx + 0.85, 0.42, cz + 0.35, { front: c.stoneSide, left: c.stoneSide, right: c.stoneSide, top: c.stoneTop }, 0.8);
    drawBox(cx - 1.0, 0.42, cz - 0.42, cx + 1.0, 0.68, cz + 0.42, { front: frontColor, left: frontColor, right: frontColor, top: topColor }, 0.95);
  }

  function drawFireflies() {
    if (!isNight) return;
    const seeds = [
      [-6.5, 2.2, 8.8], [-3.2, 3.6, 7.0], [4.2, 1.8, 9.6],
      [8.2, 2.6, 8.2], [0.5, 4.2, 5.2], [-9.2, 4.0, 4.8], [10.4, 3.4, 6.2],
    ];
    seeds.forEach(([fx, fy, fz], i) => {
      const dx = Math.sin(timeSec * 1.4 + i * 1.7) * 0.8;
      const dy = Math.cos(timeSec * 1.9 + i * 1.1) * 0.45;
      const p = project(fx + dx, fy + dy, fz);
      if (!p) return;
      const glow = 0.45 + 0.55 * Math.sin(timeSec * 4 + i * 2);
      ctx.fillStyle = `rgba(255, 236, 128, ${glow.toFixed(2)})`;
      ctx.beginPath();
      ctx.arc(p[0], p[1], 3.2, 0, Math.PI * 2);
      ctx.fill();
    });
  }

  // Siklus render
  function render() {
    setupHiDPI();
    hoverX += (targetHoverX - hoverX) * 0.08;
    hoverY += (targetHoverY - hoverY) * 0.08;
    updateCamera();
    const c = pal();

    drawSkyAndBackdrop(c);

    drawGroundAndPlaza(c);

    drawVoxelTree(-14.6, -3.5, 1.05, c);
    drawVoxelTree(-11.2, -5.2, 0.9, c);
    drawVoxelTree(11.6, -5.0, 0.92, c);
    drawVoxelTree(14.8, -3.2, 1.05, c);

    drawBalaiAdatMelayu(c);

    drawVoxelTree(-13.8, 3.8, 1.15, c);
    drawVoxelTree(13.9, 3.6, 1.15, c);

    drawPlanter(-8.0, 8.3, -3.5, 10.0, c);
    drawReflectingPond(c);
    drawBench(-8.9, 11.4, "#3B7CF5", "#2457BD", c);
    drawBench(-11.6, 10.6, "#E34657", "#B32B3A", c);
    drawBox(10.5, 0, 10.4, 11.7, 0.85, 11.6, {
      front: c.gold,
      left: c.goldDark,
      right: c.goldDark,
      top: c.goldHi,
    }, 1.0);

    drawPlanter(-14.8, 12.2, -11.8, 14.0, c);
    drawPlanter(11.8, 12.0, 14.8, 13.8, c);

    drawFireflies();
  }

  function syncToggleUI() {
    if (!toggleBtn) return;
    toggleBtn.textContent = isNight ? "☾ MALAM" : "☀ SIANG";
    toggleBtn.setAttribute("aria-pressed", String(isNight));
    toggleBtn.classList.toggle("is-night", isNight);
  }

  function toggleTime() {
    isNight = !isNight;
    syncToggleUI();
    render();
  }

  canvas.addEventListener("pointermove", (e) => {
    const rect = canvas.getBoundingClientRect();
    const nx = ((e.clientX - rect.left) / rect.width) * 2 - 1;
    const ny = ((e.clientY - rect.top) / rect.height) * 2 - 1;
    targetHoverX = Math.max(-1, Math.min(1, nx));
    targetHoverY = Math.max(-1, Math.min(1, -ny));
  });
  canvas.addEventListener("pointerleave", () => {
    targetHoverX = 0;
    targetHoverY = 0;
  });

  toggleBtn?.addEventListener("click", toggleTime);
  canvas.addEventListener("click", toggleTime);

  render();

  if (!reducedMotion) {
    let prev = performance.now();
    const loop = (now) => {
      const dt = Math.min(0.05, (now - prev) / 1000);
      prev = now;
      timeSec += dt;
      render();
      window.requestAnimationFrame(loop);
    };
    window.requestAnimationFrame(loop);
  }
})();

(function initLoginEntrance() {
  const loginFormEl = document.querySelector(".login");
  if (!loginFormEl || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
  requestAnimationFrame(() => loginFormEl.classList.add("is-revealing"));
})();
