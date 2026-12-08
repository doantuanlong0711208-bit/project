/**
 * ============================================================================
 * DỌC MIỀN ĐẤT NƯỚC — MÔ-ĐUN TÍNH NĂNG NÂNG CAO:
 * 1) Ghép chuỗi "Hành Trình Xuyên Vùng" 2–4 cung trong Sổ tay + Vẽ tuyến trên Bản đồ Tổng
 * 2) Hộ Chiếu Thành Viên nâng cao: Tiến độ 4 miền, 6 Huy hiệu mở khóa & Xuất Ảnh Hộ Chiếu (.PNG)
 * 3) Quyền Admin mở rộng: Dải Cảnh báo đường đèo toàn trang, Tin ghim BQT & Xuất báo cáo CSV
 * ============================================================================
 */
window.initPhuotProFeatures = function initPhuotProFeatures(ctx) {
  const { ROUTES_DATA = [], showToast, openRouteModal, renderChatFeed } = ctx;
  const BROADCAST_KEY = "phuot_tier3_admin_broadcast_v1";
  const ACCOUNTS_KEY = "phuot_tier3_registered_accounts_v1";

  function esc(str) {
    return String(str ?? "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  // =========================================================================
  // PHẦN A: GHÉP CHUỖI "HÀNH TRÌNH XUYÊN VÙNG" TRONG SỔ TAY (MULTI-ROUTE CHAIN)
  // =========================================================================
  let selectedChainIds = ["ha-giang-loop", "dong-bac-cao-bang-ban-gioc"];

  const savedTabBtns = document.querySelectorAll(".saved-modal-tab");
  const savedTripsPane = document.getElementById("saved-trips-pane");
  const chainPlannerPane = document.getElementById("chain-planner-pane");
  const chainAddSelect = document.getElementById("chain-add-route-select");
  const btnChainAdd = document.getElementById("btn-chain-add-route");
  const chainSelectedListEl = document.getElementById("chain-selected-list");
  const chainSummaryBox = document.getElementById("chain-summary-box");
  const btnDrawChainMap = document.getElementById("btn-draw-chain-map");
  const btnCopyChainText = document.getElementById("btn-copy-chain-text");
  const btnClearChain = document.getElementById("btn-clear-chain");

  const CHAIN_PRESETS = {
    northeast: ["ha-giang-loop", "dong-bac-cao-bang-ban-gioc", "vong-cung-bien-gioi-binh-lieu"],
    coastal: ["deo-hai-van-hue-da-nang", "ven-bien-phu-yen-khanh-hoa", "ven-bien-binh-thuan-ninh-thuan", "deo-ngoan-muc-cau-dat-da-lat"],
    highlands: ["duong-truong-son-dong", "ho-ta-dung-dak-nong-bao-loc", "cung-duong-cuc-nam-tay-nam-bo"]
  };

  if (chainAddSelect && ROUTES_DATA.length > 0) {
    ROUTES_DATA.forEach((r) => {
      const opt = document.createElement("option");
      opt.value = r.id;
      opt.textContent = `[${r.region}] ${r.title.split("—")[0].trim()} (~${r.distanceKm}km · ${r.defaultDays}N)`;
      chainAddSelect.appendChild(opt);
    });
  }

  savedTabBtns.forEach((btn) => {
    btn.addEventListener("click", () => {
      const target = btn.dataset.savedTab;
      savedTabBtns.forEach((b) => {
        const act = b === btn;
        b.classList.toggle("active", act);
        b.setAttribute("aria-selected", act ? "true" : "false");
      });
      if (savedTripsPane) savedTripsPane.classList.toggle("hidden", target !== "saved");
      if (chainPlannerPane) chainPlannerPane.classList.toggle("hidden", target !== "chain");
      if (target === "chain") renderChainPlanner();
    });
  });

  document.querySelectorAll(".chain-preset-btn").forEach((btn) => {
    btn.addEventListener("click", () => {
      const key = btn.dataset.preset;
      if (CHAIN_PRESETS[key]) {
        selectedChainIds = [...CHAIN_PRESETS[key]];
        renderChainPlanner();
        showToast("🗺️ Đã nạp nhanh chuỗi hành trình gợi ý!");
      }
    });
  });

  if (btnChainAdd && chainAddSelect) {
    btnChainAdd.addEventListener("click", () => {
      const id = chainAddSelect.value;
      if (!id) return;
      if (selectedChainIds.includes(id)) {
        showToast("⚠️ Cung đường này đã có trong chuỗi hành trình!");
        return;
      }
      if (selectedChainIds.length >= 4) {
        showToast("⚠️ Mỗi chuỗi ghép tối đa 4 cung đường để giữ lịch trình hợp lý!");
        return;
      }
      selectedChainIds.push(id);
      renderChainPlanner();
    });
  }

  if (btnClearChain) {
    btnClearChain.addEventListener("click", () => {
      selectedChainIds = [];
      renderChainPlanner();
    });
  }

  function computeChainMetrics(routes) {
    let routeKm = 0;
    let transferKm = 0;
    let totalDays = 0;
    let totalCost = 0;
    const transfers = [];

    routes.forEach((r, idx) => {
      routeKm += r.distanceKm || 0;
      totalDays += r.defaultDays || 2;
      const nights = Math.max(0, (r.defaultDays || 2) - 1);
      const c = r.costConfig || { fuelPerKm: 600, foodPerDay: 260000, stayPerNight: 300000, buffer: 200000 };
      totalCost += (r.distanceKm || 0) * c.fuelPerKm + (r.defaultDays || 2) * c.foodPerDay + nights * c.stayPerNight + c.buffer;

      if (idx > 0 && window.phuotService) {
        const prev = routes[idx - 1];
        const prevEnd = prev.waypoints[prev.waypoints.length - 1];
        const curStart = r.waypoints[0];
        if (prevEnd && curStart) {
          const km = Math.round(
            window.phuotService.calculateHaversineKm(prevEnd.lat, prevEnd.lng, curStart.lat, curStart.lng) * 1.24
          );
          transferKm += km;
          transfers.push({ from: prevEnd.name, to: curStart.name, km });
        }
      }
    });

    // Cộng thêm chi phí xăng nối cung
    totalCost += transferKm * 650;
    return {
      routeKm,
      transferKm,
      grandKm: routeKm + transferKm,
      totalDays,
      totalCost: Math.round(totalCost / 10000) * 10000,
      transfers
    };
  }

  function renderChainPlanner() {
    if (!chainSelectedListEl || !chainSummaryBox) return;
    const routes = selectedChainIds
      .map((id) => ROUTES_DATA.find((r) => r.id === id))
      .filter(Boolean);

    // Đồng bộ nhanh từ Sổ tay nếu có lưu cung
    const savedQuickEl = document.getElementById("chain-from-saved-chips");
    if (savedQuickEl && window.phuotDB) {
      const saved = window.phuotDB.getSavedTrips();
      if (saved.length > 0) {
        savedQuickEl.classList.remove("hidden");
        savedQuickEl.innerHTML =
          `<small>Từ Sổ tay của bạn:</small>` +
          saved
            .map((t) => {
              const r = ROUTES_DATA.find((x) => x.id === t.routeId);
              if (!r) return "";
              const inChain = selectedChainIds.includes(r.id);
              return `<button type="button" class="chain-saved-chip ${inChain ? "active" : ""}" data-rid="${esc(r.id)}">${inChain ? "✓ " : "+ "}${esc(r.title.split("—")[0].trim())}</button>`;
            })
            .join("");
        savedQuickEl.querySelectorAll(".chain-saved-chip").forEach((chip) => {
          chip.addEventListener("click", () => {
            const rid = chip.dataset.rid;
            if (selectedChainIds.includes(rid)) {
              selectedChainIds = selectedChainIds.filter((x) => x !== rid);
            } else if (selectedChainIds.length < 4) {
              selectedChainIds.push(rid);
            } else {
              showToast("⚠️ Tối đa 4 cung mỗi chuỗi!");
            }
            renderChainPlanner();
          });
        });
      } else {
        savedQuickEl.classList.add("hidden");
      }
    }

    if (routes.length === 0) {
      chainSelectedListEl.innerHTML = `<p class="admin-empty-note">Chọn từ 2 đến 4 cung đường (hoặc bấm 1 chuỗi gợi ý bên trên) để ghép hành trình xuyên vùng.</p>`;
      chainSummaryBox.innerHTML = "";
      if (btnDrawChainMap) btnDrawChainMap.disabled = true;
      if (btnCopyChainText) btnCopyChainText.disabled = true;
      return;
    }

    const metrics = computeChainMetrics(routes);
    chainSelectedListEl.innerHTML = routes
      .map((r, idx) => {
        const trans = idx > 0 ? metrics.transfers[idx - 1] : null;
        return `
          ${
            trans
              ? `<div class="chain-transfer-connector">↳ Chặng nối tiếp: ${esc(trans.from)} → ${esc(trans.to)} <strong>(~${trans.km} km)</strong></div>`
              : ""
          }
          <div class="chain-route-item">
            <span class="chain-step-num">${idx + 1}</span>
            <div class="chain-route-meta">
              <strong>${esc(r.title)}</strong>
              <small>${esc(r.region)} · ~${r.distanceKm} km · ${r.defaultDays}N${Math.max(1, r.defaultDays - 1)}Đ</small>
            </div>
            <div class="chain-item-controls">
              ${idx > 0 ? `<button type="button" class="chain-move-btn" data-dir="-1" data-idx="${idx}" title="Đưa lên">↑</button>` : ""}
              ${idx < routes.length - 1 ? `<button type="button" class="chain-move-btn" data-dir="1" data-idx="${idx}" title="Đưa xuống">↓</button>` : ""}
              <button type="button" class="chain-remove-btn" data-id="${esc(r.id)}" title="Bỏ khỏi chuỗi">✕</button>
            </div>
          </div>
        `;
      })
      .join("");

    chainSelectedListEl.querySelectorAll(".chain-remove-btn").forEach((b) => {
      b.addEventListener("click", () => {
        selectedChainIds = selectedChainIds.filter((id) => id !== b.dataset.id);
        renderChainPlanner();
      });
    });
    chainSelectedListEl.querySelectorAll(".chain-move-btn").forEach((b) => {
      b.addEventListener("click", () => {
        const i = parseInt(b.dataset.idx, 10);
        const dir = parseInt(b.dataset.dir, 10);
        const j = i + dir;
        if (j >= 0 && j < selectedChainIds.length) {
          const tmp = selectedChainIds[i];
          selectedChainIds[i] = selectedChainIds[j];
          selectedChainIds[j] = tmp;
          renderChainPlanner();
        }
      });
    });

    chainSummaryBox.innerHTML = `
      <div class="chain-metrics-grid">
        <div class="chain-metric"><strong>${routes.length} cung</strong><small>Chuỗi liên vùng</small></div>
        <div class="chain-metric"><strong>~${metrics.grandKm.toLocaleString("vi-VN")} km</strong><small>Gồm ${metrics.transferKm} km nối cung</small></div>
        <div class="chain-metric"><strong>${metrics.totalDays}N${Math.max(1, metrics.totalDays - 1)}Đ</strong><small>Thời lượng đề xuất</small></div>
        <div class="chain-metric"><strong>~${metrics.totalCost.toLocaleString("vi-VN")}đ</strong><small>Dự trù / 1 người</small></div>
      </div>
    `;

    const ready = routes.length >= 2;
    if (btnDrawChainMap) btnDrawChainMap.disabled = !ready;
    if (btnCopyChainText) btnCopyChainText.disabled = !ready;
  }

  if (btnDrawChainMap) {
    btnDrawChainMap.addEventListener("click", () => {
      const routes = selectedChainIds
        .map((id) => ROUTES_DATA.find((r) => r.id === id))
        .filter(Boolean);
      if (routes.length < 2) return;
      const savedModal = document.getElementById("saved-trips-modal");
      if (savedModal) {
        savedModal.classList.add("hidden");
        savedModal.setAttribute("aria-hidden", "true");
      }
      document.getElementById("tier1-atlas")?.scrollIntoView({ behavior: "smooth" });
      if (typeof drawMasterChainTrail === "function") {
        setTimeout(() => drawMasterChainTrail(routes), 380);
      }
      showToast(`🗺️ Đã vẽ chuỗi ${routes.length} cung xuyên vùng lên Bản đồ Tổng Việt Nam!`);
    });
  }

  if (btnCopyChainText) {
    btnCopyChainText.addEventListener("click", () => {
      const routes = selectedChainIds
        .map((id) => ROUTES_DATA.find((r) => r.id === id))
        .filter(Boolean);
      if (routes.length < 2) return;
      const m = computeChainMetrics(routes);
      const text = [
        `🗺️ CHUỖI HÀNH TRÌNH XUYÊN VÙNG — DỌC MIỀN ĐẤT NƯỚC`,
        `⏱️ Thời lượng: ${m.totalDays}N${Math.max(1, m.totalDays - 1)}Đ · 🛣️ Tổng ~${m.grandKm.toLocaleString("vi-VN")} km (nối cung ${m.transferKm} km)`,
        `💰 Dự trù: ~${m.totalCost.toLocaleString("vi-VN")}đ / người`,
        `---`,
        ...routes.map((r, i) => `${i + 1}. ${r.title} (~${r.distanceKm}km · ${r.defaultDays}N)`)
      ].join("\n");
      navigator.clipboard?.writeText(text).catch(() => {});
      showToast("📋 Đã sao chép lịch trình chuỗi xuyên vùng gửi Zalo!");
    });
  }

  // =========================================================================
  // PHẦN B: HỘ CHIẾU NÂNG CAO — TIẾN ĐỘ 4 MIỀN, 6 HUY HIỆU & XUẤT ẢNH (.PNG)
  // =========================================================================
  function evaluatePassportAchievements(user) {
    const conqueredIds = new Set(user?.conqueredRoutes || []);
    const conqueredRoutes = ROUTES_DATA.filter((r) => conqueredIds.has(r.id));
    const totalKm = conqueredRoutes.reduce((s, r) => s + (r.distanceKm || 0), 0);

    const regions = ["Miền Bắc", "Miền Trung", "Tây Nguyên & Nam Bộ", "Bộ Sưu Tập Tứ Đại"];
    const regionStats = regions.map((reg) => {
      const allInReg = ROUTES_DATA.filter((r) => r.region === reg);
      const doneInReg = allInReg.filter((r) => conqueredIds.has(r.id));
      const pct = allInReg.length > 0 ? Math.round((doneInReg.length / allInReg.length) * 100) : 0;
      return { region: reg, done: doneInReg.length, total: allInReg.length, pct };
    });

    const poles = ["cuc-bac-lung-cu", "cuc-dong-mui-doi", "cuc-tay-a-pa-chai", "cuc-nam-mui-ca-mau"];
    const polesDone = poles.filter((id) => conqueredIds.has(id)).length;
    const northDone = regionStats[0].done;
    const centralDone = regionStats[1].done;
    const southDone = regionStats[2].done;

    const badges = [
      {
        id: "nw_pass",
        icon: "🏔️",
        title: "Chinh Phục Đỉnh Đèo",
        desc: "Đi Hà Giang hoặc Tứ Đại Đỉnh Đèo",
        unlocked: conqueredIds.has("ha-giang-loop") || conqueredIds.has("tu-dai-dinh-deo-tay-bac") || northDone >= 2
      },
      {
        id: "four_poles",
        icon: "🚩",
        title: "Tứ Đại Cực Tổ Quốc",
        desc: `Đã đặt chân ${polesDone}/4 Cực đất liền`,
        unlocked: polesDone === 4
      },
      {
        id: "coastal_rider",
        icon: "🌊",
        title: "Duyên Hải Xuyên Việt",
        desc: `Hoàn thành ${Math.min(2, centralDone)}/2 cung Miền Trung`,
        unlocked: centralDone >= 2
      },
      {
        id: "highland_soul",
        icon: "🌲",
        title: "Tay Lái Đại Ngàn",
        desc: `Hoàn thành ${Math.min(2, southDone)}/2 cung Tây Nguyên – Nam Bộ`,
        unlocked: southDone >= 2
      },
      {
        id: "km_1000",
        icon: "🛣️",
        title: "Cột Mốc 1.000 km",
        desc: `${totalKm.toLocaleString("vi-VN")} / 1.000 km`,
        unlocked: totalKm >= 1000
      },
      {
        id: "km_3000",
        icon: "👑",
        title: "Huyền Thoại 3.000 km",
        desc: `${totalKm.toLocaleString("vi-VN")} / 3.000 km`,
        unlocked: totalKm >= 3000
      }
    ];

    return { conqueredRoutes, totalKm, regionStats, badges, unlockedCount: badges.filter((b) => b.unlocked).length };
  }

  async function downloadPassportCertificatePng(user) {
    if (!user) return;
    const stats = evaluatePassportAchievements(user);
    const canvas = document.createElement("canvas");
    canvas.width = 1200;
    canvas.height = 680;
    const c = canvas.getContext("2d");
    if (!c) return;

    // Nền chứng nhận xanh rêu đậm sang trọng
    const bg = c.createLinearGradient(0, 0, 1200, 680);
    bg.addColorStop(0, "#0E2418");
    bg.addColorStop(0.55, "#143825");
    bg.addColorStop(1, "#0B1B12");
    c.fillStyle = bg;
    c.fillRect(0, 0, 1200, 680);

    // Khung viền kép vàng ánh kim
    c.strokeStyle = "rgba(251, 191, 36, 0.55)";
    c.lineWidth = 3;
    c.strokeRect(26, 26, 1148, 628);
    c.strokeStyle = "rgba(52, 211, 153, 0.25)";
    c.lineWidth = 1;
    c.strokeRect(38, 38, 1124, 604);

    // Header
    c.fillStyle = "#FDE68A";
    c.font = '700 18px "JetBrains Mono", monospace';
    c.fillText("VIETNAM OVERLAND PASSPORT  ·  DỌC MIỀN ĐẤT NƯỚC", 68, 86);

    c.fillStyle = "#34D399";
    c.font = '700 16px "Be Vietnam Pro", sans-serif';
    c.textAlign = "right";
    c.fillText(new Date().toLocaleDateString("vi-VN"), 1132, 86);
    c.textAlign = "left";

    // Vẽ Avatar tròn (ảnh tải lên hoặc vòng tròn monogram theo màu người dùng chọn)
    const avCx = 108;
    const avCy = 158;
    const avR = 40;
    const isCustomImg = typeof user.avatar === "string" && user.avatar.startsWith("data:image/");
    const themeMap = {
      "theme:emerald": ["#146338", "#0D9488"],
      "theme:ocean": ["#0369A1", "#06B6D4"],
      "theme:sunset": ["#B45309", "#F59E0B"],
      "theme:crimson": ["#B91C1C", "#EA580C"],
      "theme:indigo": ["#3730A3", "#7C3AED"]
    };
    const [g1, g2] =
      themeMap[user.avatar] || (user.role === "admin" ? ["#B45309", "#D97706"] : ["#146338", "#0D9488"]);

    let loadedImg = null;
    if (isCustomImg) {
      loadedImg = await new Promise((resolve) => {
        const img = new Image();
        img.onload = () => resolve(img);
        img.onerror = () => resolve(null);
        img.src = user.avatar;
      });
    }

    c.save();
    c.beginPath();
    c.arc(avCx, avCy, avR, 0, Math.PI * 2);
    c.closePath();
    c.clip();
    if (loadedImg) {
      c.drawImage(loadedImg, avCx - avR, avCy - avR, avR * 2, avR * 2);
    } else {
      const avGrad = c.createLinearGradient(avCx - avR, avCy - avR, avCx + avR, avCy + avR);
      avGrad.addColorStop(0, g1);
      avGrad.addColorStop(1, g2);
      c.fillStyle = avGrad;
      c.fillRect(avCx - avR, avCy - avR, avR * 2, avR * 2);
      const parts = String(user.name || "PT").trim().split(/\s+/).filter(Boolean);
      const initials =
        user.role === "admin"
          ? "AD"
          : parts.length >= 2
          ? `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase()
          : (parts[0] || "PT").slice(0, 2).toUpperCase();
      c.fillStyle = "#FFFFFF";
      c.font = '800 28px "Plus Jakarta Sans", sans-serif';
      c.textAlign = "center";
      c.textBaseline = "middle";
      c.fillText(initials, avCx, avCy + 2);
      c.textAlign = "left";
      c.textBaseline = "alphabetic";
    }
    c.restore();

    c.beginPath();
    c.arc(avCx, avCy, avR + 2, 0, Math.PI * 2);
    c.strokeStyle = "rgba(251, 191, 36, 0.8)";
    c.lineWidth = 3;
    c.stroke();

    // Tên chủ hộ chiếu & danh hiệu
    c.fillStyle = "#FFFFFF";
    c.font = '800 42px "Plus Jakarta Sans", sans-serif';
    c.fillText(user.name, 168, 152);

    c.fillStyle = "#A7F3D0";
    c.font = '600 19px "Be Vietnam Pro", sans-serif';
    c.fillText(`${user.rankTitle}  ·  ${user.city}  ·  ${user.vehicle}`, 168, 188);

    // 3 ô chỉ số lớn
    const cards = [
      { label: "CUNG ĐÃ CHINH PHỤC", val: `${stats.conqueredRoutes.length} / ${ROUTES_DATA.length}` },
      { label: "TỔNG QUÃNG ĐƯỜNG", val: `${stats.totalKm.toLocaleString("vi-VN")} km` },
      { label: "HUY HIỆU MỞ KHÓA", val: `${stats.unlockedCount} / ${stats.badges.length}` }
    ];
    cards.forEach((item, i) => {
      const x = 68 + i * 362;
      c.fillStyle = "rgba(255,255,255,0.06)";
      c.fillRect(x, 226, 340, 102);
      c.strokeStyle = "rgba(52, 211, 153, 0.3)";
      c.strokeRect(x, 226, 340, 102);

      c.fillStyle = "#9CA3AF";
      c.font = '700 13px "JetBrains Mono", monospace';
      c.fillText(item.label, x + 22, 258);

      c.fillStyle = i === 1 ? "#FBBF24" : "#34D399";
      c.font = '800 32px "JetBrains Mono", monospace';
      c.fillText(item.val, x + 22, 304);
    });

    // Tiến độ 4 miền (cột trái)
    c.fillStyle = "#F3F7F4";
    c.font = '700 18px "Be Vietnam Pro", sans-serif';
    c.fillText("TIẾN ĐỘ CHINH PHỤC 4 VÙNG ĐỊA LÝ", 68, 378);

    stats.regionStats.forEach((rg, idx) => {
      const y = 412 + idx * 52;
      c.fillStyle = "#D1FAE5";
      c.font = '600 16px "Be Vietnam Pro", sans-serif';
      c.fillText(rg.region, 68, y);

      c.fillStyle = "#FDE68A";
      c.font = '700 15px "JetBrains Mono", monospace';
      c.textAlign = "right";
      c.fillText(`${rg.done}/${rg.total} (${rg.pct}%)`, 560, y);
      c.textAlign = "left";

      c.fillStyle = "rgba(255,255,255,0.12)";
      c.fillRect(68, y + 10, 492, 10);
      c.fillStyle = "#34D399";
      c.fillRect(68, y + 10, Math.round((492 * rg.pct) / 100), 10);
    });

    // 6 Huy hiệu (cột phải)
    c.fillStyle = "#F3F7F4";
    c.font = '700 18px "Be Vietnam Pro", sans-serif';
    c.fillText("BỘ SƯU TẬP HUY HIỆU PHƯỢT THỦ", 620, 378);

    stats.badges.forEach((b, idx) => {
      const col = idx % 2;
      const row = Math.floor(idx / 2);
      const x = 620 + col * 262;
      const y = 398 + row * 68;
      c.fillStyle = b.unlocked ? "rgba(40, 180, 99, 0.22)" : "rgba(255, 255, 255, 0.04)";
      c.fillRect(x, y, 248, 56);
      c.strokeStyle = b.unlocked ? "rgba(52, 211, 153, 0.65)" : "rgba(255, 255, 255, 0.14)";
      c.strokeRect(x, y, 248, 56);

      c.fillStyle = b.unlocked ? "#FFFFFF" : "#6B7280";
      c.font = '700 15px "Be Vietnam Pro", sans-serif';
      c.fillText(`${b.unlocked ? "★ " : "○ "}${b.title}`, x + 14, y + 26);

      c.fillStyle = b.unlocked ? "#A7F3D0" : "#6B7280";
      c.font = '500 12px "Be Vietnam Pro", sans-serif';
      c.fillText(b.desc, x + 14, y + 45);
    });

    // Chân trang
    c.fillStyle = "rgba(255,255,255,0.55)";
    c.font = '600 13px "JetBrains Mono", monospace';
    c.fillText("23°21'N LŨNG CÚ  —  08°36'N ĐẤT MŨI  ·  HOÀNG SA & TRƯỜNG SA LÀ CỦA VIỆT NAM", 68, 632);

    const link = document.createElement("a");
    const slug = (user.username || user.name || "phuot-thu").replace(/[^a-zA-Z0-9_-]/g, "_");
    link.download = `Ho-Chieu-Phuot-Thu-${slug}.png`;
    link.href = canvas.toDataURL("image/png");
    link.click();
    showToast("📸 Đã tải xuống Ảnh Chứng Nhận Hộ Chiếu Phượt Thủ (.PNG)!");
  }

  function renderPassportAchievements(user) {
    const hostEl = document.getElementById("passport-achievements-box");
    if (!hostEl) return;
    if (!user) {
      hostEl.classList.add("hidden");
      hostEl.innerHTML = "";
      return;
    }

    const stats = evaluatePassportAchievements(user);
    hostEl.classList.remove("hidden");
    hostEl.innerHTML = `
      <div class="passport-ach-head">
        <div>
          <h4>Tiến độ chinh phục 4 miền &amp; Huy hiệu (${stats.unlockedCount}/${stats.badges.length})</h4>
          <small>Tự động mở khóa khi bạn đánh dấu Đã Chinh Phục trên bản đồ</small>
        </div>
        <button type="button" id="btn-export-passport-png" class="btn-save-small">📸 Tải Ảnh Hộ Chiếu (.PNG)</button>
      </div>

      <div class="passport-regions-grid">
        ${stats.regionStats
          .map(
            (rg) => `
          <div class="passport-reg-bar-item">
            <div class="passport-reg-top">
              <span>${esc(rg.region)}</span>
              <strong>${rg.done}/${rg.total} (${rg.pct}%)</strong>
            </div>
            <div class="passport-reg-track"><span style="width:${rg.pct}%;"></span></div>
          </div>
        `
          )
          .join("")}
      </div>

      <div class="passport-badges-grid">
        ${stats.badges
          .map(
            (b) => `
          <div class="passport-badge-tile ${b.unlocked ? "unlocked" : "locked"}">
            <span class="pb-icon">${b.icon}</span>
            <div class="pb-info">
              <strong>${esc(b.title)}</strong>
              <small>${esc(b.desc)}</small>
            </div>
            <span class="pb-state">${b.unlocked ? "Đã đạt" : "Khóa"}</span>
          </div>
        `
          )
          .join("")}
      </div>
    `;

    const exportBtn = document.getElementById("btn-export-passport-png");
    if (exportBtn) {
      exportBtn.addEventListener("click", () => downloadPassportCertificatePng(user));
    }
  }

  // =========================================================================
  // PHẦN C: QUYỀN ADMIN MỞ RỘNG — CẢNH BÁO ĐƯỜNG ĐÈO TOÀN TRANG, TIN GHIM BQT & BÁO CÁO CSV
  // =========================================================================
  const broadcastBannerEl = document.getElementById("admin-broadcast-banner");
  const broadcastTextEl = document.getElementById("admin-broadcast-text");
  const broadcastRouteBtn = document.getElementById("admin-broadcast-route-btn");
  const broadcastDismissBtn = document.getElementById("admin-broadcast-dismiss");

  const adminBroadcastForm = document.getElementById("admin-broadcast-form");
  const adminBroadcastRouteSelect = document.getElementById("admin-bc-route");
  const btnClearBroadcast = document.getElementById("btn-clear-admin-broadcast");
  const adminBqtChatForm = document.getElementById("admin-bqt-chat-form");
  const btnExportAdminCsv = document.getElementById("btn-export-admin-csv");

  if (adminBroadcastRouteSelect && ROUTES_DATA.length > 0) {
    ROUTES_DATA.forEach((r) => {
      const opt = document.createElement("option");
      opt.value = r.id;
      opt.textContent = r.title.split("—")[0].trim();
      adminBroadcastRouteSelect.appendChild(opt);
    });
  }

  function loadBroadcast() {
    try {
      return JSON.parse(localStorage.getItem(BROADCAST_KEY) || "null");
    } catch {
      return null;
    }
  }

  function renderGlobalBroadcastBanner() {
    if (!broadcastBannerEl || !broadcastTextEl) return;
    const bc = loadBroadcast();
    if (!bc || !bc.active || !bc.message) {
      broadcastBannerEl.classList.add("hidden");
      return;
    }

    broadcastBannerEl.className = `admin-broadcast-banner level-${bc.level || "warning"}`;
    const prefix =
      bc.level === "danger"
        ? "🚨 CẢNH BÁO KHẨN CẤP ĐƯỜNG ĐÈO:"
        : bc.level === "info"
          ? "📢 THÔNG BÁO TỪ BAN QUẢN TRỊ:"
          : "⚠️ LƯU Ý THỰC ĐỊA ĐƯỜNG ĐÈO:";
    broadcastTextEl.innerHTML = `<strong>${prefix}</strong> ${esc(bc.message)}`;

    if (broadcastRouteBtn) {
      if (bc.routeId) {
        const target = ROUTES_DATA.find((r) => r.id === bc.routeId);
        if (target) {
          broadcastRouteBtn.classList.remove("hidden");
          broadcastRouteBtn.dataset.routeId = target.id;
          broadcastRouteBtn.textContent = `Mở cung: ${target.title.split("—")[0].trim()} →`;
        } else {
          broadcastRouteBtn.classList.add("hidden");
        }
      } else {
        broadcastRouteBtn.classList.add("hidden");
      }
    }
  }

  if (broadcastRouteBtn) {
    broadcastRouteBtn.addEventListener("click", () => {
      const target = ROUTES_DATA.find((r) => r.id === broadcastRouteBtn.dataset.routeId);
      if (target && typeof openRouteModal === "function") openRouteModal(target);
    });
  }
  if (broadcastDismissBtn) {
    broadcastDismissBtn.addEventListener("click", () => {
      if (broadcastBannerEl) broadcastBannerEl.classList.add("hidden");
    });
  }

  document.querySelectorAll(".admin-bc-template").forEach((btn) => {
    btn.addEventListener("click", () => {
      const msgEl = document.getElementById("admin-bc-message");
      const lvlEl = document.getElementById("admin-bc-level");
      if (msgEl) msgEl.value = btn.dataset.msg || "";
      if (lvlEl && btn.dataset.level) lvlEl.value = btn.dataset.level;
    });
  });

  if (adminBroadcastForm) {
    adminBroadcastForm.addEventListener("submit", (e) => {
      e.preventDefault();
      const level = document.getElementById("admin-bc-level")?.value || "warning";
      const message = document.getElementById("admin-bc-message")?.value.trim() || "";
      const routeId = adminBroadcastRouteSelect ? adminBroadcastRouteSelect.value : "";
      if (!message) return;

      localStorage.setItem(
        BROADCAST_KEY,
        JSON.stringify({ active: true, level, message, routeId, updatedAt: new Date().toISOString() })
      );
      renderGlobalBroadcastBanner();
      showToast("📢 Đã kích hoạt dải cảnh báo đường đèo trên toàn trang!");
    });
  }

  if (btnClearBroadcast) {
    btnClearBroadcast.addEventListener("click", () => {
      localStorage.removeItem(BROADCAST_KEY);
      renderGlobalBroadcastBanner();
      showToast("Đã tắt dải cảnh báo toàn trang.");
    });
  }

  if (adminBqtChatForm) {
    adminBqtChatForm.addEventListener("submit", (e) => {
      e.preventDefault();
      if (!window.phuotDB) return;
      const channel = document.getElementById("admin-bqt-channel")?.value || "toan-quoc";
      const text = document.getElementById("admin-bqt-text")?.value.trim() || "";
      if (!text) return;

      window.phuotDB.addChatMessage(channel, {
        author: "Ban Quản Trị (Admin)",
        rank: "QUẢN TRỊ VIÊN",
        avatar: "🛡️",
        tag: "📌 Thông báo BQT",
        text
      });
      adminBqtChatForm.reset();
      if (typeof renderChatFeed === "function") renderChatFeed();
      showToast("📌 Đã đăng tin ghim chính thức lên Kênh Cộng đồng!");
    });
  }

  if (btnExportAdminCsv) {
    btnExportAdminCsv.addEventListener("click", () => {
      let accounts = [];
      try {
        accounts = JSON.parse(localStorage.getItem(ACCOUNTS_KEY) || "[]");
      } catch {
        accounts = [];
      }
      const header = ["ID", "Username", "HoTen", "TinhThanh", "PhuongTien", "VaiTro", "TrangThai", "SoCungDaDi", "NgayThamGia"];
      const rows = accounts.map((a) => [
        a.id,
        a.username,
        a.name,
        a.city,
        a.vehicle,
        a.role,
        a.status || "active",
        (a.conqueredRoutes || []).length,
        a.createdAt || ""
      ]);
      const csv = "\uFEFF" + [header, ...rows].map((r) => r.map((v) => `"${String(v ?? "").replace(/"/g, '""')}"`).join(",")).join("\n");
      const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `Bao-Cao-Thanh-Vien-DocMienDatNuoc.csv`;
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
      showToast("📊 Đã xuất file báo cáo thành viên (.CSV mở thẳng bằng Excel)!");
    });
  }

  renderGlobalBroadcastBanner();
  renderChainPlanner();

  return {
    renderPassportAchievements,
    renderChainPlanner,
    renderGlobalBroadcastBanner
  };
};
