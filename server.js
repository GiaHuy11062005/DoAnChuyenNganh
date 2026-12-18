require('dotenv').config();
const express = require('express');
const cors = require('cors');
const multer = require('multer');
const fs = require('fs');

const {
    pool,
    NHOM_QUYEN_LOI_CHUAN,
    normalizeText,
    mapMaQuyenLoiSangMucHuong,
    xayDungQuyenLoiVssID,
    suyLuanTuyenBenhVien,
    tinhQuyenLoiBHYT,
    tinhDiemChuyenKhoa,
    taoVanBanPreviewChinhSach
} = require('./db');
const chatboxRouter = require('./chatbox');
const {
    OPENDATA_RESOURCE_ID,
    TAM_QUAN_TPHCM,
    DIEM_NEO_QUAN_TPHCM,
    taiToanBoBenhVienOpenData,
    tinhTrangThaiHoatDongVN,
    ganTrangThaiHoatDongChoDanhSach,
    layThoiGianVietNam,
    chuanHoaQuanTuDiaChi,
    chuanHoaTenCoSoYTe,
    chuanHoaDiaChiSach,
    layToaDoDaGeocode,
    luuToaDoDaGeocode
} = require('./opendata_tphcm');

const app = express();
app.use(cors());
app.use(express.json());
app.use(express.static('public'));
if (!fs.existsSync('./uploads')) fs.mkdirSync('./uploads');
app.use('/uploads', express.static('uploads'));

const upload = multer({ dest: 'uploads/' });

// Gắn toàn bộ phân hệ AI Chatbox & Phân loại thông minh từ file riêng chatbox.js
app.use(chatboxRouter);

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

app.get('/api/ca-nhan/:maDinhDanh', async (req, res) => {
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

app.get('/api/ca-nhan/:maDinhDanh/lich-su-kham', async (req, res) => {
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

app.put('/api/ca-nhan/:maDinhDanh', async (req, res) => {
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

app.get('/api/ho-so-bhyt/:maDinhDanh', async (req, res) => {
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
    DATASET_BENH_VIEN_JSON = JSON.parse(fs.readFileSync('./data/benh_vien_tphcm.json', 'utf8'));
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

app.get('/api/dia-gioi/tinh-thanh', async (req, res) => {
    try {
        const normQ = normalizeText(req.query.q || '');
        const { provinces, online } = await getDiaGioiVietnam();
        const filtered = provinces
            .filter(p => !normQ || normalizeText(p.name).includes(normQ) || (p.code === 79 && (normQ.includes('tphcm') || normQ.includes('hcm') || normQ.includes('sai gon'))))
            .map(p => ({ code: p.code, name: p.name, so_quan_huyen: p.districts.length }));
        res.json({ apiOnline: online, defaultCode: 79, provinces: filtered });
    } catch (err) { res.status(500).json({ error: err.message }); }
});

app.get('/api/dia-gioi/tinh-thanh/:code/quan-huyen', async (req, res) => {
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
app.get('/api/dia-gioi/goi-y', async (req, res) => {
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
app.get('/api/map/reverse-geocode', async (req, res) => {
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
app.get('/api/map/dinh-vi-co-so', async (req, res) => {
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

app.get('/api/map/tim-benh-vien', async (req, res) => {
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
app.get('/api/opendata/benh-vien-tphcm', async (req, res) => {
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

        // Bỏ qua các tên rút gọn quá chung chung chỉ là tên quận (VD "quan 5", "thu duc", "go vap") trừ khi có chữ "benh vien" đi kèm
        const isJustDistrictName = (v) => DANH_SACH_QUAN_TPHCM.some(q =>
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

    // 2. Phát hiện Quận/Huyện trong phần còn lại của câu hỏi (nếu câu hỏi chỉ nói "Bệnh viện Hoàn Mỹ Thủ Đức" thì "Thủ Đức" thuộc tên BV, không tách nhầm thành vị trí riêng trừ khi có cụm "đang ở Thủ Đức" / "tôi ở Thủ Đức")
    const normWithoutHospital = matchedPhrase
        ? norm.replace(new RegExp(`(?:benh vien\\s+)?${matchedPhrase.replace(/\s+/g, '\\s+')}`, 'g'), ' ').replace(/\s+/g, ' ').trim()
        : norm;

    let quanPhatHien = '';
    let matchedAlias = '';
    const sorted = [...DANH_SACH_QUAN_TPHCM].sort((a, b) => b.ten.length - a.ten.length);
    for (const q of sorted) {
        for (const al of q.aliases) {
            const re = new RegExp(`(?:^|\\s)${al.replace(/\s+/g, '\\s+')}(?:$|\\s)`);
            if (re.test(normWithoutHospital)) {
                quanPhatHien = q.ten;
                matchedAlias = al;
                break;
            }
        }
        if (quanPhatHien) break;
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

async function xuLyTraCuuQuyenLoiHopNhat({ maDinhDanh, query = '', maBenh = null, maBv = null, customBV = null, khuVuc = '', hinhThuc = '', laCapCuu = false, userLat = null, userLon = null, fromMapSelect = false }) {
    const [hoSoRes, benhRes, bvRes, luatRes, odResult] = await Promise.all([
        maDinhDanh ? pool.query(`SELECT h.*, n.HO_VA_TEN, n.DIA_CHI, n.SDT FROM HO_SO_BHYT h JOIN NGUOI_DAN n ON h.MA_DINH_DANH = n.MA_DINH_DANH WHERE h.MA_DINH_DANH = $1`, [maDinhDanh]) : Promise.resolve({ rows: [] }),
        pool.query(`SELECT * FROM DANH_MUC_BENH_BHYT ORDER BY MA_BENH ASC`),
        pool.query(`SELECT * FROM CO_SO_Y_TE ORDER BY KHOANG_CACH_KM ASC, MA_BV ASC`),
        pool.query(`SELECT * FROM VAN_BAN_LUAT_BHYT ORDER BY SO_TRANG ASC`),
        taiToanBoBenhVienOpenData()
    ]);

    const hoSo = hoSoRes.rows[0] || null;
    const allBenh = benhRes.rows;
    const allBV = bvRes.rows;
    const allLuat = luatRes.rows;
    const openDataHospitals = odResult.hospitals || DATASET_BENH_VIEN_JSON;
    const allKnownHospitals = [...allBV, ...openDataHospitals, ...DATASET_BENH_VIEN_JSON];
    const nowVN = new Date();
    const gioVietNam = layThoiGianVietNam(nowVN).hienThi;
    const normQ = normalizeText(query || '');

    const { benhVienPhatHien, quanPhatHien, coBenhCuThe, tuKhoaBenh } = tachQuanVaBenhTuCauHoi(query, allKnownHospitals);
    const detectedCapCuu = Boolean(laCapCuu) || normQ.includes('cap cuu');
    const detectedHinhThuc = hinhThuc || ((normQ.includes('ngoai tru') || normQ.includes('kham thuong')) ? 'NGOAI_TRU' : 'NOI_TRU');

    const hasUserGPS = userLat !== null && userLon !== null && userLat !== '' && userLon !== '' && Number.isFinite(Number(userLat)) && Number.isFinite(Number(userLon));
    let gpsDistrict = '';
    if (hasUserGPS && !quanPhatHien && !khuVuc) {
        const revInfo = await xacDinhQuanTuToaDo(Number(userLat), Number(userLon));
        gpsDistrict = revInfo.quan || '';
    }

    // Xác định Bệnh viện mục tiêu:
    // 1) Nếu người dùng vừa bấm chọn trên Map -> dùng đúng bệnh viện đó
    // 2) Nếu người dùng gõ tên bệnh viện mới trong ô tra cứu -> ƯU TIÊN TUYỆT ĐỐI bệnh viện trong câu hỏi mới (không bị dính bệnh viện/quận cũ!)
    // 3) Ngược lại dùng bệnh viện đang chọn (nếu có)
    let selectedBV = null;
    if (fromMapSelect && (customBV?.ten_benh_vien || maBv)) {
        selectedBV = customBV?.ten_benh_vien ? customBV : (allKnownHospitals.find(b => b.ma_bv === maBv) || null);
    } else if (benhVienPhatHien) {
        selectedBV = benhVienPhatHien;
    } else if (customBV?.ten_benh_vien && !quanPhatHien) {
        selectedBV = customBV;
    } else if (maBv && !quanPhatHien) {
        selectedBV = allKnownHospitals.find(b => b.ma_bv === maBv) || null;
    }

    // Xác định Quận/Khu vực áp dụng:
    // - Nếu người dùng hỏi 1 bệnh viện cụ thể (VD: "Bệnh viện Đại học Y Dược" ở Quận 5) và nói "tôi đang ở Thủ Đức":
    //   + Bệnh viện mục tiêu vẫn là BV Đại học Y Dược (Quận 5), được đưa lên đầu!
    //   + Khoảng cách tính từ vị trí người dùng (Thủ Đức hoặc GPS)!
    //   + Danh sách hiển thị gồm BV Đại học Y Dược + các BV tại quận người dùng đang ở (nếu có) hoặc quận của BV đích để dễ so sánh quyền lợi!
    const benhVienMucTieu = (fromMapSelect || Boolean(benhVienPhatHien)) ? selectedBV : null;
    const khuVucNguoiDung = quanPhatHien || gpsDistrict || (khuVuc && khuVuc.trim()) || '';
    const khuVucApDung = benhVienMucTieu
        ? (benhVienMucTieu.khu_vuc || khuVucNguoiDung || 'TP. Hồ Chí Minh')
        : (khuVucNguoiDung
            || (selectedBV?.khu_vuc)
            || (hoSo?.khu_vuc_sinh_song ? hoSo.khu_vuc_sinh_song.split(',')[0].trim() : '')
            || 'Quận Bình Thạnh');

    // Tọa độ mốc tính khoảng cách: ưu tiên GPS thật -> quận người dùng nói đang ở -> quận áp dụng
    const refLat = hasUserGPS
        ? Number(userLat)
        : (TAM_QUAN_TPHCM[khuVucNguoiDung]?.lat || TAM_QUAN_TPHCM[khuVucApDung]?.lat || 10.8037);
    const refLon = hasUserGPS
        ? Number(userLon)
        : (TAM_QUAN_TPHCM[khuVucNguoiDung]?.lon || TAM_QUAN_TPHCM[khuVucApDung]?.lon || 106.6951);

    // Gom danh sách bệnh viện: luôn chứa bệnh viện mục tiêu + bệnh viện cùng quận (nếu người dùng đang ở quận khác thì gom thêm BV đúng tuyến gần quận người dùng để so sánh)
    const extraList = [];
    if (benhVienMucTieu) extraList.push(benhVienMucTieu);
    if (benhVienMucTieu && khuVucNguoiDung && normalizeText(khuVucNguoiDung) !== normalizeText(benhVienMucTieu.khu_vuc || '')) {
        const bvGanNguoiDung = layBenhVienTrongKhuVuc(khuVucNguoiDung, allBV, openDataHospitals, []);
        extraList.push(...bvGanNguoiDung.slice(0, 6));
    }

    const hospitalsInDistrict = layBenhVienTrongKhuVuc(
        khuVucApDung,
        allBV,
        openDataHospitals,
        extraList
    ).map(bv => {
        const dist = (bv.vi_do && bv.kinh_do) ? tinhKhoangCachKm(refLat, refLon, bv.vi_do, bv.kinh_do) : null;
        return {
            ...bv,
            ten_benh_vien: chuanHoaTenCoSoYTe(bv.ten_benh_vien, bv.hinh_thuc_to_chuc || 'Bệnh viện'),
            khoang_cach_km: dist ?? Number(bv.khoang_cach_km ?? 2.5),
            toa_do_chinh_xac: bv.toa_do_chinh_xac !== false && Boolean(bv.vi_do && bv.kinh_do),
            trang_thai_hoat_dong: tinhTrangThaiHoatDongVN(bv, nowVN)
        };
    });

    // Tìm bệnh trong PostgreSQL trước -> nếu người dân chỉ hỏi quyền lợi tại 1 bệnh viện (không nêu bệnh cụ thể) thì trả quyền lợi KCB tổng quát chuẩn theo Luật BHYT!
    let matchedBenhList = [];
    let nguonDuLieu = 'POSTGRESQL';
    const normBenhQ = normalizeText(tuKhoaBenh);

    if (maBenh) {
        const b = allBenh.find(x => x.ma_benh === maBenh);
        if (b) matchedBenhList = [b];
    } else if (!coBenhCuThe && benhVienMucTieu) {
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
    } else if (normBenhQ) {
        const stop = ['toi', 'minh', 'can', 'muon', 'bi', 'di', 'kham', 'benh', 'vien', 'o', 'tai', 'co', 'duoc', 'bhyt', 'chi', 'tra', 'khong', 'bao', 'nhieu', 'tien', 'nhap', 'noi', 'ngoai', 'tru', 'trai', 'dung', 'tuyen'];
        const keywords = normBenhQ.split(' ').filter(w => w.length >= 2 && !stop.includes(w));

        matchedBenhList = allBenh.filter(b => {
            const nb = normalizeText(`${b.ten_benh} ${b.ly_do_quy_dinh || ''}`);
            if (nb.includes(normBenhQ)) return true;
            const meaningful = keywords.filter(w => !['mo', 'phau', 'thuat', 'dieu', 'tri'].includes(w));
            if (meaningful.length > 0) return meaningful.every(k => nb.includes(k));
            return false;
        });

        if (matchedBenhList.length === 0 && keywords.length > 0) {
            nguonDuLieu = 'AI_NGAM';
            const aiBenh = await chatboxRouter.phanTichBenhBangAI(tuKhoaBenh);
            if (aiBenh?.khong_phu_hop_y_te) {
                return {
                    chiDoc: true,
                    khongPhuHopYTe: true,
                    thongBaoKhongPhuHop: aiBenh.thong_bao_khong_phu_hop,
                    nguon: 'FILTERED',
                    openDataOnline: odResult.sourceOnline,
                    gioVietNam,
                    hoSo,
                    khuVucApDung,
                    quanPhatHien,
                    tuKhoaBenh,
                    selectedBV: selectedBV || allBV[0],
                    ketQua: []
                };
            }
            matchedBenhList = [aiBenh];
        } else if (matchedBenhList.length === 0 && normBenhQ) {
            return {
                chiDoc: true,
                khongPhuHopYTe: true,
                thongBaoKhongPhuHop: `Từ ngữ "${tuKhoaBenh}" chưa rõ bệnh lý hoặc không liên quan đến chính sách Y tế & BHYT. Vui lòng nhập tên bệnh, tên bệnh viện hoặc dịch vụ khám chữa bệnh cụ thể.`,
                nguon: 'FILTERED',
                openDataOnline: odResult.sourceOnline,
                gioVietNam,
                hoSo,
                khuVucApDung,
                quanPhatHien,
                tuKhoaBenh,
                selectedBV: selectedBV || allBV[0],
                ketQua: []
            };
        }
    }

    if (matchedBenhList.length === 0) {
        matchedBenhList = allBenh;
    }

    const normDK = normalizeText(hoSo?.noi_dang_ky_kcb || '');
    const normMucTieu = benhVienMucTieu ? normalizeText(benhVienMucTieu.ten_benh_vien) : '';

    const ketQua = matchedBenhList.map(benh => {
        const evaluatedList = hospitalsInDistrict.map(bv => {
            const item = tinhQuyenLoiBHYT({
                hoSo, benh, benhVien: bv,
                hinhThuc: detectedHinhThuc, laCapCuu: detectedCapCuu, laws: allLuat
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
        // 1) Hoạt động bình thường -> 2) ĐÚNG TUYẾN (cùng tuyến) & % BHYT cao nhất -> 3) Gần vị trí hiện tại nhất -> 4) Trái tuyến gần nhất xếp ngay sau
        const uuTienBenhVien = (x) => (x.benhVien.la_benh_vien === false ? 0 : 1);
        evaluatedList.sort((a, b) =>
            ((b.laBenhVienDangHoi ? 1 : 0) - (a.laBenhVienDangHoi ? 1 : 0)) ||
            ((b.benhVien.trang_thai_hoat_dong?.maTrangThai !== 'NGUNG_HOAT_DONG' ? 1 : 0) - (a.benhVien.trang_thai_hoat_dong?.maTrangThai !== 'NGUNG_HOAT_DONG' ? 1 : 0)) ||
            ((b.nhanTuyen === 'Đúng tuyến' ? 1 : 0) - (a.nhanTuyen === 'Đúng tuyến' ? 1 : 0)) ||
            (b.tyLeBHYT - a.tyLeBHYT) ||
            ((b.benhVien.toa_do_chinh_xac ? 1 : 0) - (a.benhVien.toa_do_chinh_xac ? 1 : 0)) ||
            (b.diemChuyenKhoa - a.diemChuyenKhoa) ||
            ((Number(a.benhVien.khoang_cach_km) || 999) - (Number(b.benhVien.khoang_cach_km) || 999)) ||
            (uuTienBenhVien(b) - uuTienBenhVien(a)) ||
            ((b.laNoiDK ? 1 : 0) - (a.laNoiDK ? 1 : 0))
        );

        const focusItem = evaluatedList[0];
        const khuVucHienThi = (benhVienMucTieu && khuVucNguoiDung && normalizeText(khuVucNguoiDung) !== normalizeText(benhVienMucTieu.khu_vuc || ''))
            ? `${benhVienMucTieu.khu_vuc} & so sánh gần ${khuVucNguoiDung}`
            : khuVucApDung;

        return {
            ...focusItem,
            nguon: nguonDuLieu,
            khuVucApDung: khuVucHienThi,
            khuVucNguoiDung,
            danhSachBenhVienXepHang: evaluatedList
        };
    });

    const topBV = benhVienMucTieu || ketQua[0]?.benhVien || selectedBV || allBV[0];

    return {
        chiDoc: true,
        nguon: nguonDuLieu,
        openDataOnline: odResult.sourceOnline,
        gioVietNam,
        hoSo,
        khuVucApDung,
        khuVucNguoiDung,
        quanPhatHien,
        benhVienPhatHien: benhVienMucTieu,
        tuKhoaBenh,
        selectedBV: topBV,
        hinhThuc: detectedHinhThuc,
        laCapCuu: detectedCapCuu,
        ketQua
    };
}

app.get('/api/muc1/danh-muc', async (req, res) => {
    try {
        const { maDinhDanh } = req.query;
        const [benhRes, bvRes, luatRes, hoSoRes] = await Promise.all([
            pool.query(`SELECT * FROM DANH_MUC_BENH_BHYT ORDER BY MA_BENH ASC`),
            pool.query(`SELECT * FROM CO_SO_Y_TE ORDER BY KHOANG_CACH_KM ASC, MA_BV ASC`),
            pool.query(`SELECT * FROM VAN_BAN_LUAT_BHYT ORDER BY SO_TRANG ASC, MA_DIEU_LUAT ASC`),
            maDinhDanh ? pool.query(`SELECT h.*, n.HO_VA_TEN, n.DIA_CHI, n.SDT FROM HO_SO_BHYT h JOIN NGUOI_DAN n ON h.MA_DINH_DANH = n.MA_DINH_DANH WHERE h.MA_DINH_DANH = $1`, [maDinhDanh]) : Promise.resolve({ rows: [] })
        ]);
        const hoSo = hoSoRes.rows[0] || null;
        res.json({ hoSo, quyenLoiVssID: xayDungQuyenLoiVssID(hoSo), benhList: benhRes.rows, benhVienList: bvRes.rows, luatList: luatRes.rows });
    } catch (err) { res.status(500).json({ error: err.message }); }
});

app.post('/api/muc1/de-xuat-quyen-loi', async (req, res) => {
    try {
        const result = await xuLyTraCuuQuyenLoiHopNhat(req.body || {});
        res.json(result);
    } catch (err) { res.status(500).json({ error: err.message }); }
});

// Đồng bộ endpoint /api/tim-kiem-thong-minh (cho trang chủ index.html) dùng chung động cơ hợp nhất!
app.get('/api/tim-kiem-thong-minh', async (req, res) => {
    try {
        const q = (req.query.q || '').trim();
        if (!q) return res.json({ nguon: 'EMPTY', ketQua: [] });
        const result = await xuLyTraCuuQuyenLoiHopNhat({
            maDinhDanh: req.query.maDinhDanh || '079203001234',
            query: q,
            khuVuc: req.query.khuVuc || '',
            hinhThuc: req.query.hinhThuc || 'NOI_TRU'
        });
        res.json(result);
    } catch (err) { res.status(500).json({ error: err.message }); }
});

app.get('/api/tra-cuu-benh', async (req, res) => {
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

// ==========================================
// 4. ĐƠN THƯ, TIẾP CÔNG DÂN, PHẢN HỒI & THỐNG KÊ
// ==========================================
app.get('/api/don-thu', async (req, res) => {
    try {
        const { loai, linhVuc, trangThai, q, maDinhDanh } = req.query;
        let sql = `
            SELECT d.*, n.HO_VA_TEN AS TEN_NGUOI_DAN, c.TEN_CAN_BO,
                   (SELECT ct.NOI_DUNG_XU_LY FROM CHI_TIET_XU_LY_DON_THU ct WHERE ct.MA_DON_THU = d.MA_DON_THU ORDER BY ct.NGAY_VA_GIO DESC, ct.MA_CHI_TIET DESC LIMIT 1) AS GHI_CHU_MOI_NHAT,
                   (SELECT p.MA_PHIEU FROM PHIEU_PHAN_HOI p WHERE p.MA_DON_THU = d.MA_DON_THU ORDER BY p.NGAY_PHAN_HOI DESC LIMIT 1) AS MA_PHIEU_PHAN_HOI,
                   (SELECT p.NOI_DUNG FROM PHIEU_PHAN_HOI p WHERE p.MA_DON_THU = d.MA_DON_THU ORDER BY p.NGAY_PHAN_HOI DESC LIMIT 1) AS NOI_DUNG_PHAN_HOI
            FROM DON_THU d
            LEFT JOIN NGUOI_DAN n ON d.MA_DINH_DANH = n.MA_DINH_DANH
            LEFT JOIN CAN_BO c ON d.MA_CAN_BO = c.MA_CAN_BO
            WHERE 1=1
        `;
        const params = [];
        if (maDinhDanh) { params.push(maDinhDanh); sql += ` AND d.MA_DINH_DANH = $${params.length}`; }
        if (loai) { params.push(loai); sql += ` AND d.LOAI_THU = $${params.length}`; }
        if (linhVuc) { params.push(linhVuc); sql += ` AND d.LINH_VUC = $${params.length}`; }
        if (trangThai) { params.push(trangThai); sql += ` AND d.TRANG_THAI_HIEN_TAI = $${params.length}`; }
        if (q) { params.push(`%${q}%`); sql += ` AND (d.TIEU_DE ILIKE $${params.length} OR d.MA_DON_THU ILIKE $${params.length} OR d.NOI_DUNG ILIKE $${params.length} OR n.HO_VA_TEN ILIKE $${params.length})`; }
        sql += ` ORDER BY d.NGAY_GUI DESC`;
        res.json((await pool.query(sql, params)).rows);
    } catch (err) { res.status(500).json({ error: err.message }); }
});

// Route thống nhất cho cả index.html ({ don, lichSu, phanHoi }) và bhyt.html ({ donThu, lichSuXuLy, phieuPhanHoi })
app.get('/api/don-thu/:id/chi-tiet', async (req, res) => {
    try {
        const { id } = req.params;
        const [donRes, lsRes, phRes] = await Promise.all([
            pool.query(`SELECT d.*, n.HO_VA_TEN AS TEN_NGUOI_DAN, n.SDT, n.DIA_CHI, c.TEN_CAN_BO FROM DON_THU d LEFT JOIN NGUOI_DAN n ON d.MA_DINH_DANH = n.MA_DINH_DANH LEFT JOIN CAN_BO c ON d.MA_CAN_BO = c.MA_CAN_BO WHERE d.MA_DON_THU = $1`, [id]),
            pool.query(`SELECT ct.*, c.TEN_CAN_BO FROM CHI_TIET_XU_LY_DON_THU ct LEFT JOIN CAN_BO c ON ct.MA_CAN_BO = c.MA_CAN_BO WHERE ct.MA_DON_THU = $1 ORDER BY ct.NGAY_VA_GIO ASC, ct.MA_CHI_TIET ASC`, [id]),
            pool.query(`SELECT p.*, c.TEN_CAN_BO FROM PHIEU_PHAN_HOI p LEFT JOIN CAN_BO c ON p.MA_CAN_BO = c.MA_CAN_BO WHERE p.MA_DON_THU = $1 ORDER BY p.NGAY_PHAN_HOI DESC`, [id])
        ]);
        if (donRes.rows.length === 0) return res.status(404).json({ error: 'Không tìm thấy đơn thư' });
        const donThu = donRes.rows[0];
        res.json({
            donThu, lichSuXuLy: lsRes.rows, phieuPhanHoi: phRes.rows,
            don: donThu, lichSu: lsRes.rows, phanHoi: phRes.rows[0] || null
        });
    } catch (err) { res.status(500).json({ error: err.message }); }
});

app.post('/api/don-thu', upload.single('fileDinhKem'), async (req, res) => {
    try {
        const { maDinhDanh, hoVaTen, sdt, diaChi, tieuDe, loaiThu, linhVuc, noiDung, nhanAIGoiY } = req.body;
        const maDonThu = 'DT' + Math.floor(1000 + Math.random() * 9000);
        const hinhAnh = req.file ? `/uploads/${req.file.filename}` : null;
        const loaiChuan = loaiThu || NHOM_QUYEN_LOI_CHUAN[0];
        const tuDongLinhVuc = linhVuc || 'Bảo hiểm Y tế (BHYT)';
        const aiNhan = nhanAIGoiY || loaiChuan;

        await pool.query(`INSERT INTO NGUOI_DAN (MA_DINH_DANH, HO_VA_TEN, SDT, DIA_CHI) VALUES ($1, $2, $3, $4) ON CONFLICT (MA_DINH_DANH) DO NOTHING`, [maDinhDanh, hoVaTen, sdt || '', diaChi || '']);
        await pool.query(`INSERT INTO DON_THU (MA_DON_THU, MA_DINH_DANH, TIEU_DE, LOAI_THU, LINH_VUC, HINH_ANH, NOI_DUNG, NHAN_AI_GOI_Y, DA_KIEM_DUYET_AI) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, FALSE)`, [maDonThu, maDinhDanh, tieuDe, loaiChuan, tuDongLinhVuc, hinhAnh, noiDung, aiNhan]);
        await pool.query(`INSERT INTO CHI_TIET_XU_LY_DON_THU (MA_DON_THU, TRANG_THAI, NOI_DUNG_XU_LY) VALUES ($1, 'Chờ tiếp nhận', $2)`, [maDonThu, `Tiếp nhận hồ sơ mới. Nhãn phân loại: "${aiNhan}".`]);
        res.json({ success: true, maDonThu });
    } catch (err) { res.status(500).json({ error: err.message }); }
});

app.patch('/api/don-thu/:id/kiem-duyet-ai', async (req, res) => {
    try {
        const { loaiThuMoi, maCanBo, ghiChu } = req.body;
        await pool.query(`UPDATE DON_THU SET LOAI_THU = $1, DA_KIEM_DUYET_AI = TRUE WHERE MA_DON_THU = $2`, [loaiThuMoi, req.params.id]);
        await pool.query(`INSERT INTO CHI_TIET_XU_LY_DON_THU (MA_DON_THU, MA_CAN_BO, TRANG_THAI, NOI_DUNG_XU_LY) VALUES ($1, $2, 'Đã kiểm duyệt phân loại', $3)`, [req.params.id, maCanBo || null, `Cán bộ kiểm duyệt nhãn AI -> "${loaiThuMoi}". ${ghiChu ? 'Ghi chú: ' + ghiChu : ''}`]);
        res.json({ success: true });
    } catch (err) { res.status(500).json({ error: err.message }); }
});

app.post('/api/don-thu/:id/bo-sung-ho-so', async (req, res) => {
    try {
        const { maCanBo, danhSachThieu, ghiChu } = req.body;
        const items = Array.isArray(danhSachThieu) ? danhSachThieu.filter(Boolean) : [];
        const noiDung = `Yêu cầu công dân bổ sung hồ sơ: ${items.length > 0 ? items.join('; ') : 'Chứng từ liên quan'}${ghiChu ? `. Ghi chú: ${ghiChu}` : ''}.`;
        await pool.query(`UPDATE DON_THU SET TRANG_THAI_HIEN_TAI = 'Yêu cầu bổ sung hồ sơ', MA_CAN_BO = COALESCE($1, MA_CAN_BO) WHERE MA_DON_THU = $2`, [maCanBo || null, req.params.id]);
        await pool.query(`INSERT INTO CHI_TIET_XU_LY_DON_THU (MA_DON_THU, MA_CAN_BO, TRANG_THAI, NOI_DUNG_XU_LY) VALUES ($1, $2, 'Yêu cầu bổ sung hồ sơ', $3)`, [req.params.id, maCanBo || null, noiDung]);
        res.json({ success: true });
    } catch (err) { res.status(500).json({ error: err.message }); }
});

app.post('/api/don-thu/:id/tiep-nhan', async (req, res) => {
    try {
        await pool.query(`UPDATE DON_THU SET MA_CAN_BO = $1, TRANG_THAI_HIEN_TAI = 'Đang xử lý', DA_KIEM_DUYET_AI = TRUE WHERE MA_DON_THU = $2`, [req.body.maCanBo, req.params.id]);
        await pool.query(`INSERT INTO CHI_TIET_XU_LY_DON_THU (MA_DON_THU, MA_CAN_BO, TRANG_THAI, NOI_DUNG_XU_LY) VALUES ($1, $2, 'Đang xử lý', 'Đã kiểm duyệt phân loại và phân công cán bộ chuyên trách thụ lý.')`, [req.params.id, req.body.maCanBo]);
        res.json({ success: true });
    } catch (err) { res.status(500).json({ error: err.message }); }
});

app.post('/api/don-thu/:id/tu-choi', async (req, res) => {
    try {
        await pool.query(`UPDATE DON_THU SET TRANG_THAI_HIEN_TAI = 'Từ chối tiếp nhận' WHERE MA_DON_THU = $1`, [req.params.id]);
        await pool.query(`INSERT INTO CHI_TIET_XU_LY_DON_THU (MA_DON_THU, TRANG_THAI, NOI_DUNG_XU_LY) VALUES ($1, 'Từ chối tiếp nhận', $2)`, [req.params.id, 'Lý do từ chối: ' + (req.body.lyDo || '')]);
        res.json({ success: true });
    } catch (err) { res.status(500).json({ error: err.message }); }
});

app.post('/api/don-thu/:id/cap-nhat-tien-do', async (req, res) => {
    try {
        const { maCanBo, trangThai, noiDungXuLy } = req.body;
        await pool.query(`UPDATE DON_THU SET TRANG_THAI_HIEN_TAI = $1 WHERE MA_DON_THU = $2`, [trangThai, req.params.id]);
        await pool.query(`INSERT INTO CHI_TIET_XU_LY_DON_THU (MA_DON_THU, MA_CAN_BO, TRANG_THAI, NOI_DUNG_XU_LY) VALUES ($1, $2, $3, $4)`, [req.params.id, maCanBo || null, trangThai, noiDungXuLy]);
        res.json({ success: true });
    } catch (err) { res.status(500).json({ error: err.message }); }
});

app.post('/api/don-thu/:id/phan-hoi', async (req, res) => {
    try {
        const { maCanBo, tieuDe, noiDung } = req.body;
        const maPhieu = 'PPH' + Math.floor(1000 + Math.random() * 9000);
        await pool.query(`INSERT INTO PHIEU_PHAN_HOI (MA_PHIEU, MA_DON_THU, MA_CAN_BO, TIEU_DE, NOI_DUNG) VALUES ($1, $2, $3, $4, $5)`, [maPhieu, req.params.id, maCanBo || null, tieuDe, noiDung]);
        await pool.query(`UPDATE DON_THU SET TRANG_THAI_HIEN_TAI = 'Đã hoàn thành' WHERE MA_DON_THU = $1`, [req.params.id]);
        await pool.query(`INSERT INTO CHI_TIET_XU_LY_DON_THU (MA_DON_THU, MA_CAN_BO, TRANG_THAI, NOI_DUNG_XU_LY) VALUES ($1, $2, 'Đã hoàn thành', $3)`, [req.params.id, maCanBo || null, `Ban hành Phiếu phản hồi ${maPhieu}: ${noiDung}`]);
        res.json({ success: true, maPhieu });
    } catch (err) { res.status(500).json({ error: err.message }); }
});

app.post('/api/phan-hoi/:maPhieu/danh-gia', async (req, res) => {
    try {
        await pool.query(`UPDATE PHIEU_PHAN_HOI SET DANH_GIA_SAO = $1 WHERE MA_PHIEU = $2`, [req.body.sao, req.params.maPhieu]);
        res.json({ success: true });
    } catch (err) { res.status(500).json({ error: err.message }); }
});

app.get('/api/can-bo', async (req, res) => {
    res.json((await pool.query(`SELECT * FROM CAN_BO ORDER BY MA_CAN_BO ASC`)).rows);
});

app.get('/api/lich-tiep-dan', async (req, res) => {
    try {
        res.json((await pool.query(`SELECT l.*, c.TEN_CAN_BO, c.CHUC_VU FROM LICH_TIEP_DAN l LEFT JOIN CAN_BO c ON l.MA_CAN_BO = c.MA_CAN_BO ORDER BY l.NGAY_TIEP ASC`)).rows);
    } catch (err) { res.status(500).json({ error: err.message }); }
});

app.get('/api/bieu-mau', async (req, res) => {
    const params = req.query.linhVuc ? [req.query.linhVuc] : [];
    const sql = `SELECT * FROM BIEU_MAU_THU_TUC${params.length ? ' WHERE LINH_VUC = $1' : ''}`;
    res.json((await pool.query(sql, params)).rows);
});

app.get('/api/thong-ke', async (req, res) => {
    try {
        const [theoTrangThai, theoLoaiDon, theoLinhVuc] = await Promise.all([
            pool.query(`SELECT COALESCE(TRANG_THAI_HIEN_TAI, 'Chờ tiếp nhận') AS nhan, COUNT(*)::int AS so_luong FROM DON_THU GROUP BY TRANG_THAI_HIEN_TAI`),
            pool.query(`SELECT COALESCE(LOAI_THU, 'Chưa phân loại') AS nhan, COUNT(*)::int AS so_luong FROM DON_THU GROUP BY LOAI_THU`),
            pool.query(`SELECT COALESCE(LINH_VUC, 'Chưa phân loại') AS nhan, COUNT(*)::int AS so_luong FROM DON_THU GROUP BY LINH_VUC`)
        ]);
        res.json({ theoTrangThai: theoTrangThai.rows, theoLoaiDon: theoLoaiDon.rows, theoLinhVuc: theoLinhVuc.rows });
    } catch (err) { res.status(500).json({ error: err.message }); }
});

// ==========================================
// 5. ĐĂNG KÝ / ĐĂNG NHẬP (3 VAI TRÒ)
// ==========================================
app.post('/api/register', async (req, res) => {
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

app.post('/api/login', async (req, res) => {
    try {
        const result = await pool.query(`SELECT MA_TK, TEN_DANG_NHAP, HO_TEN, VAI_TRO, MA_LIEN_KET FROM TAI_KHOAN WHERE TEN_DANG_NHAP = $1 AND MAT_KHAU = $2`, [req.body.tenDangNhap, req.body.matKhau]);
        if (result.rows.length === 0) return res.status(401).json({ success: false, message: 'Sai tài khoản hoặc mật khẩu!' });
        res.json({ success: true, user: result.rows[0] });
    } catch (err) { res.status(500).json({ success: false, message: err.message }); }
});

// ==========================================
// 6. QUẢN TRỊ ADMIN (CRUD TẤT CẢ DANH MỤC)
// ==========================================
app.get('/api/admin/benh-vien', async (req, res) => { res.json((await pool.query(`SELECT * FROM CO_SO_Y_TE ORDER BY MA_BV ASC`)).rows); });
app.post('/api/admin/benh-vien', async (req, res) => {
    try {
        const { ma_bv, ten_benh_vien, khu_vuc, tuyen_kham, ty_le_chi_tra_noi_tru, ty_le_chi_tra_ngoai_tru, khoang_cach_km } = req.body;
        await pool.query(`INSERT INTO CO_SO_Y_TE (MA_BV, TEN_BENH_VIEN, KHU_VUC, TUYEN_KHAM, TY_LE_CHI_TRA_NOI_TRU, TY_LE_CHI_TRA_NGOAI_TRU, KHOANG_CACH_KM) VALUES ($1,$2,$3,$4,$5,$6,$7) ON CONFLICT (MA_BV) DO UPDATE SET TEN_BENH_VIEN=EXCLUDED.TEN_BENH_VIEN, KHU_VUC=EXCLUDED.KHU_VUC, TUYEN_KHAM=EXCLUDED.TUYEN_KHAM, TY_LE_CHI_TRA_NOI_TRU=EXCLUDED.TY_LE_CHI_TRA_NOI_TRU, TY_LE_CHI_TRA_NGOAI_TRU=EXCLUDED.TY_LE_CHI_TRA_NGOAI_TRU, KHOANG_CACH_KM=EXCLUDED.KHOANG_CACH_KM`, [ma_bv, ten_benh_vien, khu_vuc, tuyen_kham, ty_le_chi_tra_noi_tru, ty_le_chi_tra_ngoai_tru, khoang_cach_km]);
        res.json({ success: true });
    } catch (err) { res.status(500).json({ success: false, error: err.message }); }
});
app.delete('/api/admin/benh-vien/:id', async (req, res) => {
    try { await pool.query(`DELETE FROM CO_SO_Y_TE WHERE MA_BV = $1`, [req.params.id]); res.json({ success: true }); }
    catch (err) { res.status(500).json({ success: false, error: err.message }); }
});

app.get('/api/admin/benh', async (req, res) => { res.json((await pool.query(`SELECT * FROM DANH_MUC_BENH_BHYT ORDER BY MA_BENH ASC`)).rows); });
app.post('/api/admin/benh', async (req, res) => {
    try {
        const { ma_benh, ten_benh, duoc_chi_tra, chi_phi_du_kien, ly_do_quy_dinh, dieu_luat_tham_chieu, la_phau_thuat, la_benh_hiem_ngheo, ma_dieu_luat } = req.body;
        await pool.query(`INSERT INTO DANH_MUC_BENH_BHYT (MA_BENH, TEN_BENH, DUOC_CHI_TRA, CHI_PHI_DU_KIEN, LY_DO_QUY_DINH, DIEU_LUAT_THAM_CHIEU, LA_PHAU_THUAT, LA_BENH_HIEM_NGHEO, MA_DIEU_LUAT) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9) ON CONFLICT (MA_BENH) DO UPDATE SET TEN_BENH=EXCLUDED.TEN_BENH, DUOC_CHI_TRA=EXCLUDED.DUOC_CHI_TRA, CHI_PHI_DU_KIEN=EXCLUDED.CHI_PHI_DU_KIEN, LY_DO_QUY_DINH=EXCLUDED.LY_DO_QUY_DINH, DIEU_LUAT_THAM_CHIEU=EXCLUDED.DIEU_LUAT_THAM_CHIEU, LA_PHAU_THUAT=EXCLUDED.LA_PHAU_THUAT, LA_BENH_HIEM_NGHEO=EXCLUDED.LA_BENH_HIEM_NGHEO, MA_DIEU_LUAT=EXCLUDED.MA_DIEU_LUAT`, [ma_benh, ten_benh, Boolean(duoc_chi_tra), Number(chi_phi_du_kien) || 0, ly_do_quy_dinh, dieu_luat_tham_chieu, Boolean(la_phau_thuat), Boolean(la_benh_hiem_ngheo), ma_dieu_luat || null]);
        res.json({ success: true });
    } catch (err) { res.status(500).json({ success: false, error: err.message }); }
});
app.delete('/api/admin/benh/:id', async (req, res) => {
    try { await pool.query(`DELETE FROM DANH_MUC_BENH_BHYT WHERE MA_BENH = $1`, [req.params.id]); res.json({ success: true }); }
    catch (err) { res.status(500).json({ success: false, error: err.message }); }
});

app.get('/api/admin/luat', async (req, res) => { res.json((await pool.query(`SELECT * FROM VAN_BAN_LUAT_BHYT ORDER BY SO_TRANG ASC, MA_DIEU_LUAT ASC`)).rows); });
app.post('/api/admin/luat', async (req, res) => {
    try {
        const { ma_dieu_luat, dieu_khoan, so_trang, tu_khoa, noi_dung_quyen_loi } = req.body;
        await pool.query(`INSERT INTO VAN_BAN_LUAT_BHYT (MA_DIEU_LUAT, DIEU_KHOAN, SO_TRANG, TU_KHOA, NOI_DUNG_QUYEN_LOI) VALUES ($1,$2,$3,$4,$5) ON CONFLICT (MA_DIEU_LUAT) DO UPDATE SET DIEU_KHOAN=EXCLUDED.DIEU_KHOAN, SO_TRANG=EXCLUDED.SO_TRANG, TU_KHOA=EXCLUDED.TU_KHOA, NOI_DUNG_QUYEN_LOI=EXCLUDED.NOI_DUNG_QUYEN_LOI`, [ma_dieu_luat, dieu_khoan, Number(so_trang) || 1, tu_khoa || '', noi_dung_quyen_loi]);
        res.json({ success: true });
    } catch (err) { res.status(500).json({ success: false, error: err.message }); }
});
app.delete('/api/admin/luat/:id', async (req, res) => {
    try { await pool.query(`DELETE FROM VAN_BAN_LUAT_BHYT WHERE MA_DIEU_LUAT = $1`, [req.params.id]); res.json({ success: true }); }
    catch (err) { res.status(500).json({ success: false, error: err.message }); }
});

app.post('/api/admin/can-bo', async (req, res) => {
    try {
        const { ma_can_bo, ten_can_bo, chuc_vu, nhiem_vu, gioi_tinh, tuoi, sdt } = req.body;
        await pool.query(`INSERT INTO CAN_BO (MA_CAN_BO, TEN_CAN_BO, CHUC_VU, NHIEM_VU, GIOI_TINH, TUOI, SDT) VALUES ($1,$2,$3,$4,$5,$6,$7) ON CONFLICT (MA_CAN_BO) DO UPDATE SET TEN_CAN_BO=EXCLUDED.TEN_CAN_BO, CHUC_VU=EXCLUDED.CHUC_VU, NHIEM_VU=EXCLUDED.NHIEM_VU, GIOI_TINH=EXCLUDED.GIOI_TINH, TUOI=EXCLUDED.TUOI, SDT=EXCLUDED.SDT`, [ma_can_bo, ten_can_bo, chuc_vu, nhiem_vu, gioi_tinh, tuoi || null, sdt]);
        res.json({ success: true });
    } catch (err) { res.status(500).json({ success: false, error: err.message }); }
});
app.delete('/api/admin/can-bo/:id', async (req, res) => {
    try { await pool.query(`DELETE FROM CAN_BO WHERE MA_CAN_BO = $1`, [req.params.id]); res.json({ success: true }); }
    catch { res.status(400).json({ success: false, error: 'Không thể xóa vì cán bộ đang gắn với đơn thư hoặc lịch tiếp dân!' }); }
});

app.post('/api/admin/lich-tiep-dan', async (req, res) => {
    try {
        const { ma_lich_tiep, ma_can_bo, ngay_tiep, hinh_thuc, gioi_han_so_phieu, so_phieu_da_nhan } = req.body;
        await pool.query(`INSERT INTO LICH_TIEP_DAN (MA_LICH_TIEP, MA_CAN_BO, NGAY_TIEP, HINH_THUC, GIOI_HAN_SO_PHIEU, SO_PHIEU_DA_NHAN) VALUES ($1,$2,$3,$4,$5,$6) ON CONFLICT (MA_LICH_TIEP) DO UPDATE SET MA_CAN_BO=EXCLUDED.MA_CAN_BO, NGAY_TIEP=EXCLUDED.NGAY_TIEP, HINH_THUC=EXCLUDED.HINH_THUC, GIOI_HAN_SO_PHIEU=EXCLUDED.GIOI_HAN_SO_PHIEU, SO_PHIEU_DA_NHAN=EXCLUDED.SO_PHIEU_DA_NHAN`, [ma_lich_tiep, ma_can_bo, ngay_tiep, hinh_thuc, gioi_han_so_phieu, so_phieu_da_nhan || 0]);
        res.json({ success: true });
    } catch (err) { res.status(500).json({ success: false, error: err.message }); }
});
app.delete('/api/admin/lich-tiep-dan/:id', async (req, res) => {
    try { await pool.query(`DELETE FROM LICH_TIEP_DAN WHERE MA_LICH_TIEP = $1`, [req.params.id]); res.json({ success: true }); }
    catch (err) { res.status(500).json({ success: false, error: err.message }); }
});

app.get('/api/admin/tai-khoan', async (req, res) => { res.json((await pool.query(`SELECT MA_TK, TEN_DANG_NHAP, HO_TEN, VAI_TRO, MA_LIEN_KET FROM TAI_KHOAN ORDER BY MA_TK ASC`)).rows); });
app.delete('/api/admin/tai-khoan/:id', async (req, res) => {
    try { await pool.query(`DELETE FROM TAI_KHOAN WHERE MA_TK = $1`, [req.params.id]); res.json({ success: true }); }
    catch (err) { res.status(500).json({ success: false, error: err.message }); }
});

// === ADMIN: QUẢN LÝ & TẠO TÀI KHOẢN BỘ PHẬN TIẾP NHẬN (TIEP_NHAN) ===
app.get('/api/admin/tai-khoan-tiep-nhan', async (req, res) => {
    try {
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

app.post('/api/admin/tai-khoan-tiep-nhan', async (req, res) => {
    const client = await pool.connect();
    try {
        const { ma_tk, ten_dang_nhap, mat_khau, ho_ten, ma_can_bo, chuc_vu, nhiem_vu, sdt } = req.body || {};
        const username = (ten_dang_nhap || '').trim();
        const fullName = (ho_ten || '').trim();
        if (!username || !fullName) {
            return res.status(400).json({ success: false, error: 'Vui lòng nhập đầy đủ Tên đăng nhập và Họ tên cán bộ tiếp nhận.' });
        }

        await client.query('BEGIN');
        const maCB = (ma_can_bo || '').trim() || ('CB' + Math.floor(100 + Math.random() * 900));

        await client.query(
            `INSERT INTO CAN_BO (MA_CAN_BO, TEN_CAN_BO, CHUC_VU, NHIEM_VU, SDT)
             VALUES ($1, $2, $3, $4, $5)
             ON CONFLICT (MA_CAN_BO) DO UPDATE SET
               TEN_CAN_BO = EXCLUDED.TEN_CAN_BO,
               CHUC_VU = EXCLUDED.CHUC_VU,
               NHIEM_VU = EXCLUDED.NHIEM_VU,
               SDT = EXCLUDED.SDT`,
            [maCB, fullName, (chuc_vu || 'Chuyên viên Bộ phận Tiếp nhận').trim(), (nhiem_vu || 'Tiếp nhận, kiểm duyệt & xử lý hồ sơ đơn thư BHYT').trim(), (sdt || '').trim()]
        );

        let savedTK;
        if (ma_tk) {
            const pass = (mat_khau || '').trim();
            if (pass) {
                savedTK = await client.query(
                    `UPDATE TAI_KHOAN SET TEN_DANG_NHAP = $1, MAT_KHAU = $2, HO_TEN = $3, MA_LIEN_KET = $4, VAI_TRO = 'TIEP_NHAN'
                     WHERE MA_TK = $5 AND VAI_TRO IN ('TIEP_NHAN', 'CAN_BO')
                     RETURNING MA_TK, TEN_DANG_NHAP, HO_TEN, VAI_TRO, MA_LIEN_KET`,
                    [username, pass, fullName, maCB, ma_tk]
                );
            } else {
                savedTK = await client.query(
                    `UPDATE TAI_KHOAN SET TEN_DANG_NHAP = $1, HO_TEN = $2, MA_LIEN_KET = $3, VAI_TRO = 'TIEP_NHAN'
                     WHERE MA_TK = $4 AND VAI_TRO IN ('TIEP_NHAN', 'CAN_BO')
                     RETURNING MA_TK, TEN_DANG_NHAP, HO_TEN, VAI_TRO, MA_LIEN_KET`,
                    [username, fullName, maCB, ma_tk]
                );
            }
        } else {
            const pass = (mat_khau || '123456').trim();
            savedTK = await client.query(
                `INSERT INTO TAI_KHOAN (TEN_DANG_NHAP, MAT_KHAU, HO_TEN, VAI_TRO, MA_LIEN_KET)
                 VALUES ($1, $2, $3, 'TIEP_NHAN', $4)
                 RETURNING MA_TK, TEN_DANG_NHAP, HO_TEN, VAI_TRO, MA_LIEN_KET`,
                [username, pass, fullName, maCB]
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

app.delete('/api/admin/tai-khoan-tiep-nhan/:id', async (req, res) => {
    try {
        const del = await pool.query(`DELETE FROM TAI_KHOAN WHERE MA_TK = $1 AND VAI_TRO IN ('TIEP_NHAN', 'CAN_BO') RETURNING MA_TK`, [req.params.id]);
        if (del.rows.length === 0) return res.status(404).json({ success: false, error: 'Không tìm thấy tài khoản Bộ phận Tiếp nhận.' });
        res.json({ success: true });
    } catch (err) { res.status(500).json({ success: false, error: err.message }); }
});

// === ADMIN: KHÔI PHỤC / ROLLBACK DỮ LIỆU XỬ LÝ HỒ SƠ ĐƠN THƯ KHI TIẾP NHẬN THAO TÁC NHẦM ===
app.get('/api/admin/don-thu-rollback', async (req, res) => {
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

app.post('/api/admin/don-thu/:id/rollback', async (req, res) => {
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
        if (xoaPhieuPhanHoi || trangThaiCu === 'Đã giải quyết') {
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

app.delete('/api/admin/don-thu/:id', async (req, res) => {
    try {
        await pool.query(`DELETE FROM PHIEU_PHAN_HOI WHERE MA_DON_THU = $1`, [req.params.id]);
        await pool.query(`DELETE FROM DON_THU WHERE MA_DON_THU = $1`, [req.params.id]);
        res.json({ success: true });
    } catch (err) { res.status(500).json({ success: false, error: err.message }); }
});

app.listen(process.env.PORT || 3000, () => {
    console.log(`Server chạy thành công tại: http://localhost:${process.env.PORT || 3000}`);
    // Làm ấm bộ nhớ đệm danh sách bệnh viện từ Cổng Dữ Liệu Mở TP.HCM ngay khi khởi động
    taiToanBoBenhVienOpenData().then(od => {
        if (od.sourceOnline) {
            console.log(`Đã đồng bộ ${od.hospitals.length} bệnh viện/cơ sở y tế từ Cổng dữ liệu mở TP.HCM.`);
        }
    }).catch(() => {});
});
