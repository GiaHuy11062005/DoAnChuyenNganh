const express = require('express');
const router = express.Router();

const { pool, mapMaQuyenLoiSangMucHuong } = require('../db');
const { damBaoTaiKhoanChuyenMon } = require('./don_thu.routes');

// ==========================================================
// TÀI KHOẢN (ĐĂNG NHẬP / ĐĂNG KÝ) & QUẢN TRỊ VIÊN (ADMIN)
// ==========================================================

// ==========================================
// 5. ĐĂNG KÝ / ĐĂNG NHẬP (3 VAI TRÒ)
// ==========================================
router.post('/api/register', async (req, res) => {
    try {
        const { tenDangNhap, matKhau, hoTen, maDinhDanh, diaChi, sdt, noiDangKyKcb, maQuyenLoi, du5NamLienTuc } = req.body;
        const maQL = String(maQuyenLoi || '4');
        const mucHuong = mapMaQuyenLoiSangMucHuong(maQL, 80);
        const noiDK = (noiDangKyKcb || '').trim() || 'Bệnh viện Quận Bình Thạnh';
        const khuVuc = (diaChi || '').trim() || 'TP. Hồ Chí Minh';
        const maThe = 'GD' + maQL + String(maDinhDanh || '').replace(/\D/g, '').slice(-10).padStart(10, '0');

        await pool.query(`INSERT INTO NGUOI_DAN (MA_DINH_DANH, HO_VA_TEN, SDT, DIA_CHI) VALUES ($1, $2, $3, $4) ON CONFLICT (MA_DINH_DANH) DO UPDATE SET HO_VA_TEN = EXCLUDED.HO_VA_TEN, DIA_CHI = EXCLUDED.DIA_CHI`, [maDinhDanh, hoTen, sdt || '', khuVuc]);
        await pool.query(`INSERT INTO HO_SO_BHYT (MA_THE_BHYT, MA_DINH_DANH, MA_QUYEN_LOI, MUC_HUONG_CO_BAN, NOI_DANG_KY_KCB, DU_5_NAM_LIEN_TUC, KHU_VUC_SINH_SONG, LICH_SU_HUONG_QUYEN_LOI) VALUES ($1, $2, $3, $4, $5, $6, $7, $8) ON CONFLICT (MA_THE_BHYT) DO NOTHING`, [maThe, maDinhDanh, maQL, mucHuong, noiDK, Boolean(du5NamLienTuc), khuVuc, `Đăng ký mới thẻ BHYT mức hưởng ${mucHuong}% tại ${noiDK}.`]);
        await pool.query(`INSERT INTO TAI_KHOAN (TEN_DANG_NHAP, MAT_KHAU, HO_TEN, VAI_TRO, MA_LIEN_KET) VALUES ($1, $2, $3, 'NGUOI_DAN', $4)`, [tenDangNhap, matKhau, hoTen, maDinhDanh]);
        res.json({ success: true, message: 'Đăng ký thành công kèm khởi tạo Thẻ BHYT điện tử! Hãy đăng nhập.' });
    } catch (err) { res.status(400).json({ success: false, message: 'Tên đăng nhập đã tồn tại hoặc lỗi dữ liệu: ' + err.message }); }
});

router.post('/api/login', async (req, res) => {
    try {
        await damBaoTaiKhoanChuyenMon();
        const username = String(req.body?.tenDangNhap || '').trim();
        const password = String(req.body?.matKhau || '').trim();
        const result = await pool.query(
            `SELECT t.MA_TK, t.TEN_DANG_NHAP, t.HO_TEN, t.VAI_TRO, t.MA_LIEN_KET,
                    c.CHUC_VU, c.NHIEM_VU
             FROM TAI_KHOAN t
             LEFT JOIN CAN_BO c ON t.MA_LIEN_KET = c.MA_CAN_BO
             WHERE LOWER(TRIM(t.TEN_DANG_NHAP)) = LOWER($1) AND TRIM(t.MAT_KHAU) = $2`,
            [username, password]
        );
        if (result.rows.length === 0) return res.status(401).json({ success: false, message: 'Sai tài khoản hoặc mật khẩu!' });
        const user = { ...result.rows[0] };
        // Tương thích DB cũ: tài khoản tiepnhan* luôn có vai trò TIEP_NHAN (Bộ phận Tiếp nhận)
        if (/^tiepnhan/i.test(user.ten_dang_nhap || '') && user.vai_tro === 'CAN_BO') {
            user.vai_tro = 'TIEP_NHAN';
        }
        res.json({ success: true, user });
    } catch (err) { res.status(500).json({ success: false, message: err.message }); }
});

// ==========================================
// 6. QUẢN TRỊ ADMIN (CRUD TẤT CẢ DANH MỤC)
// ==========================================
router.get('/api/admin/benh-vien', async (req, res) => { res.json((await pool.query(`SELECT * FROM CO_SO_Y_TE ORDER BY MA_BV ASC`)).rows); });
router.post('/api/admin/benh-vien', async (req, res) => {
    try {
        const { ma_bv, ten_benh_vien, khu_vuc, tuyen_kham, ty_le_chi_tra_noi_tru, ty_le_chi_tra_ngoai_tru, khoang_cach_km } = req.body;
        await pool.query(`INSERT INTO CO_SO_Y_TE (MA_BV, TEN_BENH_VIEN, KHU_VUC, TUYEN_KHAM, TY_LE_CHI_TRA_NOI_TRU, TY_LE_CHI_TRA_NGOAI_TRU, KHOANG_CACH_KM) VALUES ($1,$2,$3,$4,$5,$6,$7) ON CONFLICT (MA_BV) DO UPDATE SET TEN_BENH_VIEN=EXCLUDED.TEN_BENH_VIEN, KHU_VUC=EXCLUDED.KHU_VUC, TUYEN_KHAM=EXCLUDED.TUYEN_KHAM, TY_LE_CHI_TRA_NOI_TRU=EXCLUDED.TY_LE_CHI_TRA_NOI_TRU, TY_LE_CHI_TRA_NGOAI_TRU=EXCLUDED.TY_LE_CHI_TRA_NGOAI_TRU, KHOANG_CACH_KM=EXCLUDED.KHOANG_CACH_KM`, [ma_bv, ten_benh_vien, khu_vuc, tuyen_kham, ty_le_chi_tra_noi_tru, ty_le_chi_tra_ngoai_tru, khoang_cach_km]);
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
        await pool.query(`INSERT INTO DANH_MUC_BENH_BHYT (MA_BENH, TEN_BENH, DUOC_CHI_TRA, CHI_PHI_DU_KIEN, LY_DO_QUY_DINH, DIEU_LUAT_THAM_CHIEU, LA_PHAU_THUAT, LA_BENH_HIEM_NGHEO, MA_DIEU_LUAT) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9) ON CONFLICT (MA_BENH) DO UPDATE SET TEN_BENH=EXCLUDED.TEN_BENH, DUOC_CHI_TRA=EXCLUDED.DUOC_CHI_TRA, CHI_PHI_DU_KIEN=EXCLUDED.CHI_PHI_DU_KIEN, LY_DO_QUY_DINH=EXCLUDED.LY_DO_QUY_DINH, DIEU_LUAT_THAM_CHIEU=EXCLUDED.DIEU_LUAT_THAM_CHIEU, LA_PHAU_THUAT=EXCLUDED.LA_PHAU_THUAT, LA_BENH_HIEM_NGHEO=EXCLUDED.LA_BENH_HIEM_NGHEO, MA_DIEU_LUAT=EXCLUDED.MA_DIEU_LUAT`, [ma_benh, ten_benh, Boolean(duoc_chi_tra), Number(chi_phi_du_kien) || 0, ly_do_quy_dinh, dieu_luat_tham_chieu, Boolean(la_phau_thuat), Boolean(la_benh_hiem_ngheo), ma_dieu_luat || null]);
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
        await pool.query(`INSERT INTO VAN_BAN_LUAT_BHYT (MA_DIEU_LUAT, DIEU_KHOAN, SO_TRANG, TU_KHOA, NOI_DUNG_QUYEN_LOI) VALUES ($1,$2,$3,$4,$5) ON CONFLICT (MA_DIEU_LUAT) DO UPDATE SET DIEU_KHOAN=EXCLUDED.DIEU_KHOAN, SO_TRANG=EXCLUDED.SO_TRANG, TU_KHOA=EXCLUDED.TU_KHOA, NOI_DUNG_QUYEN_LOI=EXCLUDED.NOI_DUNG_QUYEN_LOI`, [ma_dieu_luat, dieu_khoan, Number(so_trang) || 1, tu_khoa || '', noi_dung_quyen_loi]);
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

module.exports = router;
