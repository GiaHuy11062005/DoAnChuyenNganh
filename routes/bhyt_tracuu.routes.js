const express = require('express');
const fs = require('fs');
const path = require('path');
const router = express.Router();

const {
    pool,
    damBaoBangLichSuTraCuu,
    normalizeText,
    timLuatTheoMa,
    trichDoanBoiVang,
    mapMaQuyenLoiSangMucHuong,
    xayDungQuyenLoiVssID,
    xacDinhCapChuyenMon2025,
    suyLuanTuyenBenhVien,
    tinhQuyenLoiBHYT,
    tinhDiemChuyenKhoa,
    taoVanBanPreviewChinhSach
} = require('../db');
const chatboxRouter = require('../chatbox');
const {
    OPENDATA_RESOURCE_ID,
    TAM_QUAN_TPHCM,
    DIEM_NEO_QUAN_TPHCM,
    taiToanBoBenhVienOpenData,
    tinhTrangThaiHoatDongVN,
    ganTrangThaiHoatDongChoDanhSach,
    layDiemChatLuongSoYTe,
    boSungDanhGiaGoogleMapsRealtime,
    layThoiGianVietNam,
    chuanHoaQuanTuDiaChi,
    chuanHoaTenCoSoYTe,
    chuanHoaDiaChiSach,
    layToaDoDaGeocode,
    luuToaDoDaGeocode
} = require('../opendata_tphcm');

// ==========================================================
// CHỨC NĂNG 1: TRA CỨU BHYT, HỒ SƠ VssID, LỊCH SỬ KHÁM & BẢN ĐỒ
// ==========================================================

// ==========================================
// 1. HỒ SƠ CÁ NHÂN, THẺ BHYT & SỔ LỊCH SỬ KHÁM (CHUẨN VssID)
// ==========================================
let lichSuKhamTableReady = false;

async function ensureLichSuKhamTable() {
    if (lichSuKhamTableReady) return;
    await pool.query(`
        CREATE TABLE IF NOT EXISTS LICH_SU_KHAM_BHYT (
            MA_LUOT_KHAM VARCHAR(50) PRIMARY KEY,
            MA_DINH_DANH VARCHAR(30) NOT NULL,
            NGAY_VAO DATE NOT NULL,
            NGAY_RA DATE,
            SO_NGAY_DIEU_TRI INT DEFAULT 1,
            TEN_BENH_CHINH VARCHAR(255) NOT NULL,
            MA_ICD10 VARCHAR(20),
            BENH_KEM_THEO TEXT,
            TEN_CO_SO_KCB VARCHAR(255) NOT NULL,
            LOAI_HINH VARCHAR(50) DEFAULT 'Khám ngoại trú',
            HINH_THUC_TUYEN VARCHAR(80) DEFAULT 'Đúng tuyến',
            TY_LE_HUONG_BHYT INT DEFAULT 80,
            TONG_CHI_PHI BIGINT DEFAULT 0,
            QUY_BHYT_TRA BIGINT DEFAULT 0,
            BENH_NHAN_CUNG_CHI_TRA BIGINT DEFAULT 0,
            CHI_PHI_NGOAI_DANH_MUC BIGINT DEFAULT 0,
            KET_QUA_DIEU_TRI VARCHAR(100) DEFAULT 'Khỏi / Ổn định',
            TINH_TRANG_RA_VIEN VARCHAR(100) DEFAULT 'Ra viện',
            BAC_SI_DIEU_TRI VARCHAR(120),
            DANH_SACH_THUOC JSONB DEFAULT '[]'::jsonb,
            DANH_SACH_DICH_VU JSONB DEFAULT '[]'::jsonb,
            LOI_DAN_BAC_SI TEXT,
            GHI_CHU_QUYEN_LOI TEXT
        )
    `);
    lichSuKhamTableReady = true;
}

function taoDuLieuLichSuKhamMau(maDinhDanh, hoSo) {
    const muc = Number(hoSo?.muc_huong_co_ban) || 80;
    const noiDK = hoSo?.noi_dang_ky_kcb || 'Bệnh viện Quận Bình Thạnh';
    const suffix = String(maDinhDanh || '0000').replace(/\D/g, '').slice(-4).padStart(4, '0');
    const calc = (trongDM, ngoaiDM = 0, tyLe = muc) => {
        const quyTra = Math.round((trongDM * tyLe) / 100);
        const cungChiTra = trongDM - quyTra;
        return {
            tongChiPhi: trongDM + ngoaiDM,
            quyTra,
            cungChiTra,
            ngoaiDM
        };
    };

    const c1 = calc(780000, 0, muc);
    const c2 = calc(12500000, 1850000, muc);
    const c3 = calc(1150000, 120000, muc);

    return [
        {
            ma_luot_kham: `KCB-${suffix}-01`,
            ma_dinh_danh: maDinhDanh,
            ngay_vao: '2026-10-14',
            ngay_ra: '2026-10-14',
            so_ngay_dieu_tri: 1,
            ten_benh_chinh: 'Viêm dạ dày - tá tràng cấp',
            ma_icd10: 'K29.1',
            benh_kem_theo: 'Trào ngược dạ dày thực quản nhẹ (K21.9)',
            ten_co_so_kcb: noiDK,
            loai_hinh: 'Khám ngoại trú',
            hinh_thuc_tuyen: 'Đúng tuyến (Nơi ĐK ban đầu)',
            ty_le_huong_bhyt: muc,
            tong_chi_phi: c1.tongChiPhi,
            quy_bhyt_tra: c1.quyTra,
            benh_nhan_cung_chi_tra: c1.cungChiTra,
            chi_phi_ngoai_danh_muc: c1.ngoaiDM,
            ket_qua_dieu_tri: 'Đỡ / Giảm triệu chứng',
            tinh_trang_ra_vien: 'Ra viện (cấp thuốc về nhà)',
            bac_si_dieu_tri: 'BS.CKI Nguyễn Hoàng Nam',
            danh_sach_thuoc: [
                { ten: 'Esomeprazol 40mg', so_luong: '14 viên', cach_dung: 'Uống 1 viên trước ăn sáng 30 phút', pham_vi: 'Trong danh mục BHYT', thanh_tien: 168000 },
                { ten: 'Phosphalugel (nhũ dịch uống)', so_luong: '20 gói', cach_dung: 'Uống 1 gói khi đau hoặc sau ăn 1 giờ', pham_vi: 'Trong danh mục BHYT', thanh_tien: 112000 },
                { ten: 'Domperidon 10mg', so_luong: '14 viên', cach_dung: 'Uống 1 viên x 2 lần/ngày trước ăn', pham_vi: 'Trong danh mục BHYT', thanh_tien: 40000 }
            ],
            danh_sach_dich_vu: [
                { ten: 'Khám bệnh chuyên khoa Nội tiêu hóa', so_luong: 1, pham_vi: 'Trong danh mục BHYT', thanh_tien: 42000 },
                { ten: 'Siêu âm ổ bụng tổng quát', so_luong: 1, pham_vi: 'Trong danh mục BHYT', thanh_tien: 68000 },
                { ten: 'Nội soi thực quản - dạ dày - tá tràng không sinh thiết', so_luong: 1, pham_vi: 'Trong danh mục BHYT', thanh_tien: 350000 }
            ],
            loi_dan_bac_si: 'Ăn đúng bữa, hạn chế đồ cay nóng/cà phê/rượu bia; uống đủ thuốc 14 ngày và tái khám nếu còn đau thượng vị.',
            ghi_chu_quyen_loi: `Khám đúng nơi ĐK KCB ban đầu (${noiDK}) nên được Quỹ BHYT thanh toán đủ ${muc}% chi phí trong danh mục theo Điều 22 Luật BHYT.`
        },
        {
            ma_luot_kham: `KCB-${suffix}-02`,
            ma_dinh_danh: maDinhDanh,
            ngay_vao: '2026-07-03',
            ngay_ra: '2026-07-07',
            so_ngay_dieu_tri: 5,
            ten_benh_chinh: 'Phẫu thuật nội soi viêm ruột thừa cấp',
            ma_icd10: 'K35.8',
            benh_kem_theo: 'Không có',
            ten_co_so_kcb: 'Bệnh viện Nhân Dân Gia Định',
            loai_hinh: 'Điều trị nội trú (Cấp cứu)',
            hinh_thuc_tuyen: 'Đúng tuyến (Cấp cứu - Điều 28)',
            ty_le_huong_bhyt: muc,
            tong_chi_phi: c2.tongChiPhi,
            quy_bhyt_tra: c2.quyTra,
            benh_nhan_cung_chi_tra: c2.cungChiTra,
            chi_phi_ngoai_danh_muc: c2.ngoaiDM,
            ket_qua_dieu_tri: 'Khỏi',
            tinh_trang_ra_vien: 'Ra viện ổn định',
            bac_si_dieu_tri: 'BS.CKII Trần Minh Quang',
            danh_sach_thuoc: [
                { ten: 'Ceftriaxon 1g (tiêm tĩnh mạch)', so_luong: '8 lọ', cach_dung: 'Truyền tĩnh mạch theo y lệnh nội trú', pham_vi: 'Trong danh mục BHYT', thanh_tien: 480000 },
                { ten: 'Metronidazol 500mg/100ml', so_luong: '10 chai', cach_dung: 'Truyền tĩnh mạch', pham_vi: 'Trong danh mục BHYT', thanh_tien: 320000 },
                { ten: 'Paracetamol 500mg', so_luong: '15 viên', cach_dung: 'Uống khi đau/sốt cách nhau 6 giờ', pham_vi: 'Trong danh mục BHYT', thanh_tien: 30000 }
            ],
            danh_sach_dich_vu: [
                { ten: 'Phẫu thuật nội soi cắt ruột thừa viêm', so_luong: 1, pham_vi: 'Trong danh mục BHYT', thanh_tien: 6800000 },
                { ten: 'Xét nghiệm công thức máu, sinh hóa & Siêu âm cấp cứu', so_luong: 1, pham_vi: 'Trong danh mục BHYT', thanh_tien: 1120000 },
                { ten: 'Ngày giường điều trị ngoại khoa (5 ngày)', so_luong: 5, pham_vi: 'Trong danh mục BHYT', thanh_tien: 1450000 },
                { ten: 'Vật tư tiêu hao phẫu thuật nội soi trong danh mục', so_luong: 1, pham_vi: 'Trong danh mục BHYT', thanh_tien: 2300000 },
                { ten: 'Bộ trocar / vật tư giảm đau bổ sung ngoài danh mục BHYT', so_luong: 1, pham_vi: 'Ngoài danh mục (Tự trả)', thanh_tien: 1850000 }
            ],
            loi_dan_bac_si: 'Giữ khô vết mổ, cắt chỉ sau 7 ngày tại cơ sở y tế gần nhà; tránh vận động mạnh trong 3 tuần.',
            ghi_chu_quyen_loi: `Nhập viện diện Cấp cứu nên hưởng đủ ${muc}% như đúng tuyến tại tuyến Tỉnh (Điều 28 Luật BHYT). Phần vật tư ngoài danh mục 1.850.000đ người bệnh tự chi trả theo Điều 21.`
        },
        {
            ma_luot_kham: `KCB-${suffix}-03`,
            ma_dinh_danh: maDinhDanh,
            ngay_vao: '2026-03-19',
            ngay_ra: '2026-03-19',
            so_ngay_dieu_tri: 1,
            ten_benh_chinh: 'Viêm đường hô hấp trên cấp & Viêm họng cấp',
            ma_icd10: 'J06.9',
            benh_kem_theo: 'Không có',
            ten_co_so_kcb: noiDK.toLowerCase().includes('quận 1') ? 'Bệnh viện Quận Bình Thạnh' : 'Bệnh viện Quận 1',
            loai_hinh: 'Khám ngoại trú',
            hinh_thuc_tuyen: 'Đúng tuyến (Thông tuyến Quận/Huyện)',
            ty_le_huong_bhyt: muc,
            tong_chi_phi: c3.tongChiPhi,
            quy_bhyt_tra: c3.quyTra,
            benh_nhan_cung_chi_tra: c3.cungChiTra,
            chi_phi_ngoai_danh_muc: c3.ngoaiDM,
            ket_qua_dieu_tri: 'Khỏi',
            tinh_trang_ra_vien: 'Ra viện (cấp thuốc về nhà)',
            bac_si_dieu_tri: 'BS. Lê Thị Thanh Hà',
            danh_sach_thuoc: [
                { ten: 'Amoxicillin + Acid Clavulanic 875/125mg', so_luong: '10 viên', cach_dung: 'Uống 1 viên x 2 lần/ngày sau ăn', pham_vi: 'Trong danh mục BHYT', thanh_tien: 210000 },
                { ten: 'Acetylcystein 200mg (long đờm)', so_luong: '15 gói', cach_dung: 'Pha nước ấm uống 1 gói x 3 lần/ngày', pham_vi: 'Trong danh mục BHYT', thanh_tien: 95000 },
                { ten: 'Xịt họng thảo dược hỗ trợ', so_luong: 1, cach_dung: 'Xịt 2-3 nhát khi rát họng', pham_vi: 'Ngoài danh mục (Tự trả)', thanh_tien: 120000 }
            ],
            danh_sach_dich_vu: [
                { ten: 'Khám Tai Mũi Họng', so_luong: 1, pham_vi: 'Trong danh mục BHYT', thanh_tien: 45000 },
                { ten: 'Nội soi Tai Mũi Họng chẩn đoán', so_luong: 1, pham_vi: 'Trong danh mục BHYT', thanh_tien: 220000 },
                { ten: 'Xét nghiệm công thức máu & CRP', so_luong: 1, pham_vi: 'Trong danh mục BHYT', thanh_tien: 580000 }
            ],
            loi_dan_bac_si: 'Uống nhiều nước ấm, giữ ấm cổ họng, súc nước muối sinh lý sáng tối; tái khám nếu sốt cao trên 38.5°C.',
            ghi_chu_quyen_loi: `Áp dụng Thông tuyến Quận/Huyện toàn quốc (Khoản 3 Điều 22 Luật BHYT): hưởng trọn ${muc}% chi phí trong danh mục mà không cần giấy chuyển tuyến.`
        }
    ];
}

async function layHoacKhoiTaoLichSuKham(maDinhDanh, hoSo) {
    await ensureLichSuKhamTable();
    let res = await pool.query(
        `SELECT * FROM LICH_SU_KHAM_BHYT WHERE MA_DINH_DANH = $1 ORDER BY NGAY_VAO DESC, MA_LUOT_KHAM DESC`,
        [maDinhDanh]
    );
    if (res.rows.length === 0 && hoSo) {
        const samples = taoDuLieuLichSuKhamMau(maDinhDanh, hoSo);
        for (const s of samples) {
            await pool.query(`
                INSERT INTO LICH_SU_KHAM_BHYT (
                    MA_LUOT_KHAM, MA_DINH_DANH, NGAY_VAO, NGAY_RA, SO_NGAY_DIEU_TRI,
                    TEN_BENH_CHINH, MA_ICD10, BENH_KEM_THEO, TEN_CO_SO_KCB,
                    LOAI_HINH, HINH_THUC_TUYEN, TY_LE_HUONG_BHYT,
                    TONG_CHI_PHI, QUY_BHYT_TRA, BENH_NHAN_CUNG_CHI_TRA, CHI_PHI_NGOAI_DANH_MUC,
                    KET_QUA_DIEU_TRI, TINH_TRANG_RA_VIEN, BAC_SI_DIEU_TRI,
                    DANH_SACH_THUOC, DANH_SACH_DICH_VU, LOI_DAN_BAC_SI, GHI_CHU_QUYEN_LOI
                ) VALUES (
                    $1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20::jsonb,$21::jsonb,$22,$23
                ) ON CONFLICT (MA_LUOT_KHAM) DO NOTHING
            `, [
                s.ma_luot_kham, s.ma_dinh_danh, s.ngay_vao, s.ngay_ra, s.so_ngay_dieu_tri,
                s.ten_benh_chinh, s.ma_icd10, s.benh_kem_theo, s.ten_co_so_kcb,
                s.loai_hinh, s.hinh_thuc_tuyen, s.ty_le_huong_bhyt,
                s.tong_chi_phi, s.quy_bhyt_tra, s.benh_nhan_cung_chi_tra, s.chi_phi_ngoai_danh_muc,
                s.ket_qua_dieu_tri, s.tinh_trang_ra_vien, s.bac_si_dieu_tri,
                JSON.stringify(s.danh_sach_thuoc), JSON.stringify(s.danh_sach_dich_vu),
                s.loi_dan_bac_si, s.ghi_chu_quyen_loi
            ]);
        }
        res = await pool.query(
            `SELECT * FROM LICH_SU_KHAM_BHYT WHERE MA_DINH_DANH = $1 ORDER BY NGAY_VAO DESC, MA_LUOT_KHAM DESC`,
            [maDinhDanh]
        );
    }
    return res.rows;
}

router.get('/api/ca-nhan/:maDinhDanh', async (req, res) => {
    try {
        const { maDinhDanh } = req.params;
        const [ndRes, hsRes] = await Promise.all([
            pool.query(`SELECT * FROM NGUOI_DAN WHERE MA_DINH_DANH = $1`, [maDinhDanh]),
            pool.query(`SELECT * FROM HO_SO_BHYT WHERE MA_DINH_DANH = $1`, [maDinhDanh])
        ]);
        const hoSo = hsRes.rows[0] || null;
        const lichSuKham = await layHoacKhoiTaoLichSuKham(maDinhDanh, hoSo);
        const namHienTai = new Date().getFullYear();
        const tongCungChiTraNamNay = lichSuKham
            .filter(item => item.ngay_vao && new Date(item.ngay_vao).getFullYear() === namHienTai)
            .reduce((sum, item) => sum + (Number(item.benh_nhan_cung_chi_tra) || 0), 0);

        res.json({
            coTheBHYT: Boolean(hoSo),
            nguoiDan: ndRes.rows[0] || null,
            hoSo,
            quyenLoiVssID: xayDungQuyenLoiVssID(hoSo),
            lichSuKham,
            tongCungChiTraNamNay,
            mocMienCungChiTra: 14040000 // 6 tháng lương cơ sở (2.340.000đ x 6)
        });
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

router.get('/api/ca-nhan/:maDinhDanh/lich-su-kham', async (req, res) => {
    try {
        const { maDinhDanh } = req.params;
        const hsRes = await pool.query(`SELECT * FROM HO_SO_BHYT WHERE MA_DINH_DANH = $1`, [maDinhDanh]);
        const hoSo = hsRes.rows[0] || null;
        const lichSuKham = await layHoacKhoiTaoLichSuKham(maDinhDanh, hoSo);
        res.json({ success: true, total: lichSuKham.length, lichSuKham });
    } catch (err) {
        res.status(500).json({ success: false, error: err.message });
    }
});

router.put('/api/ca-nhan/:maDinhDanh', async (req, res) => {
    try {
        const { maDinhDanh } = req.params;
        const {
            ho_va_ten, tuoi, gioi_tinh, sdt, dia_chi,
            ma_the_bhyt, ma_quyen_loi, muc_huong_co_ban,
            noi_dang_ky_kcb, du_5_nam_lien_tuc, ngay_du_5_nam,
            han_su_dung_tu, han_su_dung_den, khu_vuc_sinh_song, lich_su_huong_quyen_loi
        } = req.body;

        const mucHuongChuan = mapMaQuyenLoiSangMucHuong(ma_quyen_loi, muc_huong_co_ban);
        const maThe = (ma_the_bhyt || '').trim() || ('GD' + (ma_quyen_loi || '4') + String(maDinhDanh).replace(/\D/g, '').slice(-10).padStart(10, '0'));
        const khuVuc = (khu_vuc_sinh_song || dia_chi || 'TP. Hồ Chí Minh').trim();

        await pool.query(`
            INSERT INTO NGUOI_DAN (MA_DINH_DANH, HO_VA_TEN, TUOI, GIOI_TINH, SDT, DIA_CHI)
            VALUES ($1, $2, $3, $4, $5, $6)
            ON CONFLICT (MA_DINH_DANH) DO UPDATE SET
                HO_VA_TEN = EXCLUDED.HO_VA_TEN, TUOI = EXCLUDED.TUOI,
                GIOI_TINH = EXCLUDED.GIOI_TINH, SDT = EXCLUDED.SDT, DIA_CHI = EXCLUDED.DIA_CHI
        `, [maDinhDanh, ho_va_ten || 'Công dân', tuoi ? Number(tuoi) : null, gioi_tinh || null, sdt || '', dia_chi || khuVuc]);

        if (ho_va_ten) {
            await pool.query(`UPDATE TAI_KHOAN SET HO_TEN = $1 WHERE MA_LIEN_KET = $2`, [ho_va_ten, maDinhDanh]);
        }

        const existingHS = await pool.query(`SELECT MA_THE_BHYT FROM HO_SO_BHYT WHERE MA_DINH_DANH = $1`, [maDinhDanh]);
        if (existingHS.rows.length > 0) {
            await pool.query(`
                UPDATE HO_SO_BHYT SET
                    MA_QUYEN_LOI = $1, MUC_HUONG_CO_BAN = $2, NOI_DANG_KY_KCB = $3,
                    DU_5_NAM_LIEN_TUC = $4, NGAY_DU_5_NAM = $5, HAN_SU_DUNG_TU = $6,
                    HAN_SU_DUNG_DEN = $7, KHU_VUC_SINH_SONG = $8,
                    LICH_SU_HUONG_QUYEN_LOI = COALESCE($9, LICH_SU_HUONG_QUYEN_LOI)
                WHERE MA_DINH_DANH = $10
            `, [
                String(ma_quyen_loi || '4'), mucHuongChuan, noi_dang_ky_kcb || 'Bệnh viện Quận Bình Thạnh',
                Boolean(du_5_nam_lien_tuc), ngay_du_5_nam || null,
                han_su_dung_tu || '2026-01-01', han_su_dung_den || '2026-12-31',
                khuVuc, lich_su_huong_quyen_loi || null, maDinhDanh
            ]);
        } else {
            await pool.query(`
                INSERT INTO HO_SO_BHYT (
                    MA_THE_BHYT, MA_DINH_DANH, MA_QUYEN_LOI, MUC_HUONG_CO_BAN,
                    NOI_DANG_KY_KCB, DU_5_NAM_LIEN_TUC, NGAY_DU_5_NAM,
                    HAN_SU_DUNG_TU, HAN_SU_DUNG_DEN, KHU_VUC_SINH_SONG, LICH_SU_HUONG_QUYEN_LOI
                ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)
            `, [
                maThe, maDinhDanh, String(ma_quyen_loi || '4'), mucHuongChuan,
                noi_dang_ky_kcb || 'Bệnh viện Quận Bình Thạnh',
                Boolean(du_5_nam_lien_tuc), ngay_du_5_nam || null,
                han_su_dung_tu || '2026-01-01', han_su_dung_den || '2026-12-31',
                khuVuc, lich_su_huong_quyen_loi || 'Tài khoản BHYT mới khởi tạo trên hệ thống.'
            ]);
        }

        const [updatedND, updatedHS] = await Promise.all([
            pool.query(`SELECT * FROM NGUOI_DAN WHERE MA_DINH_DANH = $1`, [maDinhDanh]),
            pool.query(`SELECT * FROM HO_SO_BHYT WHERE MA_DINH_DANH = $1`, [maDinhDanh])
        ]);
        res.json({ success: true, nguoiDan: updatedND.rows[0], hoSo: updatedHS.rows[0], quyenLoiVssID: xayDungQuyenLoiVssID(updatedHS.rows[0]) });
    } catch (err) {
        res.status(500).json({ success: false, error: err.message });
    }
});

router.get('/api/ho-so-bhyt/:maDinhDanh', async (req, res) => {
    try {
        const result = await pool.query(`
            SELECT h.*, n.HO_VA_TEN, n.DIA_CHI, n.SDT, n.TUOI, n.GIOI_TINH
            FROM HO_SO_BHYT h JOIN NGUOI_DAN n ON h.MA_DINH_DANH = n.MA_DINH_DANH
            WHERE h.MA_DINH_DANH = $1
        `, [req.params.maDinhDanh]);
        res.json(result.rows[0] || null);
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

// ==========================================
// 2. ĐỊA GIỚI HÀNH CHÍNH & BẢN ĐỒ TÌM BỆNH VIỆN (OPENSTREETMAP API)
// ==========================================
const FALLBACK_DIA_GIOI = [
    {
        code: 79, name: 'Thành phố Hồ Chí Minh',
        districts: [
            { code: 760, name: 'Quận 1' }, { code: 770, name: 'Quận 3' }, { code: 773, name: 'Quận 4' },
            { code: 774, name: 'Quận 5' }, { code: 775, name: 'Quận 6' }, { code: 778, name: 'Quận 7' },
            { code: 776, name: 'Quận 8' }, { code: 771, name: 'Quận 10' }, { code: 772, name: 'Quận 11' },
            { code: 761, name: 'Quận 12' }, { code: 765, name: 'Quận Bình Thạnh' }, { code: 777, name: 'Quận Bình Tân' },
            { code: 764, name: 'Quận Gò Vấp' }, { code: 768, name: 'Quận Phú Nhuận' }, { code: 766, name: 'Quận Tân Bình' },
            { code: 767, name: 'Quận Tân Phú' }, { code: 769, name: 'Thành phố Thủ Đức' }, { code: 785, name: 'Huyện Bình Chánh' },
            { code: 787, name: 'Huyện Cần Giờ' }, { code: 783, name: 'Huyện Củ Chi' }, { code: 784, name: 'Huyện Hóc Môn' },
            { code: 786, name: 'Huyện Nhà Bè' }
        ]
    },
    { code: 1, name: 'Thành phố Hà Nội', districts: [{ code: 1, name: 'Quận Ba Đình' }, { code: 2, name: 'Quận Hoàn Kiếm' }, { code: 6, name: 'Quận Đống Đa' }, { code: 7, name: 'Quận Hai Bà Trưng' }, { code: 5, name: 'Quận Cầu Giấy' }] },
    { code: 48, name: 'Thành phố Đà Nẵng', districts: [{ code: 492, name: 'Quận Hải Châu' }, { code: 491, name: 'Quận Thanh Khê' }, { code: 493, name: 'Quận Sơn Trà' }] },
    { code: 74, name: 'Tỉnh Bình Dương', districts: [{ code: 718, name: 'Thành phố Thủ Dầu Một' }, { code: 724, name: 'Thành phố Dĩ An' }, { code: 725, name: 'Thành phố Thuận An' }] },
    { code: 75, name: 'Tỉnh Đồng Nai', districts: [{ code: 731, name: 'Thành phố Biên Hòa' }, { code: 732, name: 'Thành phố Long Khánh' }] },
    { code: 92, name: 'Thành phố Cần Thơ', districts: [{ code: 916, name: 'Quận Ninh Kiều' }, { code: 918, name: 'Quận Bình Thủy' }] }
];

let diaGioiCache = null;
let diaGioiOnline = false;

async function getDiaGioiVietnam() {
    if (diaGioiCache) return { provinces: diaGioiCache, online: diaGioiOnline };
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 5000);
    try {
        const resp = await fetch('https://provinces.open-api.vn/api/?depth=2', { signal: controller.signal });
        if (resp.ok) {
            const raw = await resp.json();
            if (Array.isArray(raw) && raw.length > 0) {
                raw.sort((a, b) => (a.code === 79 ? -1 : b.code === 79 ? 1 : a.code - b.code));
                diaGioiCache = raw.map(p => ({ code: p.code, name: p.name, districts: (p.districts || []).map(d => ({ code: d.code, name: d.name })) }));
                diaGioiOnline = true;
                return { provinces: diaGioiCache, online: true };
            }
        }
    } catch {} finally { clearTimeout(timer); }
    diaGioiCache = FALLBACK_DIA_GIOI;
    diaGioiOnline = false;
    return { provinces: diaGioiCache, online: false };
}

function tinhKhoangCachKm(lat1, lon1, lat2, lon2) {
    if (![lat1, lon1, lat2, lon2].every(v => Number.isFinite(Number(v)))) return null;
    const R = 6371;
    const dLat = (Number(lat2) - Number(lat1)) * Math.PI / 180;
    const dLon = (Number(lon2) - Number(lon1)) * Math.PI / 180;
    const a = Math.sin(dLat / 2) ** 2 + Math.cos(Number(lat1) * Math.PI / 180) * Math.cos(Number(lat2) * Math.PI / 180) * Math.sin(dLon / 2) ** 2;
    return Number((R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a))).toFixed(1));
}

// Đọc dữ liệu chuẩn danh mục bệnh viện theo Quận/Huyện từ file JSON (có thể mở rộng thêm tỉnh thành khác)
let DATASET_BENH_VIEN_JSON = [];
try {
    DATASET_BENH_VIEN_JSON = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'data', 'benh_vien_tphcm.json'), 'utf8'));
} catch {
    DATASET_BENH_VIEN_JSON = [];
}
const overpassCache = new Map();

async function fetchNominatim(queryStr, limit = 12, viewbox = null) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 4500);
    try {
        let url = `https://nominatim.openstreetmap.org/search?format=json&addressdetails=1&countrycodes=vn&limit=${limit}&q=${encodeURIComponent(queryStr)}`;
        if (viewbox) url += `&viewbox=${viewbox}&bounded=1`;
        const resp = await fetch(url, { headers: { 'User-Agent': 'IS027-BHYT-StudentProject/1.0', 'Accept-Language': 'vi' }, signal: controller.signal });
        return resp.ok ? await resp.json() : [];
    } catch { return []; } finally { clearTimeout(timer); }
}

async function fetchOverpassHospitals(bboxKey, bbox) {
    if (!bbox || bbox.length !== 4) return [];
    const cached = overpassCache.get(bboxKey);
    if (cached && (Date.now() - cached.ts) < 30 * 60 * 1000) return cached.items;

    const [s, n, w, e] = bbox.map(Number);
    const query = `[out:json][timeout:6];(node["amenity"="hospital"](${s},${w},${n},${e});way["amenity"="hospital"](${s},${w},${n},${e});relation["amenity"="hospital"](${s},${w},${n},${e});node["healthcare"="hospital"](${s},${w},${n},${e});way["healthcare"="hospital"](${s},${w},${n},${e}););out center tags;`;
    const endpoints = ['https://overpass-api.de/api/interpreter', 'https://overpass.kumi.systems/api/interpreter'];

    for (const ep of endpoints) {
        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), 6500);
        try {
            const resp = await fetch(ep, {
                method: 'POST',
                headers: { 'Content-Type': 'application/x-www-form-urlencoded', 'User-Agent': 'IS027-BHYT-StudentProject/1.0' },
                body: 'data=' + encodeURIComponent(query),
                signal: controller.signal
            });
            if (resp.ok) {
                const json = await resp.json();
                const items = (json.elements || [])
                    .map(el => ({
                        name: (el.tags?.['name:vi'] || el.tags?.name || '').trim(),
                        lat: el.lat ?? el.center?.lat,
                        lon: el.lon ?? el.center?.lon,
                        dia_chi: [el.tags?.['addr:housenumber'], el.tags?.['addr:street'], el.tags?.['addr:suburb'], el.tags?.['addr:district']].filter(Boolean).join(', ')
                    }))
                    .filter(x => x.name && x.lat && x.lon);
                overpassCache.set(bboxKey, { ts: Date.now(), items });
                return items;
            }
        } catch {} finally { clearTimeout(timer); }
    }
    return [];
}

function khopQuanHuyenChuan(areaText, targetArea) {
    const nTarget = normalizeText(targetArea || '');
    if (!nTarget || nTarget.includes('ho chi minh') || nTarget.includes('tphcm')) return true;
    const nText = normalizeText(areaText || '');
    if (!nText) return false;
    if (nText.includes(nTarget)) return true;

    const matchedQ = DANH_SACH_QUAN_TPHCM.find(q =>
        normalizeText(q.ten) === nTarget || q.aliases.some(al => al === nTarget || nTarget.includes(al))
    );
    if (matchedQ) {
        const allAliases = [normalizeText(matchedQ.ten), ...matchedQ.aliases];
        return allAliases.some(al => {
            const re = new RegExp(`(?:^|\\s)${al.replace(/\s+/g, '\\s+')}(?:$|\\s)`);
            return re.test(nText);
        });
    }
    return false;
}

router.get('/api/dia-gioi/tinh-thanh', async (req, res) => {
    try {
        const normQ = normalizeText(req.query.q || '');
        const { provinces, online } = await getDiaGioiVietnam();
        const filtered = provinces
            .filter(p => !normQ || normalizeText(p.name).includes(normQ) || (p.code === 79 && (normQ.includes('tphcm') || normQ.includes('hcm') || normQ.includes('sai gon'))))
            .map(p => ({ code: p.code, name: p.name, so_quan_huyen: p.districts.length }));
        res.json({ apiOnline: online, defaultCode: 79, provinces: filtered });
    } catch (err) { res.status(500).json({ error: err.message }); }
});

router.get('/api/dia-gioi/tinh-thanh/:code/quan-huyen', async (req, res) => {
    try {
        const code = Number(req.params.code) || 79;
        const normQ = normalizeText(req.query.q || '');
        const { provinces, online } = await getDiaGioiVietnam();
        const prov = provinces.find(p => Number(p.code) === code) || provinces[0];
        const districts = (prov?.districts || []).filter(d => !normQ || normalizeText(d.name).includes(normQ));
        res.json({ apiOnline: online, province: { code: prov.code, name: prov.name }, districts });
    } catch (err) { res.status(500).json({ error: err.message }); }
});

// Autocomplete từng chữ cái: gõ "h" ra Hà Nội, Hồ Chí Minh, Hải Phòng... + các Quận/Huyện khớp
router.get('/api/dia-gioi/goi-y', async (req, res) => {
    try {
        const normQ = normalizeText(req.query.q || '');
        const provinceCode = Number(req.query.provinceCode) || 79;
        const { provinces, online } = await getDiaGioiVietnam();
        const results = [];

        const stripPrefix = (s) => s.replace(/^(tinh|thanh pho|quan|huyen|thi xa)\s+/, '');

        for (const p of provinces) {
            const nP = normalizeText(p.name);
            const coreP = stripPrefix(nP);
            const aliasHCM = p.code === 79 && (normQ === 'hcm' || normQ === 'tphcm' || normQ.startsWith('sai gon'));
            if (!normQ || coreP.startsWith(normQ) || nP.includes(normQ) || aliasHCM) {
                const score = !normQ ? (p.code === 79 ? 0 : 10) : (coreP.startsWith(normQ) || aliasHCM ? 1 : 3);
                results.push({ type: 'PROVINCE', score, provinceCode: p.code, provinceName: p.name, label: p.name, subLabel: `${p.districts.length} Quận / Huyện` });
            }
            if (normQ) {
                for (const d of p.districts) {
                    const nD = normalizeText(d.name);
                    const coreD = stripPrefix(nD);
                    const qShortcut = normQ.match(/^q(\d+)$/) ? `quan ${normQ.slice(1)}` : '';
                    if (coreD.startsWith(normQ) || nD.includes(normQ) || (qShortcut && nD === qShortcut) || `${nD} ${nP}`.includes(normQ)) {
                        const score = (p.code === provinceCode ? 0 : 2) + (coreD.startsWith(normQ) || (qShortcut && nD === qShortcut) ? 2 : 4);
                        results.push({ type: 'DISTRICT', score, provinceCode: p.code, provinceName: p.name, districtCode: d.code, districtName: d.name, label: `${d.name}, ${p.name}`, subLabel: p.code === 79 ? 'TP. Hồ Chí Minh' : p.name });
                    }
                }
            }
        }
        results.sort((a, b) => a.score - b.score || (a.provinceCode === 79 ? -1 : b.provinceCode === 79 ? 1 : 0));
        res.json({ apiOnline: online, suggestions: results.slice(0, 25) });
    } catch (err) { res.status(500).json({ error: err.message }); }
});

async function fetchNominatimReverse(lat, lon) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 4500);
    try {
        const url = `https://nominatim.openstreetmap.org/reverse?format=json&lat=${encodeURIComponent(lat)}&lon=${encodeURIComponent(lon)}&zoom=18&addressdetails=1`;
        const resp = await fetch(url, {
            headers: { 'User-Agent': 'IS027-BHYT-StudentProject/1.0', 'Accept-Language': 'vi' },
            signal: controller.signal
        });
        return resp.ok ? await resp.json() : null;
    } catch { return null; } finally { clearTimeout(timer); }
}

function dinhDangDiaChiTuNominatim(rev, quanChuan, tinhChuan) {
    const addr = rev?.address || {};
    const soNha = (addr.house_number || '').trim();
    const tenDuong = (addr.road || addr.pedestrian || addr.residential || addr.footway || '').trim();
    const duong = soNha && tenDuong ? `${soNha} ${tenDuong}` : (tenDuong || '');

    // Lấy Phường / Xã / Thị trấn rõ ràng (tránh trùng lặp với tên Quận/Huyện)
    const rawPhuong = (addr.quarter || addr.suburb || addr.neighbourhood || addr.village || addr.hamlet || '').trim();
    const normQuan = normalizeText(quanChuan || '');
    const phuong = (rawPhuong && normalizeText(rawPhuong) !== normQuan) ? rawPhuong : '';

    const tinh = (tinhChuan || addr.city || addr.state || 'TP. Hồ Chí Minh')
        .replace(/^Thành phố Hồ Chí Minh$/i, 'TP. Hồ Chí Minh')
        .trim();

    const parts = [];
    const pushUnique = (val) => {
        const v = String(val || '').trim();
        if (!v) return;
        const nv = normalizeText(v);
        if (!parts.some(p => normalizeText(p) === nv || normalizeText(p).includes(nv))) {
            parts.push(v);
        }
    };
    pushUnique(duong);
    pushUnique(phuong);
    pushUnique(quanChuan);
    pushUnique(tinh);

    return {
        duong,
        phuong,
        quan: quanChuan || '',
        tinh,
        diaChiDep: parts.join(', ') || (quanChuan ? `${quanChuan}, ${tinh}` : tinh)
    };
}

function timThongTinQuanGanNhatTPHCM(lat, lon) {
    let bestName = '';
    let bestDist = Infinity;
    const anchors = Array.isArray(DIEM_NEO_QUAN_TPHCM) && DIEM_NEO_QUAN_TPHCM.length > 0
        ? DIEM_NEO_QUAN_TPHCM
        : Object.entries(TAM_QUAN_TPHCM || {}).map(([quan, c]) => ({ quan, lat: c.lat, lon: c.lon }));
    for (const pt of anchors) {
        const d = tinhKhoangCachKm(lat, lon, pt.lat, pt.lon);
        if (d !== null && d < bestDist) {
            bestDist = d;
            bestName = pt.quan;
        }
    }
    return { quan: bestDist <= 25 ? bestName : '', distKm: bestDist };
}

function timQuanGanNhatTheoToaDoTPHCM(lat, lon) {
    return timThongTinQuanGanNhatTPHCM(lat, lon).quan;
}

function khoangCachToiQuanTPHCM(lat, lon, quanName) {
    const nQuan = normalizeText(quanName);
    const anchors = (Array.isArray(DIEM_NEO_QUAN_TPHCM) ? DIEM_NEO_QUAN_TPHCM : [])
        .filter(pt => normalizeText(pt.quan) === nQuan);
    if (anchors.length === 0) return Infinity;
    return Math.min(...anchors.map(pt => tinhKhoangCachKm(lat, lon, pt.lat, pt.lon) ?? Infinity));
}

async function xacDinhQuanTuToaDo(lat, lon) {
    const rev = await fetchNominatimReverse(lat, lon);
    const nearestInfo = timThongTinQuanGanNhatTPHCM(lat, lon);

    if (rev) {
        const addr = rev.address || {};
        const provinceText = normalizeText(`${addr.city || ''} ${addr.state || ''} ${rev.display_name || ''}`);
        const isInTPHCM = provinceText.includes('ho chi minh') || provinceText.includes('tphcm') || trongVungTPHCM(lat, lon);

        if (isInTPHCM) {
            // 1. Kiểm tra từng trường cấu trúc hành chính riêng biệt (không gộp chuỗi gây dính chữ xuyên dấu phẩy!)
            const structuredCandidates = [
                addr.city_district,
                addr.district,
                addr.county,
                addr.town,
                addr.city,
                addr.suburb,
                addr.quarter,
                addr.neighbourhood,
                addr.village,
                rev.display_name
            ].filter(Boolean);

            let matchedHCM = '';
            for (const cand of structuredCandidates) {
                const hit = chuanHoaQuanTuDiaChi(cand, '');
                if (hit && hit !== 'TP. Hồ Chí Minh') {
                    matchedHCM = hit;
                    break;
                }
            }

            // 2. Kiểm định địa lý (sanity check): nếu tên quận bắt được từ text cách tọa độ GPS thực > 9km
            // trong khi điểm neo quận gần nhất chỉ cách <= 5.5km -> tin tọa độ GPS thực tế!
            if (matchedHCM && nearestInfo.quan && normalizeText(matchedHCM) !== normalizeText(nearestInfo.quan)) {
                const distToMatched = khoangCachToiQuanTPHCM(lat, lon, matchedHCM);
                if (distToMatched > 9 && nearestInfo.distKm <= 5.5) {
                    matchedHCM = nearestInfo.quan;
                }
            }

            // 3. Nếu Nominatim chỉ ghi tới Phường/Đường mà không có tên Quận -> dùng điểm neo địa lý gần nhất tại TP.HCM
            const finalQuan = matchedHCM || nearestInfo.quan || '';
            const fmt = dinhDangDiaChiTuNominatim(rev, finalQuan, 'TP. Hồ Chí Minh');
            return { ...fmt, diaChiDayDu: fmt.diaChiDep };
        }

        // Trường hợp ngoài TP.HCM (các tỉnh/thành khác trên toàn quốc)
        const districtFallback = addr.city_district || addr.district || addr.county || addr.town || addr.suburb || '';
        const cityFallback = addr.city || addr.state || 'Việt Nam';
        const fmtOther = dinhDangDiaChiTuNominatim(rev, districtFallback, cityFallback);
        return { ...fmtOther, diaChiDayDu: fmtOther.diaChiDep };
    }

    if (nearestInfo.quan) {
        return {
            duong: '',
            phuong: '',
            quan: nearestInfo.quan,
            tinh: 'TP. Hồ Chí Minh',
            diaChiDep: `${nearestInfo.quan}, TP. Hồ Chí Minh`,
            diaChiDayDu: `${nearestInfo.quan}, TP. Hồ Chí Minh`
        };
    }
    return {
        duong: '',
        phuong: '',
        quan: '',
        tinh: 'TP. Hồ Chí Minh',
        diaChiDep: 'TP. Hồ Chí Minh',
        diaChiDayDu: 'TP. Hồ Chí Minh'
    };
}

// API đổi tọa độ GPS thành địa chỉ dễ đọc (Đường -> Phường -> Quận -> TP. Hồ Chí Minh) dùng chung cho Map & Chatbox
router.get('/api/map/reverse-geocode', async (req, res) => {
    try {
        const lat = Number(req.query.lat);
        const lon = Number(req.query.lon);
        if (!Number.isFinite(lat) || !Number.isFinite(lon)) {
            return res.status(400).json({ error: 'Tọa độ không hợp lệ' });
        }
        const info = await xacDinhQuanTuToaDo(lat, lon);
        res.json({ success: true, ...info });
    } catch (err) {
        res.status(500).json({ success: false, error: err.message });
    }
});

// Làm sạch địa chỉ để Nominatim định vị chính xác tới số nhà / tên đường tại TP.HCM
function chuanHoaDiaChiChoGeocode(rawAddr = '', khuVuc = '') {
    let addr = chuanHoaDiaChiSach(rawAddr || '');
    addr = addr
        .replace(/\([^)]*\)/g, ' ')
        .replace(/\b(?:tòa\s+nhà|cao\s+ốc|lô\s+[a-z0-9-]+|tầng\s+[a-z0-9-]+|kcx\s+[^,]+|khu\s+phố\s+[a-z0-9à-ỹ\s]+|kp\.?\s*[a-z0-9]+|ấp\s+[a-z0-9à-ỹ\s]+)\b,?/gi, ' ')
        .replace(/\b(?:quận\s*2|quận\s*9|quận\s*thủ\s*đức)\b/gi, 'Thành phố Thủ Đức')
        .replace(/\s*,\s*,+/g, ', ')
        .replace(/^,\s*|\s*,$/g, '')
        .replace(/\s+/g, ' ')
        .trim();
    if (addr && !/hồ\s*chí\s*minh|tphcm/i.test(addr)) {
        addr = `${addr}${khuVuc && !normalizeText(addr).includes(normalizeText(khuVuc)) ? `, ${khuVuc}` : ''}, TP. Hồ Chí Minh`;
    }
    return addr;
}

function trongVungTPHCM(lat, lon) {
    const la = Number(lat);
    const lo = Number(lon);
    return Number.isFinite(la) && Number.isFinite(lo) && la >= 10.35 && la <= 11.20 && lo >= 106.35 && lo <= 107.05;
}

async function dinhViCoSoThucTe({ ten = '', diaChi = '', khuVuc = '' }) {
    const cleanTen = String(ten || '')
        .replace(/\(\s*(?:đúng tuyến|trái tuyến|tuyến\s+[^)]*)\s*\)/gi, '')
        .replace(/\s+/g, ' ')
        .trim();
    const diaChiSach = chuanHoaDiaChiSach(diaChi || khuVuc);

    // 1. Kiểm tra danh mục bệnh viện chuẩn & cache geocode trước (0ms)
    const nTen = normalizeText(cleanTen);
    const seedHit = DATASET_BENH_VIEN_JSON.find(s => {
        const ns = normalizeText(s.ten_benh_vien);
        return ns && nTen && (ns === nTen || ns.includes(nTen) || nTen.includes(ns));
    });
    if (seedHit && seedHit.vi_do && seedHit.kinh_do) {
        return {
            success: true,
            exact: true,
            cached: true,
            lat: Number(seedHit.vi_do),
            lon: Number(seedHit.kinh_do),
            diaChiSach: seedHit.dia_chi || diaChiSach,
            source: 'SEED_EXACT'
        };
    }

    const cached = layToaDoDaGeocode(cleanTen, diaChiSach);
    if (cached && trongVungTPHCM(cached.lat, cached.lon)) {
        return {
            success: true,
            exact: true,
            cached: true,
            lat: cached.lat,
            lon: cached.lon,
            diaChiSach,
            displayName: cached.displayName,
            source: 'GEOCODE_CACHE'
        };
    }

    // 2. Chuỗi truy vấn 4 tầng đạt độ chính xác cao nhất trên OSM Việt Nam:
    // Tầng 1: Tên Bệnh viện / Trung tâm Y tế + TP.HCM (bắt thẳng POI tòa nhà bệnh viện trên OSM)
    // Tầng 2: Số nhà + Tên đường + Quận (bỏ Phường để tránh OSM Việt Nam không ghi Phường trên đường)
    // Tầng 3: Địa chỉ đầy đủ sạch (Số nhà + Đường + Phường + Quận + TP.HCM)
    // Tầng 4: Tên đường + Quận (fallback nếu số nhà chưa được gắn trên OSM)
    const cleanGeoAddr = chuanHoaDiaChiChoGeocode(diaChiSach, khuVuc);
    const addrWithoutWard = cleanGeoAddr
        .replace(/,\s*(?:phường|xã|thị\s+trấn)\s+[^,]+/gi, '')
        .replace(/\s*,\s*,+/g, ', ')
        .trim();
    const streetWithoutHouse = addrWithoutWard.replace(/^[0-9]+[a-zA-Z0-9/\-]*\s+/, '').trim();

    const queries = [];
    const pushQ = (q) => {
        const s = String(q || '').trim();
        if (s.length >= 10 && !queries.includes(s)) queries.push(s);
    };

    const isHospitalPoi = cleanTen && /(bệnh\s+viện|trung\s+tâm\s+y\s+tế|^viện\s+)/i.test(cleanTen);
    if (isHospitalPoi) {
        pushQ(`${cleanTen}, ${khuVuc || 'Thành phố Hồ Chí Minh'}, Việt Nam`);
        pushQ(`${cleanTen}, Thành phố Hồ Chí Minh, Việt Nam`);
    }
    if (addrWithoutWard.length >= 10) pushQ(`${addrWithoutWard}, Việt Nam`);
    if (cleanGeoAddr.length >= 10) pushQ(`${cleanGeoAddr}, Việt Nam`);
    if (streetWithoutHouse && streetWithoutHouse !== addrWithoutWard && streetWithoutHouse.length >= 10) {
        pushQ(`${streetWithoutHouse}, Việt Nam`);
    }

    for (const q of queries) {
        const hits = await fetchNominatim(q, 3);
        const valid = hits.find(h => trongVungTPHCM(h.lat, h.lon));
        if (valid) {
            const lat = Number(Number(valid.lat).toFixed(6));
            const lon = Number(Number(valid.lon).toFixed(6));
            luuToaDoDaGeocode(cleanTen, diaChiSach, lat, lon, valid.display_name || diaChiSach);
            return {
                success: true,
                exact: true,
                cached: false,
                lat,
                lon,
                diaChiSach,
                displayName: valid.display_name || diaChiSach,
                source: 'NOMINATIM_LIVE'
            };
        }
    }

    return { success: false, exact: false, diaChiSach, message: 'Chưa tìm thấy số nhà trên bản đồ OSM, giữ tọa độ theo phường.' };
}

// API định vị tọa độ GPS CHÍNH XÁC theo địa chỉ thực tế của 1 cơ sở y tế (cache vĩnh viễn vào đĩa để Preview Map & Google Maps khớp 100%)
router.get('/api/map/dinh-vi-co-so', async (req, res) => {
    try {
        const result = await dinhViCoSoThucTe({
            ten: req.query.ten || '',
            diaChi: req.query.diaChi || '',
            khuVuc: req.query.khuVuc || ''
        });
        res.json(result);
    } catch (err) {
        res.status(500).json({ success: false, error: err.message });
    }
});

function laTenBenhVienOSMHopLe(rawName = '') {
    const clean = chuanHoaTenCoSoYTe(rawName, 'Bệnh viện');
    const n = normalizeText(clean);
    if (!n || n.length < 7) return false;
    // Loại bỏ các tên khoa/phòng/cổng/nhà thuốc/tên chung chung từ OSM gây rối mắt người dân
    const blacklist = [
        'cong ', 'nha thuoc', 'pharmacy', 'bai giu xe', 'bai xe', 'parking',
        'khu kham', 'khu dieu tri', 'khoa ', 'phong kham', 'tram y te', 'nha xac',
        'nha tang le', 'canteen', 'can tin', 'emergency', 'cap cuu', 'tham my',
        'nha khoa', 'thu y', 'veterinary', 'clinic', 'toa nha', 'building', 'block '
    ];
    if (blacklist.some(b => n.startsWith(b) || n.includes(` ${b}`))) return false;
    if (['benh vien', 'hospital', 'benh vien da khoa', 'trung tam y te'].includes(n)) return false;
    return n.includes('benh vien') || n.includes('trung tam y te') || n.startsWith('vien ');
}

router.get('/api/map/tim-benh-vien', async (req, res) => {
    try {
        const {
            khuVuc = '',
            tenBenhVien = '',
            maDinhDanh = '',
            userLat = '',
            userLon = '',
            resolvedDistrict = '',
            resolvedAddress = ''
        } = req.query;
        const [bvRes, hoSoRes] = await Promise.all([
            pool.query(`SELECT * FROM CO_SO_Y_TE ORDER BY KHOANG_CACH_KM ASC, MA_BV ASC`),
            maDinhDanh ? pool.query(`SELECT * FROM HO_SO_BHYT WHERE MA_DINH_DANH = $1`, [maDinhDanh]) : Promise.resolve({ rows: [] })
        ]);

        const hoSo = hoSoRes.rows[0] || null;
        const normDK = normalizeText(hoSo?.noi_dang_ky_kcb || '');
        const rawAreaInput = khuVuc.trim();
        const isPlaceholderGPSLabel = /^quanh\s+vị\s+trí|^vị\s+trí\s+(đã\s+chọn|quanh\s+tôi)|^đang\s+xác\s+định|^⏳/i.test(rawAreaInput);
        const nameQuery = tenBenhVien.trim();

        const hasUserGPS = userLat !== '' && userLon !== '' && Number.isFinite(Number(userLat)) && Number.isFinite(Number(userLon));
        const userLocation = hasUserGPS ? { lat: Number(userLat), lon: Number(userLon) } : null;
        const isNearbyGPS = Boolean(userLocation) && (req.query.nearbyOnly === 'true' || isPlaceholderGPSLabel);

        // Nếu frontend đã chạy Bước 1 (reverse-geocode) thì tái sử dụng ngay (0ms), tránh gọi trùng Nominatim;
        // nếu chưa có thì backend tự reverse-geocode làm chốt an toàn.
        let detectedDistrict = String(resolvedDistrict || '').trim();
        let detectedProvince = 'TP. Hồ Chí Minh';
        let detectedAddress = String(resolvedAddress || '').trim();
        if (isNearbyGPS && userLocation && !detectedDistrict) {
            const revInfo = await xacDinhQuanTuToaDo(userLocation.lat, userLocation.lon);
            detectedDistrict = revInfo.quan || '';
            detectedProvince = revInfo.tinh || 'TP. Hồ Chí Minh';
            detectedAddress = revInfo.diaChiDep || (detectedDistrict ? `${detectedDistrict}, ${detectedProvince}` : detectedProvince);
        } else if (detectedDistrict && !detectedAddress) {
            detectedAddress = `${detectedDistrict}, ${detectedProvince}`;
        }

        const areaQuery = isNearbyGPS
            ? (detectedDistrict ? `${detectedDistrict}, ${detectedProvince}` : detectedProvince)
            : ((!isPlaceholderGPSLabel && rawAreaInput) ? rawAreaInput : (detectedDistrict ? `${detectedDistrict}, ${detectedProvince}` : (hoSo?.khu_vuc_sinh_song || 'Thành phố Hồ Chí Minh')));

        // QUAN TRỌNG: Nếu ô khu vực đang chứa địa chỉ đầy đủ (VD: "Đường Anh Đào 2, Phường Long Bình, Thành phố Thủ Đức, TP. Hồ Chí Minh")
        // thì trích xuất ĐÚNG tên Quận/Huyện ("Thành phố Thủ Đức") thay vì cắt nhầm phần đầu ("Đường Anh Đào 2")!
        const parsedDistrictFromText = !detectedDistrict ? chuanHoaQuanTuDiaChi(areaQuery, '') : '';
        const areaFirstRaw = (
            detectedDistrict
            || (parsedDistrictFromText && parsedDistrictFromText !== 'TP. Hồ Chí Minh' ? parsedDistrictFromText : '')
            || areaQuery.split(',')[0]
            || ''
        ).trim();
        const firstPartArea = normalizeText(areaFirstRaw);
        const normAreaFull = normalizeText(areaQuery);
        const isWholeCity = !firstPartArea || firstPartArea.includes('ho chi minh') || firstPartArea.includes('tphcm');
        const matchedTamQuan = Object.entries(TAM_QUAN_TPHCM).find(([k]) => normalizeText(k) === firstPartArea)?.[1] || null;
        const isHCM = isWholeCity || Boolean(matchedTamQuan) || normAreaFull.includes('ho chi minh') || normAreaFull.includes('tphcm');

        let center = userLocation
            ? { lat: userLocation.lat, lon: userLocation.lon, label: detectedAddress || (detectedDistrict ? `${detectedDistrict}, ${detectedProvince}` : 'Vị trí hiện tại của bạn') }
            : (matchedTamQuan
                ? { lat: matchedTamQuan.lat, lon: matchedTamQuan.lon, label: areaQuery }
                : { lat: 10.7769, lon: 106.7009, label: areaQuery });
        let bbox = null;
        let mapApiOnline = false;

        // 1. Tối ưu tốc độ: TP.HCM và các Quận/Huyện nội thành dùng tọa độ tâm tức thì (0ms), chỉ gọi Nominatim khi tra tỉnh/khu vực ngoài TP.HCM
        if (!isHCM && (!isNearbyGPS || detectedDistrict)) {
            const geoArea = await fetchNominatim(`${areaQuery}, Việt Nam`, 1);
            if (geoArea.length > 0) {
                if (!userLocation) {
                    center = { lat: Number(geoArea[0].lat), lon: Number(geoArea[0].lon), label: geoArea[0].display_name || areaQuery };
                }
                if (Array.isArray(geoArea[0].boundingbox) && geoArea[0].boundingbox.length === 4) {
                    bbox = geoArea[0].boundingbox;
                }
                mapApiOnline = true;
            }
        }

        const seenNames = new Set();
        const combined = [];
        const normName = normalizeText(nameQuery);
        const refLat = userLocation ? userLocation.lat : center.lat;
        const refLon = userLocation ? userLocation.lon : center.lon;

        const addUniqueHospital = (bv, nguon) => {
            const cleanName = chuanHoaTenCoSoYTe(bv.ten_benh_vien, bv.hinh_thuc_to_chuc || 'Bệnh viện');
            const nTen = normalizeText(cleanName);
            if (!nTen) return;

            const hasExactCoords = bv.toa_do_chinh_xac !== false && Boolean(bv.vi_do && bv.kinh_do);
            // Nếu trùng tên với bệnh viện OpenData trước đó vốn chưa có tọa độ chính xác -> cập nhật tọa độ GPS thật từ OSM!
            const dupExisting = combined.find(x => {
                const nx = normalizeText(x.ten_benh_vien);
                return nx === nTen || (nx.length >= 12 && nTen.includes(nx)) || (nTen.length >= 12 && nx.includes(nTen));
            });
            if (dupExisting) {
                if (!dupExisting.toa_do_chinh_xac && hasExactCoords) {
                    dupExisting.vi_do = Number(bv.vi_do);
                    dupExisting.kinh_do = Number(bv.kinh_do);
                    dupExisting.toa_do_chinh_xac = true;
                    const newDist = tinhKhoangCachKm(refLat, refLon, dupExisting.vi_do, dupExisting.kinh_do);
                    if (newDist !== null) dupExisting.khoang_cach_km = newDist;
                }
                return;
            }
            if (seenNames.has(nTen)) return;
            seenNames.add(nTen);

            const dist = (bv.vi_do && bv.kinh_do)
                ? (tinhKhoangCachKm(refLat, refLon, bv.vi_do, bv.kinh_do) ?? Number(bv.khoang_cach_km || 2))
                : Number(bv.khoang_cach_km || 2);
            const kvNorm = normalizeText(`${bv.khu_vuc || ''} ${bv.dia_chi || ''}`);
            const trongQuanHienTai = Boolean(firstPartArea && !isWholeCity && khopQuanHuyenChuan(kvNorm, firstPartArea));

            combined.push({
                ...bv,
                ten_benh_vien: cleanName,
                vi_do: bv.vi_do ? Number(bv.vi_do) : center.lat,
                kinh_do: bv.kinh_do ? Number(bv.kinh_do) : center.lon,
                toa_do_chinh_xac: hasExactCoords,
                trong_quan_hien_tai: trongQuanHienTai,
                dia_chi: bv.dia_chi || bv.khu_vuc,
                khoang_cach_km: dist,
                nguon
            });
        };

        // Lớp 1: PostgreSQL CO_SO_Y_TE (ưu tiên dữ liệu quản trị viên cấu hình)
        for (const bv of bvRes.rows) {
            const nTen = normalizeText(bv.ten_benh_vien);
            const fullAreaText = `${bv.khu_vuc || ''} ${bv.dia_chi || ''} ${bv.ten_benh_vien || ''}`;
            const distKm = (bv.vi_do && bv.kinh_do) ? tinhKhoangCachKm(refLat, refLon, bv.vi_do, bv.kinh_do) : null;
            const matchByArea = isWholeCity || khopQuanHuyenChuan(fullAreaText, firstPartArea);
            const matchByGPS = isNearbyGPS && ((distKm !== null && distKm <= 5.5) || (!isWholeCity && matchByArea));
            if ((!normName || nTen.includes(normName)) && (matchByGPS || (!isNearbyGPS && matchByArea))) {
                addUniqueHospital({ ...bv, toa_do_chinh_xac: Boolean(bv.vi_do && bv.kinh_do) }, 'DB_POSTGRES');
            }
        }

        // Lớp 2: Dữ liệu chuẩn Sở Y tế / Bộ Y tế TP.HCM (đã lọc sạch tên bệnh viện rõ ràng & tọa độ chính xác)
        const odResult = await taiToanBoBenhVienOpenData();
        const openDataList = odResult.hospitals || DATASET_BENH_VIEN_JSON;
        if (odResult.sourceOnline) mapApiOnline = true;
        const enrichOpenDataItem = (rawBv) => {
            if (rawBv.toa_do_chinh_xac === false) {
                const geoHit = layToaDoDaGeocode(rawBv.ten_benh_vien, rawBv.dia_chi);
                if (geoHit && trongVungTPHCM(geoHit.lat, geoHit.lon)) {
                    return { ...rawBv, vi_do: geoHit.lat, kinh_do: geoHit.lon, toa_do_chinh_xac: true };
                }
            }
            return rawBv;
        };
        for (const rawBv of openDataList) {
            const bv = enrichOpenDataItem(rawBv);
            const nTen = normalizeText(bv.ten_benh_vien);
            const fullAreaText = `${bv.khu_vuc || ''} ${bv.tinh_thanh || 'ho chi minh'} ${bv.dia_chi || ''} ${bv.ten_benh_vien || ''}`;
            const distKm = (bv.vi_do && bv.kinh_do) ? tinhKhoangCachKm(refLat, refLon, bv.vi_do, bv.kinh_do) : null;
            const matchName = !normName || nTen.includes(normName);
            const matchArea = (isWholeCity && normalizeText(fullAreaText).includes('ho chi minh')) || (!isWholeCity && khopQuanHuyenChuan(fullAreaText, firstPartArea));
            // Khi chọn Vị trí của tôi: Liệt kê TOÀN BỘ bệnh viện trong Quận đang đứng + các bệnh viện tọa độ chính xác gần <= 5.5km
            const matchByGPS = isNearbyGPS && (matchArea || (bv.toa_do_chinh_xac !== false && distKm !== null && distKm <= 5.5));
            if (matchName && (matchByGPS || (!isNearbyGPS && matchArea))) {
                addUniqueHospital(bv, bv.nguon || 'OPENDATA_TPHCM');
            }
        }

        // QUAN TRỌNG: Nếu người dùng gõ thẳng tên 1 bệnh viện bất kỳ (VD: "Chợ Rẫy", "STO Phương Đông", "Đức Khang")
        // mà chưa xác định vị trí / đang để mặc định ở quận khác -> tự động tìm xuyên toàn bộ TP.HCM để luôn trỏ trúng đúng bệnh viện!
        if (normName && normName.length >= 2 && combined.length === 0) {
            for (const rawBv of openDataList) {
                const bv = enrichOpenDataItem(rawBv);
                if (normalizeText(bv.ten_benh_vien).includes(normName)) {
                    addUniqueHospital(bv, bv.nguon || 'OPENDATA_TPHCM');
                }
            }
        }

        // Lớp 3: Tối ưu tốc độ phản hồi (chỉ gọi Overpass/Nominatim chậm khi tra tỉnh ngoài TP.HCM, tìm theo tên chưa có kết quả, hoặc quận có < 15 cơ sở từ Sở Y tế)
        const needSlowOsmFallback = !isHCM || (Boolean(normName) && combined.length < 5) || (!isWholeCity && combined.length < 15) || (isWholeCity && combined.length < 100);
        if (needSlowOsmFallback) {
            const effectiveBbox = bbox || (
                !isWholeCity
                    ? [center.lat - 0.036, center.lat + 0.036, center.lon - 0.036, center.lon + 0.036]
                    : null
            );
            const viewbox = effectiveBbox ? `${effectiveBbox[2]},${effectiveBbox[1]},${effectiveBbox[3]},${effectiveBbox[0]}` : null;
            const osmSearchText = nameQuery
                ? (normalizeText(nameQuery).includes('benh vien') ? `${nameQuery} ${areaQuery}` : `Bệnh viện ${nameQuery} ${areaQuery}`)
                : `Bệnh viện ${areaQuery}`;

            const [osmRaw, overpassItems] = await Promise.all([
                fetchNominatim(osmSearchText, 20, !nameQuery ? viewbox : null),
                (!nameQuery && effectiveBbox) ? fetchOverpassHospitals(firstPartArea || areaQuery, effectiveBbox) : Promise.resolve([])
            ]);

            let mapIdx = 1;
            for (const item of overpassItems) {
                if (!laTenBenhVienOSMHopLe(item.name)) continue;
                if (normName && !normalizeText(item.name).includes(normName)) continue;
                const cleanName = chuanHoaTenCoSoYTe(item.name, 'Bệnh viện');
                const tuyenInfo = suyLuanTuyenBenhVien(cleanName);
                addUniqueHospital({
                    ma_bv: `MAP_OV_${mapIdx++}`, ten_benh_vien: cleanName, khu_vuc: detectedDistrict || areaQuery.split(',')[0] || areaQuery,
                    dia_chi: item.dia_chi || areaQuery, ...tuyenInfo, vi_do: Number(item.lat), kinh_do: Number(item.lon), toa_do_chinh_xac: true
                }, 'MAP_API_OSM');
                mapApiOnline = true;
            }

            for (const item of osmRaw) {
                const rawName = (item.name || item.display_name?.split(',')[0] || '').trim();
                if (!laTenBenhVienOSMHopLe(rawName)) continue;
                if (normName && !normalizeText(rawName).includes(normName)) continue;
                const cleanName = chuanHoaTenCoSoYTe(rawName, 'Bệnh viện');
                const addr = item.address || {};
                const khuVucItem = addr.city_district || addr.suburb || addr.county || addr.district || addr.city || areaQuery;
                const tuyenInfo = suyLuanTuyenBenhVien(cleanName);
                addUniqueHospital({
                    ma_bv: `MAP_${mapIdx++}`, ten_benh_vien: cleanName, khu_vuc: khuVucItem,
                    dia_chi: item.display_name || khuVucItem, ...tuyenInfo, vi_do: Number(item.lat), kinh_do: Number(item.lon), toa_do_chinh_xac: true
                }, 'MAP_API_OSM');
                mapApiOnline = true;
            }
        }

        // Khi người dùng tìm thẳng theo tên bệnh viện (chưa bật GPS) hoặc kết quả chỉ có 1-3 cơ sở:
        // Tự động định vị tọa độ thực tế (geocode + cache) cho các cơ sở chưa có tọa độ chính xác để bản đồ trỏ thẳng đúng vị trí bệnh viện!
        if (normName || combined.length <= 3) {
            const needExact = combined.filter(x => x.toa_do_chinh_xac === false).slice(0, 3);
            if (needExact.length > 0) {
                await Promise.all(needExact.map(async (item) => {
                    const geo = await dinhViCoSoThucTe({ ten: item.ten_benh_vien, diaChi: item.dia_chi, khuVuc: item.khu_vuc });
                    if (geo && geo.success && geo.lat && geo.lon) {
                        item.vi_do = geo.lat;
                        item.kinh_do = geo.lon;
                        item.toa_do_chinh_xac = true;
                        const d = tinhKhoangCachKm(refLat, refLon, geo.lat, geo.lon);
                        if (d !== null) item.khoang_cach_km = d;
                    }
                }));
            }
        }

        // Nếu đang tìm thẳng theo tên 1 bệnh viện (và chưa bật GPS) -> đưa tâm bản đồ về đúng vị trí bệnh viện đó!
        if (!userLocation && normName && combined.length > 0 && combined[0].vi_do && combined[0].kinh_do) {
            center = {
                lat: Number(combined[0].vi_do),
                lon: Number(combined[0].kinh_do),
                label: combined[0].ten_benh_vien
            };
        }

        const finalRaw = combined.length > 0 ? combined : bvRes.rows.map(bv => ({
            ...bv,
            ten_benh_vien: chuanHoaTenCoSoYTe(bv.ten_benh_vien, 'Bệnh viện'),
            vi_do: bv.vi_do ? Number(bv.vi_do) : 10.8037,
            kinh_do: bv.kinh_do ? Number(bv.kinh_do) : 106.6951,
            toa_do_chinh_xac: Boolean(bv.vi_do && bv.kinh_do),
            dia_chi: bv.dia_chi || bv.khu_vuc,
            nguon: 'DB_POSTGRES'
        }));

        const nowVN = new Date();
        const evaluated = finalRaw.map(bv => {
            const nBV = normalizeText(bv.ten_benh_vien);
            const nTuyen = normalizeText(bv.tuyen_kham);
            let dungTuyen = false;
            let laNoiDK = false;
            let nhanTuyenChiTiet = 'Trái tuyến';
            if (normDK && (nBV.includes(normDK) || normDK.includes(nBV))) {
                dungTuyen = true;
                laNoiDK = true;
                nhanTuyenChiTiet = 'Đúng tuyến (Nơi ĐK ban đầu)';
            } else if (nTuyen.includes('huyen') || nTuyen.includes('quan') || nTuyen.includes('xa')) {
                dungTuyen = true;
                nhanTuyenChiTiet = 'Đúng tuyến (Thông tuyến Huyện)';
            }
            return {
                ...bv,
                dung_tuyen: dungTuyen,
                la_noi_dk: laNoiDK,
                nhan_tuyen_chi_tiet: nhanTuyenChiTiet,
                trang_thai_hoat_dong: tinhTrangThaiHoatDongVN(bv, nowVN)
            };
        });

        // Tìm khoảng cách ngắn nhất tuyệt đối (tính cả trái tuyến) để gắn nhãn cho người có điều kiện cần đi gần nhất
        const accurateList = evaluated.filter(x => x.toa_do_chinh_xac && Number.isFinite(Number(x.khoang_cach_km)));
        const minDistAll = accurateList.length > 0 ? Math.min(...accurateList.map(x => Number(x.khoang_cach_km))) : null;

        // XẾP HẠNG CHUẨN:
        // 1) Nhóm ĐÚNG TUYẾN / CÙNG TUYẾN BHYT lên đầu -> ưu tiên nơi ĐK ban đầu & gần vị trí hiện tại nhất (hoặc Bệnh viện trước Phòng khám khi xem toàn khu vực)
        // 2) Nhóm TRÁI TUYẾN ngay phía sau (vẫn hiện đầy đủ) -> cũng xếp tương tự!
        const results = evaluated
            .map(bv => ({
                ...bv,
                la_gan_nhat_khu_vuc: minDistAll !== null && bv.toa_do_chinh_xac && Number(bv.khoang_cach_km) === minDistAll
            }))
            .sort((a, b) =>
                ((b.trang_thai_hoat_dong?.maTrangThai !== 'NGUNG_HOAT_DONG' ? 1 : 0) - (a.trang_thai_hoat_dong?.maTrangThai !== 'NGUNG_HOAT_DONG' ? 1 : 0)) ||
                ((b.dung_tuyen ? 1 : 0) - (a.dung_tuyen ? 1 : 0)) ||
                (!isNearbyGPS ? ((b.la_noi_dk ? 1 : 0) - (a.la_noi_dk ? 1 : 0)) : 0) ||
                (!isNearbyGPS ? ((b.la_benh_vien !== false ? 1 : 0) - (a.la_benh_vien !== false ? 1 : 0)) : 0) ||
                ((b.toa_do_chinh_xac ? 1 : 0) - (a.toa_do_chinh_xac ? 1 : 0)) ||
                ((Number(a.khoang_cach_km) || 999) - (Number(b.khoang_cach_km) || 999)) ||
                ((b.la_benh_vien !== false ? 1 : 0) - (a.la_benh_vien !== false ? 1 : 0)) ||
                ((b.la_noi_dk ? 1 : 0) - (a.la_noi_dk ? 1 : 0))
            );

        res.json({
            mapApiOnline,
            openDataOnline: odResult.sourceOnline,
            gioVietNam: layThoiGianVietNam(nowVN).hienThi,
            detectedDistrict: detectedDistrict || (!isWholeCity ? areaFirstRaw : ''),
            detectedAddress: detectedAddress || (detectedDistrict ? `${detectedDistrict}, ${detectedProvince}` : ''),
            center,
            userLocation: userLocation ? { ...userLocation, address: detectedAddress || '' } : null,
            noiDangKyKcb: hoSo?.noi_dang_ky_kcb || null,
            mucHuongThe: hoSo?.muc_huong_co_ban || 80,
            hospitals: results
        });
    } catch (err) { res.status(500).json({ error: err.message }); }
});

// API mở công khai cho App Mobile & Web: Toàn bộ bệnh viện TP.HCM từ Cổng Dữ Liệu Mở + Trạng thái mở/đóng theo giờ Việt Nam
router.get('/api/opendata/benh-vien-tphcm', async (req, res) => {
    try {
        const quan = (req.query.quan || '').trim();
        const q = (req.query.q || '').trim();
        const refresh = req.query.refresh === 'true';
        const od = await taiToanBoBenhVienOpenData(refresh);
        const nowVN = new Date();
        let list = ganTrangThaiHoatDongChoDanhSach(od.hospitals, nowVN);

        if (quan) {
            const nQuan = normalizeText(quan);
            list = list.filter(bv => normalizeText(`${bv.khu_vuc} ${bv.dia_chi}`).includes(nQuan));
        }
        if (q) {
            const nQ = normalizeText(q);
            list = list.filter(bv => normalizeText(`${bv.ten_benh_vien} ${bv.dia_chi} ${bv.so_giay_phep || ''}`).includes(nQ));
        }
        res.json({
            nguonApi: 'Cổng dữ liệu mở TP. Hồ Chí Minh (Sở Y tế)',
            resourceId: OPENDATA_RESOURCE_ID,
            openDataOnline: od.sourceOnline,
            gioVietNam: layThoiGianVietNam(nowVN).hienThi,
            tongSoCoSo: list.length,
            hospitals: list
        });
    } catch (err) { res.status(500).json({ error: err.message }); }
});

// ==========================================
// 3. MỤC 1 HỢP NHẤT: TRA CỨU MỌI BỆNH (DB + AI CHẠY NGẦM) + TOÀN BỘ BV TRONG QUẬN + PREVIEW CHÍNH SÁCH BÔI VÀNG
// ==========================================
const DANH_SACH_QUAN_TPHCM = [
    { ten: 'Quận 1', aliases: ['quan 1', 'q1', 'q 1'] },
    { ten: 'Quận 3', aliases: ['quan 3', 'q3', 'q 3'] },
    { ten: 'Quận 4', aliases: ['quan 4', 'q4', 'q 4'] },
    { ten: 'Quận 5', aliases: ['quan 5', 'q5', 'q 5'] },
    { ten: 'Quận 6', aliases: ['quan 6', 'q6', 'q 6'] },
    { ten: 'Quận 7', aliases: ['quan 7', 'q7', 'q 7'] },
    { ten: 'Quận 8', aliases: ['quan 8', 'q8', 'q 8'] },
    { ten: 'Quận 10', aliases: ['quan 10', 'q10', 'q 10'] },
    { ten: 'Quận 11', aliases: ['quan 11', 'q11', 'q 11'] },
    { ten: 'Quận 12', aliases: ['quan 12', 'q12', 'q 12'] },
    { ten: 'Quận Bình Thạnh', aliases: ['quan binh thanh', 'binh thanh'] },
    { ten: 'Quận Bình Tân', aliases: ['quan binh tan', 'binh tan'] },
    { ten: 'Quận Gò Vấp', aliases: ['quan go vap', 'go vap'] },
    { ten: 'Quận Phú Nhuận', aliases: ['quan phu nhuan', 'phu nhuan'] },
    { ten: 'Quận Tân Bình', aliases: ['quan tan binh', 'tan binh'] },
    { ten: 'Quận Tân Phú', aliases: ['quan tan phu', 'tan phu'] },
    { ten: 'Thành phố Thủ Đức', aliases: ['thanh pho thu duc', 'tp thu duc', 'thu duc', 'quan 2', 'quan 9'] },
    { ten: 'Huyện Bình Chánh', aliases: ['huyen binh chanh', 'binh chanh'] },
    { ten: 'Huyện Cần Giờ', aliases: ['huyen can gio', 'can gio'] },
    { ten: 'Huyện Củ Chi', aliases: ['huyen cu chi', 'cu chi'] },
    { ten: 'Huyện Hóc Môn', aliases: ['huyen hoc mon', 'hoc mon'] },
    { ten: 'Huyện Nhà Bè', aliases: ['huyen nha be', 'nha be'] }
];

function timBenhVienTrongCauHoi(rawQuery, allCandidates = []) {
    const normQ = normalizeText(rawQuery || '');
    if (!normQ || normQ.length < 4) return { benhVienPhatHien: null, matchedPhrase: '' };

    let bestMatch = null;
    let bestScore = 0;
    let bestPhrase = '';

    for (const bv of allCandidates) {
        const fullName = normalizeText(bv.ten_benh_vien || '');
        if (!fullName || fullName.length < 5) continue;

        // Tạo các biến thể tên bệnh viện rõ ràng (tên đầy đủ & tên rút gọn phổ biến)
        const withoutPrefix = fullName
            .replace(/^(benh vien da khoa quoc te|benh vien da khoa khu vuc|benh vien da khoa|benh vien chuyen khoa|benh vien quoc te|benh vien|trung tam y te)\s+/, '')
            .trim();
        const withoutCity = withoutPrefix
            .replace(/\s+(tp hcm|tphcm|thanh pho ho chi minh|ho chi minh|co so \d+|quan \d+ cu)$/g, '')
            .trim();

        const variants = [
            fullName,
            fullName.replace(/\s+(tp hcm|tphcm|thanh pho ho chi minh)$/g, '').trim(),
            withoutPrefix,
            withoutCity
        ].filter(v => v && v.length >= 5);

        // Bỏ qua các tên rút gọn quá chung chung chỉ là tên quận/thành phố (VD "quan 5", "thu duc", "sai gon", "ho chi minh") trừ khi có chữ "benh vien" đi kèm
        const GENERIC_PLACE_WORDS = new Set([
            'sai gon', 'ho chi minh', 'tp hcm', 'tphcm', 'thanh pho ho chi minh',
            'ha noi', 'da nang', 'can tho', 'viet nam', 'quoc te', 'da khoa', 'khu vuc', 'nhan dan', 'trung uong', 'thanh pho'
        ]);
        const isJustDistrictName = (v) => GENERIC_PLACE_WORDS.has(v) || DANH_SACH_QUAN_TPHCM.some(q =>
            normalizeText(q.ten) === v || q.aliases.includes(v)
        );

        for (const v of variants) {
            if (isJustDistrictName(v)) continue;
            const re = new RegExp(`(?:^|\\s)${v.replace(/\s+/g, '\\s+')}(?:$|\\s)`);
            if (re.test(normQ)) {
                const isExactFull = v === fullName ? 15 : 0;
                const isExactCoords = bv.toa_do_chinh_xac !== false ? 5 : 0;
                const score = v.length + isExactFull + isExactCoords;
                if (score > bestScore) {
                    bestScore = score;
                    bestMatch = bv;
                    bestPhrase = v;
                }
            }
        }
    }

    return { benhVienPhatHien: bestMatch, matchedPhrase: bestPhrase };
}

function tachQuanVaBenhTuCauHoi(rawQuery, allHospitals = []) {
    const raw = (rawQuery || '').trim();
    const norm = normalizeText(raw);

    // 1. Phát hiện tên Bệnh viện đích trong câu hỏi trước (VD: "Bệnh viện Đại học Y Dược", "Bệnh viện Hoàn Mỹ Thủ Đức")
    const { benhVienPhatHien, matchedPhrase } = timBenhVienTrongCauHoi(raw, allHospitals);

    // 2. Phát hiện Quận/Huyện trong phần còn lại của câu hỏi
    // Nếu người dùng nói "đi khám ... ở Thủ Đức nhưng có đăng ký BHYT ở Tân Phú" -> ưu tiên Quận ĐI KHÁM (Thủ Đức), không nhầm sang Quận đăng ký (Tân Phú)!
    const normWithoutHospital = matchedPhrase
        ? norm.replace(new RegExp(`(?:benh vien\\s+)?${matchedPhrase.replace(/\s+/g, '\\s+')}`, 'g'), ' ').replace(/\s+/g, ' ').trim()
        : norm;
    const normForDestinationDistrict = normWithoutHospital
        .replace(/\b(?:nhung\s+)?(?:co\s+|da\s+)?dang\s+ky\s+(?:the\s+)?(?:bhyt|kcb)?\s*(?:ban\s+dau\s*)?(?:o|tai)\s+[a-z0-9\s]{2,28}?(?=\s+(?:thi|va|nhung|ma|nen|co|huong|duoc|khong|vi|khi)|$)/g, ' ')
        .replace(/\s+/g, ' ')
        .trim();

    let quanPhatHien = '';
    let matchedAlias = '';
    const sorted = [...DANH_SACH_QUAN_TPHCM].sort((a, b) => b.ten.length - a.ten.length);
    const timQuanTrongChuoi = (str) => {
        for (const q of sorted) {
            for (const al of q.aliases) {
                const re = new RegExp(`(?:^|\\s)${al.replace(/\s+/g, '\\s+')}(?:$|\\s)`);
                if (re.test(str)) return { ten: q.ten, alias: al };
            }
        }
        return null;
    };
    const foundDest = timQuanTrongChuoi(normForDestinationDistrict) || timQuanTrongChuoi(normWithoutHospital);
    if (foundDest) {
        quanPhatHien = foundDest.ten;
        matchedAlias = foundDest.alias;
    }

    // 3. Tách lõi tên bệnh (loại bỏ tên bệnh viện, tên quận và các từ hỏi về quyền lợi BHYT chung chung)
    let cleanNorm = normWithoutHospital;
    if (matchedAlias) {
        cleanNorm = cleanNorm.replace(new RegExp(`(?:^|\\s)(?:toi dang o|dang o|o|tai|khu vuc|quan|huyen|tp|thanh pho)?\\s*${matchedAlias.replace(/\s+/g, '\\s+')}(?:$|\\s)`, 'g'), ' ');
    }
    const stopWords = new Set([
        'toi', 'minh', 'em', 'anh', 'chi', 'nguoi', 'dan', 'dang', 'can', 'muon', 'bi', 'di', 'hoi', 've',
        'tra', 'cuu', 'xem', 'cho', 'biet', 'quyen', 'loi', 'bao', 'hiem', 'y', 'te', 'bhyt', 'chi',
        'nhieu', 'phan', 'tram', 'tien', 'benh', 'vien', 'co', 'so', 'kham', 'chua', 'duoc', 'khong',
        'va', 'o', 'tai', 'cua', 'voi', 'khi', 'neu', 'thi', 'la', 'gi', 'nao', 'noi', 'ngoai', 'tru',
        'dung', 'trai', 'tuyen', 'muc', 'huong', 'thanh', 'toan', 'cap', 'cuu', 'nhap', 'da', 'khoa',
        'tp', 'hcm', 'tphcm', 'ho', 'chi', 'minh', 'nhung', 'nho', 'tu', 'van', 'giup'
    ]);
    const remainingDiseaseTokens = cleanNorm
        .split(' ')
        .map(w => w.trim())
        .filter(w => w.length >= 2 && !stopWords.has(w) && !/^\d+$/.test(w));

    let cleanBenh = raw;
    if (matchedAlias) {
        cleanBenh = cleanBenh
            .replace(/(?:và\s+)?(?:tôi\s+|mình\s+)?(?:đang\s+)?(?:ở|tại|khu vực|quận|huyện|tp\.?|thành phố)\s*[^\.,;\?!]*/gi, (m) => {
                return normalizeText(m).includes(matchedAlias) ? '' : m;
            })
            .trim();
    }
    cleanBenh = cleanBenh
        .replace(/^(tôi|mình|em|anh|chị)\s+(cần|muốn|bị|đi|hỏi về|tra cứu)\s+/i, '')
        .replace(/\b(được\s+bhyt\s+trả\s+bao\s+nhiêu.*|có\s+được\s+chi\s+trả\s+không.*|bao\s+nhiêu\s+tiền.*)$/i, '')
        .trim();

    return {
        benhVienPhatHien,
        quanPhatHien,
        coBenhCuThe: remainingDiseaseTokens.length > 0,
        tuKhoaBenh: remainingDiseaseTokens.length > 0 ? (cleanBenh || remainingDiseaseTokens.join(' ')) : ''
    };
}

function layBenhVienTrongKhuVuc(khuVucTarget, dbHospitals, openDataHospitals = [], extraHospitals = []) {
    const normKV = normalizeText((khuVucTarget || '').split(',')[0] || '');
    const isWholeHCM = !normKV || normKV.includes('ho chi minh') || normKV.includes('tphcm');
    const seen = new Set();
    const list = [];

    const pushBV = (bv, nguon) => {
        if (!bv || !bv.ten_benh_vien) return;
        const cleanTen = chuanHoaTenCoSoYTe(bv.ten_benh_vien, bv.hinh_thuc_to_chuc || 'Bệnh viện');
        const nTen = normalizeText(cleanTen);
        if (!nTen || seen.has(nTen)) return;
        for (const ex of seen) {
            if ((ex.length >= 12 && nTen.includes(ex)) || (nTen.length >= 12 && ex.includes(nTen))) return;
        }
        seen.add(nTen);
        const tuyenInfo = suyLuanTuyenBenhVien(cleanTen);
        list.push({
            ...bv,
            ten_benh_vien: cleanTen,
            khu_vuc: bv.khu_vuc || khuVucTarget || 'TP.HCM',
            dia_chi: bv.dia_chi || bv.khu_vuc || '',
            tuyen_kham: bv.tuyen_kham || tuyenInfo.tuyen_kham,
            ty_le_chi_tra_noi_tru: bv.ty_le_chi_tra_noi_tru ?? tuyenInfo.ty_le_chi_tra_noi_tru,
            ty_le_chi_tra_ngoai_tru: bv.ty_le_chi_tra_ngoai_tru ?? tuyenInfo.ty_le_chi_tra_ngoai_tru,
            khoang_cach_km: Number(bv.khoang_cach_km ?? 2.5),
            nguon: bv.nguon || nguon
        });
    };

    for (const extra of (Array.isArray(extraHospitals) ? extraHospitals : [extraHospitals])) {
        if (extra?.ten_benh_vien) pushBV(extra, extra.nguon || 'MAP_API_OSM');
    }
    for (const bv of dbHospitals) {
        const fullArea = `${bv.khu_vuc || ''} ${bv.dia_chi || ''} ${bv.ten_benh_vien || ''}`;
        if (isWholeHCM || khopQuanHuyenChuan(fullArea, normKV)) pushBV(bv, 'DB_POSTGRES');
    }
    const sourceHospitals = (openDataHospitals && openDataHospitals.length > 0) ? openDataHospitals : DATASET_BENH_VIEN_JSON;
    for (const bv of sourceHospitals) {
        const fullArea = `${bv.khu_vuc || ''} ${bv.dia_chi || ''} ${bv.ten_benh_vien || ''}`;
        if (isWholeHCM || khopQuanHuyenChuan(fullArea, normKV)) pushBV(bv, bv.nguon || 'OPENDATA_TPHCM');
    }

    if (list.length === 0) {
        for (const bv of dbHospitals) pushBV(bv, 'DB_POSTGRES');
    }
    return list;
}

// ==========================================
// PHÂN LOẠI Ý ĐỊNH (INTENT ROUTING): CÂU HỎI THỦ TỤC / QUY ĐỊNH LUẬT BHYT VS TRA CỨU BỆNH LÝ
// ==========================================
function laCauHoiCoBenhCuThe(norm) {
    return /\b(mo mat|kham mat|dau mat|thuy tinh the|phaco|gay xuong|day chang|viem ruot thua|ruot thua|dau chan|dau tay|dau lung|dau dau|dau bung|da day|noi soi|sot xuat huyet|viem phoi|kham thai|sinh con|sinh mo|chup x quang|x quang|mri|ct|sieu am|xet nghiem|ung thu|chay than|suy than|lupus|thalassemia|hemophilia|tham my|lam dep|can thi|lasik|kham suc khoe|kham tong quat|kham rang|dau rang|sau rang|nho rang|tram rang|nieng rang|rang gia|trong rang|boc su|nha khoa|viem nuou|viem loi|chua tuy|thay khop|dat stent|viem hong|viem xoang|amidan|tai mui hong|da lieu|kham da|viem da|di ung|nam da|tri|soi than|thoat vi|tieu duong|huyet ap|tim mach)\b/.test(norm);
}

// HƯỚNG 1 (CHUẨN 3 TẦNG POSTGRESQL + GEMINI AI):
// KHÔNG hardcode dữ liệu bệnh vào Tầng 1 CSDL. Hàm này CHỈ kiểm tra xem trong câu hỏi có nêu thêm
// bệnh lý / lượt khám nào CHƯA có dòng tương ứng trong bảng DANH_MUC_BENH_BHYT (PostgreSQL) hay không
// -> nếu có thì đẩy sang Tầng 3 (Gemini AI) phân tích & báo về Admin bổ sung vào PostgreSQL!
const NHOM_TIN_HIEU_BENH_KIEM_TRA_PG = [
    {
        nhan: 'Khám / điều trị răng (Nha khoa)',
        queryRe: /\b(kham rang|dau rang|sau rang|nho rang|tram rang|viem nuou|viem loi|nha khoa|chua tuy|lay tuy|rang khon|rang gia|trong rang|nieng rang|boc rang su|boc su|tay trang rang|implant|chinh nha)\b/,
        pgCoveredRe: /\b(rang|nha khoa|chinh nha|implant)\b/
    },
    {
        nhan: 'Khám / điều trị Da liễu',
        queryRe: /\b(da lieu|kham da|viem da|di ung|noi me day|nam da|vay nen|cham da)\b/,
        pgCoveredRe: /\b(da lieu|viem da|di ung|nam da|ngoai da)\b/
    },
    {
        nhan: 'Khám / điều trị Mắt',
        queryRe: /\b(kham mat|dau mat|viem ket mac|mo mat|thuy tinh the|phaco|glocom|can thi|lasik|khuc xa|mo can)\b/,
        pgCoveredRe: /\b(mat|thuy tinh the|phaco|can thi|khuc xa|lasik)\b/
    },
    {
        nhan: 'Đau dạ dày / Nội soi tiêu hóa',
        queryRe: /\b(da day|dau bao tu|viem loet da day|trao nguoc da day|noi soi)\b/,
        pgCoveredRe: /\b(da day|bao tu|noi soi|tieu hoa)\b/
    },
    {
        nhan: 'Chụp X-quang / Siêu âm / CT / MRI / Xét nghiệm',
        queryRe: /\b(chup x quang|x quang|chup mri|chup ct|sieu am|xet nghiem mau|xet nghiem)\b/,
        pgCoveredRe: /\b(x quang|mri|sieu am|xet nghiem|chan doan hinh anh)\b/
    },
    {
        nhan: 'Khám thai / Sinh con (Thai sản)',
        queryRe: /\b(kham thai|sinh con|sinh mo|de thuong|de mo|thai san)\b/,
        pgCoveredRe: /\b(kham thai|sinh con|sinh mo|thai san)\b/
    },
    {
        nhan: 'Chấn thương / Gãy xương / Đứt dây chằng / Thay khớp',
        queryRe: /\b(gay xuong|day chang|dut day chang|thay khop|chan thuong|trat khop)\b/,
        pgCoveredRe: /\b(gay xuong|day chang|thay khop|chan thuong|xuong)\b/
    },
    {
        nhan: 'Tai Mũi Họng',
        queryRe: /\b(tai mui hong|viem hong|viem xoang|amidan|viem tai|dau hong)\b/,
        pgCoveredRe: /\b(tai mui hong|viem hong|viem xoang|amidan|viem tai)\b/
    },
    {
        nhan: 'Tim mạch / Huyết áp / Tiểu đường',
        queryRe: /\b(tim mach|huyet ap|tieu duong|dai thao duong|dat stent)\b/,
        pgCoveredRe: /\b(tim mach|huyet ap|tieu duong|dai thao duong|stent)\b/
    },
    {
        nhan: 'Bệnh lý khác (viêm phổi, sỏi thận, thoát vị, trĩ...)',
        queryRe: /\b(viem phoi|soi than|thoat vi|benh tri|dau lung|dau dau|dau bung|dau chan|dau tay)\b/,
        pgCoveredRe: /\b(viem phoi|soi than|thoat vi|tri|dau lung|dau dau|dau bung|dau chan|dau tay)\b/
    }
];

function kiemTraCoLuotKhamChuaCoTrongPG(normQ, matchedPgBenh = []) {
    if (!normQ) return { coThieu: false, danhSachThieu: [] };
    const pgTexts = (Array.isArray(matchedPgBenh) ? matchedPgBenh : []).map(b => normalizeText(b.ten_benh || ''));
    const danhSachThieu = [];

    for (const nhom of NHOM_TIN_HIEU_BENH_KIEM_TRA_PG) {
        if (!nhom.queryRe.test(normQ)) continue;
        const daCoTrongPG = pgTexts.some(t => nhom.pgCoveredRe.test(t));
        if (!daCoTrongPG) {
            danhSachThieu.push(nhom.nhan);
        }
    }

    // Kiểm tra thêm câu ghép kiểu "xong đi qua khám ... / bệnh khác ..." khi mới khớp 1 bệnh PG nhưng vế sau nhắc khám thêm bệnh lạ chưa có trong danh sách trên
    if (danhSachThieu.length === 0 && matchedPgBenh.length === 1) {
        const coVeGhep = /\b(xong di qua|xong qua|xong di kham|roi di kham|benh khac|kham them)\b/.test(normQ);
        if (coVeGhep) {
            const afterMatch = normQ.split(/\b(?:xong di qua|xong qua|xong di kham|roi di kham|benh khac|kham them)\b/).slice(1).join(' ');
            const residual = afterMatch.replace(/\b(kham|di|qua|luon|nua|la|vua|xong|muon|co|mot|va|thi|o|tai|bhyt|duoc|khong)\b/g, ' ').replace(/\s+/g, ' ').trim();
            if (residual.length >= 3 && !pgTexts.some(t => residual.split(' ').some(w => w.length >= 3 && t.includes(w)))) {
                danhSachThieu.push(residual);
            }
        }
    }

    return { coThieu: danhSachThieu.length > 0, danhSachThieu };
}

function timViTriXuatHienBenhTrongCau(normQ, benh) {
    const nb = normalizeText(benh?.ten_benh || '');
    if (!normQ || !nb) return 9999;
    const dbStop = new Set(['dieu', 'tri', 'noi', 'tru', 'ngoai', 'dinh', 'ky', 'khong', 'benh', 'ly', 'theo', 'yeu', 'cau', 'phau', 'thuat', 'kham', 'cho', 'nguoi', 'cua', 'va']);
    const tokens = nb.split(' ').filter(w => w.length >= 2 && !dbStop.has(w));
    let minPos = 9999;
    for (let i = 0; i < tokens.length - 1; i++) {
        const idx = normQ.indexOf(`${tokens[i]} ${tokens[i + 1]}`);
        if (idx >= 0 && idx < minPos) minPos = idx;
    }
    if (minPos === 9999) {
        for (const t of tokens) {
            const idx = normQ.indexOf(t);
            if (idx >= 0 && idx < minPos) minPos = idx;
        }
    }
    return minPos;
}

function laCauHoiDangNghiVanTuDo(rawQuery) {
    const raw = String(rawQuery || '').trim();
    const norm = normalizeText(raw);
    if (!norm) return false;
    return raw.includes('?')
        || /\b(duoc ko|duoc khong|co duoc|khong|ko|la gi|bao lau|the nao|khi nao|tai sao|lam sao|co can|can gi|nhu the nao)\b/.test(norm);
}

// ==========================================
// BƯỚC 0 — KIỂM TRA ĐỐI TƯỢNG TRA CỨU & HỒ SƠ TÀI KHOẢN (PROFILE SCOPE GATE)
// Nếu hỏi cho người khác (bạn bè, người thân...) HOẶC ngữ cảnh nêu ĐK ở tỉnh/nơi khác hồ sơ tài khoản
// -> KHÔNG ĐƯỢC PHÉP gắn nơi ĐK BHYT của tài khoản đang đăng nhập mà phải xác định hoàn toàn theo ngữ cảnh!
// ==========================================
const TINH_THANH_NGOAI_TPHCM = [
    { ten: 'Bình Dương', kw: ['binh duong', 'thu dau mot', 'di an', 'thuan an'] },
    { ten: 'Đồng Nai', kw: ['dong nai', 'bien hoa', 'long khanh'] },
    { ten: 'Long An', kw: ['long an', 'tan an', 'duc hoa', 'ben luc'] },
    { ten: 'Bà Rịa - Vũng Tàu', kw: ['vung tau', 'ba ria'] },
    { ten: 'Tây Ninh', kw: ['tay ninh'] },
    { ten: 'Bình Phước', kw: ['binh phuoc', 'dong xoai'] },
    { ten: 'Tiền Giang', kw: ['tien giang', 'my tho'] },
    { ten: 'Bến Tre', kw: ['ben tre'] },
    { ten: 'Cần Thơ', kw: ['can tho', 'ninh kieu'] },
    { ten: 'An Giang', kw: ['an giang', 'long xuyen', 'chau doc'] },
    { ten: 'Kiên Giang', kw: ['kien giang', 'rach gia', 'phu quoc'] },
    { ten: 'Đồng Tháp', kw: ['dong thap', 'cao lanh'] },
    { ten: 'Vĩnh Long', kw: ['vinh long'] },
    { ten: 'Trà Vinh', kw: ['tra vinh'] },
    { ten: 'Sóc Trăng', kw: ['soc trang'] },
    { ten: 'Bạc Liêu', kw: ['bac lieu'] },
    { ten: 'Cà Mau', kw: ['ca mau'] },
    { ten: 'Lâm Đồng', kw: ['lam dong', 'da lat', 'bao loc'] },
    { ten: 'Đắk Lắk', kw: ['dak lak', 'buon ma thuot'] },
    { ten: 'Gia Lai', kw: ['gia lai', 'pleiku'] },
    { ten: 'Khánh Hòa', kw: ['khanh hoa', 'nha trang'] },
    { ten: 'Bình Thuận', kw: ['binh thuan', 'phan thiet'] },
    { ten: 'Ninh Thuận', kw: ['ninh thuan', 'phan rang'] },
    { ten: 'Đà Nẵng', kw: ['da nang'] },
    { ten: 'Thừa Thiên Huế', kw: ['thua thien hue', 'tp hue', 'o hue'] },
    { ten: 'Quảng Nam', kw: ['quang nam', 'tam ky', 'hoi an'] },
    { ten: 'Quảng Ngãi', kw: ['quang ngai'] },
    { ten: 'Bình Định', kw: ['binh dinh', 'quy nhon'] },
    { ten: 'Nghệ An', kw: ['nghe an', 'tp vinh'] },
    { ten: 'Thanh Hóa', kw: ['thanh hoa'] },
    { ten: 'Hà Nội', kw: ['ha noi'] },
    { ten: 'Hải Phòng', kw: ['hai phong'] }
];

function kiemTraDoiTuongVaHoSoApDung(rawQuery, hoSoTaiKhoan) {
    const norm = normalizeText(rawQuery || '');
    if (!norm) {
        return {
            suDungHoSoCaNhan: true,
            laHoiChoNguoiKhac: false,
            laNguCanhKhacHoSo: false,
            hoSoApDung: hoSoTaiKhoan,
            nhanDoiTuong: ''
        };
    }

    // 1. Kiểm tra người dùng có đang hỏi cho BẠN BÈ / NGƯỜI THÂN / NGƯỜI KHÁC không
    const laHoiChoNguoiKhac = /\b(ban toi|ban minh|ban em|ban anh|ban chi|ban cua toi|ban cua minh|ban cua em|nguoi ban|thang ban|con ban|hoi gium|hoi dum|hoi ho|hoi cho ban|cho ban toi|cho ban minh|cho nguoi ban|nguoi than|nguoi nha|ba toi|me toi|bo toi|ong toi|ba noi|ong noi|ba ngoai|ong ngoai|vo toi|chong toi|con toi|em toi|anh toi|chi toi|chu toi|co toi|bac toi|dong nghiep|hang xom|nguoi khac|cho ban ay|cua ban ay|cho anh ay|cho chi ay|cho co ay)\b/.test(norm);

    // 2. Kiểm tra câu hỏi có nêu đăng ký BHYT ở tỉnh khác / nơi khác hồ sơ tài khoản không
    let tinhDangKyNguCanh = '';
    for (const t of TINH_THANH_NGOAI_TPHCM) {
        if (t.kw.some(k => new RegExp(`(?:^|\\s)${k.replace(/\s+/g, '\\s+')}(?:$|\\s)`).test(norm))) {
            tinhDangKyNguCanh = t.ten;
            break;
        }
    }
    const neuTinhKhac = /\b(tinh khac|o tinh|khac tinh|o que|ve que|tinh le)\b/.test(norm);
    const hoSoLaTPHCM = /\b(ho chi minh|tphcm|tp hcm|sai gon|binh thanh|go vap|thu duc|tan binh|tan phu|phu nhuan|binh tan|binh chanh|cu chi|hoc mon|nha be|can gio|quan [1-9]|quan 1[0-2])\b/.test(
        normalizeText(`${hoSoTaiKhoan?.noi_dang_ky_kcb || ''} ${hoSoTaiKhoan?.khu_vuc_sinh_song || ''}`)
    );
    const laNguCanhKhacHoSo = Boolean(tinhDangKyNguCanh && hoSoLaTPHCM) || Boolean(neuTinhKhac && hoSoLaTPHCM);

    if (!laHoiChoNguoiKhac && !laNguCanhKhacHoSo) {
        return {
            suDungHoSoCaNhan: true,
            laHoiChoNguoiKhac: false,
            laNguCanhKhacHoSo: false,
            hoSoApDung: hoSoTaiKhoan,
            nhanDoiTuong: ''
        };
    }

    // Tạo hồ sơ ngữ cảnh ĐỘC LẬP — TUYỆT ĐỐI KHÔNG chứa noi_dang_ky_kcb của tài khoản đang đăng nhập!
    const noiDkNguCanh = tinhDangKyNguCanh
        ? `cơ sở ĐK BHYT ban đầu tại ${tinhDangKyNguCanh} (theo ngữ cảnh bạn hỏi)`
        : (neuTinhKhac
            ? 'cơ sở ĐK BHYT ban đầu tại tỉnh khác (theo ngữ cảnh bạn hỏi)'
            : 'nơi ĐK BHYT ban đầu trên thẻ của người đó');

    const nhanDoiTuong = laHoiChoNguoiKhac
        ? (tinhDangKyNguCanh
            ? `Hỏi cho người khác (thẻ ĐK tại ${tinhDangKyNguCanh} — không dùng hồ sơ tài khoản)`
            : 'Hỏi cho người khác (bạn bè / người thân — không dùng nơi ĐK của tài khoản)')
        : `Tra cứu theo ngữ cảnh thẻ ở ${tinhDangKyNguCanh || 'tỉnh khác'} (không dùng nơi ĐK của tài khoản)`;

    // Nếu câu hỏi có ghi rõ mức hưởng thẻ của người bạn (VD: "thẻ 100%", "hưởng 95%") thì lấy theo câu hỏi, mặc định tham chiếu 80%
    const mMuc = norm.match(/\b(100|95|80)\s*(?:%|phan tram)\b/);
    const mucHuongNguCanh = mMuc ? Number(mMuc[1]) : 80;

    return {
        suDungHoSoCaNhan: false,
        laHoiChoNguoiKhac,
        laNguCanhKhacHoSo,
        tinhDangKyNguCanh,
        nhanDoiTuong,
        hoSoApDung: {
            ma_the_bhyt: '',
            ma_quyen_loi: mucHuongNguCanh === 100 ? '2' : (mucHuongNguCanh === 95 ? '3' : '4'),
            muc_huong_co_ban: mucHuongNguCanh,
            noi_dang_ky_kcb: noiDkNguCanh,
            du_5_nam_lien_tuc: /\b(5 nam|nam lien tuc)\b/.test(norm),
            khu_vuc_sinh_song: tinhDangKyNguCanh || (neuTinhKhac ? 'Tỉnh khác' : ''),
            laHoSoNguCanh: true,
            khongDungHoSoTaiKhoan: true,
            laKhacTinhNguCanh: Boolean(tinhDangKyNguCanh || neuTinhKhac),
            nhanDoiTuong
        }
    };
}

// Trích xuất từng bệnh lý / dịch vụ / tình huống cụ thể trong câu hỏi để Bước 1 liệt kê theo từng dấu tròn (•) + bôi đen từ khóa ngữ cảnh
function trichXuatCacDongNguCanh(rawQuery, hoSo) {
    const norm = normalizeText(rawQuery || '');
    const laHoSoNguCanh = Boolean(hoSo?.laHoSoNguCanh || hoSo?.khongDungHoSoTaiKhoan);
    const mucThe = Number(hoSo?.muc_huong_co_ban) || 80;
    const noiDK = laHoSoNguCanh
        ? (hoSo?.noi_dang_ky_kcb || 'nơi ĐK BHYT ban đầu trên thẻ của người đó')
        : (hoSo?.noi_dang_ky_kcb || hoSo?.noi_dk_ban_dau || 'nơi ĐK KCB ban đầu trên thẻ');
    const items = [];
    const seen = new Set();
    const pushItem = (key, tuKhoaBoiDen, noiDung) => {
        if (seen.has(key)) return;
        seen.add(key);
        items.push({ key, tuKhoaBoiDen, noiDung });
    };

    if (/\b(vua dang ky|moi dang ky|dang ky moi|mua bhyt|mua the|moi mua|1 2 ngay|1 ngay|2 ngay|hieu luc|su dung lien|dung lien|dung ngay|su dung ngay|30 ngay)\b/.test(norm)) {
        pushItem(
            'HIEU_LUC_THE',
            'Đăng ký / mua BHYT mới (Điều 16)',
            'Mua lần đầu hoặc gián đoạn từ 03 tháng trở lên chưa dùng ngay được — thẻ có hiệu lực sau 30 ngày kể từ ngày đóng tiền; riêng gia hạn liên tục trước khi thẻ cũ hết hạn thì dùng nối tiếp ngay.'
        );
    }
    if (/\b(kham tong quat|kham suc khoe|suc khoe dinh ky)\b/.test(norm)) {
        pushItem(
            'KHAM_TONG_QUAT',
            'Khám sức khỏe tổng quát định kỳ (Điều 23)',
            'Không thuộc phạm vi BHYT chi trả (0%) nếu không nhằm mục đích điều trị bệnh lý — người bệnh tự thanh toán 100%.'
        );
    }
    if (/\b(tham my|lam dep|can thi|lasik|khuc xa)\b/.test(norm)) {
        pushItem(
            'LOAI_TRU_23',
            'Thẩm mỹ / Mổ cận thị từ đủ 18 tuổi (Điều 23)',
            'Không thuộc phạm vi chi trả của Quỹ BHYT (0%), người bệnh tự chi trả toàn bộ.'
        );
    }
    if (/\b(cap cuu|bat tinh|mat y thuc|tai nan)\b/.test(norm)) {
        pushItem(
            'CAP_CUU',
            'Nhập viện Cấp cứu 24/7 (Điều 28)',
            `Được hưởng đúng tuyến ${mucThe}% tại bất kỳ cơ sở y tế nào trên toàn quốc, không cần giấy chuyển viện.`
        );
    }
    if (/\b(da day|noi soi)\b/.test(norm)) {
        pushItem(
            'DA_DAY',
            'Khám & điều trị Đau dạ dày / Nội soi (Điều 21 & 22)',
            `Thuộc phạm vi BHYT chi trả ${mucThe}% cho tiền khám, nội soi chẩn đoán bệnh lý và thuốc trong danh mục khi thẻ đã có hiệu lực.`
        );
    }
    if (/\b(viem ruot thua|ruot thua|phau thuat|mo mat|thuy tinh the|phaco|gay xuong|day chang|thay khop|dat stent)\b/.test(norm)) {
        const nhanBenh = norm.includes('ruot thua')
            ? 'Phẫu thuật viêm ruột thừa (Nội trú)'
            : (norm.includes('mo mat') || norm.includes('phaco') || norm.includes('thuy tinh')
                ? 'Phẫu thuật mắt bệnh lý / Đục thủy tinh thể'
                : (norm.includes('gay xuong') || norm.includes('day chang') || norm.includes('thay khop')
                    ? 'Phẫu thuật chấn thương chỉnh hình / Xương khớp'
                    : 'Phẫu thuật / Thủ thuật điều trị'));
        pushItem(
            'PHAU_THUAT',
            `${nhanBenh} (Điều 21 & 22)`,
            `Được BHYT chi trả ${mucThe}% đúng tuyến (chi phí ca mổ, giường tiêu chuẩn, thuốc trong danh mục); lưu ý chưa gồm vật tư tiêu hao kỹ thuật cao ngoài danh mục.`
        );
    }
    if (/\b(kham thai|sinh con|sinh mo|thai san)\b/.test(norm)) {
        pushItem(
            'THAI_SAN',
            'Khám thai định kỳ & Sinh con (Điều 21)',
            `Được Quỹ BHYT chi trả ${mucThe}% cho khám thai định kỳ và sinh con trong danh mục (chênh lệch phòng VIP, chọn bác sĩ tự trả thêm).`
        );
    }
    if (/\b(chup x quang|x quang|mri|ct|sieu am|xet nghiem)\b/.test(norm)) {
        pushItem(
            'CDHA',
            'Chụp X-quang / MRI / Siêu âm / Xét nghiệm (Điều 21)',
            `Được BHYT chi trả ${mucThe}% khi thực hiện theo chỉ định chẩn đoán bệnh lý của bác sĩ.`
        );
    }
    if (/\b(62 benh|benh hiem|hiem ngheo|ung thu|chay than|suy than)\b/.test(norm)) {
        pushItem(
            'BENH_HIEM_62',
            'Nhóm 62 bệnh hiếm / Bệnh hiểm nghèo (Thông tư 01/2025)',
            `Được lên thẳng Cấp Chuyên sâu (Chợ Rẫy, Ung Bướu, ĐH Y Dược...) hưởng trọn ${mucThe}% mà không cần giấy chuyển viện từ ${noiDK}.`
        );
    }
    if (/\b(het thuoc|mua thuoc ngoai|thong tu 22|hoan tien|thanh toan truc tiep)\b/.test(norm)) {
        pushItem(
            'HOAN_TIEN',
            'Bệnh viện hết thuốc phải tự mua ngoài (TT 22/2024)',
            `Được cơ quan BHXH thanh toán trực tiếp (hoàn tiền) theo mức thẻ ${mucThe}% khi có chỉ định bác sĩ, xác nhận hết thuốc và hóa đơn tài chính hợp lệ.`
        );
    }
    if (/\b(khac noi dang ky|khac noi dk|tinh khac|khac tinh|trai tuyen|khong co giay|khong giay chuyen|giay trai tuyen)\b/.test(norm)) {
        const tyLeTW = Math.round((mucThe * 40) / 100);
        const chiHoiKhamTongQuat = seen.has('KHAM_TONG_QUAT') && !/\b(da day|ruot thua|phau thuat|mo |sot|viem|dau |ung thu|chay than|thai|sinh|x quang|mri|gay xuong)\b/.test(norm);
        pushItem(
            'TRAI_TUYEN_KHONG_GIAY',
            'Đi khám khác nơi ĐK BHYT / trái tuyến KHÔNG có giấy chuyển tuyến (Điều 22)',
            `Vẫn được BHYT thanh toán theo cấp cơ sở đối với khám chữa bệnh lý: Cấp Ban đầu & Cấp Cơ bản toàn quốc hưởng đủ ${mucThe}%; Tuyến Tỉnh cũ nội trú ${mucThe}% (ngoại trú 0%); Tuyến Trung ương cũ nội trú chỉ còn 40% mức thẻ = ${tyLeTW}% (ngoại trú 0%).`
        );
        if (!chiHoiKhamTongQuat) {
            pushItem(
                'PHUONG_AN_XIN_GIAY',
                laHoSoNguCanh
                    ? `Hoặc phương án tối ưu (theo ${noiDK})`
                    : `Hoặc phương án tối ưu cho thẻ ĐK tại ${noiDK}`,
                `Xin Giấy chuyển tuyến từ ${noiDK} để nâng mức hưởng tại Cấp Chuyên sâu lên đủ ${mucThe}%, hoặc khám tại Bệnh viện Cấp Cơ bản gần nhất để hưởng ngay ${mucThe}% không cần giấy chuyển viện (hoặc đổi nơi ĐK ban đầu vào 15 ngày đầu mỗi quý nếu sinh sống ở tỉnh khác lâu dài).`
            );
        }
    }
    if (/\b(sai gon|tp hcm|tphcm|ho chi minh|khac dia gioi|tam tru|cong tac|sinh vien)\b/.test(norm)) {
        pushItem(
            'KHU_VUC_TPHCM',
            'Đang ở TP.HCM / Sài Gòn (Khám khác nơi ở — Luật 51/2024)',
            `Khi thẻ có hiệu lực, bạn được hưởng đủ ${mucThe}% tại mọi cơ sở Cấp Ban đầu & Cấp Cơ bản trên toàn TP.HCM (cả Công lập & Tư nhân có ký HĐ BHYT) mà không cần giấy chuyển viện từ ${noiDK}.`
        );
    }

    return items;
}

function laCauHoiQuyDinhLuat(rawQuery, benhVienMucTieu = null) {
    const raw = String(rawQuery || '').trim();
    const norm = normalizeText(raw);
    if (!norm) return false;

    // ƯU TIÊN 1: Câu hỏi thủ tục / hiệu lực mua thẻ / vừa đăng ký 1-2 ngày / gia hạn / mất thẻ / đổi nơi đăng ký -> LUÔN là POLICY_QA (không bao giờ chạy tính tiền bệnh)
    const coTuKhoaThuTucHieuLuc = /\b(vua dang ky|moi dang ky|dang ky moi|mua bhyt|mua the|moi mua|1 2 ngay|1 ngay|2 ngay|hieu luc|su dung lien|dung lien|dung ngay|su dung ngay|30 ngay|gia han|mat the|doi noi dang ky|chuyen noi dang ky|cap lai the|dong tien|thoi han the|bao lau.*dung|khi nao.*dung|ngay mai.*su dung|ngay mai.*dung)\b/.test(norm);
    if (coTuKhoaThuTucHieuLuc) return true;

    // Nếu câu hỏi nêu bệnh lý / dịch vụ khám cụ thể (cần tính chi phí & gợi ý bệnh viện) -> KHÔNG route sang POLICY_QA
    if (laCauHoiCoBenhCuThe(norm)) return false;
    if (benhVienMucTieu && !/\b(cap cuu|5 nam|hoan tien|thu tuc|giay chuyen|quen the|quen cccd|thong tu 22|khac dia gioi|tam tru)\b/.test(norm)) {
        return false;
    }

    const coTinHieuQuyDinh = raw.includes('?')
        || /\b(co duoc|duoc ko|duoc khong|khong|trai tuyen|dung tuyen|khac noi dang ky|khac noi dk|tinh khac|khac tinh|khong co giay|khong giay chuyen|giay trai tuyen|cap cuu|thu tuc|5 nam|nam lien tuc|hoan tien|thanh toan truc tiep|giay chuyen|chuyen tuyen|chuyen vien|khac dia gioi|tam tru|cong tac|sinh vien|quen the|quen cccd|vneid|thong tu 22|thong tu 01|luat 51|moc do|gia han|doi noi dang ky|cap chuyen sau|cap co ban|cap ban dau|het thuoc|mua thuoc ngoai|62 benh hiem|benh hiem ngheo|muc huong|bao lau|khi nao|la gi|the nao|dieu 16|dieu 21|dieu 22|dieu 23|dieu 28|dieu 31)\b/.test(norm);

    return coTinHieuQuyDinh;
}

function taoGiaiDapNhanhLuatBHYT(rawQuery, hoSo, allLuat = []) {
    const norm = normalizeText(rawQuery || '');
    const laHoSoNguCanh = Boolean(hoSo?.laHoSoNguCanh || hoSo?.khongDungHoSoTaiKhoan);
    const mucThe = Number(hoSo?.muc_huong_co_ban) || 80;
    const noiDK = laHoSoNguCanh
        ? (hoSo?.noi_dang_ky_kcb || 'nơi ĐK BHYT ban đầu trên thẻ của người đó')
        : (hoSo?.noi_dang_ky_kcb || hoSo?.noi_dk_ban_dau || 'Nơi đăng ký KCB ban đầu trên thẻ');
    const capNoiDK = laHoSoNguCanh
        ? 'Xác định theo thẻ BHYT của người được hỏi'
        : xacDinhCapChuyenMon2025({ ten_benh_vien: noiDK }).nhanCap2025;
    const du5Nam = Boolean(hoSo?.du_5_nam_lien_tuc);
    const tyLeTW = Math.round((mucThe * 40) / 100);
    const cacDongNguCanh = trichXuatCacDongNguCanh(rawQuery, hoSo);

    let chuDe = 'QUY_DINH_CHUNG';
    let laCauHoiThuTuc = false;
    let khopLuatCung = true;
    let tieuDe = 'Giải đáp nhanh quy định quyền lợi BHYT';
    let badgeKetLuan = `Mức hưởng thẻ: ${mucThe}%`;
    let loaiBadge = 'info';
    let ketLuanNgan = '';
    let cacYChinh = [];
    let maDieuLuat = 'LUAT_22';
    let dieuLuatTrichDan = 'Điều 22 Luật BHYT (sửa đổi bởi Luật 51/2024/QH15)';
    let contextBoiVang = 'dung tuyen';
    let canGiayChuyenVien = false;
    let trangThaiChuyenVien = 'KHONG_CAN';
    let nhanGiayChuyenVien = `Không cần giấy chuyển viện tại ${noiDK} & Cấp Cơ bản toàn quốc`;
    let lyDoGiayChuyenVien = `Nơi ĐK KCB ban đầu trên trang cá nhân của bạn là ${noiDK} (${capNoiDK}). Chỉ cần giấy chuyển tuyến từ ${noiDK} nếu tự đi khám ngoại trú Cấp Chuyên sâu khác.`;

    let mucChiTraTomTat = `Hưởng ${mucThe}% chi phí trong phạm vi BHYT`;
    let coTheGuiDonHoanTien = false;

    let goiYPhuongAnTraiTuyen = null;

    if (/\b(vua dang ky|moi dang ky|dang ky moi|mua bhyt|mua the|moi mua|1 2 ngay|1 ngay|2 ngay|hieu luc|su dung lien|dung lien|dung ngay|su dung ngay|30 ngay|sau bao lau|bao lau.*dung|khi nao.*dung|dong tien.*dung|ngay mai.*su dung|ngay mai.*dung)\b/.test(norm)) {
        chuDe = 'HIEU_LUC_THE';
        laCauHoiThuTuc = true;
        const coSaiGon = /\b(sai gon|tp hcm|tphcm|ho chi minh)\b/.test(norm);
        tieuDe = coSaiGon
            ? 'Vừa đăng ký BHYT 1–2 ngày trước và đang ở TP.HCM (Sài Gòn) có dùng được ngay không?'
            : 'Mua / đăng ký BHYT mới, khi nào có thể sử dụng liền? (Điều 16 Luật BHYT)';
        badgeKetLuan = '⏳ CHỜ 30 NGÀY (MUA MỚI) • DÙNG NGAY (GIA HẠN LIÊN TỤC)';
        mucChiTraTomTat = 'KHÔNG dùng ngay được nếu đăng ký lần đầu hoặc gián đoạn ≥ 3 tháng (chờ 30 ngày kể từ ngày đóng tiền). Gia hạn liên tục trước khi thẻ cũ hết hạn thì dùng nối tiếp ngay.';
        loaiBadge = 'warning';
        ketLuanNgan = 'KHÔNG sử dụng liền được nếu bạn vừa đăng ký/mua BHYT lần đầu hoặc gián đoạn từ 03 tháng trở lên — theo Điều 16 Luật BHYT, thẻ chỉ có hiệu lực SAU 30 NGÀY kể từ ngày đóng tiền. Riêng gia hạn liên tục trước khi thẻ cũ hết hạn thì dùng nối tiếp ngay.';
        cacYChinh = [
            'Mua lần đầu hoặc gián đoạn từ 03 tháng trở lên: Thẻ BHYT có giá trị sử dụng sau 30 ngày kể từ ngày đóng tiền (chưa đi khám BHYT ngay được).',
            'Gia hạn liên tục (đóng trước khi thẻ cũ hết hạn hoặc gián đoạn dưới 03 tháng): Có giá trị sử dụng nối tiếp ngay, không phải chờ 30 ngày.',
            `Khi thẻ đã có hiệu lực tại TP.HCM: hưởng đủ ${mucThe}% tại mọi cơ sở Cấp Ban đầu & Cấp Cơ bản toàn quốc mà không cần giấy chuyển viện từ ${noiDK}.`
        ];
        maDieuLuat = 'LUAT_16';
        dieuLuatTrichDan = 'Điều 16 Luật BHYT (sửa đổi bởi Luật 51/2024/QH15)';
        contextBoiVang = '30 ngay';
        canGiayChuyenVien = false;
        trangThaiChuyenVien = 'CHUA_HIEU_LUC';
        nhanGiayChuyenVien = 'Chưa dùng ngay nếu mua mới (Chờ đủ 30 ngày)';
        lyDoGiayChuyenVien = laHoSoNguCanh
            ? `Theo ngữ cảnh bạn hỏi, nơi ĐK BHYT ban đầu là ${noiDK}. Khi thẻ đến ngày có hiệu lực: KHÔNG cần giấy chuyển viện tại nơi ĐK ban đầu và mọi Cấp Cơ bản toàn quốc; chỉ cần giấy chuyển tuyến từ ${noiDK} nếu tự đi khám ngoại trú Cấp Chuyên sâu khác.`
            : `Nơi ĐK BHYT cá nhân của bạn là ${noiDK} (${capNoiDK}). Khi thẻ đến ngày có hiệu lực: KHÔNG cần giấy chuyển viện tại ${noiDK} và mọi Cấp Cơ bản toàn quốc (gồm TP.HCM); chỉ cần giấy chuyển tuyến từ ${noiDK} nếu tự đi khám ngoại trú Cấp Chuyên sâu khác.`;
    } else if (/\b(cap cuu|bat tinh|mat y thuc|tai nan)\b/.test(norm)) {
        chuDe = 'CAP_CUU';
        tieuDe = 'Đi cấp cứu trái tuyến có được hưởng đúng tuyến không?';
        badgeKetLuan = `✓ ĐƯỢC HƯỞNG ĐÚNG TUYẾN ${mucThe}%`;
        mucChiTraTomTat = `BHYT chi trả ${mucThe}% (100% mức hưởng thẻ như đúng tuyến) tại bất kỳ cơ sở y tế nào`;
        loaiBadge = 'success';
        ketLuanNgan = `CÓ — Nhập viện cấp cứu tại BẤT KỲ cơ sở y tế nào (kể cả trái tuyến Cấp Chuyên sâu) đều được hưởng đúng tuyến ${mucThe}% theo mức thẻ của bạn.`;
        cacYChinh = [
            `Mức hưởng áp dụng cho thẻ của bạn: ${mucThe}% chi phí trong phạm vi BHYT (như đúng tuyến), không bị tính trái tuyến.`,
            'Tiếp nhận 24/7 tại mọi cơ sở y tế trên toàn quốc mà không cần giấy chuyển viện.',
            'Thủ tục: Xuất trình CCCD gắn chip hoặc ứng dụng VNeID mức độ 2 trước khi ra viện để thanh toán trực tiếp tại bệnh viện.',
            'Trường hợp cấp cứu mất ý thức chưa kịp trình thẻ trước khi ra viện: giữ hóa đơn & giấy ra viện có mộc đỏ để nộp đề nghị thanh toán trực tiếp (hoàn tiền) tại BHXH.'
        ];
        maDieuLuat = 'LUAT_28';
        dieuLuatTrichDan = 'Điều 28 Luật BHYT & Luật 51/2024/QH15';
        contextBoiVang = 'cap cuu';
        canGiayChuyenVien = false;
        nhanGiayChuyenVien = 'Không cần giấy chuyển viện';
    } else if (/\b(5 nam|nam lien tuc|mien cung chi tra)\b/.test(norm)) {
        chuDe = 'NAM_LIEN_TUC';
        tieuDe = 'Quyền lợi tham gia BHYT đủ 5 năm liên tục';
        badgeKetLuan = du5Nam ? '✓ THẺ CỦA BẠN ĐÃ ĐỦ 5 NĂM LIÊN TỤC' : 'CHƯA ĐỦ MỐC 5 NĂM LIÊN TỤC';
        mucChiTraTomTat = du5Nam
            ? `Thẻ ĐÃ ĐỦ 5 năm liên tục — được miễn cùng chi trả (hưởng 100%) khi chi phí cùng chi trả trong năm vượt 6 lần mức tham chiếu`
            : `Mức thẻ hiện tại ${mucThe}% — khi đủ 5 năm liên tục và cùng chi trả vượt 6 lần mức tham chiếu sẽ hưởng 100%`;
        loaiBadge = du5Nam ? 'success' : 'warning';
        ketLuanNgan = du5Nam
            ? `Thẻ của bạn ĐÃ ĐỦ 5 năm liên tục (mức cơ bản ${mucThe}%). Nếu tổng tiền cùng chi trả đúng tuyến trong năm vượt 6 tháng lương cơ sở, bạn được miễn cùng chi trả (hưởng 100%).`
            : `Khi đóng BHYT đủ 5 năm liên tục trở lên và số tiền cùng chi trả khám chữa bệnh đúng tuyến trong năm vượt 6 tháng lương cơ sở, Quỹ BHYT sẽ chi trả 100% chi phí trong phạm vi quyền lợi.`;
        cacYChinh = [
            `Trạng thái thẻ hiện tại: ${du5Nam ? 'Đã đạt mốc 5 năm liên tục' : 'Chưa đạt mốc 5 năm liên tục'} • Mức hưởng cơ bản: ${mucThe}%.`,
            'Điều kiện hưởng miễn cùng chi trả 100%: (1) Đủ 5 năm liên tục + (2) Số tiền cùng chi trả trong năm tài chính lớn hơn 6 tháng lương cơ sở + (3) Khám chữa bệnh đúng tuyến/thông tuyến.',
            'Lưu giữ toàn bộ biên lai thu tiền cùng chi trả trong năm để đề nghị cấp Giấy chứng nhận không cùng chi trả tại cơ quan BHXH.'
        ];
        maDieuLuat = 'LUAT_22';
        dieuLuatTrichDan = 'Điểm c Khoản 1 Điều 22 Luật BHYT';
        contextBoiVang = '5 nam';
    } else if (/\b(hoan tien|thanh toan truc tiep|thong tu 22|het thuoc|mua thuoc ngoai|moc do)\b/.test(norm)) {
        chuDe = 'HOAN_TIEN';
        tieuDe = 'Bệnh viện hết thuốc phải tự mua ngoài (Hoàn tiền BHYT)';
        badgeKetLuan = `✓ ĐƯỢC HOÀN TIỀN (${mucThe}% THEO TT 22/2024)`;
        mucChiTraTomTat = `BHXH hoàn trả trực tiếp theo mức thẻ ${mucThe}% (căn cứ giá trúng thầu/hóa đơn hợp pháp theo Thông tư 22/2024/TT-BYT)`;
        coTheGuiDonHoanTien = true;
        loaiBadge = 'warning';
        ketLuanNgan = 'CÓ — Nếu thuốc/thiết bị y tế thuộc danh mục BHYT nhưng bệnh viện hết hàng do không đấu thầu được, bạn được nộp hồ sơ đề nghị BHXH thanh toán trực tiếp (hoàn tiền).';
        cacYChinh = [
            'Điều kiện bắt buộc (Thông tư 22/2024/TT-BYT): Có chỉ định của bác sĩ, bệnh viện xác nhận hết thuốc/vật tư tại thời điểm kê đơn và có hóa đơn tài chính hợp lệ.',
            'Ngoài ra còn 3 diện hoàn tiền khác: (1) Cấp cứu mất ý thức chưa kịp trình thẻ; (2) Lỗi thẻ/tạm khóa không do lỗi người dân; (3) Cơ sở chưa ký HĐ BHYT theo luật định.',
            'Thời hạn cơ quan BHXH giải quyết hoàn tiền: tối đa 40 ngày làm việc kể từ ngày nhận đủ hồ sơ.',
            'Lưu ý: KHÔNG hoàn tiền nếu tự ý khám dịch vụ hoặc tự ý quên xuất trình CCCD/VNeID.'
        ];
        maDieuLuat = 'LUAT_28';
        dieuLuatTrichDan = 'Điều 31 Luật BHYT & Thông tư 22/2024/TT-BYT';
        contextBoiVang = 'hoan tien';
        canGiayChuyenVien = false;
        nhanGiayChuyenVien = 'Không cần giấy chuyển viện (Cần hóa đơn gốc & Giấy ra viện mộc đỏ)';
    } else if (/\b(khac dia gioi|tam tru|cong tac|sinh vien|khac tinh|tinh khac|khac noi dang ky|khac noi dk)\b/.test(norm) && !/\b(trai tuyen|khong co giay|khong giay chuyen|giay trai tuyen)\b/.test(norm)) {
        chuDe = 'KHAC_DIA_GIOI';
        tieuDe = 'Khám BHYT khác tỉnh / khác nơi đăng ký ban đầu (Luật 51/2024 & NĐ 188/2025)';
        badgeKetLuan = `✓ CẤP CƠ BẢN: ${mucThe}% • CHUYÊN SÂU TW NỘI TRÚ: ${tyLeTW}%`;
        mucChiTraTomTat = `Dù thẻ ĐK ban đầu tại ${noiDK}, bạn vẫn hưởng đủ ${mucThe}% tại Cấp Ban đầu & Cấp Cơ bản toàn quốc; nội trú Tuyến Tỉnh ${mucThe}%, nội trú Trung ương ${tyLeTW}% (ngoại trú Chuyên sâu 0% nếu không có giấy chuyển tuyến).`;
        loaiBadge = 'success';
        ketLuanNgan = `Đối chiếu tài khoản của bạn (ĐK ban đầu tại ${noiDK}, mức thẻ ${mucThe}%): Khi đi khám ở tỉnh/khu vực khác mà KHÔNG có giấy chuyển viện, BHYT vẫn thanh toán đủ ${mucThe}% tại Cấp Ban đầu & Cấp Cơ bản toàn quốc (và ${tyLeTW}% nội trú Tuyến Trung ương / ${mucThe}% nội trú Tuyến Tỉnh).`;
        cacYChinh = [
            `Cấp Ban đầu & Cấp Cơ bản (Tuyến Quận/Huyện cũ) toàn quốc: hưởng trọn ${mucThe}% cả ngoại trú & nội trú, không cần giấy chuyển viện.`,
            `Cấp Chuyên sâu không có giấy chuyển tuyến: Tuyến Tỉnh cũ nội trú hưởng ${mucThe}% (ngoại trú 0%); Tuyến Trung ương cũ nội trú chỉ hưởng ${tyLeTW}% (ngoại trú 0%).`,
            `Hoặc xin Giấy chuyển tuyến từ ${noiDK} để hưởng đủ ${mucThe}% tại Cấp Chuyên sâu; nếu ở lâu dài tại tỉnh mới có thể đổi nơi ĐK KCB ban đầu vào 15 ngày đầu mỗi quý.`
        ];
        maDieuLuat = 'LUAT_22_TRAI_TUYEN';
        dieuLuatTrichDan = 'Điều 22 Luật BHYT sửa đổi 51/2024/QH15 & NĐ 188/2025/NĐ-CP';
        contextBoiVang = 'thong tuyen';
        canGiayChuyenVien = false;
        trangThaiChuyenVien = 'KHONG_CAN';
        nhanGiayChuyenVien = `Không cần tại Cấp Cơ bản (Cần giấy từ ${noiDK} nếu lên ngoại trú Cấp Chuyên sâu)`;
        lyDoGiayChuyenVien = `Nơi ĐK BHYT trên trang cá nhân là ${noiDK} (${capNoiDK}). Khám tại Bệnh viện Quận/Huyện (Cấp Cơ bản) toàn quốc không cần giấy chuyển viện; chỉ cần xin Giấy chuyển tuyến từ ${noiDK} khi khám ngoại trú hoặc muốn hưởng đủ ${mucThe}% tại Cấp Chuyên sâu.`;
        goiYPhuongAnTraiTuyen = {
            laKhacTinh: true,
            noiDkBanDau: noiDK,
            tyLeHienTai: tyLeTW,
            tyLeNeuCoGiay: mucThe,
            dongHienTai: `Nếu đi thẳng Cấp Chuyên sâu không có giấy chuyển viện: Tuyến TW nội trú chỉ hưởng ${tyLeTW}%, ngoại trú 0%.`,
            dongXinGiay: `Hoặc xin Giấy chuyển tuyến từ ${noiDK} để được hưởng đủ ${mucThe}% tại Cấp Chuyên sâu.`,
            dongThongTuyen: `Hoặc đến Bệnh viện Cấp Cơ bản (Quận/Huyện) gần nhất để hưởng ngay ${mucThe}% thông tuyến toàn quốc (hoặc đổi nơi ĐK ban đầu trong 15 ngày đầu mỗi quý).`
        };
    } else if (/\b(62 benh|benh hiem|hiem ngheo)\b/.test(norm)) {
        chuDe = 'BENH_HIEM_62';
        tieuDe = 'Bệnh hiếm / Hiểm nghèo lên thẳng Cấp Chuyên sâu (Tuyến Tỉnh/TW)';
        badgeKetLuan = `✓ LÊN THẲNG HƯỞNG ${mucThe}% (KHÔNG CẦN CHUYỂN VIỆN)`;
        mucChiTraTomTat = `BHYT chi trả ${mucThe}% (100% mức thẻ) cả nội trú & ngoại trú tại Cấp Chuyên sâu (Chợ Rẫy, Ung Bướu, ĐH Y Dược...)`;
        loaiBadge = 'success';
        ketLuanNgan = `Theo Thông tư 01/2025/TT-BYT & Luật 51/2024/QH15, người mắc bệnh thuộc 62 bệnh hiếm/hiểm nghèo được lên thẳng Cấp Chuyên sâu (Chợ Rẫy, Ung Bướu, ĐH Y Dược...) hưởng trọn ${mucThe}%.`;
        cacYChinh = [
            `Mức hưởng áp dụng cho thẻ của bạn: ${mucThe}% (100% mức hưởng thẻ) cho cả điều trị nội trú và ngoại trú tại Cấp Chuyên sâu.`,
            'Không cần xin giấy chuyển viện từ nơi đăng ký KCB ban đầu.',
            'Bao gồm các nhóm tiêu biểu: ung thư/u ác tính, chạy thận suy thận mạn, ghép tạng, tim bẩm sinh, lupus ban đỏ, Thalassemia, hemophilia, u não...'
        ];
        maDieuLuat = 'LUAT_22_TRAI_TUYEN';
        dieuLuatTrichDan = 'Khoản 3, 4 Điều 22 Luật BHYT & Thông tư 01/2025/TT-BYT';
        contextBoiVang = 'hiem ngheo';
        canGiayChuyenVien = false;
        nhanGiayChuyenVien = 'Không cần giấy chuyển viện';
    } else if (/\b(quen the|quen cccd|vneid|thu tuc|giay to)\b/.test(norm)) {
        chuDe = 'THU_TUC_GIAY_TO';
        laCauHoiThuTuc = true;
        tieuDe = 'Thủ tục & giấy tờ cần mang khi đi khám chữa bệnh BHYT';
        badgeKetLuan = 'DÙNG CCCD GẮN CHIP HOẶC VNeID MỨC 2';
        mucChiTraTomTat = `Hưởng đúng mức thẻ ${mucThe}% khi xuất trình CCCD gắn chip hoặc VNeID mức 2 tại quầy tiếp nhận`;
        loaiBadge = 'info';
        ketLuanNgan = 'Bạn chỉ cần mang CCCD gắn chip hoặc xuất trình hình ảnh thẻ BHYT trên ứng dụng VNeID mức độ 2 / VssID (thay thế hoàn toàn thẻ BHYT giấy).';
        cacYChinh = [
            'Xuất trình CCCD gắn chip hoặc VNeID mức 2 (hoặc VssID) ngay tại quầy tiếp nhận khi đăng ký khám.',
            `Nếu khám tại ${noiDK} hoặc các cơ sở Cấp Ban đầu / Cấp Cơ bản toàn quốc: không cần giấy chuyển viện.`,
            'Lưu ý: Nếu đi khám thông thường mà quên mang CCCD/VNeID và không xuất trình trước khi ra viện sẽ không thuộc diện hoàn tiền trực tiếp.'
        ];
        maDieuLuat = 'LUAT_28';
        dieuLuatTrichDan = 'Điều 28 Luật BHYT';
        contextBoiVang = 'cap cuu';
    } else if (/\b(gia han|doi noi dang ky|chuyen noi dang ky|doi the|mat the)\b/.test(norm)) {
        chuDe = 'DOI_THE';
        laCauHoiThuTuc = true;
        tieuDe = 'Thủ tục gia hạn thẻ & đổi nơi đăng ký KCB ban đầu';
        badgeKetLuan = 'ĐỔI NƠI ĐK VÀO 15 NGÀY ĐẦU MỖI QUÝ';
        mucChiTraTomTat = `Thẻ hiện hưởng ${mucThe}% — Gia hạn kịp thời giúp bảo toàn mốc 5 năm liên tục`;
        loaiBadge = 'info';
        ketLuanNgan = `Bạn có thể đổi nơi đăng ký KCB ban đầu (hiện tại: ${noiDK}) vào 15 ngày đầu của mỗi quý (Tháng 1, 4, 7, 10) qua Cổng Dịch vụ công hoặc mục "2. Gửi Đơn Thư".`;
        cacYChinh = [
            'Gia hạn thẻ BHYT hộ gia đình: thực hiện trực tuyến qua Cổng DVC BHXH / ngân hàng hoặc đại lý thu trước khi thẻ hết hạn để không gián đoạn mốc 5 năm liên tục.',
            'Đổi nơi ĐK KCB ban đầu: nộp Tờ khai Mẫu TK1-TS trong 15 ngày đầu mỗi quý (01–15/01, 01–15/04, 01–15/07, 01–15/10).',
            'Thẻ BHYT đã tích hợp sẵn vào CCCD gắn chip & VNeID mức 2 nên không cần in lại thẻ giấy khi mất.'
        ];
        maDieuLuat = 'LUAT_22';
        dieuLuatTrichDan = 'Điều 16, 19, 26 Luật BHYT';
        contextBoiVang = 'dung tuyen';
    } else if (/\b(trai tuyen|dung tuyen|chuyen tuyen|chuyen vien|thong tuyen|cap chuyen sau|cap co ban|cap ban dau|tuyen tinh|tuyen trung uong|tuyen huyen|khong co giay|khong giay chuyen|giay trai tuyen|khac noi dang ky|khac noi dk|tinh khac|khac tinh)\b/.test(norm)) {
        // Câu hỏi chung về Đúng tuyến / Trái tuyến / Khám khác nơi ĐK không có giấy chuyển tuyến
        const laNgoaiTruTraiTuyen = norm.includes('ngoai tru') && norm.includes('trai tuyen');
        chuDe = 'DUNG_TRAI_TUYEN';
        tieuDe = laNgoaiTruTraiTuyen
            ? 'Khám ngoại trú trái tuyến không có giấy chuyển viện được BHYT trả bao nhiêu?'
            : 'Khám trái tuyến / khác nơi ĐK BHYT không có giấy chuyển tuyến được thanh toán bao nhiêu %?';
        badgeKetLuan = laNgoaiTruTraiTuyen
            ? `CẤP CƠ BẢN: ${mucThe}% • CHUYÊN SÂU NGOẠI TRÚ: 0%`
            : `CƠ BẢN: ${mucThe}% • TW NỘI TRÚ: ${tyLeTW}% • CHUYÊN SÂU NGOẠI TRÚ: 0%`;
        mucChiTraTomTat = laNgoaiTruTraiTuyen
            ? `Tại Cấp Cơ bản (Quận/Huyện cũ): hưởng đủ ${mucThe}%. Tại Cấp Chuyên sâu (Tỉnh/TW cũ): Ngoại trú 0% nếu không có giấy chuyển tuyến từ ${noiDK}.`
            : `Không có giấy chuyển tuyến vẫn được thanh toán: Cấp Cơ bản toàn quốc ${mucThe}%; Tuyến Tỉnh nội trú ${mucThe}% (ngoại trú 0%); Tuyến TW nội trú ${tyLeTW}% (ngoại trú 0%).`;
        loaiBadge = 'warning';
        ketLuanNgan = laHoSoNguCanh
            ? `Đối chiếu theo ngữ cảnh bạn hỏi (mức thẻ tham khảo ${mucThe}%, ĐK ban đầu: ${noiDK}): Khi đi khám trái tuyến KHÔNG có giấy chuyển tuyến, BHYT vẫn thanh toán ${mucThe}% tại Cấp Cơ bản toàn quốc và ${tyLeTW}% nội trú Tuyến Trung ương (${mucThe}% nội trú Tuyến Tỉnh); riêng khám ngoại trú Cấp Chuyên sâu hưởng 0%.`
            : `Đối chiếu thẻ BHYT cá nhân của bạn (mức hưởng ${mucThe}%, ĐK ban đầu: ${noiDK}): Khi đi khám trái tuyến KHÔNG có giấy chuyển tuyến, BHYT vẫn thanh toán ${mucThe}% tại Cấp Cơ bản toàn quốc và ${tyLeTW}% nội trú Tuyến Trung ương (${mucThe}% nội trú Tuyến Tỉnh); riêng khám ngoại trú Cấp Chuyên sâu hưởng 0%.`;
        cacYChinh = [
            `Cấp Ban đầu & Cấp Cơ bản (Tuyến Quận/Huyện cũ) toàn quốc: hưởng đủ ${mucThe}% cả ngoại trú & nội trú, KHÔNG cần giấy chuyển viện.`,
            `Cấp Chuyên sâu (Tuyến Tỉnh cũ) không giấy chuyển viện: Nội trú hưởng ${mucThe}%, Ngoại trú 0%.`,
            `Cấp Chuyên sâu (Tuyến Trung ương cũ — Chợ Rẫy, ĐH Y Dược...) không giấy chuyển viện: Nội trú chỉ hưởng 40% mức thẻ (${tyLeTW}%), Ngoại trú 0%.`,
            `Hoặc xin Giấy chuyển tuyến từ ${noiDK} để nâng mức hưởng tại Cấp Chuyên sâu lên đủ ${mucThe}% (trừ Cấp cứu Điều 28 và 62 bệnh hiếm TT 01/2025 được lên thẳng không cần giấy).`
        ];
        maDieuLuat = 'LUAT_22_TRAI_TUYEN';
        dieuLuatTrichDan = 'Khoản 3, 4 Điều 22 Luật BHYT (Luật 51/2024/QH15 & NĐ 188/2025)';
        contextBoiVang = /\b(trung uong)\b/.test(norm) ? 'trung uong' : (/\b(tinh|ngoai tru|trai tuyen)\b/.test(norm) ? 'tinh' : 'thong tuyen');
        canGiayChuyenVien = true;
        trangThaiChuyenVien = 'CAN_GIAY';
        nhanGiayChuyenVien = `Cần giấy chuyển tuyến từ ${noiDK} khi lên Cấp Chuyên sâu (Không cần tại Cấp Cơ bản)`;
        lyDoGiayChuyenVien = laHoSoNguCanh
            ? `Theo ngữ cảnh bạn hỏi, nơi ĐK BHYT ban đầu là ${noiDK} (không áp dụng hồ sơ tài khoản cá nhân). Nếu đi khám không có giấy tại Cấp Chuyên sâu chỉ hưởng ${tyLeTW}% (nội trú TW) hoặc 0% (ngoại trú); xin Giấy chuyển tuyến từ ${noiDK} sẽ hưởng đủ ${mucThe}%.`
            : `Theo trang cá nhân, nơi ĐK BHYT của bạn là ${noiDK} (${capNoiDK}). Nếu đi khám không có giấy tại Cấp Chuyên sâu chỉ hưởng ${tyLeTW}% (nội trú TW) hoặc 0% (ngoại trú); xin Giấy chuyển tuyến từ ${noiDK} sẽ hưởng đủ ${mucThe}%.`;
        goiYPhuongAnTraiTuyen = {
            laHoSoNguCanh,
            laKhacTinh: Boolean(hoSo?.laKhacTinhNguCanh) || /\b(tinh khac|khac tinh)\b/.test(norm),
            noiDkBanDau: noiDK,
            tyLeHienTai: laNgoaiTruTraiTuyen ? 0 : tyLeTW,
            tyLeNeuCoGiay: mucThe,
            dongHienTai: laNgoaiTruTraiTuyen
                ? `Khám ngoại trú trái tuyến tại Cấp Chuyên sâu không có giấy chuyển viện hiện hưởng 0% (riêng Cấp Cơ bản toàn quốc vẫn hưởng đủ ${mucThe}%).`
                : `Khám trái tuyến không có giấy tại Tuyến Trung ương nội trú chỉ thanh toán ${tyLeTW}% (Tuyến Tỉnh/TW ngoại trú 0%).`,
            dongXinGiay: `Hoặc xin Giấy chuyển tuyến từ ${noiDK} để được BHYT thanh toán đủ ${mucThe}% ngay tại Cấp Chuyên sâu.`,
            dongThongTuyen: `Hoặc chọn khám tại Bệnh viện Cấp Cơ bản (Quận/Huyện) gần nhất — thông tuyến toàn quốc hưởng đủ ${mucThe}% không cần giấy chuyển viện.`
        };
    } else {
        // Câu hỏi quy định/thủ tục tự do chưa nằm trong các nhóm luật cứng -> đánh dấu để ưu tiên hỏi Gemini AI (không bịa bệnh/chi phí!)
        khopLuatCung = false;
        laCauHoiThuTuc = true;
        chuDe = 'QUY_DINH_TU_DO';
        tieuDe = `Giải đáp quy định BHYT: "${rawQuery}"`;
        badgeKetLuan = `MỨC THẺ HIỆN TẠI: ${mucThe}%`;
        mucChiTraTomTat = `Thẻ BHYT của bạn đang hưởng cơ bản ${mucThe}% tại ${noiDK} (và thông tuyến toàn quốc tại Cấp Ban đầu & Cấp Cơ bản theo Luật 51/2024/QH15).`;
        loaiBadge = 'info';
        ketLuanNgan = `Hệ thống nhận diện đây là câu hỏi về quy định / thủ tục BHYT (không phải tên bệnh cần ước tính viện phí). Đối chiếu thẻ hiện tại của bạn hưởng ${mucThe}% tại ${noiDK}.`;
        cacYChinh = [
            `Quyền lợi chung theo Luật BHYT 51/2024/QH15: hưởng đủ ${mucThe}% tại Cấp Ban đầu & Cấp Cơ bản toàn quốc, cấp cứu 24/7 (Điều 28) và 62 bệnh hiếm/hiểm nghèo (TT 01/2025).`,
            'Mua BHYT lần đầu / gián đoạn ≥ 3 tháng có hiệu lực sau 30 ngày kể từ ngày đóng tiền; gia hạn liên tục dùng nối tiếp ngay (Điều 16).',
            'Bấm nút "Hỏi sâu hơn với AI BHYT" bên dưới để được Trợ lý AI phân tích chi tiết theo tình huống cụ thể của bạn.'
        ];
        maDieuLuat = 'LUAT_22';
        dieuLuatTrichDan = 'Điều 22 Luật BHYT (Luật 51/2024/QH15)';
        contextBoiVang = 'dung tuyen';
    }

    const luatDanChung = chuDe === 'HIEU_LUC_THE'
        ? {
            ma_dieu_luat: 'LUAT_16',
            dieu_khoan: 'Điều 16 Luật BHYT - Thời điểm thẻ BHYT có giá trị sử dụng',
            so_trang: 9,
            noi_dung_quyen_loi: 'Đối với người tham gia BHYT hộ gia đình, người tự đóng lần đầu hoặc tham gia không liên tục từ 03 tháng trở lên trong năm tài chính thì thẻ BHYT có giá trị sử dụng sau 30 ngày kể từ ngày đóng tiền BHYT. Trường hợp gia hạn liên tục trước khi thẻ cũ hết hạn (hoặc gián đoạn dưới 03 tháng) thì thẻ có giá trị sử dụng nối tiếp ngay mà không phải chờ 30 ngày.'
        }
        : (chuDe === 'HOAN_TIEN'
            ? {
                ma_dieu_luat: 'LUAT_31',
                dieu_khoan: 'Điều 31 Luật BHYT & Thông tư 22/2024/TT-BYT - Thanh toán trực tiếp (Hoàn tiền BHYT)',
                so_trang: 24,
                noi_dung_quyen_loi: 'Cơ quan BHXH thanh toán trực tiếp chi phí khám chữa bệnh BHYT cho người bệnh trong 4 trường hợp luật định: cấp cứu mất ý thức chưa kịp trình thẻ; người bệnh phải tự mua thuốc hoặc thiết bị y tế thuộc danh mục BHYT do cơ sở y tế không có sẵn vì chưa đấu thầu được theo Thông tư 22/2024/TT-BYT (có chỉ định bác sĩ và hóa đơn hợp pháp); thẻ bị lỗi/tạm khóa không do lỗi người dân; hoặc khám tại cơ sở chưa ký hợp đồng BHYT theo quy định. Không hoàn tiền nếu tự ý khám dịch vụ hoặc cố ý không xuất trình CCCD/VNeID.'
            }
            : timLuatTheoMa(allLuat, maDieuLuat));
    const doanBoiVang = chuDe === 'HIEU_LUC_THE'
        ? 'thẻ BHYT có giá trị sử dụng sau 30 ngày kể từ ngày đóng tiền BHYT'
        : (chuDe === 'HOAN_TIEN'
            ? 'người bệnh phải tự mua thuốc hoặc thiết bị y tế thuộc danh mục BHYT do cơ sở y tế không có sẵn vì chưa đấu thầu được theo Thông tư 22/2024/TT-BYT (có chỉ định bác sĩ và hóa đơn hợp pháp)'
            : trichDoanBoiVang(luatDanChung, contextBoiVang));

    return {
        chuDe,
        laCauHoiThuTuc,
        khopLuatCung,
        tieuDe,
        badgeKetLuan,
        mucChiTraTomTat,
        coTheGuiDonHoanTien,
        loaiBadge,
        ketLuanNgan,
        cacYChinh,
        cacDongNguCanh,
        goiYPhuongAnTraiTuyen,
        suDungHoSoCaNhan: !laHoSoNguCanh,
        nhanDoiTuongTraCuu: hoSo?.nhanDoiTuong || '',
        mucHuongThe: mucThe,
        noiDangKyKcb: noiDK,
        capNoiDkBanDau: capNoiDK,
        du5NamLienTuc: du5Nam,
        maDieuLuat,
        dieuLuatTrichDan,
        luatDanChung,
        doanBoiVang,
        cauHoiGoc: rawQuery,
        checklistGiayTo: {
            canGiayChuyenVien,
            trangThaiChuyenVien,
            nhanGiayChuyenVien,
            lyDoGiayChuyenVien,
            noiChuyenTuyen: noiDK,
            capNoiDkBanDau: capNoiDK,
            laHoSoNguCanh,
            nhanDoiTuong: hoSo?.nhanDoiTuong || '',
            giayToCanMang: [
                'CCCD gắn chip hoặc ứng dụng VNeID mức độ 2 (thay thế hoàn toàn thẻ BHYT giấy)',
                ...(coTheGuiDonHoanTien ? ['Giấy ra viện mộc đỏ + Hóa đơn tài chính gốc + Xác nhận hết thuốc + Số tài khoản nhận tiền'] : []),
                ...(canGiayChuyenVien ? [`Giấy chuyển tuyến từ ${noiDK} (nếu khám ngoại trú Cấp Chuyên sâu không thuộc diện cấp cứu / 62 bệnh hiếm)`] : [])
            ]
        }
    };
}

const NGUONG_DU_LIEU_NANG = 65; // Ngưỡng < 65% độ phủ dữ liệu nội bộ -> tự động kích hoạt Giải pháp 3 AI & báo Admin bổ sung

// Tầng 1 tự học: khớp trực tiếp các văn bản luật Admin vừa bổ sung vào bảng VAN_BAN_LUAT_BHYT (hỗ trợ khớp đa khu vực/quận huyện)
function timLuatBoSungTuKhoDuLieu(rawQuery = '', allLuat = [], hoSo = null) {
    const normQ = normalizeText(rawQuery);
    if (!normQ || !Array.isArray(allLuat) || allLuat.length === 0) return null;

    // Loại bỏ tên quận/huyện/tỉnh cụ thể để 1 quy định Admin lưu (VD: Thủ Đức / Bình Thạnh) tự động áp dụng khớp cho mọi quận khác (Q1, Q7, Gò Vấp...)
    const boTenDiaPhuong = (s) => String(s || '')
        .replace(/\b(tp\s+thu duc|thu duc|binh thanh|go vap|tan binh|tan phu|phu nhuan|binh tan|binh chanh|nha be|hoc mon|cu chi|can gio|quan\s+\d+|q\d+|tp\s*hcm|tphcm|ho chi minh|sai gon|ha noi|da nang|can tho|binh duong|dong nai)\b/g, ' ')
        .replace(/\s+/g, ' ')
        .trim();
    const normQCore = boTenDiaPhuong(normQ);

    const stop = new Set(['toi', 'tui', 'minh', 'ban', 'cho', 'hoi', 'co', 'duoc', 'khong', 'ko', 'la', 'gi', 'nao', 'bao', 'nhieu', 'bhyt', 'bao', 'hiem', 'y', 'te', 'khi', 'di', 'kham', 'benh', 'vien', 'theo', 'quy', 'dinh', 'luat', 've', 'cua', 'va', 'hay', 'thi', 'se', 'nhu', 'the', 'nhung', 'muon', 'dang', 'ky']);
    const qWords = normQCore.split(' ').filter(w => w.length >= 2 && !stop.has(w));
    if (qWords.length === 0) return null;

    let bestLaw = null;
    let bestRatio = 0;

    for (const l of allLuat) {
        // Ưu tiên văn bản do Admin bổ sung (LUAT_BS_... / LUAT_QA_...) hoặc bản ghi có từ khóa khớp sâu
        const isAdminAdded = /^LUAT_(?:BS|QA)_/i.test(String(l.ma_dieu_luat || ''));
        const normKey = normalizeText(`${l.tu_khoa || ''} ${l.dieu_khoan || ''}`);
        const normKeyCore = boTenDiaPhuong(normKey);
        if (!normKeyCore) continue;

        // Khớp trực tiếp theo từng cụm từ khóa phân tách bởi dấu phẩy do Admin nhập (cả nguyên văn lẫn sau khi bỏ tên quận)
        if (isAdminAdded && l.tu_khoa) {
            const phrases = String(l.tu_khoa).split(/[,;\n]+/).map(p => boTenDiaPhuong(normalizeText(p))).filter(p => p.length >= 4);
            if (phrases.some(p => normQCore.includes(p) || p.includes(normQCore))) {
                bestLaw = l;
                bestRatio = 1;
                break;
            }
        }

        if (isAdminAdded && (normKeyCore.includes(normQCore) || (normQCore.length >= 8 && normQCore.includes(normKeyCore)))) {
            bestLaw = l;
            bestRatio = 1;
            break;
        }
        const keyWords = normKeyCore.split(' ').filter(w => w.length >= 2 && !stop.has(w));
        if (keyWords.length === 0) continue;
        const hitQ = qWords.filter(w => normKeyCore.includes(w)).length;
        const ratio = hitQ / qWords.length;
        const threshold = isAdminAdded ? 0.5 : 0.8;
        if (hitQ >= 2 && ratio >= threshold && ratio > bestRatio) {
            bestRatio = ratio;
            bestLaw = l;
        }
    }

    if (!bestLaw) return null;
    const mucThe = Number(hoSo?.muc_huong_co_ban) || 80;
    const noiDK = hoSo?.noi_dang_ky_kcb || 'Nơi đăng ký KCB ban đầu';
    const rawLines = String(bestLaw.noi_dung_quyen_loi || '').split(/\r?\n/).map(x => x.trim()).filter(Boolean);
    const ketLuan = rawLines[0] || bestLaw.dieu_khoan || 'Áp dụng theo quy định BHYT trong kho dữ liệu chuẩn.';

    return {
        chuDe: 'LUAT_BO_SUNG_ADMIN',
        khopLuatCung: true,
        laCauHoiThuTuc: true,
        tieuDe: bestLaw.dieu_khoan || rawQuery,
        badgeKetLuan: `ĐÃ CHUẨN HÓA • THẺ ${mucThe}%`,
        mucChiTraTomTat: ketLuan,
        loaiBadge: 'success',
        ketLuanNgan: ketLuan,
        cacYChinh: rawLines.slice(0, 4),
        mucHuongThe: mucThe,
        noiDangKyKcb: noiDK,
        du5NamLienTuc: Boolean(hoSo?.du_5_nam_lien_tuc),
        maDieuLuat: bestLaw.ma_dieu_luat,
        dieuLuatTrichDan: bestLaw.dieu_khoan || 'Luật BHYT (40/VBHN-VPQH)',
        luatDanChung: bestLaw,
        doanBoiVang: rawLines[0] || bestLaw.noi_dung_quyen_loi || '',
        cauHoiGoc: rawQuery,
        engine: 'POSTGRESQL_KNOWLEDGE',
        checklistGiayTo: {
            canGiayChuyenVien: false,
            nhanGiayChuyenVien: 'Đối chiếu theo quy định đã chuẩn hóa trong CSDL',
            giayToCanMang: ['CCCD gắn chip hoặc ứng dụng VNeID mức độ 2 (thay thế hoàn toàn thẻ BHYT giấy)']
        }
    };
}

async function xuLyTraCuuQuyenLoiHopNhat({ maDinhDanh, query = '', maBenh = null, maBv = null, customBV = null, khuVuc = '', hinhThuc = '', laCapCuu = false, khamKhacDiaGioi = false, mucHuongGiaLap = null, userLat = null, userLon = null, fromMapSelect = false, locationMode = '', allowTier3AI = true }) {
    const [hoSoRes, benhRes, bvRes, luatRes, odResult] = await Promise.all([
        maDinhDanh ? pool.query(`SELECT h.*, n.HO_VA_TEN, n.DIA_CHI, n.SDT FROM HO_SO_BHYT h JOIN NGUOI_DAN n ON h.MA_DINH_DANH = n.MA_DINH_DANH WHERE h.MA_DINH_DANH = $1`, [maDinhDanh]) : Promise.resolve({ rows: [] }),
        pool.query(`SELECT * FROM DANH_MUC_BENH_BHYT ORDER BY MA_BENH ASC`),
        pool.query(`SELECT * FROM CO_SO_Y_TE ORDER BY KHOANG_CACH_KM ASC, MA_BV ASC`),
        pool.query(`SELECT * FROM VAN_BAN_LUAT_BHYT ORDER BY SO_TRANG ASC`),
        taiToanBoBenhVienOpenData()
    ]);

    const hoSoTaiKhoan = hoSoRes.rows[0] || null;
    const coTheBHYT = Boolean(hoSoTaiKhoan);
    const laCheDoGiaLap = !coTheBHYT;
    const mucGiaLapSo = (mucHuongGiaLap !== null && mucHuongGiaLap !== undefined && mucHuongGiaLap !== '' && [0, 80, 95, 100].includes(Number(mucHuongGiaLap)))
        ? Number(mucHuongGiaLap)
        : 80;
    const hoSoNguonDauVao = hoSoTaiKhoan || {
        ma_the_bhyt: null,
        muc_huong_co_ban: mucGiaLapSo,
        noi_dang_ky_kcb: mucGiaLapSo === 0
            ? 'Tự túc 0% (Chưa tham gia BHYT)'
            : `Chưa liên kết thẻ BHYT (Giả lập mức ${mucGiaLapSo}%)`,
        du_5_nam_lien_tuc: false,
        laHoSoNguCanh: true,
        laCheDoGiaLap: true,
        nhanDoiTuong: `Chế độ giả lập (${mucGiaLapSo === 0 ? 'Tự túc 0%' : `Mức ${mucGiaLapSo}%`} — chưa liên kết thẻ BHYT)`
    };
    const allBenh = benhRes.rows;
    const allBV = bvRes.rows;
    const allLuat = luatRes.rows;
    const openDataHospitals = odResult.hospitals || DATASET_BENH_VIEN_JSON;
    const allKnownHospitals = [...allBV, ...openDataHospitals, ...DATASET_BENH_VIEN_JSON];
    const nowVN = new Date();
    const gioVietNam = layThoiGianVietNam(nowVN).hienThi;
    const normQ = normalizeText(query || '');

    // BƯỚC 0: Kiểm tra hồ sơ tài khoản trước khi tính toán — nếu hỏi cho người khác (bạn bè/người thân), thẻ tỉnh khác HOẶC tài khoản chưa có thẻ BHYT
    // -> KHÔNG gắn nơi ĐK BHYT & quận mặc định của tài khoản khác!
    const profileScope = coTheBHYT
        ? kiemTraDoiTuongVaHoSoApDung(query, hoSoTaiKhoan)
        : { suDungHoSoCaNhan: false, hoSoApDung: hoSoNguonDauVao, nhanDoiTuong: hoSoNguonDauVao.nhanDoiTuong };
    const suDungHoSoCaNhan = profileScope.suDungHoSoCaNhan;
    const hoSo = profileScope.hoSoApDung;

    const { benhVienPhatHien, quanPhatHien, coBenhCuThe, tuKhoaBenh } = tachQuanVaBenhTuCauHoi(query, allKnownHospitals);
    const detectedCapCuu = Boolean(laCapCuu) || normQ.includes('cap cuu');
    const detectedKhacDiaGioi = Boolean(khamKhacDiaGioi) || /\b(tam tru|cong tac|sinh vien|khac dia gioi|khac tinh|tinh khac)\b/.test(normQ);
    const coTuKhoaNoiTru = /\b(noi tru|nhap vien|nam vien|phau thuat|mo|hoi suc|icu|sinh con|sinh mo|thay khop|dat stent)\b/.test(normQ);
    const detectedHinhThuc = hinhThuc || (coTuKhoaNoiTru ? 'NOI_TRU' : 'NGOAI_TRU');

    const isRegisteredMode = suDungHoSoCaNhan && locationMode === 'BHYT_REGISTERED';
    const isGpsMode = locationMode === 'MY_GPS';
    const hasUserGPS = !isRegisteredMode && userLat !== null && userLon !== null && userLat !== '' && userLon !== '' && Number.isFinite(Number(userLat)) && Number.isFinite(Number(userLon));
    let gpsDistrict = '';
    if (hasUserGPS && !quanPhatHien && !khuVuc) {
        const revInfo = await xacDinhQuanTuToaDo(Number(userLat), Number(userLon));
        gpsDistrict = revInfo.quan || '';
    }

    const quanDangKyBHYT = suDungHoSoCaNhan
        ? (chuanHoaQuanTuDiaChi(hoSoTaiKhoan?.noi_dang_ky_kcb || '')
            || chuanHoaQuanTuDiaChi(hoSoTaiKhoan?.khu_vuc_sinh_song || '')
            || (hoSoTaiKhoan?.khu_vuc_sinh_song ? hoSoTaiKhoan.khu_vuc_sinh_song.split(',')[0].trim() : '')
            || 'Quận Bình Thạnh')
        : 'TP. Hồ Chí Minh';

    // Xác định Bệnh viện mục tiêu:
    // 1) Nếu người dùng vừa bấm chọn trên Map -> dùng đúng bệnh viện đó
    // 2) Nếu đang hỏi cho NGƯỜI KHÁC (không dùng hồ sơ cá nhân) và không nêu bệnh viện cụ thể -> KHÔNG ghim bệnh viện nơi ĐK của tài khoản!
    // 3) Nếu người dùng gõ tên bệnh viện mới trong ô tra cứu -> ƯU TIÊN TUYỆT ĐỐI bệnh viện trong câu hỏi mới
    // 4) Ngược lại dùng bệnh viện đang chọn (nếu có)
    let selectedBV = null;
    if (fromMapSelect && (customBV?.ten_benh_vien || maBv)) {
        selectedBV = customBV?.ten_benh_vien ? customBV : (allKnownHospitals.find(b => b.ma_bv === maBv) || null);
    } else if (isRegisteredMode || isGpsMode) {
        selectedBV = null;
    } else if (benhVienPhatHien) {
        selectedBV = benhVienPhatHien;
    } else if (!suDungHoSoCaNhan) {
        selectedBV = null;
    } else if (customBV?.ten_benh_vien && !quanPhatHien) {
        selectedBV = customBV;
    } else if (maBv && !quanPhatHien) {
        selectedBV = allKnownHospitals.find(b => b.ma_bv === maBv) || null;
    }

    // Xác định Quận/Khu vực áp dụng:
    const benhVienMucTieu = (fromMapSelect || (!isRegisteredMode && !isGpsMode && Boolean(benhVienPhatHien))) ? selectedBV : null;
    const khuVucNguoiDung = isRegisteredMode
        ? quanDangKyBHYT
        : (isGpsMode
            ? ((khuVuc && khuVuc.trim()) || gpsDistrict || quanDangKyBHYT)
            : (quanPhatHien || gpsDistrict || (khuVuc && khuVuc.trim()) || ''));
    const khuVucApDung = benhVienMucTieu
        ? (benhVienMucTieu.khu_vuc || khuVucNguoiDung || 'TP. Hồ Chí Minh')
        : (khuVucNguoiDung
            || (selectedBV?.khu_vuc)
            || quanDangKyBHYT);

    // Tọa độ mốc tính khoảng cách: ưu tiên GPS thật -> quận người dùng nói đang ở -> quận áp dụng (nếu hỏi cho người khác không rõ quận thì lấy trung tâm TP.HCM thay vì Bình Thạnh)
    const defaultLat = suDungHoSoCaNhan ? 10.8037 : 10.7769;
    const defaultLon = suDungHoSoCaNhan ? 106.6951 : 106.7009;
    const refLat = hasUserGPS
        ? Number(userLat)
        : (TAM_QUAN_TPHCM[khuVucNguoiDung]?.lat || TAM_QUAN_TPHCM[khuVucApDung]?.lat || defaultLat);
    const refLon = hasUserGPS
        ? Number(userLon)
        : (TAM_QUAN_TPHCM[khuVucNguoiDung]?.lon || TAM_QUAN_TPHCM[khuVucApDung]?.lon || defaultLon);

    // Gom danh sách bệnh viện: luôn chứa bệnh viện mục tiêu + bệnh viện cùng quận (nếu người dùng đang ở quận khác thì gom thêm BV đúng tuyến gần quận người dùng để so sánh)
    const extraList = [];
    if (benhVienMucTieu) extraList.push(benhVienMucTieu);
    if (benhVienMucTieu && khuVucNguoiDung && normalizeText(khuVucNguoiDung) !== normalizeText(benhVienMucTieu.khu_vuc || '')) {
        const bvGanNguoiDung = layBenhVienTrongKhuVuc(khuVucNguoiDung, allBV, openDataHospitals, []);
        extraList.push(...bvGanNguoiDung.slice(0, 6));
    }

    let hospitalsInDistrict = layBenhVienTrongKhuVuc(
        khuVucApDung,
        allBV,
        openDataHospitals,
        extraList
    ).map(bv => {
        const dist = (bv.vi_do && bv.kinh_do) ? tinhKhoangCachKm(refLat, refLon, bv.vi_do, bv.kinh_do) : null;
        return {
            ...bv,
            ...layDiemChatLuongSoYTe(bv),
            ten_benh_vien: chuanHoaTenCoSoYTe(bv.ten_benh_vien, bv.hinh_thuc_to_chuc || 'Bệnh viện'),
            khoang_cach_km: dist ?? Number(bv.khoang_cach_km ?? 2.5),
            toa_do_chinh_xac: bv.toa_do_chinh_xac !== false && Boolean(bv.vi_do && bv.kinh_do),
            trang_thai_hoat_dong: tinhTrangThaiHoatDongVN(bv, nowVN)
        };
    });

    // Sắp sơ bộ theo gần nhất để ưu tiên gọi Google Places API (New) real-time cho các cơ sở gần nhất trong khu vực
    hospitalsInDistrict.sort((a, b) => (Number(a.khoang_cach_km) || 999) - (Number(b.khoang_cach_km) || 999));
    const googleEnriched = await boSungDanhGiaGoogleMapsRealtime(hospitalsInDistrict, 12);
    const googleRatingsEnabled = googleEnriched.googleRatingsEnabled;
    hospitalsInDistrict = googleEnriched.hospitals;

    // Tìm bệnh trong PostgreSQL trước -> nếu người dân chỉ hỏi quyền lợi tại 1 bệnh viện (không nêu bệnh cụ thể) thì trả quyền lợi KCB tổng quát chuẩn theo Luật BHYT!
    let matchedBenhList = [];
    let nguonDuLieu = 'POSTGRESQL';
    const normBenhQ = normalizeText(tuKhoaBenh);

    if (maBenh) {
        const b = allBenh.find(x => x.ma_benh === maBenh);
        if (b) matchedBenhList = [b];
    } else if (!coBenhCuThe && benhVienMucTieu && !laCauHoiQuyDinhLuat(query, benhVienMucTieu)) {
        nguonDuLieu = 'TRA_CUU_BENH_VIEN';
        const isNgoai = detectedHinhThuc === 'NGOAI_TRU';
        matchedBenhList = [{
            ma_benh: 'BHYT_KCB_CHUNG',
            ten_benh: `Quyền lợi khám chữa bệnh BHYT tại ${benhVienMucTieu.ten_benh_vien}`,
            duoc_chi_tra: true,
            la_phau_thuat: false,
            la_benh_hiem_ngheo: false,
            chuyen_khoa: 'da_khoa',
            chi_phi_du_kien: isNgoai ? 500000 : 3500000,
            ly_do_quy_dinh: `Đối chiếu trực tiếp theo thẻ BHYT cá nhân (${hoSo?.muc_huong_co_ban || 80}%, nơi ĐK ban đầu: ${hoSo?.noi_dang_ky_kcb || 'Chưa cập nhật'}) tại ${benhVienMucTieu.ten_benh_vien} (${benhVienMucTieu.tuyen_kham}).`,
            dieu_luat_tham_chieu: 'Điều 21 & Điều 22 Luật BHYT'
        }];
    } else if (!coBenhCuThe && quanPhatHien && !laCauHoiQuyDinhLuat(query, null)) {
        // Người dùng hỏi trực tiếp khám BHYT tại 1 Quận/Huyện cụ thể ở TP.HCM (VD: "khám BHYT ở Quận Gò Vấp", "bệnh viện Quận 3")
        nguonDuLieu = 'TRA_CUU_KHU_VUC';
        const isNgoai = detectedHinhThuc === 'NGOAI_TRU';
        matchedBenhList = [{
            ma_benh: 'BHYT_KCB_KHU_VUC',
            ten_benh: `Khám chữa bệnh BHYT tại ${quanPhatHien}`,
            duoc_chi_tra: true,
            la_phau_thuat: false,
            la_benh_hiem_ngheo: false,
            chuyen_khoa: 'da_khoa',
            chi_phi_du_kien: isNgoai ? 500000 : 3500000,
            ly_do_quy_dinh: `Tổng hợp toàn bộ cơ sở y tế (Nhà nước Công lập & Tư nhân/Quốc tế) tại ${quanPhatHien}, phân cấp theo Luật 51/2024/QH15 & Nghị định 188/2025/NĐ-CP (cập nhật 16/03/2026).`,
            dieu_luat_tham_chieu: 'Điều 22 Luật BHYT & NĐ 188/2025/NĐ-CP'
        }];
    } else if (normQ) {
        const stop = ['toi', 'tui', 'minh', 'can', 'muon', 'bi', 'di', 'kham', 'benh', 'vien', 'o', 'tai', 'co', 'duoc', 'bhyt', 'chi', 'tra', 'khong', 'ko', 'bao', 'nhieu', 'tien', 'nhap', 'noi', 'ngoai', 'tru', 'trai', 'dung', 'tuyen', 'huong', 'nhung', 'dang', 'ky', 'thi', 'chinh', 'sach', 'gi', 'nao', 'la', 'cua', 'va', 'hay', 'cho', 'hoi', 've', 'theo', 'quy', 'dinh'];
        const sourceForMatch = normBenhQ || normQ;
        const keywords = sourceForMatch.split(' ').filter(w => w.length >= 2 && !stop.includes(w));

        // BƯỚC KHỚP TẦNG 1 VỚI DANH_MUC_BENH_BHYT (ưu tiên đối chiếu ngược từ lõi tên bệnh trong PostgreSQL vào câu hỏi tự nhiên của người dân)
        const dbStop = new Set(['dieu', 'tri', 'noi', 'tru', 'ngoai', 'dinh', 'ky', 'khong', 'benh', 'ly', 'theo', 'yeu', 'cau', 'phau', 'thuat', 'kham', 'cho', 'nguoi', 'cua', 'va']);
        const scoredBenh = allBenh.map(b => {
            const nb = normalizeText(b.ten_benh);
            let score = 0;

            if (nb === normBenhQ || nb === normQ) score += 120;
            else if (normBenhQ && nb.includes(normBenhQ) && normBenhQ.length >= 5) score += 75;
            else if (normQ.includes(nb) && nb.length >= 6) score += 85;

            // Tách cụm từ khóa cốt lõi từ tên bệnh trong PostgreSQL (VD: "tong quat", "suc khoe", "ruot thua", "sot xuat huyet", "chay than", "tham my", "lam dep")
            const dbTokens = nb.split(' ').filter(w => w.length >= 2 && !dbStop.has(w));
            if (dbTokens.length > 0) {
                // Kiểm tra các cụm 2 từ liên tiếp (bigram) trong tên bệnh DB có xuất hiện nguyên vẹn trong câu hỏi người dùng không
                let bigramHits = 0;
                for (let i = 0; i < dbTokens.length - 1; i++) {
                    const bg = `${dbTokens[i]} ${dbTokens[i + 1]}`;
                    if (normQ.includes(bg)) bigramHits++;
                }
                if (bigramHits > 0) score += 55 + bigramHits * 20;

                // Tỷ lệ từ lõi của bệnh DB xuất hiện trong câu hỏi
                const dbHitCount = dbTokens.filter(t => normQ.includes(t)).length;
                const dbRatio = dbHitCount / dbTokens.length;
                if (dbHitCount >= 2 && dbRatio >= 0.5) {
                    score += Math.round(dbRatio * 50) + dbHitCount * 6;
                }
            }

            // Đồng thời giữ đối chiếu xuôi khi câu hỏi ngắn gọn
            const meaningful = keywords.filter(w => !['mo', 'phau', 'thuat', 'dieu', 'tri', 'benh'].includes(w));
            if (meaningful.length > 0) {
                const hitCount = meaningful.filter(k => nb.includes(k)).length;
                if (hitCount === meaningful.length) score += 45 + hitCount * 5;
                else if (hitCount >= 2 && hitCount >= Math.ceil(meaningful.length * 0.65)) score += hitCount * 10;
            }

            return { b, score };
        }).filter(x => x.score >= 50).sort((a, b) => b.score - a.score);

        if (scoredBenh.length > 0) {
            // Lấy TẤT CẢ các bệnh khớp THẬT trong bảng DANH_MUC_BENH_BHYT (PostgreSQL) — sắp theo thứ tự xuất hiện trong câu
            matchedBenhList = scoredBenh
                .map(x => ({
                    ...x.b,
                    _viTriXuatHien: timViTriXuatHienBenhTrongCau(normQ, x.b),
                    _nguonLuot: 'POSTGRESQL'
                }))
                .sort((a, b) => (a._viTriXuatHien ?? 9999) - (b._viTriXuatHien ?? 9999));
            nguonDuLieu = 'POSTGRESQL';
        }

        // HƯỚNG 1: Kiểm tra xem ngoài các bệnh đã khớp thật trong PostgreSQL, người dân còn nhắc thêm bệnh/lượt khám nào CHƯA CÓ trong PostgreSQL không
        const missingInPG = kiemTraCoLuotKhamChuaCoTrongPG(normQ, matchedBenhList);
        let cacBenhThieuTrongPG = [];

        // Kiểm tra thêm kho văn bản Admin đã bổ sung (LUAT_BS_... / LUAT_QA_...) TRƯỚC KHI tính chuyện gọi AI Tầng 3
        const adminSavedPolicy = (matchedBenhList.length === 0 && !missingInPG.coThieu)
            ? timLuatBoSungTuKhoDuLieu(query, allLuat, hoSo)
            : null;

        // INTENT ROUTING + HALLUCINATION GUARD:
        // Nếu đã khớp câu hỏi Admin lưu trong VAN_BAN_LUAT_BHYT HOẶC là câu hỏi thủ tục/quy định mà KHÔNG khớp tên bệnh nào trong DANH_MUC_BENH_BHYT
        const laCauHoiThuTucHoacTuDo = Boolean(adminSavedPolicy)
            || laCauHoiQuyDinhLuat(query, benhVienMucTieu)
            || (laCauHoiDangNghiVanTuDo(query) && !laCauHoiCoBenhCuThe(normQ));

        let giaiPhap3AI = false;
        let doPhuDuLieu = 95;
        let loaiDuLieuThieu = 'KHONG';

        // TRƯỜNG HỢP LAI (HYBRID CSDL + GEMINI AI): Đã khớp >=1 bệnh trong PostgreSQL NHƯNG còn >=1 bệnh/lượt khám chưa có trong PostgreSQL
        if (matchedBenhList.length > 0 && missingInPG.coThieu) {
            doPhuDuLieu = 52;
            loaiDuLieuThieu = 'DANH_MUC_BENH';
            if (!allowTier3AI) {
                return {
                    chiDoc: true,
                    canGiaiPhap3AI: true,
                    doPhuDuLieu,
                    nguongToiThieu: NGUONG_DU_LIEU_NANG,
                    loaiDuLieuThieu,
                    lyDoThieuDuLieu: `CSDL PostgreSQL đã có ${matchedBenhList.map(x => x.ten_benh).join(', ')} nhưng chưa có dữ liệu cho: ${missingInPG.danhSachThieu.join(', ')} (độ phủ ${doPhuDuLieu}% < ${NGUONG_DU_LIEU_NANG}%). Đang chuyển sang Giải pháp 3 (Gemini AI phân tích phần còn thiếu)...`,
                    gioVietNam
                };
            }
            const aiExtra = await chatboxRouter.phanTichNhieuLuotKhamBangAI(query, matchedBenhList);
            if (aiExtra && Array.isArray(aiExtra.danh_sach_benh) && aiExtra.danh_sach_benh.length > 0) {
                const taggedAi = aiExtra.danh_sach_benh.map(b => ({
                    ...b,
                    _viTriXuatHien: b._viTriXuatHien ?? timViTriXuatHienBenhTrongCau(normQ, b),
                    _nguonLuot: 'GEMINI_AI'
                }));
                matchedBenhList = [...matchedBenhList, ...taggedAi]
                    .sort((a, b) => (a._viTriXuatHien ?? 9999) - (b._viTriXuatHien ?? 9999))
                    .slice(0, 4);
                cacBenhThieuTrongPG = taggedAi.map(b => b.ten_benh);
                nguonDuLieu = 'HYBRID_CSDL_AI';
                giaiPhap3AI = true;
            }
        }

        if (matchedBenhList.length === 0 && laCauHoiThuTucHoacTuDo) {
            // Tầng 1: Ưu tiên kiểm tra kho văn bản đã chuẩn hóa (gồm cả luật Admin mới bổ sung) trước -> rồi tới luật cứng
            let giaiDapNhanh = adminSavedPolicy
                || timLuatBoSungTuKhoDuLieu(query, allLuat, hoSo)
                || taoGiaiDapNhanhLuatBHYT(query, hoSo, allLuat);

            if (!giaiDapNhanh.khopLuatCung) {
                // Đo độ phủ dữ liệu nội bộ: chưa có quy định trực tiếp trong CSDL -> < 65% (thiếu dữ liệu nặng)
                doPhuDuLieu = 42;
                loaiDuLieuThieu = 'VAN_BAN_LUAT';
                if (!allowTier3AI) {
                    return {
                        chiDoc: true,
                        canGiaiPhap3AI: true,
                        doPhuDuLieu,
                        nguongToiThieu: NGUONG_DU_LIEU_NANG,
                        loaiDuLieuThieu,
                        lyDoThieuDuLieu: `Tình huống này chưa có đủ dữ liệu chuẩn trong kho văn bản BHYT (độ phủ ${doPhuDuLieu}% < ngưỡng ${NGUONG_DU_LIEU_NANG}%). Đang tự động chuyển sang Giải pháp 3 (AI phân tích theo ngữ cảnh)...`,
                        gioVietNam
                    };
                }
                if (typeof chatboxRouter.giaiDapQuyDinhBHYTBangAI === 'function') {
                    try {
                        const aiQA = await chatboxRouter.giaiDapQuyDinhBHYTBangAI(query, hoSo);
                        if (aiQA) giaiDapNhanh = aiQA;
                    } catch {}
                }
                giaiPhap3AI = true;
            } else {
                doPhuDuLieu = 94;
            }

            // Chỉ tính danh sách bệnh viện & ước tính chi phí khi người dùng ĐÃ chọn vị trí (Yes -> GPS/ĐK BHYT) HOẶC chỉ đích danh bệnh viện/quận trong câu hỏi
            let ketQuaQA = [];
            if ((isRegisteredMode || isGpsMode || benhVienMucTieu || quanPhatHien) && hospitalsInDistrict.length > 0) {
                const normDKQA = suDungHoSoCaNhan ? normalizeText(hoSoTaiKhoan?.noi_dang_ky_kcb || '') : '';
                const normMucTieuQA = benhVienMucTieu ? normalizeText(benhVienMucTieu.ten_benh_vien) : '';
                const benhThamChieuQA = {
                    ma_benh: 'BHYT_KCB_THAM_CHIEU',
                    ten_benh: giaiDapNhanh.chuDe === 'BENH_HIEM'
                        ? 'Khám chữa bệnh thuộc nhóm 62 bệnh hiếm / hiểm nghèo'
                        : (detectedCapCuu ? 'Cấp cứu khám chữa bệnh BHYT' : 'Khám chữa bệnh BHYT theo chính sách'),
                    duoc_chi_tra: true,
                    la_phau_thuat: false,
                    la_benh_hiem_ngheo: giaiDapNhanh.chuDe === 'BENH_HIEM',
                    chuyen_khoa: 'da_khoa',
                    chi_phi_du_kien: detectedHinhThuc === 'NGOAI_TRU' ? 500000 : 3500000,
                    ly_do_quy_dinh: giaiDapNhanh.ketLuanNgan || 'Đối chiếu trực tiếp theo Luật BHYT.',
                    dieu_luat_tham_chieu: giaiDapNhanh.dieuLuatTrichDan || 'Điều 22 Luật BHYT'
                };
                const evaluatedQA = hospitalsInDistrict.map(bv => {
                    const item = tinhQuyenLoiBHYT({
                        hoSo, benh: benhThamChieuQA, benhVien: bv,
                        hinhThuc: detectedHinhThuc, laCapCuu: detectedCapCuu, khamKhacDiaGioi: detectedKhacDiaGioi, laws: allLuat
                    });
                    const previewChinhSach = taoVanBanPreviewChinhSach(item, hoSo, allLuat);
                    const nBV = normalizeText(bv.ten_benh_vien);
                    const laNoiDK = Boolean(normDKQA && (nBV.includes(normDKQA) || normDKQA.includes(nBV)));
                    const laBenhVienDangHoi = Boolean(normMucTieuQA && (nBV === normMucTieuQA || nBV.includes(normMucTieuQA) || normMucTieuQA.includes(nBV)));
                    return { ...item, previewChinhSach, diemChuyenKhoa: 0, laNoiDK, laBenhVienDangHoi };
                });
                evaluatedQA.sort((a, b) =>
                    ((b.laBenhVienDangHoi ? 1 : 0) - (a.laBenhVienDangHoi ? 1 : 0)) ||
                    ((b.benhVien.trang_thai_hoat_dong?.maTrangThai !== 'NGUNG_HOAT_DONG' ? 1 : 0) - (a.benhVien.trang_thai_hoat_dong?.maTrangThai !== 'NGUNG_HOAT_DONG' ? 1 : 0)) ||
                    ((b.nhanTuyen === 'Đúng tuyến' ? 1 : 0) - (a.nhanTuyen === 'Đúng tuyến' ? 1 : 0)) ||
                    (b.tyLeBHYT - a.tyLeBHYT) ||
                    ((Number(a.benhVien.khoang_cach_km) || 999) - (Number(b.benhVien.khoang_cach_km) || 999))
                );
                if (evaluatedQA[0]) {
                    ketQuaQA = [{
                        ...evaluatedQA[0],
                        nguon: 'POLICY_QA_HOSPITALS',
                        cauHoiGoc: query || '',
                        khuVucApDung,
                        khuVucNguoiDung,
                        danhSachBenhVienXepHang: evaluatedQA
                    }];
                }
            }

            return {
                chiDoc: true,
                suDungHoSoCaNhan,
                nhanDoiTuongTraCuu: profileScope.nhanDoiTuong || '',
                intent: 'POLICY_QA',
                nguon: giaiPhap3AI ? 'GIAI_PHAP_3_AI' : (giaiDapNhanh.engine === 'GEMINI_AI' ? 'GEMINI_POLICY_QA' : 'LUAT_BHYT_QA'),
                giaiPhap3AI,
                doPhuDuLieu,
                nguongToiThieu: NGUONG_DU_LIEU_NANG,
                loaiDuLieuThieu,
                openDataOnline: odResult.sourceOnline,
                gioVietNam,
                hoSo,
                khuVucApDung,
                quanPhatHien,
                benhVienPhatHien: benhVienMucTieu,
                tuKhoaBenh,
                selectedBV: suDungHoSoCaNhan ? (selectedBV || allBV[0]) : (benhVienMucTieu || null),
                hinhThuc: detectedHinhThuc,
                laCapCuu: detectedCapCuu,
                khamKhacDiaGioi: detectedKhacDiaGioi,
                giaiDapNhanh,
                ketQua: ketQuaQA
            };
        }

        if (matchedBenhList.length === 0 && normBenhQ && keywords.length > 0) {
            // Bệnh lý / dịch vụ hoàn toàn chưa có trong kho DANH_MUC_BENH_BHYT -> độ phủ dữ liệu nội bộ 48% (< 65%: thiếu nặng!)
            doPhuDuLieu = 48;
            loaiDuLieuThieu = 'DANH_MUC_BENH';
            if (!allowTier3AI) {
                const tenThieu = missingInPG.danhSachThieu.length > 0
                    ? missingInPG.danhSachThieu.join(', ')
                    : tuKhoaBenh;
                return {
                    chiDoc: true,
                    canGiaiPhap3AI: true,
                    doPhuDuLieu,
                    nguongToiThieu: NGUONG_DU_LIEU_NANG,
                    loaiDuLieuThieu,
                    lyDoThieuDuLieu: `Bệnh lý / dịch vụ "${tenThieu}" chưa có trong kho DANH_MUC_BENH_BHYT của PostgreSQL (độ phủ ${doPhuDuLieu}% < ngưỡng ${NGUONG_DU_LIEU_NANG}%). Đang tự động chuyển sang Giải pháp 3 (Gemini AI phân tích theo ngữ cảnh)...`,
                    gioVietNam
                };
            }
            nguonDuLieu = 'GIAI_PHAP_3_AI';
            giaiPhap3AI = true;
            const aiMulti = await chatboxRouter.phanTichNhieuLuotKhamBangAI(query, []);
            if (aiMulti?.khong_phu_hop_y_te) {
                return {
                    chiDoc: true,
                    suDungHoSoCaNhan,
                    khongPhuHopYTe: true,
                    thongBaoKhongPhuHop: aiMulti.thong_bao_khong_phu_hop,
                    nguon: 'FILTERED',
                    openDataOnline: odResult.sourceOnline,
                    gioVietNam,
                    hoSo,
                    khuVucApDung,
                    quanPhatHien,
                    tuKhoaBenh,
                    selectedBV: suDungHoSoCaNhan ? (selectedBV || allBV[0]) : (benhVienMucTieu || null),
                    ketQua: []
                };
            }
            if (aiMulti && Array.isArray(aiMulti.danh_sach_benh) && aiMulti.danh_sach_benh.length > 0) {
                matchedBenhList = aiMulti.danh_sach_benh.map(b => ({
                    ...b,
                    _viTriXuatHien: b._viTriXuatHien ?? timViTriXuatHienBenhTrongCau(normQ, b),
                    _nguonLuot: 'GEMINI_AI'
                })).sort((a, b) => (a._viTriXuatHien ?? 9999) - (b._viTriXuatHien ?? 9999));
                cacBenhThieuTrongPG = matchedBenhList.map(b => b.ten_benh);
            } else {
                const aiBenh = await chatboxRouter.phanTichBenhBangAI(tuKhoaBenh);
                if (aiBenh?.khong_phu_hop_y_te) {
                    return {
                        chiDoc: true,
                        suDungHoSoCaNhan,
                        khongPhuHopYTe: true,
                        thongBaoKhongPhuHop: aiBenh.thong_bao_khong_phu_hop,
                        nguon: 'FILTERED',
                        openDataOnline: odResult.sourceOnline,
                        gioVietNam,
                        hoSo,
                        khuVucApDung,
                        quanPhatHien,
                        tuKhoaBenh,
                        selectedBV: suDungHoSoCaNhan ? (selectedBV || allBV[0]) : (benhVienMucTieu || null),
                        ketQua: []
                    };
                }
                matchedBenhList = [{ ...aiBenh, _nguonLuot: 'GEMINI_AI' }];
                cacBenhThieuTrongPG = [aiBenh.ten_benh];
            }
        } else if (matchedBenhList.length === 0 && normQ) {
            return {
                chiDoc: true,
                suDungHoSoCaNhan,
                khongPhuHopYTe: true,
                thongBaoKhongPhuHop: `Từ ngữ "${query.trim()}" chưa rõ bệnh lý hoặc không liên quan đến chính sách Y tế & BHYT. Vui lòng nhập tên bệnh, tên bệnh viện hoặc câu hỏi quy định BHYT cụ thể.`,
                nguon: 'FILTERED',
                openDataOnline: odResult.sourceOnline,
                gioVietNam,
                hoSo,
                khuVucApDung,
                quanPhatHien,
                tuKhoaBenh,
                selectedBV: suDungHoSoCaNhan ? (selectedBV || allBV[0]) : (benhVienMucTieu || null),
                ketQua: []
            };
        }
    }

    // Cho phép giữ tối đa 4 lượt khám / bệnh lý khi người dân hỏi nhiều vấn đề cùng lúc (1 vấn đề vẫn giữ nguyên 1 khung như cũ!)
    if (matchedBenhList.length > 4) {
        matchedBenhList = matchedBenhList.slice(0, 4);
    } else if (matchedBenhList.length === 0 && !normQ && !maBenh && fromMapSelect && allBenh.length > 0) {
        matchedBenhList = [allBenh[0]];
    }

    const normDK = suDungHoSoCaNhan ? normalizeText(hoSoTaiKhoan?.noi_dang_ky_kcb || '') : '';
    const normMucTieu = benhVienMucTieu ? normalizeText(benhVienMucTieu.ten_benh_vien) : '';
    const laNhieuLuotKham = matchedBenhList.length > 1;

    const ketQua = matchedBenhList.map((benh, idxLuot) => {
        // Khi có nhiều lượt khám: tự tính chế độ Ngoại trú / Nội trú riêng cho từng bệnh (VD: Lượt 1 khám tổng quát = Ngoại trú, Lượt 2 mổ ruột thừa = Nội trú)
        const hinhThucItem = laNhieuLuotKham
            ? (benh.hinh_thuc_rieng
                || (benh.la_phau_thuat ? 'NOI_TRU' : (benh.duoc_chi_tra === false ? 'NGOAI_TRU' : detectedHinhThuc)))
            : detectedHinhThuc;

        const evaluatedList = hospitalsInDistrict.map(bv => {
            const item = tinhQuyenLoiBHYT({
                hoSo, benh, benhVien: bv,
                hinhThuc: hinhThucItem, laCapCuu: detectedCapCuu, khamKhacDiaGioi: detectedKhacDiaGioi, laws: allLuat
            });
            const previewChinhSach = taoVanBanPreviewChinhSach(item, hoSo, allLuat);
            const diemCK = tinhDiemChuyenKhoa(benh, bv);
            const nBV = normalizeText(bv.ten_benh_vien);
            const laNoiDK = Boolean(normDK && (nBV.includes(normDK) || normDK.includes(nBV)));
            const laBenhVienDangHoi = Boolean(normMucTieu && (nBV === normMucTieu || nBV.includes(normMucTieu) || normMucTieu.includes(nBV)));
            return { ...item, previewChinhSach, diemChuyenKhoa: diemCK, laNoiDK, laBenhVienDangHoi };
        });

        // Sắp xếp chuẩn:
        // 0) Nếu người dùng đang hỏi/chọn ĐÚNG 1 bệnh viện cụ thể -> đặt bệnh viện đó lên đầu tiên để đối chiếu ngay
        // 1) Hoạt động bình thường -> 2) ĐÚNG TUYẾN (cùng tuyến) & % BHYT cao nhất
        // 3) Kết hợp Điểm chất lượng chính thức Sở Y tế TP.HCM (thang 5.0 miễn phí) / Google Maps thật (nếu có key) + Gần nhất + Đúng chuyên khoa
        const uuTienBenhVien = (x) => (x.benhVien.la_benh_vien === false ? 0 : 1);
        const diemChatLuongChinhThuc = (bv) => {
            const syt = Number(bv.diem_so_y_te);
            if (Number.isFinite(syt) && syt > 0) return syt;
            const ggl = Number(bv.diem_google_maps);
            if (Number.isFinite(ggl) && ggl > 0) return ggl;
            return 0;
        };
        const diemTongHopChatLuongVaGanNhat = (x) => {
            const dist = Math.min(Number(x.benhVien.khoang_cach_km) || 12, 25);
            const bonusCK = x.diemChuyenKhoa >= 25 ? 0.5 : 0;
            const qScore = diemChatLuongChinhThuc(x.benhVien);
            const bonusCL = qScore > 0 ? ((qScore - 3.5) * 1.1) : (x.benhVien.chung_nhan_chat_luong ? 0.45 : 0);
            return bonusCL - (dist * 0.2) + bonusCK;
        };
        evaluatedList.sort((a, b) =>
            ((b.laBenhVienDangHoi ? 1 : 0) - (a.laBenhVienDangHoi ? 1 : 0)) ||
            ((b.benhVien.trang_thai_hoat_dong?.maTrangThai !== 'NGUNG_HOAT_DONG' ? 1 : 0) - (a.benhVien.trang_thai_hoat_dong?.maTrangThai !== 'NGUNG_HOAT_DONG' ? 1 : 0)) ||
            ((b.nhanTuyen === 'Đúng tuyến' ? 1 : 0) - (a.nhanTuyen === 'Đúng tuyến' ? 1 : 0)) ||
            (b.tyLeBHYT - a.tyLeBHYT) ||
            ((b.benhVien.toa_do_chinh_xac ? 1 : 0) - (a.benhVien.toa_do_chinh_xac ? 1 : 0)) ||
            (diemTongHopChatLuongVaGanNhat(b) - diemTongHopChatLuongVaGanNhat(a)) ||
            ((Number(a.tienDanTuTra) || 0) - (Number(b.tienDanTuTra) || 0)) ||
            (diemChatLuongChinhThuc(b.benhVien) - diemChatLuongChinhThuc(a.benhVien)) ||
            ((Number(a.benhVien.khoang_cach_km) || 999) - (Number(b.benhVien.khoang_cach_km) || 999)) ||
            (uuTienBenhVien(b) - uuTienBenhVien(a)) ||
            ((b.laNoiDK ? 1 : 0) - (a.laNoiDK ? 1 : 0))
        );

        const focusItem = evaluatedList[0];
        const khuVucHienThi = (benhVienMucTieu && khuVucNguoiDung && normalizeText(khuVucNguoiDung) !== normalizeText(benhVienMucTieu.khu_vuc || ''))
            ? `${benhVienMucTieu.khu_vuc} & so sánh gần ${khuVucNguoiDung}`
            : khuVucApDung;

        // Tách ngữ cảnh riêng cho từng lượt khám khi có 2+ bệnh để khung bệnh nào chỉ hiển thị chính sách & bôi vàng đúng bệnh đó!
        const tuKhoaNguCanhRieng = benh.tu_khoa_ngu_canh || benh.ten_benh || query || '';
        const cacDongNguCanhRieng = laNhieuLuotKham
            ? [{
                key: `LUOT_${idxLuot + 1}`,
                tuKhoaBoiDen: focusItem.benh?.ten_benh || 'Khám chữa bệnh BHYT',
                noiDung: focusItem.trangThai === 'ĐẠT ĐIỀU KIỆN'
                    ? (benh.ly_do_quy_dinh || `Thuộc phạm vi BHYT chi trả ${focusItem.tyLeBHYT}% (~${Number(focusItem.tienBHYTTra || 0).toLocaleString('vi-VN')} đ), dự kiến tự trả ~${Number(focusItem.tienDanTuTra || 0).toLocaleString('vi-VN')} đ.`)
                    : (benh.ly_do_quy_dinh || `Không thuộc phạm vi BHYT chi trả (0%), dự kiến tự thanh toán ~${Number(focusItem.chiPhiDuKien || 0).toLocaleString('vi-VN')} đ.`)
            }]
            : trichXuatCacDongNguCanh(query || focusItem.benh?.ten_benh || '', hoSo);

        return {
            ...focusItem,
            soThuTuLuot: idxLuot + 1,
            hinhThucApDung: hinhThucItem,
            nguon: benh._nguonLuot || nguonDuLieu,
            cauHoiGoc: query || '',
            tuKhoaNguCanhRieng,
            canhBaoRieng: benh.canh_bao_rieng || '',
            cacDongNguCanh: cacDongNguCanhRieng,
            khuVucApDung: khuVucHienThi,
            khuVucNguoiDung,
            danhSachBenhVienXepHang: evaluatedList
        };
    });

    const tongUocTinhNhieuLuot = ketQua.length > 1 ? {
        soLuot: ketQua.length,
        tongChiPhiDuKien: ketQua.reduce((s, k) => s + (Number(k.chiPhiDuKien) || 0), 0),
        tongTienBHYTTra: ketQua.reduce((s, k) => s + (Number(k.tienBHYTTra) || 0), 0),
        tongTienDanTuTra: ketQua.reduce((s, k) => s + (Number(k.tienDanTuTra) || 0), 0),
        chiTietTungLuot: ketQua.map((k, i) => ({
            luot: i + 1,
            tenBenh: k.benh?.ten_benh || `Lượt ${i + 1}`,
            duocChiTra: k.trangThai === 'ĐẠT ĐIỀU KIỆN',
            tyLeBHYT: Number(k.tyLeBHYT) || 0,
            chiPhiDuKien: Number(k.chiPhiDuKien) || 0,
            tienBHYTTra: Number(k.tienBHYTTra) || 0,
            tienDanTuTra: Number(k.tienDanTuTra) || 0
        }))
    } : null;

    const topBV = benhVienMucTieu || ketQua[0]?.benhVien || selectedBV || allBV[0];
    const isTier3OrHybrid = nguonDuLieu === 'GIAI_PHAP_3_AI' || nguonDuLieu === 'HYBRID_CSDL_AI';
    const finalDoPhu = nguonDuLieu === 'GIAI_PHAP_3_AI' ? 48 : (nguonDuLieu === 'HYBRID_CSDL_AI' ? 52 : 95);
    const missingNamesForAdmin = matchedBenhList
        .filter(b => b._nguonLuot === 'GEMINI_AI')
        .map(b => b.ten_benh)
        .filter(Boolean);

    return {
        chiDoc: true,
        suDungHoSoCaNhan,
        nhanDoiTuongTraCuu: profileScope.nhanDoiTuong || '',
        nguon: nguonDuLieu,
        giaiPhap3AI: isTier3OrHybrid,
        doPhuDuLieu: finalDoPhu,
        nguongToiThieu: NGUONG_DU_LIEU_NANG,
        loaiDuLieuThieu: isTier3OrHybrid ? 'DANH_MUC_BENH' : 'KHONG',
        cacBenhThieuTrongPG: missingNamesForAdmin,
        openDataOnline: odResult.sourceOnline,
        gioVietNam,
        hoSo,
        khuVucApDung,
        khuVucNguoiDung,
        quanPhatHien,
        benhVienPhatHien: benhVienMucTieu,
        tuKhoaBenh,
        selectedBV: suDungHoSoCaNhan ? topBV : (benhVienMucTieu || null),
        googleRatingsEnabled,
        hinhThuc: detectedHinhThuc,
        laCapCuu: detectedCapCuu,
        khamKhacDiaGioi: detectedKhacDiaGioi,
        laNhieuLuotKham,
        tongUocTinhNhieuLuot,
        ketQua
    };
}

router.get('/api/muc1/danh-muc', async (req, res) => {
    try {
        const { maDinhDanh } = req.query;
        const [benhRes, bvRes, luatRes, hoSoRes] = await Promise.all([
            pool.query(`SELECT * FROM DANH_MUC_BENH_BHYT ORDER BY MA_BENH ASC`),
            pool.query(`SELECT * FROM CO_SO_Y_TE ORDER BY KHOANG_CACH_KM ASC, MA_BV ASC`),
            pool.query(`SELECT * FROM VAN_BAN_LUAT_BHYT ORDER BY SO_TRANG ASC, MA_DIEU_LUAT ASC`),
            maDinhDanh ? pool.query(`SELECT h.*, n.HO_VA_TEN, n.DIA_CHI, n.SDT FROM HO_SO_BHYT h JOIN NGUOI_DAN n ON h.MA_DINH_DANH = n.MA_DINH_DANH WHERE h.MA_DINH_DANH = $1`, [maDinhDanh]) : Promise.resolve({ rows: [] })
        ]);
        const hoSo = hoSoRes.rows[0] || null;
        res.json({ coTheBHYT: Boolean(hoSo), hoSo, quyenLoiVssID: xayDungQuyenLoiVssID(hoSo), benhList: benhRes.rows, benhVienList: bvRes.rows, luatList: luatRes.rows });
    } catch (err) { res.status(500).json({ error: err.message }); }
});

async function luuLichSuVaDanhGiaNguCanhAI(reqBody = {}, result = {}) {
    try {
        const rawQuery = String(reqBody.query || '').trim();
        const maBenh = reqBody.maBenh || '';
        const locationMode = String(reqBody.locationMode || '').trim();
        const isFollowUpSwitch = Boolean(locationMode === 'BHYT_REGISTERED' || locationMode === 'MY_GPS');
        const firstKQ = Array.isArray(result.ketQua) ? result.ketQua[0] : null;
        const cauHoiLuu = rawQuery || (maBenh && firstKQ?.benh?.ten_benh ? firstKQ.benh.ten_benh : '');

        if (!cauHoiLuu || isFollowUpSwitch || result.canGiaiPhap3AI) {
            return null;
        }

        await damBaoBangLichSuTraCuu();

        // Xác định loại ý định & tóm tắt kết quả
        let loaiYDinh = 'DISEASE_DB';
        let ketQuaTomTat = '';
        let dieuLuatApDung = '';
        let benhVienDoiChieu = result.selectedBV?.ten_benh_vien || '';
        let khopLuatCung = false;

        if (result.giaiPhap3AI) {
            loaiYDinh = 'GIAI_PHAP_3_AI';
            if (result.intent === 'POLICY_QA' && result.giaiDapNhanh) {
                const gd = result.giaiDapNhanh;
                ketQuaTomTat = `${gd.tieuDe || 'Giải pháp 3 AI'} • ${gd.badgeKetLuan || ''}`.trim();
                dieuLuatApDung = gd.dieuLuatTrichDan || gd.luatDanChung?.dieu_khoan || '';
            } else if (firstKQ) {
                const allKQ = Array.isArray(result.ketQua) ? result.ketQua : [firstKQ];
                if (allKQ.length > 1) {
                    const tomTatTungLuot = allKQ.map((k, idx) =>
                        `Lượt ${idx + 1}: ${k.benh?.ten_benh || 'Khám BHYT'} (${k.tyLeBHYT ?? 0}%)`
                    ).join(' + ');
                    const tongTuTra = Number(result.tongUocTinhNhieuLuot?.tongTienDanTuTra || 0);
                    ketQuaTomTat = `${allKQ.length} lượt khám: ${tomTatTungLuot} • Tổng tự trả ~${tongTuTra.toLocaleString('vi-VN')} đ`;
                    const uniqueLaws = [...new Set(allKQ.map(k =>
                        k.previewChinhSach?.dieuLuatTrongTam?.dieuKhoan
                        || k.luatDanChung?.dieu_khoan
                        || k.benh?.dieu_luat_tham_chieu
                        || ''
                    ).filter(Boolean))];
                    dieuLuatApDung = uniqueLaws.join(' + ').slice(0, 240);
                } else {
                    const tenBenh = firstKQ.benh?.ten_benh || 'Khám chữa bệnh BHYT';
                    ketQuaTomTat = `${tenBenh} • BHYT ${firstKQ.tyLeBHYT ?? 0}% (${firstKQ.trangThai || ''})`;
                    dieuLuatApDung = firstKQ.previewChinhSach?.dieuLuatTrongTam?.dieuKhoan
                        || firstKQ.luatDanChung?.dieu_khoan
                        || firstKQ.benh?.dieu_luat_tham_chieu
                        || '';
                }
                if (!benhVienDoiChieu && result.suDungHoSoCaNhan !== false) {
                    benhVienDoiChieu = firstKQ.benhVien?.ten_benh_vien || '';
                }
            }
        } else if (result.intent === 'POLICY_QA' && result.giaiDapNhanh) {
            const gd = result.giaiDapNhanh;
            khopLuatCung = Boolean(gd.khopLuatCung);
            loaiYDinh = gd.engine === 'GEMINI_AI' ? 'POLICY_QA_AI' : 'POLICY_QA_LUAT_CUNG';
            ketQuaTomTat = `${gd.tieuDe || 'Giải đáp quy định'} • ${gd.badgeKetLuan || ''}`.trim();
            dieuLuatApDung = gd.dieuLuatTrichDan || gd.luatDanChung?.dieu_khoan || '';
        } else if (result.khongPhuHopYTe) {
            loaiYDinh = 'FILTERED';
            ketQuaTomTat = result.thongBaoKhongPhuHop || 'Không thuộc phạm vi chính sách Y tế & BHYT';
            dieuLuatApDung = 'Lọc ngoài phạm vi y tế';
        } else if (firstKQ) {
            if (result.nguon === 'AI_NGAM') loaiYDinh = 'DISEASE_AI_NGAM';
            else if (result.nguon === 'TRA_CUU_BENH_VIEN') loaiYDinh = 'TRA_CUU_BENH_VIEN';
            else if (result.nguon === 'TRA_CUU_KHU_VUC') loaiYDinh = 'TRA_CUU_KHU_VUC';
            else loaiYDinh = 'DISEASE_DB';

            const allKQ = Array.isArray(result.ketQua) ? result.ketQua : [firstKQ];
            if (allKQ.length > 1) {
                const tomTatTungLuot = allKQ.map((k, idx) =>
                    `Lượt ${idx + 1}: ${k.benh?.ten_benh || 'Khám BHYT'} (${k.tyLeBHYT ?? 0}%)`
                ).join(' + ');
                const tongTuTra = Number(result.tongUocTinhNhieuLuot?.tongTienDanTuTra || 0);
                ketQuaTomTat = `${allKQ.length} lượt khám: ${tomTatTungLuot} • Tổng tự trả ~${tongTuTra.toLocaleString('vi-VN')} đ`;
                const uniqueLaws = [...new Set(allKQ.map(k =>
                    k.previewChinhSach?.dieuLuatTrongTam?.dieuKhoan
                    || k.luatDanChung?.dieu_khoan
                    || k.benh?.dieu_luat_tham_chieu
                    || ''
                ).filter(Boolean))];
                dieuLuatApDung = uniqueLaws.join(' + ').slice(0, 240);
            } else {
                const tenBenh = firstKQ.benh?.ten_benh || 'Khám chữa bệnh BHYT';
                ketQuaTomTat = `${tenBenh} • BHYT ${firstKQ.tyLeBHYT ?? 0}% (${firstKQ.trangThai || ''})`;
                dieuLuatApDung = firstKQ.previewChinhSach?.dieuLuatTrongTam?.dieuKhoan
                    || firstKQ.luatDanChung?.dieu_khoan
                    || firstKQ.benh?.dieu_luat_tham_chieu
                    || '';
            }
            if (!benhVienDoiChieu && result.suDungHoSoCaNhan !== false) {
                benhVienDoiChieu = firstKQ.benhVien?.ten_benh_vien || '';
            }
        }

        const doiTuongTraCuu = result.suDungHoSoCaNhan === false
            ? (result.nhanDoiTuongTraCuu || 'Người khác / Tỉnh khác (Ngữ cảnh)')
            : 'Chính chủ (Hồ sơ cá nhân)';

        const evalParams = {
            cauHoi: cauHoiLuu,
            loaiYDinh,
            nguonDuLieu: result.nguon || '',
            ketQuaTomTat,
            dieuLuatApDung,
            doiTuongTraCuu,
            tuKhoaBenh: result.tuKhoaBenh || firstKQ?.benh?.ten_benh || '',
            suDungHoSoCaNhan: result.suDungHoSoCaNhan !== false,
            khopLuatCung
        };

        const baseline = typeof chatboxRouter.tinhDiemNguCanhCoBan === 'function'
            ? chatboxRouter.tinhDiemNguCanhCoBan(evalParams)
            : {
                doChinhXacNguCanh: 85,
                mucDoTinCay: 'CAO',
                nguonDanhGia: 'HE_THONG_PHAN_TICH',
                lyDoPhanTichAI: 'Hệ thống đã đối chiếu ngữ cảnh và điều luật BHYT.',
                thieuDuLieu: false,
                loaiDuLieuThieu: 'KHONG',
                goiYBoSung: ''
            };

        const maDinhDanh = String(reqBody.maDinhDanh || '').trim() || null;
        let hoTen = result.hoSo?.ho_va_ten || null;
        if (!hoTen && maDinhDanh) {
            try {
                const nd = await pool.query(`SELECT HO_VA_TEN FROM NGUOI_DAN WHERE MA_DINH_DANH = $1`, [maDinhDanh]);
                hoTen = nd.rows[0]?.ho_va_ten || null;
            } catch {}
        }

        // Nếu khớp chuẩn từ CSDL PostgreSQL (Tầng 1) -> chốt trực tiếp nguồn CSDL_POSTGRESQL (nhanh, chính xác, không gắn nhầm nhãn Gemini AI)
        const laNguonCSDLChuan = !result.giaiPhap3AI
            && ['DISEASE_DB', 'POLICY_QA_LUAT_CUNG', 'TRA_CUU_BENH_VIEN', 'TRA_CUU_KHU_VUC'].includes(loaiYDinh);

        let finalEval = baseline;
        let aiPromise = null;
        if (result.giaiPhap3AI) {
            const loaiThieu = result.loaiDuLieuThieu || (result.intent === 'POLICY_QA' ? 'VAN_BAN_LUAT' : 'DANH_MUC_BENH');
            const diemPhu = Number.isFinite(Number(result.doPhuDuLieu)) ? Number(result.doPhuDuLieu) : 45;
            const isHybrid = result.nguon === 'HYBRID_CSDL_AI';
            const missingNamesStr = Array.isArray(result.cacBenhThieuTrongPG) && result.cacBenhThieuTrongPG.length > 0
                ? result.cacBenhThieuTrongPG.join(', ')
                : (result.tuKhoaBenh || cauHoiLuu);
            const goiY = loaiThieu === 'VAN_BAN_LUAT'
                ? `Thiếu dữ liệu nặng (<${NGUONG_DU_LIEU_NANG}%): Bổ sung quy định cho tình huống "${cauHoiLuu.slice(0, 110)}" vào bảng VAN_BAN_LUAT_BHYT để lần sau không cần AI Tầng 3.`
                : `Thiếu dữ liệu trong PostgreSQL (<${NGUONG_DU_LIEU_NANG}%): Bổ sung bệnh/dịch vụ "${missingNamesStr.slice(0, 120)}" vào bảng DANH_MUC_BENH_BHYT để lần sau tra cứu trực tiếp từ CSDL.`;
            finalEval = {
                doChinhXacNguCanh: Math.min(diemPhu, NGUONG_DU_LIEU_NANG - 1),
                mucDoTinCay: 'THIEU_NANG',
                nguonDanhGia: isHybrid ? 'HYBRID_CSDL_AI' : 'GEMINI_AI',
                lyDoPhanTichAI: isHybrid
                    ? `Một phần đã có trong PostgreSQL nhưng còn thiếu "${missingNamesStr.slice(0, 100)}" (độ phủ ${diemPhu}% < ${NGUONG_DU_LIEU_NANG}%). Gemini AI đã xử lý phần còn thiếu và đẩy về Admin bổ sung.`
                    : `Độ phủ dữ liệu nội bộ chỉ đạt ${diemPhu}% (< ngưỡng ${NGUONG_DU_LIEU_NANG}%). Hệ thống đã tự động dùng Giải pháp 3 AI để hỗ trợ theo ngữ cảnh và chuyển về kho Admin bổ sung.`,
                thieuDuLieu: true,
                loaiDuLieuThieu: loaiThieu,
                goiYBoSung: goiY
            };
        } else if (laNguonCSDLChuan) {
            finalEval = {
                ...baseline,
                doChinhXacNguCanh: Math.max(Number(baseline.doChinhXacNguCanh) || 92, 92),
                mucDoTinCay: 'CAO',
                nguonDanhGia: 'CSDL_POSTGRESQL',
                lyDoPhanTichAI: 'Khớp trực tiếp dữ liệu chuẩn trong CSDL PostgreSQL (Tầng 1) — không cần gọi AI Tầng 3.',
                thieuDuLieu: false,
                loaiDuLieuThieu: 'KHONG',
                goiYBoSung: ''
            };
        } else if (typeof chatboxRouter.danhGiaDoChinhXacNguCanhBangAI === 'function') {
            aiPromise = chatboxRouter.danhGiaDoChinhXacNguCanhBangAI(evalParams).catch(() => baseline);
            const raceRes = await Promise.race([
                aiPromise.then(v => ({ done: true, value: v })),
                new Promise(resolve => setTimeout(() => resolve({ done: false }), 2200))
            ]);
            if (raceRes.done && raceRes.value) {
                finalEval = raceRes.value;
            }
        }

        // CHỐNG TRÀN / TRÙNG LOG: Nếu cùng người dùng hỏi đúng cùng 1 câu trong vòng 10 phút -> cập nhật lại bản ghi gần nhất thay vì chèn trùng nhiều dòng
        const recentDup = await pool.query(
            `SELECT MA_TRA_CUU FROM LICH_SU_TRA_CUU_BHYT
             WHERE COALESCE(MA_DINH_DANH, '') = COALESCE($1, '')
               AND LOWER(TRIM(CAU_HOI_TRA_CUU)) = LOWER(TRIM($2))
               AND THOI_GIAN_TRA_CUU >= NOW() - INTERVAL '10 minutes'
             ORDER BY THOI_GIAN_TRA_CUU DESC, MA_TRA_CUU DESC
             LIMIT 1`,
            [maDinhDanh || '', cauHoiLuu]
        );

        let ins;
        if (recentDup.rows.length > 0) {
            ins = await pool.query(
                `UPDATE LICH_SU_TRA_CUU_BHYT
                 SET LOAI_Y_DINH = $1, DO_CHINH_XAC_NGU_CANH = $2, MUC_DO_TIN_CAY = $3, NGUON_DANH_GIA = $4,
                     LY_DO_PHAN_TICH_AI = $5, THIEU_DU_LIEU = $6, LOAI_DU_LIEU_THIEU = $7, GOI_Y_BO_SUNG = $8,
                     KET_QUA_TOM_TAT = $9, DOI_TUONG_TRA_CUU = $10, DIEU_LUAT_AP_DUNG = $11,
                     BENH_VIEN_DOI_CHIEU = $12, KHU_VUC_AP_DUNG = $13, THOI_GIAN_TRA_CUU = NOW()
                 WHERE MA_TRA_CUU = $14
                 RETURNING MA_TRA_CUU, THOI_GIAN_TRA_CUU`,
                [
                    loaiYDinh, finalEval.doChinhXacNguCanh, finalEval.mucDoTinCay, finalEval.nguonDanhGia,
                    finalEval.lyDoPhanTichAI, Boolean(finalEval.thieuDuLieu), finalEval.loaiDuLieuThieu || 'KHONG',
                    finalEval.goiYBoSung || '', ketQuaTomTat, doiTuongTraCuu, dieuLuatApDung,
                    benhVienDoiChieu || null, result.khuVucApDung || null, recentDup.rows[0].ma_tra_cuu
                ]
            );
        } else {
            ins = await pool.query(
                `INSERT INTO LICH_SU_TRA_CUU_BHYT (
                    MA_DINH_DANH, HO_TEN_NGUOI_TRA_CUU, CAU_HOI_TRA_CUU, LOAI_Y_DINH,
                    DO_CHINH_XAC_NGU_CANH, MUC_DO_TIN_CAY, NGUON_DANH_GIA, LY_DO_PHAN_TICH_AI,
                    THIEU_DU_LIEU, LOAI_DU_LIEU_THIEU, GOI_Y_BO_SUNG, DA_BO_SUNG,
                    KET_QUA_TOM_TAT, DOI_TUONG_TRA_CUU, DIEU_LUAT_AP_DUNG, BENH_VIEN_DOI_CHIEU, KHU_VUC_AP_DUNG
                ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,FALSE,$12,$13,$14,$15,$16)
                RETURNING MA_TRA_CUU, THOI_GIAN_TRA_CUU`,
                [
                    maDinhDanh, hoTen, cauHoiLuu, loaiYDinh,
                    finalEval.doChinhXacNguCanh, finalEval.mucDoTinCay, finalEval.nguonDanhGia, finalEval.lyDoPhanTichAI,
                    Boolean(finalEval.thieuDuLieu), finalEval.loaiDuLieuThieu || 'KHONG', finalEval.goiYBoSung || '',
                    ketQuaTomTat, doiTuongTraCuu, dieuLuatApDung, benhVienDoiChieu || null, result.khuVucApDung || null
                ]
            );

            // CƠ CHẾ CHỐNG QUÁ TẢI TỰ ĐỘNG (Rolling Cap 2.000 dòng): Chỉ tỉa log cũ đã xử lý khi vượt ngưỡng, không bao giờ xóa log thiếu dữ liệu chưa bổ sung
            pool.query(`
                DELETE FROM LICH_SU_TRA_CUU_BHYT
                WHERE MA_TRA_CUU IN (
                    SELECT MA_TRA_CUU FROM LICH_SU_TRA_CUU_BHYT
                    WHERE (THIEU_DU_LIEU = FALSE OR DA_BO_SUNG = TRUE)
                    ORDER BY THOI_GIAN_TRA_CUU DESC, MA_TRA_CUU DESC
                    OFFSET 2000
                )
            `).catch(() => {});
        }
        const maTraCuu = ins.rows[0]?.ma_tra_cuu || null;

        // Nếu Gemini AI chưa kịp xong trong 2.2s -> cập nhật nền khi có kết quả thật để bảng thống kê Admin luôn có điểm AI chuẩn
        if (aiPromise && finalEval.nguonDanhGia !== 'GEMINI_AI' && maTraCuu) {
            aiPromise.then(async (aiRes) => {
                if (aiRes && aiRes.nguonDanhGia === 'GEMINI_AI') {
                    await pool.query(
                        `UPDATE LICH_SU_TRA_CUU_BHYT
                         SET DO_CHINH_XAC_NGU_CANH = $1, MUC_DO_TIN_CAY = $2, NGUON_DANH_GIA = $3,
                             LY_DO_PHAN_TICH_AI = $4, THIEU_DU_LIEU = $5, LOAI_DU_LIEU_THIEU = $6, GOI_Y_BO_SUNG = $7
                         WHERE MA_TRA_CUU = $8`,
                        [
                            aiRes.doChinhXacNguCanh, aiRes.mucDoTinCay, aiRes.nguonDanhGia,
                            aiRes.lyDoPhanTichAI, Boolean(aiRes.thieuDuLieu), aiRes.loaiDuLieuThieu || 'KHONG',
                            aiRes.goiYBoSung || '', maTraCuu
                        ]
                    );
                }
            }).catch(() => {});
        }

        return {
            maTraCuu,
            thoiGianTraCuu: ins.rows[0]?.thoi_gian_tra_cuu || new Date().toISOString(),
            ...finalEval
        };
    } catch (err) {
        console.error('Lỗi ghi lịch sử tra cứu AI:', err.message);
        return null;
    }
}

router.post('/api/muc1/de-xuat-quyen-loi', async (req, res) => {
    try {
        const body = req.body || {};
        const result = await xuLyTraCuuQuyenLoiHopNhat(body);
        const danhGiaNguCanhAI = await luuLichSuVaDanhGiaNguCanhAI(body, result);
        if (danhGiaNguCanhAI) {
            result.danhGiaNguCanhAI = danhGiaNguCanhAI;
        }
        res.json(result);
    } catch (err) { res.status(500).json({ error: err.message }); }
});

router.get('/api/muc1/lich-su-tra-cuu', async (req, res) => {
    try {
        await damBaoBangLichSuTraCuu();
        const maDinhDanh = String(req.query.maDinhDanh || '').trim();
        const limit = Math.min(50, Math.max(1, Number(req.query.limit) || 12));
        const [rowsRes, countRes] = maDinhDanh
            ? await Promise.all([
                pool.query(
                    `SELECT MA_TRA_CUU, CAU_HOI_TRA_CUU, LOAI_Y_DINH, DO_CHINH_XAC_NGU_CANH, MUC_DO_TIN_CAY,
                            NGUON_DANH_GIA, LY_DO_PHAN_TICH_AI, THIEU_DU_LIEU, LOAI_DU_LIEU_THIEU, GOI_Y_BO_SUNG,
                            DA_BO_SUNG, KET_QUA_TOM_TAT, DOI_TUONG_TRA_CUU, DIEU_LUAT_AP_DUNG, BENH_VIEN_DOI_CHIEU,
                            KHU_VUC_AP_DUNG, THOI_GIAN_TRA_CUU
                     FROM LICH_SU_TRA_CUU_BHYT
                     WHERE MA_DINH_DANH = $1
                     ORDER BY THOI_GIAN_TRA_CUU DESC, MA_TRA_CUU DESC
                     LIMIT $2`,
                    [maDinhDanh, limit]
                ),
                pool.query(
                    `SELECT COUNT(*)::int AS tong FROM LICH_SU_TRA_CUU_BHYT WHERE MA_DINH_DANH = $1`,
                    [maDinhDanh]
                )
            ])
            : await Promise.all([
                pool.query(
                    `SELECT MA_TRA_CUU, CAU_HOI_TRA_CUU, LOAI_Y_DINH, DO_CHINH_XAC_NGU_CANH, MUC_DO_TIN_CAY,
                            NGUON_DANH_GIA, LY_DO_PHAN_TICH_AI, THIEU_DU_LIEU, LOAI_DU_LIEU_THIEU, GOI_Y_BO_SUNG,
                            DA_BO_SUNG, KET_QUA_TOM_TAT, DOI_TUONG_TRA_CUU, DIEU_LUAT_AP_DUNG, BENH_VIEN_DOI_CHIEU,
                            KHU_VUC_AP_DUNG, THOI_GIAN_TRA_CUU
                     FROM LICH_SU_TRA_CUU_BHYT
                     ORDER BY THOI_GIAN_TRA_CUU DESC, MA_TRA_CUU DESC
                     LIMIT $1`,
                    [limit]
                ),
                pool.query(`SELECT COUNT(*)::int AS tong FROM LICH_SU_TRA_CUU_BHYT`)
            ]);
        const tongSoLuot = Number(countRes.rows[0]?.tong) || rowsRes.rows.length;
        res.json({ lichSu: rowsRes.rows, tongSoLuot, limit });
    } catch (err) { res.status(500).json({ error: err.message }); }
});

// Đồng bộ endpoint /api/tim-kiem-thong-minh (cho trang chủ index.html) dùng chung động cơ hợp nhất!
router.get('/api/tim-kiem-thong-minh', async (req, res) => {
    try {
        const q = (req.query.q || '').trim();
        if (!q) return res.json({ nguon: 'EMPTY', ketQua: [] });
        const result = await xuLyTraCuuQuyenLoiHopNhat({
            maDinhDanh: req.query.maDinhDanh || '079203001234',
            query: q,
            khuVuc: req.query.khuVuc || '',
            hinhThuc: req.query.hinhThuc || 'NGOAI_TRU'
        });
        res.json(result);
    } catch (err) { res.status(500).json({ error: err.message }); }
});

router.get('/api/tra-cuu-benh', async (req, res) => {
    try {
        const [benhRes, bvRes] = await Promise.all([
            pool.query(`SELECT * FROM DANH_MUC_BENH_BHYT WHERE TEN_BENH ILIKE $1 ORDER BY MA_BENH ASC`, [`%${req.query.q || ''}%`]),
            pool.query(`SELECT * FROM CO_SO_Y_TE ORDER BY TY_LE_CHI_TRA_NOI_TRU DESC, KHOANG_CACH_KM ASC`)
        ]);
        res.json(benhRes.rows.map(b => ({
            ...b,
            deXuatBenhVien: bvRes.rows.map(bv => {
                const tyLe = b.duoc_chi_tra ? bv.ty_le_chi_tra_noi_tru : 0;
                const tienBHYTTra = Math.round((b.chi_phi_du_kien * tyLe) / 100);
                return { ...bv, ty_le_ap_dung: tyLe, tien_bhyt_tra: tienBHYTTra, tien_dan_tu_tra: b.chi_phi_du_kien - tienBHYTTra };
            })
        })));
    } catch (err) { res.status(500).json({ error: err.message }); }
});


module.exports = router;
