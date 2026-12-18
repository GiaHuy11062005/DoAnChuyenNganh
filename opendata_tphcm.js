const fs = require('fs');
const path = require('path');
const { normalizeText, suyLuanTuyenBenhVien } = require('./db');

const OPENDATA_BASE_URL = 'https://opendata.hochiminhcity.gov.vn/api/action/datastore/search.json';
const OPENDATA_RESOURCE_ID = 'c00e92e9-5f0a-4bb9-b536-c35d65c1ec74';
const CACHE_TTL_MS = 30 * 60 * 1000; // 30 phút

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
    const n = normalizeText(`${diaChi} ${tenCoSo}`);
    const rules = [
        ['Quận 12', /\b(quan 12|q 12|q12)\b/],
        ['Quận 11', /\b(quan 11|q 11|q11)\b/],
        ['Quận 10', /\b(quan 10|q 10|q10)\b/],
        ['Thành phố Thủ Đức', /\b(thu duc|quan 2|q 2|q2|quan 9|q 9|q9)\b/],
        ['Quận Bình Thạnh', /\bbinh thanh\b/],
        ['Quận Bình Tân', /\bbinh tan\b/],
        ['Quận Gò Vấp', /\bgo vap\b/],
        ['Quận Phú Nhuận', /\bphu nhuan\b/],
        ['Quận Tân Bình', /\btan binh\b/],
        ['Quận Tân Phú', /\btan phu\b/],
        ['Huyện Bình Chánh', /\bbinh chanh\b/],
        ['Huyện Cần Giờ', /\bcan gio\b/],
        ['Huyện Củ Chi', /\bcu chi\b/],
        ['Huyện Hóc Môn', /\bhoc mon\b/],
        ['Huyện Nhà Bè', /\bnha be\b/],
        ['Quận 1', /\b(quan 1|q 1|q1)\b/],
        ['Quận 3', /\b(quan 3|q 3|q3)\b/],
        ['Quận 4', /\b(quan 4|q 4|q4)\b/],
        ['Quận 5', /\b(quan 5|q 5|q5)\b/],
        ['Quận 6', /\b(quan 6|q 6|q6)\b/],
        ['Quận 7', /\b(quan 7|q 7|q7)\b/],
        ['Quận 8', /\b(quan 8|q 8|q8)\b/]
    ];
    for (const [quan, re] of rules) {
        if (re.test(n)) return quan;
    }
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
    const laPhongKham = (!nTen.includes('benh vien') && nLoai.includes('phong kham')) || nTen.startsWith('phong kham');
    const laBenhVien = !laTrungTamYTe && !laPhongKham;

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

async function fetchDatastoreAllPages(extraQueryParams, maxPages = 6) {
    const records = [];
    let offset = 0;
    const limit = 100;

    for (let page = 0; page < maxPages; page++) {
        const url = `${OPENDATA_BASE_URL}?resource_id=${OPENDATA_RESOURCE_ID}&limit=${limit}&offset=${offset}${extraQueryParams}`;
        const ctrl = new AbortController();
        const timer = setTimeout(() => ctrl.abort(), 7000);
        try {
            const resp = await fetch(url, {
                headers: { 'Accept': 'application/json', 'User-Agent': 'IS027-BHYT-TPHCM/2.0' },
                signal: ctrl.signal
            });
            clearTimeout(timer);
            if (!resp.ok) break;
            const data = await resp.json();
            const batch = data?.result?.records || [];
            const total = Number(data?.result?.total) || 0;
            records.push(...batch);
            offset += batch.length;
            if (batch.length < limit || offset >= total) break;
        } catch {
            clearTimeout(timer);
            break;
        }
    }
    return records;
}

function timToaDoTuSeed(tenCoSo, khuVuc, idx) {
    const nTen = normalizeText(tenCoSo);
    const exact = localSeedHospitals.find(s => {
        const ns = normalizeText(s.ten_benh_vien);
        return ns === nTen || ns.includes(nTen) || nTen.includes(ns);
    });
    if (exact && exact.vi_do && exact.kinh_do) {
        return { vi_do: Number(exact.vi_do), kinh_do: Number(exact.kinh_do), tuyenSeed: exact };
    }
    const base = TAM_QUAN_TPHCM[khuVuc] || { lat: 10.7769, lon: 106.7009 };
    // Tạo độ lệch nhỏ để các ghim trên bản đồ không đè khít lên nhau
    const angle = (idx * 137.5) * (Math.PI / 180);
    const radius = 0.004 + ((idx % 5) * 0.0018);
    return {
        vi_do: Number((base.lat + Math.cos(angle) * radius).toFixed(6)),
        kinh_do: Number((base.lon + Math.sin(angle) * radius).toFixed(6)),
        tuyenSeed: null
    };
}

async function taiToanBoBenhVienOpenData(forceRefresh = false) {
    const nowMs = Date.now();
    if (!forceRefresh && openDataCache.hospitals.length > 0 && (nowMs - openDataCache.fetchedAt) < CACHE_TTL_MS) {
        return openDataCache;
    }
    if (pendingFetchPromise && !forceRefresh) {
        return pendingFetchPromise;
    }

    pendingFetchPromise = (async () => {
        try {
            // Gọi song song phân trang TOÀN BỘ Bệnh viện đa khoa, Bệnh viện chuyên khoa, Trung tâm Y tế & Phòng khám đa khoa từ Cổng dữ liệu mở TP.HCM
            const [bvDaKhoa, bvChuyenKhoa, trungTamYT, queryBV, pkDaKhoa] = await Promise.all([
                fetchDatastoreAllPages(`&filters[TenHinhThuc]=${encodeURIComponent('Bệnh viện đa khoa')}`, 3),
                fetchDatastoreAllPages(`&filters[TenHinhThuc]=${encodeURIComponent('Bệnh viện chuyên khoa')}`, 3),
                fetchDatastoreAllPages(`&query=${encodeURIComponent('Trung tâm Y tế')}`, 2),
                fetchDatastoreAllPages(`&query=${encodeURIComponent('Bệnh viện')}`, 3),
                fetchDatastoreAllPages(`&filters[TenHinhThuc]=${encodeURIComponent('Phòng khám đa khoa')}`, 5)
            ]);

            const rawAll = [...bvDaKhoa, ...bvChuyenKhoa, ...trungTamYT, ...queryBV, ...pkDaKhoa];
            if (rawAll.length === 0) {
                throw new Error('OpenData API không phản hồi dữ liệu');
            }

            const seen = new Set();
            const normalizedList = [];
            let seq = 1;

            for (const r of rawAll) {
                const ten = (r.TenCoSo || '').trim();
                const hinhThuc = (r.TenHinhThuc || '').trim();
                const nTen = normalizeText(ten);
                const nLoai = normalizeText(hinhThuc);
                if (!ten) continue;

                // Giữ TOÀN BỘ Bệnh viện đa khoa, Bệnh viện chuyên khoa, Trung tâm Y tế và Phòng khám đa khoa (có KCB BHYT theo quận/huyện)
                const laCoSoKCB = nLoai.includes('benh vien') || nTen.startsWith('benh vien') || nTen.includes('trung tam y te') || nLoai.includes('phong kham da khoa');
                if (!laCoSoKCB) continue;

                const dedupKey = (r.SoGiayPhep || '').trim() || nTen;
                if (seen.has(dedupKey) || seen.has(nTen)) continue;
                seen.add(dedupKey);
                seen.add(nTen);

                const khuVuc = chuanHoaQuanTuDiaChi(r.DiaChi || '', ten);
                const { vi_do, kinh_do, tuyenSeed } = timToaDoTuSeed(ten, khuVuc, seq);
                const laPhongKhamDK = nLoai.includes('phong kham da khoa') && !nTen.startsWith('benh vien');
                const tuyenInfo = tuyenSeed
                    ? {
                        tuyen_kham: tuyenSeed.tuyen_kham,
                        ty_le_chi_tra_noi_tru: tuyenSeed.ty_le_chi_tra_noi_tru,
                        ty_le_chi_tra_ngoai_tru: tuyenSeed.ty_le_chi_tra_ngoai_tru
                    }
                    : (laPhongKhamDK
                        ? { tuyen_kham: 'Tuyến Quận/Huyện (Phòng khám ĐK)', ty_le_chi_tra_noi_tru: 100, ty_le_chi_tra_ngoai_tru: 100 }
                        : suyLuanTuyenBenhVien(ten));

                normalizedList.push({
                    ma_bv: `OD_${String(seq++).padStart(3, '0')}`,
                    ten_benh_vien: ten,
                    khu_vuc: khuVuc,
                    dia_chi: (r.DiaChi || khuVuc).trim(),
                    so_giay_phep: (r.SoGiayPhep || '').trim(),
                    ngay_cap: (r.NgayCap || '').slice(0, 10),
                    tinh_trang_phap_ly: (r.TinhTrang || 'Đang hoạt động').trim(),
                    hinh_thuc_to_chuc: hinhThuc || 'Bệnh viện',
                    la_benh_vien: !laPhongKhamDK,
                    ...tuyenInfo,
                    vi_do,
                    kinh_do,
                    khoang_cach_km: 2.5,
                    nguon: 'OPENDATA_TPHCM'
                });
            }

            // Bổ sung các bệnh viện tuyến TW / công lập lớn từ seed (như BV Chợ Rẫy, ĐH Y Dược, 175... nếu trực thuộc Bộ Y tế/Bộ Quốc phòng không nằm trong cấp phép SYT TP.HCM)
            for (const s of localSeedHospitals) {
                const ns = normalizeText(s.ten_benh_vien);
                const exists = normalizedList.some(x => {
                    const nx = normalizeText(x.ten_benh_vien);
                    return nx === ns || nx.includes(ns) || ns.includes(nx);
                });
                if (!exists) {
                    normalizedList.push({
                        ...s,
                        tinh_trang_phap_ly: 'Đang hoạt động',
                        hinh_thuc_to_chuc: s.ten_benh_vien.toLowerCase().includes('trung tâm y tế') ? 'Trung tâm Y tế' : 'Bệnh viện trực thuộc Bộ/TP',
                        nguon: 'OPENDATA_BO_YTE'
                    });
                }
            }

            openDataCache = {
                fetchedAt: Date.now(),
                sourceOnline: true,
                totalFromApi: rawAll.length,
                hospitals: normalizedList
            };
            return openDataCache;
        } catch {
            // Fallback an toàn nếu cổng Open Data tạm mất kết nối
            const fallback = localSeedHospitals.map(s => ({
                ...s,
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

function ganTrangThaiHoatDongChoDanhSach(hospitals, now = new Date()) {
    return (hospitals || []).map(bv => ({
        ...bv,
        trang_thai_hoat_dong: tinhTrangThaiHoatDongVN(bv, now)
    }));
}

module.exports = {
    OPENDATA_BASE_URL,
    OPENDATA_RESOURCE_ID,
    taiToanBoBenhVienOpenData,
    tinhTrangThaiHoatDongVN,
    ganTrangThaiHoatDongChoDanhSach,
    layThoiGianVietNam,
    chuanHoaQuanTuDiaChi
};
