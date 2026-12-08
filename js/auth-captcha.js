/**
 * ============================================================================
 * DỌC MIỀN ĐẤT NƯỚC — HỆ THỐNG ĐA TÀI KHOẢN, PHÂN QUYỀN ADMIN & CAPTCHA 2 LỚP
 * - Hỗ trợ không giới hạn nhiều người đăng ký & đăng nhập độc lập (Local + Supabase Cloud)
 * - Tài khoản Quản trị viên riêng biệt (role: "admin", mặc định user: admin / Admin@2026)
 *   có Bảng Điều Khiển Quản Trị: quản lý thành viên (khóa/mở/xóa), kiểm duyệt đánh giá/chat,
 *   đổi mật khẩu Admin & cấu hình đồng bộ đám mây Supabase
 * - Mật khẩu băm SHA-256 kèm salt, khóa tạm 30s khi nhập sai 5 lần, CAPTCHA 2 lớp
 * ============================================================================
 */
window.initPhuotAuthCaptcha = function initPhuotAuthCaptcha(ctx) {
  const { ROUTES_DATA = [], showToast, onAuthStateChanged, onModerationChanged } = ctx;
  const ACCOUNTS_KEY = "phuot_tier3_registered_accounts_v1";
  const CAPTCHA_CHARS = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  const RESERVED_ADMIN_NAMES = ["admin", "administrator", "root", "superadmin", "admin@docmiendatnuoc.vn"];

  const EYE_OPEN_SVG = `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"></path><circle cx="12" cy="12" r="3"></circle></svg>`;
  const EYE_OFF_SVG = `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M17.94 17.94A10.07 10.07 0 0 1 12 20c-7 0-11-8-11-8a18.45 18.45 0 0 1 5.06-5.94M9.9 4.24A9.12 9.12 0 0 1 12 4c7 0 11 8 11 8a18.5 18.5 0 0 1-2.16 3.19m-6.72-1.07a3 3 0 1 1-4.24-4.24"></path><line x1="1" y1="1" x2="23" y2="23"></line></svg>`;

  let activeAuthMode = "login"; // "login" | "register" | "reset"
  let activeAdminTab = "members"; // "members" | "moderation" | "security"
  let currentCaptchaCode = "";
  let sliderVerified = false;
  let failedAttempts = 0;
  let lockoutUntil = 0;
  let adminSeedReady = null;

  function esc(str) {
    return String(str ?? "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  async function hashPassword(password, salt) {
    const raw = `${salt}::phuotvn::${password}`;
    if (window.crypto && window.crypto.subtle) {
      try {
        const buf = new TextEncoder().encode(raw);
        const digest = await window.crypto.subtle.digest("SHA-256", buf);
        return Array.from(new Uint8Array(digest))
          .map((b) => b.toString(16).padStart(2, "0"))
          .join("");
      } catch {
        // Fallback bên dưới
      }
    }
    let h1 = 0x811c9dc5;
    let h2 = 0x9e3779b9;
    for (let i = 0; i < raw.length; i++) {
      const c = raw.charCodeAt(i);
      h1 = Math.imul(h1 ^ c, 0x01000193);
      h2 = Math.imul(h2 ^ (c + i), 0x85ebca6b);
    }
    return (
      (h1 >>> 0).toString(16).padStart(8, "0") +
      (h2 >>> 0).toString(16).padStart(8, "0") +
      (Math.imul(h1 ^ h2, 0xc2b2ae35) >>> 0).toString(16).padStart(8, "0")
    );
  }

  function loadAccounts() {
    try {
      const list = JSON.parse(localStorage.getItem(ACCOUNTS_KEY) || "[]");
      return Array.isArray(list) ? list : [];
    } catch {
      return [];
    }
  }

  function saveAccounts(list) {
    localStorage.setItem(ACCOUNTS_KEY, JSON.stringify(list));
  }

  // Khởi tạo đúng 1 tài khoản Quản trị viên gốc (admin / Admin@2026) đã băm SHA-256
  async function ensureDefaultAdminAccount() {
    const accounts = loadAccounts();
    const hasAdmin = accounts.some((a) => a.role === "admin");
    if (hasAdmin) return accounts;

    const salt = "adm_root_salt_2026";
    const passwordHash = await hashPassword("Admin@2026", salt);
    const rootAdmin = {
      id: "admin_root_vn",
      username: "admin",
      emailAlias: "admin@docmiendatnuoc.vn",
      name: "Quản Trị Viên",
      city: "Việt Nam",
      vehicle: "Hệ thống Điều hành",
      avatar: "🛡️",
      role: "admin",
      status: "active",
      salt,
      passwordHash,
      conqueredRoutes: ["ha-giang-loop", "cuc-bac-lung-cu", "deo-hai-van-hue-da-nang", "ven-bien-binh-thuan-ninh-thuan"],
      createdAt: new Date().toISOString()
    };
    accounts.unshift(rootAdmin);
    saveAccounts(accounts);
    if (window.phuotCloud && window.phuotCloud.isConfigured()) {
      window.phuotCloud.upsertAccount(rootAdmin);
    }
    return accounts;
  }

  adminSeedReady = ensureDefaultAdminAccount();

  function syncConqueredToAccount(userObj) {
    if (!userObj || !userObj.id) return;
    const accounts = loadAccounts();
    const idx = accounts.findIndex((a) => a.id === userObj.id);
    if (idx > -1) {
      accounts[idx].conqueredRoutes = userObj.conqueredRoutes || [];
      if (typeof userObj.name === "string" && userObj.name.trim()) {
        accounts[idx].name = userObj.name.trim();
      }
      if (typeof userObj.city === "string" && userObj.city.trim()) {
        accounts[idx].city = userObj.city.trim();
      }
      if (typeof userObj.vehicle === "string" && userObj.vehicle.trim()) {
        accounts[idx].vehicle = userObj.vehicle.trim();
      }
      if (typeof userObj.avatar === "string" && userObj.avatar.trim()) {
        accounts[idx].avatar = userObj.avatar;
      }
      accounts[idx].updatedAt = new Date().toISOString();
      saveAccounts(accounts);
      if (window.phuotCloud && window.phuotCloud.isConfigured()) {
        window.phuotCloud.upsertAccount(accounts[idx]);
      }
    }
  }

  // -------------------------------------------------------------------------
  // LỚP 1: CANVAS CAPTCHA TINH GỌN (ĐỒNG BỘ SÁNG / ĐÊM)
  // -------------------------------------------------------------------------
  const captchaCanvas = document.getElementById("auth-captcha-canvas");
  const captchaInput = document.getElementById("auth-captcha-input");
  const btnRefreshCaptcha = document.getElementById("btn-refresh-captcha");
  const canvasDot = document.getElementById("captcha-canvas-status");
  const overallPill = document.getElementById("captcha-overall-pill");

  function generateCaptchaCode(len = 5) {
    let out = "";
    for (let i = 0; i < len; i++) {
      out += CAPTCHA_CHARS[Math.floor(Math.random() * CAPTCHA_CHARS.length)];
    }
    return out;
  }

  function isCanvasCaptchaValid() {
    if (!captchaInput || !currentCaptchaCode) return false;
    return captchaInput.value.trim().toUpperCase() === currentCaptchaCode;
  }

  function updateSecurityProgressUI() {
    const step1 = isCanvasCaptchaValid();
    const step2 = sliderVerified;
    const doneCount = (step1 ? 1 : 0) + (step2 ? 1 : 0);

    if (canvasDot && captchaInput) {
      const hasVal = captchaInput.value.trim().length > 0;
      canvasDot.className = "captcha-inline-dot" + (step1 ? " is-ok" : hasVal ? " is-warn" : "");
      canvasDot.textContent = step1 ? "✓" : hasVal ? "!" : "";
    }
    if (overallPill) {
      overallPill.textContent = doneCount === 2 ? "Đã xác thực (2/2)" : `${doneCount} / 2 bước`;
      overallPill.className = "captcha-step-pill" + (doneCount === 2 ? " ok" : doneCount === 1 ? " warn" : "");
    }
  }

  function drawCanvasCaptcha(regenerate = true) {
    if (!captchaCanvas) return;
    if (regenerate || !currentCaptchaCode) {
      currentCaptchaCode = generateCaptchaCode(5);
      if (captchaInput) captchaInput.value = "";
    }
    const ctx2d = captchaCanvas.getContext("2d");
    if (!ctx2d) return;

    const w = captchaCanvas.width;
    const h = captchaCanvas.height;
    const isDark = document.documentElement.getAttribute("data-theme") === "dark";

    ctx2d.clearRect(0, 0, w, h);
    ctx2d.fillStyle = isDark ? "#121E18" : "#F4F1EA";
    ctx2d.fillRect(0, 0, w, h);

    ctx2d.strokeStyle = isDark ? "rgba(52, 211, 153, 0.08)" : "rgba(20, 99, 56, 0.07)";
    ctx2d.lineWidth = 1;
    for (let x = 14; x < w; x += 18) {
      ctx2d.beginPath();
      ctx2d.moveTo(x, 0);
      ctx2d.lineTo(x, h);
      ctx2d.stroke();
    }

    for (let i = 0; i < 4; i++) {
      ctx2d.strokeStyle = isDark
        ? `rgba(148, 163, 184, ${0.18 + Math.random() * 0.16})`
        : `rgba(20, 99, 56, ${0.14 + Math.random() * 0.16})`;
      ctx2d.lineWidth = 1.1;
      ctx2d.beginPath();
      ctx2d.moveTo(0, Math.random() * h);
      ctx2d.bezierCurveTo(w * 0.35, Math.random() * h, w * 0.65, Math.random() * h, w, Math.random() * h);
      ctx2d.stroke();
    }

    for (let i = 0; i < 24; i++) {
      ctx2d.fillStyle = isDark ? "rgba(52, 211, 153, 0.22)" : "rgba(18, 33, 23, 0.18)";
      ctx2d.beginPath();
      ctx2d.arc(Math.random() * w, Math.random() * h, 0.9 + Math.random() * 0.8, 0, Math.PI * 2);
      ctx2d.fill();
    }

    const palette = isDark
      ? ["#E2F4EA", "#34D399", "#FDE68A", "#93C5FD", "#CBD5E1"]
      : ["#122117", "#146338", "#1E3A8A", "#92400E", "#334155"];

    const step = (w - 20) / currentCaptchaCode.length;
    for (let i = 0; i < currentCaptchaCode.length; i++) {
      const ch = currentCaptchaCode[i];
      const angle = (Math.random() - 0.5) * 0.38;
      const x = 13 + i * step + step * 0.4;
      const y = h / 2 + 7 + (Math.random() - 0.5) * 5;

      ctx2d.save();
      ctx2d.translate(x, y);
      ctx2d.rotate(angle);
      ctx2d.font = `700 ${19 + Math.floor(Math.random() * 3)}px "JetBrains Mono", monospace`;
      ctx2d.fillStyle = palette[i % palette.length];
      ctx2d.textAlign = "center";
      ctx2d.fillText(ch, 0, 0);
      ctx2d.restore();
    }
    updateSecurityProgressUI();
  }

  if (btnRefreshCaptcha) btnRefreshCaptcha.addEventListener("click", () => drawCanvasCaptcha(true));
  if (captchaCanvas) captchaCanvas.addEventListener("click", () => drawCanvasCaptcha(true));
  if (captchaInput) {
    captchaInput.addEventListener("input", updateSecurityProgressUI);
    captchaInput.addEventListener("keydown", (e) => {
      if (e.key === "Enter") {
        e.preventDefault();
        if (primarySubmitBtn) primarySubmitBtn.click();
      }
    });
  }

  // -------------------------------------------------------------------------
  // LỚP 2: THANH TRƯỢT XÁC THỰC BẢO MẬT
  // -------------------------------------------------------------------------
  const sliderTrack = document.getElementById("auth-slider-track");
  const sliderFill = document.getElementById("auth-slider-fill");
  const sliderThumb = document.getElementById("auth-slider-thumb");
  const sliderLabel = document.getElementById("auth-slider-label");
  const sliderSrStatus = document.getElementById("captcha-slider-status");

  let draggingSlider = false;
  let sliderStartX = 0;
  let sliderMaxPx = 220;

  function resetSliderCaptcha() {
    sliderVerified = false;
    draggingSlider = false;
    if (sliderTrack) sliderTrack.classList.remove("is-verified", "is-dragging");
    if (sliderThumb) sliderThumb.style.transform = "translateX(0px)";
    if (sliderFill) sliderFill.style.width = "0px";
    if (sliderLabel) sliderLabel.textContent = "Kéo thanh trượt sang phải để xác thực";
    if (sliderSrStatus) sliderSrStatus.textContent = "Chưa xác thực";
    updateSecurityProgressUI();
  }

  function resetAllCaptchas() {
    drawCanvasCaptcha(true);
    resetSliderCaptcha();
  }

  if (sliderThumb && sliderTrack) {
    const startDrag = (clientX) => {
      if (sliderVerified) return;
      draggingSlider = true;
      sliderStartX = clientX;
      sliderMaxPx = Math.max(80, sliderTrack.clientWidth - sliderThumb.offsetWidth - 6);
      sliderTrack.classList.add("is-dragging");
    };

    const moveDrag = (clientX) => {
      if (!draggingSlider || sliderVerified) return;
      const dx = Math.max(0, Math.min(sliderMaxPx, clientX - sliderStartX));
      sliderThumb.style.transform = `translateX(${dx}px)`;
      if (sliderFill) sliderFill.style.width = `${dx + sliderThumb.offsetWidth * 0.55}px`;

      if (dx >= sliderMaxPx * 0.92) {
        sliderVerified = true;
        draggingSlider = false;
        sliderThumb.style.transform = `translateX(${sliderMaxPx}px)`;
        if (sliderFill) sliderFill.style.width = "100%";
        sliderTrack.classList.remove("is-dragging");
        sliderTrack.classList.add("is-verified");
        if (sliderLabel) sliderLabel.textContent = "Đã xác thực bảo mật";
        if (sliderSrStatus) sliderSrStatus.textContent = "Đã xác thực";
        updateSecurityProgressUI();
      }
    };

    const endDrag = () => {
      if (!draggingSlider) return;
      draggingSlider = false;
      sliderTrack.classList.remove("is-dragging");
      if (!sliderVerified) {
        sliderThumb.style.transform = "translateX(0px)";
        if (sliderFill) sliderFill.style.width = "0px";
      }
    };

    sliderThumb.addEventListener("pointerdown", (e) => {
      e.preventDefault();
      try { sliderThumb.setPointerCapture(e.pointerId); } catch {}
      startDrag(e.clientX);
    });
    sliderThumb.addEventListener("pointermove", (e) => moveDrag(e.clientX));
    sliderThumb.addEventListener("pointerup", endDrag);
    sliderThumb.addEventListener("pointercancel", endDrag);
  }

  // -------------------------------------------------------------------------
  // ĐIỀU HƯỚNG TAB: ĐĂNG NHẬP / ĐĂNG KÝ / QUÊN MẬT KHẨU
  // -------------------------------------------------------------------------
  const authTabsContainer = document.getElementById("auth-mode-tabs");
  const authTabBtns = document.querySelectorAll(".auth-tab-btn");
  const loginForm = document.getElementById("auth-login-form");
  const registerForm = document.getElementById("auth-register-form");
  const resetForm = document.getElementById("auth-reset-form");
  const authErrorBox = document.getElementById("auth-error-box");
  const authSectionWrap = document.getElementById("passport-auth-section");
  const loggedInWrap = document.getElementById("passport-logged-in-wrap");
  const passportDialogEl = document.querySelector("#passport-modal .passport-dialog");
  const primarySubmitBtn = document.getElementById("btn-auth-primary-submit");
  const authPaneTitle = document.getElementById("auth-pane-title");
  const authPaneSubtitle = document.getElementById("auth-pane-subtitle");
  const authSwitchHint = document.getElementById("auth-switch-hint");
  const btnOpenResetPass = document.getElementById("btn-open-reset-pass");
  const btnBackToLogin = document.getElementById("btn-back-to-login");

  function showAuthError(msg) {
    if (!authErrorBox) return;
    if (!msg) {
      authErrorBox.classList.add("hidden");
      authErrorBox.textContent = "";
    } else {
      authErrorBox.classList.remove("hidden");
      authErrorBox.textContent = msg;
    }
  }

  function bindQuickSwitchButton() {
    const btnQuick = document.getElementById("btn-quick-switch-auth");
    if (btnQuick) {
      btnQuick.addEventListener("click", () => {
        switchAuthTab(activeAuthMode === "login" ? "register" : "login");
      });
    }
  }

  function switchAuthTab(mode) {
    activeAuthMode = mode === "register" ? "register" : mode === "reset" ? "reset" : "login";

    if (authTabsContainer) {
      authTabsContainer.classList.toggle("hidden", activeAuthMode === "reset");
    }
    authTabBtns.forEach((b) => {
      const active = b.dataset.authTab === activeAuthMode;
      b.classList.toggle("active", active);
      b.setAttribute("aria-selected", active ? "true" : "false");
    });

    if (loginForm) loginForm.classList.toggle("hidden", activeAuthMode !== "login");
    if (registerForm) registerForm.classList.toggle("hidden", activeAuthMode !== "register");
    if (resetForm) resetForm.classList.toggle("hidden", activeAuthMode !== "reset");

    if (authPaneTitle && authPaneSubtitle) {
      if (activeAuthMode === "register") {
        authPaneTitle.textContent = "Tạo tài khoản mới";
        authPaneSubtitle.textContent = "Mở Hộ chiếu Phượt thủ để lưu dấu chân 29 cung đường Việt Nam.";
      } else if (activeAuthMode === "reset") {
        authPaneTitle.textContent = "Đặt lại mật khẩu";
        authPaneSubtitle.textContent = "Xác thực bảo mật 2 lớp để cấp mật khẩu mới cho tài khoản thành viên.";
      } else {
        authPaneTitle.textContent = "Chào mừng trở lại";
        authPaneSubtitle.textContent = "Đăng nhập bằng tài khoản thành viên hoặc tài khoản Quản trị viên.";
      }
    }

    if (primarySubmitBtn) {
      if (activeAuthMode === "register") {
        primarySubmitBtn.setAttribute("form", "auth-register-form");
        primarySubmitBtn.textContent = "Tạo tài khoản";
      } else if (activeAuthMode === "reset") {
        primarySubmitBtn.setAttribute("form", "auth-reset-form");
        primarySubmitBtn.textContent = "Cập nhật mật khẩu mới";
      } else {
        primarySubmitBtn.setAttribute("form", "auth-login-form");
        primarySubmitBtn.textContent = "Đăng nhập";
      }
    }

    if (authSwitchHint) {
      if (activeAuthMode === "reset") {
        authSwitchHint.classList.add("hidden");
      } else {
        authSwitchHint.classList.remove("hidden");
        authSwitchHint.innerHTML =
          activeAuthMode === "login"
            ? `Chưa có tài khoản? <button type="button" id="btn-quick-switch-auth" class="auth-inline-link">Tạo tài khoản mới</button>`
            : `Đã có tài khoản? <button type="button" id="btn-quick-switch-auth" class="auth-inline-link">Đăng nhập ngay</button>`;
        bindQuickSwitchButton();
      }
    }

    showAuthError("");
    resetAllCaptchas();
  }

  authTabBtns.forEach((btn) => btn.addEventListener("click", () => switchAuthTab(btn.dataset.authTab)));
  if (btnOpenResetPass) btnOpenResetPass.addEventListener("click", () => switchAuthTab("reset"));
  if (btnBackToLogin) btnBackToLogin.addEventListener("click", () => switchAuthTab("login"));
  bindQuickSwitchButton();

  document.querySelectorAll(".btn-toggle-pass").forEach((btn) => {
    btn.addEventListener("click", () => {
      const target = document.getElementById(btn.dataset.passTarget);
      if (!target) return;
      const isPwd = target.type === "password";
      target.type = isPwd ? "text" : "password";
      btn.innerHTML = isPwd ? EYE_OFF_SVG : EYE_OPEN_SVG;
    });
  });

  const regPassInput = document.getElementById("auth-reg-pass");
  const passMeterFill = document.getElementById("auth-pass-meter-fill");
  const passMeterLabel = document.getElementById("auth-pass-meter-label");

  if (regPassInput && passMeterFill && passMeterLabel) {
    regPassInput.addEventListener("input", () => {
      const val = regPassInput.value;
      let score = 0;
      if (val.length >= 6) score++;
      if (val.length >= 10) score++;
      if (/[A-Z]/.test(val) && /[a-z]/.test(val)) score++;
      if (/[0-9]/.test(val)) score++;
      if (/[^A-Za-z0-9]/.test(val)) score++;

      if (!val) {
        passMeterFill.style.width = "0%";
        passMeterFill.className = "auth-pass-meter-fill";
        passMeterLabel.textContent = "Tối thiểu 6 ký tự";
      } else if (score <= 2) {
        passMeterFill.style.width = "34%";
        passMeterFill.className = "auth-pass-meter-fill weak";
        passMeterLabel.textContent = "Độ mạnh: Yếu (thêm chữ hoa & số)";
      } else if (score === 3) {
        passMeterFill.style.width = "68%";
        passMeterFill.className = "auth-pass-meter-fill medium";
        passMeterLabel.textContent = "Độ mạnh: Trung bình";
      } else {
        passMeterFill.style.width = "100%";
        passMeterFill.className = "auth-pass-meter-fill strong";
        passMeterLabel.textContent = "Độ mạnh: Mạnh";
      }
    });
  }

  function validateBothCaptchas() {
    if (!isCanvasCaptchaValid()) {
      showAuthError("Mã xác thực hình ảnh chưa chính xác. Vui lòng nhập lại 5 ký tự mới.");
      drawCanvasCaptcha(true);
      if (captchaInput) captchaInput.focus();
      return false;
    }
    if (!sliderVerified) {
      showAuthError("Vui lòng kéo thanh trượt xác thực sang phải để hoàn tất bước 2.");
      return false;
    }
    return true;
  }

  function checkLockoutState() {
    const now = Date.now();
    if (lockoutUntil > now) {
      const sec = Math.ceil((lockoutUntil - now) / 1000);
      showAuthError(`Tạm khóa đăng nhập do nhập sai nhiều lần. Vui lòng thử lại sau ${sec} giây.`);
      return true;
    }
    return false;
  }

  // -------------------------------------------------------------------------
  // SUBMIT 1: ĐĂNG KÝ TÀI KHOẢN MỚI (ĐA NGƯỜI DÙNG — ROLE LUÔN LÀ "member")
  // -------------------------------------------------------------------------
  if (registerForm) {
    registerForm.addEventListener("submit", async (e) => {
      e.preventDefault();
      showAuthError("");
      await adminSeedReady;

      const name = document.getElementById("auth-reg-name")?.value.trim() || "";
      const city = document.getElementById("auth-reg-city")?.value.trim() || "";
      const username = (document.getElementById("auth-reg-id")?.value.trim() || "").toLowerCase();
      const vehicle = document.getElementById("auth-reg-vehicle")?.value || "Xe số đường đèo";
      const pass = document.getElementById("auth-reg-pass")?.value || "";
      const pass2 = document.getElementById("auth-reg-pass2")?.value || "";

      if (name.length < 2 || city.length < 2) {
        showAuthError("Vui lòng nhập đầy đủ họ tên và tỉnh/thành phố.");
        return;
      }
      if (username.length < 3 || /\s/.test(username)) {
        showAuthError("Email hoặc Tên đăng nhập phải từ 3 ký tự trở lên và không chứa khoảng trắng.");
        return;
      }
      if (RESERVED_ADMIN_NAMES.includes(username)) {
        showAuthError("Tên đăng nhập này thuộc quyền quản trị hệ thống. Vui lòng chọn tên khác.");
        return;
      }
      if (pass.length < 6) {
        showAuthError("Mật khẩu phải có tối thiểu 6 ký tự.");
        return;
      }
      if (pass !== pass2) {
        showAuthError("Mật khẩu xác nhận không trùng khớp.");
        return;
      }
      if (!validateBothCaptchas()) return;

      const accounts = loadAccounts();
      const localExists = accounts.some((a) => a.username === username);
      let cloudExists = false;
      if (!localExists && window.phuotCloud && window.phuotCloud.isConfigured()) {
        const cloudAcc = await window.phuotCloud.findAccountByUsername(username);
        if (cloudAcc) cloudExists = true;
      }

      if (localExists || cloudExists) {
        showAuthError("Tài khoản này đã được đăng ký. Vui lòng chuyển sang tab Đăng nhập.");
        resetAllCaptchas();
        return;
      }

      const salt = "s_" + Date.now().toString(36) + "_" + Math.random().toString(36).slice(2, 8);
      const passwordHash = await hashPassword(pass, salt);
      const avatarMap = {
        "Xe côn tay / Motor": "🏍️",
        "Xe số đường đèo": "🛵",
        "Xe tay ga": "🛵",
        "Ô tô SUV / Bán tải": "🚙"
      };
      const newAcc = {
        id: "acc_" + Date.now().toString(36) + "_" + Math.random().toString(36).slice(2, 5),
        username,
        name,
        city,
        vehicle,
        avatar: avatarMap[vehicle] || "🧭",
        role: "member",
        status: "active",
        salt,
        passwordHash,
        conqueredRoutes: [],
        createdAt: new Date().toISOString()
      };

      accounts.push(newAcc);
      saveAccounts(accounts);
      if (window.phuotCloud && window.phuotCloud.isConfigured()) {
        window.phuotCloud.upsertAccount(newAcc);
      }

      window.phuotDB.loginWithProfile({
        id: newAcc.id,
        username: newAcc.username,
        name: newAcc.name,
        city: newAcc.city,
        vehicle: newAcc.vehicle,
        avatar: newAcc.avatar,
        role: "member",
        conqueredRoutes: newAcc.conqueredRoutes
      });

      registerForm.reset();
      if (passMeterFill) passMeterFill.style.width = "0%";
      resetAllCaptchas();
      if (typeof onAuthStateChanged === "function") onAuthStateChanged();
      showToast(`Tạo tài khoản thành công — Chào mừng ${name}!`);
    });
  }

  // -------------------------------------------------------------------------
  // SUBMIT 2: ĐĂNG NHẬP (HỖ TRỢ THÀNH VIÊN + ADMIN + ĐỒNG BỘ CLOUD)
  // -------------------------------------------------------------------------
  if (loginForm) {
    loginForm.addEventListener("submit", async (e) => {
      e.preventDefault();
      showAuthError("");
      if (checkLockoutState()) return;
      await adminSeedReady;

      const rawId = (document.getElementById("auth-login-id")?.value.trim() || "").toLowerCase();
      const pass = document.getElementById("auth-login-pass")?.value || "";

      if (!rawId || !pass) {
        showAuthError("Vui lòng nhập đầy đủ Email / Tên đăng nhập và Mật khẩu.");
        return;
      }
      if (!validateBothCaptchas()) return;

      const accounts = loadAccounts();
      let found = accounts.find((a) => a.username === rawId || (a.emailAlias && a.emailAlias === rawId));

      // Nếu chưa có cục bộ và đã bật Supabase Cloud, tự động tra cứu trên Cloud
      if (!found && window.phuotCloud && window.phuotCloud.isConfigured()) {
        const cloudAcc = await window.phuotCloud.findAccountByUsername(rawId);
        if (cloudAcc) {
          found = cloudAcc;
          accounts.push(cloudAcc);
          saveAccounts(accounts);
        }
      }

      if (!found) {
        failedAttempts++;
        if (failedAttempts >= 5) {
          lockoutUntil = Date.now() + 30000;
          failedAttempts = 0;
          checkLockoutState();
        } else {
          showAuthError("Tài khoản không tồn tại. Vui lòng kiểm tra lại hoặc tạo tài khoản mới.");
        }
        resetAllCaptchas();
        return;
      }

      if (found.status === "locked") {
        showAuthError("Tài khoản này đang bị Quản trị viên tạm khóa. Vui lòng liên hệ hỗ trợ.");
        resetAllCaptchas();
        return;
      }

      const candidateHash = await hashPassword(pass, found.salt);
      if (candidateHash !== found.passwordHash) {
        failedAttempts++;
        if (failedAttempts >= 5) {
          lockoutUntil = Date.now() + 30000;
          failedAttempts = 0;
          checkLockoutState();
        } else {
          showAuthError(`Mật khẩu không chính xác. Còn ${5 - failedAttempts} lần thử trước khi tạm khóa.`);
        }
        resetAllCaptchas();
        return;
      }

      failedAttempts = 0;
      lockoutUntil = 0;

      window.phuotDB.loginWithProfile({
        id: found.id,
        username: found.username,
        name: found.name,
        city: found.city,
        vehicle: found.vehicle,
        avatar: found.avatar,
        role: found.role === "admin" ? "admin" : "member",
        conqueredRoutes: found.conqueredRoutes || []
      });

      loginForm.reset();
      resetAllCaptchas();
      if (typeof onAuthStateChanged === "function") onAuthStateChanged();
      showToast(
        found.role === "admin"
          ? "Đăng nhập Quản Trị Viên thành công — Bảng điều hành đã mở khóa."
          : `Đăng nhập thành công — Xin chào ${found.name}!`
      );
    });
  }

  // -------------------------------------------------------------------------
  // SUBMIT 3: ĐẶT LẠI MẬT KHẨU THÀNH VIÊN (KHÔNG CHO RESET TÀI KHOẢN ADMIN TỪ NGOÀI)
  // -------------------------------------------------------------------------
  if (resetForm) {
    resetForm.addEventListener("submit", async (e) => {
      e.preventDefault();
      showAuthError("");
      await adminSeedReady;

      const username = (document.getElementById("auth-reset-id")?.value.trim() || "").toLowerCase();
      const pass = document.getElementById("auth-reset-pass")?.value || "";
      const pass2 = document.getElementById("auth-reset-pass2")?.value || "";

      if (!username || pass.length < 6) {
        showAuthError("Vui lòng nhập tài khoản hợp lệ và mật khẩu mới tối thiểu 6 ký tự.");
        return;
      }
      if (RESERVED_ADMIN_NAMES.includes(username)) {
        showAuthError("Tài khoản Quản trị viên chỉ được đổi mật khẩu từ bên trong Bảng Bảo mật Admin.");
        return;
      }
      if (pass !== pass2) {
        showAuthError("Mật khẩu xác nhận không trùng khớp.");
        return;
      }
      if (!validateBothCaptchas()) return;

      const accounts = loadAccounts();
      const idx = accounts.findIndex((a) => a.username === username && a.role !== "admin");
      if (idx < 0) {
        showAuthError("Không tìm thấy tài khoản thành viên tương ứng.");
        resetAllCaptchas();
        return;
      }

      const newSalt = "s_" + Date.now().toString(36) + "_" + Math.random().toString(36).slice(2, 8);
      accounts[idx].salt = newSalt;
      accounts[idx].passwordHash = await hashPassword(pass, newSalt);
      saveAccounts(accounts);
      if (window.phuotCloud && window.phuotCloud.isConfigured()) {
        window.phuotCloud.upsertAccount(accounts[idx]);
      }

      resetForm.reset();
      switchAuthTab("login");
      const loginIdInput = document.getElementById("auth-login-id");
      if (loginIdInput) loginIdInput.value = username;
      showToast("Đã cập nhật mật khẩu mới — Bạn có thể đăng nhập ngay!");
    });
  }

  // -------------------------------------------------------------------------
  // BẢNG ĐIỀU KHIỂN QUẢN TRỊ VIÊN RIÊNG (ADMIN DASHBOARD)
  // -------------------------------------------------------------------------
  const adminPanelEl = document.getElementById("admin-dashboard-panel");
  const adminTabBtns = document.querySelectorAll(".admin-tab-btn");
  const adminPanes = document.querySelectorAll(".admin-tab-pane");
  const adminSearchInput = document.getElementById("admin-member-search");
  const adminChangePassForm = document.getElementById("admin-change-pass-form");
  const adminPassFeedback = document.getElementById("admin-pass-feedback");

  function switchAdminTab(tabKey) {
    activeAdminTab = tabKey || "members";
    adminTabBtns.forEach((b) => {
      const act = b.dataset.adminTab === activeAdminTab;
      b.classList.toggle("active", act);
      b.setAttribute("aria-selected", act ? "true" : "false");
    });
    adminPanes.forEach((p) => {
      p.classList.toggle("hidden", p.dataset.adminPane !== activeAdminTab);
    });
    if (activeAdminTab === "members") renderAdminMembersTab();
    if (activeAdminTab === "moderation") renderAdminModerationTab();
  }

  adminTabBtns.forEach((b) => b.addEventListener("click", () => switchAdminTab(b.dataset.adminTab)));
  if (adminSearchInput) adminSearchInput.addEventListener("input", () => renderAdminMembersTab());

  async function renderAdminMembersTab() {
    const listEl = document.getElementById("admin-members-list");
    const statsEl = document.getElementById("admin-stats-grid");
    if (!listEl || !statsEl) return;

    await adminSeedReady;
    let accounts = loadAccounts();

    // Hợp nhất tài khoản từ Supabase Cloud nếu đã kết nối
    if (window.phuotCloud && window.phuotCloud.isConfigured()) {
      const cloudList = await window.phuotCloud.fetchAllAccounts();
      if (Array.isArray(cloudList) && cloudList.length > 0) {
        const mapById = new Map(accounts.map((a) => [a.id, a]));
        cloudList.forEach((c) => mapById.set(c.id, { ...(mapById.get(c.id) || {}), ...c }));
        accounts = Array.from(mapById.values());
        saveAccounts(accounts);
      }
    }

    const activeCount = accounts.filter((a) => a.status !== "locked").length;
    const lockedCount = accounts.filter((a) => a.status === "locked").length;
    const customReviewsCount = window.phuotDB ? window.phuotDB.getAllCustomReviews().length : 0;
    const customChatCount = window.phuotDB ? window.phuotDB.getAllCustomChatMessages().length : 0;

    statsEl.innerHTML = `
      <div class="admin-stat-tile"><strong>${accounts.length}</strong><small>Tổng tài khoản</small></div>
      <div class="admin-stat-tile"><strong>${activeCount}</strong><small>Đang hoạt động</small></div>
      <div class="admin-stat-tile"><strong>${lockedCount}</strong><small>Tạm khóa</small></div>
      <div class="admin-stat-tile"><strong>${customReviewsCount + customChatCount}</strong><small>Bài viết mới</small></div>
    `;

    const kw = (adminSearchInput?.value.trim() || "").toLowerCase();
    const filtered = accounts.filter((a) => {
      if (!kw) return true;
      return (
        (a.name || "").toLowerCase().includes(kw) ||
        (a.username || "").toLowerCase().includes(kw) ||
        (a.city || "").toLowerCase().includes(kw)
      );
    });

    listEl.innerHTML = "";
    if (filtered.length === 0) {
      listEl.innerHTML = `<p class="admin-empty-note">Không tìm thấy tài khoản nào khớp từ khóa.</p>`;
      return;
    }

    filtered.forEach((acc) => {
      const isRootAdmin = acc.role === "admin";
      const isLocked = acc.status === "locked";
      const dateStr = acc.createdAt ? new Date(acc.createdAt).toLocaleDateString("vi-VN") : "—";
      const row = document.createElement("div");
      row.className = "admin-member-row";
      row.innerHTML = `
        <div class="admin-member-info">
          <div class="admin-member-title">
            <strong>${esc(acc.name)}</strong>
            <span class="admin-username-tag">@${esc(acc.username)}</span>
            <span class="admin-role-badge ${isRootAdmin ? "is-admin" : "is-member"}">${isRootAdmin ? "ADMIN" : "Thành viên"}</span>
            <span class="admin-status-pill ${isLocked ? "is-locked" : "is-active"}">${isLocked ? "Đã khóa" : "Hoạt động"}</span>
          </div>
          <small>${esc(acc.city)} · ${esc(acc.vehicle)} · ${(acc.conqueredRoutes || []).length} cung đã đi · Tham gia ${dateStr}</small>
        </div>
        <div class="admin-member-actions">
          ${
            isRootAdmin
              ? `<span class="admin-protected-tag">Tài khoản gốc</span>`
              : `
                <button type="button" class="admin-action-btn" data-action="toggle-lock" data-id="${esc(acc.id)}">${isLocked ? "Mở khóa" : "Tạm khóa"}</button>
                <button type="button" class="admin-action-btn danger" data-action="delete" data-id="${esc(acc.id)}">Xóa</button>
              `
          }
        </div>
      `;

      const lockBtn = row.querySelector('[data-action="toggle-lock"]');
      if (lockBtn) {
        lockBtn.addEventListener("click", () => {
          const all = loadAccounts();
          const target = all.find((x) => x.id === acc.id);
          if (!target || target.role === "admin") return;
          target.status = target.status === "locked" ? "active" : "locked";
          saveAccounts(all);
          if (window.phuotCloud && window.phuotCloud.isConfigured()) {
            window.phuotCloud.upsertAccount(target);
          }
          renderAdminMembersTab();
          showToast(target.status === "locked" ? `Đã tạm khóa tài khoản @${target.username}.` : `Đã mở khóa tài khoản @${target.username}.`);
        });
      }

      const delBtn = row.querySelector('[data-action="delete"]');
      if (delBtn) {
        delBtn.addEventListener("click", () => {
          const all = loadAccounts().filter((x) => x.id !== acc.id || x.role === "admin");
          saveAccounts(all);
          if (window.phuotCloud && window.phuotCloud.isConfigured()) {
            window.phuotCloud.deleteAccountById(acc.id);
          }
          renderAdminMembersTab();
          showToast(`Đã xóa tài khoản @${acc.username}.`);
        });
      }

      listEl.appendChild(row);
    });
  }

  function renderAdminModerationTab() {
    const modEl = document.getElementById("admin-moderation-list");
    if (!modEl || !window.phuotDB) return;

    const reviews = window.phuotDB.getAllCustomReviews();
    const chats = window.phuotDB.getAllCustomChatMessages();
    modEl.innerHTML = "";

    if (reviews.length === 0 && chats.length === 0) {
      modEl.innerHTML = `<p class="admin-empty-note">Chưa có bài đánh giá hoặc tin nhắn cộng đồng mới nào cần kiểm duyệt.</p>`;
      return;
    }

    reviews.forEach((rev) => {
      const routeObj = ROUTES_DATA.find((r) => r.id === rev.routeId);
      const card = document.createElement("div");
      card.className = "admin-mod-card";
      card.innerHTML = `
        <div class="admin-mod-body">
          <div class="admin-member-title">
            <span class="admin-role-badge is-member">Đánh giá cung</span>
            <strong>${esc(rev.author)}</strong>
            <small>tại ${esc(routeObj ? routeObj.title.split("—")[0].trim() : rev.routeId)}</small>
          </div>
          <p>${esc(rev.note)}</p>
        </div>
        <button type="button" class="admin-action-btn danger">Xóa</button>
      `;
      card.querySelector("button").addEventListener("click", () => {
        window.phuotDB.deleteReviewById(rev.routeId, rev.id);
        renderAdminModerationTab();
        if (typeof onModerationChanged === "function") onModerationChanged();
        showToast("Đã gỡ bỏ bài đánh giá vi phạm.");
      });
      modEl.appendChild(card);
    });

    chats.forEach((msg) => {
      const card = document.createElement("div");
      card.className = "admin-mod-card";
      card.innerHTML = `
        <div class="admin-mod-body">
          <div class="admin-member-title">
            <span class="admin-role-badge is-admin">Kênh Chat</span>
            <strong>${esc(msg.author)}</strong>
            <small>Kênh: ${esc(msg.channelId)}</small>
          </div>
          <p>${esc(msg.text)}</p>
        </div>
        <button type="button" class="admin-action-btn danger">Xóa</button>
      `;
      card.querySelector("button").addEventListener("click", () => {
        window.phuotDB.deleteChatMessageById(msg.channelId, msg.id);
        renderAdminModerationTab();
        if (typeof onModerationChanged === "function") onModerationChanged();
        showToast("Đã gỡ bỏ tin nhắn trên Kênh Chat.");
      });
      modEl.appendChild(card);
    });
  }

  // Đổi mật khẩu Admin an toàn ngay trong Bảng Bảo mật
  if (adminChangePassForm) {
    adminChangePassForm.addEventListener("submit", async (e) => {
      e.preventDefault();
      await adminSeedReady;
      const curPass = document.getElementById("admin-cur-pass")?.value || "";
      const newPass = document.getElementById("admin-new-pass")?.value || "";
      const newPass2 = document.getElementById("admin-new-pass2")?.value || "";

      if (newPass.length < 8) {
        if (adminPassFeedback) adminPassFeedback.textContent = "Mật khẩu Admin mới nên có ít nhất 8 ký tự.";
        return;
      }
      if (newPass !== newPass2) {
        if (adminPassFeedback) adminPassFeedback.textContent = "Mật khẩu mới nhập lại chưa khớp.";
        return;
      }

      const accounts = loadAccounts();
      const adm = accounts.find((a) => a.role === "admin");
      if (!adm) return;

      const curHash = await hashPassword(curPass, adm.salt);
      if (curHash !== adm.passwordHash) {
        if (adminPassFeedback) adminPassFeedback.textContent = "Mật khẩu Admin hiện tại chưa đúng.";
        return;
      }

      const newSalt = "adm_" + Date.now().toString(36) + "_" + Math.random().toString(36).slice(2, 7);
      adm.salt = newSalt;
      adm.passwordHash = await hashPassword(newPass, newSalt);
      saveAccounts(accounts);
      if (window.phuotCloud && window.phuotCloud.isConfigured()) {
        window.phuotCloud.upsertAccount(adm);
      }

      adminChangePassForm.reset();
      if (adminPassFeedback) adminPassFeedback.textContent = "Đã cập nhật mật khẩu Quản trị viên thành công.";
      showToast("Đã đổi mật khẩu Quản trị viên thành công!");
    });
  }

  // Vẽ lại Canvas CAPTCHA khi đổi Sáng / Đêm
  const themeObserver = new MutationObserver(() => {
    if (captchaCanvas) drawCanvasCaptcha(false);
  });
  themeObserver.observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme"] });

  function syncAuthVisibility(user) {
    const isLoggedIn = Boolean(user);
    const isAdmin = Boolean(user && user.role === "admin");

    if (authSectionWrap) authSectionWrap.classList.toggle("hidden", isLoggedIn);
    if (loggedInWrap) loggedInWrap.classList.toggle("hidden", !isLoggedIn);
    if (passportDialogEl) passportDialogEl.classList.toggle("is-auth-split", !isLoggedIn);
    if (adminPanelEl) {
      adminPanelEl.classList.toggle("hidden", !isAdmin);
      if (isAdmin) {
        renderAdminMembersTab();
        if (activeAdminTab === "moderation") renderAdminModerationTab();
      }
    }
    if (!isLoggedIn) {
      drawCanvasCaptcha(!currentCaptchaCode);
    }
  }

  async function changeMemberPassword(userId, curPass, newPass) {
    await adminSeedReady;
    if (!userId || !curPass || !newPass) {
      return { ok: false, error: "Vui lòng nhập đầy đủ mật khẩu hiện tại và mật khẩu mới." };
    }
    const accounts = loadAccounts();
    const acc = accounts.find((a) => a.id === userId);
    if (!acc) {
      return { ok: false, error: "Không tìm thấy hồ sơ tài khoản cục bộ để đổi mật khẩu." };
    }
    const minLen = acc.role === "admin" ? 8 : 6;
    if (newPass.length < minLen) {
      return { ok: false, error: `Mật khẩu mới cần tối thiểu ${minLen} ký tự.` };
    }
    const curHash = await hashPassword(curPass, acc.salt);
    if (curHash !== acc.passwordHash) {
      return { ok: false, error: "Mật khẩu hiện tại chưa chính xác." };
    }
    const newSalt = "usr_" + Date.now().toString(36) + "_" + Math.random().toString(36).slice(2, 8);
    acc.salt = newSalt;
    acc.passwordHash = await hashPassword(newPass, newSalt);
    acc.updatedAt = new Date().toISOString();
    saveAccounts(accounts);
    if (window.phuotCloud && window.phuotCloud.isConfigured()) {
      window.phuotCloud.upsertAccount(acc);
    }
    return { ok: true };
  }

  drawCanvasCaptcha(true);
  resetSliderCaptcha();

  return {
    syncAuthVisibility,
    syncConqueredToAccount,
    changeMemberPassword,
    resetAllCaptchas,
    switchAuthTab,
    renderAdminMembersTab
  };
};
