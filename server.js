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
    taiToanBoBenhVienOpenData,
    tinhTrangThaiHoatDongVN,
    ganTrangThaiHoatDongChoDanhSach,
    layThoiGianVietNam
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
// 1. HỒ SƠ CÁ NHÂN & THẺ BHYT ĐIỆN TỬ (VssID)
// ==========================================
app.get('/api/ca-nhan/:maDinhDanh', async (req, res) => {
    try {
        const { maDinhDanh } = req.params;
        const [ndRes, hsRes] = await Promise.all([
            pool.query(`SELECT * FROM NGUOI_DAN WHERE MA_DINH_DANH = $1`, [maDinhDanh]),
            pool.query(`SELECT * FROM HO_SO_BHYT WHERE MA_DINH_DANH = $1`, [maDinhDanh])
        ]);
        const hoSo = hsRes.rows[0] || null;
        res.json({ nguoiDan: ndRes.rows[0] || null, hoSo, quyenLoiVssID: xayDungQuyenLoiVssID(hoSo) });
    } catch (err) {
        res.status(500).json({ error: err.message });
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
    if (overpassCache.has(bboxKey)) return overpassCache.get(bboxKey);

    const [s, n, w, e] = bbox.map(Number);
    const query = `[out:json][timeout:4];(node["amenity"="hospital"](${s},${w},${n},${e});way["amenity"="hospital"](${s},${w},${n},${e}););out center tags;`;
    const endpoints = ['https://overpass.kumi.systems/api/interpreter', 'https://overpass-api.de/api/interpreter'];

    for (const ep of endpoints) {
        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), 4000);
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
                        name: (el.tags?.name || '').trim(),
                        lat: el.lat ?? el.center?.lat,
                        lon: el.lon ?? el.center?.lon,
                        dia_chi: [el.tags?.['addr:housenumber'], el.tags?.['addr:street'], el.tags?.['addr:suburb'], el.tags?.['addr:district']].filter(Boolean).join(', ')
                    }))
                    .filter(x => x.name && x.lat && x.lon);
                overpassCache.set(bboxKey, items);
                return items;
            }
        } catch {} finally { clearTimeout(timer); }
    }
    return [];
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

app.get('/api/map/tim-benh-vien', async (req, res) => {
    try {
        const { khuVuc = '', tenBenhVien = '', maDinhDanh = '', userLat = '', userLon = '' } = req.query;
        const [bvRes, hoSoRes] = await Promise.all([
            pool.query(`SELECT * FROM CO_SO_Y_TE ORDER BY KHOANG_CACH_KM ASC, MA_BV ASC`),
            maDinhDanh ? pool.query(`SELECT * FROM HO_SO_BHYT WHERE MA_DINH_DANH = $1`, [maDinhDanh]) : Promise.resolve({ rows: [] })
        ]);

        const hoSo = hoSoRes.rows[0] || null;
        const normDK = normalizeText(hoSo?.noi_dang_ky_kcb || '');
        const areaQuery = khuVuc.trim() || hoSo?.khu_vuc_sinh_song || 'Thành phố Hồ Chí Minh';
        const nameQuery = tenBenhVien.trim();

        const hasUserGPS = userLat !== '' && userLon !== '' && Number.isFinite(Number(userLat)) && Number.isFinite(Number(userLon));
        const userLocation = hasUserGPS ? { lat: Number(userLat), lon: Number(userLon) } : null;

        let center = userLocation
            ? { lat: userLocation.lat, lon: userLocation.lon, label: `Vị trí hiện tại của bạn (${areaQuery})` }
            : { lat: 10.8037, lon: 106.6951, label: areaQuery };
        let bbox = null;
        let mapApiOnline = false;

        // 1. Geocode khu vực để lấy tọa độ tâm & khung bounding box của Quận/Huyện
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

        const seenNames = new Set();
        const combined = [];
        const firstPartArea = normalizeText(areaQuery.split(',')[0] || '');
        const isWholeCity = firstPartArea.includes('ho chi minh') || firstPartArea.includes('tphcm');
        const normName = normalizeText(nameQuery);
        const refLat = userLocation ? userLocation.lat : center.lat;
        const refLon = userLocation ? userLocation.lon : center.lon;

        const addUniqueHospital = (bv, nguon) => {
            const nTen = normalizeText(bv.ten_benh_vien);
            if (!nTen || seenNames.has(nTen)) return;
            seenNames.add(nTen);
            const dist = (bv.vi_do && bv.kinh_do) ? (tinhKhoangCachKm(refLat, refLon, bv.vi_do, bv.kinh_do) ?? Number(bv.khoang_cach_km || 2)) : Number(bv.khoang_cach_km || 2);
            combined.push({
                ...bv,
                vi_do: bv.vi_do ? Number(bv.vi_do) : center.lat,
                kinh_do: bv.kinh_do ? Number(bv.kinh_do) : center.lon,
                dia_chi: bv.dia_chi || bv.khu_vuc,
                khoang_cach_km: dist,
                nguon
            });
        };

        const isNearbyGPS = Boolean(userLocation) && req.query.nearbyOnly === 'true';

        // Lớp 1: PostgreSQL CO_SO_Y_TE (ưu tiên dữ liệu quản trị viên cấu hình)
        for (const bv of bvRes.rows) {
            const nTen = normalizeText(bv.ten_benh_vien);
            const nKV = normalizeText(`${bv.khu_vuc || ''} ${bv.dia_chi || ''}`);
            const distKm = (bv.vi_do && bv.kinh_do) ? tinhKhoangCachKm(refLat, refLon, bv.vi_do, bv.kinh_do) : null;
            const matchByGPS = isNearbyGPS && distKm !== null && distKm <= 6;
            const matchByArea = !firstPartArea || isWholeCity || nKV.includes(firstPartArea) || nTen.includes(firstPartArea);
            if ((!normName || nTen.includes(normName)) && (matchByGPS || (!isNearbyGPS && matchByArea))) {
                addUniqueHospital(bv, 'DB_POSTGRES');
            }
        }

        // Lớp 2: Gọi API trực tiếp Cổng Dữ Liệu Mở TP.HCM (phân trang toàn bộ Bệnh viện + TTYT + Phòng khám ĐK)
        const odResult = await taiToanBoBenhVienOpenData();
        const openDataList = odResult.hospitals || DATASET_BENH_VIEN_JSON;
        if (odResult.sourceOnline) mapApiOnline = true;
        for (const bv of openDataList) {
            const nTen = normalizeText(bv.ten_benh_vien);
            const nKV = normalizeText(`${bv.khu_vuc || ''} ${bv.tinh_thanh || 'ho chi minh'} ${bv.dia_chi || ''}`);
            const distKm = (bv.vi_do && bv.kinh_do) ? tinhKhoangCachKm(refLat, refLon, bv.vi_do, bv.kinh_do) : null;
            const matchName = !normName || nTen.includes(normName);
            const matchByGPS = isNearbyGPS && distKm !== null && distKm <= 6;
            const matchArea = !firstPartArea || (isWholeCity && nKV.includes('ho chi minh')) || nKV.includes(firstPartArea) || nTen.includes(firstPartArea);
            if (matchName && (matchByGPS || (!isNearbyGPS && matchArea))) {
                addUniqueHospital(bv, bv.nguon || 'OPENDATA_TPHCM');
            }
        }

        // Lớp 3: Quét bổ sung từ OpenStreetMap (Nominatim viewbox + Overpass API cho mọi tỉnh/quận trên toàn quốc)
        const viewbox = bbox ? `${bbox[2]},${bbox[1]},${bbox[3]},${bbox[0]}` : null;
        const osmSearchText = nameQuery
            ? (normalizeText(nameQuery).includes('benh vien') ? `${nameQuery} ${areaQuery}` : `Bệnh viện ${nameQuery} ${areaQuery}`)
            : `Bệnh viện ${areaQuery}`;

        const [osmRaw, overpassItems] = await Promise.all([
            fetchNominatim(osmSearchText, 15, !nameQuery ? viewbox : null),
            (!nameQuery && bbox && combined.length < 6) ? fetchOverpassHospitals(firstPartArea || areaQuery, bbox) : Promise.resolve([])
        ]);

        let mapIdx = 1;
        for (const item of overpassItems) {
            if (normName && !normalizeText(item.name).includes(normName)) continue;
            const tuyenInfo = suyLuanTuyenBenhVien(item.name);
            addUniqueHospital({
                ma_bv: `MAP_OV_${mapIdx++}`, ten_benh_vien: item.name, khu_vuc: areaQuery.split(',')[0] || areaQuery,
                dia_chi: item.dia_chi || areaQuery, ...tuyenInfo, vi_do: Number(item.lat), kinh_do: Number(item.lon)
            }, 'MAP_API_OSM');
            mapApiOnline = true;
        }

        for (const item of osmRaw) {
            const rawName = (item.name || item.display_name?.split(',')[0] || '').trim();
            if (!rawName) continue;
            const nRaw = normalizeText(rawName);
            const isHospital = item.type === 'hospital' || item.class === 'amenity' || nRaw.includes('benh vien') || nRaw.includes('hospital') || nRaw.includes('trung tam y te') || nRaw.includes('vien ');
            if (!isHospital) continue;
            if (normName && !nRaw.includes(normName)) continue;
            const addr = item.address || {};
            const khuVucItem = addr.city_district || addr.suburb || addr.county || addr.district || addr.city || areaQuery;
            const tuyenInfo = suyLuanTuyenBenhVien(rawName);
            addUniqueHospital({
                ma_bv: `MAP_${mapIdx++}`, ten_benh_vien: rawName, khu_vuc: khuVucItem,
                dia_chi: item.display_name || khuVucItem, ...tuyenInfo, vi_do: Number(item.lat), kinh_do: Number(item.lon)
            }, 'MAP_API_OSM');
            mapApiOnline = true;
        }

        const finalRaw = combined.length > 0 ? combined : bvRes.rows.map(bv => ({ ...bv, vi_do: bv.vi_do ? Number(bv.vi_do) : 10.8037, kinh_do: bv.kinh_do ? Number(bv.kinh_do) : 106.6951, dia_chi: bv.dia_chi || bv.khu_vuc, nguon: 'DB_POSTGRES' }));
        const nowVN = new Date();
        const results = finalRaw.map(bv => {
            const nBV = normalizeText(bv.ten_benh_vien);
            const nTuyen = normalizeText(bv.tuyen_kham);
            let dungTuyen = false;
            let nhanTuyenChiTiet = 'Trái tuyến';
            if (normDK && (nBV.includes(normDK) || normDK.includes(nBV))) { dungTuyen = true; nhanTuyenChiTiet = 'Đúng tuyến (Nơi ĐK ban đầu)'; }
            else if (nTuyen.includes('huyen') || nTuyen.includes('quan') || nTuyen.includes('xa')) { dungTuyen = true; nhanTuyenChiTiet = 'Đúng tuyến (Thông tuyến Huyện)'; }
            return {
                ...bv,
                dung_tuyen: dungTuyen,
                nhan_tuyen_chi_tiet: nhanTuyenChiTiet,
                trang_thai_hoat_dong: tinhTrangThaiHoatDongVN(bv, nowVN)
            };
        }).sort((a, b) => (Number(a.khoang_cach_km) || 999) - (Number(b.khoang_cach_km) || 999));

        res.json({
            mapApiOnline,
            openDataOnline: odResult.sourceOnline,
            gioVietNam: layThoiGianVietNam(nowVN).hienThi,
            center,
            userLocation,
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

function tachQuanVaBenhTuCauHoi(rawQuery) {
    const norm = normalizeText(rawQuery || '');
    let quanPhatHien = '';
    let matchedAlias = '';

    // Ưu tiên khớp cụm dài trước (VD: "quan 10" trước "quan 1", "binh thanh" trước "binh")
    const sorted = [...DANH_SACH_QUAN_TPHCM].sort((a, b) => b.ten.length - a.ten.length);
    for (const q of sorted) {
        for (const al of q.aliases) {
            const re = new RegExp(`(?:^|\\s)${al.replace(/\s+/g, '\\s+')}(?:$|\\s)`);
            if (re.test(norm)) {
                quanPhatHien = q.ten;
                matchedAlias = al;
                break;
            }
        }
        if (quanPhatHien) break;
    }

    // Lọc bỏ phần chỉ quận/huyện & từ thừa để giữ lại lõi tên bệnh cho DB + AI
    let cleanBenh = (rawQuery || '').trim();
    if (matchedAlias) {
        cleanBenh = cleanBenh
            .replace(/(?:ở|tại|khu vực|quận|huyện|tp\.?|thành phố)\s*[^\.,;\?!]*/gi, (m) => {
                return normalizeText(m).includes(matchedAlias) ? '' : m;
            })
            .trim();
    }
    cleanBenh = cleanBenh
        .replace(/^(tôi|mình|em|anh|chị)\s+(cần|muốn|bị|đi|hỏi về|tra cứu)\s+/i, '')
        .replace(/\b(được\s+bhyt\s+trả\s+bao\s+nhiêu.*|có\s+được\s+chi\s+trả\s+không.*|bao\s+nhiêu\s+tiền.*)$/i, '')
        .trim();

    return { quanPhatHien, tuKhoaBenh: cleanBenh || (rawQuery || '').trim() };
}

function layBenhVienTrongKhuVuc(khuVucTarget, dbHospitals, openDataHospitals = [], customBV = null) {
    const normKV = normalizeText((khuVucTarget || '').split(',')[0] || '');
    const isWholeHCM = !normKV || normKV.includes('ho chi minh') || normKV.includes('tphcm');
    const seen = new Set();
    const list = [];

    const pushBV = (bv, nguon) => {
        const nTen = normalizeText(bv.ten_benh_vien);
        if (!nTen || seen.has(nTen)) return;
        seen.add(nTen);
        list.push({
            ...bv,
            khoang_cach_km: Number(bv.khoang_cach_km ?? 2.5),
            nguon: bv.nguon || nguon
        });
    };

    if (customBV?.ten_benh_vien) {
        const tuyenInfo = suyLuanTuyenBenhVien(customBV.ten_benh_vien);
        pushBV({
            ma_bv: customBV.ma_bv || 'MAP_CUSTOM',
            ten_benh_vien: customBV.ten_benh_vien,
            khu_vuc: customBV.khu_vuc || khuVucTarget || 'TP.HCM',
            dia_chi: customBV.dia_chi || '',
            tuyen_kham: customBV.tuyen_kham || tuyenInfo.tuyen_kham,
            ty_le_chi_tra_noi_tru: customBV.ty_le_chi_tra_noi_tru ?? tuyenInfo.ty_le_chi_tra_noi_tru,
            ty_le_chi_tra_ngoai_tru: customBV.ty_le_chi_tra_ngoai_tru ?? tuyenInfo.ty_le_chi_tra_ngoai_tru,
            khoang_cach_km: customBV.khoang_cach_km ?? 1.5,
            vi_do: customBV.vi_do || null,
            kinh_do: customBV.kinh_do || null
        }, customBV.nguon || 'MAP_API_OSM');
    }

    for (const bv of dbHospitals) {
        const nArea = normalizeText(`${bv.khu_vuc || ''} ${bv.dia_chi || ''} ${bv.ten_benh_vien || ''}`);
        if (isWholeHCM || nArea.includes(normKV)) pushBV(bv, 'DB_POSTGRES');
    }
    const sourceHospitals = (openDataHospitals && openDataHospitals.length > 0) ? openDataHospitals : DATASET_BENH_VIEN_JSON;
    for (const bv of sourceHospitals) {
        const nArea = normalizeText(`${bv.khu_vuc || ''} ${bv.dia_chi || ''} ${bv.ten_benh_vien || ''}`);
        if (isWholeHCM || nArea.includes(normKV)) pushBV(bv, bv.nguon || 'OPENDATA_TPHCM');
    }

    if (list.length === 0) {
        for (const bv of dbHospitals) pushBV(bv, 'DB_POSTGRES');
    }
    return list;
}

async function xuLyTraCuuQuyenLoiHopNhat({ maDinhDanh, query = '', maBenh = null, maBv = null, customBV = null, khuVuc = '', hinhThuc = '', laCapCuu = false }) {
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
    const nowVN = new Date();
    const gioVietNam = layThoiGianVietNam(nowVN).hienThi;
    const normQ = normalizeText(query || '');

    const { quanPhatHien, tuKhoaBenh } = tachQuanVaBenhTuCauHoi(query);
    const detectedCapCuu = Boolean(laCapCuu) || normQ.includes('cap cuu');
    const detectedHinhThuc = hinhThuc || ((normQ.includes('ngoai tru') || normQ.includes('kham thuong')) ? 'NGOAI_TRU' : 'NOI_TRU');

    // Xác định Quận/Huyện áp dụng để liệt kê toàn bộ bệnh viện trong quận đó
    let selectedBV = null;
    if (customBV?.ten_benh_vien) selectedBV = customBV;
    else if (maBv) selectedBV = allBV.find(b => b.ma_bv === maBv) || openDataHospitals.find(b => b.ma_bv === maBv) || null;

    const khuVucApDung = quanPhatHien
        || (khuVuc && khuVuc.trim())
        || (selectedBV?.khu_vuc)
        || (hoSo?.khu_vuc_sinh_song ? hoSo.khu_vuc_sinh_song.split(',')[0].trim() : '')
        || 'Quận Bình Thạnh';

    const hospitalsInDistrict = layBenhVienTrongKhuVuc(
        khuVucApDung,
        allBV,
        openDataHospitals,
        (!quanPhatHien && customBV) ? customBV : null
    ).map(bv => ({ ...bv, trang_thai_hoat_dong: tinhTrangThaiHoatDongVN(bv, nowVN) }));

    // Tìm bệnh trong PostgreSQL trước -> nếu người dân nhập bệnh mới chưa có trong DB thì kích hoạt AI chạy ngầm!
    let matchedBenhList = [];
    let nguonDuLieu = 'POSTGRESQL';
    const normBenhQ = normalizeText(tuKhoaBenh);

    if (maBenh) {
        const b = allBenh.find(x => x.ma_benh === maBenh);
        if (b) matchedBenhList = [b];
    } else if (normBenhQ) {
        const stop = ['toi', 'minh', 'can', 'muon', 'bi', 'di', 'kham', 'benh', 'vien', 'o', 'tai', 'co', 'duoc', 'bhyt', 'chi', 'tra', 'khong', 'bao', 'nhieu', 'tien', 'nhap', 'noi', 'ngoai', 'tru', 'trai', 'dung', 'tuyen'];
        const keywords = normBenhQ.split(' ').filter(w => w.length >= 2 && !stop.includes(w));

        matchedBenhList = allBenh.filter(b => {
            const nb = normalizeText(`${b.ten_benh} ${b.ly_do_quy_dinh || ''}`);
            if (nb.includes(normBenhQ)) return true;
            // Yêu cầu khớp đủ ý chính để "mổ mắt" / "gãy xương chân" không khớp nhầm sang "mổ ruột thừa"
            const meaningful = keywords.filter(w => !['mo', 'phau', 'thuat', 'dieu', 'tri'].includes(w));
            if (meaningful.length > 0) return meaningful.every(k => nb.includes(k));
            return false;
        });

        if (matchedBenhList.length === 0 && keywords.length > 0) {
            // Kích hoạt phân tích bệnh bất kỳ + lọc từ ngữ không liên quan đến Y tế / BHYT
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
                thongBaoKhongPhuHop: `Từ ngữ "${tuKhoaBenh}" chưa rõ bệnh lý hoặc không liên quan đến chính sách Y tế & BHYT. Vui lòng nhập tên bệnh, triệu chứng hoặc dịch vụ khám chữa bệnh cụ thể.`,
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

    const ketQua = matchedBenhList.map(benh => {
        // Tính quyền lợi & tạo Văn bản Preview Chính sách (có bôi vàng từng dòng) cho TOÀN BỘ bệnh viện trong quận
        const evaluatedList = hospitalsInDistrict.map(bv => {
            const item = tinhQuyenLoiBHYT({
                hoSo, benh, benhVien: bv,
                hinhThuc: detectedHinhThuc, laCapCuu: detectedCapCuu, laws: allLuat
            });
            const previewChinhSach = taoVanBanPreviewChinhSach(item, hoSo, allLuat);
            const diemCK = tinhDiemChuyenKhoa(benh, bv);
            const nBV = normalizeText(bv.ten_benh_vien);
            const laNoiDK = Boolean(normDK && (nBV.includes(normDK) || normDK.includes(nBV)));
            return { ...item, previewChinhSach, diemChuyenKhoa: diemCK, laNoiDK };
        });

        // Sắp xếp ƯU TIÊN QUYỀN LỢI TỐT NHẤT của bệnh viện trong quận lên đầu:
        // 1) Không ngưng hoạt động -> 2) % BHYT trả cao nhất -> 3) Đúng chuyên khoa -> 4) Bệnh viện ưu tiên trước Phòng khám (nếu nội trú/phẫu thuật) -> 5) Đang mở cửa -> 6) Đúng tuyến -> 7) Nơi ĐK ban đầu -> 8) Gần nhất
        const uuTienBenhVien = (x) => (x.benhVien.la_benh_vien === false ? 0 : 1);
        evaluatedList.sort((a, b) =>
            ((b.benhVien.trang_thai_hoat_dong?.maTrangThai !== 'NGUNG_HOAT_DONG' ? 1 : 0) - (a.benhVien.trang_thai_hoat_dong?.maTrangThai !== 'NGUNG_HOAT_DONG' ? 1 : 0)) ||
            (b.tyLeBHYT - a.tyLeBHYT) ||
            (b.diemChuyenKhoa - a.diemChuyenKhoa) ||
            (uuTienBenhVien(b) - uuTienBenhVien(a)) ||
            ((b.benhVien.trang_thai_hoat_dong?.dangMoKhamThuong ? 1 : 0) - (a.benhVien.trang_thai_hoat_dong?.dangMoKhamThuong ? 1 : 0)) ||
            ((b.nhanTuyen === 'Đúng tuyến' ? 1 : 0) - (a.nhanTuyen === 'Đúng tuyến' ? 1 : 0)) ||
            ((b.laNoiDK ? 1 : 0) - (a.laNoiDK ? 1 : 0)) ||
            ((Number(a.benhVien.khoang_cach_km) || 999) - (Number(b.benhVien.khoang_cach_km) || 999))
        );

        const best = evaluatedList[0];
        // Nếu người dùng chọn riêng 1 bệnh viện cụ thể ở Bước 2 (và không nhập quận khác trong câu hỏi), hiển thị bệnh viện đó làm focus chính
        const focusItem = (!quanPhatHien && selectedBV)
            ? (evaluatedList.find(x => normalizeText(x.benhVien.ten_benh_vien) === normalizeText(selectedBV.ten_benh_vien)) || best)
            : best;

        return {
            ...focusItem,
            nguon: nguonDuLieu,
            khuVucApDung,
            danhSachBenhVienXepHang: evaluatedList
        };
    });

    const topBV = ketQua[0]?.benhVien || selectedBV || allBV[0];

    return {
        chiDoc: true,
        nguon: nguonDuLieu,
        openDataOnline: odResult.sourceOnline,
        gioVietNam,
        hoSo,
        khuVucApDung,
        quanPhatHien,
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
