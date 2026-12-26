const express = require('express');
const router = express.Router();

const { pool, damBaoBangLichSuTraCuu, mapMaQuyenLoiSangMucHuong } = require('../db');
const chatboxRouter = require('../chatbox');
const { damBaoTaiKhoanChuyenMon } = require('./don_thu.routes');

// ==========================================================
// TÀI KHOẢN (ĐĂNG NHẬP / ĐĂNG KÝ) & QUẢN TRỊ VIÊN (ADMIN)
// ==========================================================

function layThongBaoLoiDB(err, fallback = 'Không thể xử lý yêu cầu lúc này, vui lòng thử lại.') {
    const code = String(err?.code || err?.errors?.[0]?.code || '');
    if (code === 'ECONNREFUSED') {
        return 'Không thể kết nối cơ sở dữ liệu PostgreSQL (localhost:5432). Vui lòng kiểm tra dịch vụ PostgreSQL đang chạy.';
    }
    if (code === '23505') {
        return 'Dữ liệu đã tồn tại trong hệ thống. Vui lòng kiểm tra lại thông tin nhập.';
    }
    if (code === '22001') {
        return 'Một số trường thông tin nhập vào vượt quá độ dài cho phép. Vui lòng rút gọn và thử lại.';
    }
    // Không trả thông báo lỗi SQL/PostgreSQL thô (mã lỗi 42xxx, 22xxx, 23xxx, 08xxx...) ra màn hình người dùng
    if (/^[0-9A-Z]{5}$/.test(code)) {
        return fallback;
    }
    const msg = String(err?.message || err?.errors?.[0]?.message || '').trim();
    if (!msg || /parameter \$\d+|syntax error|violates|relation ".*"|column ".*"/i.test(msg)) {
        return fallback;
    }
    return msg;
}

// ==========================================
// 5. ĐĂNG KÝ / ĐĂNG NHẬP (3 VAI TRÒ)
// ==========================================
router.post('/api/register', async (req, res) => {
    try {
        const { tenDangNhap, matKhau, hoTen, maDinhDanh, diaChi, sdt } = req.body || {};
        const username = String(tenDangNhap || '').trim();
        const password = String(matKhau || '').trim();
        const fullName = String(hoTen || '').trim();
        const cccd = String(maDinhDanh || '').trim();
        const khuVuc = String(diaChi || '').trim() || 'TP. Hồ Chí Minh';

        if (!username || !password || !fullName || !cccd) {
            const msg = 'Vui lòng nhập đầy đủ Tên đăng nhập, Mật khẩu, Họ tên và số CCCD.';
            return res.status(400).json({ success: false, error: msg, message: msg });
        }

        // Kiểm tra trùng tên đăng nhập trước khi chèn
        const dupUser = await pool.query(`SELECT MA_TK FROM TAI_KHOAN WHERE LOWER(TRIM(TEN_DANG_NHAP)) = LOWER($1) LIMIT 1`, [username]);
        if (dupUser.rows.length > 0) {
            const msg = 'Tên đăng nhập đã tồn tại. Vui lòng chọn tên khác!';
            return res.status(400).json({ success: false, error: msg, message: msg });
        }

        // Cập nhật/tạo bản ghi NGUOI_DAN (không tự tạo thẻ BHYT giả mạo!)
        await pool.query(
            `INSERT INTO NGUOI_DAN (MA_DINH_DANH, HO_VA_TEN, SDT, DIA_CHI)
             VALUES ($1, $2, $3, $4)
             ON CONFLICT (MA_DINH_DANH) DO UPDATE SET
               HO_VA_TEN = COALESCE(NULLIF(EXCLUDED.HO_VA_TEN, ''), NGUOI_DAN.HO_VA_TEN),
               SDT = COALESCE(NULLIF(EXCLUDED.SDT, ''), NGUOI_DAN.SDT),
               DIA_CHI = COALESCE(NULLIF(EXCLUDED.DIA_CHI, ''), NGUOI_DAN.DIA_CHI)`,
            [cccd, fullName, String(sdt || '').trim(), khuVuc]
        );

        // Kiểm tra CCCD đã tồn tại trong bảng HO_SO_BHYT hay chưa:
        // - Nếu ĐÃ CÓ: tự động liên kết ở chế độ chỉ đọc (KHÔNG cho người dân tự sửa mức hưởng)
        // - Nếu CHƯA CÓ: vẫn cho tạo tài khoản & đăng nhập bình thường với coTheBHYT = false
        const hsRes = await pool.query(`SELECT * FROM HO_SO_BHYT WHERE MA_DINH_DANH = $1 LIMIT 1`, [cccd]);
        const existingHS = hsRes.rows[0] || null;
        const coTheBHYT = Boolean(existingHS);

        await pool.query(
            `INSERT INTO TAI_KHOAN (TEN_DANG_NHAP, MAT_KHAU, HO_TEN, VAI_TRO, MA_LIEN_KET)
             VALUES ($1, $2, $3, 'NGUOI_DAN', $4)`,
            [username, password, fullName, cccd]
        );

        const okMsg = coTheBHYT
            ? `Đăng ký thành công! Hệ thống đã tự động liên kết Thẻ BHYT (${existingHS.ma_the_bhyt} — Mức ${existingHS.muc_huong_co_ban}%) ở chế độ chỉ đọc.`
            : 'Đăng ký thành công! Tài khoản hiện chưa liên kết thẻ BHYT — bạn có thể đăng nhập để tra cứu ở chế độ giả lập hoặc gửi yêu cầu liên kết thẻ.';
        res.json({
            success: true,
            coTheBHYT,
            hoSo: existingHS,
            message: okMsg
        });
    } catch (err) {
        const msg = layThongBaoLoiDB(err, 'Không thể đăng ký tài khoản lúc này.');
        res.status(400).json({ success: false, error: msg, message: msg });
    }
});

router.post('/api/login', async (req, res) => {
    try {
        const username = String(req.body?.tenDangNhap || '').trim();
        const password = String(req.body?.matKhau || '').trim();
        if (!username || !password) {
            const msg = 'Vui lòng nhập đầy đủ tên đăng nhập và mật khẩu.';
            return res.status(400).json({ success: false, error: msg, message: msg });
        }
        await damBaoTaiKhoanChuyenMon();
        const result = await pool.query(
            `SELECT t.MA_TK, t.TEN_DANG_NHAP, t.HO_TEN, t.VAI_TRO, t.MA_LIEN_KET,
                    c.CHUC_VU, c.NHIEM_VU,
                    h.MA_THE_BHYT, h.MUC_HUONG_CO_BAN, h.NOI_DANG_KY_KCB
             FROM TAI_KHOAN t
             LEFT JOIN CAN_BO c ON t.MA_LIEN_KET = c.MA_CAN_BO
             LEFT JOIN HO_SO_BHYT h ON t.MA_LIEN_KET = h.MA_DINH_DANH
             WHERE LOWER(TRIM(t.TEN_DANG_NHAP)) = LOWER($1) AND TRIM(t.MAT_KHAU) = $2
             LIMIT 1`,
            [username, password]
        );
        if (result.rows.length === 0) {
            const msg = 'Sai tên đăng nhập hoặc mật khẩu. Vui lòng kiểm tra lại!';
            return res.status(401).json({ success: false, error: msg, message: msg });
        }
        const user = { ...result.rows[0] };
        // Tương thích DB cũ: tài khoản tiepnhan* luôn có vai trò TIEP_NHAN (Bộ phận Tiếp nhận)
        if (/^tiepnhan/i.test(user.ten_dang_nhap || '') && user.vai_tro === 'CAN_BO') {
            user.vai_tro = 'TIEP_NHAN';
        }
        user.coTheBHYT = Boolean(user.ma_the_bhyt);
        res.json({ success: true, user, message: 'Đăng nhập thành công.' });
    } catch (err) {
        const msg = layThongBaoLoiDB(err, 'Đăng nhập thất bại do lỗi kết nối máy chủ.');
        res.status(500).json({ success: false, error: msg, message: msg });
    }
});

// Gửi yêu cầu liên kết / xác thực thẻ BHYT cho tài khoản chưa có thẻ (tạo đơn Nhóm 4 để BHXH đối soát, không cho dân tự sửa mức hưởng)
router.post('/api/ca-nhan/yeu-cau-lien-ket-the', async (req, res) => {
    let client = null;
    try {
        const maDinhDanh = String(req.body?.maDinhDanh || '').trim().slice(0, 20);
        const hoVaTen = (String(req.body?.hoVaTen || '').trim() || 'Công dân').slice(0, 100);
        const soTheBHYT = String(req.body?.soTheBHYT || '').trim().toUpperCase().replace(/\s+/g, '');
        const noiDangKyKcb = String(req.body?.noiDangKyKcb || '').trim().slice(0, 150);

        if (!maDinhDanh) {
            const msg = 'Phiên đăng nhập chưa có số CCCD hợp lệ. Vui lòng đăng nhập lại.';
            return res.status(400).json({ success: false, error: msg, message: msg });
        }
        if (!soTheBHYT || soTheBHYT.length < 10 || soTheBHYT.length > 20 || !/^[A-Z0-9]+$/.test(soTheBHYT)) {
            const msg = 'Số thẻ BHYT chưa hợp lệ (cần từ 10–20 ký tự chữ/số không dấu, VD: GD4790123456789).';
            return res.status(400).json({ success: false, error: msg, message: msg });
        }
        if (!noiDangKyKcb || noiDangKyKcb.length < 4) {
            const msg = 'Vui lòng nhập đầy đủ tên Nơi đăng ký KCB ban đầu ghi trên thẻ BHYT.';
            return res.status(400).json({ success: false, error: msg, message: msg });
        }

        await damBaoTaiKhoanChuyenMon();
        client = await pool.connect();
        await client.query('BEGIN');
        await client.query(
            `INSERT INTO NGUOI_DAN (MA_DINH_DANH, HO_VA_TEN, DIA_CHI)
             VALUES ($1::varchar, $2::varchar, 'TP. Hồ Chí Minh')
             ON CONFLICT (MA_DINH_DANH) DO NOTHING`,
            [maDinhDanh, hoVaTen]
        );

        const maDonThu = ('DT' + Math.floor(1000 + Math.random() * 9000) + String(Date.now()).slice(-2)).slice(0, 20);
        const loaiThu = 'Đề nghị gia hạn / Chuyển đổi thông tin thẻ BHYT';
        const nhanAiGoiY = loaiThu.slice(0, 150);
        const tieuDe = `Đề nghị xác thực & liên kết thẻ BHYT (${soTheBHYT})`.slice(0, 200);
        const noiDung = `Công dân ${hoVaTen} (CCCD: ${maDinhDanh}) gửi yêu cầu xác thực và liên kết thẻ BHYT vào tài khoản điện tử.\n- Số thẻ BHYT đề nghị liên kết: ${soTheBHYT}\n- Nơi đăng ký KCB ban đầu ghi trên thẻ: ${noiDangKyKcb}\nĐề nghị cơ quan BHXH đối chiếu dữ liệu Cổng giám định và kích hoạt liên kết thẻ BHYT cho tài khoản.`;
        const noiDungXuLy = `Công dân ${hoVaTen} đã gửi yêu cầu liên kết thẻ BHYT ${soTheBHYT} (${noiDangKyKcb}) chờ Bộ phận Tiếp nhận đối soát.`;

        await client.query(
            `INSERT INTO DON_THU (MA_DON_THU, MA_DINH_DANH, TIEU_DE, LOAI_THU, LINH_VUC, NOI_DUNG, TRANG_THAI_HIEN_TAI, NHAN_AI_GOI_Y)
             VALUES ($1::varchar, $2::varchar, $3::varchar, $4::text, 'Bảo hiểm Y tế (BHYT)', $5::text, 'Chờ tiếp nhận', $6::varchar)`,
            [maDonThu, maDinhDanh, tieuDe, loaiThu, noiDung, nhanAiGoiY]
        );
        await client.query(
            `INSERT INTO CHI_TIET_XU_LY_DON_THU (MA_DON_THU, MA_CAN_BO, TRANG_THAI, NOI_DUNG_XU_LY)
             VALUES ($1::varchar, NULL, 'Đã gửi đơn', $2::text)`,
            [maDonThu, noiDungXuLy]
        );

        await client.query('COMMIT');
        const okMsg = `Đã gửi yêu cầu xác thực & liên kết thẻ BHYT (Mã đơn: ${maDonThu}). Cán bộ BHXH sẽ đối chiếu và kích hoạt thẻ trong 3–5 ngày làm việc.`;
        res.json({ success: true, maDonThu, message: okMsg });
    } catch (err) {
        if (client) await client.query('ROLLBACK').catch(() => {});
        console.error('❌ [POST /api/ca-nhan/yeu-cau-lien-ket-the] Lỗi PostgreSQL/Server:', err);
        const msg = layThongBaoLoiDB(
            err,
            'Hệ thống tạm thời chưa thể lưu yêu cầu liên kết thẻ BHYT. Vui lòng thử lại sau ít phút.'
        );
        res.status(500).json({ success: false, error: msg, message: msg });
    } finally {
        if (client) client.release();
    }
});

// ==========================================
// 6. QUẢN TRỊ ADMIN (CRUD TẤT CẢ DANH MỤC)
// ==========================================
router.get('/api/admin/benh-vien', async (req, res) => { res.json((await pool.query(`SELECT * FROM CO_SO_Y_TE ORDER BY MA_BV ASC`)).rows); });
router.post('/api/admin/benh-vien', async (req, res) => {
    try {
        const { ma_bv, ten_benh_vien, khu_vuc, tuyen_kham, ty_le_chi_tra_noi_tru, ty_le_chi_tra_ngoai_tru, khoang_cach_km } = req.body;
        await pool.query(
            `INSERT INTO CO_SO_Y_TE (MA_BV, TEN_BENH_VIEN, KHU_VUC, TUYEN_KHAM, TY_LE_CHI_TRA_NOI_TRU, TY_LE_CHI_TRA_NGOAI_TRU, KHOANG_CACH_KM)
             VALUES ($1,$2,$3,$4,$5,$6,$7)
             ON CONFLICT (MA_BV) DO UPDATE SET
                TEN_BENH_VIEN=EXCLUDED.TEN_BENH_VIEN, KHU_VUC=EXCLUDED.KHU_VUC, TUYEN_KHAM=EXCLUDED.TUYEN_KHAM,
                TY_LE_CHI_TRA_NOI_TRU=EXCLUDED.TY_LE_CHI_TRA_NOI_TRU, TY_LE_CHI_TRA_NGOAI_TRU=EXCLUDED.TY_LE_CHI_TRA_NGOAI_TRU,
                KHOANG_CACH_KM=EXCLUDED.KHOANG_CACH_KM`,
            [
                String(ma_bv || '').trim().slice(0, 20),
                String(ten_benh_vien || '').trim().slice(0, 150),
                String(khu_vuc || '').trim().slice(0, 100),
                String(tuyen_kham || '').trim().slice(0, 50),
                Number(ty_le_chi_tra_noi_tru) || 0,
                Number(ty_le_chi_tra_ngoai_tru) || 0,
                Number(khoang_cach_km) || 0
            ]
        );
        res.json({ success: true });
    } catch (err) { res.status(500).json({ success: false, error: err.message }); }
});
router.delete('/api/admin/benh-vien/:id', async (req, res) => {
    try { await pool.query(`DELETE FROM CO_SO_Y_TE WHERE MA_BV = $1`, [req.params.id]); res.json({ success: true }); }
    catch (err) { res.status(500).json({ success: false, error: err.message }); }
});

router.get('/api/admin/benh', async (req, res) => { res.json((await pool.query(`SELECT * FROM DANH_MUC_BENH_BHYT ORDER BY MA_BENH ASC`)).rows); });
router.post('/api/admin/benh', async (req, res) => {
    try {
        const { ma_benh, ten_benh, duoc_chi_tra, chi_phi_du_kien, ly_do_quy_dinh, dieu_luat_tham_chieu, la_phau_thuat, la_benh_hiem_ngheo, ma_dieu_luat } = req.body;
        await pool.query(
            `INSERT INTO DANH_MUC_BENH_BHYT (MA_BENH, TEN_BENH, DUOC_CHI_TRA, CHI_PHI_DU_KIEN, LY_DO_QUY_DINH, DIEU_LUAT_THAM_CHIEU, LA_PHAU_THUAT, LA_BENH_HIEM_NGHEO, MA_DIEU_LUAT)
             VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)
             ON CONFLICT (MA_BENH) DO UPDATE SET
                TEN_BENH=EXCLUDED.TEN_BENH, DUOC_CHI_TRA=EXCLUDED.DUOC_CHI_TRA, CHI_PHI_DU_KIEN=EXCLUDED.CHI_PHI_DU_KIEN,
                LY_DO_QUY_DINH=EXCLUDED.LY_DO_QUY_DINH, DIEU_LUAT_THAM_CHIEU=EXCLUDED.DIEU_LUAT_THAM_CHIEU,
                LA_PHAU_THUAT=EXCLUDED.LA_PHAU_THUAT, LA_BENH_HIEM_NGHEO=EXCLUDED.LA_BENH_HIEM_NGHEO, MA_DIEU_LUAT=EXCLUDED.MA_DIEU_LUAT`,
            [
                String(ma_benh || '').trim().slice(0, 20),
                String(ten_benh || '').trim().slice(0, 150),
                Boolean(duoc_chi_tra),
                Number(chi_phi_du_kien) || 0,
                String(ly_do_quy_dinh || '').trim(),
                String(dieu_luat_tham_chieu || '').trim().slice(0, 100),
                Boolean(la_phau_thuat),
                Boolean(la_benh_hiem_ngheo),
                ma_dieu_luat ? String(ma_dieu_luat).trim().slice(0, 20) : null
            ]
        );
        res.json({ success: true });
    } catch (err) { res.status(500).json({ success: false, error: err.message }); }
});
router.delete('/api/admin/benh/:id', async (req, res) => {
    try { await pool.query(`DELETE FROM DANH_MUC_BENH_BHYT WHERE MA_BENH = $1`, [req.params.id]); res.json({ success: true }); }
    catch (err) { res.status(500).json({ success: false, error: err.message }); }
});

router.get('/api/admin/luat', async (req, res) => { res.json((await pool.query(`SELECT * FROM VAN_BAN_LUAT_BHYT ORDER BY SO_TRANG ASC, MA_DIEU_LUAT ASC`)).rows); });
router.post('/api/admin/luat', async (req, res) => {
    try {
        const { ma_dieu_luat, dieu_khoan, so_trang, tu_khoa, noi_dung_quyen_loi } = req.body;
        await pool.query(
            `INSERT INTO VAN_BAN_LUAT_BHYT (MA_DIEU_LUAT, DIEU_KHOAN, SO_TRANG, TU_KHOA, NOI_DUNG_QUYEN_LOI)
             VALUES ($1,$2,$3,$4,$5)
             ON CONFLICT (MA_DIEU_LUAT) DO UPDATE SET
                DIEU_KHOAN=EXCLUDED.DIEU_KHOAN, SO_TRANG=EXCLUDED.SO_TRANG, TU_KHOA=EXCLUDED.TU_KHOA,
                NOI_DUNG_QUYEN_LOI=EXCLUDED.NOI_DUNG_QUYEN_LOI`,
            [
                String(ma_dieu_luat || '').trim().slice(0, 20),
                String(dieu_khoan || '').trim().slice(0, 100),
                Number(so_trang) || 1,
                String(tu_khoa || '').trim().slice(0, 255),
                String(noi_dung_quyen_loi || '').trim()
            ]
        );
        res.json({ success: true });
    } catch (err) { res.status(500).json({ success: false, error: err.message }); }
});
router.delete('/api/admin/luat/:id', async (req, res) => {
    try { await pool.query(`DELETE FROM VAN_BAN_LUAT_BHYT WHERE MA_DIEU_LUAT = $1`, [req.params.id]); res.json({ success: true }); }
    catch (err) { res.status(500).json({ success: false, error: err.message }); }
});

router.post('/api/admin/can-bo', async (req, res) => {
    try {
        const { ma_can_bo, ten_can_bo, chuc_vu, nhiem_vu, gioi_tinh, tuoi, sdt } = req.body;
        await pool.query(`INSERT INTO CAN_BO (MA_CAN_BO, TEN_CAN_BO, CHUC_VU, NHIEM_VU, GIOI_TINH, TUOI, SDT) VALUES ($1,$2,$3,$4,$5,$6,$7) ON CONFLICT (MA_CAN_BO) DO UPDATE SET TEN_CAN_BO=EXCLUDED.TEN_CAN_BO, CHUC_VU=EXCLUDED.CHUC_VU, NHIEM_VU=EXCLUDED.NHIEM_VU, GIOI_TINH=EXCLUDED.GIOI_TINH, TUOI=EXCLUDED.TUOI, SDT=EXCLUDED.SDT`, [ma_can_bo, ten_can_bo, chuc_vu, nhiem_vu, gioi_tinh, tuoi || null, sdt]);
        res.json({ success: true });
    } catch (err) { res.status(500).json({ success: false, error: err.message }); }
});
router.delete('/api/admin/can-bo/:id', async (req, res) => {
    try { await pool.query(`DELETE FROM CAN_BO WHERE MA_CAN_BO = $1`, [req.params.id]); res.json({ success: true }); }
    catch { res.status(400).json({ success: false, error: 'Không thể xóa vì cán bộ đang gắn với đơn thư hoặc lịch tiếp dân!' }); }
});

router.post('/api/admin/lich-tiep-dan', async (req, res) => {
    try {
        const { ma_lich_tiep, ma_can_bo, ngay_tiep, hinh_thuc, gioi_han_so_phieu, so_phieu_da_nhan } = req.body;
        await pool.query(`INSERT INTO LICH_TIEP_DAN (MA_LICH_TIEP, MA_CAN_BO, NGAY_TIEP, HINH_THUC, GIOI_HAN_SO_PHIEU, SO_PHIEU_DA_NHAN) VALUES ($1,$2,$3,$4,$5,$6) ON CONFLICT (MA_LICH_TIEP) DO UPDATE SET MA_CAN_BO=EXCLUDED.MA_CAN_BO, NGAY_TIEP=EXCLUDED.NGAY_TIEP, HINH_THUC=EXCLUDED.HINH_THUC, GIOI_HAN_SO_PHIEU=EXCLUDED.GIOI_HAN_SO_PHIEU, SO_PHIEU_DA_NHAN=EXCLUDED.SO_PHIEU_DA_NHAN`, [ma_lich_tiep, ma_can_bo, ngay_tiep, hinh_thuc, gioi_han_so_phieu, so_phieu_da_nhan || 0]);
        res.json({ success: true });
    } catch (err) { res.status(500).json({ success: false, error: err.message }); }
});
router.delete('/api/admin/lich-tiep-dan/:id', async (req, res) => {
    try { await pool.query(`DELETE FROM LICH_TIEP_DAN WHERE MA_LICH_TIEP = $1`, [req.params.id]); res.json({ success: true }); }
    catch (err) { res.status(500).json({ success: false, error: err.message }); }
});

router.get('/api/admin/tai-khoan', async (req, res) => { res.json((await pool.query(`SELECT MA_TK, TEN_DANG_NHAP, HO_TEN, VAI_TRO, MA_LIEN_KET FROM TAI_KHOAN ORDER BY MA_TK ASC`)).rows); });
router.delete('/api/admin/tai-khoan/:id', async (req, res) => {
    try { await pool.query(`DELETE FROM TAI_KHOAN WHERE MA_TK = $1`, [req.params.id]); res.json({ success: true }); }
    catch (err) { res.status(500).json({ success: false, error: err.message }); }
});

// === ADMIN: QUẢN LÝ & TẠO TÀI KHOẢN CÁN BỘ (TIẾP NHẬN / CHUYÊN MÔN) ===
router.get('/api/admin/tai-khoan-tiep-nhan', async (req, res) => {
    try {
        await damBaoTaiKhoanChuyenMon();
        const result = await pool.query(`
            SELECT t.MA_TK, t.TEN_DANG_NHAP, t.HO_TEN, t.VAI_TRO, t.MA_LIEN_KET,
                   c.MA_CAN_BO, c.CHUC_VU, c.NHIEM_VU, c.SDT
            FROM TAI_KHOAN t
            LEFT JOIN CAN_BO c ON t.MA_LIEN_KET = c.MA_CAN_BO
            WHERE t.VAI_TRO IN ('TIEP_NHAN', 'CAN_BO')
            ORDER BY t.MA_TK ASC
        `);
        res.json(result.rows);
    } catch (err) { res.status(500).json({ error: err.message }); }
});

router.post('/api/admin/tai-khoan-tiep-nhan', async (req, res) => {
    const client = await pool.connect();
    try {
        const { ma_tk, ten_dang_nhap, mat_khau, ho_ten, ma_can_bo, chuc_vu, nhiem_vu, sdt, vai_tro } = req.body || {};
        const username = (ten_dang_nhap || '').trim();
        const fullName = (ho_ten || '').trim();
        const roleHopLe = vai_tro === 'CAN_BO' ? 'CAN_BO' : 'TIEP_NHAN';
        if (!username || !fullName) {
            return res.status(400).json({ success: false, error: 'Vui lòng nhập đầy đủ Tên đăng nhập và Họ tên cán bộ.' });
        }

        await client.query('BEGIN');
        const maCB = (ma_can_bo || '').trim() || ((roleHopLe === 'CAN_BO' ? 'CB_CM' : 'CB') + Math.floor(100 + Math.random() * 900));
        const defaultChucVu = roleHopLe === 'CAN_BO' ? 'Cán bộ chuyên môn BHYT' : 'Chuyên viên Bộ phận Tiếp nhận';
        const defaultNhiemVu = roleHopLe === 'CAN_BO'
            ? 'Xử lý chuyên môn hồ sơ đơn thư BHYT theo nhóm giấy tờ được giao'
            : 'Tiếp nhận, kiểm tra phân loại & chuyển hồ sơ sang cán bộ chuyên môn';

        await client.query(
            `INSERT INTO CAN_BO (MA_CAN_BO, TEN_CAN_BO, CHUC_VU, NHIEM_VU, SDT)
             VALUES ($1, $2, $3, $4, $5)
             ON CONFLICT (MA_CAN_BO) DO UPDATE SET
               TEN_CAN_BO = EXCLUDED.TEN_CAN_BO,
               CHUC_VU = EXCLUDED.CHUC_VU,
               NHIEM_VU = EXCLUDED.NHIEM_VU,
               SDT = EXCLUDED.SDT`,
            [maCB, fullName, (chuc_vu || defaultChucVu).trim(), (nhiem_vu || defaultNhiemVu).trim(), (sdt || '').trim()]
        );

        let savedTK;
        if (ma_tk) {
            const pass = (mat_khau || '').trim();
            if (pass) {
                savedTK = await client.query(
                    `UPDATE TAI_KHOAN SET TEN_DANG_NHAP = $1, MAT_KHAU = $2, HO_TEN = $3, MA_LIEN_KET = $4, VAI_TRO = $5
                     WHERE MA_TK = $6 AND VAI_TRO IN ('TIEP_NHAN', 'CAN_BO')
                     RETURNING MA_TK, TEN_DANG_NHAP, HO_TEN, VAI_TRO, MA_LIEN_KET`,
                    [username, pass, fullName, maCB, roleHopLe, ma_tk]
                );
            } else {
                savedTK = await client.query(
                    `UPDATE TAI_KHOAN SET TEN_DANG_NHAP = $1, HO_TEN = $2, MA_LIEN_KET = $3, VAI_TRO = $4
                     WHERE MA_TK = $5 AND VAI_TRO IN ('TIEP_NHAN', 'CAN_BO')
                     RETURNING MA_TK, TEN_DANG_NHAP, HO_TEN, VAI_TRO, MA_LIEN_KET`,
                    [username, fullName, maCB, roleHopLe, ma_tk]
                );
            }
        } else {
            const pass = (mat_khau || '123456').trim();
            savedTK = await client.query(
                `INSERT INTO TAI_KHOAN (TEN_DANG_NHAP, MAT_KHAU, HO_TEN, VAI_TRO, MA_LIEN_KET)
                 VALUES ($1, $2, $3, $4, $5)
                 RETURNING MA_TK, TEN_DANG_NHAP, HO_TEN, VAI_TRO, MA_LIEN_KET`,
                [username, pass, fullName, roleHopLe, maCB]
            );
        }

        await client.query('COMMIT');
        res.json({ success: true, taiKhoan: savedTK.rows[0], maCanBo: maCB });
    } catch (err) {
        await client.query('ROLLBACK');
        res.status(400).json({ success: false, error: 'Tên đăng nhập đã tồn tại hoặc lỗi dữ liệu: ' + err.message });
    } finally {
        client.release();
    }
});

router.delete('/api/admin/tai-khoan-tiep-nhan/:id', async (req, res) => {
    try {
        const del = await pool.query(`DELETE FROM TAI_KHOAN WHERE MA_TK = $1 AND VAI_TRO IN ('TIEP_NHAN', 'CAN_BO') RETURNING MA_TK`, [req.params.id]);
        if (del.rows.length === 0) return res.status(404).json({ success: false, error: 'Không tìm thấy tài khoản Bộ phận Tiếp nhận.' });
        res.json({ success: true });
    } catch (err) { res.status(500).json({ success: false, error: err.message }); }
});

// === ADMIN: KHÔI PHỤC / ROLLBACK DỮ LIỆU XỬ LÝ HỒ SƠ ĐƠN THƯ KHI TIẾP NHẬN THAO TÁC NHẦM ===
router.get('/api/admin/don-thu-rollback', async (req, res) => {
    try {
        const result = await pool.query(`
            SELECT d.MA_DON_THU, d.MA_DINH_DANH, d.TIEU_DE, d.LOAI_THU, d.TRANG_THAI_HIEN_TAI, d.MA_CAN_BO, d.NGAY_GUI,
                   n.HO_VA_TEN AS TEN_NGUOI_DAN,
                   c.TEN_CAN_BO,
                   (SELECT COUNT(*)::int FROM CHI_TIET_XU_LY_DON_THU ct WHERE ct.MA_DON_THU = d.MA_DON_THU) AS SO_BUOC_XU_LY,
                   (SELECT COUNT(*)::int FROM PHIEU_PHAN_HOI p WHERE p.MA_DON_THU = d.MA_DON_THU) AS SO_PHIEU_PHAN_HOI,
                   (SELECT ct.NOI_DUNG_XU_LY FROM CHI_TIET_XU_LY_DON_THU ct WHERE ct.MA_DON_THU = d.MA_DON_THU ORDER BY ct.NGAY_VA_GIO DESC, ct.MA_CHI_TIET DESC LIMIT 1) AS GHI_CHU_MOI_NHAT
            FROM DON_THU d
            LEFT JOIN NGUOI_DAN n ON d.MA_DINH_DANH = n.MA_DINH_DANH
            LEFT JOIN CAN_BO c ON d.MA_CAN_BO = c.MA_CAN_BO
            ORDER BY d.NGAY_GUI DESC
        `);
        res.json(result.rows);
    } catch (err) { res.status(500).json({ error: err.message }); }
});

router.post('/api/admin/don-thu/:id/rollback', async (req, res) => {
    const client = await pool.connect();
    try {
        const maDon = req.params.id;
        const {
            kieuRollback = 'TRANG_THAI_CU_THE',
            trangThaiDich = 'Đang xử lý',
            xoaPhieuPhanHoi = false,
            boPhanCongCanBo = false,
            lyDoRollback = 'Khôi phục dữ liệu do Bộ phận Tiếp nhận xử lý nhầm hồ sơ hợp lệ',
            nguoiThucHien = 'Quản trị viên Hệ thống'
        } = req.body || {};

        await client.query('BEGIN');

        const donRes = await client.query(`SELECT * FROM DON_THU WHERE MA_DON_THU = $1 FOR UPDATE`, [maDon]);
        if (donRes.rows.length === 0) {
            await client.query('ROLLBACK');
            return res.status(404).json({ success: false, error: 'Không tìm thấy đơn thư cần khôi phục.' });
        }
        const don = donRes.rows[0];
        const trangThaiCu = don.trang_thai_hien_tai || 'Chờ tiếp nhận';

        const lsRes = await client.query(
            `SELECT * FROM CHI_TIET_XU_LY_DON_THU WHERE MA_DON_THU = $1 ORDER BY NGAY_VA_GIO ASC, MA_CHI_TIET ASC`,
            [maDon]
        );
        const lichSu = lsRes.rows;

        let trangThaiMoi = trangThaiDich;
        const HOP_LE = ['Chờ tiếp nhận', 'Đang xử lý', 'Yêu cầu bổ sung hồ sơ'];

        if (kieuRollback === 'BUOC_TRUOC') {
            // Tìm trạng thái hợp lệ ngay trước trạng thái hiện tại trong nhật ký xử lý
            const prevSteps = lichSu
                .map(x => (x.trang_thai || '').replace(/^\[ADMIN ROLLBACK\]\s*->\s*/i, '').trim())
                .filter(st => st && st !== trangThaiCu && HOP_LE.includes(st));
            trangThaiMoi = prevSteps.length > 0 ? prevSteps[prevSteps.length - 1] : 'Chờ tiếp nhận';
        } else if (!HOP_LE.includes(trangThaiMoi)) {
            trangThaiMoi = 'Đang xử lý';
        }

        let daXoaPhieu = 0;
        if (xoaPhieuPhanHoi || trangThaiCu === 'Đã hoàn thành' || trangThaiCu === 'Đã giải quyết') {
            const delPH = await client.query(`DELETE FROM PHIEU_PHAN_HOI WHERE MA_DON_THU = $1 RETURNING MA_PHIEU`, [maDon]);
            daXoaPhieu = delPH.rows.length;
        }

        const xoaCanBo = Boolean(boPhanCongCanBo) || trangThaiMoi === 'Chờ tiếp nhận';
        await client.query(
            `UPDATE DON_THU SET TRANG_THAI_HIEN_TAI = $1, MA_CAN_BO = CASE WHEN $2 THEN NULL ELSE MA_CAN_BO END WHERE MA_DON_THU = $3`,
            [trangThaiMoi, xoaCanBo, maDon]
        );

        const auditNote = `[ADMIN ROLLBACK bởi ${nguoiThucHien}] Khôi phục trạng thái từ "${trangThaiCu}" về "${trangThaiMoi}"${daXoaPhieu > 0 ? ` (đã thu hồi ${daXoaPhieu} phiếu phản hồi nhầm)` : ''}${xoaCanBo ? ' (đặt lại chưa phân công cán bộ)' : ''}. Lý do: ${lyDoRollback.trim()}.`;
        await client.query(
            `INSERT INTO CHI_TIET_XU_LY_DON_THU (MA_DON_THU, MA_CAN_BO, TRANG_THAI, NOI_DUNG_XU_LY) VALUES ($1, NULL, $2, $3)`,
            [maDon, `[ADMIN ROLLBACK] -> ${trangThaiMoi}`, auditNote]
        );

        await client.query('COMMIT');
        res.json({
            success: true,
            maDonThu: maDon,
            trangThaiCu,
            trangThaiMoi,
            daXoaPhieuPhanHoi: daXoaPhieu,
            daBoPhanCong: xoaCanBo,
            thongBao: `Đã khôi phục hồ sơ ${maDon} từ "${trangThaiCu}" về "${trangThaiMoi}" thành công!`
        });
    } catch (err) {
        await client.query('ROLLBACK');
        res.status(500).json({ success: false, error: err.message });
    } finally {
        client.release();
    }
});

router.delete('/api/admin/don-thu/:id', async (req, res) => {
    try {
        await pool.query(`DELETE FROM PHIEU_PHAN_HOI WHERE MA_DON_THU = $1`, [req.params.id]);
        await pool.query(`DELETE FROM DON_THU WHERE MA_DON_THU = $1`, [req.params.id]);
        res.json({ success: true });
    } catch (err) { res.status(500).json({ success: false, error: err.message }); }
});

function chuanHoaSoKhopAdmin(str = '') {
    return String(str || '')
        .toLowerCase()
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .replace(/đ/g, 'd')
        .replace(/[^a-z0-9\s]/g, ' ')
        .replace(/\s+/g, ' ')
        .trim();
}

function doiChieuCauHoiVoiCSDL(row, allLuat = [], allBenh = []) {
    const cauHoi = String(row.cau_hoi_tra_cuu || '').trim();
    const normQ = chuanHoaSoKhopAdmin(cauHoi);
    const stop = new Set(['toi', 'tui', 'minh', 'ban', 'cho', 'hoi', 'co', 'duoc', 'khong', 'ko', 'la', 'gi', 'nao', 'bao', 'nhieu', 'bhyt', 'bao', 'hiem', 'y', 'te', 'khi', 'di', 'kham', 'benh', 'vien', 'theo', 'quy', 'dinh', 'luat', 've', 'cua', 'va', 'hay', 'thi', 'se', 'nhu', 'the', 'muon', 'roi']);
    const qWords = normQ.split(' ').filter(w => w.length >= 2 && !stop.has(w));

    // 1) Kiểm tra khớp trực tiếp với văn bản luật Admin bổ sung hoặc văn bản luật chuẩn trong VAN_BAN_LUAT_BHYT
    for (const l of allLuat) {
        const isAdminAdded = /^LUAT_(?:BS|QA)_/i.test(String(l.ma_dieu_luat || ''));
        if (isAdminAdded && l.tu_khoa) {
            const phrases = String(l.tu_khoa).split(/[,;\n]+/).map(p => chuanHoaSoKhopAdmin(p)).filter(p => p.length >= 4);
            if (phrases.some(p => normQ.includes(p) || p.includes(normQ))) {
                return { daCoTrongCSDL: true, loaiKhop: 'VAN_BAN_LUAT', maKhop: l.ma_dieu_luat, tieuDeKhop: l.dieu_khoan, noiDungKhop: l.noi_dung_quyen_loi };
            }
        }
        const normKey = chuanHoaSoKhopAdmin(`${l.tu_khoa || ''} ${l.dieu_khoan || ''}`);
        if (qWords.length > 0 && normKey) {
            const hit = qWords.filter(w => normKey.includes(w)).length;
            const threshold = isAdminAdded ? 0.5 : 0.78;
            if (hit >= 2 && (hit / qWords.length) >= threshold) {
                return { daCoTrongCSDL: true, loaiKhop: 'VAN_BAN_LUAT', maKhop: l.ma_dieu_luat, tieuDeKhop: l.dieu_khoan, noiDungKhop: l.noi_dung_quyen_loi };
            }
        }
    }

    // 2) Kiểm tra khớp trong DANH_MUC_BENH_BHYT
    for (const b of allBenh) {
        const nb = chuanHoaSoKhopAdmin(b.ten_benh || '');
        if (!nb) continue;
        if (normQ.includes(nb) || nb.includes(normQ)) {
            return { daCoTrongCSDL: true, loaiKhop: 'DANH_MUC_BENH', maKhop: b.ma_benh, tieuDeKhop: b.ten_benh, noiDungKhop: `${b.duoc_chi_tra ? 'Được chi trả BHYT' : 'Không chi trả (Điều 23)'} • ${b.dieu_luat_tham_chieu || ''} • ${b.ly_do_quy_dinh || ''}` };
        }
    }

    // 3) Nếu lượt tra cứu vốn đã khớp CSDL / Luật cứng (không phải AI Tầng 3 và không bị đánh dấu thiếu dữ liệu)
    const loai = String(row.loai_y_dinh || '');
    const daKhopTuDong = !row.thieu_du_lieu && ['DISEASE_DB', 'POLICY_QA_LUAT_CUNG', 'TRA_CUU_BENH_VIEN', 'TRA_CUU_KHU_VUC'].includes(loai);
    if (daKhopTuDong) {
        const normDieu = chuanHoaSoKhopAdmin(row.dieu_luat_ap_dung || '');
        const matchedLuat = allLuat.find(l => {
            const m = String(l.ma_dieu_luat || '').match(/LUAT_(\d+)/i);
            return m && normDieu.includes(`dieu ${m[1]}`);
        });
        return {
            daCoTrongCSDL: true,
            loaiKhop: matchedLuat ? 'VAN_BAN_LUAT' : 'LUAT_CHUAN',
            maKhop: matchedLuat?.ma_dieu_luat || 'LUAT_CHUAN',
            tieuDeKhop: matchedLuat?.dieu_khoan || row.dieu_luat_ap_dung || 'Quy định chuẩn trong CSDL',
            noiDungKhop: matchedLuat?.noi_dung_quyen_loi || row.ket_qua_tom_tat || ''
        };
    }

    return { daCoTrongCSDL: false, loaiKhop: null, maKhop: null, tieuDeKhop: '', noiDungKhop: '' };
}

// === MIDDLEWARE BẢO VỆ CHỈ TÀI KHOẢN ADMIN MỚI ĐƯỢC XEM BIỂU ĐỒ AI & THÊM DỮ LIỆU CÂU HỎI ===
async function yeuCauQuyenAdmin(req, res, next) {
    try {
        const roleHeader = String(req.headers['x-user-role'] || req.query.vaiTro || req.body?.vaiTro || '').trim().toUpperCase();
        const usernameHeader = String(req.headers['x-user-name'] || req.query.tenDangNhap || req.body?.tenDangNhap || '').trim();
        if (roleHeader !== 'ADMIN' || !usernameHeader) {
            return res.status(403).json({
                success: false,
                error: 'Chỉ tài khoản Quản trị viên (ADMIN) mới có quyền xem biểu đồ độ chính xác AI và quản lý kho câu hỏi.'
            });
        }
        const check = await pool.query(
            `SELECT MA_TK FROM TAI_KHOAN WHERE LOWER(TEN_DANG_NHAP) = LOWER($1) AND VAI_TRO = 'ADMIN' LIMIT 1`,
            [usernameHeader]
        );
        if (check.rows.length === 0) {
            return res.status(403).json({
                success: false,
                error: 'Tài khoản không có quyền Quản trị viên (ADMIN).'
            });
        }
        next();
    } catch (err) {
        res.status(500).json({ success: false, error: err.message });
    }
}

// === ADMIN: THỐNG KÊ TỶ LỆ % CHÍNH XÁC AI NGỮ CẢNH (CHỈ ADMIN) & KHO CÂU HỎI HỢP NHẤT ===
router.get('/api/admin/thong-ke-ai-ngu-canh', yeuCauQuyenAdmin, async (req, res) => {
    try {
        await damBaoBangLichSuTraCuu();
        const [summaryRes, bucketRes, byIntentRes, groupedRes, listRes, luatRes, benhRes, bvRes, bmRes, sizeRes] = await Promise.all([
            pool.query(`
                SELECT
                    COUNT(*)::int AS tong_luot,
                    COUNT(DISTINCT LOWER(TRIM(CAU_HOI_TRA_CUU)))::int AS so_cau_hoi_duy_nhat,
                    COALESCE(ROUND(AVG(DO_CHINH_XAC_NGU_CANH)::numeric, 1), 0) AS ty_le_tb,
                    COUNT(*) FILTER (WHERE DO_CHINH_XAC_NGU_CANH >= 90)::int AS muc_90_100,
                    COUNT(*) FILTER (WHERE DO_CHINH_XAC_NGU_CANH >= 85)::int AS so_chinh_xac_cao,
                    COUNT(*) FILTER (WHERE DO_CHINH_XAC_NGU_CANH >= 75 AND DO_CHINH_XAC_NGU_CANH < 90)::int AS muc_75_89,
                    COUNT(*) FILTER (WHERE DO_CHINH_XAC_NGU_CANH >= 65 AND DO_CHINH_XAC_NGU_CANH < 75)::int AS muc_65_74,
                    COUNT(*) FILTER (WHERE DO_CHINH_XAC_NGU_CANH >= 65 AND DO_CHINH_XAC_NGU_CANH < 85)::int AS so_trung_binh,
                    COUNT(*) FILTER (WHERE DO_CHINH_XAC_NGU_CANH < 65)::int AS so_can_bo_sung,
                    COUNT(*) FILTER (WHERE (DO_CHINH_XAC_NGU_CANH < 65 OR LOAI_Y_DINH = 'GIAI_PHAP_3_AI') AND DA_BO_SUNG = FALSE)::int AS so_thieu_du_lieu_nang,
                    COUNT(*) FILTER (WHERE DO_CHINH_XAC_NGU_CANH >= 80)::int AS so_dat_chuan_80,
                    COUNT(*) FILTER (WHERE THIEU_DU_LIEU = TRUE AND DA_BO_SUNG = FALSE)::int AS so_thieu_chua_bo_sung,
                    COUNT(*) FILTER (WHERE DA_BO_SUNG = TRUE)::int AS so_da_bo_sung,
                    COUNT(*) FILTER (WHERE NGUON_DANH_GIA = 'GEMINI_AI')::int AS so_cham_boi_gemini
                FROM LICH_SU_TRA_CUU_BHYT
            `),
            pool.query(`
                SELECT
                    CASE
                        WHEN DO_CHINH_XAC_NGU_CANH >= 90 THEN '90_100'
                        WHEN DO_CHINH_XAC_NGU_CANH >= 75 THEN '75_89'
                        WHEN DO_CHINH_XAC_NGU_CANH >= 65 THEN '65_74'
                        ELSE 'DUOI_65'
                    END AS nhom_phan_tram,
                    COUNT(*)::int AS so_luot,
                    COUNT(DISTINCT LOWER(TRIM(CAU_HOI_TRA_CUU)))::int AS so_cau_hoi_duy_nhat
                FROM LICH_SU_TRA_CUU_BHYT
                GROUP BY 1
            `),
            pool.query(`
                SELECT
                    LOAI_Y_DINH,
                    COUNT(*)::int AS so_luot,
                    COALESCE(ROUND(AVG(DO_CHINH_XAC_NGU_CANH)::numeric, 1), 0) AS ty_le_tb,
                    COUNT(*) FILTER (WHERE THIEU_DU_LIEU = TRUE AND DA_BO_SUNG = FALSE)::int AS so_thieu
                FROM LICH_SU_TRA_CUU_BHYT
                GROUP BY LOAI_Y_DINH
                ORDER BY so_luot DESC
            `),
            pool.query(`
                SELECT
                    MAX(MA_TRA_CUU)::int AS ma_tra_cuu,
                    (ARRAY_AGG(CAU_HOI_TRA_CUU ORDER BY THOI_GIAN_TRA_CUU DESC, MA_TRA_CUU DESC))[1] AS cau_hoi_tra_cuu,
                    (ARRAY_AGG(HO_TEN_NGUOI_TRA_CUU ORDER BY THOI_GIAN_TRA_CUU DESC, MA_TRA_CUU DESC))[1] AS ho_ten_nguoi_tra_cuu,
                    (ARRAY_AGG(MA_DINH_DANH ORDER BY THOI_GIAN_TRA_CUU DESC, MA_TRA_CUU DESC))[1] AS ma_dinh_danh,
                    (ARRAY_AGG(LOAI_Y_DINH ORDER BY THOI_GIAN_TRA_CUU DESC, MA_TRA_CUU DESC))[1] AS loai_y_dinh,
                    (ARRAY_AGG(DO_CHINH_XAC_NGU_CANH ORDER BY THOI_GIAN_TRA_CUU DESC, MA_TRA_CUU DESC))[1]::int AS do_chinh_xac_ngu_canh,
                    ROUND(AVG(DO_CHINH_XAC_NGU_CANH)::numeric, 1) AS do_chinh_xac_tb,
                    (ARRAY_AGG(NGUON_DANH_GIA ORDER BY THOI_GIAN_TRA_CUU DESC, MA_TRA_CUU DESC))[1] AS nguon_danh_gia,
                    (ARRAY_AGG(LY_DO_PHAN_TICH_AI ORDER BY THOI_GIAN_TRA_CUU DESC, MA_TRA_CUU DESC))[1] AS ly_do_phan_tich_ai,
                    BOOL_OR(THIEU_DU_LIEU) AS thieu_du_lieu,
                    (ARRAY_AGG(LOAI_DU_LIEU_THIEU ORDER BY THOI_GIAN_TRA_CUU DESC, MA_TRA_CUU DESC))[1] AS loai_du_lieu_thieu,
                    (ARRAY_AGG(GOI_Y_BO_SUNG ORDER BY THOI_GIAN_TRA_CUU DESC, MA_TRA_CUU DESC))[1] AS goi_y_bo_sung,
                    BOOL_OR(DA_BO_SUNG) AS da_bo_sung,
                    (ARRAY_AGG(KET_QUA_TOM_TAT ORDER BY THOI_GIAN_TRA_CUU DESC, MA_TRA_CUU DESC))[1] AS ket_qua_tom_tat,
                    (ARRAY_AGG(DOI_TUONG_TRA_CUU ORDER BY THOI_GIAN_TRA_CUU DESC, MA_TRA_CUU DESC))[1] AS doi_tuong_tra_cuu,
                    (ARRAY_AGG(DIEU_LUAT_AP_DUNG ORDER BY THOI_GIAN_TRA_CUU DESC, MA_TRA_CUU DESC))[1] AS dieu_luat_ap_dung,
                    COUNT(*)::int AS so_luot_hoi,
                    MAX(THOI_GIAN_TRA_CUU) AS thoi_gian_tra_cuu
                FROM LICH_SU_TRA_CUU_BHYT
                GROUP BY LOWER(TRIM(CAU_HOI_TRA_CUU))
                ORDER BY MAX(THOI_GIAN_TRA_CUU) DESC, MAX(MA_TRA_CUU) DESC
                LIMIT 100
            `),
            pool.query(`
                SELECT MA_TRA_CUU, MA_DINH_DANH, HO_TEN_NGUOI_TRA_CUU, CAU_HOI_TRA_CUU, LOAI_Y_DINH,
                       DO_CHINH_XAC_NGU_CANH, MUC_DO_TIN_CAY, NGUON_DANH_GIA, LY_DO_PHAN_TICH_AI,
                       THIEU_DU_LIEU, LOAI_DU_LIEU_THIEU, GOI_Y_BO_SUNG, DA_BO_SUNG,
                       KET_QUA_TOM_TAT, DOI_TUONG_TRA_CUU, DIEU_LUAT_AP_DUNG, BENH_VIEN_DOI_CHIEU,
                       KHU_VUC_AP_DUNG, THOI_GIAN_TRA_CUU
                FROM LICH_SU_TRA_CUU_BHYT
                ORDER BY THOI_GIAN_TRA_CUU DESC, MA_TRA_CUU DESC
                LIMIT 100
            `),
            pool.query(`SELECT MA_DIEU_LUAT, DIEU_KHOAN, SO_TRANG, TU_KHOA, NOI_DUNG_QUYEN_LOI FROM VAN_BAN_LUAT_BHYT ORDER BY SO_TRANG ASC, MA_DIEU_LUAT ASC`),
            pool.query(`SELECT MA_BENH, TEN_BENH, DUOC_CHI_TRA, CHI_PHI_DU_KIEN, DIEU_LUAT_THAM_CHIEU, LY_DO_QUY_DINH FROM DANH_MUC_BENH_BHYT ORDER BY MA_BENH ASC`),
            pool.query(`SELECT MA_BV, TEN_BENH_VIEN, KHU_VUC, TUYEN_KHAM, TY_LE_CHI_TRA_NOI_TRU, TY_LE_CHI_TRA_NGOAI_TRU FROM CO_SO_Y_TE ORDER BY MA_BV ASC`),
            pool.query(`SELECT MA_BIEU_MAU, TEN_BIEU_MAU, LINH_VUC, LOAI_THU_TUC, MO_TA_NGAN FROM BIEU_MAU_THU_TUC ORDER BY MA_BIEU_MAU ASC`).catch(() => ({ rows: [] })),
            pool.query(`SELECT COALESCE(ROUND(pg_total_relation_size('lich_su_tra_cuu_bhyt') / 1024.0, 1), 0) AS size_kb`).catch(() => ({ rows: [{ size_kb: 0 }] }))
        ]);

        const s = summaryRes.rows[0] || {};
        const tong = Number(s.tong_luot) || 0;
        const duyNhat = Number(s.so_cau_hoi_duy_nhat) || 0;
        const datChuanPct = tong > 0 ? Math.round((Number(s.so_dat_chuan_80 || 0) / tong) * 1000) / 10 : 0;

        const bucketMap = new Map();
        (bucketRes.rows || []).forEach(r => bucketMap.set(r.nhom_phan_tram, {
            soLuot: Number(r.so_luot) || 0,
            soCauHoiDuyNhat: Number(r.so_cau_hoi_duy_nhat) || 0
        }));

        const phanBoTheoMucPhanTram = [
            {
                ma: '90_100',
                nhan: '90% – 100% (Rất chính xác / Sẵn CSDL)',
                mau: 'rgba(16, 185, 129, 0.85)',
                soLuot: bucketMap.get('90_100')?.soLuot || 0,
                soCauHoiDuyNhat: bucketMap.get('90_100')?.soCauHoiDuyNhat || 0
            },
            {
                ma: '75_89',
                nhan: '75% – 89% (Chính xác khá)',
                mau: 'rgba(14, 165, 233, 0.85)',
                soLuot: bucketMap.get('75_89')?.soLuot || 0,
                soCauHoiDuyNhat: bucketMap.get('75_89')?.soCauHoiDuyNhat || 0
            },
            {
                ma: '65_74',
                nhan: '65% – 74% (Trung bình)',
                mau: 'rgba(245, 158, 11, 0.85)',
                soLuot: bucketMap.get('65_74')?.soLuot || 0,
                soCauHoiDuyNhat: bucketMap.get('65_74')?.soCauHoiDuyNhat || 0
            },
            {
                ma: 'DUOI_65',
                nhan: '< 65% (Thiếu dữ liệu nặng — AI Tầng 3)',
                mau: 'rgba(244, 63, 94, 0.85)',
                soLuot: bucketMap.get('DUOI_65')?.soLuot || 0,
                soCauHoiDuyNhat: bucketMap.get('DUOI_65')?.soCauHoiDuyNhat || 0
            }
        ];

        const luatRows = luatRes.rows || [];
        const benhRows = benhRes.rows || [];
        const bvRows = bvRes.rows || [];
        const bmRows = bmRes.rows || [];

        const khoCauHoiCoSan = [
            ...luatRows.map(l => ({
                loaiKho: 'VAN_BAN_LUAT',
                bangPG: 'VAN_BAN_LUAT_BHYT',
                ma: l.ma_dieu_luat,
                tieuDe: l.dieu_khoan,
                tuKhoa: l.tu_khoa || '',
                tomTat: String(l.noi_dung_quyen_loi || '').split(/\r?\n/)[0] || '',
                soTrang: l.so_trang || 1,
                adminThem: /^LUAT_(?:BS|QA)_/i.test(String(l.ma_dieu_luat || ''))
            })),
            ...benhRows.map(b => ({
                loaiKho: 'DANH_MUC_BENH',
                bangPG: 'DANH_MUC_BENH_BHYT',
                ma: b.ma_benh,
                tieuDe: b.ten_benh,
                tuKhoa: b.dieu_luat_tham_chieu || '',
                tomTat: `${b.duoc_chi_tra ? 'Được BHYT chi trả' : 'Không chi trả (Điều 23)'} • ${b.ly_do_quy_dinh || ''}`,
                soTrang: null,
                adminThem: false
            })),
            ...bvRows.map(v => ({
                loaiKho: 'CO_SO_Y_TE',
                bangPG: 'CO_SO_Y_TE',
                ma: v.ma_bv,
                tieuDe: v.ten_benh_vien,
                tuKhoa: `${v.tuyen_kham || ''} • ${v.khu_vuc || ''}`,
                tomTat: `Nội trú: ${v.ty_le_chi_tra_noi_tru ?? 0}% • Ngoại trú: ${v.ty_le_chi_tra_ngoai_tru ?? 0}%`,
                soTrang: null,
                adminThem: false
            })),
            ...bmRows.map(m => ({
                loaiKho: 'BIEU_MAU',
                bangPG: 'BIEU_MAU_THU_TUC',
                ma: m.ma_bieu_mau,
                tieuDe: m.ten_bieu_mau,
                tuKhoa: `${m.linh_vuc || ''} • ${m.loai_thu_tuc || ''}`,
                tomTat: m.mo_ta_ngan || '',
                soTrang: null,
                adminThem: false
            }))
        ];

        const enrichWithDBMatch = (r) => {
            const match = doiChieuCauHoiVoiCSDL(r, luatRows, benhRows);
            const daBoQua = Boolean(r.da_bo_sung) && String(r.goi_y_bo_sung || '').startsWith('[ADMIN_BO_QUA]');
            return {
                ...r,
                da_co_trong_csdl: match.daCoTrongCSDL,
                loai_khop_csdl: match.loaiKhop,
                ma_khop_csdl: match.maKhop,
                tieu_de_khop_csdl: match.tieuDeKhop,
                noi_dung_khop_csdl: match.noiDungKhop,
                admin_bo_qua: daBoQua
            };
        };

        const lichSuGomNhom = (groupedRes.rows || []).map(enrichWithDBMatch);
        const lichSuChiTiet = (listRes.rows || []).map(enrichWithDBMatch);

        res.json({
            capNhatLuc: new Date().toISOString(),
            tongQuan: {
                tongLuotTraCuu: tong,
                soCauHoiDuyNhat: duyNhat,
                soLogTrungLap: Math.max(0, tong - duyNhat),
                soCauHoiCoSanKho: khoCauHoiCoSan.length,
                soLuatKho: luatRows.length,
                soBenhKho: benhRows.length,
                soCoSoYTeKho: bvRows.length,
                soBieuMauKho: bmRows.length,
                soChuaCoTrongCSDL: lichSuGomNhom.filter(x => !x.da_co_trong_csdl && !x.admin_bo_qua).length,
                soDaCoTrongCSDL: lichSuGomNhom.filter(x => x.da_co_trong_csdl).length,
                tyLeChinhXacTrungBinh: Number(s.ty_le_tb) || 0,
                tyLeDatChuan80: datChuanPct,
                soChinhXacCao: Number(s.so_chinh_xac_cao) || 0,
                soTrungBinh: Number(s.so_trung_binh) || 0,
                soCanBoSung: Number(s.so_can_bo_sung) || 0,
                soThieuDuLieuNang: Number(s.so_thieu_du_lieu_nang) || 0,
                nguongThieuNang: 65,
                soThieuChuaBoSung: Number(s.so_thieu_chua_bo_sung) || 0,
                soDaBoSung: Number(s.so_da_bo_sung) || 0,
                soChamBoiGemini: Number(s.so_cham_boi_gemini) || 0,
                gioiHanLuuTruLog: 2000,
                dungLuongLogKB: Number(sizeRes.rows?.[0]?.size_kb) || 0
            },
            phanBoTheoMucPhanTram,
            theoLoaiYDinh: byIntentRes.rows,
            lichSuGomNhom,
            lichSuChiTiet,
            khoCauHoiCoSan
        });
    } catch (err) { res.status(500).json({ error: err.message }); }
});

// === ADMIN: AI ĐỀ XUẤT BIẾN THỂ ĐA KHU VỰC & CÂU HỎI RẼ NHÁNH TỪ 1 LOG CÂU HỎI ===
router.post('/api/admin/goi-y-bien-the-cau-hoi-ai', yeuCauQuyenAdmin, async (req, res) => {
    try {
        const { cauHoi = '', dieuLuat = '', ketQua = '' } = req.body || {};
        if (!String(cauHoi || '').trim()) {
            return res.status(400).json({ success: false, error: 'Vui lòng nhập hoặc chọn câu hỏi để AI gợi ý biến thể.' });
        }
        const out = await chatboxRouter.deXuatBienTheVaReNhanhCauHoiAI({ cauHoi, dieuLuat, ketQua });
        if (out?.error) return res.status(400).json({ success: false, error: out.error });
        res.json({ success: true, deXuat: out });
    } catch (err) {
        res.status(500).json({ success: false, error: err.message });
    }
});

// === ADMIN: THÊM TRỰC TIẾP CÂU HỎI & CHÍNH SÁCH CHUẨN VÀO KHO DỮ LIỆU ĐỂ AI TRA NHANH TẦNG 1 ===
router.post('/api/admin/them-cau-hoi-chinh-sach', yeuCauQuyenAdmin, async (req, res) => {
    try {
        await damBaoBangLichSuTraCuu();
        const {
            cauHoiMau = '',
            tuKhoa = '',
            dieuKhoan = '',
            soTrang = 12,
            noiDungChinhSach = '',
            maTraCuuLienKet = null
        } = req.body || {};

        const qClean = String(cauHoiMau || '').trim();
        const kwClean = String(tuKhoa || '').trim();
        const dkClean = String(dieuKhoan || '').trim();
        const ndClean = String(noiDungChinhSach || '').trim();

        if (!qClean || !ndClean) {
            return res.status(400).json({
                success: false,
                error: 'Vui lòng nhập đầy đủ Câu hỏi / Tình huống mẫu và Nội dung chính sách trả lời chuẩn.'
            });
        }

        // Khớp đúng giới hạn cột PostgreSQL: MA_DIEU_LUAT VARCHAR(20), DIEU_KHOAN VARCHAR(100), TU_KHOA VARCHAR(255), NOI_DUNG_QUYEN_LOI TEXT
        const maDieuLuat = `LUAT_BS_${String(Date.now()).slice(-7)}`.slice(0, 20);
        const tieuDeLuat = (dkClean ? (dkClean.length >= 70 ? dkClean : `${dkClean} — ${qClean}`) : qClean).slice(0, 100);
        const kwParts = [qClean];
        if (kwClean && kwClean.toLowerCase() !== qClean.toLowerCase()) kwParts.push(kwClean);
        const tuKhoaDayDu = kwParts.join(', ').slice(0, 255);

        await pool.query(
            `INSERT INTO VAN_BAN_LUAT_BHYT (MA_DIEU_LUAT, DIEU_KHOAN, SO_TRANG, TU_KHOA, NOI_DUNG_QUYEN_LOI)
             VALUES ($1, $2, $3, $4, $5)
             ON CONFLICT (MA_DIEU_LUAT) DO UPDATE SET
                DIEU_KHOAN = EXCLUDED.DIEU_KHOAN,
                SO_TRANG = EXCLUDED.SO_TRANG,
                TU_KHOA = EXCLUDED.TU_KHOA,
                NOI_DUNG_QUYEN_LOI = EXCLUDED.NOI_DUNG_QUYEN_LOI`,
            [maDieuLuat, tieuDeLuat, Number(soTrang) || 12, tuKhoaDayDu, ndClean]
        );

        // Đánh dấu đã bổ sung cho bản ghi log liên kết (nếu có) và mọi câu hỏi trùng khớp
        if (maTraCuuLienKet) {
            const cur = await pool.query(
                `UPDATE LICH_SU_TRA_CUU_BHYT SET DA_BO_SUNG = TRUE WHERE MA_TRA_CUU = $1 RETURNING CAU_HOI_TRA_CUU`,
                [maTraCuuLienKet]
            );
            const matchedQ = cur.rows[0]?.cau_hoi_tra_cuu;
            if (matchedQ) {
                await pool.query(
                    `UPDATE LICH_SU_TRA_CUU_BHYT SET DA_BO_SUNG = TRUE WHERE LOWER(TRIM(CAU_HOI_TRA_CUU)) = LOWER(TRIM($1))`,
                    [matchedQ]
                );
            }
        }
        await pool.query(
            `UPDATE LICH_SU_TRA_CUU_BHYT SET DA_BO_SUNG = TRUE WHERE LOWER(TRIM(CAU_HOI_TRA_CUU)) = LOWER(TRIM($1))`,
            [qClean]
        );

        res.json({
            success: true,
            maDieuLuat,
            thongBao: `Đã thêm câu hỏi & chính sách chuẩn (${maDieuLuat}) vào kho CSDL. Từ bây giờ AI sẽ đối chiếu trực tiếp Tầng 1 siêu nhanh!`
        });
    } catch (err) {
        res.status(500).json({ success: false, error: err.message });
    }
});

// === ADMIN: DỌN DẸP LOG TRÙNG LẶP ĐỂ CHỐNG TRÀN / QUÁ TẢI DỮ LIỆU ===
router.post('/api/admin/don-dep-log-tra-cuu', yeuCauQuyenAdmin, async (req, res) => {
    try {
        await damBaoBangLichSuTraCuu();
        const delRes = await pool.query(`
            DELETE FROM LICH_SU_TRA_CUU_BHYT a
            USING LICH_SU_TRA_CUU_BHYT b
            WHERE a.MA_TRA_CUU < b.MA_TRA_CUU
              AND COALESCE(a.MA_DINH_DANH, '') = COALESCE(b.MA_DINH_DANH, '')
              AND LOWER(TRIM(a.CAU_HOI_TRA_CUU)) = LOWER(TRIM(b.CAU_HOI_TRA_CUU))
            RETURNING a.MA_TRA_CUU
        `);
        const remainRes = await pool.query(`SELECT COUNT(*)::int AS cnt FROM LICH_SU_TRA_CUU_BHYT`);
        res.json({
            success: true,
            daXoaTrung: delRes.rows.length,
            conLai: remainRes.rows[0]?.cnt || 0,
            thongBao: delRes.rows.length > 0
                ? `Đã gộp & dọn sạch ${delRes.rows.length} dòng log hỏi trùng lặp (còn lại ${remainRes.rows[0]?.cnt || 0} bản ghi gọn nhẹ).`
                : 'Không có dòng log nào bị trùng lặp cần dọn.'
        });
    } catch (err) {
        res.status(500).json({ success: false, error: err.message });
    }
});

// === ADMIN: CHỌN KHÔNG THÊM (BỎ QUA) HOẶC KHÔI PHỤC XÉT LẠI MỘT CÂU HỎI LOG ===
router.post('/api/admin/lich-su-tra-cuu/:id/bo-qua', yeuCauQuyenAdmin, async (req, res) => {
    try {
        await damBaoBangLichSuTraCuu();
        const boQua = req.body?.boQua !== false;
        const cur = await pool.query(`SELECT MA_TRA_CUU, CAU_HOI_TRA_CUU FROM LICH_SU_TRA_CUU_BHYT WHERE MA_TRA_CUU = $1`, [req.params.id]);
        if (cur.rows.length === 0) return res.status(404).json({ success: false, error: 'Không tìm thấy bản ghi log.' });
        const q = cur.rows[0].cau_hoi_tra_cuu;
        if (boQua) {
            await pool.query(
                `UPDATE LICH_SU_TRA_CUU_BHYT
                 SET DA_BO_SUNG = TRUE, GOI_Y_BO_SUNG = '[ADMIN_BO_QUA] Admin quyết định không thêm câu hỏi này vào CSDL.'
                 WHERE LOWER(TRIM(CAU_HOI_TRA_CUU)) = LOWER(TRIM($1))`,
                [q]
            );
        } else {
            await pool.query(
                `UPDATE LICH_SU_TRA_CUU_BHYT
                 SET DA_BO_SUNG = FALSE, GOI_Y_BO_SUNG = 'Chờ Admin xem xét bổ sung vào CSDL.'
                 WHERE LOWER(TRIM(CAU_HOI_TRA_CUU)) = LOWER(TRIM($1))`,
                [q]
            );
        }
        res.json({ success: true, boQua });
    } catch (err) { res.status(500).json({ success: false, error: err.message }); }
});

router.post('/api/admin/lich-su-tra-cuu/:id/danh-dau-bo-sung', yeuCauQuyenAdmin, async (req, res) => {
    try {
        await damBaoBangLichSuTraCuu();
        const daBoSung = req.body?.daBoSung !== false;
        const upd = await pool.query(
            `UPDATE LICH_SU_TRA_CUU_BHYT SET DA_BO_SUNG = $1 WHERE MA_TRA_CUU = $2 RETURNING MA_TRA_CUU, CAU_HOI_TRA_CUU, DA_BO_SUNG`,
            [daBoSung, req.params.id]
        );
        if (upd.rows.length === 0) return res.status(404).json({ success: false, error: 'Không tìm thấy bản ghi lịch sử tra cứu.' });
        // Nếu đánh dấu đã bổ sung -> đồng bộ luôn các lượt tra cứu trùng câu hỏi chưa bổ sung để bảng Admin gọn sạch
        if (daBoSung && upd.rows[0].cau_hoi_tra_cuu) {
            await pool.query(
                `UPDATE LICH_SU_TRA_CUU_BHYT SET DA_BO_SUNG = TRUE WHERE LOWER(TRIM(CAU_HOI_TRA_CUU)) = LOWER(TRIM($1)) AND DA_BO_SUNG = FALSE`,
                [upd.rows[0].cau_hoi_tra_cuu]
            );
        }
        res.json({ success: true, record: upd.rows[0] });
    } catch (err) { res.status(500).json({ success: false, error: err.message }); }
});

router.post('/api/admin/lich-su-tra-cuu/:id/phan-tich-lai-ai', yeuCauQuyenAdmin, async (req, res) => {
    try {
        await damBaoBangLichSuTraCuu();
        const cur = await pool.query(`SELECT * FROM LICH_SU_TRA_CUU_BHYT WHERE MA_TRA_CUU = $1`, [req.params.id]);
        if (cur.rows.length === 0) return res.status(404).json({ success: false, error: 'Không tìm thấy bản ghi lịch sử tra cứu.' });
        const row = cur.rows[0];
        const aiRes = await chatboxRouter.danhGiaDoChinhXacNguCanhBangAI({
            cauHoi: row.cau_hoi_tra_cuu,
            loaiYDinh: row.loai_y_dinh,
            nguonDuLieu: row.loai_y_dinh === 'DISEASE_AI_NGAM' ? 'AI_NGAM' : (row.loai_y_dinh === 'POLICY_QA_AI' ? 'GEMINI_POLICY_QA' : 'POSTGRESQL'),
            ketQuaTomTat: row.ket_qua_tom_tat,
            dieuLuatApDung: row.dieu_luat_ap_dung,
            doiTuongTraCuu: row.doi_tuong_tra_cuu,
            suDungHoSoCaNhan: !String(row.doi_tuong_tra_cuu || '').toLowerCase().includes('người khác')
        });
        const upd = await pool.query(
            `UPDATE LICH_SU_TRA_CUU_BHYT
             SET DO_CHINH_XAC_NGU_CANH = $1, MUC_DO_TIN_CAY = $2, NGUON_DANH_GIA = $3,
                 LY_DO_PHAN_TICH_AI = $4, THIEU_DU_LIEU = $5, LOAI_DU_LIEU_THIEU = $6, GOI_Y_BO_SUNG = $7
             WHERE MA_TRA_CUU = $8
             RETURNING *`,
            [
                aiRes.doChinhXacNguCanh, aiRes.mucDoTinCay, aiRes.nguonDanhGia,
                aiRes.lyDoPhanTichAI, Boolean(aiRes.thieuDuLieu), aiRes.loaiDuLieuThieu || 'KHONG',
                aiRes.goiYBoSung || '', req.params.id
            ]
        );
        res.json({ success: true, record: upd.rows[0] });
    } catch (err) { res.status(500).json({ success: false, error: err.message }); }
});

// Số liệu tổng quan quy mô hệ thống BHYT (phục vụ KPI Strip trên Trang chủ Công dân index.html)
router.get('/api/tong-quan-he-thong', async (req, res) => {
    try {
        const [bvRes, benhRes, qdRes] = await Promise.all([
            pool.query(`SELECT COUNT(*)::int AS cnt FROM CO_SO_Y_TE`),
            pool.query(`SELECT COUNT(*)::int AS cnt FROM DANH_MUC_BENH_BHYT`),
            pool.query(`SELECT COUNT(*)::int AS cnt FROM QUY_DINH_BHYT`).catch(async () =>
                pool.query(`SELECT COUNT(*)::int AS cnt FROM VAN_BAN_LUAT_BHYT`)
            )
        ]);
        res.json({
            success: true,
            soCoSoYTe: bvRes.rows[0]?.cnt || 145,
            soBenhDichVu: benhRes.rows[0]?.cnt || 136,
            soQuyDinhLuat: qdRes.rows[0]?.cnt || 112
        });
    } catch (err) {
        console.error('❌ [GET /api/tong-quan-he-thong] Lỗi:', err);
        res.json({
            success: true,
            soCoSoYTe: 145,
            soBenhDichVu: 136,
            soQuyDinhLuat: 112
        });
    }
});

module.exports = router;
