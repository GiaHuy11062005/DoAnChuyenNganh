const express = require('express');
const fs = require('fs');
const path = require('path');
const multer = require('multer');
const router = express.Router();

const UPLOAD_DIR = path.join(__dirname, '..', 'uploads');
if (!fs.existsSync(UPLOAD_DIR)) {
    fs.mkdirSync(UPLOAD_DIR, { recursive: true });
}

const ALLOWED_EXTS = new Set(['.jpg', '.jpeg', '.png', '.webp', '.pdf']);
const ALLOWED_MIMES = new Set(['image/jpeg', 'image/png', 'image/webp', 'application/pdf']);

const storage = multer.diskStorage({
    destination: (req, file, cb) => cb(null, UPLOAD_DIR),
    filename: (req, file, cb) => {
        const ext = path.extname(file.originalname || '').toLowerCase();
        const safeExt = ALLOWED_EXTS.has(ext) ? ext : '';
        const rand = Math.random().toString(36).slice(2, 8);
        cb(null, `ct_${Date.now()}_${rand}${safeExt}`);
    }
});

const upload = multer({
    storage,
    limits: { fileSize: 10 * 1024 * 1024, files: 8 },
    fileFilter: (req, file, cb) => {
        const ext = path.extname(file.originalname || '').toLowerCase();
        const mime = String(file.mimetype || '').toLowerCase();
        if (ALLOWED_EXTS.has(ext) && (!mime || ALLOWED_MIMES.has(mime) || mime === 'application/octet-stream')) {
            return cb(null, true);
        }
        return cb(new Error('Định dạng tệp không hợp lệ! Chỉ chấp nhận hình ảnh (.JPG, .JPEG, .PNG, .WEBP) và tài liệu (.PDF).'));
    }
});

function chayUploadAnToan(middleware) {
    return (req, res, next) => {
        middleware(req, res, (err) => {
            if (!err) return next();
            if (err.code === 'LIMIT_FILE_SIZE') {
                return res.status(400).json({ success: false, error: 'Mỗi tệp tải lên tối đa 10MB. Vui lòng chọn tệp nhẹ hơn.' });
            }
            if (err.code === 'LIMIT_FILE_COUNT') {
                return res.status(400).json({ success: false, error: 'Tối đa 8 tệp chứng từ cho mỗi lần gửi.' });
            }
            return res.status(400).json({ success: false, error: err.message || 'Lỗi tải tệp đính kèm.' });
        });
    };
}

function parseDanhSachTep(rawHinhAnh) {
    if (!rawHinhAnh) return [];
    const str = String(rawHinhAnh).trim();
    if (!str) return [];
    if (str.startsWith('[')) {
        try {
            const arr = JSON.parse(str);
            if (Array.isArray(arr)) {
                return arr.filter(x => x && x.url).map((x, idx) => ({
                    loaiGiayTo: String(x.loaiGiayTo || `Chứng từ #${idx + 1}`),
                    tenTep: String(x.tenTep || path.basename(x.url)),
                    url: String(x.url),
                    kieu: String(x.kieu || (String(x.url).toLowerCase().endsWith('.pdf') ? 'PDF' : 'IMAGE'))
                }));
            }
        } catch {}
    }
    return [{
        loaiGiayTo: 'Chứng từ đính kèm',
        tenTep: path.basename(str),
        url: str,
        kieu: str.toLowerCase().endsWith('.pdf') ? 'PDF' : 'IMAGE'
    }];
}

function taoMucTepTuMulter(files = [], rawLabels = []) {
    const labels = Array.isArray(rawLabels) ? rawLabels : (rawLabels ? [rawLabels] : []);
    return (files || []).map((f, idx) => {
        let original = f.originalname || f.filename;
        try {
            original = Buffer.from(original, 'latin1').toString('utf8');
        } catch {}
        const ext = path.extname(f.filename || original || '').toLowerCase();
        return {
            loaiGiayTo: String(labels[idx] || `Giấy tờ đính kèm #${idx + 1}`).trim(),
            tenTep: original,
            url: `/uploads/${f.filename}`,
            kieu: ext === '.pdf' ? 'PDF' : 'IMAGE'
        };
    });
}

const uploadMemory = multer({
    storage: multer.memoryStorage(),
    limits: { fileSize: 10 * 1024 * 1024, files: 1 },
    fileFilter: (req, file, cb) => {
        const ext = path.extname(file.originalname || '').toLowerCase();
        const mime = String(file.mimetype || '').toLowerCase();
        if (ALLOWED_EXTS.has(ext) && (!mime || ALLOWED_MIMES.has(mime) || mime === 'application/octet-stream')) {
            return cb(null, true);
        }
        return cb(new Error('Định dạng tệp không hợp lệ! Chỉ chấp nhận ảnh (.JPG, .JPEG, .PNG, .WEBP) hoặc tệp .PDF.'));
    }
});

const { pool, NHOM_QUYEN_LOI_CHUAN } = require('../db');
const chatboxRouter = require('../chatbox');

// ==========================================================
// CHỨC NĂNG 2: QUY TRÌNH XỬ LÝ ĐƠN THƯ 2 TUYẾN (TIẾP NHẬN -> CHUYÊN MÔN)
// ==========================================================

// ==========================================
// 4. ĐƠN THƯ, TIẾP CÔNG DÂN, LUÂN CHUYỂN CHUYÊN MÔN & PHẢN HỒI
// (Ràng buộc quy trình chặt chẽ, giữ nguyên đúng các thực thể hiện có trong DB)
// ==========================================
const GIOI_HAN_DON_MOI_NGAY = 3;
const CHUYEN_MON_MAC_DINH = [
    {
        ma_can_bo: 'CB_CM01',
        ten_can_bo: 'Nguyễn Thị Lan',
        ten_dang_nhap: 'chuyenmon1',
        chuc_vu: 'Cán bộ chuyên môn BHYT',
        nhiem_vu: 'Chuyên môn: Thanh toán trực tiếp chi phí BHYT (Hoàn tiền); Khiếu nại mức hưởng / Từ chối thanh toán BHYT',
        sdt: '0903112201'
    },
    {
        ma_can_bo: 'CB_CM02',
        ten_can_bo: 'Trần Quốc Bảo',
        ten_dang_nhap: 'chuyenmon2',
        chuc_vu: 'Cán bộ chuyên môn BHYT',
        nhiem_vu: 'Chuyên môn: Phẫu thuật & Vật tư y tế; Bệnh hiểm nghèo / 5 năm liên tục',
        sdt: '0903112202'
    },
    {
        ma_can_bo: 'CB_CM03',
        ten_can_bo: 'Phạm Thu Hà',
        ten_dang_nhap: 'chuyenmon3',
        chuc_vu: 'Cán bộ chuyên môn BHYT',
        nhiem_vu: 'Chuyên môn: Gia hạn / Chuyển đổi thông tin thẻ BHYT',
        sdt: '0903112203'
    }
];

let chuyenMonSeeded = false;
async function damBaoTaiKhoanChuyenMon() {
    if (chuyenMonSeeded) return;
    try {
        // Mở rộng độ dài các cột văn bản sẵn có sang TEXT & cập nhật CHECK constraint cho vai trò CAN_BO (không thêm bảng/cột mới)
        await pool.query(`ALTER TABLE DON_THU ALTER COLUMN HINH_ANH TYPE TEXT`).catch(() => {});
        await pool.query(`ALTER TABLE DON_THU ALTER COLUMN LOAI_THU TYPE TEXT`).catch(() => {});
        await pool.query(`ALTER TABLE CAN_BO ALTER COLUMN NHIEM_VU TYPE TEXT`).catch(() => {});
        await pool.query(`ALTER TABLE CAN_BO ALTER COLUMN CHUC_VU TYPE TEXT`).catch(() => {});
        await pool.query(`ALTER TABLE TAI_KHOAN DROP CONSTRAINT IF EXISTS tai_khoan_vai_tro_check`).catch(() => {});
        await pool.query(`ALTER TABLE TAI_KHOAN ADD CONSTRAINT tai_khoan_vai_tro_check CHECK (VAI_TRO IN ('NGUOI_DAN', 'TIEP_NHAN', 'CAN_BO', 'ADMIN'))`).catch(() => {});

        // Đồng bộ lại sequence SERIAL của TAI_KHOAN và CHI_TIET_XU_LY_DON_THU phòng trường hợp SQL import chèn sẵn ID thủ công
        await pool.query(
            `SELECT setval(pg_get_serial_sequence('tai_khoan', 'ma_tk'), COALESCE((SELECT MAX(ma_tk) FROM tai_khoan), 1), true)`
        ).catch(() => {});
        await pool.query(
            `SELECT setval(pg_get_serial_sequence('chi_tiet_xu_ly_don_thu', 'ma_chi_tiet'), COALESCE((SELECT MAX(ma_chi_tiet) FROM chi_tiet_xu_ly_don_thu), 1), true)`
        ).catch(() => {});

        let okCount = 0;
        for (const cm of CHUYEN_MON_MAC_DINH) {
            try {
                await pool.query(
                    `INSERT INTO CAN_BO (MA_CAN_BO, TEN_CAN_BO, CHUC_VU, NHIEM_VU, SDT)
                     VALUES ($1, $2, $3, $4, $5)
                     ON CONFLICT (MA_CAN_BO) DO UPDATE SET
                       TEN_CAN_BO = EXCLUDED.TEN_CAN_BO,
                       CHUC_VU = EXCLUDED.CHUC_VU,
                       NHIEM_VU = EXCLUDED.NHIEM_VU`,
                    [cm.ma_can_bo, cm.ten_can_bo, cm.chuc_vu, cm.nhiem_vu, cm.sdt]
                );
            } catch (cbErr) {
                console.error(`[Seed CAN_BO ${cm.ma_can_bo}]`, cbErr.message);
            }

            const exists = await pool.query(`SELECT MA_TK FROM TAI_KHOAN WHERE LOWER(TEN_DANG_NHAP) = LOWER($1)`, [cm.ten_dang_nhap]);
            if (exists.rows.length === 0) {
                try {
                    await pool.query(
                        `INSERT INTO TAI_KHOAN (TEN_DANG_NHAP, MAT_KHAU, HO_TEN, VAI_TRO, MA_LIEN_KET)
                         VALUES ($1, '123456', $2, 'CAN_BO', $3)`,
                        [cm.ten_dang_nhap, cm.ten_can_bo, cm.ma_can_bo]
                    );
                    okCount++;
                } catch (tkErr) {
                    // Dự phòng nếu MA_TK không phải SERIAL hoặc bị lỗi sequence -> chèn bằng MAX(MA_TK) + 1
                    try {
                        const maxRes = await pool.query(`SELECT COALESCE(MAX(MA_TK), 0) + 1 AS next_id FROM TAI_KHOAN`);
                        await pool.query(
                            `INSERT INTO TAI_KHOAN (MA_TK, TEN_DANG_NHAP, MAT_KHAU, HO_TEN, VAI_TRO, MA_LIEN_KET)
                             VALUES ($1, $2, '123456', $3, 'CAN_BO', $4)`,
                            [maxRes.rows[0].next_id, cm.ten_dang_nhap, cm.ten_can_bo, cm.ma_can_bo]
                        );
                        okCount++;
                    } catch (tkErr2) {
                        console.error(`[Seed TAI_KHOAN ${cm.ten_dang_nhap}]`, tkErr.message, '| Fallback:', tkErr2.message);
                    }
                }
            } else {
                okCount++;
            }
        }
        if (okCount === CHUYEN_MON_MAC_DINH.length) {
            chuyenMonSeeded = true;
        }
    } catch (err) {
        console.error('[damBaoTaiKhoanChuyenMon]', err.message);
    }
}

async function kiemTraCanBoTheoMa(dbClient, maCanBo) {
    const code = String(maCanBo || '').trim();
    if (!code) return null;
    const res = await dbClient.query(
        `SELECT c.*, t.VAI_TRO AS VAI_TRO_TK, t.TEN_DANG_NHAP
         FROM CAN_BO c
         LEFT JOIN TAI_KHOAN t ON t.MA_LIEN_KET = c.MA_CAN_BO
         WHERE c.MA_CAN_BO = $1
         LIMIT 1`,
        [code]
    );
    return res.rows[0] || null;
}

async function demDonGuiHomNay(dbClient, maDinhDanh) {
    const r = await dbClient.query(
        `SELECT COUNT(*)::int AS so_don
         FROM DON_THU
         WHERE MA_DINH_DANH = $1 AND NGAY_GUI::date = CURRENT_DATE`,
        [maDinhDanh]
    );
    return Number(r.rows[0]?.so_don || 0);
}

// Tính bộ đếm thời gian chờ / quá hạn xử lý (SLA theo ngày làm việc T2-T6, dựa trực tiếp trên DON_THU.NGAY_GUI)
function tinhThongTinSLA(ngayGui, trangThai) {
    const tt = String(trangThai || 'Chờ tiếp nhận');
    if (tt === 'Đã hoàn thành' || tt === 'Từ chối tiếp nhận') {
        return { soNgayCho: 0, soNgayLamViec: 0, mucSLA: 'HOAN_THANH', nhanSLA: '' };
    }
    const start = ngayGui ? new Date(ngayGui) : new Date();
    const now = new Date();
    if (Number.isNaN(start.getTime())) {
        return { soNgayCho: 0, soNgayLamViec: 0, mucSLA: 'TRONG_HAN', nhanSLA: 'Mới gửi (trong hạn)' };
    }
    const diffDays = Math.max(0, Math.floor((now.getTime() - start.getTime()) / (24 * 60 * 60 * 1000)));
    // Đếm số ngày làm việc (Thứ 2 - Thứ 6) đã trôi qua
    let workingDays = 0;
    const cursor = new Date(start.getTime());
    cursor.setHours(0, 0, 0, 0);
    const todayStart = new Date(now.getTime());
    todayStart.setHours(0, 0, 0, 0);
    while (cursor < todayStart) {
        cursor.setDate(cursor.getDate() + 1);
        const dow = cursor.getDay();
        if (dow !== 0 && dow !== 6) workingDays++;
    }
    if (workingDays >= 3 || diffDays >= 4) {
        return {
            soNgayCho: diffDays,
            soNgayLamViec: workingDays,
            mucSLA: 'QUA_HAN',
            nhanSLA: `Quá hạn ${Math.max(workingDays, 3)} ngày làm việc — Cần ưu tiên`
        };
    }
    if (workingDays === 2) {
        return {
            soNgayCho: diffDays,
            soNgayLamViec: workingDays,
            mucSLA: 'SAP_HAN',
            nhanSLA: 'Đã chờ 2 ngày làm việc'
        };
    }
    return {
        soNgayCho: diffDays,
        soNgayLamViec: workingDays,
        mucSLA: 'TRONG_HAN',
        nhanSLA: diffDays === 0 ? 'Gửi hôm nay (trong hạn)' : 'Đã chờ 1 ngày (trong hạn)'
    };
}

function layBuoiVaNgayVN(dateInput) {
    const dt = dateInput ? new Date(dateInput) : new Date();
    if (Number.isNaN(dt.getTime())) return null;
    const parts = new Intl.DateTimeFormat('en-CA', {
        timeZone: 'Asia/Ho_Chi_Minh',
        year: 'numeric',
        month: '2-digit',
        day: '2-digit',
        hour: '2-digit',
        minute: '2-digit',
        hour12: false
    }).formatToParts(dt);
    const get = (t) => parts.find(p => p.type === t)?.value || '00';
    const dateKey = `${get('year')}-${get('month')}-${get('day')}`;
    const hour = Number(get('hour')) || 0;
    const minute = Number(get('minute')) || 0;
    const buoi = hour < 12 ? 'SANG' : 'CHIEU';
    const nhanBuoi = hour < 12 ? 'Buổi Sáng' : (hour < 18 ? 'Buổi Chiều' : 'Chiều / Ngoài giờ');
    return {
        dateKey,
        gioPhut: `${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')}`,
        buoi,
        nhanBuoi
    };
}

function rutGonChuyenMonCanBo(nhiemVu = '', chucVu = '') {
    const clean = String(nhiemVu || '')
        .replace(/^Chuyên môn:\s*/i, '')
        .trim();
    if (clean) return clean;
    return String(chucVu || 'Cán bộ chuyên môn BHYT').trim();
}

function dinhDangTrangThaiHoatDongHomNay(lastTodayTs, soThaoTacHomNay = 0) {
    if (!lastTodayTs) {
        return {
            dangHoatDong: false,
            mucHoatDong: 'CHUA_HOAT_DONG',
            soPhutTruoc: null,
            soThaoTacHomNay: 0,
            nhanTrangThai: 'Chưa có lịch sử xử lý đơn hôm nay'
        };
    }
    const dt = new Date(lastTodayTs);
    if (Number.isNaN(dt.getTime())) {
        return {
            dangHoatDong: false,
            mucHoatDong: 'CHUA_HOAT_DONG',
            soPhutTruoc: null,
            soThaoTacHomNay: Number(soThaoTacHomNay) || 0,
            nhanTrangThai: 'Chưa xác định thời gian hoạt động'
        };
    }
    const diffMin = Math.max(0, Math.floor((Date.now() - dt.getTime()) / 60000));
    const gioPhut = layBuoiVaNgayVN(dt)?.gioPhut || '';
    let nhan = '';
    if (diffMin === 0) nhan = `Đang hoạt động • Vừa xử lý xong (<1 phút trước)`;
    else if (diffMin < 60) nhan = `Đang hoạt động • ${diffMin} phút trước`;
    else {
        const h = Math.floor(diffMin / 60);
        const m = diffMin % 60;
        nhan = `Hoạt động ${h} giờ${m > 0 ? ` ${m} phút` : ''} trước (${gioPhut})`;
    }
    return {
        dangHoatDong: diffMin <= 45,
        mucHoatDong: diffMin <= 45 ? 'ONLINE' : 'RECENT_TODAY',
        soPhutTruoc: diffMin,
        gioGanNhat: gioPhut,
        soThaoTacHomNay: Number(soThaoTacHomNay) || 0,
        nhanTrangThai: nhan
    };
}

function taoMaLichTKB(dateKey, buoi, maCanBo) {
    // Ràng buộc cột LICH_TIEP_DAN.MA_LICH_TIEP là VARCHAR(20)
    const compactDate = String(dateKey || '').replace(/-/g, '').slice(2, 8); // YYMMDD (6 ký tự)
    const bCode = buoi === 'CHIEU' ? 'C' : 'S';
    const rawCb = String(maCanBo || '').toUpperCase().replace(/[^A-Z0-9_]/g, '');
    const shortCb = rawCb.length <= 10 ? rawCb : rawCb.slice(-10);
    return `T${compactDate}${bCode}_${shortCb}`.slice(0, 20);
}

function parseHinhThucTKB(hinhThuc = '') {
    const raw = String(hinhThuc || '').trim();
    if (!raw.startsWith('TKB|')) return null;
    const parts = raw.split('|');
    const buoi = parts[1] === 'CHIEU' ? 'CHIEU' : 'SANG';
    const ghiChu = (parts.slice(2).join('|') || 'Trực xử lý chuyên môn').trim();
    return { buoi, ghiChu };
}

async function taiTrangThaiHoatDongCanBoHomNay(maCanBoFilter = '') {
    const todayKey = layBuoiVaNgayVN(new Date()).dateKey;
    const res = await pool.query(
        `SELECT c.MA_CAN_BO, c.TEN_CAN_BO, c.CHUC_VU, c.NHIEM_VU, c.SDT,
                t.VAI_TRO AS VAI_TRO_TK, t.TEN_DANG_NHAP,
                act.LAST_TODAY_TS,
                COALESCE(act.SO_THAO_TAC_HOM_NAY, 0)::int AS SO_THAO_TAC_HOM_NAY,
                act.DON_GAN_NHAT,
                COALESCE(cur.SO_DON_DANG_PHU_TRACH, 0)::int AS SO_DON_DANG_PHU_TRACH,
                COALESCE(cur.SO_DON_DANG_XU_LY, 0)::int AS SO_DON_DANG_XU_LY,
                COALESCE(cur.SO_DON_CHO_BO_SUNG, 0)::int AS SO_DON_CHO_BO_SUNG,
                cur.DON_LIEN_QUAN_GAN_NHAT
         FROM CAN_BO c
         LEFT JOIN TAI_KHOAN t ON t.MA_LIEN_KET = c.MA_CAN_BO
         LEFT JOIN LATERAL (
             SELECT
                 MAX(ct.NGAY_VA_GIO) AS LAST_TODAY_TS,
                 COUNT(*)::int AS SO_THAO_TAC_HOM_NAY,
                 (ARRAY_AGG(ct.MA_DON_THU ORDER BY ct.NGAY_VA_GIO DESC, ct.MA_CHI_TIET DESC))[1] AS DON_GAN_NHAT
             FROM CHI_TIET_XU_LY_DON_THU ct
             WHERE ct.MA_CAN_BO = c.MA_CAN_BO
               AND TO_CHAR(ct.NGAY_VA_GIO, 'YYYY-MM-DD') = $2
         ) act ON TRUE
         LEFT JOIN LATERAL (
             SELECT
                 COUNT(*) FILTER (WHERE d.TRANG_THAI_HIEN_TAI IN ('Đang xử lý', 'Yêu cầu bổ sung hồ sơ'))::int AS SO_DON_DANG_PHU_TRACH,
                 COUNT(*) FILTER (WHERE d.TRANG_THAI_HIEN_TAI = 'Đang xử lý')::int AS SO_DON_DANG_XU_LY,
                 COUNT(*) FILTER (WHERE d.TRANG_THAI_HIEN_TAI = 'Yêu cầu bổ sung hồ sơ')::int AS SO_DON_CHO_BO_SUNG,
                 (ARRAY_AGG(d.MA_DON_THU ORDER BY CASE WHEN d.TRANG_THAI_HIEN_TAI = 'Yêu cầu bổ sung hồ sơ' THEN 0 WHEN d.TRANG_THAI_HIEN_TAI = 'Đang xử lý' THEN 1 ELSE 2 END, d.NGAY_GUI DESC))[1] AS DON_LIEN_QUAN_GAN_NHAT
             FROM DON_THU d
             WHERE d.MA_CAN_BO = c.MA_CAN_BO
               AND d.TRANG_THAI_HIEN_TAI IN ('Đang xử lý', 'Yêu cầu bổ sung hồ sơ')
         ) cur ON TRUE
         WHERE (t.VAI_TRO = 'CAN_BO' OR c.MA_CAN_BO LIKE 'CB_CM%')
           AND ($1 = '' OR c.MA_CAN_BO = $1)
         ORDER BY act.LAST_TODAY_TS DESC NULLS LAST, c.MA_CAN_BO ASC`,
        [maCanBoFilter, todayKey]
    );

    return res.rows.map(cb => {
        const hd = dinhDangTrangThaiHoatDongHomNay(cb.last_today_ts, cb.so_thao_tac_hom_nay);
        const soChoBS = Number(cb.so_don_cho_bo_sung) || 0;
        const soDangXL = Number(cb.so_don_dang_xu_ly) || 0;
        const trangThaiHoSo = soChoBS > 0 ? 'CHO_BO_SUNG' : (soDangXL > 0 ? 'DANG_XU_LY' : 'SAN_SANG');
        return {
            ma_can_bo: cb.ma_can_bo,
            ten_can_bo: cb.ten_can_bo,
            chuc_vu: cb.chuc_vu || 'Cán bộ chuyên môn BHYT',
            nhiem_vu: cb.nhiem_vu || '',
            chuyen_mon_ngan: rutGonChuyenMonCanBo(cb.nhiem_vu, cb.chuc_vu),
            sdt: cb.sdt || '',
            ten_dang_nhap: cb.ten_dang_nhap || '',
            so_don_dang_phu_trach: Number(cb.so_don_dang_phu_trach) || 0,
            so_don_dang_xu_ly: soDangXL,
            so_don_cho_bo_sung: soChoBS,
            trangThaiHoSo,
            ma_don_lien_quan: cb.don_lien_quan_gan_nhat || null,
            don_xu_ly_gan_nhat: cb.don_gan_nhat || null,
            last_today_ts: cb.last_today_ts || null,
            ...hd
        };
    });
}

// Lịch xử lý đơn thư & Thời khóa biểu thông minh kéo-thả dành cho Bộ phận Tiếp nhận
router.get('/api/don-thu/lich-tuan', async (req, res) => {
    try {
        await damBaoTaiKhoanChuyenMon();
        const weekOffset = Number(req.query.weekOffset) || 0;
        const maCanBoFilter = String(req.query.maCanBo || '').trim();

        // Tính Thứ 2 -> Chủ nhật theo giờ Việt Nam
        const nowVN = new Date(new Date().toLocaleString('en-US', { timeZone: 'Asia/Ho_Chi_Minh' }));
        const currentDow = nowVN.getDay(); // 0=CN, 1=T2..6=T7
        const diffToMonday = currentDow === 0 ? -6 : (1 - currentDow);
        const monday = new Date(nowVN);
        monday.setHours(0, 0, 0, 0);
        monday.setDate(monday.getDate() + diffToMonday + weekOffset * 7);

        const thuNames = ['Thứ 2', 'Thứ 3', 'Thứ 4', 'Thứ 5', 'Thứ 6', 'Thứ 7', 'Chủ nhật'];
        const todayKey = layBuoiVaNgayVN(new Date()).dateKey;
        const days = [];
        for (let i = 0; i < 7; i++) {
            const d = new Date(monday);
            d.setDate(monday.getDate() + i);
            const y = d.getFullYear();
            const m = String(d.getMonth() + 1).padStart(2, '0');
            const dd = String(d.getDate()).padStart(2, '0');
            const dateKey = `${y}-${m}-${dd}`;
            days.push({
                dateKey,
                thu: thuNames[i],
                ngayHienThi: `${dd}/${m}`,
                ngayDayDu: `${dd}/${m}/${y}`,
                laHomNay: dateKey === todayKey
            });
        }
        const dayKeySet = new Set(days.map(x => x.dateKey));

        const [donRes, lichRes, specialists] = await Promise.all([
            pool.query(
                `SELECT d.*, n.HO_VA_TEN AS TEN_NGUOI_DAN,
                        c.TEN_CAN_BO, c.CHUC_VU AS CHUC_VU_CAN_BO, c.NHIEM_VU AS NHIEM_VU_CAN_BO,
                        (SELECT ct.NGAY_VA_GIO FROM CHI_TIET_XU_LY_DON_THU ct WHERE ct.MA_DON_THU = d.MA_DON_THU ORDER BY ct.NGAY_VA_GIO DESC, ct.MA_CHI_TIET DESC LIMIT 1) AS THOI_GIAN_CAP_NHAT,
                        (SELECT ct.TRANG_THAI FROM CHI_TIET_XU_LY_DON_THU ct WHERE ct.MA_DON_THU = d.MA_DON_THU ORDER BY ct.NGAY_VA_GIO DESC, ct.MA_CHI_TIET DESC LIMIT 1) AS MOC_MOI_NHAT
                 FROM DON_THU d
                 LEFT JOIN NGUOI_DAN n ON d.MA_DINH_DANH = n.MA_DINH_DANH
                 LEFT JOIN CAN_BO c ON d.MA_CAN_BO = c.MA_CAN_BO
                 WHERE d.MA_CAN_BO IS NOT NULL
                   AND ($1 = '' OR d.MA_CAN_BO = $1)
                 ORDER BY d.NGAY_GUI DESC`,
                [maCanBoFilter]
            ),
            pool.query(
                `SELECT l.*, TO_CHAR(l.NGAY_TIEP, 'YYYY-MM-DD') AS NGAY_TIEP_STR,
                        c.TEN_CAN_BO, c.CHUC_VU, c.NHIEM_VU
                 FROM LICH_TIEP_DAN l
                 LEFT JOIN CAN_BO c ON l.MA_CAN_BO = c.MA_CAN_BO
                 WHERE ($1 = '' OR l.MA_CAN_BO = $1)
                 ORDER BY l.NGAY_TIEP ASC, l.MA_LICH_TIEP ASC`,
                [maCanBoFilter]
            ),
            taiTrangThaiHoatDongCanBoHomNay('')
        ]);

        const specialistMap = new Map(specialists.map(s => [s.ma_can_bo, s]));
        const items = [];

        // 1. Các ô Thời khóa biểu phân công kéo-thả (lưu trong bảng LICH_TIEP_DAN với tiền tố TKB|SANG| / TKB|CHIEU|)
        for (const l of lichRes.rows) {
            const dateKey = l.ngay_tiep_str || layBuoiVaNgayVN(l.ngay_tiep)?.dateKey;
            if (!dateKey || !dayKeySet.has(dateKey)) continue;
            const tkb = parseHinhThucTKB(l.hinh_thuc);
            const spInfo = specialistMap.get(l.ma_can_bo) || null;
            if (tkb) {
                items.push({
                    loaiMuc: 'PHAN_CONG_TKB',
                    ma_lich_tiep: l.ma_lich_tiep,
                    dateKey,
                    buoi: tkb.buoi,
                    nhanBuoi: tkb.buoi === 'CHIEU' ? 'Buổi Chiều' : 'Buổi Sáng',
                    ghi_chu: tkb.ghiChu,
                    ma_can_bo: l.ma_can_bo,
                    ten_can_bo: l.ten_can_bo || spInfo?.ten_can_bo || l.ma_can_bo,
                    chuc_vu: l.chuc_vu || spInfo?.chuc_vu || 'Cán bộ chuyên môn BHYT',
                    chuyen_mon_ngan: spInfo?.chuyen_mon_ngan || rutGonChuyenMonCanBo(l.nhiem_vu, l.chuc_vu),
                    dangHoatDong: Boolean(spInfo?.dangHoatDong),
                    mucHoatDong: spInfo?.mucHoatDong || 'CHUA_HOAT_DONG',
                    soPhutTruoc: spInfo?.soPhutTruoc ?? null,
                    soThaoTacHomNay: spInfo?.soThaoTacHomNay || 0,
                    nhanTrangThai: spInfo?.nhanTrangThai || 'Chưa có lịch sử xử lý đơn hôm nay',
                    trangThaiHoSo: spInfo?.trangThaiHoSo || 'SAN_SANG',
                    so_don_cho_bo_sung: spInfo?.so_don_cho_bo_sung || 0,
                    so_don_dang_xu_ly: spInfo?.so_don_dang_xu_ly || 0,
                    ma_don_lien_quan: spInfo?.ma_don_lien_quan || null
                });
            } else {
                items.push({
                    loaiMuc: 'LICH_TRUC',
                    dateKey,
                    buoi: 'SANG',
                    nhanBuoi: 'Buổi Sáng',
                    gioPhut: '07:30',
                    ma_lich_tiep: l.ma_lich_tiep,
                    ma_can_bo: l.ma_can_bo,
                    ten_can_bo: l.ten_can_bo || l.ma_can_bo,
                    hinh_thuc: l.hinh_thuc || 'Trực xử lý hồ sơ',
                    so_phieu: `${l.so_phieu_da_nhan || 0}/${l.gioi_han_so_phieu || 20}`
                });
            }
        }

        // 2. Các đơn thư đang có hoạt động xử lý trong tuần
        for (const d of donRes.rows) {
            const sla = tinhThongTinSLA(d.ngay_gui, d.trang_thai_hien_tai);
            const rawTs = d.thoi_gian_cap_nhat || d.ngay_gui;
            const info = layBuoiVaNgayVN(rawTs);
            if (!info) continue;

            let targetDateKey = info.dateKey;
            let ghimTonDong = false;
            if (!dayKeySet.has(targetDateKey)) {
                if (weekOffset === 0 && d.trang_thai_hien_tai !== 'Đã hoàn thành' && d.trang_thai_hien_tai !== 'Từ chối tiếp nhận' && dayKeySet.has(todayKey)) {
                    targetDateKey = todayKey;
                    ghimTonDong = true;
                } else {
                    continue;
                }
            }

            items.push({
                loaiMuc: 'DON_THU',
                dateKey: targetDateKey,
                buoi: info.buoi,
                nhanBuoi: info.nhanBuoi,
                gioPhut: info.gioPhut,
                ghimTonDong,
                ma_don_thu: d.ma_don_thu,
                tieu_de: d.tieu_de,
                loai_thu: d.loai_thu,
                ten_nguoi_dan: d.ten_nguoi_dan || d.ma_dinh_danh,
                ma_can_bo: d.ma_can_bo,
                ten_can_bo: d.ten_can_bo || d.ma_can_bo,
                trang_thai_hien_tai: d.trang_thai_hien_tai,
                moc_moi_nhat: d.moc_moi_nhat || d.trang_thai_hien_tai,
                sla
            });
        }

        res.json({
            weekOffset,
            todayKey,
            serverTimeVN: layBuoiVaNgayVN(new Date())?.gioPhut || '',
            tuNgay: days[0].ngayDayDu,
            denNgay: days[6].ngayDayDu,
            days,
            specialists,
            items
        });
    } catch (err) { res.status(500).json({ error: err.message }); }
});

// Bộ phận Tiếp nhận kéo thả Cán bộ chuyên môn vào 1 ô Ngày + Buổi trên Thời khóa biểu (lưu trực tiếp vào LICH_TIEP_DAN)
router.post('/api/don-thu/thoi-khoa-bieu/phan-cong', async (req, res) => {
    try {
        await damBaoTaiKhoanChuyenMon();
        const maCanBo = String(req.body?.maCanBo || '').trim();
        const dateKey = String(req.body?.dateKey || '').trim();
        const buoi = String(req.body?.buoi || 'SANG').trim().toUpperCase() === 'CHIEU' ? 'CHIEU' : 'SANG';
        const ghiChu = String(req.body?.ghiChu || 'Trực xử lý chuyên môn').trim().slice(0, 34);
        const moveFromMaLich = String(req.body?.moveFromMaLich || '').trim();

        if (!maCanBo || !/^\d{4}-\d{2}-\d{2}$/.test(dateKey)) {
            return res.status(400).json({ success: false, error: 'Thiếu mã cán bộ hoặc ngày phân công hợp lệ (YYYY-MM-DD).' });
        }

        const cbInfo = await kiemTraCanBoTheoMa(pool, maCanBo);
        if (!cbInfo) {
            return res.status(404).json({ success: false, error: `Không tìm thấy cán bộ chuyên môn ${maCanBo}.` });
        }

        const maLichMoi = taoMaLichTKB(dateKey, buoi, maCanBo);
        const hinhThucVal = `TKB|${buoi}|${ghiChu}`.slice(0, 50);

        if (moveFromMaLich && moveFromMaLich !== maLichMoi) {
            await pool.query(`DELETE FROM LICH_TIEP_DAN WHERE MA_LICH_TIEP = $1`, [moveFromMaLich]);
        }

        await pool.query(
            `INSERT INTO LICH_TIEP_DAN (MA_LICH_TIEP, MA_CAN_BO, NGAY_TIEP, HINH_THUC, GIOI_HAN_SO_PHIEU, SO_PHIEU_DA_NHAN)
             VALUES ($1, $2, $3::date, $4, 20, 0)
             ON CONFLICT (MA_LICH_TIEP) DO UPDATE SET
               MA_CAN_BO = EXCLUDED.MA_CAN_BO,
               NGAY_TIEP = EXCLUDED.NGAY_TIEP,
               HINH_THUC = EXCLUDED.HINH_THUC`,
            [maLichMoi, maCanBo, dateKey, hinhThucVal]
        );

        res.json({
            success: true,
            maLich: maLichMoi,
            maCanBo,
            tenCanBo: cbInfo.ten_can_bo,
            dateKey,
            buoi
        });
    } catch (err) {
        console.error('[POST /api/don-thu/thoi-khoa-bieu/phan-cong]', err);
        res.status(500).json({ success: false, error: `Lỗi CSDL khi xếp lịch: ${err.message}` });
    }
});

// Bộ phận Tiếp nhận kéo thả thẻ ra ngoài lịch biểu -> XÓA HOÀN TOÀN không để lại dấu vết (bên Cán bộ chuyên môn tự mất realtime!)
router.delete('/api/don-thu/thoi-khoa-bieu/:maLich', async (req, res) => {
    try {
        const maLich = String(req.params.maLich || '').trim();
        if (!maLich) return res.status(400).json({ success: false, error: 'Thiếu mã lịch cần gỡ.' });
        const delRes = await pool.query(
            `DELETE FROM LICH_TIEP_DAN WHERE MA_LICH_TIEP = $1 AND HINH_THUC LIKE 'TKB|%'`,
            [maLich]
        );
        res.json({ success: true, deleted: delRes.rowCount > 0, maLich });
    } catch (err) {
        res.status(500).json({ success: false, error: err.message });
    }
});

// Realtime "Lịch trực / Lịch hôm nay" dành riêng cho Cán bộ chuyên môn
// Đồng bộ toàn bộ lịch phân công trong tuần (ưu tiên Hôm nay lên đầu) — khi Tiếp nhận kéo thả ra ngoài sẽ biến mất sạch không dấu vết!
router.get('/api/don-thu/lich-hom-nay-can-bo', async (req, res) => {
    try {
        await damBaoTaiKhoanChuyenMon();
        const maCanBo = String(req.query.maCanBo || '').trim();
        if (!maCanBo) {
            return res.status(400).json({ error: 'Thiếu mã cán bộ chuyên môn.' });
        }

        const nowVNInfo = layBuoiVaNgayVN(new Date());
        const todayKey = nowVNInfo.dateKey;
        const [y, m, d] = todayKey.split('-');
        const nowVNDate = new Date(new Date().toLocaleString('en-US', { timeZone: 'Asia/Ho_Chi_Minh' }));
        const thuMap = ['Chủ nhật', 'Thứ 2', 'Thứ 3', 'Thứ 4', 'Thứ 5', 'Thứ 6', 'Thứ 7'];
        const todayLabel = `${thuMap[nowVNDate.getDay()]}, ${d}/${m}/${y}`;

        // Lấy khung tuần hiện tại (Thứ 2 -> Chủ nhật) và 14 ngày tới để mọi ô Tiếp nhận kéo vào đều hiện ngay bên Cán bộ chuyên môn!
        const currentDow = nowVNDate.getDay();
        const diffToMonday = currentDow === 0 ? -6 : (1 - currentDow);
        const monday = new Date(nowVNDate);
        monday.setHours(0, 0, 0, 0);
        monday.setDate(monday.getDate() + diffToMonday);
        const mondayKey = `${monday.getFullYear()}-${String(monday.getMonth() + 1).padStart(2, '0')}-${String(monday.getDate()).padStart(2, '0')}`;

        const endRange = new Date(monday);
        endRange.setDate(monday.getDate() + 13);
        const endKey = `${endRange.getFullYear()}-${String(endRange.getMonth() + 1).padStart(2, '0')}-${String(endRange.getDate()).padStart(2, '0')}`;

        const [lichRes, spList] = await Promise.all([
            pool.query(
                `SELECT l.MA_LICH_TIEP, l.MA_CAN_BO, TO_CHAR(l.NGAY_TIEP, 'YYYY-MM-DD') AS NGAY_TIEP_STR, l.HINH_THUC,
                        c.TEN_CAN_BO, c.CHUC_VU, c.NHIEM_VU
                 FROM LICH_TIEP_DAN l
                 LEFT JOIN CAN_BO c ON l.MA_CAN_BO = c.MA_CAN_BO
                 WHERE l.MA_CAN_BO = $1
                   AND TO_CHAR(l.NGAY_TIEP, 'YYYY-MM-DD') BETWEEN $2 AND $3
                   AND l.HINH_THUC LIKE 'TKB|%'
                 ORDER BY
                   CASE WHEN TO_CHAR(l.NGAY_TIEP, 'YYYY-MM-DD') = $4 THEN 0 ELSE 1 END,
                   l.NGAY_TIEP ASC,
                   CASE WHEN l.HINH_THUC LIKE 'TKB|SANG|%' THEN 0 ELSE 1 END,
                   l.MA_LICH_TIEP ASC`,
                [maCanBo, mondayKey, endKey, todayKey]
            ),
            taiTrangThaiHoatDongCanBoHomNay(maCanBo)
        ]);

        const sp = spList[0] || null;
        const slots = lichRes.rows.map(row => {
            const tkb = parseHinhThucTKB(row.hinh_thuc);
            const buoi = tkb?.buoi || 'SANG';
            const dateStr = row.ngay_tiep_str;
            const [ry, rm, rd] = String(dateStr || todayKey).split('-');
            const dtObj = new Date(Number(ry), Number(rm) - 1, Number(rd));
            const thuText = thuMap[dtObj.getDay()] || '';
            const laHomNay = dateStr === todayKey;
            return {
                ma_lich_tiep: row.ma_lich_tiep,
                dateKey: dateStr,
                laHomNay,
                thuNgayLabel: laHomNay ? `Hôm nay (${rd}/${rm})` : `${thuText}, ${rd}/${rm}`,
                buoi,
                nhanBuoi: buoi === 'CHIEU' ? '🌤️ Buổi Chiều (13:00 – 17:00)' : '☀️ Buổi Sáng (07:30 – 11:30)',
                khungGio: buoi === 'CHIEU' ? '13:00 – 17:00' : '07:30 – 11:30',
                ghi_chu: tkb?.ghiChu || 'Trực xử lý chuyên môn',
                ma_can_bo: row.ma_can_bo,
                ten_can_bo: row.ten_can_bo || sp?.ten_can_bo || maCanBo,
                chuc_vu: row.chuc_vu || sp?.chuc_vu || 'Cán bộ chuyên môn BHYT',
                chuyen_mon_ngan: sp?.chuyen_mon_ngan || rutGonChuyenMonCanBo(row.nhiem_vu, row.chuc_vu),
                mucHoatDong: sp?.mucHoatDong || 'CHUA_HOAT_DONG',
                nhanTrangThai: sp?.nhanTrangThai || 'Chưa có lịch sử xử lý đơn hôm nay',
                trangThaiHoSo: sp?.trangThaiHoSo || 'SAN_SANG',
                so_don_cho_bo_sung: sp?.so_don_cho_bo_sung || 0,
                so_don_dang_xu_ly: sp?.so_don_dang_xu_ly || 0,
                ma_don_lien_quan: sp?.ma_don_lien_quan || null
            };
        });

        const todaySlots = slots.filter(s => s.laHomNay);

        res.json({
            maCanBo,
            todayKey,
            todayLabel,
            serverTimeVN: nowVNInfo.gioPhut,
            hasScheduleToday: todaySlots.length > 0,
            hasAnySchedule: slots.length > 0,
            todaySlots,
            slots,
            canBoInfo: sp
        });
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

router.get('/api/don-thu/han-muc-ngay', async (req, res) => {
    try {
        const maDinhDanh = String(req.query.maDinhDanh || '').trim();
        if (!maDinhDanh) {
            return res.json({ daGuiHomNay: 0, gioiHanNgay: GIOI_HAN_DON_MOI_NGAY, conLai: GIOI_HAN_DON_MOI_NGAY, coTheGui: true });
        }
        const daGuiHomNay = await demDonGuiHomNay(pool, maDinhDanh);
        const conLai = Math.max(0, GIOI_HAN_DON_MOI_NGAY - daGuiHomNay);
        res.json({
            daGuiHomNay,
            gioiHanNgay: GIOI_HAN_DON_MOI_NGAY,
            conLai,
            coTheGui: conLai > 0
        });
    } catch (err) { res.status(500).json({ error: err.message }); }
});

router.get('/api/don-thu', async (req, res) => {
    try {
        await damBaoTaiKhoanChuyenMon();
        const { loai, linhVuc, trangThai, q, maDinhDanh, maCanBo } = req.query;
        let sql = `
            SELECT d.*, n.HO_VA_TEN AS TEN_NGUOI_DAN,
                   c.TEN_CAN_BO, c.CHUC_VU AS CHUC_VU_CAN_BO, c.NHIEM_VU AS NHIEM_VU_CAN_BO,
                   (SELECT h.MA_THE_BHYT FROM HO_SO_BHYT h WHERE h.MA_DINH_DANH = d.MA_DINH_DANH LIMIT 1) AS MA_THE_BHYT,
                   (SELECT COUNT(*)::int FROM CHI_TIET_XU_LY_DON_THU ct WHERE ct.MA_DON_THU = d.MA_DON_THU) AS SO_COT_MOC,
                   (SELECT ct.TRANG_THAI FROM CHI_TIET_XU_LY_DON_THU ct WHERE ct.MA_DON_THU = d.MA_DON_THU ORDER BY ct.NGAY_VA_GIO DESC, ct.MA_CHI_TIET DESC LIMIT 1) AS MOC_MOI_NHAT,
                   (SELECT ct.NOI_DUNG_XU_LY FROM CHI_TIET_XU_LY_DON_THU ct WHERE ct.MA_DON_THU = d.MA_DON_THU ORDER BY ct.NGAY_VA_GIO DESC, ct.MA_CHI_TIET DESC LIMIT 1) AS GHI_CHU_MOI_NHAT,
                   (SELECT p.MA_PHIEU FROM PHIEU_PHAN_HOI p WHERE p.MA_DON_THU = d.MA_DON_THU ORDER BY p.NGAY_PHAN_HOI DESC LIMIT 1) AS MA_PHIEU_PHAN_HOI,
                   (SELECT p.TIEU_DE FROM PHIEU_PHAN_HOI p WHERE p.MA_DON_THU = d.MA_DON_THU ORDER BY p.NGAY_PHAN_HOI DESC LIMIT 1) AS TIEU_DE_PHAN_HOI,
                   (SELECT p.NOI_DUNG FROM PHIEU_PHAN_HOI p WHERE p.MA_DON_THU = d.MA_DON_THU ORDER BY p.NGAY_PHAN_HOI DESC LIMIT 1) AS NOI_DUNG_PHAN_HOI
            FROM DON_THU d
            LEFT JOIN NGUOI_DAN n ON d.MA_DINH_DANH = n.MA_DINH_DANH
            LEFT JOIN CAN_BO c ON d.MA_CAN_BO = c.MA_CAN_BO
            WHERE 1=1
        `;
        const params = [];
        if (maDinhDanh) { params.push(maDinhDanh); sql += ` AND d.MA_DINH_DANH = $${params.length}`; }
        if (maCanBo) { params.push(maCanBo); sql += ` AND d.MA_CAN_BO = $${params.length}`; }
        if (loai) { params.push(loai); sql += ` AND d.LOAI_THU = $${params.length}`; }
        if (linhVuc) { params.push(linhVuc); sql += ` AND d.LINH_VUC = $${params.length}`; }
        if (trangThai) { params.push(trangThai); sql += ` AND d.TRANG_THAI_HIEN_TAI = $${params.length}`; }
        if (q) { params.push(`%${q}%`); sql += ` AND (d.TIEU_DE ILIKE $${params.length} OR d.MA_DON_THU ILIKE $${params.length} OR d.NOI_DUNG ILIKE $${params.length} OR n.HO_VA_TEN ILIKE $${params.length})`; }
        sql += ` ORDER BY d.NGAY_GUI DESC`;
        const rows = (await pool.query(sql, params)).rows.map(d => ({
            ...d,
            danh_sach_tep: parseDanhSachTep(d.hinh_anh),
            sla: tinhThongTinSLA(d.ngay_gui, d.trang_thai_hien_tai)
        }));
        res.json(rows);
    } catch (err) { res.status(500).json({ error: err.message }); }
});

// Route thống nhất cho cả index.html ({ don, lichSu, phanHoi }) và bhyt.html ({ donThu, lichSuXuLy, phieuPhanHoi })
router.get('/api/don-thu/:id/chi-tiet', async (req, res) => {
    try {
        const { id } = req.params;
        const { vaiTro = '', maCanBo = '' } = req.query;
        const [donRes, lsRes, phRes] = await Promise.all([
            pool.query(
                `SELECT d.*, n.HO_VA_TEN AS TEN_NGUOI_DAN, n.SDT, n.DIA_CHI,
                        (SELECT h.MA_THE_BHYT FROM HO_SO_BHYT h WHERE h.MA_DINH_DANH = d.MA_DINH_DANH LIMIT 1) AS MA_THE_BHYT,
                        c.TEN_CAN_BO, c.CHUC_VU AS CHUC_VU_CAN_BO, c.NHIEM_VU AS NHIEM_VU_CAN_BO
                 FROM DON_THU d
                 LEFT JOIN NGUOI_DAN n ON d.MA_DINH_DANH = n.MA_DINH_DANH
                 LEFT JOIN CAN_BO c ON d.MA_CAN_BO = c.MA_CAN_BO
                 WHERE d.MA_DON_THU = $1`,
                [id]
            ),
            pool.query(
                `SELECT ct.*, c.TEN_CAN_BO, c.CHUC_VU, c.NHIEM_VU
                 FROM CHI_TIET_XU_LY_DON_THU ct
                 LEFT JOIN CAN_BO c ON ct.MA_CAN_BO = c.MA_CAN_BO
                 WHERE ct.MA_DON_THU = $1
                 ORDER BY ct.NGAY_VA_GIO ASC, ct.MA_CHI_TIET ASC`,
                [id]
            ),
            pool.query(
                `SELECT p.*, c.TEN_CAN_BO, c.CHUC_VU
                 FROM PHIEU_PHAN_HOI p
                 LEFT JOIN CAN_BO c ON p.MA_CAN_BO = c.MA_CAN_BO
                 WHERE p.MA_DON_THU = $1
                 ORDER BY p.NGAY_PHAN_HOI DESC`,
                [id]
            )
        ]);
        if (donRes.rows.length === 0) return res.status(404).json({ error: 'Không tìm thấy đơn thư' });
        const donThu = {
            ...donRes.rows[0],
            danh_sach_tep: parseDanhSachTep(donRes.rows[0].hinh_anh),
            sla: tinhThongTinSLA(donRes.rows[0].ngay_gui, donRes.rows[0].trang_thai_hien_tai)
        };
        // Ràng buộc chặt: Cán bộ chuyên môn chỉ xem đúng hồ sơ được chuyển cho mình
        if (vaiTro === 'CAN_BO' && maCanBo && donThu.ma_can_bo && donThu.ma_can_bo !== maCanBo) {
            return res.status(403).json({ error: 'Hồ sơ này không thuộc phân công xử lý của bạn.' });
        }

        // Chỉ trả thông tin Thẻ BHYT cơ bản để cán bộ đối chiếu tuyến & mức hưởng (KHÔNG tự lộ lịch sử bệnh án nhạy cảm)
        let hoSoBHYT = null;
        if (donThu.ma_dinh_danh) {
            try {
                const hsRes = await pool.query(
                    `SELECT * FROM HO_SO_BHYT WHERE MA_DINH_DANH = $1 LIMIT 1`,
                    [donThu.ma_dinh_danh]
                );
                const row = hsRes.rows[0];
                if (row) {
                    const muc = Number(row.muc_huong_co_ban) || 80;
                    const maQL = row.ma_quyen_loi || (String(row.ma_the_bhyt || '').match(/^[A-Z]{2}(\d)/i)?.[1]) || (muc >= 100 ? '2' : (muc >= 95 ? '3' : '4'));
                    hoSoBHYT = {
                        ma_the_bhyt: row.ma_the_bhyt || '',
                        ma_quyen_loi: maQL,
                        muc_huong_co_ban: muc,
                        noi_dang_ky_kcb: row.noi_dang_ky_kcb || '',
                        du_5_nam_lien_tuc: Boolean(row.du_5_nam_lien_tuc),
                        khu_vuc_sinh_song: row.khu_vuc_sinh_song || ''
                    };
                }
            } catch {}
        }

        res.json({
            donThu, hoSoBHYT, lichSuXuLy: lsRes.rows, phieuPhanHoi: phRes.rows,
            don: donThu, lichSu: lsRes.rows, phanHoi: phRes.rows[0] || null
        });
    } catch (err) { res.status(500).json({ error: err.message }); }
});

router.post(
    '/api/don-thu',
    chayUploadAnToan(upload.fields([
        { name: 'filesDinhKem', maxCount: 8 },
        { name: 'fileDinhKem', maxCount: 2 }
    ])),
    async (req, res) => {
    const client = await pool.connect();
    try {
        await damBaoTaiKhoanChuyenMon();
        const maDinhDanh = String(req.body.maDinhDanh || '').trim();
        const hoVaTen = String(req.body.hoVaTen || '').trim();
        const sdt = String(req.body.sdt || '').trim();
        const diaChi = String(req.body.diaChi || '').trim();
        const tieuDe = String(req.body.tieuDe || '').trim();
        const loaiThu = String(req.body.loaiThu || '').trim();
        const linhVuc = String(req.body.linhVuc || 'Bảo hiểm Y tế (BHYT)').trim();
        const noiDung = String(req.body.noiDung || '').trim();
        const nhanAIGoiY = String(req.body.nhanAIGoiY || '').trim();

        // Ràng buộc dữ liệu đầu vào cơ bản, rõ ràng cho người dân
        if (!maDinhDanh || !hoVaTen) {
            return res.status(400).json({ success: false, error: 'Thiếu thông tin CCCD hoặc Họ tên người gửi.' });
        }
        if (tieuDe.length < 5) {
            return res.status(400).json({ success: false, error: 'Tiêu đề đơn cần rõ ràng (ít nhất 5 ký tự).' });
        }
        if (noiDung.length < 15) {
            return res.status(400).json({ success: false, error: 'Vui lòng ghi rõ nội dung sự việc (ít nhất 15 ký tự) để cán bộ có đủ thông tin xem xét.' });
        }
        const loaiChuan = NHOM_QUYEN_LOI_CHUAN.includes(loaiThu) ? loaiThu : NHOM_QUYEN_LOI_CHUAN[0];
        const aiNhan = nhanAIGoiY || loaiChuan;

        await client.query('BEGIN');

        // Khóa giao dịch theo mã định danh công dân để chống gửi song song vượt hạn mức
        await client.query(`SELECT pg_advisory_xact_lock(hashtext($1))`, [maDinhDanh]);

        // RÀNG BUỘC 0 (Bảo vệ phân vùng tài khoản chưa có thẻ BHYT):
        // Với các nhóm đòi hỏi thẻ BHYT đang hiệu lực (Hoàn tiền BHYT, Xác nhận quyền lợi Bệnh hiểm nghèo / 5 năm liên tục) -> kiểm tra HO_SO_BHYT ở Backend!
        const nhomYeuCauTheHieuLuc = [
            NHOM_QUYEN_LOI_CHUAN[0], // Hoàn tiền BHYT
            NHOM_QUYEN_LOI_CHUAN[2]  // Xác nhận 5 năm liên tục / Bệnh hiểm nghèo
        ];
        if (nhomYeuCauTheHieuLuc.includes(loaiChuan)) {
            const hsCheck = await client.query(`SELECT MA_THE_BHYT FROM HO_SO_BHYT WHERE MA_DINH_DANH = $1 LIMIT 1`, [maDinhDanh]);
            if (hsCheck.rows.length === 0) {
                await client.query('ROLLBACK');
                return res.status(400).json({
                    success: false,
                    code: 'CHUA_LIEN_KET_THE_BHYT',
                    error: `Tài khoản của bạn chưa liên kết thẻ BHYT nên chưa thể nộp nhóm đơn "${loaiChuan}". Vui lòng gửi yêu cầu liên kết thẻ BHYT ở Trang cá nhân hoặc chọn Nhóm 4 (Gia hạn / Chuyển đổi / Liên kết thông tin thẻ BHYT) trước.`
                });
            }
        }

        // RÀNG BUỘC 1 (Bắt buộc ở Backend): Giới hạn tối đa 3 đơn thư / ngày trực tiếp bằng PostgreSQL
        const countTodayRes = await client.query(
            `SELECT COUNT(*)::int AS total FROM DON_THU WHERE MA_DINH_DANH = $1 AND NGAY_GUI::date = CURRENT_DATE`,
            [maDinhDanh]
        );
        const daGuiHomNay = Number(countTodayRes.rows[0]?.total || 0);
        if (daGuiHomNay >= GIOI_HAN_DON_MOI_NGAY) {
            await client.query('ROLLBACK');
            return res.status(429).json({
                success: false,
                code: 'VUOT_HAN_MUC_NGAY',
                error: `Bạn đã gửi đủ ${GIOI_HAN_DON_MOI_NGAY}/${GIOI_HAN_DON_MOI_NGAY} đơn trong hôm nay. Để cán bộ kịp xem kỹ từng hồ sơ, bạn vui lòng gửi tiếp vào ngày mai nhé.`,
                hanMuc: { daGuiHomNay, gioiHanNgay: GIOI_HAN_DON_MOI_NGAY, conLai: 0, coTheGui: false }
            });
        }

        // RÀNG BUỘC 2: Chống bấm gửi trùng lặp liên tiếp cùng tiêu đề trong vòng 5 phút
        const dupRes = await client.query(
            `SELECT MA_DON_THU FROM DON_THU
             WHERE MA_DINH_DANH = $1 AND LOWER(TRIM(TIEU_DE)) = LOWER(TRIM($2))
               AND NGAY_GUI >= NOW() - INTERVAL '5 minutes'
             LIMIT 1`,
            [maDinhDanh, tieuDe]
        );
        if (dupRes.rows.length > 0) {
            await client.query('ROLLBACK');
            return res.status(409).json({
                success: false,
                error: `Đơn "${tieuDe}" vừa được bạn gửi trước đó ít phút (Mã: ${dupRes.rows[0].ma_don_thu}). Vui lòng không gửi trùng lặp.`
            });
        }

        const maDonThu = 'DT' + Math.floor(1000 + Math.random() * 9000) + String(Date.now()).slice(-2);
        const uploadedFiles = [
            ...((req.files && req.files.filesDinhKem) || []),
            ...((req.files && req.files.fileDinhKem) || [])
        ];
        const danhSachTep = taoMucTepTuMulter(uploadedFiles, req.body.fileLabels);
        const hinhAnh = danhSachTep.length > 0 ? JSON.stringify(danhSachTep) : null;

        await client.query(
            `INSERT INTO NGUOI_DAN (MA_DINH_DANH, HO_VA_TEN, SDT, DIA_CHI)
             VALUES ($1, $2, $3, $4)
             ON CONFLICT (MA_DINH_DANH) DO NOTHING`,
            [maDinhDanh, hoVaTen, sdt, diaChi]
        );
        await client.query(
            `INSERT INTO DON_THU (MA_DON_THU, MA_DINH_DANH, TIEU_DE, LOAI_THU, LINH_VUC, HINH_ANH, NOI_DUNG, TRANG_THAI_HIEN_TAI)
             VALUES ($1, $2, $3, $4, $5, $6, $7, 'Chờ tiếp nhận')`,
            [maDonThu, maDinhDanh, tieuDe, loaiChuan, linhVuc, hinhAnh, noiDung]
        );
        // Cột mốc 1: Người dân gửi đơn
        const tepNote = danhSachTep.length > 0
            ? ` (Đã nộp ${danhSachTep.length} tệp riêng: ${danhSachTep.map(t => t.loaiGiayTo).join(', ')})`
            : '';
        await client.query(
            `INSERT INTO CHI_TIET_XU_LY_DON_THU (MA_DON_THU, MA_CAN_BO, TRANG_THAI, NOI_DUNG_XU_LY)
             VALUES ($1, NULL, 'Đã gửi đơn', $2)`,
            [maDonThu, `Người dân ${hoVaTen} đã gửi đơn mới thuộc nhóm "${loaiChuan}" lên Bộ phận Tiếp nhận.${tepNote}`]
        );

        await client.query('COMMIT');
        const sauKhiGui = daGuiHomNay + 1;
        res.json({
            success: true,
            maDonThu,
            hanMuc: {
                daGuiHomNay: sauKhiGui,
                gioiHanNgay: GIOI_HAN_DON_MOI_NGAY,
                conLai: Math.max(0, GIOI_HAN_DON_MOI_NGAY - sauKhiGui),
                coTheGui: sauKhiGui < GIOI_HAN_DON_MOI_NGAY
            }
        });
    } catch (err) {
        await client.query('ROLLBACK');
        res.status(500).json({ success: false, error: err.message });
    } finally {
        client.release();
    }
});

// Người dân rút đơn khi đơn thuộc chính mình và đang ở trạng thái "Chờ tiếp nhận"
router.delete('/api/don-thu/:id/rut-don', async (req, res) => {
    const client = await pool.connect();
    try {
        const maDon = String(req.params.id || '').trim();
        const maDinhDanh = String(req.body?.maDinhDanh || req.query?.maDinhDanh || '').trim();
        if (!maDinhDanh) {
            return res.status(400).json({ success: false, error: 'Thiếu thông tin CCCD/Mã định danh người gửi đơn để xác thực quyền rút đơn.' });
        }

        await client.query('BEGIN');
        const donRes = await client.query(`SELECT * FROM DON_THU WHERE MA_DON_THU = $1 FOR UPDATE`, [maDon]);
        if (donRes.rows.length === 0) {
            await client.query('ROLLBACK');
            return res.status(404).json({ success: false, error: 'Không tìm thấy đơn thư cần rút.' });
        }
        const don = donRes.rows[0];
        if (String(don.ma_dinh_danh || '').trim() !== maDinhDanh) {
            await client.query('ROLLBACK');
            return res.status(403).json({ success: false, error: 'Bạn chỉ có quyền rút đơn thư do chính mình gửi.' });
        }
        if (don.trang_thai_hien_tai !== 'Chờ tiếp nhận') {
            await client.query('ROLLBACK');
            return res.status(400).json({
                success: false,
                error: `Không thể rút đơn vì hồ sơ đang ở trạng thái "${don.trang_thai_hien_tai}". Chỉ được rút khi đơn đang "Chờ tiếp nhận".`
            });
        }

        await client.query(`DELETE FROM PHIEU_PHAN_HOI WHERE MA_DON_THU = $1`, [maDon]);
        await client.query(`DELETE FROM CHI_TIET_XU_LY_DON_THU WHERE MA_DON_THU = $1`, [maDon]);
        await client.query(`DELETE FROM DON_THU WHERE MA_DON_THU = $1`, [maDon]);

        const daGuiHomNay = await demDonGuiHomNay(client, maDinhDanh);
        await client.query('COMMIT');

        res.json({
            success: true,
            maDonThu: maDon,
            message: `Đã rút và hủy đơn ${maDon} thành công.`,
            hanMuc: {
                daGuiHomNay,
                gioiHanNgay: GIOI_HAN_DON_MOI_NGAY,
                conLai: Math.max(0, GIOI_HAN_DON_MOI_NGAY - daGuiHomNay),
                coTheGui: daGuiHomNay < GIOI_HAN_DON_MOI_NGAY
            }
        });
    } catch (err) {
        await client.query('ROLLBACK');
        res.status(500).json({ success: false, error: err.message });
    } finally {
        client.release();
    }
});

// Bộ phận Tiếp nhận kiểm tra & chỉnh lại loại đơn nếu chưa đúng nhóm (chỉ khi đơn đang Chờ tiếp nhận)
router.patch('/api/don-thu/:id/kiem-duyet-ai', async (req, res) => {
    try {
        const { loaiThuMoi, maCanBo, ghiChu } = req.body || {};
        if (!NHOM_QUYEN_LOI_CHUAN.includes(loaiThuMoi)) {
            return res.status(400).json({ success: false, error: 'Loại đơn phải thuộc 1 trong 5 nhóm BHYT chuẩn.' });
        }
        const donRes = await pool.query(`SELECT TRANG_THAI_HIEN_TAI FROM DON_THU WHERE MA_DON_THU = $1`, [req.params.id]);
        if (donRes.rows.length === 0) return res.status(404).json({ success: false, error: 'Không tìm thấy đơn.' });
        if (donRes.rows[0].trang_thai_hien_tai !== 'Chờ tiếp nhận') {
            return res.status(400).json({ success: false, error: 'Chỉ được chỉnh phân loại khi đơn đang ở trạng thái "Chờ tiếp nhận".' });
        }

        const cbInfo = await kiemTraCanBoTheoMa(pool, maCanBo);
        const cbCode = cbInfo ? cbInfo.ma_can_bo : null;
        const cbLabel = cbInfo ? `${cbInfo.ten_can_bo} (Mã: ${cbInfo.ma_can_bo})` : 'Bộ phận Tiếp nhận';

        await pool.query(`UPDATE DON_THU SET LOAI_THU = $1 WHERE MA_DON_THU = $2`, [loaiThuMoi, req.params.id]);
        await pool.query(
            `INSERT INTO CHI_TIET_XU_LY_DON_THU (MA_DON_THU, MA_CAN_BO, TRANG_THAI, NOI_DUNG_XU_LY)
             VALUES ($1, $2, 'Đã kiểm tra loại đơn', $3)`,
            [req.params.id, cbCode, `${cbLabel} đã xác nhận loại đơn: "${loaiThuMoi}".${ghiChu ? ' Ghi chú: ' + ghiChu.trim() : ''}`]
        );
        res.json({ success: true });
    } catch (err) { res.status(500).json({ success: false, error: err.message }); }
});

// Bộ phận Tiếp nhận xác nhận nội dung phù hợp -> Tiếp nhận & Luân chuyển sang Cán bộ chuyên môn xử lý
router.post('/api/don-thu/:id/tiep-nhan', async (req, res) => {
    const client = await pool.connect();
    try {
        const maDon = req.params.id;
        const maCanBoChuyenMon = String(req.body.maCanBo || '').trim();
        const maCanBoTiepNhan = String(req.body.maCanBoTiepNhan || '').trim();
        const ghiChu = String(req.body.ghiChu || '').trim();

        if (!maCanBoChuyenMon) {
            return res.status(400).json({ success: false, error: 'Vui lòng chọn Cán bộ chuyên môn phụ trách xử lý đơn này.' });
        }

        await client.query('BEGIN');
        const donRes = await client.query(`SELECT * FROM DON_THU WHERE MA_DON_THU = $1 FOR UPDATE`, [maDon]);
        if (donRes.rows.length === 0) {
            await client.query('ROLLBACK');
            return res.status(404).json({ success: false, error: 'Không tìm thấy đơn thư.' });
        }
        const don = donRes.rows[0];
        if (don.trang_thai_hien_tai !== 'Chờ tiếp nhận') {
            await client.query('ROLLBACK');
            return res.status(400).json({
                success: false,
                error: `Đơn đang ở trạng thái "${don.trang_thai_hien_tai}", không thể tiếp nhận và luân chuyển lại.`
            });
        }

        const cbChuyenMon = await kiemTraCanBoTheoMa(client, maCanBoChuyenMon);
        if (!cbChuyenMon) {
            await client.query('ROLLBACK');
            return res.status(400).json({ success: false, error: 'Không tìm thấy Cán bộ chuyên môn đã chọn.' });
        }
        if (cbChuyenMon.vai_tro_tk && cbChuyenMon.vai_tro_tk !== 'CAN_BO') {
            await client.query('ROLLBACK');
            return res.status(400).json({ success: false, error: 'Chỉ được chuyển hồ sơ cho tài khoản Cán bộ chuyên môn (CAN_BO).' });
        }
        const cbTiepNhan = await kiemTraCanBoTheoMa(client, maCanBoTiepNhan);
        const tenTN = cbTiepNhan ? `${cbTiepNhan.ten_can_bo} (Mã: ${cbTiepNhan.ma_can_bo})` : 'Bộ phận Tiếp nhận';
        const tenCM = `${cbChuyenMon.ten_can_bo} (Mã: ${cbChuyenMon.ma_can_bo})`;

        await client.query(
            `UPDATE DON_THU
             SET MA_CAN_BO = $1, TRANG_THAI_HIEN_TAI = 'Đang xử lý'
             WHERE MA_DON_THU = $2`,
            [cbChuyenMon.ma_can_bo, maDon]
        );

        // Cột mốc 2: Cán bộ tiếp nhận xác nhận nhận đơn
        await client.query(
            `INSERT INTO CHI_TIET_XU_LY_DON_THU (MA_DON_THU, MA_CAN_BO, TRANG_THAI, NOI_DUNG_XU_LY)
             VALUES ($1, $2, 'Bộ phận Tiếp nhận đã nhận đơn', $3)`,
            [maDon, cbTiepNhan ? cbTiepNhan.ma_can_bo : null, `Cán bộ tiếp nhận ${tenTN} đã kiểm tra nội dung đơn phù hợp và tiếp nhận hồ sơ.`]
        );

        // Cột mốc 3: Luân chuyển sang Cán bộ chuyên môn xử lý
        await client.query(
            `INSERT INTO CHI_TIET_XU_LY_DON_THU (MA_DON_THU, MA_CAN_BO, TRANG_THAI, NOI_DUNG_XU_LY)
             VALUES ($1, $2, 'Đã chuyển Cán bộ chuyên môn', $3)`,
            [
                maDon,
                cbChuyenMon.ma_can_bo,
                `${tenTN} đã chuyển hồ sơ đến Cán bộ chuyên môn ${tenCM} để xử lý theo nhóm "${don.loai_thu}".${ghiChu ? ' Ghi chú: ' + ghiChu : ''}`
            ]
        );

        // ĐỒNG BỘ THỜI KHÓA BIỂU THÔNG MINH: Tự động xếp thẻ xanh cho Cán bộ chuyên môn được chọn vào ngày & buổi hiện tại
        // -> hiển thị thống nhất ngay trên Thời khóa biểu Tiếp nhận & Lịch hôm nay Realtime của Cán bộ chuyên môn!
        const nowVN = layBuoiVaNgayVN(new Date());
        const maLichAuto = taoMaLichTKB(nowVN.dateKey, nowVN.buoi, cbChuyenMon.ma_can_bo);
        const hinhThucAuto = `TKB|${nowVN.buoi}|Xử lý ${maDon}`.slice(0, 50);
        await client.query(
            `INSERT INTO LICH_TIEP_DAN (MA_LICH_TIEP, MA_CAN_BO, NGAY_TIEP, HINH_THUC, GIOI_HAN_SO_PHIEU, SO_PHIEU_DA_NHAN)
             VALUES ($1, $2, $3::date, $4, 20, 0)
             ON CONFLICT (MA_LICH_TIEP) DO UPDATE SET
               MA_CAN_BO = EXCLUDED.MA_CAN_BO,
               NGAY_TIEP = EXCLUDED.NGAY_TIEP,
               HINH_THUC = EXCLUDED.HINH_THUC`,
            [maLichAuto, cbChuyenMon.ma_can_bo, nowVN.dateKey, hinhThucAuto]
        );

        await client.query('COMMIT');
        res.json({ success: true, maCanBoChuyenMon: cbChuyenMon.ma_can_bo, tenCanBoChuyenMon: cbChuyenMon.ten_can_bo, maLichAuto });
    } catch (err) {
        await client.query('ROLLBACK');
        res.status(500).json({ success: false, error: err.message });
    } finally {
        client.release();
    }
});

// Bộ phận Tiếp nhận từ chối đơn không phù hợp (chỉ khi đơn đang Chờ tiếp nhận)
router.post('/api/don-thu/:id/tu-choi', async (req, res) => {
    try {
        const lyDo = String(req.body.lyDo || '').trim();
        const maCanBoTiepNhan = String(req.body.maCanBoTiepNhan || req.body.maCanBo || '').trim();
        if (lyDo.length < 6) {
            return res.status(400).json({ success: false, error: 'Vui lòng ghi rõ lý do từ chối (ít nhất 6 ký tự) để người dân biết.' });
        }
        const donRes = await pool.query(`SELECT TRANG_THAI_HIEN_TAI FROM DON_THU WHERE MA_DON_THU = $1`, [req.params.id]);
        if (donRes.rows.length === 0) return res.status(404).json({ success: false, error: 'Không tìm thấy đơn thư.' });
        if (donRes.rows[0].trang_thai_hien_tai !== 'Chờ tiếp nhận') {
            return res.status(400).json({ success: false, error: 'Chỉ được từ chối khi đơn đang ở trạng thái "Chờ tiếp nhận".' });
        }

        const cbTN = await kiemTraCanBoTheoMa(pool, maCanBoTiepNhan);
        const tenTN = cbTN ? `${cbTN.ten_can_bo} (Mã: ${cbTN.ma_can_bo})` : 'Bộ phận Tiếp nhận';

        await pool.query(`UPDATE DON_THU SET TRANG_THAI_HIEN_TAI = 'Từ chối tiếp nhận' WHERE MA_DON_THU = $1`, [req.params.id]);
        await pool.query(
            `INSERT INTO CHI_TIET_XU_LY_DON_THU (MA_DON_THU, MA_CAN_BO, TRANG_THAI, NOI_DUNG_XU_LY)
             VALUES ($1, $2, 'Từ chối tiếp nhận', $3)`,
            [req.params.id, cbTN ? cbTN.ma_can_bo : null, `${tenTN} từ chối tiếp nhận hồ sơ. Lý do: ${lyDo}`]
        );
        res.json({ success: true });
    } catch (err) { res.status(500).json({ success: false, error: err.message }); }
});

// Cán bộ chuyên môn yêu cầu người dân bổ sung giấy tờ còn thiếu (chỉ khi đơn đang Đang xử lý / Yêu cầu bổ sung)
router.post('/api/don-thu/:id/bo-sung-ho-so', async (req, res) => {
    try {
        const { maCanBo, danhSachThieu, ghiChu, vaiTro } = req.body || {};
        if (vaiTro && vaiTro !== 'CAN_BO') {
            return res.status(403).json({ success: false, error: 'Chỉ Cán bộ chuyên môn đang xử lý hồ sơ mới có quyền yêu cầu bổ sung giấy tờ.' });
        }
        const items = Array.isArray(danhSachThieu) ? danhSachThieu.filter(Boolean) : [];
        const note = String(ghiChu || '').trim();
        if (items.length === 0 && !note) {
            return res.status(400).json({ success: false, error: 'Vui lòng chọn ít nhất 1 giấy tờ còn thiếu hoặc nhập hướng dẫn bổ sung.' });
        }

        const donRes = await pool.query(`SELECT * FROM DON_THU WHERE MA_DON_THU = $1`, [req.params.id]);
        if (donRes.rows.length === 0) return res.status(404).json({ success: false, error: 'Không tìm thấy đơn thư.' });
        const don = donRes.rows[0];
        if (don.trang_thai_hien_tai !== 'Đang xử lý' && don.trang_thai_hien_tai !== 'Yêu cầu bổ sung hồ sơ') {
            return res.status(400).json({
                success: false,
                error: `Chỉ Cán bộ chuyên môn mới được yêu cầu bổ sung khi đơn đang xử lý (trạng thái hiện tại: "${don.trang_thai_hien_tai}").`
            });
        }
        if (don.ma_can_bo && maCanBo && don.ma_can_bo !== maCanBo) {
            return res.status(403).json({ success: false, error: 'Hồ sơ này đang thuộc quyền xử lý của cán bộ chuyên môn khác.' });
        }

        const cbInfo = await kiemTraCanBoTheoMa(pool, maCanBo || don.ma_can_bo);
        const cbLabel = cbInfo ? `Cán bộ chuyên môn ${cbInfo.ten_can_bo} (Mã: ${cbInfo.ma_can_bo})` : 'Cán bộ chuyên môn';
        const noiDung = `${cbLabel} yêu cầu bổ sung giấy tờ: ${items.length > 0 ? items.join('; ') : 'Giấy tờ liên quan'}${note ? `. Hướng dẫn: ${note}` : ''}.`;

        await pool.query(
            `UPDATE DON_THU SET TRANG_THAI_HIEN_TAI = 'Yêu cầu bổ sung hồ sơ' WHERE MA_DON_THU = $1`,
            [req.params.id]
        );
        await pool.query(
            `INSERT INTO CHI_TIET_XU_LY_DON_THU (MA_DON_THU, MA_CAN_BO, TRANG_THAI, NOI_DUNG_XU_LY)
             VALUES ($1, $2, 'Yêu cầu bổ sung hồ sơ', $3)`,
            [req.params.id, cbInfo ? cbInfo.ma_can_bo : null, noiDung]
        );
        res.json({ success: true });
    } catch (err) { res.status(500).json({ success: false, error: err.message }); }
});

// Người dân gửi bổ sung hồ sơ khi đơn đang ở trạng thái "Yêu cầu bổ sung hồ sơ" -> tự quay lại "Đang xử lý" cho Cán bộ chuyên môn
router.post(
    '/api/don-thu/:id/nop-bo-sung',
    chayUploadAnToan(upload.array('fileBoSung', 6)),
    async (req, res) => {
    try {
        await damBaoTaiKhoanChuyenMon();
        const maDon = req.params.id;
        const maDinhDanh = String(req.body.maDinhDanh || '').trim();
        const ghiChuBoSung = String(req.body.ghiChuBoSung || '').trim();
        const tepMoiList = taoMucTepTuMulter(req.files || [], req.body.fileLabels);

        if (!ghiChuBoSung && tepMoiList.length === 0) {
            return res.status(400).json({ success: false, error: 'Vui lòng đính kèm giấy tờ mới hoặc ghi chú thông tin bạn bổ sung.' });
        }

        const donRes = await pool.query(`SELECT * FROM DON_THU WHERE MA_DON_THU = $1`, [maDon]);
        if (donRes.rows.length === 0) return res.status(404).json({ success: false, error: 'Không tìm thấy đơn thư.' });
        const don = donRes.rows[0];
        if (maDinhDanh && don.ma_dinh_danh !== maDinhDanh) {
            return res.status(403).json({ success: false, error: 'Bạn chỉ được bổ sung hồ sơ cho đơn của chính mình.' });
        }
        if (don.trang_thai_hien_tai !== 'Yêu cầu bổ sung hồ sơ') {
            return res.status(400).json({ success: false, error: 'Đơn này hiện không nằm trong diện chờ bổ sung hồ sơ.' });
        }

        const tepCuList = parseDanhSachTep(don.hinh_anh);
        const tongHopTep = [...tepCuList, ...tepMoiList];
        const hinhAnhCapNhat = tongHopTep.length > 0 ? JSON.stringify(tongHopTep) : don.hinh_anh;

        await pool.query(
            `UPDATE DON_THU
             SET TRANG_THAI_HIEN_TAI = 'Đang xử lý',
                 HINH_ANH = $1
             WHERE MA_DON_THU = $2`,
            [hinhAnhCapNhat, maDon]
        );
        const moTaTepMoi = tepMoiList.length > 0
            ? ` (Bổ sung ${tepMoiList.length} tệp: ${tepMoiList.map(t => t.loaiGiayTo).join(', ')})`
            : '';
        await pool.query(
            `INSERT INTO CHI_TIET_XU_LY_DON_THU (MA_DON_THU, MA_CAN_BO, TRANG_THAI, NOI_DUNG_XU_LY)
             VALUES ($1, NULL, 'Người dân đã bổ sung hồ sơ', $2)`,
            [
                maDon,
                `Người dân đã gửi bổ sung hồ sơ để Cán bộ chuyên môn tiếp tục xử lý.${ghiChuBoSung ? ' Nội dung bổ sung: ' + ghiChuBoSung : ''}${moTaTepMoi}`
            ]
        );
        res.json({ success: true, danh_sach_tep: tongHopTep });
    } catch (err) { res.status(500).json({ success: false, error: err.message }); }
});

router.post('/api/don-thu/:id/cap-nhat-tien-do', async (req, res) => {
    try {
        const { maCanBo, trangThai, noiDungXuLy } = req.body || {};
        const HOP_LE = ['Đang xử lý', 'Yêu cầu bổ sung hồ sơ'];
        if (!HOP_LE.includes(trangThai)) {
            return res.status(400).json({ success: false, error: 'Trạng thái cập nhật không hợp lệ theo quy trình.' });
        }
        const donRes = await pool.query(`SELECT TRANG_THAI_HIEN_TAI, MA_CAN_BO FROM DON_THU WHERE MA_DON_THU = $1`, [req.params.id]);
        if (donRes.rows.length === 0) return res.status(404).json({ success: false, error: 'Không tìm thấy đơn thư.' });
        const cur = donRes.rows[0].trang_thai_hien_tai;
        if (cur === 'Đã hoàn thành' || cur === 'Từ chối tiếp nhận' || cur === 'Chờ tiếp nhận') {
            return res.status(400).json({ success: false, error: `Không thể cập nhật tiến độ cho đơn đang "${cur}".` });
        }
        const cbInfo = await kiemTraCanBoTheoMa(pool, maCanBo || donRes.rows[0].ma_can_bo);
        await pool.query(`UPDATE DON_THU SET TRANG_THAI_HIEN_TAI = $1 WHERE MA_DON_THU = $2`, [trangThai, req.params.id]);
        await pool.query(
            `INSERT INTO CHI_TIET_XU_LY_DON_THU (MA_DON_THU, MA_CAN_BO, TRANG_THAI, NOI_DUNG_XU_LY) VALUES ($1, $2, $3, $4)`,
            [req.params.id, cbInfo ? cbInfo.ma_can_bo : null, trangThai, noiDungXuLy || 'Cập nhật tiến độ xử lý hồ sơ.']
        );
        res.json({ success: true });
    } catch (err) { res.status(500).json({ success: false, error: err.message }); }
});

// Cán bộ chuyên môn lập Phiếu phản hồi & hoàn tất đơn (chỉ khi đơn đang Đang xử lý)
router.post('/api/don-thu/:id/phan-hoi', async (req, res) => {
    const client = await pool.connect();
    try {
        const maDon = req.params.id;
        const maCanBo = String(req.body.maCanBo || '').trim();
        const vaiTro = String(req.body.vaiTro || '').trim();
        const tieuDeRaw = String(req.body.tieuDe || '').trim();
        const noiDung = String(req.body.noiDung || '').trim();
        const ketQuaDuyet = String(req.body.ketQuaDuyet || 'CHAP_THUAN').trim().toUpperCase() === 'KHONG_CHAP_THUAN'
            ? 'KHONG_CHAP_THUAN'
            : 'CHAP_THUAN';

        if (vaiTro && vaiTro !== 'CAN_BO') {
            return res.status(403).json({ success: false, error: 'Chỉ Cán bộ chuyên môn phụ trách mới có quyền trả kết quả giải quyết.' });
        }

        if (tieuDeRaw.length < 5 || noiDung.length < 10) {
            return res.status(400).json({ success: false, error: 'Vui lòng nhập đầy đủ tiêu đề và nội dung kết quả trả lời (ít nhất 10 ký tự).' });
        }

        const isKhongChapThuan = ketQuaDuyet === 'KHONG_CHAP_THUAN';
        const tieuDeClean = tieuDeRaw.replace(/^\[(Được chấp thuận|Không được chấp thuận)\]\s*/i, '');
        const tieuDe = `${isKhongChapThuan ? '[Không được chấp thuận]' : '[Được chấp thuận]'} ${tieuDeClean}`;

        await client.query('BEGIN');
        const donRes = await client.query(`SELECT * FROM DON_THU WHERE MA_DON_THU = $1 FOR UPDATE`, [maDon]);
        if (donRes.rows.length === 0) {
            await client.query('ROLLBACK');
            return res.status(404).json({ success: false, error: 'Không tìm thấy đơn thư.' });
        }
        const don = donRes.rows[0];
        if (don.trang_thai_hien_tai !== 'Đang xử lý') {
            await client.query('ROLLBACK');
            return res.status(400).json({
                success: false,
                error: `Chỉ được trả kết quả khi đơn đang ở trạng thái "Đang xử lý" (hiện tại: "${don.trang_thai_hien_tai}").`
            });
        }
        if (don.ma_can_bo && maCanBo && don.ma_can_bo !== maCanBo) {
            await client.query('ROLLBACK');
            return res.status(403).json({ success: false, error: 'Chỉ Cán bộ chuyên môn được giao phụ trách hồ sơ này mới được trả kết quả.' });
        }

        const cbInfo = await kiemTraCanBoTheoMa(client, maCanBo || don.ma_can_bo);
        const cbLabel = cbInfo ? `Cán bộ chuyên môn ${cbInfo.ten_can_bo} (Mã: ${cbInfo.ma_can_bo})` : 'Cán bộ chuyên môn';
        const maPhieu = 'PPH' + Math.floor(1000 + Math.random() * 9000) + String(Date.now()).slice(-2);

        await client.query(
            `INSERT INTO PHIEU_PHAN_HOI (MA_PHIEU, MA_DON_THU, MA_CAN_BO, TIEU_DE, NOI_DUNG)
             VALUES ($1, $2, $3, $4, $5)`,
            [maPhieu, maDon, cbInfo ? cbInfo.ma_can_bo : null, tieuDe, noiDung]
        );
        await client.query(`UPDATE DON_THU SET TRANG_THAI_HIEN_TAI = 'Đã hoàn thành' WHERE MA_DON_THU = $1`, [maDon]);
        const trangThaiMoc = isKhongChapThuan ? 'Không được chấp thuận' : 'Đã hoàn thành (Được chấp thuận)';
        const ketLuanLabel = isKhongChapThuan ? 'KHÔNG ĐƯỢC CHẤP THUẬN' : 'ĐƯỢC CHẤP THUẬN';
        await client.query(
            `INSERT INTO CHI_TIET_XU_LY_DON_THU (MA_DON_THU, MA_CAN_BO, TRANG_THAI, NOI_DUNG_XU_LY)
             VALUES ($1, $2, $3, $4)`,
            [maDon, cbInfo ? cbInfo.ma_can_bo : null, trangThaiMoc, `${cbLabel} đã kết luận ${ketLuanLabel} (${maPhieu}): ${noiDung}`]
        );

        await client.query('COMMIT');
        res.json({ success: true, maPhieu, ketQuaDuyet });
    } catch (err) {
        await client.query('ROLLBACK');
        res.status(500).json({ success: false, error: err.message });
    } finally {
        client.release();
    }
});

router.post('/api/phan-hoi/:maPhieu/danh-gia', async (req, res) => {
    try {
        await pool.query(`UPDATE PHIEU_PHAN_HOI SET DANH_GIA_SAO = $1 WHERE MA_PHIEU = $2`, [req.body.sao, req.params.maPhieu]);
        res.json({ success: true });
    } catch (err) { res.status(500).json({ error: err.message }); }
});

router.get('/api/can-bo', async (req, res) => {
    try {
        await damBaoTaiKhoanChuyenMon();
        const r = await pool.query(`
            SELECT c.*, t.VAI_TRO AS VAI_TRO_TK, t.TEN_DANG_NHAP
            FROM CAN_BO c
            LEFT JOIN TAI_KHOAN t ON t.MA_LIEN_KET = c.MA_CAN_BO
            ORDER BY CASE WHEN t.VAI_TRO = 'CAN_BO' THEN 0 ELSE 1 END, c.MA_CAN_BO ASC
        `);
        res.json(r.rows);
    } catch (err) { res.status(500).json({ error: err.message }); }
});

router.get('/api/lich-tiep-dan', async (req, res) => {
    try {
        res.json((await pool.query(`SELECT l.*, c.TEN_CAN_BO, c.CHUC_VU FROM LICH_TIEP_DAN l LEFT JOIN CAN_BO c ON l.MA_CAN_BO = c.MA_CAN_BO ORDER BY l.NGAY_TIEP ASC`)).rows);
    } catch (err) { res.status(500).json({ error: err.message }); }
});

router.get('/api/bieu-mau', async (req, res) => {
    const params = req.query.linhVuc ? [req.query.linhVuc] : [];
    const sql = `SELECT * FROM BIEU_MAU_THU_TUC${params.length ? ' WHERE LINH_VUC = $1' : ''}`;
    res.json((await pool.query(sql, params)).rows);
});

router.get('/api/thong-ke', async (req, res) => {
    try {
        const [theoTrangThai, theoLoaiDon, theoLinhVuc] = await Promise.all([
            pool.query(`SELECT COALESCE(TRANG_THAI_HIEN_TAI, 'Chờ tiếp nhận') AS nhan, COUNT(*)::int AS so_luong FROM DON_THU GROUP BY TRANG_THAI_HIEN_TAI`),
            pool.query(`SELECT COALESCE(LOAI_THU, 'Chưa phân loại') AS nhan, COUNT(*)::int AS so_luong FROM DON_THU GROUP BY LOAI_THU`),
            pool.query(`SELECT COALESCE(LINH_VUC, 'Chưa phân loại') AS nhan, COUNT(*)::int AS so_luong FROM DON_THU GROUP BY LINH_VUC`)
        ]);
        res.json({ theoTrangThai: theoTrangThai.rows, theoLoaiDon: theoLoaiDon.rows, theoLinhVuc: theoLinhVuc.rows });
    } catch (err) { res.status(500).json({ error: err.message }); }
});


// Quét & đối chiếu Bảng kê chi phí khám chữa bệnh (Mẫu 01/BV, 02/BV) / Hóa đơn viện phí bằng AI Vision
router.post('/api/don-thu/quet-bang-ke-ai', chayUploadAnToan(uploadMemory.single('bangKe')), async (req, res) => {
    try {
        if (!req.file || !req.file.buffer) {
            return res.status(400).json({ success: false, error: 'Vui lòng chọn ảnh chụp hoặc tệp PDF bảng kê chi phí để AI quét.' });
        }

        const maDinhDanh = String(req.body?.maDinhDanh || '').trim();
        let hoSo = null;
        if (maDinhDanh) {
            try {
                const hsRes = await pool.query(`SELECT * FROM HO_SO_BHYT WHERE MA_DINH_DANH = $1 LIMIT 1`, [maDinhDanh]);
                hoSo = hsRes.rows[0] || null;
            } catch {}
        }

        const ext = path.extname(req.file.originalname || '').toLowerCase();
        const inferredMime = ext === '.pdf'
            ? 'application/pdf'
            : (ext === '.png' ? 'image/png' : (ext === '.webp' ? 'image/webp' : 'image/jpeg'));
        const mimeType = ALLOWED_MIMES.has(String(req.file.mimetype || '').toLowerCase())
            ? String(req.file.mimetype).toLowerCase()
            : inferredMime;

        let originalName = req.file.originalname || 'bang_ke_chi_phi';
        try {
            originalName = Buffer.from(originalName, 'latin1').toString('utf8');
        } catch {}

        const result = await chatboxRouter.quetBangKeChiPhiBangAI({
            fileBuffer: req.file.buffer,
            mimeType,
            fileName: originalName,
            hoSo
        });

        if (!result || result.error) {
            return res.status(502).json({ success: false, error: result?.error || 'Không thể phân tích bảng kê lúc này.' });
        }

        return res.json({
            success: true,
            model: result.model,
            fileName: originalName,
            ketQua: result.ketQua
        });
    } catch (err) {
        return res.status(500).json({ success: false, error: err.message || 'Lỗi máy chủ khi quét bảng kê bằng AI.' });
    }
});

module.exports = { router, damBaoTaiKhoanChuyenMon };
