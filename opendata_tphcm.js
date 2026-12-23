const fs = require('fs');
const path = require('path');
const { normalizeText, suyLuanTuyenBenhVien } = require('./db');

const OPENDATA_BASE_URL = 'https://opendata.hochiminhcity.gov.vn/api/action/datastore/search.json';
const OPENDATA_RESOURCE_ID = 'c00e92e9-5f0a-4bb9-b536-c35d65c1ec74';
const CACHE_TTL_MS = 24 * 60 * 60 * 1000; // Cache 24 giờ (lưu ra đĩa để mở Map cực nhanh & không sót trang)
const DISK_CACHE_PATH = path.join(__dirname, 'data', 'opendata_hospitals_cache.json');
const GEOCODE_CACHE_PATH = path.join(__dirname, 'data', 'geocode_facilities_cache.json');

let geocodeFacilitiesCache = {};
try {
    if (fs.existsSync(GEOCODE_CACHE_PATH)) {
        geocodeFacilitiesCache = JSON.parse(fs.readFileSync(GEOCODE_CACHE_PATH, 'utf8')) || {};
    }
} catch {
    geocodeFacilitiesCache = {};
}

function taoKeyGeocode(tenCoSo = '', diaChi = '') {
    const cleanAddr = normalizeText(chuanHoaDiaChiSach(diaChi || ''));
    const cleanName = normalizeText(tenCoSo || '');
    return cleanAddr.length >= 12 ? `addr:${cleanAddr}` : `name:${cleanName}`;
}

function layToaDoDaGeocode(tenCoSo = '', diaChi = '') {
    const k1 = taoKeyGeocode(tenCoSo, diaChi);
    const k2 = `name:${normalizeText(tenCoSo || '')}`;
    const hit = geocodeFacilitiesCache[k1] || geocodeFacilitiesCache[k2];
    if (hit && Number.isFinite(Number(hit.lat)) && Number.isFinite(Number(hit.lon))) {
        return { lat: Number(hit.lat), lon: Number(hit.lon), displayName: hit.displayName || '' };
    }
    return null;
}

function luuToaDoDaGeocode(tenCoSo = '', diaChi = '', lat, lon, displayName = '') {
    if (!Number.isFinite(Number(lat)) || !Number.isFinite(Number(lon))) return;
    const entry = { lat: Number(lat), lon: Number(lon), displayName: String(displayName || ''), ts: Date.now() };
    const k1 = taoKeyGeocode(tenCoSo, diaChi);
    const k2 = `name:${normalizeText(tenCoSo || '')}`;
    geocodeFacilitiesCache[k1] = entry;
    if (k2.length > 8) geocodeFacilitiesCache[k2] = entry;
    try {
        fs.writeFileSync(GEOCODE_CACHE_PATH, JSON.stringify(geocodeFacilitiesCache, null, 2), 'utf8');
    } catch {}
    // Cập nhật ngay vào cache RAM để lần tải bản đồ kế tiếp có luôn tọa độ chính xác
    if (Array.isArray(openDataCache?.hospitals)) {
        const nTen = normalizeText(tenCoSo);
        const nAddr = normalizeText(chuanHoaDiaChiSach(diaChi));
        for (const bv of openDataCache.hospitals) {
            if ((nTen && normalizeText(bv.ten_benh_vien) === nTen) || (nAddr.length >= 12 && normalizeText(chuanHoaDiaChiSach(bv.dia_chi)) === nAddr)) {
                bv.vi_do = Number(lat);
                bv.kinh_do = Number(lon);
                bv.toa_do_chinh_xac = true;
            }
        }
    }
}

// Chuẩn hóa địa chỉ sạch từ Sở Y tế TP.HCM (sửa lỗi dính chữ "1Phường", "ĐiềnPhường", thừa dấu phẩy)
function chuanHoaDiaChiSach(rawAddr = '') {
    return String(rawAddr || '')
        .replace(/([a-zà-ỹ0-9])(Phường|Quận|Huyện|Thành phố|TP\.?\s*Hồ Chí Minh)/g, '$1, $2')
        .replace(/\bT\.?T\.?\s*Củ Chi\b/gi, 'Thị trấn Củ Chi')
        .replace(/\bTP\.?\s*Hồ Chí Minh\b/gi, 'TP. Hồ Chí Minh')
        .replace(/\s*,\s*,+/g, ', ')
        .replace(/\s+/g, ' ')
        .trim();
}

// Nhiều điểm neo địa lý cho từng Quận/Huyện (đặc biệt các địa bàn rộng như TP. Thủ Đức, Bình Chánh, Củ Chi)
// để tránh khu vực Thảo Điền / Hiệp Bình Chánh (Thủ Đức) bị tính nhầm sang tâm Quận Bình Thạnh!
const DIEM_NEO_QUAN_TPHCM = [
    { quan: 'Quận 1', lat: 10.7756, lon: 106.7004 },
    { quan: 'Quận 3', lat: 10.7844, lon: 106.6844 },
    { quan: 'Quận 4', lat: 10.7578, lon: 106.7013 },
    { quan: 'Quận 5', lat: 10.7540, lon: 106.6634 },
    { quan: 'Quận 6', lat: 10.7481, lon: 106.6352 },
    { quan: 'Quận 7', lat: 10.7340, lon: 106.7218 },
    { quan: 'Quận 8', lat: 10.7241, lon: 106.6286 },
    { quan: 'Quận 10', lat: 10.7746, lon: 106.6679 },
    { quan: 'Quận 11', lat: 10.7626, lon: 106.6501 },
    { quan: 'Quận 12', lat: 10.8672, lon: 106.6413 },
    { quan: 'Quận Bình Thạnh', lat: 10.8085, lon: 106.7025 },
    { quan: 'Quận Bình Tân', lat: 10.7652, lon: 106.6038 },
    { quan: 'Quận Gò Vấp', lat: 10.8387, lon: 106.6653 },
    { quan: 'Quận Phú Nhuận', lat: 10.7992, lon: 106.6803 },
    { quan: 'Quận Tân Bình', lat: 10.8015, lon: 106.6526 },
    { quan: 'Quận Tân Phú', lat: 10.7901, lon: 106.6282 },
    // Thành phố Thủ Đức gồm 3 khu vực rộng lớn: Thủ Đức cũ + Quận 2 cũ + Quận 9 cũ
    { quan: 'Thành phố Thủ Đức', lat: 10.8515, lon: 106.7580 }, // Linh Trung / Bình Thọ / Tam Phú
    { quan: 'Thành phố Thủ Đức', lat: 10.8325, lon: 106.7260 }, // Hiệp Bình Chánh / Hiệp Bình Phước
    { quan: 'Thành phố Thủ Đức', lat: 10.8015, lon: 106.7420 }, // Thảo Điền / An Phú / Bình Trưng (Q2 cũ)
    { quan: 'Thành phố Thủ Đức', lat: 10.7760, lon: 106.7560 }, // Thạnh Mỹ Lợi / Cát Lái (Q2 cũ)
    { quan: 'Thành phố Thủ Đức', lat: 10.8420, lon: 106.7920 }, // Tăng Nhơn Phú / Hiệp Phú / Phước Long (Q9 cũ)
    { quan: 'Thành phố Thủ Đức', lat: 10.8440, lon: 106.8350 }, // Long Bình / Long Thạnh Mỹ / Vinhomes Grand Park (Q9 cũ)
    { quan: 'Thành phố Thủ Đức', lat: 10.8750, lon: 106.7700 }, // Linh Xuân / Khu ĐH Quốc Gia
    { quan: 'Huyện Bình Chánh', lat: 10.6874, lon: 106.5939 },
    { quan: 'Huyện Bình Chánh', lat: 10.7520, lon: 106.5780 },
    { quan: 'Huyện Cần Giờ', lat: 10.4114, lon: 106.9547 },
    { quan: 'Huyện Củ Chi', lat: 11.0067, lon: 106.5132 },
    { quan: 'Huyện Hóc Môn', lat: 10.8893, lon: 106.5953 },
    { quan: 'Huyện Nhà Bè', lat: 10.6953, lon: 106.7049 }
];

// Tọa độ tâm 22 Quận/Huyện & TP. Thủ Đức (fallback nếu cơ sở mới từ OpenData chưa có tọa độ chi tiết)
const TAM_QUAN_TPHCM = {
    'Quận 1': { lat: 10.7756, lon: 106.7004 },
    'Quận 3': { lat: 10.7844, lon: 106.6844 },
    'Quận 4': { lat: 10.7578, lon: 106.7013 },
    'Quận 5': { lat: 10.7540, lon: 106.6634 },
    'Quận 6': { lat: 10.7481, lon: 106.6352 },
    'Quận 7': { lat: 10.7340, lon: 106.7218 },
    'Quận 8': { lat: 10.7241, lon: 106.6286 },
    'Quận 10': { lat: 10.7746, lon: 106.6679 },
    'Quận 11': { lat: 10.7626, lon: 106.6501 },
    'Quận 12': { lat: 10.8672, lon: 106.6413 },
    'Quận Bình Thạnh': { lat: 10.8106, lon: 106.7091 },
    'Quận Bình Tân': { lat: 10.7652, lon: 106.6038 },
    'Quận Gò Vấp': { lat: 10.8387, lon: 106.6653 },
    'Quận Phú Nhuận': { lat: 10.7992, lon: 106.6803 },
    'Quận Tân Bình': { lat: 10.8015, lon: 106.6526 },
    'Quận Tân Phú': { lat: 10.7901, lon: 106.6282 },
    'Thành phố Thủ Đức': { lat: 10.8494, lon: 106.7537 },
    'Huyện Bình Chánh': { lat: 10.6874, lon: 106.5939 },
    'Huyện Cần Giờ': { lat: 10.4114, lon: 106.9547 },
    'Huyện Củ Chi': { lat: 11.0067, lon: 106.5132 },
    'Huyện Hóc Môn': { lat: 10.8893, lon: 106.5953 },
    'Huyện Nhà Bè': { lat: 10.6953, lon: 106.7049 }
};

let localSeedHospitals = [];
try {
    const raw = fs.readFileSync(path.join(__dirname, 'data', 'benh_vien_tphcm.json'), 'utf8');
    localSeedHospitals = JSON.parse(raw);
} catch {
    localSeedHospitals = [];
}

let openDataCache = {
    fetchedAt: 0,
    sourceOnline: false,
    totalFromApi: 0,
    hospitals: []
};
let pendingFetchPromise = null;

function chuanHoaQuanTuDiaChi(diaChi = '', tenCoSo = '') {
    // QUAN TRỌNG: Tách địa chỉ thành TỪNG PHÂN ĐOẠN theo dấu phẩy/chấm phẩy TRƯỚC khi chuẩn hóa!
    // Tránh tuyệt đối lỗi ghép xuyên dấu phẩy (VD: "Phường Long Bình, Thành phố Hồ Chí Minh" -> "long binh thanh pho" -> khớp nhầm "binh thanh"!)
    const rawParts = [
        ...chuanHoaDiaChiSach(diaChi).split(/[,;|/\n]+/),
        ...String(tenCoSo || '').split(/[,;|/\n]+/)
    ];
    const segments = rawParts.map(s => normalizeText(s)).filter(Boolean);
    const hasMatchInSegment = (re) => segments.some(seg => re.test(seg));

    // 1. Ưu tiên khớp tên Huyện & Quận tường minh trong từng phân đoạn riêng lẻ
    const explicitRules = [
        ['Huyện Bình Chánh', /\b(?:huyen\s+)?binh chanh\b/],
        ['Huyện Cần Giờ', /\b(?:huyen\s+)?can gio\b/],
        ['Huyện Củ Chi', /\b(?:huyen\s+)?cu chi\b/],
        ['Huyện Hóc Môn', /\b(?:huyen\s+)?hoc mon\b/],
        ['Huyện Nhà Bè', /\b(?:huyen\s+)?nha be\b/],
        ['Quận 12', /\b(quan 12|q 12|q12)\b/],
        ['Quận 11', /\b(quan 11|q 11|q11)\b/],
        ['Quận 10', /\b(quan 10|q 10|q10)\b/],
        ['Thành phố Thủ Đức', /\b(thu duc|quan 2|q 2|q2|quan 9|q 9|q9)\b/],
        ['Quận Bình Thạnh', /\b(?:quan\s+)?binh thanh\b/],
        ['Quận Bình Tân', /\b(?:quan\s+)?binh tan\b/],
        ['Quận Gò Vấp', /\b(?:quan\s+)?go vap\b/],
        ['Quận Phú Nhuận', /\b(?:quan\s+)?phu nhuan\b/],
        ['Quận Tân Bình', /\b(?:quan\s+)?tan binh\b/],
        ['Quận Tân Phú', /\bquan tan phu\b/],
        ['Quận 1', /\b(quan 1|q 1|q1)\b/],
        ['Quận 3', /\b(quan 3|q 3|q3)\b/],
        ['Quận 4', /\b(quan 4|q 4|q4)\b/],
        ['Quận 5', /\b(quan 5|q 5|q5)\b/],
        ['Quận 6', /\b(quan 6|q 6|q6)\b/],
        ['Quận 7', /\b(quan 7|q 7|q7)\b/],
        ['Quận 8', /\b(quan 8|q 8|q8)\b/]
    ];
    for (const [quan, re] of explicitRules) {
        if (hasMatchInSegment(re)) return quan;
    }

    // Chỉ bắt "tan phu" đứng lẻ nếu phân đoạn đó không phải "phuong tan phu" hoặc "xa tan phu"
    if (segments.some(seg => /\btan phu\b/.test(seg) && !/\b(?:phuong|xa)\s+tan phu\b/.test(seg))) {
        return 'Quận Tân Phú';
    }

    // 2. Nếu không ghi tên Quận/Huyện (như dữ liệu OSM Reverse Geocode), đối chiếu theo Phường đặc trưng của TP. Thủ Đức (từng phân đoạn riêng)
    const phuongThuDuc = /\b(thao dien|an phu|an khanh|thu thiem|binh trung|cat lai|thanh my loi|hiep binh chanh|hiep binh phuoc|linh trung|linh xuan|linh tay|linh dong|linh chieu|tam phu|tam binh|binh tho|truong tho|tang nhon phu|phuoc long|hiep phu|long thanh my|long binh|long truong|phu huu|binh chieu)\b/;
    if (hasMatchInSegment(phuongThuDuc)) return 'Thành phố Thủ Đức';

    return 'TP. Hồ Chí Minh';
}

function layThoiGianVietNam(now = new Date()) {
    const parts = new Intl.DateTimeFormat('en-GB', {
        timeZone: 'Asia/Ho_Chi_Minh',
        weekday: 'short',
        year: 'numeric',
        month: '2-digit',
        day: '2-digit',
        hour: '2-digit',
        minute: '2-digit',
        hour12: false
    }).formatToParts(now);

    const get = (t) => parts.find(p => p.type === t)?.value || '';
    const wdMap = { Sun: 0, Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6 };
    const thuMap = { 0: 'Chủ nhật', 1: 'Thứ 2', 2: 'Thứ 3', 3: 'Thứ 4', 4: 'Thứ 5', 5: 'Thứ 6', 6: 'Thứ 7' };
    const dayOfWeek = wdMap[get('weekday')] ?? 1;
    const hour = Number(get('hour')) || 0;
    const minute = Number(get('minute')) || 0;
    const day = get('day');
    const month = get('month');
    const year = get('year');

    return {
        dayOfWeek,
        thuTiengViet: thuMap[dayOfWeek],
        hour,
        minute,
        totalMinutes: hour * 60 + minute,
        hienThi: `${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')} • ${thuMap[dayOfWeek]}, ${day}/${month}/${year}`
    };
}

function tinhTrangThaiHoatDongVN(bv, now = new Date()) {
    const vn = layThoiGianVietNam(now);
    const tinhTrangPhapLy = normalizeText(bv.tinh_trang_phap_ly || 'Đang hoạt động');
    if (tinhTrangPhapLy.includes('ngung') || tinhTrangPhapLy.includes('thu hoi') || tinhTrangPhapLy.includes('tam dung')) {
        return {
            maTrangThai: 'NGUNG_HOAT_DONG',
            nhan: 'Ngưng hoạt động',
            chiTiet: 'Cơ sở ghi nhận tạm ngưng/ngưng hoạt động trên Cổng dữ liệu Sở Y tế TP.HCM',
            gioVietNam: vn.hienThi,
            dangMoKhamThuong: false,
            trucCapCuu247: false
        };
    }

    const nTen = normalizeText(bv.ten_benh_vien || '');
    const nLoai = normalizeText(bv.hinh_thuc_to_chuc || '');
    const laTrungTamYTe = nTen.includes('trung tam y te') || nLoai.includes('trung tam y te');
    const laTramYTe = nTen.includes('tram y te') || nLoai.includes('tram y te');
    const laPhongKham = (!nTen.includes('benh vien') && nLoai.includes('phong kham')) || nTen.startsWith('phong kham');
    const laBenhVien = !laTrungTamYTe && !laTramYTe && !laPhongKham;

    const mins = vn.totalMinutes;
    const dow = vn.dayOfWeek; // 0=CN, 1..5=T2..T6, 6=T7

    if (laBenhVien) {
        // Bệnh viện công/tư TP.HCM: Khám BHYT T2–T6 (07:00–16:30), T7 sáng (07:00–11:30); Cấp cứu 24/7
        const trongGioKham = (dow >= 1 && dow <= 5 && mins >= 7 * 60 && mins <= 16 * 60 + 30)
            || (dow === 6 && mins >= 7 * 60 && mins <= 11 * 60 + 30);

        if (trongGioKham) {
            return {
                maTrangThai: 'DANG_MO',
                nhan: 'Đang mở cửa khám BHYT',
                chiTiet: dow === 6
                    ? 'Khám sáng T7 (07:00–11:30) • Cấp cứu trực 24/7'
                    : 'Khám BHYT (07:00–16:30) • Cấp cứu trực 24/7',
                gioVietNam: vn.hienThi,
                dangMoKhamThuong: true,
                trucCapCuu247: true
            };
        }
        return {
            maTrangThai: 'CAP_CUU_247',
            nhan: 'Hết giờ khám • Trực Cấp cứu 24/7',
            chiTiet: 'Ngoài giờ khám ngoại trú (mở lại 07:00) • Khoa Cấp cứu & Nội trú trực 24/7',
            gioVietNam: vn.hienThi,
            dangMoKhamThuong: false,
            trucCapCuu247: true
        };
    }

    if (laPhongKham) {
        // Phòng khám đa khoa: thường mở T2–T7 (07:30–19:30), CN sáng (07:30–11:30)
        const moCua = (dow >= 1 && dow <= 6 && mins >= 7 * 60 + 30 && mins <= 19 * 60 + 30)
            || (dow === 0 && mins >= 7 * 60 + 30 && mins <= 11 * 60 + 30);
        return moCua
            ? {
                maTrangThai: 'DANG_MO',
                nhan: 'Đang mở cửa',
                chiTiet: 'Khám đa khoa (07:30–19:30 T2–T7)',
                gioVietNam: vn.hienThi,
                dangMoKhamThuong: true,
                trucCapCuu247: false
            }
            : {
                maTrangThai: 'DA_DONG_CUA',
                nhan: 'Đã đóng cửa',
                chiTiet: 'Ngoài giờ làm việc • Mở cửa lại lúc 07:30',
                gioVietNam: vn.hienThi,
                dangMoKhamThuong: false,
                trucCapCuu247: false
            };
    }

    // Trung tâm Y tế quận/huyện: T2–T6 (07:30–16:30), T7 sáng (07:30–11:30)
    const moTTYT = (dow >= 1 && dow <= 5 && mins >= 7 * 60 + 30 && mins <= 16 * 60 + 30)
        || (dow === 6 && mins >= 7 * 60 + 30 && mins <= 11 * 60 + 30);
    return moTTYT
        ? {
            maTrangThai: 'DANG_MO',
            nhan: 'Đang mở cửa khám BHYT',
            chiTiet: 'Giờ hành chính T2–T6 (07:30–16:30), T7 sáng (07:30–11:30)',
            gioVietNam: vn.hienThi,
            dangMoKhamThuong: true,
            trucCapCuu247: false
        }
        : {
            maTrangThai: 'DA_DONG_CUA',
            nhan: 'Đã đóng cửa',
            chiTiet: 'Hết giờ hành chính • Mở lại lúc 07:30 (T2–T7)',
            gioVietNam: vn.hienThi,
            dangMoKhamThuong: false,
            trucCapCuu247: false
        };
}

// Kéo HẾT TOÀN BỘ các trang (không dừng sớm ở trang 3!) bằng limit=1000 + song song batch
async function fetchDatastoreAllPages(extraQueryParams = '', maxPages = 25, pageSize = 1000) {
    const fetchOnePage = async (offset) => {
        const url = `${OPENDATA_BASE_URL}?resource_id=${OPENDATA_RESOURCE_ID}&limit=${pageSize}&offset=${offset}${extraQueryParams}`;
        const ctrl = new AbortController();
        const timer = setTimeout(() => ctrl.abort(), 9000);
        try {
            const resp = await fetch(url, {
                headers: { 'Accept': 'application/json', 'User-Agent': 'IS027-BHYT-TPHCM/3.0' },
                signal: ctrl.signal
            });
            clearTimeout(timer);
            if (!resp.ok) return null;
            return await resp.json();
        } catch {
            clearTimeout(timer);
            return null;
        }
    };

    const first = await fetchOnePage(0);
    if (!first?.result?.records) return [];

    const records = [...first.result.records];
    const total = Number(first.result.total) || records.length;
    const actualLimit = Math.max(records.length, 1);
    if (records.length >= total) return records;

    // Tạo danh sách offset các trang còn lại & gọi song song từng đợt 4 trang để cực nhanh mà không quá tải API
    const offsets = [];
    for (let off = actualLimit; off < total && offsets.length < (maxPages - 1); off += actualLimit) {
        offsets.push(off);
    }

    for (let i = 0; i < offsets.length; i += 4) {
        const batchOffsets = offsets.slice(i, i + 4);
        const batchResults = await Promise.all(batchOffsets.map(fetchOnePage));
        for (const r of batchResults) {
            if (r?.result?.records?.length) {
                records.push(...r.result.records);
            }
        }
    }
    return records;
}

const CACHE_VERSION = 6; // Tự làm mới disk cache sau khi chuẩn hóa phân loại Huyện Củ Chi / Quận Tân Phú và tọa độ chuẩn

function docDiskCacheOpenData() {
    try {
        if (!fs.existsSync(DISK_CACHE_PATH)) return null;
        const parsed = JSON.parse(fs.readFileSync(DISK_CACHE_PATH, 'utf8'));
        if (
            parsed &&
            parsed.version === CACHE_VERSION &&
            Array.isArray(parsed.hospitals) &&
            parsed.hospitals.length >= 200 &&
            (Date.now() - (parsed.fetchedAt || 0)) < CACHE_TTL_MS
        ) {
            return parsed;
        }
    } catch {}
    return null;
}

function luuDiskCacheOpenData(cacheObj) {
    try {
        fs.writeFileSync(DISK_CACHE_PATH, JSON.stringify(cacheObj, null, 2), 'utf8');
    } catch {}
}

function chuanHoaTenCoSoYTe(rawName = '', hinhThuc = '') {
    let ten = String(rawName || '').replace(/\s+/g, ' ').trim();
    if (!ten) return '';

    // Loại bỏ phần tiền tố tên doanh nghiệp/giấy phép rườm rà ở dữ liệu Sở Y tế
    const stripPatterns = [
        /^(?:địa\s+điểm\s+kinh\s+doanh\s*[-–:]\s*)/i,
        /^(?:chi\s+nhánh\s+[^-–:]{2,60}\s*[-–:]\s*)/i,
        /^(?:công\s+ty\s+(?:tnhh|cổ\s+phần|cp|mtv)[^-–:]{0,90}\s*[-–:]\s*)/i,
        /^(?:phòng\s+khám\s+đa\s+khoa\s+(?:thuộc\s+)?công\s+ty\s+(?:tnhh|cổ\s+phần|cp|mtv)\s+(?:mtv\s+)?(?:y\s+tế\s+|dịch\s+vụ\s+y\s+tế\s+|thương\s+mại\s+dịch\s+vụ\s+y\s+tế\s+|phòng\s+khám\s+đa\s+khoa\s+)?)/i
    ];
    const hadPKPrefix = /^phòng\s+khám\s+đa\s+khoa/i.test(ten);
    for (const re of stripPatterns) {
        ten = ten.replace(re, '').trim();
    }
    // Bỏ phần đuôi "(thuộc Công ty TNHH...)" hoặc "- Công ty TNHH..." nếu trước đó đã có tên cơ sở rõ ràng
    const cutCompany = ten.replace(/\s*(?:\(|-|–|,)\s*(?:thuộc\s+)?công\s+ty\s+(?:tnhh|cổ\s+phần|cp|mtv).*$/i, '').trim();
    if (cutCompany.length >= 6) {
        ten = cutCompany;
    }
    ten = ten.replace(/\s+thuộc\s+công\s+ty\s+.*$/i, '').trim();

    if (hadPKPrefix && !/^phòng\s+khám|^bệnh\s+viện|^trung\s+tâm/i.test(ten) && ten.length >= 3) {
        ten = `Phòng khám Đa khoa ${ten}`;
    }

    // Nếu tên bị VIẾT IN HOA TOÀN BỘ, chuyển sang kiểu viết chuẩn dễ đọc cho người dân
    const letters = ten.replace(/[^A-Za-zÀ-ỹ]/g, '');
    const upperLetters = ten.replace(/[^A-ZÀÁÂÃÈÉÊÌÍÒÓÔÕÙÚĂĐĨŨƠƯĂẠ-Ỹ]/g, '');
    if (letters.length >= 6 && upperLetters.length / letters.length > 0.78) {
        const keepUpper = new Set(['TP.HCM', 'TPHCM', 'HCM', 'TP.', 'BV', 'FV', 'CIH', 'AIH', 'II', 'III', 'IV', 'Y', '115', '175', '30-4', '7A']);
        const keepLower = new Set(['và', 'của', 'tại', 'khu', 'vực', 'cơ', 'sở', 'quận', 'huyện', 'phường', 'xã', 'đa', 'khoa', 'chuyên', 'quốc', 'tế', 'nhân', 'dân']);
        ten = ten
            .toLowerCase()
            .split(' ')
            .map((w, i) => {
                const up = w.toUpperCase();
                if (keepUpper.has(up)) return up;
                if (i > 0 && keepLower.has(w)) {
                    if (['đa', 'khoa', 'quốc', 'tế', 'nhân', 'dân', 'quận', 'huyện'].includes(w)) {
                        return w.charAt(0).toUpperCase() + w.slice(1);
                    }
                    return w;
                }
                return w ? w.charAt(0).toUpperCase() + w.slice(1) : '';
            })
            .join(' ');
    }

    // Chuẩn hóa cách viết "Bệnh viện", "TP.HCM", "TP." và quy đổi tên bệnh viện cũ (trước khi thành lập TP. Thủ Đức) sang tên chính thức hiện nay
    ten = ten
        .replace(/\(\s*quận\s*(?:2|9|thủ\s*đức)\s*cũ\s*\)/gi, '')
        .replace(/\(\s*thuộc\s+chi\s+nhánh[^)]*$/gi, '')
        .replace(/\bPhòng\s+khám\s+Đa\s+khoa\s+Đa\s+khoa\b/gi, 'Phòng khám Đa khoa')
        .replace(/\bĐa\s+khoa\s+Đa\s+khoa\b/gi, 'Đa khoa')
        .replace(/\bBệnh\s+viện\s+Trung\s+tâm\s+Y\s+tế\b/gi, 'Trung tâm Y tế')
        .replace(/\bBệnh Viện\b/g, 'Bệnh viện')
        .replace(/\bTrung Tâm Y Tế\b/g, 'Trung tâm Y tế')
        .replace(/\bPhòng Khám Đa Khoa\b/g, 'Phòng khám Đa khoa')
        .replace(/\bTp\.?\s*Hcm\b/gi, 'TP.HCM')
        .replace(/\bTp\.?\s*Thủ\s*Đức\b/gi, 'TP. Thủ Đức')
        .replace(/\s*\(\s*$/g, '')
        .replace(/\s+/g, ' ')
        .trim();

    const nCheck = normalizeText(ten);
    if (/^benh vien quan thu duc$/.test(nCheck)) return 'Bệnh viện Thành phố Thủ Đức';
    if (/^benh vien quan 2$/.test(nCheck)) return 'Bệnh viện Lê Văn Thịnh';
    if (/^benh vien quan 9$/.test(nCheck)) return 'Bệnh viện Lê Văn Việt';
    if (/^trung tam y te (quan thu duc|quan 2|quan 9)$/.test(nCheck)) return 'Trung tâm Y tế Thành phố Thủ Đức';

    // Chỉ thêm chữ "Bệnh viện" nếu đúng hình thức Bệnh viện và tên chưa có tiền tố cơ sở y tế nào
    const nTen = normalizeText(ten);
    const nLoai = normalizeText(hinhThuc);
    if (
        nLoai.includes('benh vien') &&
        !nTen.includes('benh vien') &&
        !nTen.startsWith('vien ') &&
        !nTen.includes('trung tam y te') &&
        !nTen.includes('phong kham') &&
        !nTen.includes('tram y te')
    ) {
        ten = `Bệnh viện ${ten}`;
    } else if (nLoai.includes('phong kham da khoa') && !nTen.includes('phong kham') && !nTen.includes('benh vien') && !nTen.includes('trung tam y te')) {
        ten = `Phòng khám Đa khoa ${ten}`;
    }
    return ten;
}

// Điểm neo chi tiết theo từng Phường / khu vực lớn tại TP. Thủ Đức để tọa độ ước lượng gần đúng phường thực tế
const TAM_PHUONG_TPHCM = [
    { re: /\bthao dien\b/, lat: 10.8040, lon: 106.7340 },
    { re: /\ban phu\b|\ban khanh\b|\bthu thiem\b/, lat: 10.7955, lon: 106.7465 },
    { re: /\bthanh my loi\b|\bcat lai\b/, lat: 10.7745, lon: 106.7595 },
    { re: /\bbinh trung\b/, lat: 10.7875, lon: 106.7625 },
    { re: /\bquan 2\b|\bq2\b/, lat: 10.7872, lon: 106.7498 },
    { re: /\blong thanh my\b|\blong binh\b/, lat: 10.8610, lon: 106.8200 },
    { re: /\blong truong\b|\bphu huu\b|\btruong thanh\b/, lat: 10.8050, lon: 106.8210 },
    { re: /\bhiep phu\b|\btang nhon phu\b|\bphuoc long\b/, lat: 10.8445, lon: 106.7850 },
    { re: /\bquan 9\b|\bq9\b/, lat: 10.8428, lon: 106.8080 },
    { re: /\blinh xuan\b|\blinh trung\b/, lat: 10.8710, lon: 106.7675 },
    { re: /\bhiep binh chanh\b|\bhiep binh phuoc\b/, lat: 10.8355, lon: 106.7265 },
    { re: /\btam phu\b|\btam binh\b|\bbinh chieu\b/, lat: 10.8725, lon: 106.7390 },
    { re: /\bbinh tho\b|\btruong tho\b|\blinh tay\b|\blinh chieu\b|\blinh dong\b/, lat: 10.8505, lon: 106.7575 }
];

function timToaDoTuSeed(tenCoSo, khuVuc, idx, diaChi = '') {
    const nTen = normalizeText(tenCoSo);
    const exact = localSeedHospitals.find(s => {
        const ns = normalizeText(s.ten_benh_vien);
        return ns === nTen || ns.includes(nTen) || nTen.includes(ns);
    });
    if (exact && exact.vi_do && exact.kinh_do) {
        return { vi_do: Number(exact.vi_do), kinh_do: Number(exact.kinh_do), toa_do_chinh_xac: true, tuyenSeed: exact };
    }
    const cachedGeo = layToaDoDaGeocode(tenCoSo, diaChi);
    if (cachedGeo) {
        return { vi_do: cachedGeo.lat, kinh_do: cachedGeo.lon, toa_do_chinh_xac: true, tuyenSeed: null };
    }
    const nAddr = normalizeText(`${diaChi} ${tenCoSo}`);
    const wardBase = TAM_PHUONG_TPHCM.find(w => w.re.test(nAddr));
    const base = wardBase || TAM_QUAN_TPHCM[khuVuc] || { lat: 10.7769, lon: 106.7009 };
    // Tạo độ lệch rất nhỏ quanh tâm phường để các ghim không đè nhau (toa_do_chinh_xac = false -> tự động geocode chuẩn khi preview)
    const angle = (idx * 137.5) * (Math.PI / 180);
    const radius = 0.0018 + ((idx % 4) * 0.0008);
    return {
        vi_do: Number((base.lat + Math.cos(angle) * radius).toFixed(6)),
        kinh_do: Number((base.lon + Math.sin(angle) * radius).toFixed(6)),
        toa_do_chinh_xac: false,
        tuyenSeed: null
    };
}

async function taiToanBoBenhVienOpenData(forceRefresh = false) {
    const nowMs = Date.now();
    if (!forceRefresh && openDataCache.hospitals.length > 0 && (nowMs - openDataCache.fetchedAt) < CACHE_TTL_MS) {
        return openDataCache;
    }
    if (!forceRefresh) {
        const disk = docDiskCacheOpenData();
        if (disk) {
            openDataCache = disk;
            return openDataCache;
        }
    }
    if (pendingFetchPromise && !forceRefresh) {
        return pendingFetchPromise;
    }

    pendingFetchPromise = (async () => {
        try {
            // Ưu tiên chuẩn: Nạp trước toàn bộ Bệnh viện chuẩn (có tên & tọa độ GPS chính xác 100%) từ seed Sở Y tế / Bộ Y tế
            const seen = new Set();
            const normalizedList = [];
            let seq = 1;

            for (const s of localSeedHospitals) {
                const tenSach = chuanHoaTenCoSoYTe(s.ten_benh_vien, 'Bệnh viện');
                const ns = normalizeText(tenSach);
                if (!ns || seen.has(ns)) continue;
                seen.add(ns);
                normalizedList.push({
                    ...s,
                    ten_benh_vien: tenSach,
                    toa_do_chinh_xac: true,
                    la_benh_vien: true,
                    tinh_trang_phap_ly: 'Đang hoạt động',
                    hinh_thuc_to_chuc: ns.includes('trung tam y te') ? 'Trung tâm Y tế' : 'Bệnh viện',
                    nguon: 'OPENDATA_BO_YTE'
                });
            }

            // Kéo SẠCH TOÀN BỘ Bệnh viện + Trung tâm Y tế + Phòng khám Đa khoa + Trạm Y tế (mục tiêu ~450-500 cơ sở KCB chất lượng, tên đã làm sạch)
            const [bvDaKhoa, bvChuyenKhoa, trungTamYT, queryBV, pkDaKhoa, tramYTe] = await Promise.all([
                fetchDatastoreAllPages(`&filters[TenHinhThuc]=${encodeURIComponent('Bệnh viện đa khoa')}`, 6, 1000),
                fetchDatastoreAllPages(`&filters[TenHinhThuc]=${encodeURIComponent('Bệnh viện chuyên khoa')}`, 6, 1000),
                fetchDatastoreAllPages(`&query=${encodeURIComponent('Trung tâm Y tế')}`, 4, 1000),
                fetchDatastoreAllPages(`&query=${encodeURIComponent('Bệnh viện')}`, 8, 1000),
                fetchDatastoreAllPages(`&filters[TenHinhThuc]=${encodeURIComponent('Phòng khám đa khoa')}`, 6, 1000),
                fetchDatastoreAllPages(`&query=${encodeURIComponent('Trạm Y tế')}`, 4, 1000)
            ]);

            const rawAll = [...bvDaKhoa, ...bvChuyenKhoa, ...trungTamYT, ...queryBV, ...pkDaKhoa, ...tramYTe];
            if (rawAll.length === 0) {
                throw new Error('OpenData API không phản hồi dữ liệu');
            }

            const MAX_TOTAL_FACILITIES = 500;
            for (const r of rawAll) {
                if (normalizedList.length >= MAX_TOTAL_FACILITIES) break;
                const rawTen = (r.TenCoSo || '').trim();
                const hinhThuc = (r.TenHinhThuc || '').trim();
                const ten = chuanHoaTenCoSoYTe(rawTen, hinhThuc);
                const nTen = normalizeText(ten);
                const nLoai = normalizeText(hinhThuc);
                if (!ten || nTen.length < 6) continue;

                // Loại bỏ cơ sở thẩm mỹ / nha khoa nhỏ lẻ / tên công ty chưa làm sạch được
                const biLoaiTru = nTen.includes('tham my')
                    || nTen.includes('nha khoa')
                    || nTen.startsWith('cong ty')
                    || nTen.startsWith('dia diem kinh doanh')
                    || nTen.startsWith('chi nhanh');
                const laBenhVien = !biLoaiTru && (nLoai.includes('benh vien') || nTen.startsWith('benh vien') || nTen.startsWith('vien '));
                const laTrungTamHoacTram = !biLoaiTru && (nTen.includes('trung tam y te') || nTen.startsWith('tram y te'));
                const laPhongKhamDK = !biLoaiTru && !laBenhVien && !laTrungTamHoacTram && (nLoai.includes('phong kham da khoa') || nTen.startsWith('phong kham da khoa'));
                if (!laBenhVien && !laTrungTamHoacTram && !laPhongKhamDK) continue;

                // Bỏ qua nếu đã trùng tên với danh sách bệnh viện chuẩn đã nạp ở trên
                const trungSeed = normalizedList.some(x => {
                    const nx = normalizeText(x.ten_benh_vien);
                    return nx === nTen || (nx.length >= 14 && nTen.includes(nx)) || (nTen.length >= 14 && nx.includes(nTen));
                });
                const dedupKey = (r.SoGiayPhep || '').trim() || nTen;
                if (trungSeed || seen.has(dedupKey) || seen.has(nTen)) continue;
                seen.add(dedupKey);
                seen.add(nTen);

                const diaChiSach = chuanHoaDiaChiSach(r.DiaChi || '');
                const khuVuc = chuanHoaQuanTuDiaChi(diaChiSach, ten);
                const { vi_do, kinh_do, toa_do_chinh_xac, tuyenSeed } = timToaDoTuSeed(ten, khuVuc, seq, diaChiSach);
                const tuyenInfo = tuyenSeed
                    ? {
                        tuyen_kham: tuyenSeed.tuyen_kham,
                        ty_le_chi_tra_noi_tru: tuyenSeed.ty_le_chi_tra_noi_tru,
                        ty_le_chi_tra_ngoai_tru: tuyenSeed.ty_le_chi_tra_ngoai_tru
                    }
                    : (laPhongKhamDK
                        ? { tuyen_kham: 'Tuyến Quận/Huyện (Phòng khám ĐK)', ty_le_chi_tra_noi_tru: 100, ty_le_chi_tra_ngoai_tru: 100 }
                        : (laTrungTamHoacTram
                            ? { tuyen_kham: 'Tuyến Quận/Huyện (Y tế cơ sở)', ty_le_chi_tra_noi_tru: 100, ty_le_chi_tra_ngoai_tru: 100 }
                            : suyLuanTuyenBenhVien(ten)));

                normalizedList.push({
                    ma_bv: `OD_${String(seq++).padStart(3, '0')}`,
                    ten_benh_vien: ten,
                    khu_vuc: khuVuc,
                    dia_chi: diaChiSach || khuVuc,
                    so_giay_phep: (r.SoGiayPhep || '').trim(),
                    ngay_cap: (r.NgayCap || '').slice(0, 10),
                    tinh_trang_phap_ly: (r.TinhTrang || 'Đang hoạt động').trim(),
                    hinh_thuc_to_chuc: hinhThuc || (laPhongKhamDK ? 'Phòng khám đa khoa' : (laTrungTamHoacTram ? 'Trung tâm / Trạm Y tế' : 'Bệnh viện')),
                    la_benh_vien: laBenhVien,
                    toa_do_chinh_xac,
                    ...tuyenInfo,
                    vi_do,
                    kinh_do,
                    khoang_cach_km: 2.5,
                    nguon: 'OPENDATA_TPHCM'
                });
            }

            openDataCache = {
                version: CACHE_VERSION,
                fetchedAt: Date.now(),
                sourceOnline: true,
                totalFromApi: rawAll.length,
                hospitals: normalizedList
            };
            luuDiskCacheOpenData(openDataCache);
            return openDataCache;
        } catch {
            // Fallback an toàn nếu cổng Open Data tạm mất kết nối
            const fallback = localSeedHospitals.map(s => ({
                ...s,
                ten_benh_vien: chuanHoaTenCoSoYTe(s.ten_benh_vien, 'Bệnh viện'),
                toa_do_chinh_xac: true,
                la_benh_vien: true,
                tinh_trang_phap_ly: 'Đang hoạt động',
                hinh_thuc_to_chuc: s.ten_benh_vien.toLowerCase().includes('trung tâm y tế') ? 'Trung tâm Y tế' : 'Bệnh viện',
                nguon: 'JSON_DATASET'
            }));
            if (openDataCache.hospitals.length === 0) {
                openDataCache = {
                    fetchedAt: Date.now(),
                    sourceOnline: false,
                    totalFromApi: 0,
                    hospitals: fallback
                };
            }
            return openDataCache;
        } finally {
            pendingFetchPromise = null;
        }
    })();

    return pendingFetchPromise;
}

const GOOGLE_PLACES_CACHE_PATH = path.join(__dirname, 'data', 'google_places_rating_cache.json');
const GOOGLE_PLACES_TTL_MS = 6 * 60 * 60 * 1000; // Làm mới đánh giá thật từ Google mỗi 6 giờ
const SO_Y_TE_QUALITY_PATH = path.join(__dirname, 'data', 'diem_chat_luong_so_y_te_tphcm.json');

let soYTeQualityData = { nguon: 'Sở Y tế TP.HCM (medinet.gov.vn)', danh_sach: [] };
try {
    if (fs.existsSync(SO_Y_TE_QUALITY_PATH)) {
        const parsed = JSON.parse(fs.readFileSync(SO_Y_TE_QUALITY_PATH, 'utf8'));
        if (parsed && Array.isArray(parsed.danh_sach)) soYTeQualityData = parsed;
    }
} catch {}

// Tra cứu điểm chất lượng bệnh viện CHÍNH THỨC do Sở Y tế TP.HCM công bố (miễn phí 100%, không bịa số)
function layDiemChatLuongSoYTe(bv = {}) {
    const normName = normalizeText(bv.ten_benh_vien || '');
    if (!normName || normName.includes('trung tam y te') || normName.includes('tram y te') || normName.includes('phong kham')) {
        return {
            diem_so_y_te: null,
            diem_so_y_te_thang_1000: null,
            nam_danh_gia_so_y_te: null,
            xep_hang_so_y_te: null,
            chung_nhan_chat_luong: null,
            nguon_chat_luong_so_y_te: null
        };
    }

    for (const row of soYTeQualityData.danh_sach) {
        const matched = (row.keywords || []).some(k => normName.includes(k));
        if (matched) {
            return {
                diem_so_y_te: (row.diem_thang_5 !== null && row.diem_thang_5 !== undefined && Number.isFinite(Number(row.diem_thang_5))) ? Number(Number(row.diem_thang_5).toFixed(2)) : null,
                diem_so_y_te_thang_1000: (row.diem_thang_1000 !== null && row.diem_thang_1000 !== undefined && Number.isFinite(Number(row.diem_thang_1000))) ? Number(row.diem_thang_1000) : null,
                nam_danh_gia_so_y_te: row.nam_cong_bo || null,
                xep_hang_so_y_te: row.xep_hang_tphcm || null,
                chung_nhan_chat_luong: row.chung_nhan || null,
                nguon_chat_luong_so_y_te: soYTeQualityData.nguon || 'Sở Y tế TP.HCM (medinet.gov.vn)'
            };
        }
    }
    return {
        diem_so_y_te: null,
        diem_so_y_te_thang_1000: null,
        nam_danh_gia_so_y_te: null,
        xep_hang_so_y_te: null,
        chung_nhan_chat_luong: null,
        nguon_chat_luong_so_y_te: null
    };
}

let googlePlacesRatingCache = {};
try {
    if (fs.existsSync(GOOGLE_PLACES_CACHE_PATH)) {
        googlePlacesRatingCache = JSON.parse(fs.readFileSync(GOOGLE_PLACES_CACHE_PATH, 'utf8')) || {};
    }
} catch {
    googlePlacesRatingCache = {};
}

function luuCacheGooglePlaces() {
    try {
        fs.writeFileSync(GOOGLE_PLACES_CACHE_PATH, JSON.stringify(googlePlacesRatingCache, null, 2), 'utf8');
    } catch {}
}

function layKeyGooglePlaces(bv = {}) {
    return `${normalizeText(bv.ten_benh_vien || '')}|${normalizeText(bv.khu_vuc || '')}`;
}

function layDanhGiaGoogleTuCache(bv = {}) {
    const key = layKeyGooglePlaces(bv);
    const hit = googlePlacesRatingCache[key];
    if (hit && (Date.now() - Number(hit.ts || 0)) < GOOGLE_PLACES_TTL_MS) {
        return {
            diem_google_maps: Number.isFinite(Number(hit.rating)) ? Number(hit.rating) : null,
            so_luot_danh_gia: Number.isFinite(Number(hit.reviews)) ? Number(hit.reviews) : null,
            google_maps_uri: hit.googleMapsUri || null,
            nguon_danh_gia: hit.rating ? 'GOOGLE_PLACES_LIVE' : null
        };
    }
    return {
        diem_google_maps: null,
        so_luot_danh_gia: null,
        google_maps_uri: null,
        nguon_danh_gia: null
    };
}

// Gọi Google Places API (New) chính thức để lấy đánh giá sao & số lượt đánh giá THẬT theo thời gian thực
async function layDanhGiaGoogleMapsThucTe(bv = {}) {
    const apiKey = (process.env.GOOGLE_MAPS_API_KEY || '').trim();
    if (!apiKey) return layDanhGiaGoogleTuCache(bv);

    const key = layKeyGooglePlaces(bv);
    const cached = googlePlacesRatingCache[key];
    if (cached && (Date.now() - Number(cached.ts || 0)) < GOOGLE_PLACES_TTL_MS) {
        return {
            diem_google_maps: Number.isFinite(Number(cached.rating)) ? Number(cached.rating) : null,
            so_luot_danh_gia: Number.isFinite(Number(cached.reviews)) ? Number(cached.reviews) : null,
            google_maps_uri: cached.googleMapsUri || null,
            nguon_danh_gia: cached.rating ? 'GOOGLE_PLACES_LIVE' : null
        };
    }

    const queryText = [bv.ten_benh_vien, bv.khu_vuc || 'TP. Hồ Chí Minh', 'Việt Nam'].filter(Boolean).join(', ');
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 4500);
    try {
        const resp = await fetch('https://places.googleapis.com/v1/places:searchText', {
            method: 'POST',
            signal: controller.signal,
            headers: {
                'Content-Type': 'application/json',
                'X-Goog-Api-Key': apiKey,
                'X-Goog-FieldMask': 'places.displayName,places.rating,places.userRatingCount,places.googleMapsUri'
            },
            body: JSON.stringify({
                textQuery: queryText,
                languageCode: 'vi',
                regionCode: 'VN',
                maxResultCount: 1
            })
        });
        if (!resp.ok) return layDanhGiaGoogleTuCache(bv);
        const data = await resp.json();
        const place = Array.isArray(data?.places) ? data.places[0] : null;
        const rating = Number.isFinite(Number(place?.rating)) ? Number(Number(place.rating).toFixed(1)) : null;
        const reviews = Number.isFinite(Number(place?.userRatingCount)) ? Number(place.userRatingCount) : null;
        const googleMapsUri = place?.googleMapsUri || null;

        googlePlacesRatingCache[key] = {
            rating,
            reviews,
            googleMapsUri,
            ts: Date.now()
        };
        luuCacheGooglePlaces();

        return {
            diem_google_maps: rating,
            so_luot_danh_gia: reviews,
            google_maps_uri: googleMapsUri,
            nguon_danh_gia: rating ? 'GOOGLE_PLACES_LIVE' : null
        };
    } catch {
        return layDanhGiaGoogleTuCache(bv);
    } finally {
        clearTimeout(timer);
    }
}

// Lấy song song đánh giá Google Maps THẬT cho top cơ sở ứng viên (chỉ chạy khi có GOOGLE_MAPS_API_KEY)
async function boSungDanhGiaGoogleMapsRealtime(hospitals = [], maxFetch = 12) {
    const apiKey = (process.env.GOOGLE_MAPS_API_KEY || '').trim();
    const list = Array.isArray(hospitals) ? hospitals : [];
    if (!apiKey || list.length === 0) {
        return {
            googleRatingsEnabled: false,
            hospitals: list.map(bv => ({ ...bv, ...layDanhGiaGoogleTuCache(bv) }))
        };
    }

    const targets = list.slice(0, maxFetch);
    const concurrency = 4;
    const resultsMap = new Map();
    for (let i = 0; i < targets.length; i += concurrency) {
        const batch = targets.slice(i, i + concurrency);
        const batchRes = await Promise.all(batch.map(async (bv) => ({
            key: layKeyGooglePlaces(bv),
            info: await layDanhGiaGoogleMapsThucTe(bv)
        })));
        for (const r of batchRes) resultsMap.set(r.key, r.info);
    }

    return {
        googleRatingsEnabled: true,
        hospitals: list.map(bv => {
            const key = layKeyGooglePlaces(bv);
            const live = resultsMap.get(key) || layDanhGiaGoogleTuCache(bv);
            return { ...bv, ...live };
        })
    };
}

function ganTrangThaiHoatDongChoDanhSach(hospitals, now = new Date()) {
    return (hospitals || []).map(bv => ({
        ...bv,
        ...layDiemChatLuongSoYTe(bv),
        ...layDanhGiaGoogleTuCache(bv),
        trang_thai_hoat_dong: tinhTrangThaiHoatDongVN(bv, now)
    }));
}

module.exports = {
    OPENDATA_BASE_URL,
    OPENDATA_RESOURCE_ID,
    TAM_QUAN_TPHCM,
    DIEM_NEO_QUAN_TPHCM,
    taiToanBoBenhVienOpenData,
    tinhTrangThaiHoatDongVN,
    ganTrangThaiHoatDongChoDanhSach,
    layDiemChatLuongSoYTe,
    layDanhGiaGoogleMapsThucTe,
    boSungDanhGiaGoogleMapsRealtime,
    layThoiGianVietNam,
    chuanHoaQuanTuDiaChi,
    chuanHoaTenCoSoYTe,
    chuanHoaDiaChiSach,
    layToaDoDaGeocode,
    luuToaDoDaGeocode
};
