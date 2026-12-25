#!/usr/bin/env node
/**
 * Script nạp dữ liệu mẫu quy mô lớn (>100 bản ghi/bảng nghiệp vụ chính) chuẩn thực tế TP.HCM
 * và tối ưu Index cho PostgreSQL (httt_donthu_bhyt).
 *
 * Đặc điểm:
 * - An toàn chạy lại nhiều lần (Idempotent: ON CONFLICT DO NOTHING / kiểm tra tồn tại).
 * - KHÔNG xóa, KHÔNG ghi đè các tài khoản & dữ liệu demo đang có (Lê Minh Tuấn, admin, tiepnhan1, chuyenmon1..3, BV01..04, B01..07, DT4361).
 * - Tận dụng dữ liệu cơ sở y tế thật từ Sở Y tế TP.HCM (data/benh_vien_tphcm.json & data/opendata_hospitals_cache.json).
 *
 * Chạy: node scripts/seed_100plus.js
 */

const fs = require('fs');
const path = require('path');
const projectRoot = path.resolve(__dirname, '..');
require(path.join(projectRoot, 'node_modules/dotenv')).config({ path: path.join(projectRoot, '.env') });

const {
    pool,
    NHOM_QUYEN_LOI_CHUAN,
    normalizeText,
    xacDinhCapChuyenMon2025,
    mapMaQuyenLoiSangMucHuong,
    damBaoBangLichSuTraCuu
} = require(path.join(projectRoot, 'db'));

const { TAM_QUAN_TPHCM, chuanHoaQuanTuDiaChi } = require(path.join(projectRoot, 'opendata_tphcm'));

// =========================================================================
// 1. NÂNG CẤP SCHEMA AN TOÀN (ADD COLUMN IF NOT EXISTS / CREATE TABLE IF NOT EXISTS)
// =========================================================================
async function nangCapSchemaAnToan(client) {
    console.log('1) Kiểm tra & bổ sung cột/bảng phục vụ lọc Bản đồ, AI RAG & che giấu PII...');

    // Bảng CO_SO_Y_TE
    await client.query(`
        ALTER TABLE CO_SO_Y_TE
            ADD COLUMN IF NOT EXISTS cap_chuyen_mon VARCHAR(30),
            ADD COLUMN IF NOT EXISTS cong_lap BOOLEAN DEFAULT TRUE,
            ADD COLUMN IF NOT EXISTS co_kham_thu7 BOOLEAN DEFAULT FALSE,
            ADD COLUMN IF NOT EXISTS co_cap_cuu_247 BOOLEAN DEFAULT TRUE,
            ADD COLUMN IF NOT EXISTS chuyen_khoa TEXT[] DEFAULT ARRAY['Đa khoa']::TEXT[],
            ADD COLUMN IF NOT EXISTS quan_huyen VARCHAR(100),
            ADD COLUMN IF NOT EXISTS lat NUMERIC(10, 6),
            ADD COLUMN IF NOT EXISTS lng NUMERIC(10, 6)
    `);

    // Bảng DANH_MUC_BENH_BHYT
    await client.query(`
        ALTER TABLE DANH_MUC_BENH_BHYT
            ADD COLUMN IF NOT EXISTS nhom_benh VARCHAR(80)
    `);

    // Bảng QUY_DINH_BHYT (Kho tri thức & quy định phục vụ AI RAG)
    await client.query(`
        CREATE TABLE IF NOT EXISTS QUY_DINH_BHYT (
            id SERIAL PRIMARY KEY,
            ma_quy_dinh VARCHAR(40) UNIQUE NOT NULL,
            ma_dieu_luat VARCHAR(50) NOT NULL,
            tieu_de VARCHAR(220) NOT NULL,
            nhom_chu_de VARCHAR(80) NOT NULL,
            tu_khoa TEXT,
            noi_dung_chi_tiet TEXT NOT NULL,
            trich_dan_nguon VARCHAR(180) NOT NULL,
            created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
        )
    `);

    // Bảng CHAT_HISTORY (Hỗ trợ lưu nội dung đã che giấu PII)
    await client.query(`
        CREATE TABLE IF NOT EXISTS CHAT_HISTORY (
            id SERIAL PRIMARY KEY,
            session_id VARCHAR(64),
            ma_dinh_danh_masked VARCHAR(30),
            vai_tro VARCHAR(20) NOT NULL,
            noi_dung_masked TEXT NOT NULL,
            da_che_pii BOOLEAN NOT NULL DEFAULT TRUE,
            ma_dieu_luat_tham_chieu VARCHAR(60),
            do_tin_cay_ai INT,
            created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
        )
    `);
    await client.query(`
        ALTER TABLE CHAT_HISTORY
            ADD COLUMN IF NOT EXISTS ma_dinh_danh_masked VARCHAR(30),
            ADD COLUMN IF NOT EXISTS noi_dung_masked TEXT,
            ADD COLUMN IF NOT EXISTS da_che_pii BOOLEAN DEFAULT TRUE
    `);

    // Bảng LICH_SU_TRA_CUU_BHYT (đã có trong db.js)
    await damBaoBangLichSuTraCuu();
}

// =========================================================================
// 2. DỮ LIỆU CƠ SỞ Y TẾ TP.HCM (>= 120 CƠ SỞ PHỦ 22 QUẬN/HUYỆN & TP. THỦ ĐỨC)
// =========================================================================
function xacDinhThongTinCoSo(bv) {
    const ten = String(bv.ten_benh_vien || '').trim();
    const norm = normalizeText(ten);
    const tuyen = String(bv.tuyen_kham || 'Tuyến Quận/Huyện').trim();
    const capObj = xacDinhCapChuyenMon2025({ ten_benh_vien: ten, tuyen_kham: tuyen, hinh_thuc_to_chuc: bv.hinh_thuc_to_chuc || '' });

    let capChuyenMon = 'Cơ bản';
    if (norm.includes('tram y te') || norm.includes('phong kham')) capChuyenMon = 'Ban đầu';
    else if (capObj.laCapChuyenSau) capChuyenMon = 'Chuyên sâu';
    else if (capObj.laCapBanDau) capChuyenMon = 'Ban đầu';

    const laTuNhan = /\b(fv|vinmec|tam anh|hoan my|gia an 115|quoc te|international|xuyen a|van hanh|an sinh|trieu an|nam sai gon|minh anh|hong duc|sai gon ito|mat sai gon|mat viet nga|viet phap|tri duc|tam duc|thao dien|hanh phuc|phuong nam|my duc|tnhh|co phan|tu nhan|phap viet|city|aih|cih|sih|hung vuong gia lai|da khoa sai gon ito|phong kham da khoa quoc te|phong kham da khoa)\b/.test(norm)
        && !norm.includes('trung tam y te') && !norm.includes('tram y te');
    const congLap = !laTuNhan;

    const laTramYTe = norm.includes('tram y te');
    const laPhongKham = norm.includes('phong kham');
    const coCapCuu247 = !laTramYTe && !laPhongKham;
    const coKhamThu7 = laTuNhan
        || capChuyenMon === 'Chuyên sâu'
        || /\b(cho ray|dai hoc y duoc|115|gia dinh|tu du|hung vuong|nhi dong|binh dan|ung buou|mat tp|da lieu|tai mui hong|thu duc|binh thanh|go vap|tan binh|tan phu|quan 1|quan 7|quan 4|quan 11|le van thinh)\b/.test(norm);

    const ck = [];
    if (norm.includes('tu du') || norm.includes('hung vuong') || norm.includes('phu san') || norm.includes('my duc') || norm.includes('hanh phuc') || norm.includes('phuong nam')) {
        ck.push('Sản phụ khoa', 'Khám thai', 'Sơ sinh', 'Cấp cứu sản');
    } else if (norm.includes('nhi dong')) {
        ck.push('Nhi tổng quát', 'Hồi sức Nhi', 'Ngoại Nhi', 'Tiêm chủng');
    } else if (norm.includes('ung buou')) {
        ck.push('Ung bướu', 'Hóa trị', 'Xạ trị', 'Phẫu thuật ung thư');
    } else if (norm.includes('mat') && !norm.includes('rang ham mat')) {
        ck.push('Nhãn khoa', 'Phẫu thuật Phaco', 'Đáy mắt', 'Khúc xạ');
    } else if (norm.includes('rang ham mat')) {
        ck.push('Răng Hàm Mặt', 'Phẫu thuật hàm mặt', 'Nha chu');
    } else if (norm.includes('tai mui hong')) {
        ck.push('Tai Mũi Họng', 'Nội soi TMH', 'Phẫu thuật đầu cổ');
    } else if (norm.includes('da lieu')) {
        ck.push('Da liễu', 'Bệnh lý miễn dịch da', 'Laser điều trị');
    } else if (norm.includes('chan thuong chinh hinh') || norm.includes('ito')) {
        ck.push('Chấn thương chỉnh hình', 'Cột sống', 'Nội soi khớp', 'Phục hồi chức năng');
    } else if (norm.includes('tim') || norm.includes('tam duc')) {
        ck.push('Tim mạch', 'Can thiệp mạch vành', 'Phẫu thuật tim', 'Hồi sức tim mạch');
    } else if (norm.includes('pham ngoc thach')) {
        ck.push('Hô hấp', 'Lao & Bệnh phổi', 'Lao đa kháng', 'Nội soi phế quản');
    } else if (norm.includes('nhiet doi')) {
        ck.push('Truyền nhiễm', 'Viêm gan siêu vi', 'Sốt xuất huyết', 'Hồi sức chống độc');
    } else if (norm.includes('tam than')) {
        ck.push('Tâm thần', 'Tâm lý lâm sàng', 'Rối loạn giấc ngủ');
    } else if (norm.includes('binh dan')) {
        ck.push('Ngoại tổng quát', 'Tiết niệu - Nam khoa', 'Phẫu thuật Robot', 'Gan mật tụy');
    } else if (norm.includes('y hoc co truyen')) {
        ck.push('Y học cổ truyền', 'Châm cứu', 'Vật lý trị liệu - PHCN');
    } else if (laTramYTe) {
        ck.push('Khám BHYT ban đầu', 'Quản lý bệnh mạn tính', 'Tiêm chủng mở rộng', 'Chăm sóc sức khỏe cộng đồng');
    } else if (laPhongKham) {
        ck.push('Nội tổng quát', 'Nhi khoa', 'Xét nghiệm', 'Siêu âm - X-quang');
    } else if (capChuyenMon === 'Chuyên sâu') {
        ck.push('Đa khoa chuyên sâu', 'Nội tổng quát', 'Ngoại tổng quát', 'Tim mạch', 'Thần kinh', 'Hồi sức cấp cứu 24/7');
    } else {
        ck.push('Nội tổng quát', 'Ngoại tổng quát', 'Sản phụ khoa', 'Nhi khoa', 'Chẩn đoán hình ảnh', 'Cấp cứu 24/7');
    }

    const quanHuyen = chuanHoaQuanTuDiaChi(bv.khu_vuc || bv.dia_chi || '') || bv.khu_vuc || 'Quận 1';
    const tam = TAM_QUAN_TPHCM[quanHuyen] || { lat: 10.7769, lon: 106.7009 };
    let lat = Number(bv.vi_do ?? bv.lat);
    let lng = Number(bv.kinh_do ?? bv.lng);
    if (!Number.isFinite(lat) || lat < 10.35 || lat > 11.16) lat = Number((tam.lat + ((norm.length % 7) - 3) * 0.0025).toFixed(6));
    if (!Number.isFinite(lng) || lng < 106.35 || lng > 107.02) lng = Number((tam.lon + ((norm.length % 5) - 2) * 0.0025).toFixed(6));

    const tyLeNoi = Number.isFinite(Number(bv.ty_le_chi_tra_noi_tru))
        ? Number(bv.ty_le_chi_tra_noi_tru)
        : (tuyen.includes('Trung ương') ? 40 : 100);
    const tyLeNgoai = Number.isFinite(Number(bv.ty_le_chi_tra_ngoai_tru))
        ? Number(bv.ty_le_chi_tra_ngoai_tru)
        : (capChuyenMon === 'Chuyên sâu' ? 0 : 100);

    return {
        ten_benh_vien: ten.slice(0, 150),
        khu_vuc: quanHuyen.slice(0, 100),
        quan_huyen: quanHuyen.slice(0, 100),
        tuyen_kham: tuyen.slice(0, 50),
        ty_le_chi_tra_noi_tru: tyLeNoi,
        ty_le_chi_tra_ngoai_tru: tyLeNgoai,
        khoang_cach_km: Number((Number(bv.khoang_cach_km) || (1.2 + (norm.length % 15) * 0.7)).toFixed(1)),
        vi_do: Number(lat.toFixed(6)),
        kinh_do: Number(lng.toFixed(6)),
        lat: Number(lat.toFixed(6)),
        lng: Number(lng.toFixed(6)),
        dia_chi: String(bv.dia_chi || `${quanHuyen}, Thành phố Hồ Chí Minh`).slice(0, 255),
        cap_chuyen_mon: capChuyenMon,
        cong_lap: congLap,
        co_kham_thu7: coKhamThu7,
        co_cap_cuu_247: coCapCuu247,
        chuyen_khoa: ck
    };
}

const TRAM_Y_TE_22_QUAN = [
    ['Quận 1', 'Trạm Y tế Phường Bến Nghé', '62 Hai Bà Trưng, Phường Bến Nghé, Quận 1, TP.HCM', 10.7779, 106.7042],
    ['Quận 3', 'Trạm Y tế Phường Võ Thị Sáu', '214 Pasteur, Phường Võ Thị Sáu, Quận 3, TP.HCM', 10.7852, 106.6897],
    ['Quận 4', 'Trạm Y tế Phường 13 Quận 4', '46 Lê Văn Linh, Phường 13, Quận 4, TP.HCM', 10.7644, 106.7061],
    ['Quận 5', 'Trạm Y tế Phường 11 Quận 5', '128 Hải Thượng Lãn Ông, Phường 11, Quận 5, TP.HCM', 10.7524, 106.6623],
    ['Quận 6', 'Trạm Y tế Phường 10 Quận 6', '285 Lý Chiêu Hoàng, Phường 10, Quận 6, TP.HCM', 10.7429, 106.6285],
    ['Quận 7', 'Trạm Y tế Phường Tân Phong', '42 Nguyễn Văn Linh, Phường Tân Phong, Quận 7, TP.HCM', 10.7318, 106.7047],
    ['Quận 8', 'Trạm Y tế Phường 5 Quận 8', '185 Tạ Quang Bửu, Phường 5, Quận 8, TP.HCM', 10.7376, 106.6675],
    ['Quận 10', 'Trạm Y tế Phường 12 Quận 10', '403 Sư Vạn Hạnh, Phường 12, Quận 10, TP.HCM', 10.7731, 106.6696],
    ['Quận 11', 'Trạm Y tế Phường 8 Quận 11', '120 Bình Thới, Phường 8, Quận 11, TP.HCM', 10.7654, 106.6479],
    ['Quận 12', 'Trạm Y tế Phường Tân Chánh Hiệp', '88 Tô Ký, Phường Tân Chánh Hiệp, Quận 12, TP.HCM', 10.8588, 106.6251],
    ['Quận Bình Thạnh', 'Trạm Y tế Phường 14 Quận Bình Thạnh', '156 Nơ Trang Long, Phường 14, Quận Bình Thạnh, TP.HCM', 10.8058, 106.6967],
    ['Quận Bình Tân', 'Trạm Y tế Phường Bình Trị Đông B', '64 Đường số 7, Phường Bình Trị Đông B, Quận Bình Tân, TP.HCM', 10.7548, 106.6122],
    ['Quận Gò Vấp', 'Trạm Y tế Phường 10 Quận Gò Vấp', '312 Quang Trung, Phường 10, Quận Gò Vấp, TP.HCM', 10.8312, 106.6672],
    ['Quận Phú Nhuận', 'Trạm Y tế Phường 9 Quận Phú Nhuận', '78 Hoàng Văn Thụ, Phường 9, Quận Phú Nhuận, TP.HCM', 10.7995, 106.6782],
    ['Quận Tân Bình', 'Trạm Y tế Phường 4 Quận Tân Bình', '192 Cộng Hòa, Phường 4, Quận Tân Bình, TP.HCM', 10.8007, 106.6579],
    ['Quận Tân Phú', 'Trạm Y tế Phường Tân Sơn Nhì', '145 Tân Sơn Nhì, Phường Tân Sơn Nhì, Quận Tân Phú, TP.HCM', 10.7992, 106.6311],
    ['Thành phố Thủ Đức', 'Trạm Y tế Phường Linh Trung', '18 Hoàng Diệu 2, Phường Linh Trung, TP. Thủ Đức, TP.HCM', 10.8551, 106.7689],
    ['Huyện Bình Chánh', 'Trạm Y tế Thị trấn Tân Túc', '24 Nguyễn Hữu Trí, Thị trấn Tân Túc, Huyện Bình Chánh, TP.HCM', 10.6928, 106.5912],
    ['Huyện Cần Giờ', 'Trạm Y tế Thị trấn Cần Thạnh', '12 Duyên Hải, Thị trấn Cần Thạnh, Huyện Cần Giờ, TP.HCM', 10.4119, 106.9612],
    ['Huyện Củ Chi', 'Trạm Y tế Thị trấn Củ Chi', '45 Quốc lộ 22, Thị trấn Củ Chi, Huyện Củ Chi, TP.HCM', 10.9718, 106.4945],
    ['Huyện Hóc Môn', 'Trạm Y tế Thị trấn Hóc Môn', '36 Lý Thường Kiệt, Thị trấn Hóc Môn, Huyện Hóc Môn, TP.HCM', 10.8881, 106.5955],
    ['Huyện Nhà Bè', 'Trạm Y tế Thị trấn Nhà Bè', '128 Huỳnh Tấn Phát, Thị trấn Nhà Bè, Huyện Nhà Bè, TP.HCM', 10.6952, 106.7438]
];

async function napCoSoYTe(client) {
    console.log('2) Nạp dữ liệu Cơ sở y tế TP.HCM (>= 120 bản ghi phủ 22 quận/huyện & TP. Thủ Đức)...');

    // Backfill các cột mới cho những cơ sở đã có sẵn (BV01..BV04)
    const existingRes = await client.query(`SELECT * FROM CO_SO_Y_TE`);
    const existingNames = new Set();
    for (const row of existingRes.rows) {
        existingNames.add(normalizeText(row.ten_benh_vien));
        const info = xacDinhThongTinCoSo(row);
        await client.query(
            `UPDATE CO_SO_Y_TE
             SET cap_chuyen_mon = COALESCE(cap_chuyen_mon, $1),
                 cong_lap = COALESCE(cong_lap, $2),
                 co_kham_thu7 = COALESCE(co_kham_thu7, $3),
                 co_cap_cuu_247 = COALESCE(co_cap_cuu_247, $4),
                 chuyen_khoa = COALESCE(chuyen_khoa, $5),
                 quan_huyen = COALESCE(quan_huyen, $6),
                 lat = COALESCE(lat, $7),
                 lng = COALESCE(lng, $8),
                 vi_do = COALESCE(vi_do, $7),
                 kinh_do = COALESCE(kinh_do, $8)
             WHERE MA_BV = $9`,
            [info.cap_chuyen_mon, info.cong_lap, info.co_kham_thu7, info.co_cap_cuu_247, info.chuyen_khoa, info.quan_huyen, info.lat, info.lng, row.ma_bv]
        );
    }

    const baseJson = JSON.parse(fs.readFileSync(path.join(projectRoot, 'data/benh_vien_tphcm.json'), 'utf8'));
    const cacheJson = JSON.parse(fs.readFileSync(path.join(projectRoot, 'data/opendata_hospitals_cache.json'), 'utf8'));
    const cacheList = Array.isArray(cacheJson) ? cacheJson : (cacheJson.hospitals || []);

    const candidates = [];
    const seen = new Set(existingNames);
    const pushIfNew = (item) => {
        const key = normalizeText(item.ten_benh_vien);
        if (!key || seen.has(key)) return false;
        seen.add(key);
        candidates.push(item);
        return true;
    };

    // Ưu tiên 1: Toàn bộ 78 bệnh viện trọng điểm trong benh_vien_tphcm.json
    for (const h of baseJson) pushIfNew(h);

    // Ưu tiên 2: 22 Trạm Y tế phường/xã (Cấp Ban đầu) phủ đủ 22 quận/huyện & TP. Thủ Đức
    for (const [quan, ten, diaChi, lat, lng] of TRAM_Y_TE_22_QUAN) {
        pushIfNew({
            ten_benh_vien: ten,
            khu_vuc: quan,
            dia_chi: diaChi,
            tuyen_kham: 'Tuyến Xã/Phường',
            ty_le_chi_tra_noi_tru: 100,
            ty_le_chi_tra_ngoai_tru: 100,
            vi_do: lat,
            kinh_do: lng,
            hinh_thuc_to_chuc: 'Trạm Y tế'
        });
    }

    // Ưu tiên 3: Lấy thêm cơ sở từ OpenData TP.HCM (phủ đều các quận/huyện, chọn bệnh viện & PKĐK có giấy phép) để đạt >= 145 cơ sở
    const byDistrict = {};
    for (const h of cacheList) {
        const q = chuanHoaQuanTuDiaChi(h.khu_vuc || h.dia_chi || '') || h.khu_vuc || 'Quận 1';
        if (!byDistrict[q]) byDistrict[q] = [];
        byDistrict[q].push(h);
    }
    const districtNames = Object.keys(byDistrict).sort();
    let round = 0;
    while (candidates.length + existingRes.rows.length < 145 && round < 10) {
        let added = 0;
        for (const q of districtNames) {
            const list = byDistrict[q];
            for (const h of list) {
                if (candidates.length + existingRes.rows.length >= 145) break;
                if (pushIfNew(h)) {
                    added++;
                    break;
                }
            }
        }
        if (added === 0) break;
        round++;
    }

    let inserted = 0;
    for (let i = 0; i < candidates.length; i++) {
        const info = xacDinhThongTinCoSo(candidates[i]);
        const maBv = `HCM_CS_${String(i + 1).padStart(3, '0')}`;
        const res = await client.query(
            `INSERT INTO CO_SO_Y_TE (
                MA_BV, TEN_BENH_VIEN, KHU_VUC, TUYEN_KHAM,
                TY_LE_CHI_TRA_NOI_TRU, TY_LE_CHI_TRA_NGOAI_TRU,
                KHOANG_CACH_KM, VI_DO, KINH_DO, DIA_CHI,
                cap_chuyen_mon, cong_lap, co_kham_thu7, co_cap_cuu_247, chuyen_khoa, quan_huyen, lat, lng
             ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18)
             ON CONFLICT (MA_BV) DO NOTHING`,
            [
                maBv, info.ten_benh_vien, info.khu_vuc, info.tuyen_kham,
                info.ty_le_chi_tra_noi_tru, info.ty_le_chi_tra_ngoai_tru,
                info.khoang_cach_km, info.vi_do, info.kinh_do, info.dia_chi,
                info.cap_chuyen_mon, info.cong_lap, info.co_kham_thu7, info.co_cap_cuu_247,
                info.chuyen_khoa, info.quan_huyen, info.lat, info.lng
            ]
        );
        inserted += res.rowCount;
    }
    console.log(`   -> Đã chèn thêm ${inserted} cơ sở y tế mới.`);
}

// =========================================================================
// 3. DANH MỤC BỆNH & DỊCH VỤ BHYT (>= 125 BẢN GHI THỰC TẾ)
// =========================================================================
const DANH_MUC_BENH_SEED = [
    // --- A. NGOẠI TRÚ & BỆNH MẠN TÍNH (32 bệnh) ---
    ['B08', 'Tăng huyết áp vô căn (Điều trị ngoại trú định kỳ)', 'Ngoại trú & Mạn tính', true, 480000, false, false, 'LUAT_21', 'Điều 21 & 22 Luật BHYT', 'BHYT chi trả công khám, xét nghiệm định kỳ và thuốc hạ áp trong danh mục hàng tháng.'],
    ['B09', 'Đái tháo đường tuýp 2 (Theo dõi HbA1c & thuốc ngoại trú)', 'Ngoại trú & Mạn tính', true, 650000, false, false, 'LUAT_21', 'Điều 21 & 22 Luật BHYT', 'BHYT chi trả xét nghiệm đường huyết, HbA1c và thuốc hạ đường huyết / Insulin trong danh mục.'],
    ['B10', 'Viêm loét dạ dày - tá tràng có nhiễm Hp', 'Ngoại trú & Mạn tính', true, 850000, false, false, 'LUAT_21', 'Điều 21 & 22 Luật BHYT', 'Thuộc phạm vi BHYT chi trả khám, nội soi chẩn đoán, test Hp và phác đồ thuốc diệt Hp.'],
    ['B11', 'Trào ngược dạ dày - thực quản (GERD)', 'Ngoại trú & Mạn tính', true, 520000, false, false, 'LUAT_21', 'Điều 21 & 22 Luật BHYT', 'BHYT chi trả khám tiêu hóa, thuốc ức chế bơm proton và chỉ định nội soi khi cần thiết.'],
    ['B12', 'Viêm phế quản cấp tính (Ngoại trú)', 'Ngoại trú & Mạn tính', true, 420000, false, false, 'LUAT_21', 'Điều 21 & 22 Luật BHYT', 'BHYT thanh toán công khám, X-quang phổi (nếu có chỉ định) và thuốc điều trị trong danh mục.'],
    ['B13', 'Viêm mũi xoang mạn tính (Khám & nội soi TMH)', 'Ngoại trú & Mạn tính', true, 680000, false, false, 'LUAT_21', 'Điều 21 & 22 Luật BHYT', 'BHYT thanh toán khám Tai Mũi Họng, nội soi mũi xoang chẩn đoán và thuốc xịt/uống BHYT.'],
    ['B14', 'Viêm amidan cấp / mạn tính', 'Ngoại trú & Mạn tính', true, 450000, false, false, 'LUAT_21', 'Điều 21 & 22 Luật BHYT', 'BHYT chi trả khám và thuốc kháng sinh, giảm viêm theo phác đồ điều trị chuẩn.'],
    ['B15', 'Viêm khớp dạng thấp (Điều trị ngoại trú)', 'Ngoại trú & Mạn tính', true, 1250000, false, false, 'LUAT_21', 'Điều 21 & 22 Luật BHYT', 'BHYT chi trả xét nghiệm miễn dịch khớp, thuốc DMARDs trong danh mục Bộ Y tế.'],
    ['B16', 'Thoái hóa cột sống thắt lưng / Đau thần kinh tọa', 'Ngoại trú & Mạn tính', true, 920000, false, false, 'LUAT_21', 'Điều 21 & 22 Luật BHYT', 'BHYT chi trả khám cơ xương khớp, chụp X-quang/MRI theo chỉ định, thuốc và vật lý trị liệu.'],
    ['B17', 'Thoái hóa khớp gối giai đoạn 1-3', 'Ngoại trú & Mạn tính', true, 880000, false, false, 'LUAT_21', 'Điều 21 & 22 Luật BHYT', 'BHYT chi trả thuốc giảm đau kháng viêm và phục hồi chức năng trong danh mục.'],
    ['B18', 'Bệnh Gút (Gout) cấp và mạn tính', 'Ngoại trú & Mạn tính', true, 640000, false, false, 'LUAT_21', 'Điều 21 & 22 Luật BHYT', 'BHYT chi trả xét nghiệm acid uric máu, siêu âm khớp và thuốc hạ acid uric trong danh mục.'],
    ['B19', 'Rối loạn tiền đình / Thiểu năng tuần hoàn não', 'Ngoại trú & Mạn tính', true, 590000, false, false, 'LUAT_21', 'Điều 21 & 22 Luật BHYT', 'BHYT chi trả công khám thần kinh, siêu âm Doppler mạch cảnh (nếu chỉ định) và thuốc điều trị.'],
    ['B20', 'Viêm da cơ địa / Mề đay dị ứng mạn tính', 'Ngoại trú & Mạn tính', true, 460000, false, false, 'LUAT_21', 'Điều 21 & 22 Luật BHYT', 'BHYT chi trả khám da liễu và thuốc bôi, thuốc kháng histamin trong danh mục BHYT.'],
    ['B21', 'Viêm kết mạc cấp (Đau mắt đỏ) / Viêm giác mạc', 'Ngoại trú & Mạn tính', true, 390000, false, false, 'LUAT_21', 'Điều 21 & 22 Luật BHYT', 'BHYT chi trả khám mắt bằng sinh hiển vi và thuốc nhỏ mắt điều trị bệnh lý.'],
    ['B22', 'Nhiễm khuẩn đường tiết niệu (Viêm bàng quang)', 'Ngoại trú & Mạn tính', true, 540000, false, false, 'LUAT_21', 'Điều 21 & 22 Luật BHYT', 'BHYT chi trả tổng phân tích nước tiểu, siêu âm hệ niệu và kháng sinh theo phác đồ.'],
    ['B23', 'Sỏi thận / Sỏi niệu quản nhỏ điều trị nội khoa', 'Ngoại trú & Mạn tính', true, 780000, false, false, 'LUAT_21', 'Điều 21 & 22 Luật BHYT', 'BHYT chi trả siêu âm, chụp KUB và thuốc giãn cơ trơn, tống sỏi theo chỉ định.'],
    ['B24', 'Hen phế quản (Quản lý & thuốc dự phòng ngoại trú)', 'Ngoại trú & Mạn tính', true, 760000, false, false, 'LUAT_21', 'Điều 21 & 22 Luật BHYT', 'BHYT chi trả đo chức năng hô hấp và thuốc xịt giãn phế quản, corticoid hít trong danh mục.'],
    ['B25', 'Bệnh phổi tắc nghẽn mạn tính (COPD)', 'Ngoại trú & Mạn tính', true, 1150000, false, false, 'LUAT_21', 'Điều 21 & 22 Luật BHYT', 'BHYT chi trả thuốc hít kiểm soát COPD và theo dõi chức năng phổi định kỳ.'],
    ['B26', 'Rối loạn lipid máu (Mỡ máu cao)', 'Ngoại trú & Mạn tính', true, 490000, false, false, 'LUAT_21', 'Điều 21 & 22 Luật BHYT', 'BHYT thanh toán xét nghiệm bộ mỡ máu và thuốc nhóm Statin trong danh mục BHYT.'],
    ['B27', 'Suy giáp / Cường giáp (Basedow)', 'Ngoại trú & Mạn tính', true, 790000, false, false, 'LUAT_21', 'Điều 21 & 22 Luật BHYT', 'BHYT thanh toán xét nghiệm TSH, FT4, siêu âm tuyến giáp và thuốc nội tiết tuyến giáp.'],
    ['B28', 'Viêm gan siêu vi B mạn tính (Theo dõi tải lượng virus)', 'Ngoại trú & Mạn tính', true, 1850000, false, false, 'LUAT_21', 'Điều 21 & 22 Luật BHYT', 'BHYT thanh toán xét nghiệm men gan, HBV-DNA theo phác đồ và thuốc kháng virus (Tenofovir/Entecavir).'],
    ['B29', 'Viêm gan siêu vi C mạn tính (Phác đồ thuốc kháng virus)', 'Ngoại trú & Mạn tính', true, 4500000, false, false, 'LUAT_21', 'Điều 21 & 22 Luật BHYT', 'Thuốc kháng virus trực tiếp viêm gan C được BHYT thanh toán theo tỷ lệ quy định trong danh mục Bộ Y tế.'],
    ['B30', 'Trĩ nội độ 1-2 / Nứt kẽ hậu môn điều trị nội khoa', 'Ngoại trú & Mạn tính', true, 510000, false, false, 'LUAT_21', 'Điều 21 & 22 Luật BHYT', 'BHYT thanh toán khám hậu môn trực tràng, nội soi trực tràng và thuốc điều trị bệnh lý.'],
    ['B31', 'Thiếu máu thiếu sắt / Suy nhược bệnh lý', 'Ngoại trú & Mạn tính', true, 560000, false, false, 'LUAT_21', 'Điều 21 & 22 Luật BHYT', 'BHYT chi trả xét nghiệm công thức máu, Ferritin và chế phẩm sắt điều trị trong danh mục.'],
    ['B32', 'Đau nửa đầu Migraine / Đau đầu căng cơ bệnh lý', 'Ngoại trú & Mạn tính', true, 620000, false, false, 'LUAT_21', 'Điều 21 & 22 Luật BHYT', 'BHYT chi trả khám chuyên khoa Thần kinh và thuốc dự phòng/cắt cơn trong danh mục.'],
    ['B33', 'Viêm tai giữa cấp / mạn tính', 'Ngoại trú & Mạn tính', true, 480000, false, false, 'LUAT_21', 'Điều 21 & 22 Luật BHYT', 'BHYT thanh toán nội soi tai, làm thuốc tai và kháng sinh điều trị theo chỉ định.'],
    ['B34', 'Hội chứng ống cổ tay / Viêm gân cơ', 'Ngoại trú & Mạn tính', true, 740000, false, false, 'LUAT_21', 'Điều 21 & 22 Luật BHYT', 'BHYT thanh toán đo điện cơ EMG, vật lý trị liệu và thuốc điều trị trong danh mục.'],
    ['B35', 'Zona thần kinh (Giời leo) & đau sau Zona', 'Ngoại trú & Mạn tính', true, 580000, false, false, 'LUAT_21', 'Điều 21 & 22 Luật BHYT', 'BHYT thanh toán thuốc kháng virus Acyclovir và thuốc giảm đau thần kinh trong danh mục.'],
    ['B36', 'Viêm đại tràng mạn tính / Hội chứng ruột kích thích', 'Ngoại trú & Mạn tính', true, 790000, false, false, 'LUAT_21', 'Điều 21 & 22 Luật BHYT', 'BHYT chi trả khám tiêu hóa, nội soi đại tràng khi có chỉ định và thuốc điều trị.'],
    ['B37', 'Sâu răng / Viêm tủy răng / Nhổ răng khôn mọc lệch bệnh lý', 'Ngoại trú & Mạn tính', true, 950000, false, false, 'LUAT_21', 'Điều 21 & 22 Luật BHYT', 'Khám chữa bệnh răng hàm mặt bệnh lý (trám răng sâu, điều trị tủy, nhổ răng khôn biến chứng) được BHYT chi trả.'],
    ['B38', 'Rối loạn lo âu / Trầm cảm nhẹ - trung bình (Ngoại trú)', 'Ngoại trú & Mạn tính', true, 650000, false, false, 'LUAT_21', 'Điều 21 & 22 Luật BHYT', 'BHYT chi trả khám chuyên khoa Tâm thần và thuốc hướng thần nằm trong danh mục Bộ Y tế.'],
    ['B39', 'Phục hồi chức năng sau tai biến / chấn thương (Ngoại trú)', 'Ngoại trú & Mạn tính', true, 1100000, false, false, 'LUAT_21', 'Điều 21 & 22 Luật BHYT', 'Điều 21 Luật BHYT bao gồm chi phí phục hồi chức năng theo chỉ định của bác sĩ chuyên khoa.'],

    // --- B. NỘI TRÚ & PHẪU THUẬT (32 bệnh/ca mổ) ---
    ['B40', 'Phẫu thuật nội soi cắt túi mật do sỏi / viêm túi mật', 'Nội trú & Phẫu thuật', true, 16500000, true, false, 'LUAT_21', 'Điều 21 & 22 Luật BHYT', 'BHYT chi trả phẫu thuật nội soi, giường nội trú, gây mê và thuốc trong danh mục; chưa gồm vật tư ngoài danh mục.'],
    ['B41', 'Tán sỏi thận qua da (PCNL) / Nội soi niệu quản ngược dòng', 'Nội trú & Phẫu thuật', true, 18500000, true, false, 'LUAT_21', 'Điều 21 & 22 Luật BHYT', 'BHYT chi trả kỹ thuật tán sỏi laser, đặt sonde JJ trong danh mục Bộ Y tế.'],
    ['B42', 'Phẫu thuật thoát vị bẹn đặt lưới nhân tạo', 'Nội trú & Phẫu thuật', true, 13800000, true, false, 'LUAT_21', 'Điều 21 & 22 Luật BHYT', 'BHYT chi trả ca mổ và lưới nhân tạo thuộc danh mục BHYT (tự trả chênh lệch nếu chọn lưới cao cấp).'],
    ['B43', 'Phẫu thuật đục thủy tinh thể bằng phương pháp Phaco (Mổ mắt cườm khô)', 'Nội trú & Phẫu thuật', true, 11500000, true, false, 'LUAT_21', 'Điều 21 & 22 Luật BHYT', 'BHYT chi trả phẫu thuật Phaco và thủy tinh thể nhân tạo trong mức trần BHYT; tự trả chênh lệch nếu chọn kính đa tiêu cao cấp.'],
    ['B44', 'Phẫu thuật kết hợp xương đùi / xương cẳng chân do gãy xương', 'Nội trú & Phẫu thuật', true, 24000000, true, false, 'LUAT_21', 'Điều 21 & 22 Luật BHYT', 'BHYT chi trả ca mổ, đinh nội tủy / nẹp vít trong danh mục (lưu ý vật tư nhập khẩu vượt trần).'],
    ['B45', 'Phẫu thuật nội soi tái tạo dây chằng chéo trước khớp gối', 'Nội trú & Phẫu thuật', true, 28500000, true, false, 'LUAT_21', 'Điều 21 & 22 Luật BHYT', 'BHYT chi trả phẫu thuật nội soi khớp gối và vật tư cố định trong mức trần quy định.'],
    ['B46', 'Phẫu thuật nội soi mũi xoang (FESS) điều trị polyp/viêm xoang nặng', 'Nội trú & Phẫu thuật', true, 14200000, true, false, 'LUAT_21', 'Điều 21 & 22 Luật BHYT', 'BHYT chi trả phẫu thuật nội soi TMH, thuốc và giường nội trú chuẩn.'],
    ['B47', 'Phẫu thuật cắt Amidan / Nạo VA (Nội trú)', 'Nội trú & Phẫu thuật', true, 9800000, true, false, 'LUAT_21', 'Điều 21 & 22 Luật BHYT', 'BHYT chi trả phẫu thuật cắt amidan có chỉ định (tự trả thêm phần đầu dao Coblator/Plasma ngoài khung nếu chọn).'],
    ['B48', 'Phẫu thuật cắt trĩ độ 3-4 (Milligan-Morgan / Longo)', 'Nội trú & Phẫu thuật', true, 12500000, true, false, 'LUAT_21', 'Điều 21 & 22 Luật BHYT', 'BHYT chi trả phẫu thuật trĩ có chỉ định; lưu ý máy khâu vòng Longo có phần người bệnh cùng chi trả hoặc ngoài khung tùy loại.'],
    ['B49', 'Phẫu thuật cắt bướu giáp / nhân tuyến giáp lành tính', 'Nội trú & Phẫu thuật', true, 15800000, true, false, 'LUAT_21', 'Điều 21 & 22 Luật BHYT', 'BHYT thanh toán phẫu thuật tuyến giáp, xét nghiệm giải phẫu bệnh và nằm viện nội trú.'],
    ['B50', 'Phẫu thuật thoát vị đĩa đệm cột sống thắt lưng / cổ', 'Nội trú & Phẫu thuật', true, 36000000, true, false, 'LUAT_21', 'Điều 21 & 22 Luật BHYT', 'BHYT chi trả phẫu thuật cột sống và nẹp vít/lồng liên thân đốt trong giới hạn mức trần vật tư BHYT.'],
    ['B51', 'Phẫu thuật thay khớp háng toàn phần / bán phần', 'Nội trú & Phẫu thuật', true, 58000000, true, false, 'LUAT_21', 'Điều 21 & 22 Luật BHYT', 'BHYT chi trả phẫu thuật và khớp háng nhân tạo theo mức trần vật tư y tế (45 tháng lương cơ sở/lần).'],
    ['B52', 'Can thiệp mạch vành qua da (Đặt Stent động mạch vành)', 'Nội trú & Phẫu thuật', true, 65000000, true, false, 'LUAT_21', 'Điều 21 & 22 Luật BHYT', 'BHYT chi trả chụp mạch vành và Stent phủ thuốc theo tỷ lệ & mức trần vật tư y tế của Bộ Y tế.'],
    ['B53', 'Cấy máy tạo nhịp tim vĩnh viễn điều trị rối loạn nhịp chậm', 'Nội trú & Phẫu thuật', true, 72000000, true, false, 'LUAT_21', 'Điều 21 & 22 Luật BHYT', 'BHYT chi trả thủ thuật cấy máy và chi phí máy tạo nhịp trong hạn mức trần vật tư y tế.'],
    ['B54', 'Phẫu thuật nội soi bóc u xơ tử cung / cắt tử cung bệnh lý', 'Nội trú & Phẫu thuật', true, 17500000, true, false, 'LUAT_21', 'Điều 21 & 22 Luật BHYT', 'BHYT chi trả phẫu thuật phụ khoa, giường bệnh và thuốc hậu phẫu trong danh mục.'],
    ['B55', 'Phẫu thuật nội soi bóc u nang buồng trứng', 'Nội trú & Phẫu thuật', true, 15200000, true, false, 'LUAT_21', 'Điều 21 & 22 Luật BHYT', 'Thuộc phạm vi chi trả BHYT theo Điều 21 Luật BHYT khi có chỉ định phẫu thuật của bác sĩ.'],
    ['B56', 'Điều trị nội trú viêm phổi cộng đồng mức độ nặng', 'Nội trú & Phẫu thuật', true, 9500000, false, false, 'LUAT_22', 'Điều 21 & 22 Luật BHYT', 'BHYT thanh toán giường nội trú, kháng sinh truyền tĩnh mạch, xét nghiệm và hỗ trợ hô hấp.'],
    ['B57', 'Điều trị nội trú đột quỵ nhồi máu não cấp (Tiêu sợi huyết / Lấy huyết khối)', 'Nội trú & Phẫu thuật', true, 42000000, true, false, 'LUAT_28', 'Điều 21 & 28 Luật BHYT', 'Trường hợp cấp cứu đột quỵ được hưởng đúng tuyến tại bất kỳ cơ sở y tế nào theo Điều 28 Luật BHYT.'],
    ['B58', 'Điều trị nội trú xuất huyết tiêu hóa trên (Nội soi cầm máu)', 'Nội trú & Phẫu thuật', true, 14500000, true, false, 'LUAT_28', 'Điều 21 & 28 Luật BHYT', 'BHYT thanh toán nội soi cầm máu cấp cứu, truyền máu và thuốc ức chế tiết acid tĩnh mạch.'],
    ['B59', 'Điều trị nội trú viêm tụy cấp', 'Nội trú & Phẫu thuật', true, 16000000, false, false, 'LUAT_22', 'Điều 21 & 22 Luật BHYT', 'BHYT thanh toán điều trị hồi sức nội trú, CT bụng và thuốc truyền trong danh mục.'],
    ['B60', 'Điều trị nội trú nhiễm khuẩn huyết / Sốc nhiễm khuẩn (ICU)', 'Nội trú & Phẫu thuật', true, 48000000, false, false, 'LUAT_28', 'Điều 21 & 28 Luật BHYT', 'BHYT thanh toán giường hồi sức tích cực ICU, lọc máu liên tục (CRRT) và kháng sinh mạnh trong danh mục.'],
    ['B61', 'Điều trị nội trú suy tim cấp mất bù', 'Nội trú & Phẫu thuật', true, 13200000, false, false, 'LUAT_22', 'Điều 21 & 22 Luật BHYT', 'BHYT chi trả nằm viện khoa Tim mạch, siêu âm tim, NT-proBNP và thuốc vận mạch/lợi tiểu.'],
    ['B62', 'Điều trị nội trú xơ gan mất bù / cổ trướng', 'Nội trú & Phẫu thuật', true, 15500000, false, false, 'LUAT_22', 'Điều 21 & 22 Luật BHYT', 'BHYT chi trả chọc tháo dịch ổ bụng, Albumin theo chỉ định và thuốc điều trị biến chứng xơ gan.'],
    ['B63', 'Nội soi mật tụy ngược dòng (ERCP) lấy sỏi ống mật chủ', 'Nội trú & Phẫu thuật', true, 19500000, true, false, 'LUAT_21', 'Điều 21 & 22 Luật BHYT', 'BHYT thanh toán kỹ thuật can thiệp ERCP và vật tư trong danh mục Bộ Y tế.'],
    ['B64', 'Phẫu thuật cắt đốt nội soi tăng sinh lành tính tuyến tiền liệt (TURP)', 'Nội trú & Phẫu thuật', true, 17800000, true, false, 'LUAT_21', 'Điều 21 & 22 Luật BHYT', 'BHYT chi trả phẫu thuật nội soi tiết niệu và điều trị nội trú theo quy định.'],
    ['B65', 'Phẫu thuật nội soi khâu chóp xoay khớp vai', 'Nội trú & Phẫu thuật', true, 26000000, true, false, 'LUAT_21', 'Điều 21 & 22 Luật BHYT', 'BHYT chi trả phẫu thuật nội soi và neo chỉ khâu gân trong mức trần vật tư.'],
    ['B66', 'Phẫu thuật cắt màng máu tụ nội sọ do chấn thương sọ não', 'Nội trú & Phẫu thuật', true, 45000000, true, false, 'LUAT_28', 'Điều 21 & 28 Luật BHYT', 'Cấp cứu chấn thương sọ não được hưởng đúng tuyến 100% mức thẻ theo Điều 28 Luật BHYT.'],
    ['B67', 'Điều trị nội trú bỏng nhiệt / bỏng hóa chất độ 2-3', 'Nội trú & Phẫu thuật', true, 22000000, true, false, 'LUAT_28', 'Điều 21 & 28 Luật BHYT', 'BHYT chi trả cắt lọc, ghép da điều trị chức năng và thuốc kháng sinh, dịch truyền.'],
    ['B68', 'Phẫu thuật nối gân gấp / gân duỗi bàn tay do tai nạn', 'Nội trú & Phẫu thuật', true, 14500000, true, false, 'LUAT_28', 'Điều 21 & 28 Luật BHYT', 'BHYT thanh toán vi phẫu nối gân, nối mạch máu và tập phục hồi chức năng sau mổ.'],
    ['B69', 'Điều trị nội trú áp-xe gan / áp-xe phổi', 'Nội trú & Phẫu thuật', true, 13500000, true, false, 'LUAT_22', 'Điều 21 & 22 Luật BHYT', 'BHYT thanh toán chọc hút dẫn lưu dưới hướng dẫn siêu âm và kháng sinh đường tĩnh mạch.'],
    ['B70', 'Phẫu thuật điều trị tăng nhãn áp (Glôcôm / Cườm nước)', 'Nội trú & Phẫu thuật', true, 12800000, true, false, 'LUAT_21', 'Điều 21 & 22 Luật BHYT', 'BHYT chi trả phẫu thuật cắt bè củng giác mạc và thuốc hạ nhãn áp bệnh lý.'],
    ['B71', 'Phẫu thuật nội soi cắt nang thận / tạo hình khúc nối bể thận', 'Nội trú & Phẫu thuật', true, 18900000, true, false, 'LUAT_21', 'Điều 21 & 22 Luật BHYT', 'BHYT thanh toán phẫu thuật nội soi tiết niệu và điều trị nội trú theo mức hưởng thẻ.'],

    // --- C. THAI SẢN & NHI KHOA (15 bệnh/dịch vụ) ---
    ['B72', 'Khám thai định kỳ theo lịch bác sĩ sản khoa', 'Thai sản & Nhi khoa', true, 650000, false, false, 'LUAT_21', 'Điều 21 Luật BHYT', 'Điều 21 Luật BHYT quy định rõ Quỹ BHYT chi trả khám thai định kỳ và các xét nghiệm cần thiết.'],
    ['B73', 'Sinh thường ngả âm đạo có BHYT', 'Thai sản & Nhi khoa', true, 5500000, false, false, 'LUAT_21', 'Điều 21 Luật BHYT', 'BHYT chi trả đỡ đẻ thường, giường tiêu chuẩn và thuốc thiết yếu (chưa gồm phòng VIP/gây tê giảm đau theo yêu cầu).'],
    ['B74', 'Sinh mổ lấy thai có chỉ định y khoa (Nội trú)', 'Thai sản & Nhi khoa', true, 11800000, true, false, 'LUAT_21', 'Điều 21 Luật BHYT', 'BHYT chi trả phẫu thuật mổ lấy thai khi có chỉ định chuyên môn (tự trả chênh lệch nếu đăng ký gói sinh dịch vụ/chọn giờ).'],
    ['B75', 'Điều trị nội trú dọa sảy thai / dọa sinh non', 'Thai sản & Nhi khoa', true, 6200000, false, false, 'LUAT_21', 'Điều 21 & 22 Luật BHYT', 'BHYT thanh toán thuốc giữ thai, siêu âm theo dõi và nằm viện sản khoa.'],
    ['B76', 'Điều trị tiền sản giật / tăng huyết áp thai kỳ', 'Thai sản & Nhi khoa', true, 8900000, false, false, 'LUAT_21', 'Điều 21 & 28 Luật BHYT', 'BHYT chi trả theo dõi sản khoa cấp cứu và điều trị nội trú kiểm soát huyết áp thai kỳ.'],
    ['B77', 'Phẫu thuật nội soi xử trí thai ngoài tử cung', 'Thai sản & Nhi khoa', true, 16200000, true, false, 'LUAT_28', 'Điều 21 & 28 Luật BHYT', 'Thai ngoài tử cung vỡ/dọa vỡ là cấp cứu sản khoa, hưởng đúng tuyến tại mọi cơ sở y tế theo Điều 28.'],
    ['B78', 'Điều trị vàng da sơ sinh bằng chiếu đèn (Trẻ dưới 6 tuổi)', 'Thai sản & Nhi khoa', true, 3200000, false, false, 'LUAT_22', 'Điều 21 & 22 Luật BHYT', 'Trẻ em dưới 6 tuổi được Quỹ BHYT thanh toán 100% chi phí trong phạm vi quy định.'],
    ['B79', 'Điều trị nội trú viêm tiểu phế quản cấp ở trẻ em', 'Thai sản & Nhi khoa', true, 4800000, false, false, 'LUAT_22', 'Điều 21 & 22 Luật BHYT', 'BHYT chi trả khí dung, thở oxy, giường nhi và thuốc điều trị theo phác đồ Nhi khoa.'],
    ['B80', 'Điều trị nội trú bệnh tay chân miệng độ 2b - 3 ở trẻ em', 'Thai sản & Nhi khoa', true, 12500000, false, false, 'LUAT_28', 'Điều 21 & 28 Luật BHYT', 'BHYT chi trả điều trị hồi sức nhi và thuốc Gamma Globulin (IVIG) theo chỉ định phác đồ Bộ Y tế.'],
    ['B81', 'Điều trị nội trú viêm phổi ở trẻ em', 'Thai sản & Nhi khoa', true, 5600000, false, false, 'LUAT_22', 'Điều 21 & 22 Luật BHYT', 'BHYT chi trả nằm viện Nhi, chụp X-quang phổi và kháng sinh điều trị chuẩn.'],
    ['B82', 'Điều trị tiêu chảy cấp mất nước do Rotavirus ở trẻ em', 'Thai sản & Nhi khoa', true, 3900000, false, false, 'LUAT_22', 'Điều 21 & 22 Luật BHYT', 'BHYT thanh toán bù dịch điện giải đường tĩnh mạch và theo dõi nội trú Nhi.'],
    ['B83', 'Điều trị viêm màng não mủ / viêm não trẻ em', 'Thai sản & Nhi khoa', true, 24000000, false, false, 'LUAT_28', 'Điều 21 & 28 Luật BHYT', 'BHYT chi trả chọc dò dịch não tủy, hồi sức cấp cứu nhi và kháng sinh đặc hiệu.'],
    ['B84', 'Siêu âm hình thái thai nhi & xét nghiệm sàng lọc bệnh lý thai kỳ theo chỉ định', 'Thai sản & Nhi khoa', true, 980000, false, false, 'LUAT_21', 'Điều 21 Luật BHYT', 'Các kỹ thuật siêu âm 2D/Doppler và xét nghiệm máu thai kỳ theo chỉ định bác sĩ thuộc phạm vi BHYT.'],
    ['B85', 'Điều trị băng huyết sau sinh / nhiễm khuẩn hậu sản', 'Thai sản & Nhi khoa', true, 14800000, true, false, 'LUAT_28', 'Điều 21 & 28 Luật BHYT', 'Cấp cứu sản khoa được hưởng đúng tuyến 100% mức hưởng thẻ tại mọi bệnh viện.'],
    ['B86', 'Điều trị đái tháo đường thai kỳ (Ngoại trú)', 'Thai sản & Nhi khoa', true, 780000, false, false, 'LUAT_21', 'Điều 21 Luật BHYT', 'BHYT chi trả nghiệm pháp dung nạp đường huyết, khám nội tiết sản và Insulin nếu cần.'],

    // --- D. CẬN LÂM SÀNG & CHẨN ĐOÁN HÌNH ẢNH (14 dịch vụ) ---
    ['B87', 'Chụp X-quang kỹ thuật số (Ngực / Xương khớp) có chỉ định bệnh lý', 'Cận lâm sàng & CĐHA', true, 240000, false, false, 'LUAT_21', 'Điều 21 Luật BHYT', 'BHYT thanh toán chụp X-quang phục vụ chẩn đoán bệnh lý theo chỉ định bác sĩ.'],
    ['B88', 'Siêu âm ổ bụng tổng quát / tuyến giáp có chỉ định bệnh lý', 'Cận lâm sàng & CĐHA', true, 260000, false, false, 'LUAT_21', 'Điều 21 Luật BHYT', 'BHYT chi trả siêu âm chẩn đoán khi người bệnh có triệu chứng hoặc theo dõi bệnh lý.'],
    ['B89', 'Siêu âm Doppler màu tim / mạch máu chi dưới', 'Cận lâm sàng & CĐHA', true, 520000, false, false, 'LUAT_21', 'Điều 21 Luật BHYT', 'BHYT thanh toán siêu âm Doppler tim/mạch máu phục vụ chẩn đoán bệnh tim mạch, suy giãn tĩnh mạch.'],
    ['B90', 'Chụp cắt lớp vi tính CT-Scanner 64-128 dãy có thuốc cản quang', 'Cận lâm sàng & CĐHA', true, 2450000, false, false, 'LUAT_21', 'Điều 21 Luật BHYT', 'BHYT thanh toán chụp CT-Scanner và thuốc cản quang trong danh mục khi có chỉ định chuyên khoa.'],
    ['B91', 'Chụp cộng hưởng từ MRI (Sọ não / Cột sống / Khớp gối)', 'Cận lâm sàng & CĐHA', true, 2850000, false, false, 'LUAT_21', 'Điều 21 Luật BHYT', 'BHYT chi trả chụp MRI chẩn đoán bệnh lý thần kinh, thoát vị đĩa đệm, đứt dây chằng theo chỉ định.'],
    ['B92', 'Nội soi dạ dày - tá tràng chẩn đoán có sinh thiết', 'Cận lâm sàng & CĐHA', true, 1250000, false, false, 'LUAT_21', 'Điều 21 Luật BHYT', 'BHYT chi trả nội soi dạ dày tiêu chuẩn (lưu ý tiền thuốc gây mê nội soi không đau thường tính riêng nếu dịch vụ).'],
    ['B93', 'Nội soi đại - trực tràng chẩn đoán & cắt polyp nhỏ', 'Cận lâm sàng & CĐHA', true, 1950000, true, false, 'LUAT_21', 'Điều 21 Luật BHYT', 'BHYT thanh toán nội soi đại tràng và thủ thuật cắt polyp tiêu hóa khi có chỉ định bệnh lý.'],
    ['B94', 'Điện tâm đồ (ECG) & Holter điện tâm đồ / huyết áp 24 giờ', 'Cận lâm sàng & CĐHA', true, 680000, false, false, 'LUAT_21', 'Điều 21 Luật BHYT', 'BHYT chi trả thăm dò chức năng tim mạch đánh giá rối loạn nhịp và tăng huyết áp.'],
    ['B95', 'Đo điện não đồ (EEG) chẩn đoán động kinh / rối loạn thần kinh', 'Cận lâm sàng & CĐHA', true, 490000, false, false, 'LUAT_21', 'Điều 21 Luật BHYT', 'BHYT chi trả đo điện não đồ theo chỉ định bác sĩ chuyên khoa Thần kinh.'],
    ['B96', 'Xét nghiệm công thức máu, sinh hóa chức năng gan thận (Khi có bệnh lý)', 'Cận lâm sàng & CĐHA', true, 480000, false, false, 'LUAT_21', 'Điều 21 Luật BHYT', 'BHYT thanh toán xét nghiệm máu chẩn đoán và theo dõi điều trị bệnh lý theo chỉ định.'],
    ['B97', 'Đo mật độ xương (DEXA) chẩn đoán loãng xương bệnh lý', 'Cận lâm sàng & CĐHA', true, 460000, false, false, 'LUAT_21', 'Điều 21 Luật BHYT', 'BHYT chi trả đo mật độ xương khi có chỉ định chẩn đoán/theo dõi điều trị loãng xương.'],
    ['B98', 'Đo chức năng hô hấp (Hô hấp ký) chẩn đoán hen / COPD', 'Cận lâm sàng & CĐHA', true, 360000, false, false, 'LUAT_21', 'Điều 21 Luật BHYT', 'BHYT chi trả đo hô hấp ký và test phục hồi phế quản theo chỉ định.'],
    ['B99', 'Sinh thiết kim lõi & Giải phẫu bệnh chẩn đoán khối u', 'Cận lâm sàng & CĐHA', true, 1850000, true, false, 'LUAT_21', 'Điều 21 Luật BHYT', 'BHYT chi trả thủ thuật sinh thiết và xét nghiệm mô bệnh học xác định lành/ác tính.'],
    ['B100', 'Xét nghiệm vi sinh cấy máu / kháng sinh đồ điều trị nhiễm trùng', 'Cận lâm sàng & CĐHA', true, 720000, false, false, 'LUAT_21', 'Điều 21 Luật BHYT', 'BHYT thanh toán xét nghiệm định danh vi khuẩn và kháng sinh đồ phục vụ điều trị.'],

    // --- E. NHÓM 62 BỆNH HIẾM / BỆNH HIỂM NGHÈO (THÔNG TƯ 01/2025/TT-BYT — 24 bệnh) ---
    ['B101', 'Ung thư phổi ác tính (Phẫu thuật / Hóa trị / Xạ trị)', '62 Bệnh hiếm & Hiểm nghèo (TT 01/2025)', true, 52000000, true, true, 'LUAT_22_TRAI_TUYEN', 'Luật 51/2024/QH15 & TT 01/2025/TT-BYT', 'Thuộc danh mục 62 bệnh hiếm/hiểm nghèo: lên thẳng Cấp Chuyên sâu hưởng 100% mức thẻ không cần giấy chuyển viện.'],
    ['B102', 'Ung thư gan nguyên phát (TACE / Đốt sóng cao tần / Phẫu thuật)', '62 Bệnh hiếm & Hiểm nghèo (TT 01/2025)', true, 46000000, true, true, 'LUAT_22_TRAI_TUYEN', 'Luật 51/2024/QH15 & TT 01/2025/TT-BYT', 'Được lên thẳng Cấp Chuyên sâu không cần giấy chuyển viện theo Thông tư 01/2025/TT-BYT.'],
    ['B103', 'Ung thư vú ác tính (Phẫu thuật & Hóa trị bổ trợ)', '62 Bệnh hiếm & Hiểm nghèo (TT 01/2025)', true, 44000000, true, true, 'LUAT_22_TRAI_TUYEN', 'Luật 51/2024/QH15 & TT 01/2025/TT-BYT', 'Thuộc nhóm 62 bệnh hiếm/hiểm nghèo được hưởng trọn mức thẻ tại Cấp Chuyên sâu không cần giấy chuyển tuyến.'],
    ['B104', 'Ung thư đại trực tràng ác tính', '62 Bệnh hiếm & Hiểm nghèo (TT 01/2025)', true, 48000000, true, true, 'LUAT_22_TRAI_TUYEN', 'Luật 51/2024/QH15 & TT 01/2025/TT-BYT', 'Lên thẳng Cấp Chuyên sâu không cần giấy chuyển viện, hưởng 100% mức thẻ theo Luật 51/2024/QH15.'],
    ['B105', 'Ung thư dạ dày ác tính', '62 Bệnh hiếm & Hiểm nghèo (TT 01/2025)', true, 47000000, true, true, 'LUAT_22_TRAI_TUYEN', 'Luật 51/2024/QH15 & TT 01/2025/TT-BYT', 'Thuộc nhóm u ác tính đường tiêu hóa được lên thẳng Cấp Chuyên sâu theo Thông tư 01/2025/TT-BYT.'],
    ['B106', 'Ung thư tuyến giáp ác tính (Phẫu thuật & I-ốt phóng xạ I-131)', '62 Bệnh hiếm & Hiểm nghèo (TT 01/2025)', true, 26000000, true, true, 'LUAT_22_TRAI_TUYEN', 'Luật 51/2024/QH15 & TT 01/2025/TT-BYT', 'BHYT chi trả phẫu thuật và điều trị I-131; lên thẳng tuyến chuyên sâu không cần giấy chuyển viện.'],
    ['B107', 'Ung thư cổ tử cung ác tính (Xạ trị / Phẫu thuật)', '62 Bệnh hiếm & Hiểm nghèo (TT 01/2025)', true, 39000000, true, true, 'LUAT_22_TRAI_TUYEN', 'Luật 51/2024/QH15 & TT 01/2025/TT-BYT', 'Thuộc nhóm 62 bệnh hiểm nghèo được lên thẳng bệnh viện chuyên sâu theo Thông tư 01/2025.'],
    ['B108', 'Bệnh bạch cầu cấp (Ung thư máu — Hóa trị nội trú)', '62 Bệnh hiếm & Hiểm nghèo (TT 01/2025)', true, 68000000, false, true, 'LUAT_22_TRAI_TUYEN', 'Luật 51/2024/QH15 & TT 01/2025/TT-BYT', 'Lên thẳng BV Truyền máu Huyết học / Chợ Rẫy không cần giấy chuyển viện, hưởng 100% mức thẻ.'],
    ['B109', 'U lympho ác tính không Hodgkin / Hodgkin', '62 Bệnh hiếm & Hiểm nghèo (TT 01/2025)', true, 54000000, false, true, 'LUAT_22_TRAI_TUYEN', 'Luật 51/2024/QH15 & TT 01/2025/TT-BYT', 'Hưởng đủ mức thẻ tại Cấp Chuyên sâu không cần giấy chuyển tuyến theo Thông tư 01/2025.'],
    ['B110', 'U não ác tính (Phẫu thuật vi phẫu & Xạ phẫu Gamma Knife)', '62 Bệnh hiếm & Hiểm nghèo (TT 01/2025)', true, 62000000, true, true, 'LUAT_22_TRAI_TUYEN', 'Luật 51/2024/QH15 & TT 01/2025/TT-BYT', 'Lên thẳng Cấp Chuyên sâu không cần giấy chuyển viện theo danh mục 62 bệnh hiếm/hiểm nghèo.'],
    ['B111', 'Suy thận mạn giai đoạn cuối (Lọc màng bụng / Thận nhân tạo)', '62 Bệnh hiếm & Hiểm nghèo (TT 01/2025)', true, 16500000, false, true, 'LUAT_22_TRAI_TUYEN', 'Luật 51/2024/QH15 & TT 01/2025/TT-BYT', 'Được tiếp nhận thẳng tại Cấp Chuyên sâu và thanh toán dịch lọc/màng lọc trong danh mục BHYT.'],
    ['B112', 'Ghép thận & Thuốc chống thải ghép sau ghép tạng', '62 Bệnh hiếm & Hiểm nghèo (TT 01/2025)', true, 95000000, true, true, 'LUAT_22_TRAI_TUYEN', 'Luật 51/2024/QH15 & TT 01/2025/TT-BYT', 'Thuộc danh mục 62 bệnh hiếm/hiểm nghèo: lên thẳng tuyến chuyên sâu và hưởng thuốc ức chế miễn dịch BHYT.'],
    ['B113', 'Ghép gan & Theo dõi sau ghép gan', '62 Bệnh hiếm & Hiểm nghèo (TT 01/2025)', true, 120000000, true, true, 'LUAT_22_TRAI_TUYEN', 'Luật 51/2024/QH15 & TT 01/2025/TT-BYT', 'Thuộc nhóm ghép tạng đặc biệt, hưởng trọn mức thẻ tại Cấp Chuyên sâu không cần giấy chuyển tuyến.'],
    ['B114', 'Bệnh tim bẩm sinh phức tạp (Phẫu thuật sửa chữa tim hở)', '62 Bệnh hiếm & Hiểm nghèo (TT 01/2025)', true, 78000000, true, true, 'LUAT_22_TRAI_TUYEN', 'Luật 51/2024/QH15 & TT 01/2025/TT-BYT', 'Được lên thẳng Viện Tim / Bệnh viện Tim / Nhi Đồng không cần giấy chuyển viện theo Thông tư 01/2025.'],
    ['B115', 'Phình tách động mạch chủ ngực / bụng (Đặt Stent Graft)', '62 Bệnh hiếm & Hiểm nghèo (TT 01/2025)', true, 110000000, true, true, 'LUAT_22_TRAI_TUYEN', 'Luật 51/2024/QH15 & TT 01/2025/TT-BYT', 'Bệnh lý mạch máu hiểm nghèo: lên thẳng Cấp Chuyên sâu hưởng 100% mức thẻ theo Luật 51/2024.'],
    ['B116', 'Lupus ban đỏ hệ thống có tổn thương thận / đa cơ quan', '62 Bệnh hiếm & Hiểm nghèo (TT 01/2025)', true, 19500000, false, true, 'LUAT_22_TRAI_TUYEN', 'Luật 51/2024/QH15 & TT 01/2025/TT-BYT', 'Thuộc nhóm bệnh tự miễn nặng trong 62 bệnh hiếm TT 01/2025, không cần giấy chuyển tuyến.'],
    ['B117', 'Bệnh tan máu bẩm sinh Thalassemia thể nặng (Truyền máu & thải sắt)', '62 Bệnh hiếm & Hiểm nghèo (TT 01/2025)', true, 14500000, false, true, 'LUAT_22_TRAI_TUYEN', 'Luật 51/2024/QH15 & TT 01/2025/TT-BYT', 'Lên thẳng chuyên khoa Huyết học tuyến chuyên sâu không cần giấy chuyển viện.'],
    ['B118', 'Bệnh máu khó đông Hemophilia A / B (Truyền yếu tố VIII / IX)', '62 Bệnh hiếm & Hiểm nghèo (TT 01/2025)', true, 29000000, false, true, 'LUAT_22_TRAI_TUYEN', 'Luật 51/2024/QH15 & TT 01/2025/TT-BYT', 'Thuộc danh mục 62 bệnh hiếm Thông tư 01/2025, BHYT chi trả chế phẩm yếu tố đông máu.'],
    ['B119', 'Suy tủy xương vô căn (Điều trị ức chế miễn dịch / ghép tế bào gốc)', '62 Bệnh hiếm & Hiểm nghèo (TT 01/2025)', true, 55000000, false, true, 'LUAT_22_TRAI_TUYEN', 'Luật 51/2024/QH15 & TT 01/2025/TT-BYT', 'Lên thẳng Cấp Chuyên sâu không cần giấy chuyển viện theo Thông tư 01/2025/TT-BYT.'],
    ['B120', 'Bệnh nhược cơ nặng (Điều trị nội trú / thay huyết tương)', '62 Bệnh hiếm & Hiểm nghèo (TT 01/2025)', true, 28000000, false, true, 'LUAT_22_TRAI_TUYEN', 'Luật 51/2024/QH15 & TT 01/2025/TT-BYT', 'Thuộc danh mục bệnh hiếm được thông tuyến thẳng lên Cấp Chuyên sâu.'],
    ['B121', 'Xơ cứng rải rác (Multiple Sclerosis - MS)', '62 Bệnh hiếm & Hiểm nghèo (TT 01/2025)', true, 32000000, false, true, 'LUAT_22_TRAI_TUYEN', 'Luật 51/2024/QH15 & TT 01/2025/TT-BYT', 'Bệnh thần kinh hiếm thuộc Thông tư 01/2025, hưởng đủ mức thẻ tại Cấp Chuyên sâu.'],
    ['B122', 'Bệnh lao phổi đa kháng thuốc (MDR-TB)', '62 Bệnh hiếm & Hiểm nghèo (TT 01/2025)', true, 22000000, false, true, 'LUAT_22_TRAI_TUYEN', 'Luật 51/2024/QH15 & TT 01/2025/TT-BYT', 'Lên thẳng Bệnh viện Phạm Ngọc Thạch / tuyến chuyên sâu không cần giấy chuyển tuyến.'],
    ['B123', 'Bệnh Wilson (Rối loạn chuyển hóa đồng bẩm sinh)', '62 Bệnh hiếm & Hiểm nghèo (TT 01/2025)', true, 18500000, false, true, 'LUAT_22_TRAI_TUYEN', 'Luật 51/2024/QH15 & TT 01/2025/TT-BYT', 'Bệnh rối loạn chuyển hóa hiếm thuộc danh mục TT 01/2025/TT-BYT.'],
    ['B124', 'Động kinh kháng trị (Đánh giá phẫu thuật thần kinh)', '62 Bệnh hiếm & Hiểm nghèo (TT 01/2025)', true, 34000000, true, true, 'LUAT_22_TRAI_TUYEN', 'Luật 51/2024/QH15 & TT 01/2025/TT-BYT', 'Thuộc danh mục 62 bệnh hiếm/hiểm nghèo được tiếp nhận thẳng tại Cấp Chuyên sâu.'],

    // --- F. NHÓM LOẠI TRỪ KHÔNG ĐƯỢC BHYT CHI TRẢ (ĐIỀU 23 — 12 dịch vụ) ---
    ['B125', 'Khám sức khỏe xin việc / Khám sức khỏe lái xe (Không bệnh lý)', 'Loại trừ không chi trả (Điều 23)', false, 450000, false, false, 'LUAT_23', 'Điều 23 Luật BHYT', 'Khám sức khỏe định kỳ, khám tuyển dụng/lái xe không nhằm điều trị bệnh lý thuộc diện loại trừ (0%).'],
    ['B126', 'Phẫu thuật nâng mũi / Cắt mí mắt thẩm mỹ theo yêu cầu', 'Loại trừ không chi trả (Điều 23)', false, 18000000, true, false, 'LUAT_23', 'Điều 23 Luật BHYT', 'Sử dụng dịch vụ thẩm mỹ làm đẹp không được Quỹ BHYT chi trả theo Khoản 5 Điều 23.'],
    ['B127', 'Hút mỡ bụng / Tạo hình thành bụng thẩm mỹ', 'Loại trừ không chi trả (Điều 23)', false, 35000000, true, false, 'LUAT_23', 'Điều 23 Luật BHYT', 'Dịch vụ thẩm mỹ theo yêu cầu cá nhân thuộc trường hợp không chi trả BHYT (0%).'],
    ['B128', 'Tiêm Filler / Botox xóa nhăn, trẻ hóa da thẩm mỹ', 'Loại trừ không chi trả (Điều 23)', false, 8500000, false, false, 'LUAT_23', 'Điều 23 Luật BHYT', 'Làm đẹp thẩm mỹ không thuộc phạm vi chi trả của Quỹ BHYT (Điều 23).'],
    ['B129', 'Tẩy trắng răng / Bọc răng sứ thẩm mỹ', 'Loại trừ không chi trả (Điều 23)', false, 12000000, false, false, 'LUAT_23', 'Điều 23 Luật BHYT', 'Dịch vụ nha khoa thẩm mỹ không điều trị bệnh lý răng miệng không được BHYT thanh toán.'],
    ['B130', 'Niềng răng chỉnh nha thẩm mỹ theo yêu cầu', 'Loại trừ không chi trả (Điều 23)', false, 30000000, false, false, 'LUAT_23', 'Điều 23 Luật BHYT', 'Chỉnh nha thẩm mỹ không nằm trong danh mục thanh toán của Quỹ BHYT (Điều 23).'],
    ['B131', 'Mổ cận thị / Loạn thị bằng Laser (LASIK / SMILE) cho người từ đủ 18 tuổi', 'Loại trừ không chi trả (Điều 23)', false, 24000000, true, false, 'LUAT_23', 'Điều 23 Luật BHYT', 'Điều trị tật khúc xạ (cận, viễn, loạn thị) cho người từ đủ 18 tuổi trở lên không được BHYT chi trả (Khoản 6 Điều 23).'],
    ['B132', 'Điều trị lác mắt cho người từ đủ 18 tuổi trở lên', 'Loại trừ không chi trả (Điều 23)', false, 14000000, true, false, 'LUAT_23', 'Điều 23 Luật BHYT', 'Theo Điều 23 Luật BHYT, điều trị lác chỉ chi trả cho người dưới 18 tuổi; từ đủ 18 tuổi trở lên tự chi trả.'],
    ['B133', 'Gói xét nghiệm tầm soát tổng quát tự nguyện không triệu chứng', 'Loại trừ không chi trả (Điều 23)', false, 2500000, false, false, 'LUAT_23', 'Điều 23 Luật BHYT', 'Khám, xét nghiệm sàng lọc tự nguyện không có chỉ định điều trị bệnh lý không thuộc phạm vi chi trả BHYT.'],
    ['B134', 'An dưỡng, điều dưỡng tại cơ sở nghỉ dưỡng', 'Loại trừ không chi trả (Điều 23)', false, 4500000, false, false, 'LUAT_23', 'Điều 23 Luật BHYT', 'Khoản 2 Điều 23 Luật BHYT loại trừ chi phí điều dưỡng, an dưỡng tại cơ sở điều dưỡng, an dưỡng.'],
    ['B135', 'Kỹ thuật hỗ trợ sinh sản (Thụ tinh ống nghiệm IVF / Bơm IUI)', 'Loại trừ không chi trả (Điều 23)', false, 65000000, true, false, 'LUAT_23', 'Điều 23 Luật BHYT', 'Sử dụng kỹ thuật hỗ trợ sinh sản, dịch vụ kế hoạch hóa gia đình theo yêu cầu thuộc nhóm loại trừ Điều 23.'],
    ['B136', 'Khám giám định y khoa / Giám định pháp y theo yêu cầu cá nhân', 'Loại trừ không chi trả (Điều 23)', false, 1800000, false, false, 'LUAT_23', 'Điều 23 Luật BHYT', 'Khám giám định y khoa, giám định pháp y không thuộc phạm vi thanh toán của Quỹ BHYT theo Điều 23.']
];

async function napDanhMucBenh(client) {
    console.log('3) Nạp Danh mục bệnh & dịch vụ BHYT (>= 125 bản ghi)...');

    // Backfill nhom_benh cho B01..B07 đang có
    const backfillMap = {
        B01: 'Nội trú & Phẫu thuật',
        B02: 'Nội trú & Phẫu thuật',
        B03: '62 Bệnh hiếm & Hiểm nghèo (TT 01/2025)',
        B04: 'Loại trừ không chi trả (Điều 23)',
        B05: 'Loại trừ không chi trả (Điều 23)',
        B06: '62 Bệnh hiếm & Hiểm nghèo (TT 01/2025)',
        B07: 'Nội trú & Phẫu thuật'
    };
    for (const [ma, nhom] of Object.entries(backfillMap)) {
        await client.query(`UPDATE DANH_MUC_BENH_BHYT SET nhom_benh = COALESCE(nhom_benh, $1) WHERE MA_BENH = $2`, [nhom, ma]);
    }

    let inserted = 0;
    for (const row of DANH_MUC_BENH_SEED) {
        const [ma, ten, nhom, chiTra, chiPhi, phauThuat, hiemNgheo, maLuat, dieuLuat, lyDo] = row;
        const res = await client.query(
            `INSERT INTO DANH_MUC_BENH_BHYT (
                MA_BENH, TEN_BENH, nhom_benh, DUOC_CHI_TRA, CHI_PHI_DU_KIEN,
                LA_PHAU_THUAT, LA_BENH_HIEM_NGHEO, MA_DIEU_LUAT, DIEU_LUAT_THAM_CHIEU, LY_DO_QUY_DINH
             ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)
             ON CONFLICT (MA_BENH) DO NOTHING`,
            [ma, ten, nhom, chiTra, chiPhi, phauThuat, hiemNgheo, maLuat, dieuLuat, lyDo]
        );
        inserted += res.rowCount;
    }
    console.log(`   -> Đã chèn thêm ${inserted} bệnh/dịch vụ BHYT.`);
}

// =========================================================================
// 4. KHO QUY ĐỊNH & TÌNH HUỐNG BHYT (QUY_DINH_BHYT — 112 BẢN GHI CHUẨN RAG)
// =========================================================================
function taoDanhSachQuyDinhBHYT() {
    const items = [];
    const add = (maDieuLuat, nhomChuDe, tieuDe, tuKhoa, noiDungChiTiet, trichDanNguon) => {
        const maQD = `QD_${String(items.length + 1).padStart(3, '0')}`;
        items.push({ maQD, maDieuLuat, nhomChuDe, tieuDe, tuKhoa, noiDungChiTiet, trichDanNguon });
    };

    // Nhóm 1: Điều 21 - Phạm vi được hưởng (12 mục)
    const nhom21 = [
        ['Phạm vi chi trả công khám bệnh BHYT', 'công khám, tiền khám, khám bệnh, điều 21', 'Người tham gia BHYT được Quỹ BHYT thanh toán tiền công khám bệnh theo mức giá quy định của Bộ Y tế tương ứng với hạng cơ sở khám chữa bệnh (Cấp Ban đầu, Cơ bản, Chuyên sâu).'],
        ['Phạm vi chi trả giường bệnh nội trú tiêu chuẩn', 'giường bệnh, nằm viện, nội trú, phòng vip', 'Quỹ BHYT thanh toán tiền ngày giường điều trị nội trú tiêu chuẩn theo hạng bệnh viện và chuyên khoa (hồi sức tích cực, nội khoa, ngoại khoa). Chi phí phòng dịch vụ/VIP tự nguyện người bệnh tự trả phần chênh lệch.'],
        ['Quyền lợi chi trả thuốc trong danh mục Bộ Y tế', 'thuốc bhyt, danh mục thuốc, thuốc đặc trị, thuốc bổ', 'Quỹ BHYT chi trả chi phí thuốc hóa dược, sinh phẩm, thuốc cổ truyền nằm trong danh mục do Bộ Y tế ban hành theo đúng chỉ định chuyên môn; không chi trả thực phẩm chức năng và vitamin hỗ trợ ngoài danh mục.'],
        ['Quyền lợi chi trả vật tư y tế và mức trần thanh toán', 'vật tư y tế, nẹp vít, stent, khớp nhân tạo, mức trần', 'Vật tư y tế trong danh mục Bộ Y tế được thanh toán theo tỷ lệ hưởng thẻ nhưng không vượt quá mức trần (ví dụ: không quá 45 tháng lương cơ sở cho một lần sử dụng dịch vụ kỹ thuật cao). Phần vượt trần hoặc vật tư ngoài danh mục người bệnh tự trả.'],
        ['Quyền lợi phẫu thuật và thủ thuật y khoa cần thiết', 'phẫu thuật, mổ nội soi, thủ thuật, gây mê', 'Các ca phẫu thuật, thủ thuật điều trị bệnh lý (viêm ruột thừa, sỏi mật, kết hợp xương, mổ Phaco...) được Quỹ BHYT thanh toán công mổ, gây mê và thuốc trong danh mục.'],
        ['Quyền lợi khám thai định kỳ bằng BHYT', 'khám thai, thai sản, siêu âm thai, điều 21', 'Điều 21 Luật BHYT quy định rõ người tham gia BHYT được chi trả chi phí khám thai định kỳ, siêu âm và xét nghiệm thai kỳ theo chỉ định của bác sĩ tại cơ sở có ký hợp đồng BHYT.'],
        ['Quyền lợi sinh thường và sinh mổ bằng BHYT', 'sinh con, sinh thường, sinh mổ, đẻ mổ', 'Sinh thường và sinh mổ có chỉ định y khoa được BHYT thanh toán theo tỷ lệ hưởng thẻ. Các dịch vụ tự nguyện như chọn giờ sinh, chọn bác sĩ riêng, phòng gia đình VIP sẽ tính phụ thu riêng.'],
        ['Quyền lợi phục hồi chức năng và vật lý trị liệu', 'phục hồi chức năng, vật lý trị liệu, châm cứu, sau tai biến', 'Chi phí phục hồi chức năng, tập vận động trị liệu, điện xung, châm cứu điều trị bệnh lý theo chỉ định bác sĩ thuộc phạm vi được hưởng theo Điều 21 Luật BHYT.'],
        ['Quyền lợi xét nghiệm máu và sinh hóa chẩn đoán', 'xét nghiệm máu, sinh hóa, nước tiểu, hba1c', 'Các xét nghiệm huyết học, sinh hóa, vi sinh, giải phẫu bệnh phục vụ chẩn đoán và theo dõi điều trị bệnh lý được Quỹ BHYT thanh toán theo đúng tỷ lệ thẻ.'],
        ['Quyền lợi chẩn đoán hình ảnh X-quang, Siêu âm, CT, MRI', 'x-quang, siêu âm, ct scanner, mri, cộng hưởng từ', 'Các kỹ thuật chẩn đoán hình ảnh từ cơ bản (X-quang, siêu âm) đến chuyên sâu (CT-Scanner, MRI) khi có chỉ định bệnh lý của bác sĩ đều được Quỹ BHYT thanh toán theo quy định.'],
        ['Quyền lợi vận chuyển người bệnh cấp cứu chuyển tuyến', 'xe cứu thương, vận chuyển cấp cứu, chuyển tuyến', 'Một số nhóm đối tượng ưu tiên (người có công, trẻ dưới 6 tuổi, hộ nghèo, người dân tộc thiểu số vùng khó khăn...) khi cấp cứu hoặc đang điều trị nội trú phải chuyển cơ sở tuyến trên được Quỹ BHYT thanh toán chi phí vận chuyển.'],
        ['Phạm vi chi trả khám chữa bệnh tại nhà và từ xa từ Luật 51/2024', 'khám từ xa, telemedicine, khám tại nhà, luật 51/2024', 'Luật BHYT sửa đổi 51/2024/QH15 bổ sung quy định thanh toán chi phí khám chữa bệnh từ xa, hỗ trợ khám chữa bệnh từ xa, khám chữa bệnh y học gia đình và khám chữa bệnh tại nhà theo hướng dẫn của Bộ Y tế.']
    ];
    for (const [td, tk, nd] of nhom21) add('LUAT_21', 'Phạm vi được hưởng (Điều 21)', td, tk, nd, 'Điều 21 Luật BHYT (sửa đổi bởi Luật 51/2024/QH15)');

    // Nhóm 2: Điều 22 - Mức hưởng & Mã quyền lợi 1-5 (12 mục)
    const nhom22Muc = [
        ['Mức hưởng 100% — Mã quyền lợi số 1 (Người có công, cựu chiến binh, trẻ dưới 6 tuổi)', 'mã 1, 100%, trẻ dưới 6 tuổi, người có công', 'Thẻ BHYT có ký hiệu mã quyền lợi số 1 được Quỹ BHYT thanh toán 100% chi phí khám chữa bệnh trong phạm vi quy định, không áp dụng giới hạn tỷ lệ thanh toán một số thuốc, hóa chất, vật tư y tế.'],
        ['Mức hưởng 100% — Mã quyền lợi số 2 (Hộ nghèo, bảo trợ xã hội, thân nhân liệt sĩ)', 'mã 2, 100%, hộ nghèo, bảo trợ xã hội', 'Thẻ BHYT mã quyền lợi số 2 được thanh toán 100% chi phí khám chữa bệnh đúng tuyến trong phạm vi được hưởng (có áp dụng giới hạn tỷ lệ với một số thuốc/vật tư đặc thù theo danh mục Bộ Y tế).'],
        ['Mức hưởng 95% — Mã quyền lợi số 3 (Hưu trí, hộ cận nghèo, thân nhân người có công)', 'mã 3, 95%, lương hưu, cận nghèo', 'Người hưởng lương hưu, trợ cấp mất sức lao động, hộ cận nghèo mang thẻ mã quyền lợi số 3 được Quỹ BHYT thanh toán 95% chi phí KCB đúng tuyến; người bệnh cùng chi trả 5%.'],
        ['Mức hưởng 80% — Mã quyền lợi số 4 (Người lao động, hộ gia đình, học sinh sinh viên)', 'mã 4, 80%, hộ gia đình, học sinh sinh viên, người lao động', 'Đối tượng phổ thông (mã GD4, DN4, HS4, SV4...) được Quỹ BHYT thanh toán 80% chi phí trong phạm vi BHYT khi khám đúng tuyến/thông tuyến; người bệnh cùng chi trả 20%.'],
        ['Mức hưởng 100% — Mã quyền lợi số 5 (Quân đội, Công an nhân dân)', 'mã 5, 100%, quân đội, công an', 'Sĩ quan, hạ sĩ quan, chiến sĩ Quân đội nhân dân và Công an nhân dân mang mã quyền lợi số 5 được thanh toán 100% chi phí KCB kể cả ngoài phạm vi một số danh mục thông thường.'],
        ['Khám tại Trạm Y tế xã/phường được thanh toán 100%', 'trạm y tế xã, 100%, tuyến xã, cấp ban đầu', 'Theo Khoản 1 Điều 22 Luật BHYT, người tham gia BHYT (kể cả thẻ mã 4 hưởng 80%) khi khám chữa bệnh tại Trạm Y tế xã/phường được Quỹ BHYT thanh toán 100% chi phí trong phạm vi quy định.'],
        ['Chi phí một lần khám thấp hơn 15% mức lương cơ sở được hưởng 100%', '15% lương cơ sở, khám nhẹ, hưởng 100%, miễn đồng chi trả', 'Trường hợp tổng chi phí cho một lần khám chữa bệnh đúng tuyến thấp hơn 15% mức tham chiếu/lương cơ sở, Quỹ BHYT thanh toán 100% mà người bệnh không phải cùng chi trả 20%.'],
        ['Cách tính tỷ lệ hưởng khi trái tuyến nội trú Tuyến Trung ương', '40%, 32%, 38%, tuyến trung ương, trái tuyến nội trú', 'Công thức tính: Tỷ lệ BHYT thực trả = 40% × Mức hưởng thẻ. Cụ thể: Thẻ 80% hưởng 32%, thẻ 95% hưởng 38%, thẻ 100% hưởng 40% chi phí trong danh mục khi điều trị nội trú trái tuyến không giấy chuyển viện tại Tuyến Trung ương cũ.'],
        ['Cách tính tỷ lệ hưởng khi trái tuyến nội trú Tuyến Tỉnh/Thành phố', '100% nội trú, tuyến tỉnh, trái tuyến, 0% ngoại trú', 'Điều trị nội trú không có giấy chuyển viện tại Bệnh viện Tuyến Tỉnh/TP (Cấp Chuyên sâu) được hưởng 100% mức hưởng thẻ (thẻ 80% hưởng đủ 80%); riêng khám ngoại trú không có giấy chuyển viện hưởng 0% (trừ nhóm ngoại lệ).'],
        ['Mức hưởng đối với người tham gia BHYT khám chữa bệnh tại tuyến huyện cũ (Cấp Cơ bản)', 'tuyến huyện, cấp cơ bản, thông tuyến, 80%, 95%, 100%', 'Khám ngoại trú và điều trị nội trú tại mọi Bệnh viện Cấp Cơ bản (Tuyến Quận/Huyện cũ) trên toàn quốc đều được hưởng 100% mức hưởng ghi trên thẻ (80%/95%/100%) không cần giấy chuyển viện.'],
        ['Quy định nâng mức hưởng cho nhóm hộ cận nghèo và người cao tuổi theo NQ 261/2025/QH15', 'nghị quyết 261/2025, 01/01/2026, người cao tuổi, cận nghèo', 'Nghị quyết 261/2025/QH15 có hiệu lực từ 01/01/2026 mở rộng lộ trình nâng mức hưởng BHYT lên 100% cho một số nhóm đối tượng yếu thế (hộ cận nghèo, người cao tuổi hưởng trợ cấp hưu trí xã hội từ đủ 75 tuổi trở lên).'],
        ['Cách tra cứu mã quyền lợi trên thẻ BHYT điện tử VssID / VNeID', 'tra cứu mã thẻ, vssid, vneid, ký tự thứ 3', 'Trên mã thẻ BHYT 15 ký tự cũ, chữ số thứ 3 thể hiện mã quyền lợi từ 1 đến 5. Trên ứng dụng VssID và VNeID mức 2, mức hưởng % và nơi ĐK KCB ban đầu được hiển thị trực tiếp tại mục Thẻ BHYT.']
    ];
    for (const [td, tk, nd] of nhom22Muc) add('LUAT_22', 'Mức hưởng & Mã quyền lợi 1-5 (Điều 22)', td, tk, nd, 'Điều 22 Luật BHYT & Nghị quyết 261/2025/QH15');

    // Nhóm 3: Phân cấp chuyên môn 3 cấp từ 01/7/2025 (12 mục)
    const nhom3Cap = [
        ['Phân cấp cơ sở y tế mới thành 3 cấp từ 01/7/2025', '3 cấp chuyên môn, ban đầu, cơ bản, chuyên sâu, 01/7/2025', 'Từ 01/7/2025 theo Luật 51/2024/QH15, hệ thống 4 tuyến cũ (Xã, Huyện, Tỉnh, Trung ương) được thay bằng 3 cấp chuyên môn kỹ thuật: Cấp Khám chữa bệnh Ban đầu, Cấp Cơ bản và Cấp Chuyên sâu.'],
        ['Cấp Khám chữa bệnh Ban đầu gồm những cơ sở nào?', 'cấp ban đầu, trạm y tế, phòng khám đa khoa, trung tâm y tế', 'Cấp Ban đầu bao gồm Trạm Y tế xã/phường/thị trấn, Phòng khám đa khoa khu vực, Phòng khám bác sĩ gia đình và một số Trung tâm Y tế thực hiện chăm sóc sức khỏe ban đầu, quản lý bệnh mạn tính.'],
        ['Cấp Cơ bản tương đương tuyến nào trước đây?', 'cấp cơ bản, tuyến quận huyện, bệnh viện đa khoa khu vực', 'Cấp Cơ bản chủ yếu bao gồm các Bệnh viện Quận/Huyện cũ (như BV Quận Bình Thạnh, BV Quận Gò Vấp, BV TP. Thủ Đức, BV Lê Văn Thịnh...) và các Bệnh viện đa khoa tư nhân đạt điểm xếp cấp cơ bản.'],
        ['Cấp Chuyên sâu tương đương tuyến nào trước đây?', 'cấp chuyên sâu, tuyến tỉnh, tuyến trung ương, chợ rẫy, gia định', 'Cấp Chuyên sâu bao gồm các Bệnh viện Tuyến Trung ương và Tuyến Tỉnh/TP đầu ngành như Chợ Rẫy, ĐH Y Dược TP.HCM, Nhân Dân 115, Nhân Dân Gia Định, Từ Dũ, Hùng Vương, Nhi Đồng 1/2, Ung Bướu, Bình Dân...'],
        ['Lộ trình hưởng 50% ngoại trú trái tuyến tại Cấp Cơ bản (Tuyến Tỉnh cũ) từ 01/7/2026', '50% ngoại trú, 01/7/2026, lộ trình, 16/03/2026', 'Theo Luật 51/2024/QH15, quy định hưởng 50% mức thẻ khi khám ngoại trú tự đến tại một số cơ sở Cấp Cơ bản (từng là tuyến tỉnh) chỉ bắt đầu áp dụng từ 01/7/2026. Tại thời điểm 16/03/2026, ngoại trú trái tuyến tuyến tỉnh vẫn là 0%.'],
        ['Quy định giấy chuyển cơ sở khám chữa bệnh (Phiếu chuyển tuyến điện tử)', 'giấy chuyển tuyến điện tử, phiếu chuyển cơ sở, vneid', 'Từ 2025, Giấy chuyển cơ sở KCB có thể cấp dưới dạng điện tử liên thông trên VNeID và Cổng giám định BHYT, có giá trị trong 10 ngày làm việc (hoặc 01 năm đối với một số bệnh mạn tính/hiểm nghèo cần tái khám định kỳ).'],
        ['Giấy hẹn khám lại có thay thế giấy chuyển tuyến không?', 'giấy hẹn khám lại, tái khám, không cần xin lại giấy chuyển', 'Người bệnh đã có giấy chuyển cơ sở hợp lệ và được bác sĩ tuyến trên cấp Giấy hẹn khám lại có thể dùng trực tiếp Giấy hẹn khám lại đó (còn hạn) để tái khám đúng tuyến mà không cần quay về nơi ĐK ban đầu xin lại giấy chuyển.'],
        ['Phân biệt Bệnh viện Công lập và Bệnh viện Tư nhân trong thanh toán BHYT', 'bệnh viện tư nhân, công lập, chênh lệch dịch vụ, nghị định 188/2025', 'Theo Nghị định 188/2025/NĐ-CP, Bệnh viện Tư nhân có ký hợp đồng BHYT thanh toán Quỹ BHYT theo đúng khung giá công lập tương đương cấp chuyên môn; phần giá dịch vụ vượt khung công lập do người bệnh tự thanh toán chênh lệch.'],
        ['Quyền lợi khi khám tại Cấp Chuyên sâu nhưng có đăng ký KCB ban đầu ngay tại đó', 'đăng ký ban đầu cấp chuyên sâu, đúng tuyến, 100% mức thẻ', 'Nếu thẻ BHYT ghi nơi ĐK KCB ban đầu ngay tại một Bệnh viện Cấp Chuyên sâu (VD đối tượng bệnh mạn tính, người có công) thì khám cả ngoại trú lẫn nội trú tại chính bệnh viện đó đều là Đúng tuyến.'],
        ['Khám tại Bệnh viện Cấp Cơ bản được xác định như thế nào ở TP.HCM?', 'cấp cơ bản tphcm, bệnh viện quận, bình thạnh, thủ đức', 'Tại TP.HCM, toàn bộ các Bệnh viện Quận/Huyện cũ và đa số Bệnh viện đa khoa khu vực (Củ Chi, Thủ Đức, Hóc Môn...) được xếp Cấp Cơ bản, thông tuyến toàn quốc cho mọi chủ thẻ BHYT cả nước.'],
        ['Trường hợp bệnh viện chuyển cấp chuyên môn ảnh hưởng gì đến người bệnh?', 'chuyển cấp chuyên môn, quyền lợi chuyển tiếp, điều 22', 'Luật 51/2024/QH15 quy định điều khoản chuyển tiếp bảo vệ quyền lợi người bệnh: các bệnh viện tuyến huyện cũ dù nâng điểm xếp cấp vẫn giữ quyền thông tuyến ngoại trú/nội trú cho người dân.'],
        ['Cơ sở y tế tư nhân hạng Quốc tế có nhận BHYT không?', 'vinmec, fv, tâm anh, bệnh viện quốc tế, ký hợp đồng bhyt', 'Các bệnh viện Quốc tế/Tư nhân đã ký hợp đồng KCB BHYT (như Vinmec Central Park, Tâm Anh, Hoàn Mỹ Sài Gòn, Gia An 115, Xuyên Á...) đều tiếp nhận BHYT và khấu trừ phần Quỹ BHYT chi trả theo khung giá Nhà nước trực tiếp vào hóa đơn.']
    ];
    for (const [td, tk, nd] of nhom3Cap) add('LUAT_22_TRAI_TUYEN', 'Phân cấp 3 cấp chuyên môn (Luật 51/2024)', td, tk, nd, 'Luật BHYT sửa đổi 51/2024/QH15 & Nghị định 188/2025/NĐ-CP');

    // Nhóm 4: Thông tuyến & Khám khác địa giới (12 mục)
    const nhomThongTuyen = [
        ['Quy định xóa bỏ rào cản địa giới hành chính khi khám Cấp Ban đầu & Cấp Cơ bản', 'xóa địa giới, toàn quốc, thông tuyến huyện, khác tỉnh', 'Người có thẻ BHYT đăng ký ở bất kỳ tỉnh/thành nào khi đến khám ngoại trú hoặc nội trú tại bất kỳ cơ sở Cấp Ban đầu hoặc Cấp Cơ bản nào trên toàn quốc đều được hưởng 100% mức hưởng thẻ mà không cần giấy chuyển viện.'],
        ['Người tạm trú, đi công tác tại TP.HCM dùng thẻ BHYT tỉnh khác', 'tạm trú, công tác, thẻ tỉnh khác, lên sài gòn', 'Người đăng ký BHYT ở tỉnh khác (Bình Dương, Đồng Nai, Long An, Hà Nội...) khi tạm trú hoặc công tác tại TP.HCM đến khám tại Bệnh viện Cấp Cơ bản (BV Quận/Huyện) ở TP.HCM được hưởng đủ 80%/95%/100% như đúng tuyến.'],
        ['Sinh viên học tập xa nhà đi khám BHYT khác tỉnh', 'sinh viên, đại học, thẻ tỉnh, khác địa giới', 'Sinh viên có thẻ BHYT cấp tại quê nhà khi học tập tại TP.HCM được khám hưởng đủ quyền lợi tại mọi cơ sở Cấp Ban đầu và Cấp Cơ bản tại TP.HCM, hoặc nộp đơn đổi nơi ĐK ban đầu về gần trường vào 15 ngày đầu mỗi quý.'],
        ['Phương án tối ưu khi thẻ ĐK tỉnh khác muốn khám tại Chợ Rẫy / ĐH Y Dược', 'xin giấy chuyển tuyến, tỉnh khác lên chợ rẫy, tiết kiệm', 'Nếu thẻ ĐK ở tỉnh khác tự lên Tuyến Trung ương (Chợ Rẫy, ĐH Y Dược) không có giấy chuyển viện sẽ hưởng 0% ngoại trú và chỉ 32% nội trú (thẻ 80%). Phương án tối ưu: xin Giấy chuyển tuyến từ nơi ĐK ban đầu (hoặc từ BV Cấp Cơ bản tại TP.HCM nếu vượt khả năng điều trị) để hưởng đủ 80%.'],
        ['Khám ngoại trú trái tuyến tại Bệnh viện Tuyến Tỉnh TP.HCM không có giấy chuyển', 'ngoại trú trái tuyến, nhân dân 115, gia định, 0%', 'Tại thời điểm 16/03/2026, tự đi khám ngoại trú (lấy thuốc về trong ngày) không có giấy chuyển viện tại Bệnh viện Cấp Chuyên sâu (Nhân Dân 115, Gia Định, Bình Dân...) chưa được Quỹ BHYT thanh toán (0%).'],
        ['Khám cấp cứu ở tỉnh khác có bị tính trái tuyến không?', 'cấp cứu tỉnh khác, du lịch, công tác, điều 28', 'Bất kỳ tình huống cấp cứu nào ở tỉnh khác (đi du lịch, công tác...) đều được tiếp nhận tại bệnh viện gần nhất và hưởng 100% mức hưởng thẻ như đúng tuyến theo Điều 28 Luật BHYT.'],
        ['Người dân đang tạm trú có cần xuất trình giấy tạm trú khi khám Cấp Cơ bản không?', 'tạm trú vneid, cư trú, cấp cơ bản, thủ tục', 'Thông thường chỉ cần CCCD gắn chip hoặc VNeID mức 2 là đủ để thông tuyến tại Cấp Cơ bản. Nếu cơ sở y tế yêu cầu đối chiếu trường hợp tạm trú dài hạn để điều trị bệnh mạn tính, có thể xuất trình mục Thông tin cư trú ngay trên VNeID.'],
        ['Khám trái tuyến có được cộng dồn tiền cùng chi trả cho mốc 5 năm liên tục không?', 'trái tuyến, 5 năm liên tục, cộng dồn cùng chi trả', 'Theo quy định hiện hành, chỉ phần tiền cùng chi trả của các đợt khám chữa bệnh ĐÚNG TUYẾN / THÔNG TUYẾN hợp lệ mới được tính cộng dồn để xét miễn cùng chi trả 5 năm liên tục (không tính phần tự trả khi khám trái tuyến).'],
        ['Trường hợp người bệnh đến khám tại Cấp Cơ bản sau đó được chuyển lên Cấp Chuyên sâu', 'chuyển từ cấp cơ bản lên chuyên sâu, đúng tuyến', 'Khi người bệnh đi khám thông tuyến tại một Bệnh viện Cấp Cơ bản (VD BV Quận Bình Thạnh) và bác sĩ xác định bệnh vượt khả năng chuyên môn nên cấp Giấy chuyển cơ sở lên BV Chợ Rẫy/115 thì vẫn được hưởng Đúng tuyến 100% mức thẻ.'],
        ['Hỏi giùm người khác / người nhà có thẻ BHYT đăng ký khác nơi với chủ tài khoản', 'hỏi giùm bạn, người thân, khác nơi đăng ký, ngữ cảnh', 'Quyền lợi đúng tuyến hay trái tuyến và nơi xin Giấy chuyển tuyến luôn căn cứ vào nơi đăng ký KCB ban đầu ghi trên CHÍNH THẺ BHYT của người đi khám, không phụ thuộc vào thẻ của người tra cứu hộ.'],
        ['Chuyển nơi ĐK KCB ban đầu khi chuyển chỗ ở hoặc công việc vào TP.HCM', 'chuyển chỗ ở, đổi nơi đăng ký, 15 ngày đầu quý', 'Người dân chuyển đến sinh sống/làm việc lâu dài tại TP.HCM có thể làm thủ tục đổi nơi ĐK KCB ban đầu về bệnh viện gần nhà trong 15 ngày đầu của mỗi quý (tháng 1, 4, 7, 10) qua Cổng Dịch vụ công hoặc VssID.'],
        ['Thông tuyến khám chữa bệnh giữa các Trạm Y tế và Trung tâm Y tế quận/huyện', 'trạm y tế, trung tâm y tế, thông tuyến ban đầu', 'Từ 01/7/2025, người tham gia BHYT được thông tuyến Cấp Ban đầu trên toàn quốc, tạo thuận lợi cho người lớn tuổi khám bệnh mạn tính gần nơi cư trú thực tế.']
    ];
    for (const [td, tk, nd] of nhomThongTuyen) add('LUAT_22_TRAI_TUYEN', 'Thông tuyến & Khám khác địa giới', td, tk, nd, 'Khoản 3, 4 Điều 22 Luật BHYT (sửa đổi Luật 51/2024/QH15)');

    // Nhóm 5: 62 Bệnh hiếm / Bệnh hiểm nghèo (TT 01/2025/TT-BYT — 12 mục)
    const nhom62Benh = [
        ['Nguyên tắc chung về 62 bệnh hiếm, bệnh hiểm nghèo được lên thẳng Cấp Chuyên sâu', '62 bệnh hiếm, thông tư 01/2025, lên thẳng, không cần giấy chuyển', 'Theo Thông tư 01/2025/TT-BYT (hiệu lực từ 01/01/2025), người bệnh được chẩn đoán mắc 1 trong 62 bệnh hiếm, bệnh hiểm nghèo, bệnh cần phẫu thuật hoặc kỹ thuật cao được lên thẳng Cấp Chuyên sâu không cần giấy chuyển viện và hưởng 100% mức thẻ.'],
        ['Nhóm bệnh Ung thư ác tính trong danh mục 62 bệnh (Ung thư phổi, gan, vú, dạ dày, đại tràng...)', 'ung thư, u ác tính, bệnh viện ung bướu, lên thẳng', 'Tất cả các bệnh ung thư ác tính cơ quan nội tạng, ung thư máu, u lympho ác tính, u não ác tính thuộc Phụ lục I Thông tư 01/2025 được điều trị thẳng tại BV Ung Bướu, Chợ Rẫy, ĐH Y Dược mà không cần giấy chuyển tuyến.'],
        ['Bệnh nhân suy thận mạn giai đoạn cuối chạy thận nhân tạo định kỳ', 'chạy thận nhân tạo, suy thận mạn, lọc màng bụng, 62 bệnh', 'Người bệnh suy thận mạn giai đoạn cuối cần lọc máu chu kỳ hoặc lọc màng bụng thuộc danh mục bệnh hiểm nghèo được lên thẳng cơ sở chuyên sâu hưởng đủ mức hưởng thẻ.'],
        ['Bệnh nhân ghép tạng (Ghép thận, ghép gan, ghép tim) và theo dõi sau ghép', 'ghép thận, ghép gan, ghép tạng, thuốc chống thải ghép', 'Quá trình ghép tạng và tái khám lĩnh thuốc ức chế miễn dịch chống thải ghép sau ghép thuộc nhóm 62 bệnh được lên thẳng Cấp Chuyên sâu không cần giấy chuyển viện.'],
        ['Bệnh tim bẩm sinh phức tạp và phình tách động mạch chủ', 'tim bẩm sinh, phình động mạch chủ, viện tim, phẫu thuật tim', 'Trẻ em và người lớn mắc dị tật tim bẩm sinh nặng, phình tách động mạch chủ cần can thiệp chuyên sâu được tiếp nhận thẳng tại Cấp Chuyên sâu hưởng trọn mức thẻ.'],
        ['Bệnh máu di truyền hiếm: Thalassemia thể nặng và Hemophilia A/B', 'thalassemia, tan máu bẩm sinh, hemophilia, máu khó đông', 'Người bệnh tan máu bẩm sinh nặng cần truyền máu định kỳ và bệnh máu khó đông Hemophilia được hưởng 100% mức thẻ khi lên thẳng BV Truyền máu Huyết học mà không cần giấy chuyển tuyến.'],
        ['Bệnh tự miễn nặng: Lupus ban đỏ hệ thống tổn thương đa cơ quan', 'lupus ban đỏ, bệnh tự miễn, suy tủy xương, nhược cơ', 'Lupus ban đỏ hệ thống có tổn thương thận/thần kinh, suy tủy xương và bệnh nhược cơ nặng nằm trong danh mục Thông tư 01/2025/TT-BYT được miễn giấy chuyển viện lên tuyến trên.'],
        ['Bệnh lao đa kháng thuốc (MDR-TB) và siêu kháng thuốc', 'lao đa kháng, mdr-tb, phạm ngọc thạch, thông tư 01/2025', 'Người mắc lao đa kháng thuốc cần phác đồ chuyên sâu được điều trị thẳng tại Bệnh viện Phạm Ngọc Thạch hoặc Cấp Chuyên sâu không cần giấy chuyển tuyến.'],
        ['Giấy tờ cần mang khi đi khám theo diện 62 bệnh hiếm không có giấy chuyển viện', 'hồ sơ chẩn đoán, giấy tờ 62 bệnh hiếm, cccd, vneid', 'Người bệnh mang CCCD gắn chip hoặc VNeID mức 2 kèm hồ sơ bệnh án / kết quả giải phẫu bệnh hoặc giấy ra viện cũ xác nhận chẩn đoán thuộc 62 bệnh (nếu đã chẩn đoán trước đó).'],
        ['Khám lần đầu nghi ngờ ung thư chưa có chẩn đoán xác định thì có được miễn giấy chuyển không?', 'nghi ngờ ung thư, chưa có chẩn đoán, lần đầu khám chuyên sâu', 'Lưu ý quan trọng theo TT 01/2025: Quyền lên thẳng không cần giấy chuyển áp dụng khi đã có chẩn đoán xác định thuộc 62 bệnh (hoặc khi bác sĩ tại Cấp Chuyên sâu chẩn đoán xác định đúng bệnh thuộc danh mục và chỉ định điều trị). Nếu mới chỉ nghi ngờ khám tầm soát ngoại trú mà kết quả không thuộc 62 bệnh sẽ không được miễn giấy chuyển.'],
        ['Quy định 167 nhóm bệnh mạn tính được dùng Giấy chuyển tuyến có giá trị 01 năm', '167 bệnh, giấy chuyển 1 năm, tái khám mạn tính, thông tư 01/2025', 'Ngoài 62 bệnh được lên thẳng, Phụ lục III Thông tư 01/2025 quy định danh mục bệnh mạn tính (như tiểu đường có biến chứng, suy tim, bệnh phổi mạn nặng...) được cấp Phiếu chuyển cơ sở có giá trị sử dụng trọn 01 năm dương lịch.'],
        ['Phẫu thuật kỹ thuật cao điều trị bệnh lý thần kinh hiếm (Xơ cứng rải rác, Động kinh kháng trị)', 'xơ cứng rải rác, động kinh kháng trị, bệnh wilson', 'Các bệnh lý thần kinh và rối loạn chuyển hóa hiếm gặp như Xơ cứng rải rác (MS), bệnh Wilson, động kinh kháng trị nằm trong 62 bệnh hiếm được hưởng đủ quyền lợi tại Cấp Chuyên sâu.']
    ];
    for (const [td, tk, nd] of nhom62Benh) add('LUAT_22_TRAI_TUYEN', '62 Bệnh hiếm / Hiểm nghèo (TT 01/2025)', td, tk, nd, 'Thông tư 01/2025/TT-BYT & Luật 51/2024/QH15');

    // Nhóm 6: Điều 23 - Các trường hợp không được chi trả (12 mục)
    const nhom23 = [
        ['Khám sức khỏe định kỳ tổng quát không có bệnh lý không được BHYT trả', 'khám sức khỏe tổng quát, khám định kỳ, không bệnh lý, điều 23', 'Khoản 3 Điều 23 Luật BHYT quy định Quỹ BHYT không thanh toán chi phí khám sức khỏe định kỳ, khám tuyển dụng, khám lái xe không nhằm mục đích điều trị bệnh lý (người dân tự trả 100%).'],
        ['Dịch vụ thẩm mỹ, làm đẹp theo yêu cầu bị loại trừ hoàn toàn', 'thẩm mỹ, nâng mũi, cắt mí, hút mỡ, filler, điều 23', 'Mọi thủ thuật, phẫu thuật nhằm mục đích làm đẹp thẩm mỹ (nâng mũi, cắt mí, tiêm filler, căng da, hút mỡ...) đều không được Quỹ BHYT chi trả (0%).'],
        ['Điều trị lác, cận thị và tật khúc xạ mắt cho người từ đủ 18 tuổi trở lên', 'mổ cận thị, lasik, loạn thị, lác mắt, trên 18 tuổi, điều 23', 'Theo Khoản 6 Điều 23 (đã sửa đổi theo Luật 51/2024 nâng mốc tuổi từ 6 lên dưới 18 tuổi), chỉ người dưới 18 tuổi điều trị lác và tật khúc xạ mới được BHYT xem xét; người từ đủ 18 tuổi trở lên mổ cận thị tự trả 100%.'],
        ['Nha khoa thẩm mỹ (Tẩy trắng răng, bọc răng sứ, niềng răng)', 'tẩy trắng răng, bọc răng sứ, niềng răng, nha khoa thẩm mỹ', 'BHYT chỉ chi trả điều trị bệnh lý răng miệng (sâu răng, viêm tủy, nhổ răng bệnh lý); các dịch vụ làm đẹp răng như tẩy trắng, dán sứ veneer, niềng răng chỉnh nha không được BHYT chi trả.'],
        ['Điều dưỡng, an dưỡng tại cơ sở nghỉ dưỡng không thuộc BHYT', 'điều dưỡng, an dưỡng, nghỉ dưỡng, điều 23', 'Khoản 2 Điều 23 loại trừ chi phí nghỉ dưỡng, an dưỡng tại các trung tâm nghỉ dưỡng không phải cơ sở điều trị bệnh lý.'],
        ['Xét nghiệm, chẩn đoán thai không nhằm mục đích điều trị', 'xét nghiệm thai, thử thai tự nguyện, không điều trị', 'Xét nghiệm xác định có thai đơn thuần không phục vụ khám thai định kỳ hay điều trị bệnh lý sản khoa không thuộc diện BHYT chi trả.'],
        ['Kỹ thuật hỗ trợ sinh sản (IVF, IUI) và dịch vụ kế hoạch hóa gia đình theo yêu cầu', 'ivf, iui, hiếm muộn, hỗ trợ sinh sản, điều 23', 'Khoản 4 Điều 23 loại trừ chi phí sử dụng kỹ thuật hỗ trợ sinh sản và các dịch vụ kế hoạch hóa gia đình tự nguyện (trừ trường hợp phá thai bệnh lý vì sức khỏe thai phụ).'],
        ['Khám giám định y khoa, giám định pháp y và giám định pháp y tâm thần', 'giám định y khoa, giám định pháp y, điều 23', 'Các hoạt động khám giám định phục vụ mục đích hành chính, tố tụng, bảo hiểm thương mại không thuộc phạm vi thanh toán của Quỹ BHYT.'],
        ['Vật tư y tế thay thế ngoài danh mục và thuốc bổ, thực phẩm chức năng', 'vật tư ngoài danh mục, thực phẩm chức năng, thuốc bổ', 'Vật tư kỹ thuật cao chưa có trong danh mục Bộ Y tế, thực phẩm bảo vệ sức khỏe và thuốc bổ ngoài phác đồ điều trị phải do người bệnh tự chi trả.'],
        ['Chênh lệch dịch vụ tự nguyện: Khám dịch vụ, chọn bác sĩ, nằm phòng VIP', 'khám dịch vụ, chọn bác sĩ, phòng vip, chênh lệch', 'Khi người bệnh tự chọn khu khám dịch vụ, chọn giáo sư/bác sĩ đích danh hoặc nằm phòng yêu cầu, Quỹ BHYT không thanh toán phần chênh lệch dịch vụ này.'],
        ['Tự tử, tự gây thương tích hoặc vi phạm pháp luật giao thông nghiêm trọng', 'tự gây thương tích, điều 23, loại trừ', 'Các chi phí đã được ngân sách nhà nước chi trả hoặc thuộc trường hợp loại trừ đặc thù theo Khoản 1, 8, 9 Điều 23 không được Quỹ BHYT thanh toán trùng.'],
        ['Thử nghiệm lâm sàng và nghiên cứu khoa học', 'thử nghiệm lâm sàng, nghiên cứu khoa học, điều 23', 'Chi phí khám chữa bệnh nằm trong chương trình thử nghiệm lâm sàng, nghiên cứu khoa học do đơn vị nghiên cứu tài trợ không thuộc phạm vi chi trả của Quỹ BHYT.']
    ];
    for (const [td, tk, nd] of nhom23) add('LUAT_23', 'Các trường hợp không chi trả (Điều 23)', td, tk, nd, 'Điều 23 Luật BHYT (sửa đổi bởi Luật 51/2024/QH15)');

    // Nhóm 7: Điều 28 - Thủ tục KCB, CCCD/VNeID & Cấp cứu 24/7 (10 mục)
    const nhom28 = [
        ['Sử dụng CCCD gắn chip thay thế hoàn toàn thẻ BHYT giấy', 'cccd gắn chip, không cần thẻ giấy, thủ tục khám, điều 28', 'Người dân chỉ cần xuất trình Căn cước công dân gắn chip đã tích hợp dữ liệu BHYT tại quầy tiếp nhận mà không cần mang theo thẻ BHYT giấy và giấy tờ tùy thân bổ sung.'],
        ['Sử dụng ứng dụng VNeID mức độ 2 và VssID khi đi khám BHYT', 'vneid mức 2, vssid, thẻ bhyt điện tử, điều 28', 'Hình ảnh thẻ BHYT tích hợp trên ứng dụng VNeID mức độ 2 hoặc VssID có giá trị pháp lý tương đương thẻ giấy khi làm thủ tục khám chữa bệnh trên toàn quốc.'],
        ['Quyền lợi đi cấp cứu trái tuyến 24/7 tại mọi cơ sở y tế', 'cấp cứu 24/7, cấp cứu trái tuyến, hưởng đúng tuyến, điều 28', 'Trong tình trạng cấp cứu, người bệnh được tiếp nhận điều trị tại bất kỳ cơ sở y tế nào (kể cả trái tuyến Cấp Chuyên sâu) và hưởng 100% mức hưởng thẻ như đúng tuyến.'],
        ['Thời hạn xuất trình thẻ BHYT / CCCD trong trường hợp cấp cứu', 'xuất trình thẻ trước khi ra viện, cấp cứu quên thẻ', 'Nếu vào viện cấp cứu chưa kịp mang theo CCCD/thẻ BHYT, người bệnh hoặc người nhà phải xuất trình trước khi kết thúc đợt điều trị (trước khi ra viện) để được bệnh viện khấu trừ BHYT ngay.'],
        ['Xử lý khi cấp cứu mất ý thức không kịp trình thẻ trước khi ra viện', 'mất ý thức, bất tỉnh, chưa kịp trình thẻ, thanh toán trực tiếp', 'Trường hợp cấp cứu nguy kịch mất ý thức hoặc chưa kịp xuất trình thông tin BHYT trước lúc ra viện, người bệnh giữ toàn bộ chứng từ gốc có mộc đỏ để nộp hồ sơ thanh toán trực tiếp tại cơ quan BHXH.'],
        ['Thủ tục khám chữa bệnh BHYT cho trẻ em dưới 6 tuổi chưa có thẻ', 'trẻ dưới 6 tuổi, giấy khai sinh, giấy chứng sinh, điều 28', 'Trẻ em dưới 6 tuổi chưa kịp cấp thẻ BHYT vẫn được hưởng 100% quyền lợi khi xuất trình Giấy chứng sinh hoặc Giấy khai sinh bản chính/bản sao trích lục.'],
        ['Thủ tục khám BHYT cho người hiến bộ phận cơ thể ngay sau khi hiến', 'hiến tạng, hiến bộ phận cơ thể, giấy ra viện', 'Người đã hiến bộ phận cơ thể người nếu cần điều trị ngay sau khi hiến mà chưa có thẻ BHYT thì xuất trình Giấy ra viện do cơ sở lấy bộ phận cơ thể cấp để hưởng quyền lợi BHYT.'],
        ['Khám chữa bệnh BHYT ngoài giờ hành chính, Thứ 7 và Chủ nhật', 'ngoài giờ hành chính, thứ 7, chủ nhật, khám cuối tuần', 'Nếu cơ sở y tế có thông báo tổ chức khám BHYT vào ngày nghỉ, ngày lễ, Thứ 7/Chủ nhật và đã đăng ký với cơ quan BHXH thì người bệnh vẫn được Quỹ BHYT thanh toán đúng quyền lợi (chỉ tự trả phụ thu khám ngoài giờ nếu bệnh viện có niêm yết công khai).'],
        ['Kiểm tra tính hợp lệ của thẻ BHYT trên Cổng giám định trước khi đi khám', 'kiểm tra hạn thẻ, cổng giám định, lỗi dữ liệu thẻ', 'Người dân nên mở VssID/VNeID kiểm tra hạn sử dụng thẻ và tình trạng liên thông CCCD trước khi đi khám để tránh gián đoạn quyền lợi do thẻ hết hạn hoặc sai lệch số CCCD.'],
        ['Quy định tiếp nhận người bệnh cấp cứu không phân biệt giờ giấc', 'tiếp nhận cấp cứu, không từ chối, 24/7', 'Mọi bệnh viện công lập và tư nhân có khoa Cấp cứu đều phải tiếp nhận cấp cứu 24/7 không phân biệt đúng tuyến hay trái tuyến, không được yêu cầu đóng tiền đặt cọc mới cấp cứu.']
    ];
    for (const [td, tk, nd] of nhom28) add('LUAT_28', 'Thủ tục KCB & Cấp cứu 24/7 (Điều 28)', td, tk, nd, 'Điều 28 Luật BHYT & Nghị định 188/2025/NĐ-CP');

    // Nhóm 8: Điều 16 & 26 - Hiệu lực thẻ 30 ngày, Gia hạn & Đổi nơi ĐK (10 mục)
    const nhom16 = [
        ['Mua BHYT lần đầu hôm nay thì ngày mai có sử dụng liền được không?', 'mua bhyt lần đầu, 30 ngày, dùng liền, ngày mai, điều 16', 'KHÔNG dùng ngay ngày mai được. Theo Điều 16 Luật BHYT, người tham gia BHYT hộ gia đình tự đóng lần đầu hoặc gián đoạn từ 03 tháng trở lên thì thẻ chỉ có giá trị sử dụng SAU 30 NGÀY kể từ ngày đóng tiền.'],
        ['Gia hạn thẻ BHYT liên tục trước khi hết hạn có phải chờ 30 ngày không?', 'gia hạn liên tục, nối tiếp ngay, không chờ 30 ngày', 'KHÔNG phải chờ. Nếu đóng tiền gia hạn trước khi thẻ cũ hết hạn (hoặc gián đoạn dưới 03 tháng trong năm tài chính), thẻ BHYT có giá trị sử dụng nối tiếp ngay không gián đoạn.'],
        ['Thời điểm có hiệu lực của thẻ BHYT nhóm người lao động đóng qua công ty', 'bhyt công ty, người lao động, đóng bảo hiểm xã hội, hiệu lực ngay', 'Đối với người lao động đóng BHYT bắt buộc cùng BHXH tại doanh nghiệp, thẻ BHYT có giá trị sử dụng ngay từ ngày đóng BHYT (không phải chờ 30 ngày như hộ gia đình mua mới).'],
        ['Gián đoạn đóng BHYT bao lâu thì bị mất mốc 5 năm liên tục?', 'gián đoạn 3 tháng, mất 5 năm liên tục, quá 3 tháng', 'Nếu thời gian gián đoạn giữa 2 lần đóng BHYT không quá 03 tháng thì vẫn được cộng dồn thời gian 5 năm liên tục; nếu gián đoạn từ trên 03 tháng trở lên sẽ phải tính lại mốc 5 năm từ đầu.'],
        ['Thủ tục đổi nơi đăng ký khám chữa bệnh ban đầu vào 15 ngày đầu mỗi quý', 'đổi nơi đăng ký, 15 ngày đầu quý, mẫu tk1-ts, điều 26', 'Người tham gia BHYT được quyền thay đổi cơ sở ĐK KCB ban đầu trong 15 ngày đầu của mỗi quý (tháng 1, 4, 7, 10) bằng Mẫu TK1-TS trực tuyến qua Cổng DVC BHXH hoặc trực tiếp tại cơ quan BHXH.'],
        ['Mất thẻ BHYT giấy có cần đi xin cấp lại không?', 'mất thẻ giấy, cấp lại thẻ, dùng cccd', 'Không bắt buộc phải cấp lại thẻ giấy vì CCCD gắn chip và VNeID mức 2 đã thay thế hoàn toàn thẻ BHYT giấy. Nếu vẫn cần bản điện tử/bản in có thể tra cứu trên VssID hoặc yêu cầu cấp lại trực tuyến.'],
        ['Sai họ tên, ngày sinh hoặc số CCCD trên thẻ BHYT xử lý ra sao?', 'sai thông tin thẻ, đồng bộ cccd, điều chỉnh thông tin', 'Khi thông tin thẻ BHYT lệch với CCCD (sai ngày sinh, thiếu đồng bộ số định danh), người dân gửi Tờ khai TK1-TS kèm ảnh chụp CCCD qua Cổng DVC hoặc nộp đơn nhóm Gia hạn/Chuyển đổi thông tin (giải quyết trong 3-5 ngày làm việc).'],
        ['Mức đóng BHYT hộ gia đình và chính sách giảm trừ thành viên thứ 2, 3, 4, 5', 'mức đóng hộ gia đình, giảm trừ thành viên, 4.5%', 'Thành viên thứ nhất đóng 4,5% mức tham chiếu; người thứ 2 đóng 70%, người thứ 3 đóng 60%, người thứ 4 đóng 50%, từ người thứ 5 trở đi chỉ đóng 40% mức đóng của người thứ nhất.'],
        ['Học sinh, sinh viên đóng BHYT theo trường học có được hỗ trợ ngân sách?', 'bhyt học sinh sinh viên, hỗ trợ 30%, 50%', 'Học sinh, sinh viên được ngân sách nhà nước hỗ trợ tối thiểu 30% mức đóng (nhiều địa phương và chính sách mới hỗ trợ cao hơn), thẻ cấp theo năm học hoặc 12 tháng liên tục.'],
        ['Kiểm tra thời hạn sử dụng thẻ BHYT sắp hết hạn để tránh gián đoạn', 'hết hạn thẻ, gia hạn online, cổng dịch vụ công', 'Người dân có thể gia hạn thẻ BHYT hộ gia đình trực tuyến qua Cổng Dịch vụ công Quốc gia hoặc ứng dụng ngân hàng trước ngày hết hạn ít nhất 5-7 ngày để bảo toàn liên tục 5 năm.']
    ];
    for (const [td, tk, nd] of nhom16) add('LUAT_16', 'Hiệu lực 30 ngày, Gia hạn & Đổi nơi ĐK (Điều 16, 26)', td, tk, nd, 'Điều 16 & Điều 26 Luật BHYT (sửa đổi Luật 51/2024/QH15)');

    // Nhóm 9: Điều 31 & Thông tư 22/2024 - Thanh toán trực tiếp / Hoàn tiền (10 mục)
    const nhom31 = [
        ['4 điều kiện luật định để được BHXH thanh toán trực tiếp (Hoàn tiền BHYT)', '4 điều kiện hoàn tiền, thanh toán trực tiếp, mộc đỏ, điều 31', 'BHXH chỉ hoàn tiền trực tiếp trong 4 trường hợp: (1) Cấp cứu mất ý thức chưa kịp trình thẻ; (2) Tự mua thuốc/vật tư BHYT do bệnh viện hết hàng theo TT 22/2024/TT-BYT; (3) Lỗi hệ thống/dữ liệu thẻ không do lỗi người dân; (4) Khám tại cơ sở chưa ký hợp đồng BHYT theo luật định.'],
        ['Bệnh viện hết thuốc trong danh mục phải tự mua ngoài theo Thông tư 22/2024/TT-BYT', 'bệnh viện hết thuốc, mua thuốc ngoài, thông tư 22/2024, hoàn tiền', 'Thông tư 22/2024/TT-BYT quy định: nếu thuốc hiếm hoặc thiết bị y tế loại C, D thuộc danh mục BHYT nhưng bệnh viện không có sẵn do đang đấu thầu và không thể chuyển người bệnh, bác sĩ kê đơn mua tại nhà thuốc có hóa đơn hợp pháp thì BHXH sẽ thanh toán trực tiếp lại cho người bệnh.'],
        ['Chứng từ bắt buộc khi nộp hồ sơ đề nghị hoàn tiền BHYT (Thanh toán trực tiếp)', 'hồ sơ hoàn tiền, giấy ra viện mộc đỏ, hóa đơn gốc, số tài khoản', 'Hồ sơ gồm: Đơn đề nghị thanh toán trực tiếp, bản chụp CCCD/thẻ BHYT, Giấy ra viện/Phiếu khám có dấu mộc đỏ, Hóa đơn tài chính gốc + Bảng kê chi phí (Mẫu 01/BV, 02/BV), Giấy xác nhận hết thuốc (nếu áp dụng TT 22/2024) và số tài khoản ngân hàng chính chủ.'],
        ['Thời hạn giải quyết hồ sơ hoàn tiền trực tiếp tại cơ quan BHXH (40 ngày)', 'thời hạn 40 ngày, hoàn tiền bao lâu, sla hoàn tiền', 'Theo quy định của BHXH Việt Nam, thời hạn thẩm định và chi trả thanh toán trực tiếp tối đa là 40 ngày kể từ ngày cơ quan BHXH nhận đủ hồ sơ hợp lệ.'],
        ['Trường hợp tự ý khám dịch vụ hoặc cố ý không trình CCCD có được hoàn tiền không?', 'tự ý khám dịch vụ, không trình thẻ, không hoàn tiền', 'KHÔNG được hoàn tiền. Dù người bệnh giữ đầy đủ hóa đơn đỏ và giấy ra viện có mộc đỏ nhưng nguyên nhân là tự ý chọn khám dịch vụ theo yêu cầu hoặc tự ý không xuất trình CCCD/VNeID thì BHXH từ chối thanh toán trực tiếp.'],
        ['Hoàn tiền khi thẻ BHYT bị lỗi dữ liệu hoặc tạm khóa không do lỗi người dân', 'lỗi dữ liệu thẻ, thẻ tạm khóa, hoàn tiền', 'Nếu tại thời điểm khám, hệ thống cổng giám định lỗi hoặc cơ quan quản lý chưa kịp cập nhật dữ liệu đóng tiền khiến người bệnh phải tự ứng trả 100%, người bệnh giữ hóa đơn gốc để BHXH hoàn trả đúng mức hưởng.'],
        ['Mức hoàn tiền đối với thuốc/vật tư tự mua ngoài theo Thông tư 22/2024', 'mức giá hoàn tiền, giá trúng thầu, thông tư 22/2024', 'Cơ quan BHXH thanh toán theo giá ghi trên hóa đơn hợp pháp của người bệnh nhưng không vượt quá giá thanh toán BHYT tại thời điểm gần nhất cơ sở y tế đã trúng thầu (hoặc giá trúng thầu địa phương) nhân với mức hưởng thẻ.'],
        ['Thanh toán trực tiếp khi khám tại cơ sở y tế chưa ký hợp đồng BHYT', 'chưa ký hợp đồng bhyt, hoàn tiền mức trần, điều 31', 'Trường hợp khám chữa bệnh tại cơ sở chưa ký hợp đồng KCB BHYT (không phải cấp cứu), mức thanh toán trực tiếp được tính theo chi phí thực tế nhưng không vượt quá khung trần quy định theo tuyến cơ sở.'],
        ['Nộp hồ sơ đề nghị hoàn tiền BHYT ở đâu tại TP.HCM?', 'nộp hồ sơ hoàn tiền ở đâu, bhxh quận huyện, dịch vụ công', 'Người dân có thể nộp hồ sơ tại cơ quan BHXH quận/huyện/TP. Thủ Đức nơi cư trú hoặc nơi phát hành thẻ BHYT, hoặc nộp trực tuyến qua Cổng Dịch vụ công và theo dõi tiến độ xử lý.'],
        ['Quyền khiếu nại khi bị bệnh viện áp sai mức hưởng % hoặc từ chối BHYT', 'khiếu nại mức hưởng, từ chối thanh toán, bảng kê 01/bv, 02/bv', 'Nếu phát hiện bệnh viện tính nhầm tỷ lệ hưởng (VD cấp cứu nhưng áp trái tuyến 32%) hoặc từ chối thanh toán trái quy định, người bệnh giữ Bảng kê chi phí (Mẫu 01/BV, 02/BV) và biên lai để gửi đơn khiếu nại tới BHXH/Bệnh viện đối chiếu.']
    ];
    for (const [td, tk, nd] of nhom31) add('LUAT_31', 'Thanh toán trực tiếp / Hoàn tiền (Điều 31 & TT 22/2024)', td, tk, nd, 'Điều 31 Luật BHYT & Thông tư 22/2024/TT-BYT');

    // Nhóm 10: 5 năm liên tục, Miễn cùng chi trả & Chênh lệch BV tư nhân (10 mục)
    const nhom5Nam = [
        ['Điều kiện hưởng miễn cùng chi trả 100% khi tham gia BHYT đủ 5 năm liên tục', '5 năm liên tục, miễn cùng chi trả, 6 tháng lương cơ sở, 100%', 'Người bệnh phải đồng thời đạt 3 điều kiện: (1) Tham gia BHYT từ đủ 5 năm liên tục trở lên; (2) Tổng số tiền cùng chi trả chi phí KCB đúng tuyến trong năm tài chính vượt quá 6 lần mức tham chiếu/lương cơ sở; (3) Đi khám chữa bệnh đúng tuyến/thông tuyến hợp lệ.'],
        ['Cách tính mốc 6 tháng lương cơ sở (Mức tham chiếu) miễn cùng chi trả', '6 tháng lương cơ sở, 14.040.000, mức tham chiếu', 'Với mức lương cơ sở 2.340.000 đ/tháng, ngưỡng 6 tháng là 14.040.000 đ/năm. Phần chi phí cùng chi trả (20% của thẻ mã 4) vượt mốc này trong năm sẽ được Quỹ BHYT hoàn lại và miễn cùng chi trả đến hết ngày 31/12 năm đó.'],
        ['Thủ tục xin cấp Giấy chứng nhận không cùng chi trả trong năm', 'giấy chứng nhận không cùng chi trả, biên lai, bhxh', 'Khi tổng biên lai cùng chi trả đúng tuyến trong năm vượt 6 tháng lương cơ sở, người bệnh mang toàn bộ biên lai thu tiền cùng chi trả và CCCD nộp cơ quan BHXH để được cấp Giấy chứng nhận không cùng chi trả và nhận lại phần vượt.'],
        ['Miễn cùng chi trả 5 năm liên tục có áp dụng cho phần ngoài danh mục và phòng VIP không?', '5 năm liên tục, ngoài danh mục, phòng vip, không miễn', 'KHÔNG. Giấy chứng nhận không cùng chi trả chỉ miễn phần 20% (hoặc 5%) đồng chi trả TRONG PHẠM VI danh mục BHYT; không áp dụng cho thuốc ngoài danh mục, vật tư vượt trần hay chênh lệch phòng dịch vụ VIP.'],
        ['Cách tính viện phí tại Bệnh viện Tư nhân / Quốc tế có ký hợp đồng BHYT', 'viện phí tư nhân, chênh lệch dịch vụ, khung giá nhà nước, nghị định 188/2025', 'Tại bệnh viện tư nhân (Hoàn Mỹ, Tâm Anh, Vinmec, Gia An 115...), tổng hóa đơn gồm 2 phần: (1) Khung giá BHYT Nhà nước (Quỹ BHYT trả 80%/95%/100% phần này); (2) Chênh lệch dịch vụ tư nhân (người bệnh tự trả 100%).'],
        ['Mẹo tránh sốc viện phí trước khi nhập viện hoặc phẫu thuật', 'sốc viện phí, bảng kê chi phí, hỏi bác sĩ trước mổ', 'Trước khi ký cam kết phẫu thuật/nhập viện, người bệnh nên yêu cầu tư vấn rõ: khoản nào thuộc danh mục BHYT, khoản nào là vật tư kỹ thuật cao vượt trần hoặc dịch vụ tự nguyện ngoài BHYT.'],
        ['Kiểm tra Bảng kê chi phí khám chữa bệnh (Mẫu 01/BV ngoại trú, 02/BV nội trú)', 'mẫu 01/bv, mẫu 02/bv, bảng kê chi phí, vật tư y tế', 'Khi thanh toán ra viện, người bệnh có quyền nhận Bảng kê chi phí chi tiết tách rõ 3 cột: Quỹ BHYT thanh toán, Người bệnh cùng chi trả và Người bệnh tự trả (ngoài danh mục) để đối chiếu chính sách.'],
        ['Chế độ bảo lưu thời gian 5 năm liên tục khi nghỉ việc chuyển công ty', 'nghỉ việc, chuyển công ty, bảo lưu 5 năm, gián đoạn dưới 3 tháng', 'Khi nghỉ việc chờ việc mới, người lao động nên chủ động mua BHYT hộ gia đình trong vòng dưới 03 tháng kể từ ngày thẻ cũ hết hạn để không bị gián đoạn mốc 5 năm liên tục.'],
        ['Quy định thanh toán thuốc điều trị ung thư có tỷ lệ thanh toán 50% - 70%', 'thuốc ung thư, tỷ lệ 50%, danh mục thuốc đặc trị', 'Một số thuốc đích, thuốc miễn dịch điều trị ung thư đắt tiền trong danh mục Bộ Y tế có quy định tỷ lệ thanh toán riêng (VD 50% hoặc 70%) trước khi nhân với mức hưởng thẻ BHYT.'],
        ['Cập nhật tổng hợp chính sách BHYT áp dụng tại thời điểm 16/03/2026', 'chính sách 16/03/2026, luật 51/2024, nghị định 188/2025, nghị quyết 261/2025', 'Tại 16/03/2026, hệ thống pháp luật BHYT áp dụng đồng thời: Luật 51/2024/QH15 (3 cấp chuyên môn, thông tuyến Cấp Ban đầu & Cơ bản toàn quốc), Thông tư 01/2025/TT-BYT (62 bệnh hiếm lên thẳng), Thông tư 22/2024/TT-BYT (hoàn tiền mua thuốc ngoài), Nghị định 188/2025/NĐ-CP và Nghị quyết 261/2025/QH15.']
    ];
    for (const [td, tk, nd] of nhom5Nam) add('LUAT_22', '5 năm liên tục & Chênh lệch BV tư nhân', td, tk, nd, 'Điều 22 Luật BHYT, NĐ 188/2025/NĐ-CP & NQ 261/2025/QH15');

    return items;
}

async function napQuyDinhBHYT(client) {
    console.log('4) Nạp kho Quy định & Tri thức BHYT (QUY_DINH_BHYT — 112 bản ghi)...');
    const items = taoDanhSachQuyDinhBHYT();
    let inserted = 0;
    for (const qd of items) {
        const res = await client.query(
            `INSERT INTO QUY_DINH_BHYT (ma_quy_dinh, ma_dieu_luat, tieu_de, nhom_chu_de, tu_khoa, noi_dung_chi_tiet, trich_dan_nguon)
             VALUES ($1,$2,$3,$4,$5,$6,$7)
             ON CONFLICT (ma_quy_dinh) DO NOTHING`,
            [qd.maQD, qd.maDieuLuat, qd.tieuDe, qd.nhomChuDe, qd.tuKhoa, qd.noiDungChiTiet, qd.trichDanNguon]
        );
        inserted += res.rowCount;
    }
    console.log(`   -> Đã chèn thêm ${inserted} bản ghi QUY_DINH_BHYT.`);
}

// =========================================================================
// 5. NGƯỜI DÂN, HỒ SƠ BHYT & TÀI KHOẢN CÔNG DÂN (>= 108 BẢN GHI MẪU THỰC TẾ)
// =========================================================================
const HO_VN = ['Nguyễn', 'Trần', 'Lê', 'Phạm', 'Hoàng', 'Huỳnh', 'Phan', 'Vũ', 'Võ', 'Đặng', 'Bùi', 'Đỗ', 'Hồ', 'Ngô', 'Dương', 'Lý', 'Trương', 'Đinh'];
const DEM_NAM = ['Văn', 'Minh', 'Quốc', 'Hoàng', 'Gia', 'Đức', 'Thanh', 'Hữu', 'Tuấn', 'Công', 'Ngọc', 'Quang'];
const TEN_NAM = ['Hùng', 'Dũng', 'Nam', 'Khang', 'Phúc', 'Long', 'Tài', 'Bảo', 'Huy', 'Kiên', 'Phong', 'Thịnh', 'Đạt', 'Sơn', 'Tùng', 'Vinh', 'Khoa', 'Hải'];
const DEM_NU = ['Thị', 'Ngọc', 'Thu', 'Thanh', 'Minh', 'Kim', 'Hoài', 'Phương', 'Thúy', 'Mỹ', 'Khánh', 'Bích'];
const TEN_NU = ['Lan', 'Hương', 'Trang', 'Linh', 'Thảo', 'Hà', 'Mai', 'Vy', 'Ngân', 'Yến', 'Nhi', 'Quỳnh', 'Châu', 'Anh', 'Tâm', 'Hạnh', 'Trâm', 'Loan'];

const DUONG_TPHCM_THEO_QUAN = [
    ['Quận 1', 'Hai Bà Trưng', 'Lê Lợi', 'Nguyễn Thị Minh Khai', 'Trần Hưng Đạo'],
    ['Quận 3', 'Cách Mạng Tháng 8', 'Võ Văn Tần', 'Nguyễn Đình Chiểu', 'Pasteur'],
    ['Quận 4', 'Hoàng Diệu', 'Tôn Đản', 'Đoàn Văn Bơ', 'Bến Vân Đồn'],
    ['Quận 5', 'Nguyễn Trãi', 'Hồng Bàng', 'Trần Phú', 'An Dương Vương'],
    ['Quận 6', 'Hậu Giang', 'Kinh Dương Vương', 'Minh Phụng', 'Bà Hom'],
    ['Quận 7', 'Nguyễn Thị Thập', 'Huỳnh Tấn Phát', 'Nguyễn Văn Linh', 'Lê Văn Lương'],
    ['Quận 8', 'Phạm Thế Hiển', 'Tạ Quang Bửu', 'Dương Bá Trạc', 'Âu Dương Lân'],
    ['Quận 10', 'Ba Tháng Hai', 'Sư Vạn Hạnh', 'Tô Hiến Thành', 'Thành Thái'],
    ['Quận 11', 'Lạc Long Quân', 'Bình Thới', 'Minh Phụng', 'Hàn Hải Nguyên'],
    ['Quận 12', 'Nguyễn Ảnh Thủ', 'Lê Văn Khương', 'Tô Ký', 'Hà Huy Giáp'],
    ['Quận Bình Thạnh', 'Xô Viết Nghệ Tĩnh', 'Nơ Trang Long', 'Phan Đăng Lưu', 'Bạch Đằng'],
    ['Quận Bình Tân', 'Tỉnh lộ 10', 'Tên Lửa', 'Hương lộ 2', 'Lê Trọng Tấn'],
    ['Quận Gò Vấp', 'Quang Trung', 'Phan Văn Trị', 'Nguyễn Oanh', 'Lê Đức Thọ'],
    ['Quận Phú Nhuận', 'Phan Xích Long', 'Hoàng Văn Thụ', 'Nguyễn Kiệm', 'Huỳnh Văn Bánh'],
    ['Quận Tân Bình', 'Cộng Hòa', 'Trường Chinh', 'Lạc Long Quân', 'Hoàng Hoa Thám'],
    ['Quận Tân Phú', 'Lũy Bán Bích', 'Tân Kỳ Tân Quý', 'Âu Cơ', 'Vườn Lài'],
    ['Thành phố Thủ Đức', 'Võ Văn Ngân', 'Phạm Văn Đồng', 'Lê Văn Việt', 'Đỗ Xuân Hợp'],
    ['Huyện Bình Chánh', 'Nguyễn Hữu Trí', 'Quốc lộ 50', 'Vĩnh Lộc', 'Trần Đại Nghĩa'],
    ['Huyện Cần Giờ', 'Duyên Hải', 'Rừng Sác', 'Đào Cử', 'Lương Văn Nho'],
    ['Huyện Củ Chi', 'Tỉnh lộ 8', 'Quốc lộ 22', 'Nguyễn Văn Khạ', 'Liêu Bình Hương'],
    ['Huyện Hóc Môn', 'Lý Thường Kiệt', 'Song Hành QL22', 'Nguyễn Ảnh Thủ', 'Đặng Thúc Vịnh'],
    ['Huyện Nhà Bè', 'Huỳnh Tấn Phát', 'Nguyễn Bình', 'Lê Văn Lương', 'Phạm Hữu Lầu']
];

const NOI_DK_BAN_DAU_MẪU = [
    'Bệnh viện Quận Bình Thạnh',
    'Bệnh viện Quận 1',
    'Bệnh viện Quận 3',
    'Bệnh viện Quận 4',
    'Bệnh viện Quận 5',
    'Bệnh viện Quận 6',
    'Bệnh viện Quận 7',
    'Bệnh viện Quận 8',
    'Bệnh viện Quận 11',
    'Bệnh viện Quận 12',
    'Bệnh viện Quận Gò Vấp',
    'Bệnh viện Quận Phú Nhuận',
    'Bệnh viện Quận Tân Bình',
    'Bệnh viện Quận Tân Phú',
    'Bệnh viện Quận Bình Tân',
    'Bệnh viện Thành phố Thủ Đức',
    'Bệnh viện Lê Văn Thịnh',
    'Bệnh viện Huyện Bình Chánh',
    'Bệnh viện Huyện Củ Chi',
    'Bệnh viện Đa khoa Khu vực Hóc Môn',
    'Bệnh viện Huyện Nhà Bè',
    'Bệnh viện Huyện Cần Giờ',
    'Bệnh viện Đa khoa Hoàn Mỹ Sài Gòn',
    'Bệnh viện Đa khoa Xuyên Á',
    'Bệnh viện Nhân Dân Gia Định',
    'Trung tâm Y tế Quận 10'
];

const MA_DOI_TUONG_THE = [
    { prefix: 'GD', maQL: '4', muc: 80, moTa: 'Hộ gia đình' },
    { prefix: 'DN', maQL: '4', muc: 80, moTa: 'Người lao động doanh nghiệp' },
    { prefix: 'HS', maQL: '4', muc: 80, moTa: 'Học sinh - Sinh viên' },
    { prefix: 'HT', maQL: '3', muc: 95, moTa: 'Người hưởng lương hưu' },
    { prefix: 'CN', maQL: '3', muc: 95, moTa: 'Hộ cận nghèo' },
    { prefix: 'TE', maQL: '1', muc: 100, moTa: 'Trẻ em dưới 6 tuổi' },
    { prefix: 'CC', maQL: '1', muc: 100, moTa: 'Người có công cách mạng' },
    { prefix: 'HN', maQL: '2', muc: 100, moTa: 'Hộ nghèo / Bảo trợ xã hội' },
    { prefix: 'QN', maQL: '5', muc: 100, moTa: 'Lực lượng vũ trang' }
];

async function napNguoiDanVaHoSoBHYT(client) {
    console.log('5) Nạp Người dân, Hồ sơ BHYT & Tài khoản công dân (>= 108 hồ sơ mẫu thật)...');

    const danhSachCCCD = ['079203001234']; // Giữ lại Lê Minh Tuấn cho tham chiếu
    let insND = 0, insHS = 0, insTK = 0;

    // Đảm bảo tên đăng nhập không bị chèn trùng nếu bảng TAI_KHOAN chưa có unique index
    const existingUsersRes = await client.query(`SELECT LOWER(TEN_DANG_NHAP) AS u FROM TAI_KHOAN`);
    const existingUsers = new Set(existingUsersRes.rows.map(r => r.u));

    const TOTAL_CITIZENS = 108;
    for (let i = 1; i <= TOTAL_CITIZENS; i++) {
        const isMale = i % 2 === 1;
        const ho = HO_VN[(i * 3) % HO_VN.length];
        const dem = isMale ? DEM_NAM[(i * 5) % DEM_NAM.length] : DEM_NU[(i * 5) % DEM_NU.length];
        const ten = isMale ? TEN_NAM[(i * 7) % TEN_NAM.length] : TEN_NU[(i * 7) % TEN_NU.length];
        const hoVaTen = `${ho} ${dem} ${ten}`;

        const dtObj = MA_DOI_TUONG_THE[i % MA_DOI_TUONG_THE.length];
        let tuoi = 22 + ((i * 11) % 48);
        if (dtObj.prefix === 'TE') tuoi = 2 + (i % 4);
        else if (dtObj.prefix === 'HT') tuoi = 61 + (i % 16);
        else if (dtObj.prefix === 'HS') tuoi = 14 + (i % 8);
        else if (dtObj.prefix === 'CC') tuoi = 68 + (i % 12);

        const namSinh = Math.max(1945, 2026 - tuoi);
        const maTinhCCCD = i % 9 === 0 ? '074' : (i % 11 === 0 ? '075' : '079'); // ~80% TP.HCM, ~20% Bình Dương/Đồng Nai đang sống tại TP.HCM
        const maGioiTinhNam = (namSinh >= 2000 ? (isMale ? '2' : '3') : (isMale ? '0' : '1'));
        const cccd = `${maTinhCCCD}${maGioiTinhNam}${String(namSinh).slice(-2)}${String(100000 + i * 37).slice(-6)}`;
        danhSachCCCD.push(cccd);

        const quanRow = DUONG_TPHCM_THEO_QUAN[(i - 1) % DUONG_TPHCM_THEO_QUAN.length];
        const quan = quanRow[0];
        const duong = quanRow[1 + (i % (quanRow.length - 1))];
        const soNha = 12 + ((i * 19) % 480);
        const diaChi = `${soNha} ${duong}, ${quan}, TP. Hồ Chí Minh`;

        const dauSo = ['090', '091', '093', '097', '098', '038', '070', '083'][i % 8];
        const sdt = `${dauSo}${String(2100000 + i * 19731).slice(-7)}`;

        const rND = await client.query(
            `INSERT INTO NGUOI_DAN (MA_DINH_DANH, HO_VA_TEN, TUOI, GIOI_TINH, SDT, DIA_CHI)
             VALUES ($1,$2,$3,$4,$5,$6)
             ON CONFLICT (MA_DINH_DANH) DO NOTHING`,
            [cccd, hoVaTen, tuoi, isMale ? 'Nam' : 'Nữ', sdt, diaChi]
        );
        insND += rND.rowCount;

        const maThe = `${dtObj.prefix}${dtObj.maQL}79${String(1000000000 + i * 7919).slice(-10)}`;
        const noiDK = NOI_DK_BAN_DAU_MẪU[(i - 1) % NOI_DK_BAN_DAU_MẪU.length];
        const du5Nam = dtObj.prefix !== 'TE' && (i % 3 !== 0);
        const ngayDu5Nam = du5Nam ? `${2020 + (i % 5)}-${String(1 + (i % 12)).padStart(2, '0')}-01` : null;
        const mucHuong = mapMaQuyenLoiSangMucHuong(dtObj.maQL, dtObj.muc);
        const lichSuText = `Đối tượng ${dtObj.moTa} (Mã quyền lợi ${dtObj.maQL} — hưởng ${mucHuong}%). ĐK ban đầu: ${noiDK}.${du5Nam ? ' Đã đủ mốc 5 năm liên tục.' : ''}`;

        const rHS = await client.query(
            `INSERT INTO HO_SO_BHYT (
                MA_THE_BHYT, MA_DINH_DANH, MUC_HUONG_CO_BAN, NOI_DANG_KY_KCB,
                LICH_SU_HUONG_QUYEN_LOI, MA_QUYEN_LOI, DU_5_NAM_LIEN_TUC, NGAY_DU_5_NAM,
                HAN_SU_DUNG_TU, HAN_SU_DUNG_DEN, KHU_VUC_SINH_SONG
             ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,'2026-01-01','2026-12-31',$9)
             ON CONFLICT (MA_THE_BHYT) DO NOTHING`,
            [maThe, cccd, mucHuong, noiDK, lichSuText, dtObj.maQL, du5Nam, ngayDu5Nam, `${quan}, TP. Hồ Chí Minh`]
        );
        insHS += rHS.rowCount;

        const username = `congdan${String(i).padStart(3, '0')}`;
        if (!existingUsers.has(username)) {
            await client.query(
                `INSERT INTO TAI_KHOAN (TEN_DANG_NHAP, MAT_KHAU, HO_TEN, VAI_TRO, MA_LIEN_KET)
                 VALUES ($1, '123456', $2, 'NGUOI_DAN', $3)`,
                [username, hoVaTen, cccd]
            );
            existingUsers.add(username);
            insTK++;
        }
    }

    console.log(`   -> Đã chèn thêm ${insND} NGUOI_DAN, ${insHS} HO_SO_BHYT, ${insTK} TAI_KHOAN công dân.`);
    return danhSachCCCD;
}

// =========================================================================
// 6. ĐƠN THƯ PHẢN ÁNH / HOÀN TIỀN (>= 130 ĐƠN TRẢI ĐỀU 5 NHÓM, 5 TRẠNG THÁI, 6 THÁNG)
// =========================================================================
const MAU_DON_THEO_5_NHOM = [
    // Nhóm 0: Đề nghị thanh toán trực tiếp chi phí BHYT (Hoàn tiền)
    [
        ['Đề nghị thanh toán trực tiếp tiền thuốc tự mua ngoài theo TT 22/2024', 'Tôi điều trị nội trú tại {BV}, bác sĩ kê thuốc kháng sinh đặc trị thuộc danh mục BHYT nhưng khoa Dược hết thuốc do chưa có kết quả đấu thầu. Tôi đã mua ngoài theo đơn chỉ định với hóa đơn tài chính hợp lệ {TIEN} và có giấy xác nhận hết thuốc đóng mộc đỏ của bệnh viện. Đề nghị BHXH hoàn tiền trực tiếp vào tài khoản.'],
        ['Đề nghị hoàn tiền BHYT đợt cấp cứu tai nạn chưa kịp xuất trình CCCD', 'Ngày {NGAY}, tôi bị tai nạn giao thông được người đi đường đưa vào cấp cứu tại {BV} trong tình trạng choáng mất ý thức nên chưa kịp xuất trình CCCD/VNeID trước khi xuất viện. Tôi đã thanh toán tạm ứng {TIEN} và còn giữ đầy đủ Giấy ra viện mộc đỏ, Bảng kê Mẫu 02/BV cùng biên lai gốc.'],
        ['Thanh toán trực tiếp chi phí tự mua vật tư y tế loại C theo Thông tư 22/2024', 'Khi phẫu thuật tại {BV}, bệnh viện tạm hết vật tư tiêu hao kỹ thuật loại C trong danh mục BHYT nên gia đình phải mua bên ngoài theo chỉ định bác sĩ hết {TIEN}. Hồ sơ đính kèm hóa đơn VAT, biên bản xác nhận của khoa và giấy ra viện đóng dấu đỏ.'],
        ['Hoàn tiền khám chữa bệnh do lỗi đồng bộ dữ liệu thẻ BHYT trên Cổng giám định', 'Tôi đã đóng gia hạn thẻ BHYT hộ gia đình trước hạn nhưng khi đi khám tại {BV} hệ thống báo thẻ đang tạm khóa dữ liệu nên tôi phải tự trả {TIEN}. Nay dữ liệu thẻ đã cập nhật lại đúng hạn, kính đề nghị cơ quan BHXH giải quyết hoàn tiền trực tiếp.']
    ],
    // Nhóm 1: Yêu cầu thẩm định quyền lợi Phẫu thuật & Vật tư y tế
    [
        ['Thẩm định tỷ lệ chi trả vật tư nẹp vít phẫu thuật kết hợp xương', 'Tôi vừa phẫu thuật kết hợp xương cẳng chân tại {BV} với tổng bảng kê Mẫu 02/BV là {TIEN}. Trong đó mục nẹp vít khóa bị chuyển sang phần tự trả gần như toàn bộ. Đề nghị cơ quan chuyên môn thẩm định lại xem vật tư này có thuộc danh mục BHYT và mức trần được hưởng hay không.'],
        ['Đối chiếu quyền lợi BHYT ca phẫu thuật thay khớp gối nhân tạo', 'Người thân tôi được chỉ định phẫu thuật thay khớp gối toàn phần tại {BV}, dự toán khoảng {TIEN}. Xin cơ quan BHXH đối chiếu trước mức trần thanh toán khớp nhân tạo theo Điều 21 Luật BHYT và phần người bệnh cùng chi trả.'],
        ['Thẩm định chi phí đặt Stent mạch vành trên Bảng kê Mẫu 02/BV', 'Bố tôi nhập viện cấp cứu nhồi máu cơ tim và đặt 02 Stent phủ thuốc tại {BV} tổng chi phí {TIEN}. Xin thẩm định lại tỷ lệ thanh toán Stent thứ nhất và Stent thứ hai theo quy định vật tư kỹ thuật cao của Bộ Y tế.'],
        ['Đề nghị đối chiếu chi phí mổ đục thủy tinh thể Phaco và thủy tinh thể nhân tạo', 'Tôi mổ mắt cườm khô Phaco tại {BV}, tổng hóa đơn {TIEN}. Nhờ cán bộ chuyên môn kiểm tra giúp mức Quỹ BHYT đã thanh toán cho ca mổ và khung giá thủy tinh thể đơn tiêu trong danh mục.']
    ],
    // Nhóm 2: Đề nghị xác nhận quyền lợi Bệnh hiểm nghèo / 5 năm liên tục
    [
        ['Đề nghị cấp Giấy chứng nhận không cùng chi trả BHYT đủ 5 năm liên tục', 'Tôi tham gia BHYT liên tục từ năm 2019 đến nay (đã quá 5 năm liên tục). Trong năm nay, tổng số tiền cùng chi trả 20% đúng tuyến tại {BV} của tôi đã đạt {TIEN} (vượt mốc 6 tháng lương cơ sở 14.040.000 đ). Kính đề nghị BHXH xác nhận miễn cùng chi trả 100% và hoàn phần vượt.'],
        ['Xác nhận quyền lợi lên thẳng Cấp Chuyên sâu nhóm 62 bệnh hiếm (TT 01/2025)', 'Tôi có kết quả giải phẫu bệnh xác định ung thư tuyến giáp (thuộc danh mục 62 bệnh hiếm/hiểm nghèo theo Thông tư 01/2025/TT-BYT). Đề nghị xác nhận quyền lợi lên thẳng {BV} hưởng đủ 100% mức thẻ không cần giấy chuyển viện.'],
        ['Kiểm tra thời gian tham gia BHYT 5 năm liên tục bị gián đoạn dưới 3 tháng', 'Do chuyển đổi công ty làm việc, thẻ BHYT của tôi bị gián đoạn 45 ngày trước khi đóng nối tiếp. Tuy nhiên trên VssID đang hiển thị reset lại mốc 5 năm. Đề nghị BHXH rà soát và khôi phục mốc 5 năm liên tục theo quy định.'],
        ['Xác nhận quyền lợi chạy thận nhân tạo định kỳ không cần xin lại giấy chuyển viện', 'Mẹ tôi suy thận mạn giai đoạn cuối phải chạy thận nhân tạo 3 buổi/tuần tại {BV}. Đề nghị hướng dẫn xác nhận diện bệnh hiểm nghèo theo Thông tư 01/2025/TT-BYT để gia đình thuận tiện thanh toán BHYT định kỳ.']
    ],
    // Nhóm 3: Đề nghị gia hạn / Chuyển đổi thông tin thẻ BHYT
    [
        ['Đề nghị đổi nơi đăng ký KCB ban đầu về gần nơi cư trú trong 15 ngày đầu quý', 'Hiện gia đình tôi đã chuyển nhà sang địa bàn mới tại TP.HCM nên đi lại khám bệnh ở cơ sở cũ rất xa. Tôi nộp Mẫu TK1-TS đề nghị chuyển nơi ĐK KCB ban đầu về {BV} trong kỳ đổi tuyến đầu quý.'],
        ['Điều chỉnh sai lệch ngày sinh và đồng bộ số CCCD gắn chip trên thẻ BHYT', 'Khi đi khám tại {BV}, quét CCCD gắn chip báo không khớp dữ liệu thẻ BHYT do hồ sơ cũ còn lưu số CMND 9 số và sai ngày sinh. Tôi đã đính kèm ảnh chụp CCCD hai mặt, kính đề nghị cập nhật đồng bộ giúp tôi.'],
        ['Hỗ trợ gia hạn thẻ BHYT hộ gia đình liên tục không gián đoạn', 'Thẻ BHYT của cả 4 thành viên trong gia đình tôi sắp hết hạn vào cuối tháng này. Tôi đăng ký gia hạn nối tiếp 12 tháng để giữ quyền lợi 5 năm liên tục và áp dụng mức giảm trừ theo hộ gia đình.'],
        ['Cấp mới / cập nhật mã quyền lợi 95% cho người mới có quyết định hưởng lương hưu', 'Tôi vừa nhận Quyết định hưởng lương hưu hàng tháng nhưng thẻ BHYT trên VssID vẫn hiển thị mã quyền lợi 4 (80%). Kính đề nghị chuyển đổi sang mã HT3 hưởng 95% theo đúng đối tượng hưu trí.']
    ],
    // Nhóm 4: Khiếu nại mức hưởng / Từ chối thanh toán BHYT
    [
        ['Khiếu nại bệnh viện áp mức trái tuyến cho ca nhập viện cấp cứu (Điều 28)', 'Đêm {NGAY}, tôi đau bụng dữ dội phải nhập viện cấp cứu tại {BV} và mổ cấp cứu ngay trong đêm. Tuy nhiên khi ra viện bộ phận viện phí lại áp mức trái tuyến thay vì hưởng đúng tuyến theo Điều 28 Luật BHYT (chênh lệch {TIEN}). Đề nghị thẩm tra và giải quyết.'],
        ['Phản ánh bị từ chối tiếp nhận khám BHYT bằng ứng dụng VNeID mức độ 2', 'Khi tôi đến đăng ký khám tại {BV} và xuất trình thẻ BHYT tích hợp trên ứng dụng VNeID mức 2, quầy tiếp nhận yêu cầu bắt buộc phải có thẻ BHYT giấy mới cho hưởng BHYT. Đề nghị cơ quan chức năng kiểm tra chấn chỉnh.'],
        ['Khiếu nại không áp dụng thông tuyến Cấp Cơ bản cho thẻ BHYT đăng ký tỉnh khác', 'Thẻ BHYT của tôi đăng ký ban đầu ở tỉnh khác nhưng theo Luật 51/2024/QH15 được thông tuyến toàn quốc tại Cấp Cơ bản. Khi tôi đến khám tại {BV} lại bị tính diện tự túc {TIEN}. Kính đề nghị đối chiếu hoàn trả quyền lợi.'],
        ['Khiếu nại áp sai mức hưởng % của thẻ mã quyền lợi 3 (Hưu trí 95%)', 'Thẻ BHYT của tôi là mã HT3 hưởng 95% nhưng bảng kê thanh toán ra viện tại {BV} chỉ tính mức 80% trên tổng chi phí {TIEN}. Đính kèm Bảng kê Mẫu 02/BV và ảnh thẻ VssID đề nghị rà soát điều chỉnh.']
    ]
];

const BV_TRONG_DON = [
    'Bệnh viện Chợ Rẫy', 'Bệnh viện Nhân Dân Gia Định', 'Bệnh viện Nhân Dân 115',
    'Bệnh viện Đại học Y Dược TP.HCM', 'Bệnh viện Bình Dân', 'Bệnh viện Chấn thương Chỉnh hình',
    'Bệnh viện Ung Bướu TP.HCM', 'Bệnh viện Từ Dũ', 'Bệnh viện Hùng Vương',
    'Bệnh viện Mắt TP.HCM', 'Bệnh viện Quận Bình Thạnh', 'Bệnh viện Thành phố Thủ Đức',
    'Bệnh viện Quận Gò Vấp', 'Bệnh viện Quận Tân Bình', 'Bệnh viện Đa khoa Hoàn Mỹ Sài Gòn'
];

const TIEN_MAU = ['1.850.000 đ', '3.420.000 đ', '6.750.000 đ', '12.400.000 đ', '18.900.000 đ', '24.600.000 đ', '32.500.000 đ', '45.200.000 đ'];

async function napDonThuVaLichSuXuLy(client, danhSachCCCD) {
    console.log('6) Nạp Đơn thư, Nhật ký xử lý (CHI_TIET_XU_LY_DON_THU) & Phiếu phản hồi (>= 130 đơn trong 6 tháng)...');

    const canBoTiepNhan = ['CB01', 'CB02'];
    const canBoChuyenMon = ['CB_CM01', 'CB_CM02', 'CB_CM03'];
    // Phân bổ 5 trạng thái khớp đúng với hệ thống (Chờ tiếp nhận / Đang xử lý / Yêu cầu bổ sung hồ sơ / Đã hoàn thành / Từ chối tiếp nhận)
    const trangThaiPattern = [
        'Đã hoàn thành', 'Đã hoàn thành', 'Đã hoàn thành',
        'Đang xử lý', 'Đang xử lý',
        'Yêu cầu bổ sung hồ sơ', 'Yêu cầu bổ sung hồ sơ',
        'Chờ tiếp nhận', 'Chờ tiếp nhận',
        'Từ chối tiếp nhận'
    ];

    // Chỉ lấy công dân mới (index >= 1) để KHÔNG ảnh hưởng hạn mức 0/3 đơn hôm nay của tài khoản demo Lê Minh Tuấn
    const citizenPool = danhSachCCCD.slice(1);
    const TOTAL_CLAIMS = 130;
    let insDon = 0, insLog = 0, insPH = 0;

    for (let i = 1; i <= TOTAL_CLAIMS; i++) {
        const maDon = `DT26${String(i).padStart(4, '0')}`;
        const cccd = citizenPool[(i - 1) % citizenPool.length];
        const groupIdx = (i - 1) % NHOM_QUYEN_LOI_CHUAN.length;
        const loaiThu = NHOM_QUYEN_LOI_CHUAN[groupIdx];
        const templates = MAU_DON_THEO_5_NHOM[groupIdx];
        const [tieuDeGoc, noiDungTpl] = templates[Math.floor((i - 1) / 5) % templates.length];

        const bvName = BV_TRONG_DON[(i * 3) % BV_TRONG_DON.length];
        const tienStr = TIEN_MAU[(i * 5) % TIEN_MAU.length];
        // Phân bổ ngày gửi trong 6 tháng gần đây (2..180 ngày trước)
        const daysAgo = 2 + Math.floor(((i - 1) / TOTAL_CLAIMS) * 178);
        const ngayGuiDate = new Date(Date.now() - daysAgo * 86400 * 1000 - ((i * 73) % 28800) * 1000);
        const ngayKhamDate = new Date(ngayGuiDate.getTime() - (3 + (i % 10)) * 86400 * 1000);
        const ngayKhamStr = `${String(ngayKhamDate.getDate()).padStart(2, '0')}/${String(ngayKhamDate.getMonth() + 1).padStart(2, '0')}/${ngayKhamDate.getFullYear()}`;

        const tieuDe = `${tieuDeGoc} (${bvName})`.slice(0, 200);
        const noiDung = noiDungTpl
            .replace(/\{BV\}/g, bvName)
            .replace(/\{TIEN\}/g, tienStr)
            .replace(/\{NGAY\}/g, ngayKhamStr);

        const trangThai = trangThaiPattern[(i - 1) % trangThaiPattern.length];
        const cbTN = canBoTiepNhan[i % canBoTiepNhan.length];
        const cbCM = canBoChuyenMon[i % canBoChuyenMon.length];
        const maCanBoGan = trangThai === 'Chờ tiếp nhận'
            ? null
            : (trangThai === 'Từ chối tiếp nhận' ? cbTN : cbCM);
        const daKiemDuyetAI = trangThai !== 'Chờ tiếp nhận';

        const rDon = await client.query(
            `INSERT INTO DON_THU (
                MA_DON_THU, MA_DINH_DANH, MA_CAN_BO, TIEU_DE, LOAI_THU, LINH_VUC,
                NGAY_GUI, NOI_DUNG, SO_LUONG, TRANG_THAI_HIEN_TAI, NHAN_AI_GOI_Y, DA_KIEM_DUYET_AI
             ) VALUES ($1,$2,$3,$4,$5,'Bảo hiểm Y tế (BHYT)',$6,$7,1,$8,$9,$10)
             ON CONFLICT (MA_DON_THU) DO NOTHING`,
            [maDon, cccd, maCanBoGan, tieuDe, loaiThu, ngayGuiDate, noiDung, trangThai, loaiThu, daKiemDuyetAI]
        );

        if (rDon.rowCount > 0) {
            insDon++;
            // Bước 1: Công dân nộp đơn
            await client.query(
                `INSERT INTO CHI_TIET_XU_LY_DON_THU (MA_DON_THU, MA_CAN_BO, NGAY_VA_GIO, TRANG_THAI, NOI_DUNG_XU_LY)
                 VALUES ($1, NULL, $2, 'Chờ tiếp nhận', $3)`,
                [maDon, ngayGuiDate, `Hệ thống tiếp nhận trực tuyến đơn ${maDon} (AI gợi ý nhóm: ${loaiThu}).`]
            );
            insLog++;

            const tStep2 = new Date(ngayGuiDate.getTime() + (6 + (i % 18)) * 3600 * 1000);
            const tStep3 = new Date(tStep2.getTime() + (24 + (i % 72)) * 3600 * 1000);

            if (trangThai === 'Đang xử lý') {
                await client.query(
                    `INSERT INTO CHI_TIET_XU_LY_DON_THU (MA_DON_THU, MA_CAN_BO, NGAY_VA_GIO, TRANG_THAI, NOI_DUNG_XU_LY)
                     VALUES ($1, $2, $3, 'Đang xử lý', $4)`,
                    [maDon, cbCM, tStep2, `Bộ phận Tiếp nhận (${cbTN}) đã kiểm duyệt hồ sơ hợp lệ và phân công chuyên viên ${cbCM} thụ lý đối chiếu chính sách BHYT.`]
                );
                insLog++;
            } else if (trangThai === 'Yêu cầu bổ sung hồ sơ') {
                const giayThieu = groupIdx === 0
                    ? 'Hóa đơn tài chính gốc + Giấy xác nhận hết thuốc có dấu đỏ của bệnh viện theo TT 22/2024'
                    : (groupIdx === 1 ? 'Bảng kê chi phí khám chữa bệnh Mẫu 02/BV chi tiết vật tư y tế'
                        : (groupIdx === 2 ? 'Bản chụp các biên lai thu tiền cùng chi trả trong năm để cộng dồn mốc 6 tháng lương cơ sở'
                            : (groupIdx === 3 ? 'Tờ khai Mẫu TK1-TS kèm ảnh chụp 2 mặt CCCD gắn chip'
                                : 'Bảng kê Mẫu 01/BV hoặc 02/BV và Giấy ra viện thể hiện chỉ định cấp cứu')));
                await client.query(
                    `INSERT INTO CHI_TIET_XU_LY_DON_THU (MA_DON_THU, MA_CAN_BO, NGAY_VA_GIO, TRANG_THAI, NOI_DUNG_XU_LY)
                     VALUES ($1, $2, $3, 'Yêu cầu bổ sung hồ sơ', $4)`,
                    [maDon, cbTN, tStep2, `Yêu cầu công dân bổ sung chứng từ còn thiếu: ${giayThieu}.`]
                );
                insLog++;
            } else if (trangThai === 'Từ chối tiếp nhận') {
                await client.query(
                    `INSERT INTO CHI_TIET_XU_LY_DON_THU (MA_DON_THU, MA_CAN_BO, NGAY_VA_GIO, TRANG_THAI, NOI_DUNG_XU_LY)
                     VALUES ($1, $2, $3, 'Từ chối tiếp nhận', $4)`,
                    [maDon, cbTN, tStep2, `Không đủ điều kiện thanh toán trực tiếp theo Điều 23 & Điều 31 Luật BHYT (trường hợp tự ý khám dịch vụ theo yêu cầu hoặc thiếu căn cứ pháp lý).`]
                );
                insLog++;
            } else if (trangThai === 'Đã hoàn thành') {
                await client.query(
                    `INSERT INTO CHI_TIET_XU_LY_DON_THU (MA_DON_THU, MA_CAN_BO, NGAY_VA_GIO, TRANG_THAI, NOI_DUNG_XU_LY)
                     VALUES ($1, $2, $3, 'Đang xử lý', $4)`,
                    [maDon, cbCM, tStep2, `Bộ phận Tiếp nhận (${cbTN}) kiểm duyệt phân loại đúng nhóm và chuyển chuyên viên ${cbCM} giải quyết.`]
                );
                await client.query(
                    `INSERT INTO CHI_TIET_XU_LY_DON_THU (MA_DON_THU, MA_CAN_BO, NGAY_VA_GIO, TRANG_THAI, NOI_DUNG_XU_LY)
                     VALUES ($1, $2, $3, 'Đã hoàn thành', $4)`,
                    [maDon, cbCM, tStep3, `Đã đối chiếu dữ liệu Cổng giám định BHYT và ban hành Phiếu phản hồi kết quả giải quyết cho công dân.`]
                );
                insLog += 2;

                const maPhieu = `PH26${String(i).padStart(4, '0')}`;
                const noiDungPH = groupIdx === 0
                    ? `Hồ sơ đề nghị thanh toán trực tiếp đủ điều kiện theo Điều 31 Luật BHYT / Thông tư 22/2024/TT-BYT. Cơ quan BHXH đã duyệt chi hoàn trả đúng tỷ lệ hưởng thẻ vào tài khoản công dân.`
                    : (groupIdx === 1
                        ? `Đã thẩm định chi tiết Bảng kê Mẫu 02/BV tại ${bvName} theo Điều 21 Luật BHYT và mức trần vật tư y tế; kết quả chi trả bảo đảm đúng danh mục Bộ Y tế.`
                        : (groupIdx === 2
                            ? `Đã xác minh quá trình đóng BHYT đủ điều kiện và cập nhật quyền lợi tương ứng (5 năm liên tục / 62 bệnh hiếm Thông tư 01/2025/TT-BYT) trên hệ thống.`
                            : (groupIdx === 3
                                ? `Đã hoàn tất cập nhật thông tin thẻ BHYT / chuyển nơi ĐK KCB ban đầu theo Tờ khai TK1-TS. Công dân kiểm tra trực tiếp trên ứng dụng VssID / VNeID.`
                                : `Đã phối hợp cùng ${bvName} rà soát lại tỷ lệ hưởng BHYT theo đúng Điều 22 & Điều 28 Luật BHYT và điều chỉnh hoàn trả phần chênh lệch cho công dân.`)));

                const rPH = await client.query(
                    `INSERT INTO PHIEU_PHAN_HOI (MA_PHIEU, MA_DON_THU, MA_CAN_BO, TIEU_DE, NOI_DUNG, NGAY_PHAN_HOI, DANH_GIA_SAO)
                     VALUES ($1,$2,$3,$4,$5,$6,$7)
                     ON CONFLICT (MA_PHIEU) DO NOTHING`,
                    [maPhieu, maDon, cbCM, `Kết quả giải quyết hồ sơ ${maDon}`, noiDungPH, tStep3, (i % 5 === 0 ? 4 : 5)]
                );
                insPH += rPH.rowCount;
            }
        }
    }

    console.log(`   -> Đã chèn thêm ${insDon} DON_THU, ${insLog} CHI_TIET_XU_LY_DON_THU, ${insPH} PHIEU_PHAN_HOI.`);
}

// =========================================================================
// 7. ĐÁNH INDEX POSTGRESQL TỐI ƯU TRUY VẤN LỌC BẢN ĐỒ, ĐƠN THƯ & AI RAG
// =========================================================================
async function taoIndexToiUu(client) {
    console.log('7) Tạo các Index PostgreSQL tối ưu truy vấn...');
    const indexes = [
        // CO_SO_Y_TE
        `CREATE INDEX IF NOT EXISTS idx_csyt_quan_cap ON CO_SO_Y_TE (quan_huyen, cap_chuyen_mon)`,
        `CREATE INDEX IF NOT EXISTS idx_csyt_thu7_conglap ON CO_SO_Y_TE (co_kham_thu7, cong_lap)`,
        `CREATE INDEX IF NOT EXISTS idx_csyt_khu_vuc ON CO_SO_Y_TE (khu_vuc)`,
        // DON_THU (cột trạng thái thực tế trong DB là trang_thai_hien_tai)
        `CREATE INDEX IF NOT EXISTS idx_donthu_cccd_ngay ON DON_THU (ma_dinh_danh, ngay_gui DESC)`,
        `CREATE INDEX IF NOT EXISTS idx_donthu_trang_thai ON DON_THU (trang_thai_hien_tai)`,
        `CREATE INDEX IF NOT EXISTS idx_donthu_loai_thu ON DON_THU (loai_thu)`,
        // CHI_TIET_XU_LY_DON_THU
        `CREATE INDEX IF NOT EXISTS idx_ctxl_don_ngay ON CHI_TIET_XU_LY_DON_THU (ma_don_thu, ngay_va_gio DESC)`,
        // DANH_MUC_BENH_BHYT
        `CREATE INDEX IF NOT EXISTS idx_benh_ten_benh ON DANH_MUC_BENH_BHYT (ten_benh)`,
        `CREATE INDEX IF NOT EXISTS idx_benh_nhom_benh ON DANH_MUC_BENH_BHYT (nhom_benh)`,
        `CREATE INDEX IF NOT EXISTS idx_benh_ma_dieu_luat ON DANH_MUC_BENH_BHYT (ma_dieu_luat)`,
        // QUY_DINH_BHYT
        `CREATE INDEX IF NOT EXISTS idx_quydinh_ma_dieu_luat ON QUY_DINH_BHYT (ma_dieu_luat)`,
        `CREATE INDEX IF NOT EXISTS idx_quydinh_nhom_chu_de ON QUY_DINH_BHYT (nhom_chu_de)`,
        // HO_SO_BHYT & CHAT_HISTORY
        `CREATE INDEX IF NOT EXISTS idx_hosobhyt_cccd ON HO_SO_BHYT (ma_dinh_danh)`,
        `CREATE INDEX IF NOT EXISTS idx_chat_history_session ON CHAT_HISTORY (session_id, created_at DESC)`
    ];
    for (const sql of indexes) {
        await client.query(sql);
    }
    console.log(`   -> Đã đảm bảo ${indexes.length} Index PostgreSQL.`);
}

// =========================================================================
// 8. IN BẢNG THỐNG KÊ SELECT COUNT(*) VÀ XÁC NHẬN DỮ LIỆU DEMO
// =========================================================================
async function inBangThongKe(client) {
    const tables = [
        'co_so_y_te',
        'danh_muc_benh_bhyt',
        'quy_dinh_bhyt',
        'nguoi_dan',
        'ho_so_bhyt',
        'tai_khoan',
        'don_thu',
        'chi_tiet_xu_ly_don_thu',
        'phieu_phan_hoi',
        'van_ban_luat_bhyt',
        'lich_su_tra_cuu_bhyt',
        'chat_history'
    ];
    console.log('\n================ THỐNG KÊ SỐ DÒNG CÁC BẢNG (SELECT COUNT(*)) ================');
    console.log('| Bảng dữ liệu                | Số dòng  | Trạng thái              |');
    console.log('|-----------------------------|----------|-------------------------|');
    for (const t of tables) {
        const r = await client.query(`SELECT COUNT(*)::int AS c FROM ${t}`);
        const c = r.rows[0].c;
        const ok = ['co_so_y_te', 'danh_muc_benh_bhyt', 'quy_dinh_bhyt', 'nguoi_dan', 'ho_so_bhyt', 'tai_khoan', 'don_thu', 'chi_tiet_xu_ly_don_thu'].includes(t)
            ? (c > 100 ? '✅ ĐẠT (>100 dòng)' : '⚠️ CHƯA ĐẠT')
            : 'ℹ️ Bảng bổ trợ';
        console.log(`| ${t.padEnd(27)} | ${String(c).padStart(8)} | ${ok.padEnd(23)} |`);
    }

    const qCov = await client.query(`SELECT COUNT(DISTINCT quan_huyen)::int AS so_quan FROM CO_SO_Y_TE`);
    const capCov = await client.query(`SELECT cap_chuyen_mon, COUNT(*)::int AS c FROM CO_SO_Y_TE GROUP BY cap_chuyen_mon ORDER BY cap_chuyen_mon`);
    const dtStatus = await client.query(`SELECT TRANG_THAI_HIEN_TAI, COUNT(*)::int AS c FROM DON_THU GROUP BY TRANG_THAI_HIEN_TAI ORDER BY c DESC`);
    const demoAccs = await client.query(`SELECT TEN_DANG_NHAP, HO_TEN, VAI_TRO FROM TAI_KHOAN WHERE TEN_DANG_NHAP IN ('dan1','admin','tiepnhan1','chuyenmon1','chuyenmon2','chuyenmon3') ORDER BY MA_TK`);

    console.log(`\nPhủ địa bàn CO_SO_Y_TE: ${qCov.rows[0].so_quan}/22 quận/huyện & TP. Thủ Đức`);
    console.log('Phân cấp chuyên môn CO_SO_Y_TE:', capCov.rows.map(x => `${x.cap_chuyen_mon}: ${x.c}`).join(' | '));
    console.log('Phân bổ trạng thái DON_THU:', dtStatus.rows.map(x => `${x.trang_thai_hien_tai}: ${x.c}`).join(' | '));
    console.log('Tài khoản demo được bảo toàn:', demoAccs.rows.map(x => `${x.ten_dang_nhap} (${x.vai_tro})`).join(', '));
    console.log('=============================================================================\n');
}

async function main() {
    const client = await pool.connect();
    try {
        await client.query('BEGIN');
        await nangCapSchemaAnToan(client);
        await napCoSoYTe(client);
        await napDanhMucBenh(client);
        await napQuyDinhBHYT(client);
        const danhSachCCCD = await napNguoiDanVaHoSoBHYT(client);
        await napDonThuVaLichSuXuLy(client, danhSachCCCD);
        await taoIndexToiUu(client);
        await client.query('COMMIT');
        await inBangThongKe(client);
        console.log('SEED_100PLUS_COMPLETED_SUCCESSFULLY');
    } catch (err) {
        await client.query('ROLLBACK');
        console.error('LỖI KHI CHẠY SEED_100PLUS:', err);
        process.exitCode = 1;
    } finally {
        client.release();
        await pool.end();
    }
}

main();
