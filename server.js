require('dotenv').config();
const express = require('express');
const cors = require('cors');
const fs = require('fs');

// Dịch vụ nền & các cụm Router theo từng chức năng
const { taiToanBoBenhVienOpenData } = require('./opendata_tphcm');
const { damBaoBangLichSuTraCuu } = require('./db');
const chatboxRouter = require('./chatbox');
const bhytTraCuuRouter = require('./routes/bhyt_tracuu.routes');
const { router: donThuRouter, damBaoTaiKhoanChuyenMon } = require('./routes/don_thu.routes');
const authAdminRouter = require('./routes/auth_admin.routes');

const app = express();
app.use(cors());
app.use(express.json());

// Chuyển hướng trang chủ "/" sang giao diện chính "/bhyt.html" để luôn mở bản mới nhất
app.get('/', (req, res) => res.redirect('/bhyt.html'));

// Tắt cache trình duyệt cho file HTML/JS để mỗi lần cập nhật hiển thị ngay giao diện mới
app.use(express.static('public', {
    setHeaders: (res, filePath) => {
        if (filePath.endsWith('.html') || filePath.endsWith('.js')) {
            res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, proxy-revalidate');
            res.setHeader('Pragma', 'no-cache');
            res.setHeader('Expires', '0');
        }
    }
}));
if (!fs.existsSync('./uploads')) fs.mkdirSync('./uploads');
app.use('/uploads', express.static('uploads'));

// ==========================================================
// GẮN ROUTER THEO CẤU TRÚC CHỨC NĂNG RÕ RÀNG
// ==========================================================
app.use(chatboxRouter);      // Chức năng 1 (AI): Trợ lý Gemini BHYT & phân loại quyền lợi
app.use(bhytTraCuuRouter);   // Chức năng 1: Tra cứu BHYT, Thẻ VssID, Lịch sử khám & Bản đồ Y tế
app.use(donThuRouter);       // Chức năng 2: Quy trình Đơn thư 2 tuyến (Tiếp nhận -> Chuyên môn)
app.use(authAdminRouter);    // Tài khoản (Đăng nhập/Đăng ký) & Quản trị Admin

const PORT = process.env.PORT || 3000;
app.listen(PORT, () => {
    console.log(`Server chạy thành công tại: http://localhost:${PORT}`);
    // Đảm bảo có sẵn 3 tài khoản Cán bộ chuyên môn BHYT (chuyenmon1..3) và bảng Lịch sử tra cứu AI ngữ cảnh
    damBaoTaiKhoanChuyenMon().catch(() => {});
    damBaoBangLichSuTraCuu().catch(() => {});
    // Làm ấm bộ nhớ đệm danh sách bệnh viện từ Cổng Dữ Liệu Mở TP.HCM ngay khi khởi động
    taiToanBoBenhVienOpenData().then(od => {
        if (od.sourceOnline) {
            console.log(`Đã đồng bộ ${od.hospitals.length} bệnh viện/cơ sở y tế từ Cổng dữ liệu mở TP.HCM.`);
        }
    }).catch(() => {});
});
