# 🇻🇳 Dọc Miền Đất Nước — Bản Đồ Phượt 3D Đa Tầng Việt Nam

Nền tảng lập kế hoạch hành trình & bản đồ địa hình 3D tương tác dọc dải đất hình chữ S — từ **Cột cờ Lũng Cú** đến **Đất Mũi Cà Mau**, tích hợp đầy đủ mốc chủ quyền **Quần đảo Hoàng Sa & Trường Sa**.

---

## ✨ Điểm nổi bật

- **29 cung đường tuyển chọn · 7.251 km · 138 chặng dừng GPS** phủ khắp 4 vùng lớn (*Miền Bắc, Miền Trung, Tây Nguyên & Nam Bộ, Bộ Sưu Tập Tứ Đại*).
- **Kiến trúc 3 tầng trực quan:**
  - **Tầng 1 (Toàn cảnh):** Bản đồ Tổng Việt Nam tương tác (MapLibre GL JS + OSRM vẽ tuyến đường thật + Vệ tinh/Địa hình + chế độ *Dấu chân của tôi*).
  - **Tầng 2 (Khám phá & Chốt kèo):** Thanh Nhịp Mùa 12 tháng tự đổi sắc thái 4 mùa, Trợ lý tư vấn hành trình, Tự vẽ cung đường, Phím tắt tìm nhanh `Ctrl + K` và **Bàn cân so sánh 2 cung đường**.
  - **Tầng 3 (Buồng lái Thực chiến):**
    - Bản đồ Địa hình 3D + Kéo thả / Đảo chiều chặng + Mặt cắt độ cao tương tác.
    - **Radar Thời tiết & Săn mây 3 ngày** thời gian thực (Open-Meteo).
    - **Cảnh báo Tầm chạy Bình xăng & Vùng "Khát Xăng"** theo 5 dòng xe (Xe số, Côn tay/PKL, Tay ga, Sedan, SUV).
    - Lịch trình chia ngày, cảnh báo đổ đèo trời tối (sau 17:45), 3 nút tìm nhanh **Cây xăng · Quán ăn · Homestay** theo tọa độ chặng.
    - Dự trù kinh phí + **Chia tiền Xế–Ôm**, xuất file GPS **`.GPX 1.1`**, xuất **Ảnh Thẻ Hành Trình `.PNG` / In PDF** và **Link mời đoàn + Mã QR** không cần server.
- **Tài khoản & Hộ chiếu Phượt thủ bảo mật:** Đăng ký / Đăng nhập với mật khẩu băm **SHA-256**, khóa tạm khi nhập sai 5 lần và **CAPTCHA Kép 2 lớp** (*Canvas ký tự nhiễu + Thanh trượt xe máy 🏍️ chạm mốc cờ 🚩*).
- **PWA Offline & Đồng bộ Sáng / Đêm:** Cài App 1 chạm lên màn hình chính, dải báo ngoại tuyến kèm nút gọi khẩn cấp `113 / 114 / 115`, đồng bộ hoàn chỉnh chế độ Sáng (giấy bản đồ) & Đi đêm.

---

## 🗂️ Kiến trúc mã nguồn

```text
phuot-vietnam/
├── index.html            # Giao diện 3 tầng & Buồng lái hành trình
├── css/style.css         # Hệ thống thiết kế Sáng/Đêm, Responsive & @media print
├── js/
│   ├── data.js           # Cơ sở dữ liệu 29 cung đường & 138 tọa độ GPS
│   ├── cloud-sync.js     # Tầng đồng bộ đám mây Supabase (Dual-Mode)
│   ├── service-tier.js   # Tầng nghiệp vụ (Haversine, 5 dòng xe, Xăng, Mặt Trời NOAA)
│   ├── map.js            # Bản đồ Tổng Việt Nam & Bản đồ 3D MapLibre + OSRM
│   ├── auth-captcha.js   # Đăng ký / Đăng nhập SHA-256 & CAPTCHA Kép 2 lớp
│   ├── share-pwa.js      # Link mời đoàn & Mã QR, Cài App PWA, Dải báo Offline
│   └── app.js            # Điều phối UI chính & bảo mật XSS (escapeHtml)
├── assets/images/        # 27 ảnh phong cảnh 1376×768 tối ưu nhẹ (~6 MB)
├── manifest.json         # Cấu hình PWA
├── sw.js                 # Service Worker (Network-First lõi + Cache-First ảnh)
├── supabase-schema.sql   # Lược đồ SQL tạo bảng cộng đồng cho Supabase
└── .nojekyll             # Phục vụ tĩnh chuẩn trên GitHub Pages
```

---

## 🚀 Cách chạy & Triển khai

1. **Chạy trực tiếp:** Mở file `index.html` trên trình duyệt (hoặc đẩy thẳng toàn bộ thư mục lên **GitHub Pages / Vercel / Netlify**).
2. **Kích hoạt Đồng bộ Đám mây Cộng đồng (tùy chọn — 0đ với Supabase Free):**
   - Tạo dự án miễn phí tại [supabase.com](https://supabase.com).
   - Mở **SQL Editor**, dán toàn bộ nội dung file `supabase-schema.sql` và bấm **Run**.
   - Mở mục **🛂 Hộ chiếu → ☁️ Đồng bộ Đám mây Cộng đồng**, dán **Project URL** và **Anon Public Key** (hoặc điền sẵn vào đầu file `js/cloud-sync.js`) để đồng bộ Đánh giá, Kênh Chat và Hộ chiếu thời gian thực giữa mọi thiết bị.
