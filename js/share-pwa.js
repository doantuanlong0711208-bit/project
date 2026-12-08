/**
 * ============================================================================
 * DỌC MIỀN ĐẤT NƯỚC — MÔ-ĐUN ĐỘC LẬP: CHIA SẺ QR, CÀI APP PWA, OFFLINE & CLOUD SYNC
 * (Tách gọn từ app.js để kiến trúc mã nguồn rõ ràng, dễ bảo trì về lâu dài)
 * ============================================================================
 */
window.initPhuotSharePwaAndCloud = function initPhuotSharePwaAndCloud(ctx) {
  const {
    ROUTES_DATA,
    getActiveRoute,
    getCurrentWaypoints,
    getSelectedVehicleModel,
    getSelectedVehicle,
    setSelectedVehicleState,
    getCostSplitMode,
    setCostSplitMode,
    getInputs,
    openRouteModal,
    refreshActiveRouteViews,
    showToast
  } = ctx;

  // -------------------------------------------------------------------------
  // 1. GỌN BUỒNG LÁI ACCORDION (MỞ TẤT CẢ / THU GỌN)
  // -------------------------------------------------------------------------
  const btnToggleAllAcc = document.getElementById("btn-toggle-all-acc");
  if (btnToggleAllAcc) {
    btnToggleAllAcc.addEventListener("click", () => {
      const accs = document.querySelectorAll("details.cockpit-acc");
      const shouldOpen = btnToggleAllAcc.dataset.expanded !== "true";
      accs.forEach((d) => {
        d.open = shouldOpen;
      });
      btnToggleAllAcc.dataset.expanded = shouldOpen ? "true" : "false";
      btnToggleAllAcc.textContent = shouldOpen ? "⤡ Thu gọn bớt" : "⤢ Mở tất cả";
    });
  }

  // -------------------------------------------------------------------------
  // 2. LINK MỜI ĐOÀN, MÃ ĐỒNG BỘ NHANH (DM-...) & MÃ QR (ZERO-BACKEND)
  // -------------------------------------------------------------------------
  const shareTripModal = document.getElementById("share-trip-modal");
  const shareTripBackdrop = document.getElementById("share-trip-backdrop");
  const shareTripClose = document.getElementById("share-trip-close");
  const btnShareTripModal = document.getElementById("btn-share-trip-modal");
  const btnPocketShareQr = document.getElementById("btn-pocket-share-qr");
  const shareExportSection = document.getElementById("share-export-section");
  const shareTripSummary = document.getElementById("share-trip-summary");
  const shareQrFrame = document.getElementById("share-qr-frame");
  const shareQrCaption = document.getElementById("share-qr-caption");
  const shareLinkInput = document.getElementById("share-link-input");
  const shareCodeInput = document.getElementById("share-code-input");
  const shareLocalHint = document.getElementById("share-local-hint");
  const shareImportInput = document.getElementById("share-import-input");
  const btnCopyShareLink = document.getElementById("btn-copy-share-link");
  const btnCopyShareCode = document.getElementById("btn-copy-share-code");
  const btnCopyZaloInvite = document.getElementById("btn-copy-zalo-invite");
  const btnApplyShareCode = document.getElementById("btn-apply-share-code");

  function copyTextSafely(text) {
    if (!text) return;
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).catch(() => {
        const ta = document.createElement("textarea");
        ta.value = text;
        ta.style.position = "fixed";
        ta.style.opacity = "0";
        document.body.appendChild(ta);
        ta.select();
        try { document.execCommand("copy"); } catch {}
        ta.remove();
      });
    } else {
      const ta = document.createElement("textarea");
      ta.value = text;
      ta.style.position = "fixed";
      ta.style.opacity = "0";
      document.body.appendChild(ta);
      ta.select();
      try { document.execCommand("copy"); } catch {}
      ta.remove();
    }
  }

  function encodeTripShareCode() {
    const activeRoute = getActiveRoute();
    if (!activeRoute) return null;
    const { inputDays, inputPeople, pacingStartInput, pacingSpeedSelect, homeCitySelect } = getInputs();
    const currentWaypoints = getCurrentWaypoints();

    const payload = {
      r: activeRoute.id,
      d: Math.max(1, parseInt(inputDays?.value, 10) || activeRoute.defaultDays || 2),
      p: Math.max(1, parseInt(inputPeople?.value, 10) || 1),
      v: getSelectedVehicleModel() || "underbone",
      t: pacingStartInput?.value || "05:30",
      m: pacingSpeedSelect?.value || "standard",
      s: getCostSplitMode() || "equal",
      h: homeCitySelect?.value || "none"
    };

    if (
      Array.isArray(currentWaypoints) &&
      Array.isArray(activeRoute.waypoints) &&
      currentWaypoints.length === activeRoute.waypoints.length
    ) {
      const orderIdx = currentWaypoints.map((wp) =>
        activeRoute.waypoints.findIndex((orig) => orig.name === wp.name && orig.lat === wp.lat)
      );
      const isCustomized = orderIdx.some((idx, pos) => idx !== pos) && orderIdx.every((idx) => idx >= 0);
      if (isCustomized) payload.o = orderIdx;
    }

    const bytes = new TextEncoder().encode(JSON.stringify(payload));
    let binStr = "";
    bytes.forEach((b) => {
      binStr += String.fromCharCode(b);
    });
    const b64Url = btoa(binStr).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
    return `DM-${b64Url}`;
  }

  function decodeTripShareCode(rawInput) {
    if (!rawInput || typeof rawInput !== "string") return null;
    let token = rawInput.trim();
    const hashMatch = token.match(/#trip=([A-Za-z0-9_-]+)/);
    if (hashMatch) token = hashMatch[1];
    const dmMatch = token.match(/DM-([A-Za-z0-9_-]+)/);
    if (dmMatch) token = dmMatch[1];
    else token = token.replace(/^DM-/, "");

    try {
      const b64 = token.replace(/-/g, "+").replace(/_/g, "/");
      const padded = b64 + "===".slice((b64.length + 3) % 4);
      const binStr = atob(padded);
      const bytes = Uint8Array.from(binStr, (ch) => ch.charCodeAt(0));
      const parsed = JSON.parse(new TextDecoder().decode(bytes));
      if (!parsed || !parsed.r) return null;
      return parsed;
    } catch {
      return null;
    }
  }

  function applySharedTripPayload(payload, showFeedback = true) {
    if (!payload || !payload.r) return false;
    const foundRoute = ROUTES_DATA.find((r) => r.id === payload.r);
    if (!foundRoute) {
      if (showFeedback) showToast("⚠️ Không tìm thấy cung đường tương ứng trong mã đồng bộ!");
      return false;
    }

    let restoredWps = null;
    if (
      Array.isArray(payload.o) &&
      payload.o.length === foundRoute.waypoints.length &&
      payload.o.every((i) => Number.isInteger(i) && i >= 0 && i < foundRoute.waypoints.length)
    ) {
      restoredWps = payload.o.map((i) => foundRoute.waypoints[i]);
    }

    if (payload.v && ["underbone", "manual", "scooter", "sedan", "suv"].includes(payload.v)) {
      setSelectedVehicleState(payload.v, ["sedan", "suv"].includes(payload.v) ? "car" : "motorbike");
    }
    if (payload.s && ["equal", "xe-om"].includes(payload.s)) {
      setCostSplitMode(payload.s);
    }

    const { inputDays, inputPeople, pacingStartInput, pacingSpeedSelect, homeCitySelect } = getInputs();
    if (pacingStartInput && payload.t) pacingStartInput.value = payload.t;
    if (pacingSpeedSelect && payload.m) pacingSpeedSelect.value = payload.m;
    if (homeCitySelect && payload.h) homeCitySelect.value = payload.h;

    openRouteModal(foundRoute, restoredWps);

    if (inputDays && payload.d) inputDays.value = Math.max(1, Math.min(30, parseInt(payload.d, 10) || foundRoute.defaultDays));
    if (inputPeople && payload.p) inputPeople.value = Math.max(1, Math.min(20, parseInt(payload.p, 10) || 1));

    refreshActiveRouteViews();

    if (showFeedback) {
      const daysVal = inputDays ? inputDays.value : foundRoute.defaultDays;
      const peopleVal = inputPeople ? inputPeople.value : 1;
      showToast(`🔗 Đã đồng bộ lịch trình đoàn: ${foundRoute.title} (${daysVal}N · ${peopleVal} người)!`);
    }
    return true;
  }

  function closeShareTripModal() {
    if (!shareTripModal) return;
    shareTripModal.classList.add("hidden");
    shareTripModal.setAttribute("aria-hidden", "true");
  }

  function openShareTripModal(focusImportOnly = false) {
    if (!shareTripModal) return;
    const activeRoute = getActiveRoute();
    const { inputDays, inputPeople, pacingStartInput } = getInputs();
    const hasRoute = Boolean(activeRoute) && !focusImportOnly;
    if (shareExportSection) shareExportSection.classList.toggle("hidden", !hasRoute);

    if (hasRoute) {
      const code = encodeTripShareCode();
      const baseUrl = window.location.href.split("#")[0];
      const fullShareUrl = `${baseUrl}#trip=${code}`;
      const daysVal = inputDays ? inputDays.value : activeRoute.defaultDays;
      const peopleVal = inputPeople ? inputPeople.value : 1;
      const depTime = pacingStartInput ? pacingStartInput.value : "05:30";
      const vehInfo = window.phuotService
        ? window.phuotService.evaluateVehicleReadiness(activeRoute, getSelectedVehicleModel())
        : null;
      const isFileProto = window.location.protocol === "file:";

      if (shareTripSummary) {
        shareTripSummary.textContent = `📍 ${activeRoute.title} · ${daysVal}N${Math.max(1, daysVal - 1)}Đ · ${peopleVal} người · ${
          vehInfo ? vehInfo.shortName : getSelectedVehicle()
        } · Xuất phát ${depTime}`;
      }
      if (shareLinkInput) shareLinkInput.value = fullShareUrl;
      if (shareCodeInput) shareCodeInput.value = code;
      if (shareLocalHint) shareLocalHint.classList.toggle("hidden", !isFileProto);

      if (shareQrFrame) {
        if (typeof window.qrcode === "function") {
          try {
            const qr = window.qrcode(0, "M");
            qr.addData(isFileProto ? code : fullShareUrl);
            qr.make();
            shareQrFrame.innerHTML = qr.createSvgTag({ scalable: true, margin: 0 });
            if (shareQrCaption) {
              shareQrCaption.textContent = isFileProto
                ? "Mã QR chứa Mã Đồng Bộ Nhanh (quét hoặc Copy mã bên phải)"
                : "Quét bằng camera điện thoại để mở ngay lịch trình này";
            }
          } catch {
            shareQrFrame.innerHTML = `<span style="font-size:0.75rem;color:#37493E;text-align:center;">Dùng nút Copy Link hoặc Mã Đồng Bộ bên cạnh</span>`;
          }
        } else {
          shareQrFrame.innerHTML = `<span style="font-size:0.75rem;color:#37493E;text-align:center;">📴 Đang offline — hãy dùng nút Copy Mã Đồng Bộ bên phải!</span>`;
        }
      }
    } else if (shareTripSummary) {
      shareTripSummary.textContent = "Dán Link (#trip=...) hoặc Mã Đồng Bộ (DM-...) nhận từ bạn bè để mở đúng lịch trình đã thiết lập.";
    }

    shareTripModal.classList.remove("hidden");
    shareTripModal.setAttribute("aria-hidden", "false");
    if (focusImportOnly && shareImportInput) {
      setTimeout(() => shareImportInput.focus(), 60);
    }
  }

  if (btnShareTripModal) btnShareTripModal.addEventListener("click", () => openShareTripModal(false));
  if (btnPocketShareQr) {
    btnPocketShareQr.addEventListener("click", () => {
      const pm = document.getElementById("pocket-card-modal");
      if (pm) {
        pm.classList.add("hidden");
        pm.setAttribute("aria-hidden", "true");
      }
      openShareTripModal(false);
    });
  }
  if (shareTripClose) shareTripClose.addEventListener("click", closeShareTripModal);
  if (shareTripBackdrop) shareTripBackdrop.addEventListener("click", closeShareTripModal);

  if (btnCopyShareLink && shareLinkInput) {
    btnCopyShareLink.addEventListener("click", () => {
      copyTextSafely(shareLinkInput.value);
      showToast("🔗 Đã sao chép Link hành trình! Gửi cho đoàn mở là khớp 100%.");
    });
  }
  if (btnCopyShareCode && shareCodeInput) {
    btnCopyShareCode.addEventListener("click", () => {
      copyTextSafely(shareCodeInput.value);
      showToast("🔑 Đã sao chép Mã Đồng Bộ Nhanh (DM-...)!");
    });
  }
  if (btnCopyZaloInvite && shareLinkInput && shareCodeInput) {
    btnCopyZaloInvite.addEventListener("click", () => {
      const activeRoute = getActiveRoute();
      if (!activeRoute) return;
      const { inputDays, inputPeople, pacingStartInput } = getInputs();
      const daysVal = inputDays ? inputDays.value : activeRoute.defaultDays;
      const peopleVal = inputPeople ? inputPeople.value : 1;
      const depTime = pacingStartInput ? pacingStartInput.value : "05:30";
      const msg = [
        `🏍️ KÈO PHƯỢT: ${activeRoute.title.toUpperCase()}`,
        `🗓️ Lịch trình: ${daysVal}N${Math.max(1, daysVal - 1)}Đ · 👥 ${peopleVal} người · 🕒 Xuất phát ${depTime}`,
        `🛣️ Chặng: ${getCurrentWaypoints().map((w) => w.name).join(" ➔ ")}`,
        `🔗 Mở lịch trình trực tiếp: ${shareLinkInput.value}`,
        `🔑 Mã đồng bộ nhanh: ${shareCodeInput.value}`
      ].join("\n");
      copyTextSafely(msg);
      showToast("💬 Đã copy lời mời đoàn kèm Link & Mã đồng bộ — Dán vào Zalo ngay!");
    });
  }
  if (btnApplyShareCode && shareImportInput) {
    const handleImportTrip = () => {
      const payload = decodeTripShareCode(shareImportInput.value);
      if (!payload) {
        showToast("⚠️ Mã hoặc Link chưa hợp lệ — hãy dán đúng mã bắt đầu bằng DM-... hoặc #trip=...");
        return;
      }
      closeShareTripModal();
      shareImportInput.value = "";
      applySharedTripPayload(payload, true);
    };
    btnApplyShareCode.addEventListener("click", handleImportTrip);
    shareImportInput.addEventListener("keydown", (e) => {
      if (e.key === "Enter") {
        e.preventDefault();
        handleImportTrip();
      }
    });
  }

  function checkAndOpenTripFromUrlHash() {
    if (!window.location.hash || !window.location.hash.includes("trip=")) return;
    const payload = decodeTripShareCode(window.location.hash);
    if (payload) applySharedTripPayload(payload, true);
  }
  window.addEventListener("hashchange", checkAndOpenTripFromUrlHash);

  // -------------------------------------------------------------------------
  // 3. CÀI APP PWA 1 CHẠM & DẢI BÁO NGOẠI TUYẾN 4G
  // -------------------------------------------------------------------------
  let deferredInstallPrompt = null;
  const btnInstallPwaNav = document.getElementById("btn-install-pwa-nav");
  const btnInstallPwaFooter = document.getElementById("btn-install-pwa-footer");
  const pwaInstallModal = document.getElementById("pwa-install-modal");
  const pwaInstallBackdrop = document.getElementById("pwa-install-backdrop");
  const pwaInstallClose = document.getElementById("pwa-install-close");
  const offlineSurvivalBanner = document.getElementById("offline-survival-banner");

  function closePwaInstallModal() {
    if (!pwaInstallModal) return;
    pwaInstallModal.classList.add("hidden");
    pwaInstallModal.setAttribute("aria-hidden", "true");
  }

  function openPwaInstallModal() {
    if (!pwaInstallModal) return;
    pwaInstallModal.classList.remove("hidden");
    pwaInstallModal.setAttribute("aria-hidden", "false");
  }

  async function triggerPwaInstallFlow() {
    const isStandalone =
      (window.matchMedia && window.matchMedia("(display-mode: standalone)").matches) ||
      window.navigator.standalone === true;
    if (isStandalone) {
      showToast("✅ Bạn đang mở bản App Dọc Miền Đất Nước ngay trên màn hình chính!");
      return;
    }

    if (deferredInstallPrompt) {
      try {
        deferredInstallPrompt.prompt();
        const choice = await deferredInstallPrompt.userChoice;
        if (choice && choice.outcome === "accepted") {
          showToast("🎉 Đang cài App Dọc Miền Đất Nước về màn hình chính!");
          if (btnInstallPwaNav) btnInstallPwaNav.classList.add("hidden");
        }
        deferredInstallPrompt = null;
      } catch {
        openPwaInstallModal();
      }
    } else {
      openPwaInstallModal();
    }
  }

  window.addEventListener("beforeinstallprompt", (e) => {
    e.preventDefault();
    deferredInstallPrompt = e;
    if (btnInstallPwaNav) btnInstallPwaNav.classList.remove("hidden");
  });

  window.addEventListener("appinstalled", () => {
    deferredInstallPrompt = null;
    if (btnInstallPwaNav) btnInstallPwaNav.classList.add("hidden");
    showToast("📲 Đã cài đặt App Dọc Miền Đất Nước thành công!");
  });

  if (btnInstallPwaNav) btnInstallPwaNav.addEventListener("click", triggerPwaInstallFlow);
  if (btnInstallPwaFooter) btnInstallPwaFooter.addEventListener("click", triggerPwaInstallFlow);
  if (pwaInstallClose) pwaInstallClose.addEventListener("click", closePwaInstallModal);
  if (pwaInstallBackdrop) pwaInstallBackdrop.addEventListener("click", closePwaInstallModal);

  function syncOfflineSurvivalBanner(notifyOnline = false) {
    if (!offlineSurvivalBanner) return;
    const isOffline = navigator.onLine === false;
    offlineSurvivalBanner.classList.toggle("hidden", !isOffline);
    if (!isOffline && notifyOnline) {
      showToast("📶 Đã có lại sóng mạng — Thời tiết & Bản đồ trực tuyến sẵn sàng!");
    }
    syncCloudStatusUI();
  }

  window.addEventListener("offline", () => {
    syncOfflineSurvivalBanner(false);
    showToast("📴 Đã chuyển Chế độ Ngoại tuyến — Sổ tay, Bình xăng & Mặt Trời vẫn hoạt động!");
  });
  window.addEventListener("online", () => syncOfflineSurvivalBanner(true));

  // -------------------------------------------------------------------------
  // 4. BẢNG CẤU HÌNH KẾT NỐI ĐÁM MÂY SUPABASE (TRONG HỘ CHIẾU PHƯỢT THỦ)
  // -------------------------------------------------------------------------
  const cloudStatusBadge = document.getElementById("cloud-sync-status-badge");
  const cloudUrlInput = document.getElementById("cloud-supabase-url");
  const cloudKeyInput = document.getElementById("cloud-supabase-key");
  const btnSaveCloud = document.getElementById("btn-save-cloud-config");
  const btnClearCloud = document.getElementById("btn-clear-cloud-config");
  const cloudFeedbackEl = document.getElementById("cloud-sync-feedback");

  function syncCloudStatusUI() {
    if (!window.phuotCloud) return;
    const status = window.phuotCloud.getStatusSummary();
    if (cloudStatusBadge) {
      cloudStatusBadge.textContent = status.label;
      cloudStatusBadge.classList.toggle("is-connected", status.connected);
    }
    if (cloudUrlInput && !cloudUrlInput.value && window.phuotCloud.config.url) {
      cloudUrlInput.value = window.phuotCloud.config.url;
    }
    if (cloudKeyInput && !cloudKeyInput.value && window.phuotCloud.config.anonKey) {
      cloudKeyInput.value = window.phuotCloud.config.anonKey;
    }
  }

  if (btnSaveCloud && cloudUrlInput && cloudKeyInput) {
    btnSaveCloud.addEventListener("click", async () => {
      if (!window.phuotCloud) return;
      const urlVal = cloudUrlInput.value.trim();
      const keyVal = cloudKeyInput.value.trim();
      if (!urlVal || !keyVal) {
        showToast("⚠️ Vui lòng dán cả Supabase Project URL và Anon Public Key!");
        return;
      }
      window.phuotCloud.saveConfig(urlVal, keyVal);
      if (cloudFeedbackEl) cloudFeedbackEl.textContent = "⏳ Đang kiểm tra kết nối Supabase...";
      const res = await window.phuotCloud.testConnection();
      if (cloudFeedbackEl) cloudFeedbackEl.textContent = (res.ok ? "✅ " : "⚠️ ") + res.message;
      syncCloudStatusUI();
      if (res.ok) {
        const curUser = window.phuotDB ? window.phuotDB.getCurrentUser() : null;
        if (curUser) window.phuotCloud.syncPassport(curUser);
        showToast("☁️ Đã kết nối Supabase Cloud — Cộng đồng & Hộ chiếu đã đồng bộ!");
      }
    });
  }

  if (btnClearCloud) {
    btnClearCloud.addEventListener("click", () => {
      if (!window.phuotCloud) return;
      window.phuotCloud.clearConfig();
      if (cloudUrlInput) cloudUrlInput.value = "";
      if (cloudKeyInput) cloudKeyInput.value = "";
      if (cloudFeedbackEl) cloudFeedbackEl.textContent = "💾 Đã chuyển về chế độ lưu cục bộ (LocalStorage).";
      syncCloudStatusUI();
      showToast("💾 Đã ngắt kết nối đám mây — tiếp tục lưu dữ liệu cục bộ.");
    });
  }

  syncOfflineSurvivalBanner(false);
  syncCloudStatusUI();
  setTimeout(checkAndOpenTripFromUrlHash, 350);

  return {
    openShareTripModal,
    triggerPwaInstallFlow,
    syncCloudStatusUI
  };
};
