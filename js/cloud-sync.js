/**
 * ============================================================================
 * DỌC MIỀN ĐẤT NƯỚC — TẦNG ĐỒNG BỘ ĐÁM MÂY SUPABASE (DUAL-MODE CLOUD ADAPTER)
 * - Chế độ mặc định (0đ, không cần cấu hình): LocalStorage chạy tức thì 100% offline.
 * - Chế độ Đám mây (khi điền SUPABASE_URL & SUPABASE_ANON_KEY bên dưới hoặc qua giao diện):
 *   Đồng bộ thật Đánh giá cung đường, Kênh Chat Phượt Thủ & Hộ Chiếu giữa mọi thiết bị!
 *   (Chạy file supabase-schema.sql trong Supabase SQL Editor trước khi kết nối).
 * ============================================================================
 */
(function () {
  // Bạn có thể dán sẵn thông tin dự án Supabase của mình tại đây trước khi deploy lên GitHub Pages:
  const DEFAULT_SUPABASE_URL = "";
  const DEFAULT_SUPABASE_ANON_KEY = "";
  const CLOUD_CONFIG_KEY = "phuot_tier3_cloud_config";

  class PhuotCloudSync {
    constructor() {
      this.config = this.loadConfig();
    }

    loadConfig() {
      try {
        const saved = JSON.parse(localStorage.getItem(CLOUD_CONFIG_KEY) || "null");
        if (saved && saved.url && saved.anonKey) {
          return {
            url: String(saved.url).trim().replace(/\/+$/, ""),
            anonKey: String(saved.anonKey).trim()
          };
        }
      } catch {
        // Bỏ qua lỗi JSON
      }
      if (DEFAULT_SUPABASE_URL && DEFAULT_SUPABASE_ANON_KEY) {
        return {
          url: DEFAULT_SUPABASE_URL.trim().replace(/\/+$/, ""),
          anonKey: DEFAULT_SUPABASE_ANON_KEY.trim()
        };
      }
      return { url: "", anonKey: "" };
    }

    isConfigured() {
      return Boolean(this.config.url && this.config.anonKey);
    }

    getStatusSummary() {
      if (!this.isConfigured()) {
        return {
          connected: false,
          label: "💾 Đang lưu cục bộ (LocalStorage)",
          shortLabel: "Lưu máy"
        };
      }
      if (navigator.onLine === false) {
        return {
          connected: false,
          label: "📴 Cloud tạm nghỉ (Mất mạng — đang dùng bản máy)",
          shortLabel: "Cloud Offline"
        };
      }
      return {
        connected: true,
        label: "☁️ Đã kết nối Supabase Cloud (Đồng bộ đa thiết bị)",
        shortLabel: "Cloud Live"
      };
    }

    saveConfig(url, anonKey) {
      const cleanUrl = String(url || "").trim().replace(/\/+$/, "");
      const cleanKey = String(anonKey || "").trim();
      if (!cleanUrl || !cleanKey) {
        this.clearConfig();
        return this.config;
      }
      this.config = { url: cleanUrl, anonKey: cleanKey };
      localStorage.setItem(CLOUD_CONFIG_KEY, JSON.stringify(this.config));
      return this.config;
    }

    clearConfig() {
      localStorage.removeItem(CLOUD_CONFIG_KEY);
      this.config = {
        url: DEFAULT_SUPABASE_URL.trim().replace(/\/+$/, ""),
        anonKey: DEFAULT_SUPABASE_ANON_KEY.trim()
      };
    }

    getHeaders(extra = {}) {
      return {
        apikey: this.config.anonKey,
        Authorization: `Bearer ${this.config.anonKey}`,
        "Content-Type": "application/json",
        ...extra
      };
    }

    async testConnection() {
      if (!this.isConfigured()) {
        return { ok: false, message: "Chưa nhập Supabase URL và Anon Key." };
      }
      try {
        const res = await fetch(`${this.config.url}/rest/v1/route_reviews?select=id&limit=1`, {
          headers: this.getHeaders()
        });
        if (!res.ok) {
          return {
            ok: false,
            message: `Lỗi kết nối (${res.status}). Hãy đảm bảo bạn đã chạy file supabase-schema.sql trong Supabase SQL Editor.`
          };
        }
        return { ok: true, message: "Kết nối Supabase thành công! Dữ liệu cộng đồng đã sẵn sàng đồng bộ." };
      } catch {
        return { ok: false, message: "Không thể chạm tới máy chủ Supabase — kiểm tra lại URL hoặc kết nối mạng." };
      }
    }

    // 1. ĐỒNG BỘ ĐÁNH GIÁ CUNG ĐƯỜNG
    async fetchReviews(routeId) {
      if (!this.isConfigured() || navigator.onLine === false) return null;
      try {
        const q = encodeURIComponent(routeId);
        const res = await fetch(
          `${this.config.url}/rest/v1/route_reviews?route_id=eq.${q}&order=created_at.desc&limit=30`,
          { headers: this.getHeaders() }
        );
        if (!res.ok) return null;
        const rows = await res.json();
        return Array.isArray(rows)
          ? rows.map((r) => ({
              id: r.id,
              author: r.author,
              rank: r.rank || "Cộng đồng Cloud",
              vehicle: r.vehicle || "Xe máy",
              rating: r.rating || 5,
              topic: r.topic || "⚠️ Kinh nghiệm đường đèo",
              note: r.note,
              likes: r.likes || 1,
              date: r.created_at ? this.formatRelativeTime(r.created_at) : "Mới cập nhật",
              isCloud: true
            }))
          : null;
      } catch {
        return null;
      }
    }

    async pushReview(routeId, reviewObj) {
      if (!this.isConfigured() || navigator.onLine === false) return false;
      try {
        const res = await fetch(`${this.config.url}/rest/v1/route_reviews`, {
          method: "POST",
          headers: this.getHeaders({ Prefer: "return=minimal" }),
          body: JSON.stringify({
            id: reviewObj.id || "rev_" + Date.now(),
            route_id: routeId,
            author: reviewObj.author,
            rank: reviewObj.rank || "Phượt Thủ Việt Nam",
            vehicle: reviewObj.vehicle || "Xe máy",
            rating: reviewObj.rating || 5,
            topic: reviewObj.topic || "⚠️ Kinh nghiệm đường đèo",
            note: reviewObj.note,
            likes: reviewObj.likes || 1
          })
        });
        return res.ok;
      } catch {
        return false;
      }
    }

    // 2. ĐỒNG BỘ KÊNH CHAT CỘNG ĐỒNG
    async fetchChatMessages(channelId) {
      if (!this.isConfigured() || navigator.onLine === false) return null;
      try {
        const q = encodeURIComponent(channelId);
        const res = await fetch(
          `${this.config.url}/rest/v1/community_chat?channel_id=eq.${q}&order=created_at.desc&limit=40`,
          { headers: this.getHeaders() }
        );
        if (!res.ok) return null;
        const rows = await res.json();
        return Array.isArray(rows)
          ? rows.map((m) => ({
              id: m.id,
              author: m.author,
              rank: m.rank || "Cộng đồng Cloud",
              avatar: m.avatar || "🏍️",
              tag: m.tag || "⚠️ Cảnh báo đèo",
              routeId: m.route_id || "",
              routeName: m.route_name || "",
              text: m.text,
              likes: m.likes || 1,
              time: m.created_at ? this.formatRelativeTime(m.created_at) : "Vừa xong",
              isCloud: true
            }))
          : null;
      } catch {
        return null;
      }
    }

    async pushChatMessage(channelId, msgObj) {
      if (!this.isConfigured() || navigator.onLine === false) return false;
      try {
        const res = await fetch(`${this.config.url}/rest/v1/community_chat`, {
          method: "POST",
          headers: this.getHeaders({ Prefer: "return=minimal" }),
          body: JSON.stringify({
            id: msgObj.id || "msg_" + Date.now(),
            channel_id: channelId,
            author: msgObj.author,
            rank: msgObj.rank || "Phượt Thủ Việt Nam",
            avatar: msgObj.avatar || "🏍️",
            tag: msgObj.tag || "⚠️ Cảnh báo đèo",
            route_id: msgObj.routeId || null,
            route_name: msgObj.routeName || null,
            text: msgObj.text,
            likes: msgObj.likes || 1
          })
        });
        return res.ok;
      } catch {
        return false;
      }
    }

    // 3. ĐỒNG BỘ HỘ CHIẾU PHƯỢT THỦ
    async syncPassport(userObj) {
      if (!this.isConfigured() || navigator.onLine === false || !userObj || !userObj.id) return false;
      try {
        const res = await fetch(`${this.config.url}/rest/v1/user_passports`, {
          method: "POST",
          headers: this.getHeaders({ Prefer: "resolution=merge-duplicates,return=minimal" }),
          body: JSON.stringify({
            passport_id: userObj.id,
            name: userObj.name,
            city: userObj.city || "Việt Nam",
            vehicle: userObj.vehicle || "Xe máy",
            avatar: userObj.avatar || "🧭",
            conquered_routes: userObj.conqueredRoutes || [],
            updated_at: new Date().toISOString()
          })
        });
        return res.ok;
      } catch {
        return false;
      }
    }

    // 4. ĐỒNG BỘ TÀI KHOẢN ĐA NGƯỜI DÙNG & QUẢN TRỊ ADMIN (user_accounts)
    mapAccountRow(row) {
      return {
        id: row.id,
        username: row.username,
        name: row.name,
        city: row.city || "Việt Nam",
        vehicle: row.vehicle || "Xe số đường đèo",
        avatar: row.avatar || "🧭",
        role: row.role === "admin" ? "admin" : "member",
        status: row.status === "locked" ? "locked" : "active",
        salt: row.salt,
        passwordHash: row.password_hash,
        conqueredRoutes: Array.isArray(row.conquered_routes) ? row.conquered_routes : [],
        createdAt: row.created_at || new Date().toISOString(),
        isCloud: true
      };
    }

    async findAccountByUsername(username) {
      if (!this.isConfigured() || navigator.onLine === false) return null;
      try {
        const q = encodeURIComponent(String(username || "").toLowerCase());
        const res = await fetch(
          `${this.config.url}/rest/v1/user_accounts?username=eq.${q}&limit=1`,
          { headers: this.getHeaders() }
        );
        if (!res.ok) return null;
        const rows = await res.json();
        return Array.isArray(rows) && rows[0] ? this.mapAccountRow(rows[0]) : null;
      } catch {
        return null;
      }
    }

    async upsertAccount(acc) {
      if (!this.isConfigured() || navigator.onLine === false || !acc) return false;
      try {
        const res = await fetch(`${this.config.url}/rest/v1/user_accounts`, {
          method: "POST",
          headers: this.getHeaders({ Prefer: "resolution=merge-duplicates,return=minimal" }),
          body: JSON.stringify({
            id: acc.id,
            username: acc.username,
            name: acc.name,
            city: acc.city || "Việt Nam",
            vehicle: acc.vehicle || "Xe số đường đèo",
            avatar: acc.avatar || "🧭",
            role: acc.role === "admin" ? "admin" : "member",
            status: acc.status === "locked" ? "locked" : "active",
            salt: acc.salt,
            password_hash: acc.passwordHash,
            conquered_routes: acc.conqueredRoutes || [],
            updated_at: new Date().toISOString()
          })
        });
        return res.ok;
      } catch {
        return false;
      }
    }

    async fetchAllAccounts() {
      if (!this.isConfigured() || navigator.onLine === false) return null;
      try {
        const res = await fetch(
          `${this.config.url}/rest/v1/user_accounts?order=created_at.desc&limit=200`,
          { headers: this.getHeaders() }
        );
        if (!res.ok) return null;
        const rows = await res.json();
        return Array.isArray(rows) ? rows.map((r) => this.mapAccountRow(r)) : null;
      } catch {
        return null;
      }
    }

    async deleteAccountById(accId) {
      if (!this.isConfigured() || navigator.onLine === false || !accId) return false;
      try {
        const res = await fetch(
          `${this.config.url}/rest/v1/user_accounts?id=eq.${encodeURIComponent(accId)}`,
          { method: "DELETE", headers: this.getHeaders() }
        );
        return res.ok;
      } catch {
        return false;
      }
    }

    async deleteReviewById(reviewId) {
      if (!this.isConfigured() || navigator.onLine === false || !reviewId) return false;
      try {
        const res = await fetch(
          `${this.config.url}/rest/v1/route_reviews?id=eq.${encodeURIComponent(reviewId)}`,
          { method: "DELETE", headers: this.getHeaders() }
        );
        return res.ok;
      } catch {
        return false;
      }
    }

    async deleteChatMessageById(msgId) {
      if (!this.isConfigured() || navigator.onLine === false || !msgId) return false;
      try {
        const res = await fetch(
          `${this.config.url}/rest/v1/community_chat?id=eq.${encodeURIComponent(msgId)}`,
          { method: "DELETE", headers: this.getHeaders() }
        );
        return res.ok;
      } catch {
        return false;
      }
    }

    formatRelativeTime(isoStr) {
      try {
        const diffSec = Math.max(0, Math.floor((Date.now() - new Date(isoStr).getTime()) / 1000));
        if (diffSec < 60) return "Vừa xong";
        if (diffSec < 3600) return `${Math.floor(diffSec / 60)} phút trước`;
        if (diffSec < 86400) return `${Math.floor(diffSec / 3600)} giờ trước`;
        return `${Math.floor(diffSec / 86400)} ngày trước`;
      } catch {
        return "Mới đây";
      }
    }
  }

  window.phuotCloud = new PhuotCloudSync();
})();
