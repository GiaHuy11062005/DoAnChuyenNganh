const express = require('express');
const fs = require('fs');
const {
    pool,
    NHOM_QUYEN_LOI_CHUAN,
    normalizeText,
    timLuatTheoMa,
    trichDoanBoiVang,
    tinhQuyenLoiBHYT,
    xacDinhCapChuyenMon2025
} = require('./db');
const { taiToanBoBenhVienOpenData, TAM_QUAN_TPHCM } = require('./opendata_tphcm');

const router = express.Router();

let CHAT_DATASET_BV = [];
try {
    CHAT_DATASET_BV = JSON.parse(fs.readFileSync('./data/benh_vien_tphcm.json', 'utf8'));
} catch {
    CHAT_DATASET_BV = [];
}

const CHAT_QUAN_TPHCM = [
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

function tinhKhoangCachKmChat(lat1, lon1, lat2, lon2) {
    if (![lat1, lon1, lat2, lon2].every(v => v !== null && v !== undefined && v !== '' && Number.isFinite(Number(v)))) return null;
    const R = 6371;
    const dLat = (Number(lat2) - Number(lat1)) * Math.PI / 180;
    const dLon = (Number(lon2) - Number(lon1)) * Math.PI / 180;
    const a = Math.sin(dLat / 2) ** 2 + Math.cos(Number(lat1) * Math.PI / 180) * Math.cos(Number(lat2) * Math.PI / 180) * Math.sin(dLon / 2) ** 2;
    return Number((R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a))).toFixed(1));
}

function phatHienQuanTrongTinNhan(textNorm) {
    const sorted = [...CHAT_QUAN_TPHCM].sort((a, b) => b.ten.length - a.ten.length);
    for (const q of sorted) {
        for (const al of q.aliases) {
            const re = new RegExp(`(?:^|\\s)${al.replace(/\s+/g, '\\s+')}(?:$|\\s)`);
            if (re.test(textNorm)) return q.ten;
        }
    }
    return '';
}

function taoGoogleMapsDirectionsUrl(bv, userLocation = null) {
    const hasOrigin = userLocation && Number.isFinite(Number(userLocation.lat)) && Number.isFinite(Number(userLocation.lon));
    const originPart = hasOrigin ? `&origin=${Number(userLocation.lat)},${Number(userLocation.lon)}` : '';
    if (bv.google_maps_uri && String(bv.google_maps_uri).startsWith('http')) {
        return bv.google_maps_uri;
    }

    const tenSach = String(bv.ten_benh_vien || bv.tenBenhVien || '')
        .replace(/\(\s*(?:đúng tuyến|trái tuyến|tuyến\s+[^)]*|quận\s*(?:2|9|thủ\s*đức)\s*cũ|trực thuộc[^)]*)\s*\)/gi, '')
        .replace(/\s*[-–]\s*(?:chi nhánh|thuộc)\s+(?:công ty|cty)[^,;]*/gi, '')
        .replace(/^(?:công ty\s+(?:tnhh|cổ phần|cp)\s+)/i, '')
        .replace(/\s+/g, ' ')
        .trim();
    const khuVuc = String(bv.khu_vuc || bv.khuVuc || '').trim();
    const isGenericNoBrand = !tenSach
        || /^phòng\s+khám\s*(?:đa\s+khoa)?$/i.test(tenSach)
        || /thuộc\s+chi\s+nhánh|vệ\s+tinh|điều\s+trị\s+hiv/i.test(tenSach);

    let placeQuery = '';
    if (!isGenericNoBrand) {
        const parts = [tenSach];
        const normTen = normalizeText(tenSach);
        const normKV = normalizeText(khuVuc);
        const normKVCore = normKV.replace(/^(?:quan|huyen|thanh pho|tp\.?)\s+/, '');
        if (khuVuc && !normKV.includes('ho chi minh') && !normTen.includes(normKV) && (!normKVCore || normKVCore.length < 3 || !normTen.includes(normKVCore))) {
            parts.push(khuVuc);
        }
        if (!normTen.includes('ho chi minh') && !normTen.includes('tp hcm') && !normTen.includes('tphcm')) {
            parts.push('TP. Hồ Chí Minh');
        }
        placeQuery = parts.join(', ');
    } else {
        placeQuery = String(bv.dia_chi || bv.diaChi || khuVuc || 'Bệnh viện TP. Hồ Chí Minh')
            .replace(/([a-zà-ỹ0-9])(Phường|Quận|Huyện|Thành phố|TP\.?\s*Hồ Chí Minh)/g, '$1, $2')
            .replace(/\s+/g, ' ')
            .trim();
    }

    // Luôn mở thẳng trang Place của Google Maps (/maps/search/) để hiển thị ảnh bệnh viện, sao đánh giá & nhận xét
    const destination = encodeURIComponent(placeQuery || 'Bệnh viện TP. Hồ Chí Minh');
    return `https://www.google.com/maps/search/?api=1&query=${destination}`;
}

function gopDanhSachBenhVienChat(dbBV = [], openDataBV = []) {
    const seen = new Set();
    const merged = [];
    for (const src of [dbBV, openDataBV, CHAT_DATASET_BV]) {
        for (const bv of (src || [])) {
            const key = normalizeText(bv.ten_benh_vien);
            if (!key || seen.has(key)) continue;
            seen.add(key);
            merged.push(bv);
        }
    }
    return merged;
}

function chonBenhVienNguCanhChat({ allMergedBV, hoSo, messageNorm, userLocation = null }) {
    const normDK = normalizeText(hoSo?.noi_dang_ky_kcb || '');
    const quanMsg = phatHienQuanTrongTinNhan(messageNorm);
    const quanHoSo = phatHienQuanTrongTinNhan(normalizeText(hoSo?.khu_vuc_sinh_song || hoSo?.dia_chi || ''));
    const quanTarget = quanMsg || quanHoSo;
    const normQuan = normalizeText(quanTarget);
    const hasGPS = userLocation && Number.isFinite(Number(userLocation.lat)) && Number.isFinite(Number(userLocation.lon));

    const scored = allMergedBV.map(bv => {
        const nTen = normalizeText(bv.ten_benh_vien);
        const nArea = normalizeText(`${bv.khu_vuc || ''} ${bv.dia_chi || ''} ${bv.ten_benh_vien || ''}`);
        const nTuyen = normalizeText(bv.tuyen_kham || '');
        const isNoiDK = Boolean(normDK && (nTen.includes(normDK) || normDK.includes(nTen)));
        const isHuyen = nTuyen.includes('huyen') || nTuyen.includes('quan') || nTuyen.includes('xa');
        const dungTuyen = isNoiDK || isHuyen;
        const dist = hasGPS ? tinhKhoangCachKmChat(userLocation.lat, userLocation.lon, bv.vi_do, bv.kinh_do) : (Number(bv.khoang_cach_km) || null);

        let score = 0;
        if (isNoiDK) score += 45;
        if (normQuan && nArea.includes(normQuan)) score += 40;
        if (dungTuyen) score += 25;
        if (hasGPS && dist !== null) score += Math.max(0, 30 - dist * 3);
        const shortName = nTen.replace(/^benh vien\s+/, '');
        if (shortName.length >= 4 && messageNorm.includes(shortName)) score += 60;
        return { ...bv, dung_tuyen: dungTuyen, is_noi_dk: isNoiDK, dist_chat: dist, _score: score };
    });

    scored.sort((a, b) => b._score - a._score || (a.dist_chat ?? 99) - (b.dist_chat ?? 99));
    return { quanTarget, danhSach: scored.slice(0, 14) };
}

// ==========================================
// 1. CẤU HÌNH GEMINI RESILIENT (CHỐNG LỖI 503 HIGH DEMAND & HỖ TRỢ NHIỀU KEY)
// ==========================================
function getGeminiKeys() {
    const multi = (process.env.GEMINI_API_KEYS || '')
        .split(',')
        .map(k => k.trim())
        .filter(Boolean);
    const single = (process.env.GEMINI_API_KEY || '').trim();
    const all = [...multi, ...(single && !multi.includes(single) ? [single] : [])];
    return all.filter(k => k !== 'dan_key_cua_ban_vao_day');
}

function getGeminiModelChain() {
    const primary = (process.env.GEMINI_MODEL || 'gemini-3.5-flash-lite').trim();
    const backups = [
        'gemini-3.5-flash',
        'gemini-3.1-flash-lite',
        'gemini-flash-lite-latest',
        'gemini-3.6-flash'
    ];
    return [primary, ...backups.filter(m => m !== primary)];
}

const sleep = (ms) => new Promise(r => setTimeout(r, ms));

async function callGeminiJSON({ systemInstruction, contents, temperature = 0.2, timeoutMs = 14000 }) {
    const keys = getGeminiKeys();
    if (keys.length === 0) return null;

    const models = getGeminiModelChain();

    for (const apiKey of keys) {
        let keyExhausted = false;

        for (const model of models) {
            const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(apiKey)}`;
            const controller = new AbortController();
            const timer = setTimeout(() => controller.abort(), timeoutMs);

            try {
                const body = {
                    contents,
                    generationConfig: {
                        temperature,
                        responseMimeType: 'application/json'
                    }
                };
                if (systemInstruction) {
                    body.system_instruction = { parts: [{ text: systemInstruction }] };
                }

                const resp = await fetch(url, {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify(body),
                    signal: controller.signal
                });

                if (resp.ok) {
                    const data = await resp.json();
                    const rawText = data?.candidates?.[0]?.content?.parts?.[0]?.text || '';
                    const cleaned = rawText.replace(/^```json\s*/i, '').replace(/```$/i, '').trim();
                    const parsed = JSON.parse(cleaned);
                    return { parsed, model };
                }

                const errTxt = await resp.text().catch(() => '');
                console.warn(`Gemini [${model}] HTTP ${resp.status}: ${errTxt.slice(0, 160)}`);

                // 429: Hết quota key hiện tại -> xoay sang key tiếp theo (nếu có)
                if (resp.status === 429) {
                    keyExhausted = true;
                    break;
                }
                // 400/401/403: Key không hợp lệ -> chuyển key khác
                if (resp.status === 400 || resp.status === 401 || resp.status === 403) {
                    keyExhausted = true;
                    break;
                }
                // 503/500/404: Model quá tải (high demand) hoặc không tồn tại -> nghỉ ngắn rồi chuyển model dự phòng
                await sleep(500);
            } catch (err) {
                console.warn(`Gemini [${model}] error:`, err.message);
                await sleep(300);
            } finally {
                clearTimeout(timer);
            }
        }

        if (!keyExhausted) break;
    }

    return null;
}

// ==========================================
// 2. PHÂN LOẠI 5 NHÓM QUYỀN LỢI BHYT (HYBRID: GEMINI AI + WEIGHTED SCORING)
// ==========================================
const CAU_HINH_6_NHOM_PHAN_LOAI = [
    {
        index: 0,
        maLuat: 'LUAT_31',
        lyDoMacDinh: 'Nội dung liên quan đến đề nghị thanh toán trực tiếp / hoàn tiền BHYT theo Điều 31 Luật BHYT (40/VBHN-VPQH) & Thông tư 22/2024/TT-BYT.',
        giayTo: ['Hóa đơn tài chính / biên lai có mộc đỏ', 'Giấy ra viện đóng mộc đỏ', 'Giấy xác nhận bệnh viện hết thuốc/vật tư (nếu mua ngoài theo TT 22/2024)', 'Bản chụp CCCD / Thẻ BHYT'],
        rules: [
            { kw: 'thanh toan truc tiep', w: 4.5 }, { kw: 'hoan tien', w: 4.2 }, { kw: 'thong tu 22', w: 4.2 },
            { kw: 'tu mua thuoc', w: 4.0 }, { kw: 'mua thuoc ngoai', w: 4.0 }, { kw: 'benh vien het thuoc', w: 4.0 },
            { kw: 'het thuoc', w: 3.5 }, { kw: 'mua ngoai', w: 3.2 }, { kw: 'moc do', w: 3.0 },
            { kw: 'chua kip xuat trinh', w: 3.5 }, { kw: 'mat y thuc', w: 3.5 }, { kw: 'chua ky hop dong', w: 3.8 },
            { kw: 'loi the', w: 2.8 }, { kw: 'tam khoa', w: 2.8 }, { kw: 'hoa don', w: 2.2 },
            { kw: 'bien lai', w: 1.8 }, { kw: 'tu tra tien', w: 2.2 }, { kw: 'hoan tra', w: 3.2 },
            { kw: 'cap cuu', w: 1.8 }
        ]
    },
    {
        index: 1,
        maLuat: 'LUAT_21',
        lyDoMacDinh: 'Nội dung liên quan đến đối chiếu phạm vi & mức trần chi trả BHYT đối với phẫu thuật, dịch vụ kỹ thuật cao hoặc vật tư y tế tiêu hao.',
        giayTo: ['Bảng kê chi tiết chi phí phẫu thuật & vật tư y tế (Mẫu 01/BV, 02/BV)', 'Giấy ra viện có mộc đỏ', 'Hóa đơn phần vật tư y tế / dịch vụ kỹ thuật', 'Giấy chuyển tuyến (nếu có)'],
        rules: [
            { kw: 'vat tu y te', w: 4.2 }, { kw: 'vat tu tieu hao', w: 4.2 }, { kw: 'ky thuat cao', w: 3.8 },
            { kw: 'phau thuat', w: 3.5 }, { kw: 'thay khop', w: 3.8 }, { kw: 'dat stent', w: 3.8 },
            { kw: 'stent', w: 3.5 }, { kw: 'nep vit', w: 3.5 }, { kw: 'nep oc', w: 3.5 },
            { kw: 'thuy tinh the', w: 3.5 }, { kw: 'ca mo', w: 3.2 }, { kw: 'vat tu', w: 3.0 },
            { kw: 'tieu hao', w: 2.8 }, { kw: 'tham dinh', w: 2.6 }, { kw: 'mo day chang', w: 3.2 },
            { kw: 'mo tim', w: 3.2 }, { kw: 'mo mat', w: 2.6 }, { kw: 'mo ', w: 2.0 }
        ]
    },
    {
        index: 2,
        maLuat: 'LUAT_22_TRAI_TUYEN',
        lyDoMacDinh: 'Nội dung liên quan đến xác nhận miễn cùng chi trả 5 năm liên tục hoặc quyền lợi bệnh hiếm / bệnh hiểm nghèo lên thẳng tuyến trên.',
        giayTo: ['Các biên lai cùng chi trả BHYT trong năm (>6 tháng lương cơ sở)', 'Giấy xác nhận chẩn đoán bệnh hiểm nghèo / bệnh hiếm', 'Ảnh thẻ BHYT / VssID thể hiện đủ 5 năm liên tục', 'Giấy ra viện gần nhất'],
        rules: [
            { kw: '5 nam lien tuc', w: 4.5 }, { kw: 'nam nam lien tuc', w: 4.5 }, { kw: 'mien cung chi tra', w: 4.5 },
            { kw: '6 thang luong', w: 4.2 }, { kw: 'benh hiem ngheo', w: 4.2 }, { kw: 'benh hiem', w: 4.0 },
            { kw: 'len thang tuyen tren', w: 3.8 }, { kw: '5 nam', w: 3.5 }, { kw: 'lien tuc', w: 2.8 },
            { kw: 'hiem ngheo', w: 3.5 }, { kw: 'ung thu', w: 3.2 }, { kw: 'chay than', w: 3.0 },
            { kw: 'hoa tri', w: 2.8 }, { kw: 'xa tri', w: 2.8 }, { kw: 'cung chi tra', w: 2.5 },
            { kw: 'len thang', w: 2.4 }
        ]
    },
    {
        index: 3,
        maLuat: 'LUAT_19_26',
        lyDoMacDinh: 'Nội dung liên quan đến gia hạn thẻ hết hạn, đổi nơi đăng ký KCB ban đầu (15 ngày đầu mỗi quý) hoặc điều chỉnh thông tin thẻ BHYT theo Điều 16, 19, 26 Luật BHYT (40/VBHN-VPQH).',
        giayTo: ['Ảnh chụp CCCD (2 mặt) hoặc giấy khai sinh', 'Tờ khai điều chỉnh thông tin / đổi nơi ĐK KCB (Mẫu TK1-TS)', 'Biên lai đóng gia hạn BHYT (nếu gia hạn thẻ)'],
        rules: [
            { kw: 'gia han the', w: 4.5 }, { kw: 'doi noi dang ky', w: 4.5 }, { kw: 'doi noi kham', w: 4.2 },
            { kw: 'cap lai the', w: 4.2 }, { kw: 'sai thong tin', w: 4.0 }, { kw: 'chuyen doi thong tin', w: 4.2 },
            { kw: 'gia han', w: 3.6 }, { kw: 'het han', w: 3.4 }, { kw: 'doi noi', w: 3.2 },
            { kw: 'noi dang ky', w: 2.8 }, { kw: 'sua thong tin', w: 3.5 }, { kw: 'sai ten', w: 3.5 },
            { kw: 'sai ngay sinh', w: 3.5 }, { kw: 'tich hop', w: 2.6 }, { kw: 'vneid', w: 2.0 },
            { kw: 'mat the', w: 3.2 }, { kw: 'the bhyt', w: 1.4 }
        ]
    },
    {
        index: 4,
        maLuat: 'LUAT_22',
        lyDoMacDinh: 'Nội dung liên quan đến khiếu nại bệnh viện tính sai mức hưởng % BHYT, áp sai đúng/trái tuyến hoặc từ chối thanh toán BHYT không đúng quy định tại Điều 21, 22, 28 Luật BHYT.',
        giayTo: ['Bảng kê chi phí KCB (Mẫu 01/BV hoặc 02/BV) thể hiện tỷ lệ BHYT đã áp', 'Biên lai thu viện phí / hóa đơn đã thanh toán', 'Giấy ra viện / Giấy chuyển tuyến / Giấy xác nhận cấp cứu (nếu có)', 'Bản chụp Thẻ BHYT / CCCD / VNeID'],
        rules: [
            { kw: 'khieu nai', w: 4.8 }, { kw: 'tu choi thanh toan', w: 4.8 }, { kw: 'tu choi chi tra', w: 4.6 },
            { kw: 'tu choi bhyt', w: 4.6 }, { kw: 'bi tu choi', w: 4.0 }, { kw: 'khong cho huong', w: 4.2 },
            { kw: 'tinh sai muc huong', w: 4.6 }, { kw: 'sai muc huong', w: 4.4 }, { kw: 'sai ty le', w: 4.0 },
            { kw: 'tinh sai tuyen', w: 4.2 }, { kw: 'ap sai tuyen', w: 4.2 }, { kw: 'cat quyen loi', w: 4.0 },
            { kw: 'khong thanh toan', w: 3.4 }, { kw: 'tu choi', w: 3.0 }, { kw: 'tinh sai', w: 3.2 },
            { kw: 'khong ap dung bhyt', w: 4.2 }, { kw: 'thu tien cao', w: 2.8 }, { kw: 'ep dong tien', w: 3.4 }
        ]
    }
];

function kiemTraCanhBaoLoaiTruHoanTien(textNorm) {
    if (
        (textNorm.includes('tu y') || textNorm.includes('kham dich vu') || textNorm.includes('theo yeu cau') ||
            textNorm.includes('quen mang') || textNorm.includes('quen the') || textNorm.includes('khong xuat trinh')) &&
        !textNorm.includes('cap cuu') && !textNorm.includes('mat y thuc') &&
        !textNorm.includes('het thuoc') && !textNorm.includes('loi the') && !textNorm.includes('chua ky hop dong')
    ) {
        return 'Lưu ý quan trọng: Không áp dụng hoàn tiền BHYT cho trường hợp tự ý khám dịch vụ hoặc tự ý/quên không xuất trình CCCD/VNeID (trừ 4 điều kiện luật định như cấp cứu mất ý thức, hết thuốc TT 22/2024, lỗi thẻ...).';
    }
    return null;
}

// Weighted Scoring Classifier (thay thế if/else if cứng — hỗ trợ chấm điểm cả 6 nhóm, độ tin cậy & nhóm dự phòng)
function phanLoai6NhomAI(prompt) {
    const raw = String(prompt || '').trim();
    const t = normalizeText(raw);
    const canhBaoHoanTien = kiemTraCanhBaoLoaiTruHoanTien(t);

    if (!t || t.length < 3 || kiemTraNgoaiPhamVi(t)) {
        return {
            laNgoaiPhamVi: true,
            nhomIndex: -1,
            nhomQuyenLoi: null,
            doTinCay: 0,
            nhomDuPhong: null,
            maLuat: null,
            lyDo: 'Nội dung bạn nhập chưa liên quan đến quyền lợi BHYT, khám chữa bệnh hoặc đơn thư y tế. Vui lòng mô tả rõ vướng mắc về BHYT để hệ thống phân loại chính xác.',
            giayTo: [],
            canhBaoHoanTien: null,
            diem6Nhom: []
        };
    }

    const scored = CAU_HINH_6_NHOM_PHAN_LOAI.map(cfg => {
        let score = 0;
        const matchedKeywords = [];
        for (const r of cfg.rules) {
            const matched = r.kw.endsWith(' ')
                ? (t.includes(r.kw) || t.startsWith(r.kw))
                : t.includes(r.kw);
            if (matched) {
                score += r.w;
                matchedKeywords.push(r.kw.trim());
            }
        }
        return { ...cfg, score: Number(score.toFixed(2)), matchedKeywords };
    }).sort((a, b) => b.score - a.score);

    const top1 = scored[0];
    const top2 = scored[1];

    // Không khớp tín hiệu cụ thể nào dù có nhắc từ khóa chung (VD: "bhyt") -> độ tin cậy thấp, đề nghị mô tả thêm
    if (top1.score <= 0) {
        return {
            laNgoaiPhamVi: false,
            nhomIndex: 0,
            nhomQuyenLoi: NHOM_QUYEN_LOI_CHUAN[0],
            doTinCay: 52,
            nhomDuPhong: {
                nhomIndex: 3,
                nhomQuyenLoi: NHOM_QUYEN_LOI_CHUAN[3],
                doTinCay: 45
            },
            maLuat: 'LUAT_28',
            lyDo: 'Câu mô tả còn khá chung chung nên hệ thống tạm gợi ý Nhóm 1 (Thanh toán trực tiếp / Hoàn tiền). Bạn hãy ghi rõ thêm (hoàn tiền, phẫu thuật/vật tư, 5 năm liên tục hay gia hạn/đổi thẻ) để phân loại chính xác hơn.',
            giayTo: CAU_HINH_6_NHOM_PHAN_LOAI[0].giayTo,
            canhBaoHoanTien,
            diem6Nhom: scored.map(s => ({ nhomIndex: s.index, score: s.score }))
        };
    }

    // Tính độ tin cậy từ điểm top1 & khoảng cách với top2
    const margin = top1.score - (top2?.score || 0);
    let doTinCay = Math.round(58 + Math.min(26, top1.score * 4.2) + Math.min(12, margin * 2.5));
    doTinCay = Math.max(55, Math.min(93, doTinCay));

    let nhomDuPhong = null;
    if (top2 && top2.score > 0 && (top2.score >= top1.score * 0.45 || doTinCay < 78)) {
        const altConf = Math.max(35, Math.min(doTinCay - 6, Math.round((top2.score / Math.max(top1.score, 1)) * doTinCay)));
        nhomDuPhong = {
            nhomIndex: top2.index,
            nhomQuyenLoi: NHOM_QUYEN_LOI_CHUAN[top2.index],
            doTinCay: altConf
        };
    }

    const maLuat = top1.maLuat;

    return {
        laNgoaiPhamVi: false,
        nhomIndex: top1.index,
        nhomQuyenLoi: NHOM_QUYEN_LOI_CHUAN[top1.index],
        doTinCay,
        nhomDuPhong,
        maLuat,
        lyDo: top1.lyDoMacDinh,
        giayTo: top1.giayTo,
        canhBaoHoanTien,
        diem6Nhom: scored.map(s => ({ nhomIndex: s.index, score: s.score }))
    };
}

// Bộ phân loại Hybrid: Gọi Gemini AI thật (hiểu ngữ cảnh + đa ý + chặn ngoài phạm vi) -> fallback Weighted Scoring
async function phanLoai6NhomHybrid(prompt, hoSo = null) {
    const raw = String(prompt || '').trim();
    const t = normalizeText(raw);
    const localRes = phanLoai6NhomAI(raw);

    if (!raw || raw.length < 3) {
        return { ...localRes, engine: 'WEIGHTED_FALLBACK', model: 'weighted-scoring-v2' };
    }

    const keys = getGeminiKeys();
    if (keys.length === 0) {
        return { ...localRes, engine: 'WEIGHTED_FALLBACK', model: 'weighted-scoring-v2' };
    }

    const hoSoText = hoSo
        ? `Thẻ BHYT người gửi: mức hưởng ${hoSo.muc_huong_co_ban || 80}%, nơi ĐK ban đầu "${hoSo.noi_dang_ky_kcb || 'Chưa rõ'}", đủ 5 năm liên tục: ${hoSo.du_5_nam_lien_tuc ? 'Có' : 'Chưa'}.`
        : 'Chưa có thông tin thẻ BHYT cụ thể.';

    const aiPrompt = `Bạn là chuyên gia phân loại đơn thư Hành chính công về Bảo hiểm Y tế (BHYT) Việt Nam.
${hoSoText}

Người dân nhập nội dung: "${raw}"

5 NHÓM ĐƠN THƯ BHYT CHUẨN:
1. Đề nghị thanh toán trực tiếp chi phí BHYT (Hoàn tiền theo 4 điều kiện luật định: cấp cứu mất ý thức, tự mua thuốc/vật tư ngoài TT 22/2024 do BV hết hàng, lỗi thẻ, cơ sở chưa ký HĐ BHYT)
2. Yêu cầu thẩm định quyền lợi Phẫu thuật & Vật tư y tế (đối chiếu mức chi trả BHYT ca mổ, kỹ thuật cao, stent, thay khớp, vật tư tiêu hao theo bảng kê người dân nộp)
3. Đề nghị xác nhận quyền lợi Bệnh hiểm nghèo / 5 năm liên tục (miễn cùng chi trả >6 lần mức tham chiếu, 62 bệnh hiếm/hiểm nghèo lên thẳng Cấp Chuyên sâu)
4. Đề nghị gia hạn / Chuyển đổi thông tin thẻ BHYT (gia hạn thẻ hết hạn, đổi nơi ĐK KCB ban đầu, sửa sai thông tin thẻ, tích hợp VNeID)
5. Khiếu nại mức hưởng / Từ chối thanh toán BHYT (bệnh viện tính sai tỷ lệ % hưởng, áp sai đúng/trái tuyến, cấp cứu bị từ chối BHYT hoặc không giải quyết quyền lợi đúng quy định)

QUY TẮC BẮT BUỘC:
- Nếu nội dung KHÔNG liên quan đến 5 nhóm thủ tục BHYT trên (VD: ăn uống, giải trí, thời tiết, game, chuỗi vô nghĩa...) -> đặt "laNgoaiPhamVi": true, "nhomChinh": null, "doTinCay": 0.
- Nếu câu có nhiều ý chồng chéo (VD: vừa nhắc ca mổ/vật tư vừa nhắc hoàn tiền thuốc ngoài hoặc bị từ chối thanh toán) -> chọn "nhomChinh" (1..5) theo mục đích chính người dân muốn giải quyết, và điền "nhomDuPhong" (1..5) là nhóm liên quan thứ 2!
- Nếu người dân nhắc tự ý khám dịch vụ hoặc quên mang CCCD/thẻ (không phải cấp cứu mất ý thức) mà đòi hoàn tiền -> điền "canhBaoHoanTien" nhắc rõ quy định không hoàn tiền.

Trả về DUY NHẤT 1 JSON hợp lệ:
{
  "laNgoaiPhamVi": false,
  "nhomChinh": 1,
  "doTinCay": 90,
  "nhomDuPhong": null,
  "doTinCayDuPhong": null,
  "maDieuLuat": "LUAT_21 | LUAT_22 | LUAT_22_TRAI_TUYEN | LUAT_23 | LUAT_28",
  "lyDoPhanLoai": "1-2 câu ngắn gọn, dễ hiểu bằng tiếng Việt giải thích vì sao xếp vào nhóm này",
  "canhBaoHoanTien": null,
  "tieuDeDeXuat": "Tiêu đề đơn ngắn gọn phù hợp tình huống",
  "giayToCanChuanBi": ["Giấy tờ 1", "Giấy tờ 2", "Giấy tờ 3"]
}`;

    const gem = await callGeminiJSON({
        contents: [{ role: 'user', parts: [{ text: aiPrompt }] }],
        temperature: 0.1
    });

    if (!gem.ok || !gem.data) {
        return { ...localRes, engine: 'WEIGHTED_FALLBACK', model: 'weighted-scoring-v2' };
    }

    const d = gem.data;
    if (d.laNgoaiPhamVi === true) {
        return {
            laNgoaiPhamVi: true,
            nhomIndex: -1,
            nhomQuyenLoi: null,
            doTinCay: 0,
            nhomDuPhong: null,
            maLuat: null,
            lyDo: String(d.lyDoPhanLoai || 'Nội dung bạn nhập không thuộc phạm vi quyền lợi BHYT hoặc đơn thư y tế. Vui lòng nhập vướng mắc liên quan đến BHYT.'),
            giayTo: [],
            canhBaoHoanTien: null,
            tieuDeDeXuat: '',
            engine: 'GEMINI_AI',
            model: gem.model
        };
    }

    const numMain = Number(d.nhomChinh);
    const nhomIndex = (Number.isInteger(numMain) && numMain >= 1 && numMain <= NHOM_QUYEN_LOI_CHUAN.length)
        ? (numMain - 1)
        : (localRes.nhomIndex >= 0 ? localRes.nhomIndex : 0);

    const cfgMain = CAU_HINH_6_NHOM_PHAN_LOAI[nhomIndex];
    const confRaw = Number(d.doTinCay);
    const doTinCay = Number.isFinite(confRaw) ? Math.max(40, Math.min(99, Math.round(confRaw))) : (localRes.doTinCay || 85);

    const numAlt = Number(d.nhomDuPhong);
    let nhomDuPhong = null;
    if (Number.isInteger(numAlt) && numAlt >= 1 && numAlt <= NHOM_QUYEN_LOI_CHUAN.length && (numAlt - 1) !== nhomIndex) {
        const altConfRaw = Number(d.doTinCayDuPhong);
        const altConf = Number.isFinite(altConfRaw)
            ? Math.max(20, Math.min(doTinCay - 5, Math.round(altConfRaw)))
            : Math.max(30, Math.min(doTinCay - 12, 65));
        nhomDuPhong = {
            nhomIndex: numAlt - 1,
            nhomQuyenLoi: NHOM_QUYEN_LOI_CHUAN[numAlt - 1],
            doTinCay: altConf
        };
    } else if (localRes.nhomDuPhong && localRes.nhomDuPhong.nhomIndex !== nhomIndex && doTinCay < 82) {
        nhomDuPhong = localRes.nhomDuPhong;
    }

    const validLaws = ['LUAT_19_26', 'LUAT_21', 'LUAT_22', 'LUAT_22_TRAI_TUYEN', 'LUAT_23', 'LUAT_28', 'LUAT_31'];
    const maLuat = validLaws.includes(String(d.maDieuLuat || '').trim()) ? String(d.maDieuLuat).trim() : cfgMain.maLuat;
    const giayTo = Array.isArray(d.giayToCanChuanBi) && d.giayToCanChuanBi.length > 0
        ? d.giayToCanChuanBi.map(x => String(x || '').trim()).filter(Boolean).slice(0, 5)
        : cfgMain.giayTo;
    const canhBaoHoanTien = (d.canhBaoHoanTien && String(d.canhBaoHoanTien).trim() && String(d.canhBaoHoanTien).toLowerCase() !== 'null')
        ? String(d.canhBaoHoanTien).trim()
        : kiemTraCanhBaoLoaiTruHoanTien(t);

    return {
        laNgoaiPhamVi: false,
        nhomIndex,
        nhomQuyenLoi: NHOM_QUYEN_LOI_CHUAN[nhomIndex],
        doTinCay,
        nhomDuPhong,
        maLuat,
        lyDo: String(d.lyDoPhanLoai || cfgMain.lyDoMacDinh).trim(),
        giayTo,
        canhBaoHoanTien,
        tieuDeDeXuat: String(d.tieuDeDeXuat || '').trim(),
        engine: 'GEMINI_AI',
        model: gem.model
    };
}

// ==========================================
// 3. GUARDRAIL + RAG SYSTEM PROMPT + LOCAL FALLBACK ENGINE
// ==========================================
function kiemTraNgoaiPhamVi(textNorm) {
    const tuKhoaHopLe = [
        'don thu', 'tiep dan', 'tiep cong dan', 'lich tiep', 'khieu nai', 'to cao',
        'kien nghi', 'phan anh', 'gop y', 'dat dai', 'so do', 'giay phep', 'xay dung',
        'hanh chinh', 'can bo', 'thu tuc', 'bieu mau', 'bo sung', 'ho so', 'phieu phan hoi',
        'xu ly', 'gia han', 'chuyen doi', 'het han', 'cccd', 'vneid', 'dang ky',
        'bhyt', 'bao hiem', 'y te', 'benh', 'vien', 'kham', 'chua', 'thuoc', 'vat tu',
        'phau thuat', 'cap cuu', 'noi tru', 'ngoai tru', 'tuyen', 'hoan tien',
        'thanh toan', 'chi tra', 'muc huong', 'the bhyt', 'chuyen tuyen', '5 nam',
        'hiem ngheo', 'ung thu', 'chay than', 'ruot thua', 'sot xuat huyet', 'tham my',
        'moc do', 'hoa don', 'thong tu 22', 'vssid', 'dieu 21', 'dieu 22', 'dieu 23', 'dieu 28',
        'luat', 'quyen loi', 'bac si', 'cho ray', 'gia dinh', 'binh thanh', 'thu duc', 'go vap',
        'suc khoe', 'xet nghiem', 'giuong', 'ra vien', 'nhap vien', 'cung chi tra', 'tu choi',
        'boi thuong', 'tham dinh', 'duoc tra', 'cap the', 'loi the', 'mang the', 'ca mo', 'phieu',
        'mua bhyt', 'mua the', 'hieu luc', '30 ngay', 'su dung lien', 'dung ngay', 'dung lien', 'dong tien', 'dieu 16',
        'hoi suc', 'icu', 'tong quat', 'nguoi than', 'chi phi', 'du kien', 'bao nhieu', 'bo ra',
        'duong di', 'chi duong', 'ban do', 'google map', 'map', 'gan day', 'vi tri', 'tim mach',
        'dot quy', 'gay xuong', 'mat', 'phaco', 'day chang', 'da day', 'nhi dong', 'tu du',
        'quan 1', 'quan 3', 'quan 4', 'quan 5', 'quan 6', 'quan 7', 'quan 8', 'quan 10', 'quan 11', 'quan 12',
        'tan binh', 'tan phu', 'phu nhuan', 'binh tan', 'binh chanh', 'cu chi', 'hoc mon', 'nha be'
    ];
    if (tuKhoaHopLe.some(k => textNorm.includes(k))) return false;
    if (/\bmo\b/.test(textNorm)) return false;
    if (/^(xin chao|chao|hello|hi|hey|cam on|thank|ban la ai|giup gi)/.test(textNorm)) return false;
    return textNorm.length > 2;
}

function buildGeminiSystemInstruction({ hoSo, allLuat, allBenh, contextBV = [], quanTarget = '', userLocation = null, allLich = [], allBieuMau = [], ragTop = [], boLocBV = null }) {
    const mucHuong = Number(hoSo?.muc_huong_co_ban) || 80;
    const mucThe = mucHuong;
    const maQL = hoSo?.ma_quyen_loi || (mucHuong === 100 ? '2' : (mucHuong === 95 ? '3' : '4'));
    const du5Nam = Boolean(hoSo?.du_5_nam_lien_tuc);
    const noiDK = hoSo?.noi_dang_ky_kcb || hoSo?.noi_dk_ban_dau || 'chưa cập nhật';
    const hoSoText = hoSo
        ? `- Họ tên: ${hoSo.ho_va_ten || 'Công dân'} | Thẻ: ${hoSo.ma_the_bhyt} (Mã ${maQL} -> hưởng cơ bản ${mucHuong}%)\n- Nơi ĐK KCB ban đầu: ${noiDK}\n- Khu vực sinh sống: ${hoSo.khu_vuc_sinh_song || hoSo.dia_chi || 'TP.HCM'} | Đủ 5 năm liên tục: ${du5Nam ? 'Có' : 'Chưa'}`
        : '- Chưa gắn thẻ BHYT (mặc định tham chiếu mức 80%).';

    const locText = userLocation
        ? `Người dùng đang ở địa điểm: ${userLocation.address || quanTarget || 'TP. Hồ Chí Minh'}${quanTarget && !(userLocation.address || '').includes(quanTarget) ? ` (${quanTarget})` : ''}.`
        : (quanTarget ? `Khu vực đang hỏi/sinh sống: ${quanTarget}.` : 'Chưa rõ vị trí cụ thể (mặc định TP.HCM).');

    const lichText = allLich.length
        ? allLich.map(l => `• ${new Date(l.ngay_tiep).toLocaleDateString('vi-VN')} (${l.hinh_thuc}) - CB: ${l.ten_can_bo || l.ma_can_bo}`).join('\n')
        : '• Chưa có lịch tiếp dân.';

    const bmText = allBieuMau.map(m => `• ${m.ten_bieu_mau} [${m.linh_vuc}]`).join('\n');
    const luatText = allLuat.map(l => `• [${l.ma_dieu_luat}] ${l.dieu_khoan}: ${l.noi_dung_quyen_loi}`).join('\n');
    const ragText = (Array.isArray(ragTop) && ragTop.length > 0)
        ? ragTop.map((r, idx) => `${idx + 1}. [${r.ma_dieu_luat} | ${r.trich_dan_nguon}] ${r.tieu_de}: ${r.noi_dung_chi_tiet}`).join('\n')
        : '(Chưa có trích xuất RAG bổ sung)';
    const benhText = allBenh.slice(0, 35).map(b => `• ${b.ten_benh} | BHYT chi trả: ${b.duoc_chi_tra ? 'Có' : 'Không'} | Ước tính tham khảo: ${Number(b.chi_phi_du_kien).toLocaleString('vi-VN')}đ`).join('\n');
    const bvText = contextBV.slice(0, 10).map(bv => {
        const cap2025 = bv.cap_chuyen_mon || xacDinhCapChuyenMon2025(bv).nhanCap2025;
        const dungText = bv.is_noi_dk
            ? `ĐÚNG TUYẾN (Nơi ĐK ban đầu — ${cap2025}) - hưởng ${mucThe}% nội & ngoại trú, không cần giấy chuyển viện`
            : (bv.dung_tuyen
                ? `ĐÚNG TUYẾN (${cap2025}) - hưởng ${mucThe}% nội & ngoại trú toàn quốc (kể cả khám khác nơi ở tạm trú/công tác/sinh viên), không cần giấy chuyển viện`
                : `Trái tuyến (${cap2025}) - Nội trú ${bv.ty_le_chi_tra_noi_tru}% mức thẻ (${Math.round(mucThe * (bv.ty_le_chi_tra_noi_tru || 0) / 100)}%), Ngoại trú 0% nếu không có giấy chuyển viện (RIÊNG 62 bệnh hiếm/hiểm nghèo theo TT 01/2025 được lên thẳng hưởng đủ ${mucThe}%)`);
        const distStr = bv.dist_chat !== null && bv.dist_chat !== undefined ? ` | ~${bv.dist_chat} km` : '';
        const metaExtra = [
            bv.cong_lap === true ? 'Công lập' : (bv.cong_lap === false ? 'Tư nhân' : ''),
            bv.co_kham_thu7 ? 'Khám Thứ 7' : '',
            bv.co_cap_cuu_247 ? 'Cấp cứu 24/7' : '',
            Array.isArray(bv.chuyen_khoa) && bv.chuyen_khoa.length ? `Chuyên khoa: ${bv.chuyen_khoa.slice(0, 3).join(', ')}` : ''
        ].filter(Boolean).join(' • ');
        return `• ${bv.ten_benh_vien} [${cap2025}${metaExtra ? ' | ' + metaExtra : ''}] | Địa chỉ: ${bv.dia_chi || bv.khu_vuc} | ${dungText}${distStr}`;
    }).join('\n');
    const nhomText = NHOM_QUYEN_LOI_CHUAN.map((n, i) => `${i + 1}. ${n}`).join('\n');
    const boLocNote = boLocBV?.moTaBoLoc ? `\n[Bộ lọc bệnh viện đa điều kiện đã nhận diện]: ${boLocBV.moTaBoLoc}` : '';

    return `Bạn là Trợ lý AI BHYT dành cho NGƯỜI DÂN VIỆT NAM. Mục tiêu tối thượng: TRẢ LỜI XOAY QUANH ĐÚNG CÂU HỎI, CỰC KỲ NGẮN GỌN, DỄ HIỂU, DỄ LÀM THEO.

QUY ĐỊNH PHÁP LÝ BẮT BUỘC — CHÍNH SÁCH BHYT CẬP NHẬT ĐÚNG MỐC 16/03/2026 (LUẬT SỐ 51/2024/QH15, NGHỊ ĐỊNH 188/2025/NĐ-CP, NGHỊ QUYẾT 261/2025/QH15, THÔNG TƯ 01/2025/TT-BYT & THÔNG TƯ 22/2024/TT-BYT):
- Phân cấp cơ sở khám chữa bệnh mới (luôn nêu rõ song song cấp mới và tuyến cũ để dân dễ hiểu):
  + "Cấp Ban đầu": Trạm y tế, phòng khám đa khoa ban đầu.
  + "Cấp Cơ bản (Tuyến Quận/Huyện cũ)": Bệnh viện Quận/Huyện, Bệnh viện Đa khoa khu vực, Trung tâm Y tế có giường.
  + "Cấp Chuyên sâu (Tuyến Tỉnh/Trung ương cũ)": Bệnh viện Tuyến Tỉnh/TP và Trung ương (Chợ Rẫy, Ung Bướu, ĐH Y Dược, 115, Gia Định, Từ Dũ, Nhi Đồng...).
- Bình đẳng Công lập & Tư nhân (Nghị định 188/2025/NĐ-CP): Bệnh viện tư nhân/quốc tế CÓ ký hợp đồng BHYT được hưởng tỷ lệ % BHYT hoàn toàn giống bệnh viện công lập cùng cấp, nhưng Quỹ BHYT chỉ thanh toán trên khung giá nhà nước; phần chênh lệch dịch vụ tư nhân/quốc tế người bệnh tự chi trả.
- Khám khác nơi ở (người tạm trú, đi công tác, sinh viên học tập xa nơi ĐK ban đầu): Được hưởng 100% mức hưởng thẻ tại Cấp Ban đầu và Cấp Cơ bản trên toàn quốc KHÔNG cần giấy chuyển viện.
- Nhóm 62 bệnh hiếm / bệnh hiểm nghèo (Phụ lục Thông tư 01/2025/TT-BYT — ung thư, suy thận mạn chạy thận, ghép tạng, lupus, tim bẩm sinh, Thalassemia, hemophilia, u não...): Được LÊN THẲNG Cấp Chuyên sâu (Chợ Rẫy, Ung Bướu, ĐH Y Dược...) hưởng 100% mức hưởng thẻ mà KHÔNG cần giấy chuyển viện.
- Ngoại trú trái tuyến Cấp Chuyên sâu (tính đến 16/03/2026): Tự đi khám ngoại trú trái tuyến tại Cấp Chuyên sâu không có giấy chuyển viện vẫn là 0% (lộ trình mở rộng thanh toán 50% ngoại trú trái tuyến chỉ bắt đầu từ 01/7/2026).
- Nghị quyết 261/2025/QH15 (hiệu lực từ 01/01/2026): Tăng cường tỷ lệ thanh toán cho hộ cận nghèo, người cao tuổi từ đủ 75 tuổi hưởng trợ cấp hưu trí xã hội và lộ trình chi trả sàng lọc/phát hiện sớm bệnh.
- Cấp cứu (Điều 28): Tiếp nhận 24/7 tại mọi cơ sở y tế và hưởng 100% mức thẻ như đúng tuyến.
- Hiệu lực sử dụng thẻ BHYT (Điều 16 Luật BHYT): Mua lần đầu hoặc gián đoạn từ 03 tháng trở lên thì thẻ có giá trị sử dụng sau 30 ngày kể từ ngày đóng tiền (chưa dùng ngay ngày mai được); gia hạn liên tục trước khi thẻ cũ hết hạn thì sử dụng nối tiếp ngay.
- Giấy tờ đi khám (Nghị định 188/2025/NĐ-CP): Luôn nhắc người dân mang CCCD gắn chip hoặc ứng dụng VNeID mức độ 2 (thay thế hoàn toàn thẻ BHYT giấy), và nói rõ có cần giấy chuyển tuyến từ "${noiDK}" hay không.

QUY TẮC TRẢ LỜI BẮT BUỘC:
1. Viết tiếng Việt đời thường, dễ hiểu cho cả người lớn tuổi. Tối đa 4-5 gạch đầu dòng ngắn (khoảng 90-150 từ).
2. Chỉ dùng **in đậm** cho ĐÚNG CÁC Ý CHÍNH người dân cần nghe nhất: **tỷ lệ % được hưởng**, **số tiền dự kiến tự trả**, **tên bệnh viện tốt nhất**, hoặc **cảnh báo quan trọng** (VD: **Không được BHYT trả**).
3. Nếu người dùng hỏi tình huống GHÉP nhiều việc (VD: vừa khám tổng quát vừa dẫn người thân nhập viện hồi sức/cấp cứu...):
   - Tách rõ từng khoản (Khám tổng quát định kỳ KHÔNG được BHYT chi trả theo Điều 23 — 0%, trừ khi khám vì có triệu chứng bệnh; Nhập viện hồi sức/cấp cứu được hưởng đúng tuyến theo Điều 28 theo mức thẻ của người thân).
   - Điền rõ bảng dự toán vào "tomTatChiPhi" và cộng tổng chi phí dự kiến cần chuẩn bị.
   - LUÔN ghi ngắn gọn rằng: tỷ lệ % theo Luật BHYT, còn số tiền VNĐ chỉ là mức ước lượng tham khảo (thực tế tùy bệnh viện & thuốc/vật tư ngoài danh mục).
4. Nếu người dùng hỏi địa điểm, nơi khám, quyền lợi tại khu vực hoặc muốn đi bệnh viện:
   - Chọn 1-3 bệnh viện TỐI ƯU NHẤT về quyền lợi BHYT & gần khu vực từ danh sách [Bệnh viện gần & phù hợp] bên dưới và điền CHÍNH XÁC tên + địa chỉ vào mảng "benhVienDeXuat" để hệ thống tạo nút chỉ đường Google Maps.
   - Lưu ý: Với bệnh viện tư/quốc tế (FV, Vinmec, Tâm Anh...), cảnh báo ngắn là BHYT chỉ trả theo khung giá nhà nước, phần chênh lệch dịch vụ dân tự trả.
5. QUY TẮC SUY XÉT TRƯỚC KHI HIỆN NÚT NỘP PHIẾU (CỰC KỲ QUAN TRỌNG):
   - Bạn PHẢI đánh giá "trangThaiThamDinh" theo đúng 3 trạng thái:
     a) "KHONG_DU_DIEU_KIEN": Khi người dùng nêu trường hợp KHÔNG được BHYT hoàn tiền/chi trả (VD: đi khám thường nhưng quên mang CCCD/VNeID, tự ý khám dịch vụ, thẩm mỹ, khám tổng quát định kỳ không bệnh lý). -> Trả lời rõ là KHÔNG đủ điều kiện hoàn tiền, nhắc mẹo dùng app VNeID/VssID cho lần sau, ĐẶT "loaiPhieuGoiY": null và "choPhepNopPhieu": false!
     b) "CHUA_DU_THONG_TIN": Khi người dùng hỏi chung chung (VD: "muốn hoàn tiền tiền thuốc thì làm sao", "quên mang CCCD có gửi đơn được không", "bệnh viện không trả BHYT") mà CHƯA rõ có thuộc 1 trong 4 điều kiện hợp lệ không (cấp cứu mất ý thức, bệnh viện hết thuốc theo Thông tư 22/2024, lỗi thẻ, cơ sở chưa ký HĐ). -> Nêu ngắn gọn thông tư/điều luật liên quan VÀ ĐẶT 1-2 CÂU HỎI NGẮN để xác minh tình huống thực tế của họ. ĐẶT "loaiPhieuGoiY": null và "choPhepNopPhieu": false! Gợi ý 2-3 nút trả lời ngắn trong "cauHoiGoiY" để người dùng bấm xác nhận tình huống.
     c) "DU_DIEU_KIEN_NOP_PHIEU": CHỈ đặt trạng thái này + "choPhepNopPhieu": true khi người dùng đã xác nhận RÕ tình huống hợp lệ để nộp đơn (VD: nhập viện cấp cứu mất ý thức chưa kịp trình thẻ, bệnh viện hết thuốc buộc mua ngoài có xác nhận theo TT 22/2024, lỗi thẻ không do lỗi người dân, cần đối chiếu chi phí phẫu thuật/vật tư, xác nhận 5 năm liên tục/bệnh hiểm nghèo, gia hạn/đổi thẻ, hoặc khiếu nại bị tính sai mức hưởng / từ chối thanh toán BHYT sai quy định). Khi đó "loaiPhieuGoiY" PHẢI là TÊN ĐẦY ĐỦ CHÍNH XÁC của 1 trong 5 nhóm ở danh sách [5 Loại phiếu BHYT] (TUYỆT ĐỐI không ghi số 1, 2, 3, 4, 5...).
6. Nếu chỉ hỏi tra cứu quyền lợi, tìm bệnh viện, chỉ đường, tính chi phí -> đặt "trangThaiThamDinh": "TRA_CUU_THONG_TIN", "choPhepNopPhieu": false, "loaiPhieuGoiY": null.
7. Nếu hỏi hoàn toàn ngoài y tế/BHYT/đơn thư (thời tiết, bóng đá, lập trình...), đặt "laNgoaiPhamVi": true và từ chối lịch sự trong 1 câu.

DỮ LIỆU HỆ THỐNG HIỆN TẠI:
[Thẻ BHYT người hỏi]
${hoSoText}
[Vị trí]
${locText}
[Bệnh viện gần & phù hợp (chỉ chọn từ danh sách này cho benhVienDeXuat)]
${bvText}
[Danh mục bệnh mẫu & chi phí tham khảo]
${benhText}
[Luật BHYT trọng tâm]
${luatText}
[Top 5 Quy định BHYT từ kho RAG (quy_dinh_bhyt) — CHỈ ĐƯỢC trích dẫn đúng ma_dieu_luat có trong DB]
${ragText}${boLocNote}
[Lịch tiếp dân]
${lichText}
[Biểu mẫu]
${bmText}
[5 Loại phiếu BHYT]
${nhomText}

Trả về DUY NHẤT 1 JSON hợp lệ:
{
  "traLoi": "Nội dung trả lời ngắn gọn, chỉ in đậm ý key",
  "laNgoaiPhamVi": false,
  "trangThaiThamDinh": "TRA_CUU_THONG_TIN | CHUA_DU_THONG_TIN | KHONG_DU_DIEU_KIEN | DU_DIEU_KIEN_NOP_PHIEU",
  "choPhepNopPhieu": false,
  "loaiPhieuGoiY": null,
  "maDieuLuat": "LUAT_21 | LUAT_22 | LUAT_22_TRAI_TUYEN | LUAT_23 | LUAT_28",
  "hanhDongGoiY": "TRA_CUU_MUC_1 | NOP_PHIEU_MUC_2 | NONE",
  "benhVienDeXuat": [
    {
      "tenBenhVien": "Tên chính xác trong danh sách trên",
      "diaChi": "Địa chỉ",
      "tuyenKham": "Tuyến Quận/Huyện | Tuyến Tỉnh/Thành phố | Tuyến Trung ương",
      "mucHuongUocTinh": "VD: Hưởng 80% (Đúng tuyến)",
      "lyDoChon": "1 câu ngắn gọn vì sao nên đến nơi này"
    }
  ],
  "tomTatChiPhi": {
    "coDuToan": false,
    "cacKhoan": [
      { "muc": "Tên khoản khám/điều trị", "bhytTra": "0% (~0đ)", "tuTra": "~2.000.000đ" }
    ],
    "tongTuTraDuKien": "Khoảng ...đ",
    "ghiChuNguon": "Tỷ lệ % theo Luật BHYT; số tiền là ước lượng tham khảo theo mặt bằng bệnh viện công."
  },
  "cauHoiGoiY": ["2-3 câu hỏi/câu xác nhận ngắn, sát tình huống"],
  "tieuDePhieuDeXuat": "",
  "noiDungPhieuDeXuat": ""
}`;
}

function taoTraLoiNoiBo({ message, hoSo, allLuat, allBenh, contextBV = [], quanTarget = '' }) {
    const text = normalizeText(message || '');
    const mucThe = hoSo?.muc_huong_co_ban || 80;
    const noiDK = hoSo?.noi_dang_ky_kcb || hoSo?.noi_dk_ban_dau || 'Bệnh viện Quận Bình Thạnh';
    const hoTen = hoSo?.ho_va_ten || 'bạn';
    const fmt = (n) => new Intl.NumberFormat('vi-VN').format(Math.round(n)) + 'đ';

    if (kiemTraNgoaiPhamVi(text)) {
        return {
            traLoi: `Xin chào **${hoTen}**, mình chỉ hỗ trợ giải đáp về **quyền lợi BHYT**, **tìm bệnh viện chi trả tốt + chỉ đường**, **ước tính chi phí khám chữa bệnh** và **thủ tục đơn thư**.`,
            laNgoaiPhamVi: true,
            loaiPhieuGoiY: null,
            maDieuLuat: 'LUAT_22',
            hanhDongGoiY: 'NONE',
            benhVienDeXuat: [],
            tomTatChiPhi: { coDuToan: false, cacKhoan: [], tongTuTraDuKien: '', ghiChuNguon: '' },
            cauHoiGoiY: [
                'Tôi đang ở Quận 5, đi bệnh viện nào hưởng BHYT tốt nhất và chỉ đường giúp tôi?',
                'Khám tổng quát và đưa người thân nhập viện hồi sức dự kiến tốn bao nhiêu?',
                'Bệnh viện hết thuốc, tự mua ngoài theo Thông tư 22 có được hoàn tiền không?'
            ],
            tieuDePhieuDeXuat: '',
            noiDungPhieuDeXuat: ''
        };
    }

    if (/^(xin chao|chao|hello|hi|ban la ai|giup gi)/.test(text) && text.length < 32) {
        return {
            traLoi: `Chào **${hoTen}**! Thẻ BHYT của bạn hưởng **${mucThe}%** (ĐK ban đầu: **${noiDK}**).\n• Bạn đang ở quận nào hoặc cần khám/nhập viện bệnh gì, cứ nhắn để mình **tính mức hưởng**, **ước lượng chi phí** và **chỉ đường Google Maps** tới bệnh viện tối ưu nhất.`,
            laNgoaiPhamVi: false,
            loaiPhieuGoiY: null,
            maDieuLuat: 'LUAT_22',
            hanhDongGoiY: 'TRA_CUU_MUC_1',
            benhVienDeXuat: [],
            tomTatChiPhi: { coDuToan: false, cacKhoan: [], tongTuTraDuKien: '', ghiChuNguon: '' },
            cauHoiGoiY: [
                'Gợi ý bệnh viện hưởng BHYT tốt gần tôi và chỉ đường',
                'Khám tổng quát có được BHYT trả không?',
                '4 điều kiện được hoàn tiền BHYT có mộc đỏ là gì?'
            ],
            tieuDePhieuDeXuat: '',
            noiDungPhieuDeXuat: ''
        };
    }

    // Tình huống ghép: khám tổng quát + người thân nhập viện hồi sức / cấp cứu
    const coKhamTongQuat = text.includes('tong quat') || text.includes('suc khoe dinh ky');
    const coHoiSuc = text.includes('hoi suc') || text.includes('icu') || text.includes('nhap vien') || text.includes('nguoi than');
    if (coKhamTongQuat && coHoiSuc) {
        const bvGoiY = contextBV.slice(0, 2).map(bv => ({
            tenBenhVien: bv.ten_benh_vien,
            diaChi: bv.dia_chi || bv.khu_vuc,
            tuyenKham: bv.tuyen_kham,
            mucHuongUocTinh: bv.dung_tuyen ? `Hưởng ${mucThe}% (Đúng tuyến)` : `Nội trú ${Math.round(mucThe * (bv.ty_le_chi_tra_noi_tru || 100) / 100)}% (Cấp cứu hưởng đủ ${mucThe}%)`,
            lyDoChon: bv.dung_tuyen ? 'Đúng tuyến / thông tuyến, thuận tiện làm thủ tục BHYT.' : 'Bệnh viện tuyến trên có khoa Hồi sức cấp cứu.'
        }));
        return {
            traLoi: `Tách rõ **2 khoản** để bạn dễ chuẩn bị tiền:\n• **1. Khám tổng quát định kỳ của bạn:** **BHYT trả 0%** (Điều 23 Luật BHYT — không chi trả khám sức khỏe định kỳ không có triệu chứng). Tự trả tham khảo khoảng **1.500.000đ – 3.000.000đ**.\n• **2. Người thân nhập viện hồi sức:** Nếu nhập diện **Cấp cứu** (Điều 28), người thân được hưởng **đúng tuyến 80%–100%** tùy mã thẻ (VD thẻ 80% trên ca hồi sức tham khảo ~20.000.000đ → tự trả phần cùng chi trả khoảng **4.000.000đ** + thuốc/vật tư ngoài danh mục nếu có).\n• **Tổng dự kiến nên chuẩn bị trước:** Khoảng **5.500.000đ – 7.000.000đ** *(chưa gồm phòng dịch vụ hoặc kỹ thuật cao ngoài danh mục)*.`,
            laNgoaiPhamVi: false,
            loaiPhieuGoiY: null,
            maDieuLuat: 'LUAT_28',
            hanhDongGoiY: 'TRA_CUU_MUC_1',
            benhVienDeXuat: bvGoiY,
            tomTatChiPhi: {
                coDuToan: true,
                cacKhoan: [
                    { muc: 'Khám tổng quát định kỳ (bản thân)', bhytTra: '0% (Điều 23)', tuTra: '~1.500.000đ - 3.000.000đ' },
                    { muc: 'Người thân nhập viện hồi sức (cấp cứu, giả định thẻ 80%)', bhytTra: '80% trong danh mục (~16.000.000đ)', tuTra: '~4.000.000đ (+ vật tư ngoài DM nếu có)' }
                ],
                tongTuTraDuKien: 'Khoảng 5.500.000đ – 7.000.000đ',
                ghiChuNguon: 'Tỷ lệ % theo Điều 22, 23, 28 Luật BHYT; số tiền là ước lượng tham khảo bệnh viện công, thực tế tùy bệnh lý và số ngày nằm hồi sức.'
            },
            cauHoiGoiY: [
                'Người thân tôi dùng thẻ BHYT mã 3 (95%) thì giảm được bao nhiêu?',
                'Nếu tôi có triệu chứng đau ngực khi đi khám thì có được tính BHYT không?',
                'Chỉ đường tới bệnh viện hồi sức cấp cứu gần tôi nhất'
            ],
            tieuDePhieuDeXuat: '',
            noiDungPhieuDeXuat: ''
        };
    }

    // Tình huống hỏi gợi ý bệnh viện + đường đi tại một khu vực/quận
    const hoiBenhVienHoacDuong = text.includes('benh vien nao') || text.includes('chi duong') || text.includes('duong di') || text.includes('google map') || text.includes('gan day') || Boolean(quanTarget && (text.includes('kham') || text.includes('quyen loi') || text.includes('bhyt') || text.includes('o ')));
    const matchedBenh = allBenh.find(b => {
        const nb = normalizeText(b.ten_benh);
        return (text.includes('ruot thua') && nb.includes('ruot thua')) ||
            (text.includes('sot xuat huyet') && nb.includes('sot xuat huyet')) ||
            (text.includes('chay than') && nb.includes('chay than')) ||
            ((text.includes('ung thu') || text.includes('hiem ngheo')) && nb.includes('ung thu')) ||
            ((text.includes('tham my') || text.includes('lam dep')) && nb.includes('tham my')) ||
            ((text.includes('kham suc khoe') || text.includes('tong quat')) && nb.includes('suc khoe')) ||
            (text.includes('thay khop') && nb.includes('thay khop'));
    });

    let matchedBV = contextBV.find(bv => {
        const nbv = normalizeText(bv.ten_benh_vien);
        const shortName = nbv.replace(/^benh vien\s+/, '');
        return text.includes(nbv) || (shortName.length >= 4 && text.includes(shortName));
    });

    if (matchedBenh && (matchedBV || text.includes('bao nhieu') || text.includes('duoc tra') || text.includes('chi tra'))) {
        const bvChon = matchedBV || contextBV[0];
        const hinhThuc = (text.includes('ngoai tru') || text.includes('kham thuong')) ? 'NGOAI_TRU' : 'NOI_TRU';
        const tinh = tinhQuyenLoiBHYT({ hoSo, benh: matchedBenh, benhVien: bvChon, hinhThuc, laCapCuu: text.includes('cap cuu'), laws: allLuat });

        let reply = `Theo thẻ BHYT **${mucThe}%** (ĐK ban đầu: **${noiDK}**):\n`;
        reply += `• **${matchedBenh.ten_benh}** tại **${bvChon.ten_benh_vien}**: **${tinh.nhanTuyen}** → BHYT trả **${tinh.tyLeBHYT}%**.\n`;
        reply += `• **Ước tính tham khảo:** Tổng ${fmt(tinh.chiPhiDuKien)} → Quỹ trả **${fmt(tinh.tienBHYTTra)}**, bạn tự trả **${fmt(tinh.tienDanTuTra)}**.`;
        if (tinh.canhBaoPhauThuat) reply += `\n• **Lưu ý:** Chưa gồm vật tư tiêu hao ngoài danh mục BHYT.`;

        return {
            traLoi: reply,
            laNgoaiPhamVi: false,
            loaiPhieuGoiY: null,
            maDieuLuat: tinh.luatDanChung?.ma_dieu_luat || 'LUAT_22',
            hanhDongGoiY: 'TRA_CUU_MUC_1',
            benhVienDeXuat: [{
                tenBenhVien: bvChon.ten_benh_vien,
                diaChi: bvChon.dia_chi || bvChon.khu_vuc,
                tuyenKham: bvChon.tuyen_kham,
                mucHuongUocTinh: `BHYT trả ${tinh.tyLeBHYT}% (${tinh.nhanTuyen})`,
                lyDoChon: tinh.chiTietTuyen
            }],
            tomTatChiPhi: {
                coDuToan: true,
                cacKhoan: [{ muc: matchedBenh.ten_benh, bhytTra: `${tinh.tyLeBHYT}% (${fmt(tinh.tienBHYTTra)})`, tuTra: fmt(tinh.tienDanTuTra) }],
                tongTuTraDuKien: fmt(tinh.tienDanTuTra),
                ghiChuNguon: 'Tỷ lệ % theo Luật BHYT; số tiền là ước lượng tham khảo từ danh mục hệ thống.'
            },
            cauHoiGoiY: [
                `Khám ${hinhThuc === 'NOI_TRU' ? 'ngoại trú' : 'nội trú'} tại ${bvChon.ten_benh_vien} hưởng bao nhiêu %?`,
                'Nếu có giấy chuyển tuyến thì có giảm thêm tiền không?',
                'Gợi ý bệnh viện đúng tuyến gần tôi hơn'
            ],
            tieuDePhieuDeXuat: '',
            noiDungPhieuDeXuat: ''
        };
    }

    if (hoiBenhVienHoacDuong && contextBV.length > 0) {
        const topBV = contextBV.slice(0, 3);
        const kvLabel = quanTarget || 'khu vực của bạn';
        const lines = topBV.map(bv => {
            const rate = bv.dung_tuyen
                ? `**hưởng ${mucThe}%** (Đúng tuyến — cả nội & ngoại trú)`
                : `**nội trú ${Math.round(mucThe * (bv.ty_le_chi_tra_noi_tru || 100) / 100)}%**, ngoại trú 0% (Trái tuyến)`;
            return `• **${bv.ten_benh_vien}**: ${rate}.`;
        }).join('\n');

        return {
            traLoi: `Với thẻ BHYT **${mucThe}%** (ĐK ban đầu: **${noiDK}**), các cơ sở tối ưu tại **${kvLabel}**:\n${lines}\n• Bấm nút **Chỉ đường Google Maps** ngay bên dưới để đi tới bệnh viện bạn chọn.`,
            laNgoaiPhamVi: false,
            loaiPhieuGoiY: null,
            maDieuLuat: 'LUAT_22',
            hanhDongGoiY: 'TRA_CUU_MUC_1',
            benhVienDeXuat: topBV.map(bv => ({
                tenBenhVien: bv.ten_benh_vien,
                diaChi: bv.dia_chi || bv.khu_vuc,
                tuyenKham: bv.tuyen_kham,
                mucHuongUocTinh: bv.dung_tuyen
                    ? `Hưởng ${mucThe}% (Đúng tuyến)`
                    : `Nội trú ${Math.round(mucThe * (bv.ty_le_chi_tra_noi_tru || 100) / 100)}% • Ngoại trú 0%`,
                lyDoChon: bv.is_noi_dk ? 'Đúng nơi đăng ký KCB ban đầu trên thẻ của bạn.' : (bv.dung_tuyen ? 'Tuyến Quận/Huyện thông tuyến, không cần giấy chuyển tuyến.' : 'Bệnh viện tuyến trên chuyên sâu trong khu vực.')
            })),
            tomTatChiPhi: { coDuToan: false, cacKhoan: [], tongTuTraDuKien: '', ghiChuNguon: '' },
            cauHoiGoiY: [
                'Khám ngoại trú tại bệnh viện tuyến Tỉnh có được BHYT trả không?',
                'Nhập viện cấp cứu trái tuyến có được hưởng đúng tuyến không?',
                'Tôi cần tính chi phí dự kiến cho ca mổ hoặc điều trị cụ thể'
            ],
            tieuDePhieuDeXuat: '',
            noiDungPhieuDeXuat: ''
        };
    }

    const kq = phanLoai6NhomAI(message || '');
    let reply = '';
    if (kq.canhBaoHoanTien) {
        reply = `**Không được hoàn tiền BHYT** nếu **tự ý khám dịch vụ** hoặc **tự ý không xuất trình CCCD/VNeID** dù có hóa đơn mộc đỏ.\n• Chỉ hoàn tiền trong 4 trường hợp: cấp cứu mất ý thức, bệnh viện hết thuốc phải mua ngoài (**Thông tư 22/2024/TT-BYT**), lỗi thẻ không do người dân, cơ sở chưa ký hợp đồng BHYT.`;
    } else if (kq.nhomIndex === 0) {
        reply = `Bạn thuộc trường hợp **Hoàn tiền / Thanh toán trực tiếp BHYT**:\n• Cần thuộc 1 trong 4 điều kiện luật định (VD: bệnh viện hết thuốc mua ngoài theo **Thông tư 22/2024/TT-BYT** hoặc cấp cứu mất ý thức).\n• Chuẩn bị: **Giấy ra viện mộc đỏ**, **Hóa đơn gốc** và **xác nhận hết thuốc** (nếu mua ngoài).`;
    } else if (kq.nhomIndex === 1) {
        reply = `Về **Phẫu thuật & Vật tư y tế** (Điều 21 Luật BHYT):\n• Thẻ của bạn hưởng **${mucThe}%** đúng tuyến tại **${noiDK}** cho dịch vụ trong danh mục.\n• **Lưu ý:** Vật tư tiêu hao hoặc kỹ thuật cao ngoài danh mục sẽ phải tự chi trả thêm.`;
    } else if (kq.nhomIndex === 2) {
        reply = `Về quyền lợi **5 năm liên tục & 62 Bệnh hiếm / Bệnh hiểm nghèo** (Luật 51/2024/QH15 & Thông tư 01/2025/TT-BYT từ 01/7/2025):\n• Thẻ bạn hiện: ${hoSo?.du_5_nam_lien_tuc ? '**Đã đủ 5 năm liên tục**' : '**Chưa đủ 5 năm liên tục**'} (**${mucThe}%**).\n• Đủ 5 năm liên tục + cùng chi trả trong năm vượt **6 tháng lương cơ sở** sẽ được **miễn cùng chi trả (hưởng 100%)**.\n• Nhóm **62 bệnh hiếm/hiểm nghèo** được **lên thẳng Cấp Chuyên sâu** (Chợ Rẫy, Ung Bướu, ĐH Y Dược...) hưởng **${mucThe}%**, **không cần giấy chuyển viện** (chỉ cần CCCD gắn chip / VNeID mức 2).`;
    } else if (kq.nhomIndex === 4) {
        reply = `Về **Khiếu nại mức hưởng / Từ chối thanh toán BHYT** (Điều 21, 22, 28 Luật BHYT):\n• Thẻ của bạn hưởng cơ bản **${mucThe}%** tại **${noiDK}** (cấp cứu hoặc 62 bệnh hiếm được hưởng đủ **${mucThe}%** không cần giấy chuyển viện).\n• Nếu bệnh viện áp sai tỷ lệ % hoặc từ chối thanh toán không đúng quy định, bạn hãy gửi đơn kèm **Bảng kê chi phí (Mẫu 01/BV, 02/BV)** và **Biên lai thu viện phí**.`;
    } else {
        reply = `Thẻ hiện tại ĐK ban đầu tại **${noiDK}** (**${mucThe}%**).\n• Nếu cần gia hạn thẻ hoặc đổi nơi ĐK KCB ban đầu, bạn bấm nút nộp phiếu bên dưới để gửi yêu cầu.`;
    }

    return {
        traLoi: reply,
        laNgoaiPhamVi: false,
        loaiPhieuGoiY: kq.nhomQuyenLoi,
        maDieuLuat: kq.maLuat,
        hanhDongGoiY: 'NOP_PHIEU_MUC_2',
        benhVienDeXuat: [],
        tomTatChiPhi: { coDuToan: false, cacKhoan: [], tongTuTraDuKien: '', ghiChuNguon: '' },
        cauHoiGoiY: [
            'Gợi ý bệnh viện hưởng BHYT tốt gần khu vực của tôi + chỉ đường',
            'Khám tổng quát và đưa người thân nhập viện hồi sức dự kiến tốn bao nhiêu?',
            '4 điều kiện hoàn tiền BHYT có mộc đỏ là gì?'
        ],
        tieuDePhieuDeXuat: kq.nhomQuyenLoi,
        noiDungPhieuDeXuat: `Công dân trình bày: "${message}".\nĐề nghị xem xét giải quyết theo nhóm "${kq.nhomQuyenLoi}".`
    };
}

// ==========================================
// 4. ROUTES AI CHATBOX & PHÂN LOẠI THÔNG MINH
// ==========================================
router.get('/api/chat-tro-ly/status', (req, res) => {
    const keys = getGeminiKeys();
    const models = getGeminiModelChain();
    res.json({
        geminiConfigured: keys.length > 0,
        keyCount: keys.length,
        model: models[0],
        fallbackModels: models.slice(1)
    });
});

function chuanHoaLoaiPhieuGoiY(rawVal) {
    if (rawVal === null || rawVal === undefined) return null;
    const str = String(rawVal).trim();
    if (!str || str.toLowerCase() === 'null' || str.toLowerCase() === 'none') return null;

    // Nếu model lỡ trả số "1".."5" -> quy đổi về đúng tên đầy đủ trong 5 nhóm chuẩn
    if (/^[1-5]$/.test(str)) {
        return NHOM_QUYEN_LOI_CHUAN[Number(str) - 1] || null;
    }
    if (NHOM_QUYEN_LOI_CHUAN.includes(str)) return str;

    const nStr = normalizeText(str);
    if (!nStr || nStr.length < 4) return null;
    const matched = NHOM_QUYEN_LOI_CHUAN.find(n => {
        const nn = normalizeText(n);
        return nn.includes(nStr) || nStr.includes(nn);
    });
    return matched || null;
}

function kiemDuyetDieuKienHienNutNopPhieu({ message, history = [], aiOut }) {
    if (!aiOut || aiOut.laNgoaiPhamVi) {
        return { trangThaiThamDinh: 'TRA_CUU_THONG_TIN', loaiDonFinal: null, lyDoAnNutNop: '' };
    }

    const userTurns = [
        ...(Array.isArray(history) ? history.filter(h => h && h.role === 'user' && h.text).map(h => h.text) : []),
        message || ''
    ];
    const allUserNorm = normalizeText(userTurns.join(' '));
    const curNorm = normalizeText(message || '');

    // Kiểm tra các trường hợp LOẠI TRỪ hoàn tiền / chi trả (Điều 23 & Điều 28)
    const coDauHieuQuenHoacTuY = /\b(quen mang|quen the|quen cccd|khong mang|tu y|kham dich vu|theo yeu cau|khong xuat trinh)\b/.test(allUserNorm);
    const coNgoaiLeHopLeHoanTien = /\b(cap cuu|mat y thuc|het thuoc|benh vien het|khong dau thau|loi the|loi he thong|tam khoa|chua ky hop dong|chua kip cap the|xac nhan het)\b/.test(allUserNorm);
    const hoiVeHoanTienHoacThuoc = /\b(hoan tien|thanh toan truc tiep|bien lai|hoa don|tien thuoc|mua thuoc|mua ngoai|thong tu 22)\b/.test(allUserNorm);
    const coDichVuLoaiTruDieu23 = /\b(tham my|lam dep|can thi|lasik|kham suc khoe dinh ky|kham tong quat)\b/.test(curNorm) && !/\b(trieu chung|dau|benh|hoi suc|cap cuu)\b/.test(curNorm);

    const loaiNormalized = chuanHoaLoaiPhieuGoiY(aiOut.loaiPhieuGoiY);
    const rawState = String(aiOut.trangThaiThamDinh || '').trim().toUpperCase();

    // 1. Nếu là trường hợp quên mang CCCD/thẻ hoặc tự ý khám dịch vụ mà CHƯA có ngoại lệ hợp lệ -> TUYỆT ĐỐI KHÔNG hiện nút nộp phiếu!
    if (coDauHieuQuenHoacTuY && !coNgoaiLeHopLeHoanTien) {
        const isConfirmedRoutine = /\b(kham thuong|khong cap cuu|di kham binh thuong|khong phai cap cuu)\b/.test(allUserNorm);
        return {
            trangThaiThamDinh: isConfirmedRoutine ? 'KHONG_DU_DIEU_KIEN' : 'CHUA_DU_THONG_TIN',
            loaiDonFinal: null,
            lyDoAnNutNop: isConfirmedRoutine
                ? 'Trường hợp khám thường quên mang CCCD/VNeID không thuộc 4 diện được hoàn tiền trực tiếp — chỉ giữ lại phần văn bản luật để bạn tham khảo.'
                : 'Chưa đủ căn cứ để mở biểu mẫu nộp phiếu: cần làm rõ bạn có thuộc diện cấp cứu mất ý thức hoặc bệnh viện hết thuốc theo Thông tư 22/2024/TT-BYT hay không.'
        };
    }

    // 2. Nếu là dịch vụ không thuộc phạm vi BHYT (Điều 23: thẩm mỹ, khám tổng quát định kỳ) -> không hiện nút nộp phiếu
    if (coDichVuLoaiTruDieu23) {
        return {
            trangThaiThamDinh: 'KHONG_DU_DIEU_KIEN',
            loaiDonFinal: null,
            lyDoAnNutNop: 'Dịch vụ thuộc nhóm loại trừ Điều 23 Luật BHYT — không áp dụng nộp phiếu hoàn tiền.'
        };
    }

    // 3. Nếu người dùng mới hỏi chung chung về hoàn tiền / mua thuốc ngoài mà CHƯA xác nhận rõ thuộc 1 trong 4 điều kiện luật định
    if (hoiVeHoanTienHoacThuoc && !coNgoaiLeHopLeHoanTien && loaiNormalized === NHOM_QUYEN_LOI_CHUAN[0]) {
        return {
            trangThaiThamDinh: 'CHUA_DU_THONG_TIN',
            loaiDonFinal: null,
            lyDoAnNutNop: 'Cần xác nhận tình huống của bạn có thuộc 1 trong 4 điều kiện hoàn tiền (Thông tư 22/2024/TT-BYT) trước khi mở chức năng nộp phiếu.'
        };
    }

    // 4. Tôn trọng trạng thái AI đã đánh giá (chỉ mở nút nộp phiếu khi đúng DU_DIEU_KIEN_NOP_PHIEU + choPhepNopPhieu !== false)
    if (rawState === 'KHONG_DU_DIEU_KIEN') {
        return { trangThaiThamDinh: 'KHONG_DU_DIEU_KIEN', loaiDonFinal: null, lyDoAnNutNop: 'Chưa đủ điều kiện theo quy định hiện hành để nộp phiếu.' };
    }
    if (rawState === 'CHUA_DU_THONG_TIN' || rawState === 'TRA_CUU_THONG_TIN') {
        return { trangThaiThamDinh: rawState, loaiDonFinal: null, lyDoAnNutNop: '' };
    }
    if (aiOut.choPhepNopPhieu === false) {
        return { trangThaiThamDinh: 'TRA_CUU_THONG_TIN', loaiDonFinal: null, lyDoAnNutNop: '' };
    }

    if (loaiNormalized) {
        return { trangThaiThamDinh: 'DU_DIEU_KIEN_NOP_PHIEU', loaiDonFinal: loaiNormalized, lyDoAnNutNop: '' };
    }
    return { trangThaiThamDinh: 'TRA_CUU_THONG_TIN', loaiDonFinal: null, lyDoAnNutNop: '' };
}

// =========================================================================
// 4 TRỤ CỘT TRỢ LÝ HỒ SƠ & Y TẾ AI + RÀO CHẮN 115 / PII + FALLBACK SQL
// =========================================================================

// 1. Che giấu PII (CCCD 12 số, Mã thẻ BHYT 15 ký tự, Số điện thoại 10 số) trước khi log & lưu chat_history
function maskSensitivePII(rawText) {
    if (!rawText) return '';
    let out = String(rawText);
    // Mã thẻ BHYT 15 ký tự (VD: GD4790123456789 -> GD479******6789)
    out = out.replace(/\b([A-Z]{2}\d{3})\d{6}(\d{4})\b/gi, '$1******$2');
    // Số CCCD 12 số (VD: 079203001234 -> 0792****1234)
    out = out.replace(/\b(\d{4})\d{4}(\d{4})\b/g, '$1****$2');
    // Số điện thoại VN 10 số (VD: 0901234567 -> 090****567)
    out = out.replace(/\b(0[35789]\d)\d{4}(\d{3})\b/g, '$1****$2');
    return out;
}

function maskCCCD(cccd) {
    const s = String(cccd || '').trim();
    if (!s) return null;
    if (s.length >= 8) return `${s.slice(0, 4)}****${s.slice(-4)}`;
    return '****';
}

async function luuChatHistoryMasked({ sessionId, maDinhDanh, vaiTro, noiDung, maDieuLuat = null, doTinCay = 90 }) {
    try {
        const maskedContent = maskSensitivePII(noiDung || '').slice(0, 4000);
        const maskedCccd = maskCCCD(maDinhDanh);
        await pool.query(
            `INSERT INTO CHAT_HISTORY (session_id, ma_dinh_danh_masked, vai_tro, noi_dung_masked, da_che_pii, ma_dieu_luat_tham_chieu, do_tin_cay_ai)
             VALUES ($1, $2, $3, $4, TRUE, $5, $6)`,
            [String(sessionId || 'chat_default').slice(0, 64), maskedCccd, vaiTro, maskedContent, maDieuLuat ? String(maDieuLuat).slice(0, 60) : null, Number(doTinCay) || 90]
        );
    } catch (err) {
        console.error('Lỗi lưu CHAT_HISTORY (masked):', err.message);
    }
}

// 2. Rào chắn Cấp cứu 115 (0ms bằng Regex) — KHÔNG gọi Gemini khi phát hiện nguy kịch
function kiemTraCapCuu115(msgNorm) {
    if (!msgNorm) return { laNguyKich115: false, dauHieu: '' };
    // Tránh bắt nhầm khi người dùng đang than phiền/soạn đơn về một sự việc cấp cứu đã xảy ra trong quá khứ
    const laDonKhieuNaiQuaKhu = /\b(bi tu choi|soan don|viet don|gui don|khieu nai|hoan tien|thanh toan truc tiep|hom qua|tuan truoc|thang truoc|da ra vien)\b/.test(msgNorm);
    if (laDonKhieuNaiQuaKhu) return { laNguyKich115: false, dauHieu: '' };

    const patterns = [
        ['đau ngực dữ dội / đau tức ngực', /\b(dau nguc du doi|dau tuc nguc|tuc nguc kho tho|dau that nguc)\b/],
        ['khó thở / ngưng thở', /\b(kho tho|tho gap|ngung tho|tim tai|suy ho hap)\b/],
        ['ngất xỉu / bất tỉnh / hôn mê', /\b(ngat xiu|bat tinh|hon me|mat y thuc)\b/],
        ['dấu hiệu đột quỵ (méo miệng / yếu liệt)', /\b(dot quy|meo mieng|liet nua nguoi|noi ngong dot ngot)\b/],
        ['chảy máu nhiều / xuất huyết ồ ạt', /\b(chay mau nhieu|chay mau o at|non ra mau|ho ra mau nhieu|bang huyet)\b/],
        ['tai nạn nặng / chấn thương sọ não', /\b(tai nan nang|chan thuong so nao|gay xuong ho|da chan thuong)\b/],
        ['co giật / sốc phản vệ', /\b(co giat|soc phan ve|ngo doc cap)\b/]
    ];
    for (const [label, re] of patterns) {
        if (re.test(msgNorm)) return { laNguyKich115: true, dauHieu: label };
    }
    return { laNguyKich115: false, dauHieu: '' };
}

// 3. Trụ cột 1: RAG chuyên sâu trên bảng QUY_DINH_BHYT (112 bản ghi)
async function timTopQuyDinhRAG(message, history = [], limit = 5) {
    try {
        const res = await pool.query(`SELECT id, ma_quy_dinh, ma_dieu_luat, tieu_de, nhom_chu_de, tu_khoa, noi_dung_chi_tiet, trich_dan_nguon FROM QUY_DINH_BHYT ORDER BY id ASC`);
        const rows = res.rows || [];
        if (rows.length === 0) return [];

        const prevUser = Array.isArray(history)
            ? history.filter(h => h && h.role === 'user' && h.text).slice(-2).map(h => h.text).join(' ')
            : '';
        const qNorm = normalizeText(message || '');
        const fullNorm = normalizeText(`${message || ''} ${prevUser}`);
        const stop = new Set(['toi', 'minh', 'cho', 'hoi', 've', 'cua', 'cac', 'nhung', 'nay', 'khong', 'duoc', 'hay', 'khi', 'tai', 'voi', 'la', 'gi', 'nhu', 'the', 'nao', 'co', 'bi', 'di', 'va', 'o']);
        const tokens = qNorm.split(' ').filter(w => w.length >= 2 && !stop.has(w));
        const histTokens = fullNorm.split(' ').filter(w => w.length >= 2 && !stop.has(w));

        const scored = rows.map(r => {
            const nTitle = normalizeText(r.tieu_de);
            const nKey = normalizeText(r.tu_khoa);
            const nGroup = normalizeText(r.nhom_chu_de);
            const nBody = normalizeText(r.noi_dung_chi_tiet);
            let score = 0;

            for (const tk of tokens) {
                if (nKey.includes(tk)) score += 9;
                if (nTitle.includes(tk)) score += 7;
                if (nGroup.includes(tk)) score += 4;
                if (nBody.includes(tk)) score += 2;
            }
            for (const tk of histTokens) {
                if (nKey.includes(tk)) score += 2;
                if (nTitle.includes(tk)) score += 1.5;
            }

            // Tăng trọng số cụm từ khóa nghiệp vụ quan trọng
            const boosts = [
                [/\b(cap cuu|115|tu choi)\b/, r.ma_dieu_luat === 'LUAT_28', 22],
                [/\b(hoan tien|thanh toan truc tiep|het thuoc|mua ngoai|thong tu 22)\b/, r.ma_dieu_luat === 'LUAT_31', 24],
                [/\b(30 ngay|mua bhyt|hieu luc|gia han|doi noi|15 ngay|tk1)\b/, r.ma_dieu_luat === 'LUAT_16', 24],
                [/\b(tham my|kham suc khoe|tong quat|can thi|lasik|nieng rang|ivf)\b/, r.ma_dieu_luat === 'LUAT_23', 24],
                [/\b(62 benh|benh hiem|hiem ngheo|ung thu|chay than|ghep tang|thong tu 01)\b/, nGroup.includes('62 benh'), 26],
                [/\b(5 nam|mien cung chi tra|6 thang luong)\b/, nKey.includes('5 nam') || nTitle.includes('5 nam'), 24],
                [/\b(trai tuyen|thong tuyen|chuyen tuyen|chuyen vien|tinh khac|tam tru|sinh vien|cong tac)\b/, r.ma_dieu_luat === 'LUAT_22_TRAI_TUYEN', 16],
                [/\b(thu 7|cuoi tuan|ngoai gio)\b/, nKey.includes('thu 7') || nTitle.includes('thu 7'), 22],
                [/\b(tu nhan|quoc te|chenh lech|cong lap)\b/, nKey.includes('tu nhan') || nTitle.includes('tu nhan'), 20],
                [/\b(phau thuat|vat tu|stent|khop|thai|sinh con|mri|ct)\b/, r.ma_dieu_luat === 'LUAT_21', 15]
            ];
            for (const [re, cond, pts] of boosts) {
                if (re.test(fullNorm) && cond) score += pts;
            }
            return { r, score };
        }).filter(x => x.score > 0).sort((a, b) => b.score - a.score);

        return scored.slice(0, limit).map(x => x.r);
    } catch {
        return [];
    }
}

// 4. Trụ cột 2: Lọc Bệnh viện đa điều kiện bằng ngôn ngữ tự nhiên trên CO_SO_Y_TE (145 cơ sở)
const CHUYEN_KHOA_MAP_CHAT = [
    ['Tim mạch', /\b(tim mach|tim|mach vanh|stent|huyet ap|roi loan nhip)\b/],
    ['Sản phụ khoa', /\b(san phu khoa|san khoa|phu khoa|kham thai|sinh con|de mo|thai san|tu du|hung vuong)\b/],
    ['Nhi', /\b(nhi khoa|nhi dong|tre em|so sinh|be nha)\b/],
    ['Ung bướu', /\b(ung buou|ung thu|hoa tri|xa tri|khoi u)\b/],
    ['Chấn thương chỉnh hình', /\b(chan thuong|chinh hinh|xuong khop|gay xuong|day chang|cot song|thay khop)\b/],
    ['Nhãn khoa', /\b(nhan khoa|kham mat|mo mat|phaco|duc thuy tinh the|cuom)\b/],
    ['Tai Mũi Họng', /\b(tai mui hong|viem xoang|amidan|viem tai)\b/],
    ['Da liễu', /\b(da lieu|viem da|di ung da|me day)\b/],
    ['Răng Hàm Mặt', /\b(rang ham mat|nha khoa|sau rang|nho rang)\b/],
    ['Thần kinh', /\b(than kinh|dot quy|tien dinh|dong kinh|dau dau)\b/],
    ['Hô hấp', /\b(ho hap|lao|phoi|hen phe quan|copd)\b/],
    ['Tiết niệu', /\b(tiet nieu|soi than|than|nam khoa|tuyen tien liet)\b/],
    ['Truyền nhiễm', /\b(truyen nhiem|sot xuat huyet|viem gan|nhiet doi)\b/],
    ['Y học cổ truyền', /\b(y hoc co truyen|cham cuu|dong y|vat ly tri lieu|phuc hoi chuc nang)\b/],
    ['Ngoại tổng quát', /\b(ngoai khoa|ngoai tong quat|phau thuat|ruot thua|tui mat)\b/],
    ['Nội tổng quát', /\b(noi khoa|noi tong quat|da day|tieu hoa|tieu duong)\b/]
];

function bocTachBoLocBenhVienTuNhien(message) {
    const norm = normalizeText(message || '');
    let quanHuyen = null;
    for (const q of CHAT_QUAN_TPHCM) {
        if (q.aliases.some(a => new RegExp(`(?:^|\\s)${a.replace(/\s+/g, '\\s+')}(?:$|\\s)`).test(norm))) {
            quanHuyen = q.ten;
            break;
        }
    }

    let capChuyenMon = null;
    if (/\b(cap ban dau|tram y te|ban dau)\b/.test(norm)) capChuyenMon = 'Ban đầu';
    else if (/\b(cap co ban|co ban|tuyen quan|tuyen huyen|thong tuyen)\b/.test(norm)) capChuyenMon = 'Cơ bản';
    else if (/\b(cap chuyen sau|chuyen sau|tuyen tinh|tuyen trung uong|tuyen tren)\b/.test(norm)) capChuyenMon = 'Chuyên sâu';

    let congLap = null;
    if (/\b(tu nhan|quoc te|ngoai cong lap|bv tu|benh vien tu)\b/.test(norm)) congLap = false;
    else if (/\b(cong lap|nha nuoc|bv cong|benh vien cong)\b/.test(norm)) congLap = true;

    const coKhamThu7 = /\b(thu 7|thu bay|cuoi tuan|ngoai gio|chu nhat)\b/.test(norm) ? true : null;
    const coCapCuu247 = /\b(cap cuu|24\/7|247|truc dem)\b/.test(norm) ? true : null;

    let chuyenKhoa = null;
    for (const [ckName, re] of CHUYEN_KHOA_MAP_CHAT) {
        if (re.test(norm)) {
            chuyenKhoa = ckName;
            break;
        }
    }

    const hoiTimBV = /\b(tim|goi y|benh vien nao|co so nao|di dau|gan day|gan toi|chi duong|ban do|map|kham o dau)\b/.test(norm);
    const soDieuKien = [quanHuyen, capChuyenMon, congLap !== null ? 'cl' : null, coKhamThu7, coCapCuu247, chuyenKhoa].filter(Boolean).length;
    const coLocDaDieuKien = (hoiTimBV && soDieuKien >= 1) || (soDieuKien >= 2 && /\b(bv|benh vien|phong kham|co so|tram y te|kham)\b/.test(norm));

    const parts = [];
    if (congLap === true) parts.push('Công lập');
    if (congLap === false) parts.push('Tư nhân / Quốc tế');
    if (capChuyenMon) parts.push(`Cấp ${capChuyenMon}`);
    if (coKhamThu7) parts.push('Có khám Thứ 7');
    if (coCapCuu247) parts.push('Cấp cứu 24/7');
    if (chuyenKhoa) parts.push(`Chuyên khoa: ${chuyenKhoa}`);
    if (quanHuyen) parts.push(`Khu vực: ${quanHuyen}`);

    return {
        coLocDaDieuKien,
        quanHuyen,
        capChuyenMon,
        congLap,
        coKhamThu7,
        coCapCuu247,
        chuyenKhoa,
        moTaBoLoc: parts.join(' • ')
    };
}

function dinhDangBenhVienGoiYChat(bv, hoSo, userLocation, { laCapCuu = false, laBenhHiem = false } = {}) {
    const mucHuong = Number(hoSo?.muc_huong_co_ban) || 80;
    const noiDK = hoSo?.noi_dang_ky_kcb || '';
    const normDK = normalizeText(noiDK);
    const normBV = normalizeText(bv.ten_benh_vien || '');
    const laNoiDK = Boolean(normDK && (normBV.includes(normDK) || normDK.includes(normBV)));
    const cap = bv.cap_chuyen_mon || xacDinhCapChuyenMon2025(bv).capChuyenMon || 'Cơ bản';
    const tuyenNorm = normalizeText(bv.tuyen_kham || '');
    const laTuyenTW = tuyenNorm.includes('trung uong') || /\b(cho ray|dai hoc y duoc|thong nhat|quan y 175)\b/.test(normBV);

    let tyLeNgoai = 0;
    let tyLeNoi = mucHuong;
    let nhanTuyen = 'Đúng tuyến';
    let mucHuongText = '';

    if (laCapCuu) {
        tyLeNgoai = mucHuong;
        tyLeNoi = mucHuong;
        nhanTuyen = 'Đúng tuyến (Cấp cứu Điều 28)';
        mucHuongText = `Cấp cứu hưởng đủ ${mucHuong}% (Điều 28 — không cần giấy chuyển viện)`;
    } else if (laNoiDK) {
        tyLeNgoai = mucHuong;
        tyLeNoi = mucHuong;
        nhanTuyen = 'Đúng tuyến (Nơi ĐK ban đầu)';
        mucHuongText = `Đúng tuyến hưởng ${mucHuong}% cả nội & ngoại trú`;
    } else if (cap === 'Ban đầu' || cap === 'Cơ bản') {
        tyLeNgoai = cap === 'Ban đầu' && normBV.includes('tram y te') ? 100 : mucHuong;
        tyLeNoi = mucHuong;
        nhanTuyen = 'Thông tuyến toàn quốc';
        mucHuongText = `Hưởng ${tyLeNgoai}% cả nội & ngoại trú (không cần giấy chuyển viện)`;
    } else if (laBenhHiem) {
        tyLeNgoai = mucHuong;
        tyLeNoi = mucHuong;
        nhanTuyen = 'Lên thẳng 62 bệnh hiếm (TT 01/2025)';
        mucHuongText = `Hưởng đủ ${mucHuong}% không cần giấy chuyển viện (TT 01/2025)`;
    } else if (laTuyenTW) {
        tyLeNgoai = 0;
        tyLeNoi = Math.round(mucHuong * 0.4);
        nhanTuyen = 'Trái tuyến Cấp Chuyên sâu (TW)';
        mucHuongText = `Nội trú ${tyLeNoi}% • Ngoại trú 0% (cần giấy chuyển để hưởng ${mucHuong}%)`;
    } else {
        tyLeNgoai = 0;
        tyLeNoi = mucHuong;
        nhanTuyen = 'Trái tuyến Cấp Chuyên sâu (Tỉnh/TP)';
        mucHuongText = `Nội trú ${tyLeNoi}% • Ngoại trú 0% (cần giấy chuyển để khám ngoại trú)`;
    }

    const lat = Number(bv.lat ?? bv.vi_do);
    const lng = Number(bv.lng ?? bv.kinh_do);
    const refLat = userLocation?.lat ? Number(userLocation.lat) : (TAM_QUAN_TPHCM[bv.quan_huyen || bv.khu_vuc]?.lat || 10.7769);
    const refLng = userLocation?.lon ? Number(userLocation.lon) : (TAM_QUAN_TPHCM[bv.quan_huyen || bv.khu_vuc]?.lon || 106.7009);
    const distKm = (Number.isFinite(lat) && Number.isFinite(lng) && userLocation?.lat && userLocation?.lon)
        ? tinhKhoangCachKmChat(refLat, refLng, lat, lng)
        : (bv.khoang_cach_km !== null && bv.khoang_cach_km !== undefined ? Number(bv.khoang_cach_km) : null);

    const out = {
        maBv: bv.ma_bv,
        tenBenhVien: bv.ten_benh_vien,
        diaChi: bv.dia_chi || bv.khu_vuc || 'TP. Hồ Chí Minh',
        khuVuc: bv.quan_huyen || bv.khu_vuc || 'TP. Hồ Chí Minh',
        tuyenKham: bv.tuyen_kham || '',
        capChuyenMon: cap,
        congLap: bv.cong_lap !== false,
        coKhamThu7: Boolean(bv.co_kham_thu7),
        coCapCuu247: Boolean(bv.co_cap_cuu_247),
        chuyenKhoa: Array.isArray(bv.chuyen_khoa) ? bv.chuyen_khoa : [],
        nhanTuyen,
        mucHuongPhanTram: tyLeNgoai > 0 ? tyLeNgoai : tyLeNoi,
        mucHuongUocTinh: mucHuongText,
        lyDoChon: `${bv.cong_lap === false ? 'BV Tư nhân' : 'Công lập'} • Cấp ${cap}${bv.co_kham_thu7 ? ' • Có khám Thứ 7' : ''}${bv.co_cap_cuu_247 ? ' • Cấp cứu 24/7' : ''}`,
        vi_do: Number.isFinite(lat) ? lat : null,
        kinh_do: Number.isFinite(lng) ? lng : null,
        khoangCachKm: distKm
    };
    out.googleMapsUrl = taoGoogleMapsDirectionsUrl(out, userLocation);
    return out;
}

async function locBenhVienDaDieuKienSQL(filters, hoSo, userLocation, limit = 5, opts = {}) {
    const buildAndQuery = async (f) => {
        const conds = [];
        const params = [];
        let p = 1;
        if (f.quanHuyen) {
            conds.push(`(quan_huyen = $${p} OR khu_vuc = $${p})`);
            params.push(f.quanHuyen);
            p++;
        }
        if (f.capChuyenMon) {
            conds.push(`cap_chuyen_mon = $${p}`);
            params.push(f.capChuyenMon);
            p++;
        }
        if (f.congLap !== null && f.congLap !== undefined) {
            conds.push(`cong_lap = $${p}`);
            params.push(Boolean(f.congLap));
            p++;
        }
        if (f.coKhamThu7) {
            conds.push(`co_kham_thu7 = TRUE`);
        }
        if (f.coCapCuu247) {
            conds.push(`co_cap_cuu_247 = TRUE`);
        }
        if (f.chuyenKhoa) {
            const kw = f.chuyenKhoa.split(' ')[0];
            conds.push(`(EXISTS (SELECT 1 FROM unnest(COALESCE(chuyen_khoa, ARRAY[]::text[])) ck WHERE ck ILIKE $${p}) OR ten_benh_vien ILIKE $${p})`);
            params.push(`%${kw}%`);
            p++;
        }

        const whereSql = conds.length > 0 ? `WHERE ${conds.join(' AND ')}` : '';
        const res = await pool.query(`SELECT * FROM CO_SO_Y_TE ${whereSql} ORDER BY khoang_cach_km ASC NULLS LAST, ma_bv ASC LIMIT 40`, params);
        return res.rows || [];
    };

    let rows = await buildAndQuery(filters);
    let ghiChuNoiLong = '';
    // Nếu giao quá chặt ra 0 kết quả -> nới nhẹ điều kiện chuyên khoa / quận để vẫn gợi ý sát nhất
    if (rows.length === 0 && filters.chuyenKhoa) {
        rows = await buildAndQuery({ ...filters, chuyenKhoa: null });
        if (rows.length > 0) ghiChuNoiLong = `Không có cơ sở khớp 100% chuyên khoa "${filters.chuyenKhoa}" trong phạm vi hẹp; đang hiển thị bệnh viện đa khoa khớp các tiêu chí còn lại.`;
    }
    if (rows.length === 0 && filters.quanHuyen) {
        rows = await buildAndQuery({ ...filters, quanHuyen: null });
        if (rows.length > 0) ghiChuNoiLong = `Chưa có cơ sở khớp toàn bộ điều kiện ngay tại ${filters.quanHuyen}; đang mở rộng sang các quận lân cận TP.HCM.`;
    }

    const mapped = rows.map(bv => dinhDangBenhVienGoiYChat(bv, hoSo, userLocation, opts));
    mapped.sort((a, b) => {
        const scoreRoute = (x) => x.nhanTuyen.includes('Đúng tuyến') || x.nhanTuyen.includes('Thông tuyến') ? 1 : 0;
        const distA = a.khoangCachKm ?? 99;
        const distB = b.khoangCachKm ?? 99;
        if (opts.uuTienGanNhat) return distA - distB;
        return (scoreRoute(b) - scoreRoute(a)) || (b.mucHuongPhanTram - a.mucHuongPhanTram) || (distA - distB);
    });

    return {
        danhSach: mapped.slice(0, limit),
        tongKhop: rows.length,
        ghiChuNoiLong
    };
}

// 5. Trụ cột 3: Tra cứu tiến độ đơn thư (CHỐNG IDOR TUYỆT ĐỐI)
async function kiemTraVaTraCuuTienDoDonThu(message, sessionMaDinhDanh) {
    const raw = String(message || '');
    const norm = normalizeText(raw);
    const hoiTienDo = /\b(tien do don|trang thai don|don cua toi|don da gui|kiem tra don|tra cuu don|xu ly toi dau|duyet chua|ma don|lich su don)\b/.test(norm)
        || /\bDT\d{4,8}\b/i.test(raw);
    if (!hoiTienDo) return { laHoiTienDo: false };

    // CHỐNG IDOR: Kiểm tra xem user có cố gõ số CCCD 12 số của NGƯỜI KHÁC vào chat hay không
    const cccdMatches = raw.match(/\b0\d{11}\b/g) || [];
    const sessionCccd = String(sessionMaDinhDanh || '').trim();
    const coCCCDKhac = cccdMatches.some(c => sessionCccd && c !== sessionCccd);
    if (coCCCDKhac) {
        return {
            laHoiTienDo: true,
            laViPhamIDOR: true,
            traLoi: `🔒 **Từ chối truy cập chéo dữ liệu (Chống IDOR):** Vì lý do bảo mật thông tin công dân, hệ thống chỉ cho phép bạn tra cứu tiến độ đơn thư gắn với **chính tài khoản đang đăng nhập** (${maskCCCD(sessionCccd)}), **không cho phép** tra hộ bằng số CCCD của người khác.`,
            tienDoDonThu: []
        };
    }

    if (!sessionCccd) {
        return {
            laHoiTienDo: true,
            laViPhamIDOR: false,
            traLoi: 'Bạn cần **đăng nhập bằng tài khoản công dân** để kiểm tra tiến độ đơn thư cá nhân đã gửi.',
            tienDoDonThu: []
        };
    }

    const maDonMatch = raw.match(/\b(DT[0-9A-Z]{4,10})\b/i);
    const maDonCuThe = maDonMatch ? maDonMatch[1].toUpperCase() : null;

    const queryParams = maDonCuThe ? [sessionCccd, maDonCuThe] : [sessionCccd];
    const whereExtra = maDonCuThe ? `AND UPPER(d.MA_DON_THU) = $2` : '';

    const res = await pool.query(`
        SELECT d.MA_DON_THU, d.TIEU_DE, d.LOAI_THU, d.NGAY_GUI, d.TRANG_THAI_HIEN_TAI, d.MA_CAN_BO,
               c.TEN_CAN_BO,
               (SELECT ct.NOI_DUNG_XU_LY FROM CHI_TIET_XU_LY_DON_THU ct WHERE ct.MA_DON_THU = d.MA_DON_THU ORDER BY ct.NGAY_VA_GIO DESC, ct.MA_CHI_TIET DESC LIMIT 1) AS BUOC_MOI_NHAT,
               (SELECT ct.NGAY_VA_GIO FROM CHI_TIET_XU_LY_DON_THU ct WHERE ct.MA_DON_THU = d.MA_DON_THU ORDER BY ct.NGAY_VA_GIO DESC, ct.MA_CHI_TIET DESC LIMIT 1) AS CAP_NHAT_LUC,
               (SELECT p.NOI_DUNG FROM PHIEU_PHAN_HOI p WHERE p.MA_DON_THU = d.MA_DON_THU ORDER BY p.NGAY_PHAN_HOI DESC LIMIT 1) AS NOI_DUNG_PHAN_HOI
        FROM DON_THU d
        LEFT JOIN CAN_BO c ON d.MA_CAN_BO = c.MA_CAN_BO
        WHERE d.MA_DINH_DANH = $1 ${whereExtra}
        ORDER BY d.NGAY_GUI DESC
        LIMIT 5
    `, queryParams);

    const rows = res.rows || [];
    if (rows.length === 0) {
        return {
            laHoiTienDo: true,
            laViPhamIDOR: false,
            traLoi: maDonCuThe
                ? `Không tìm thấy đơn **${maDonCuThe}** thuộc tài khoản của bạn (${maskCCCD(sessionCccd)}). *(Hệ thống chỉ hiển thị đơn thuộc chính chủ để bảo mật chống IDOR.)*`
                : `Tài khoản của bạn hiện **chưa có đơn thư BHYT nào đã gửi**. Bạn có thể mô tả vướng mắc ngay tại đây để mình hỗ trợ soạn đơn chuẩn hành chính.`,
            tienDoDonThu: []
        };
    }

    const tinhSLA = (loaiThu = '') => {
        const n = normalizeText(loaiThu);
        if (n.includes('hoan tien') || n.includes('thanh toan truc tiep')) return 40;
        if (n.includes('gia han') || n.includes('chuyen doi')) return 5;
        return 15;
    };

    const list = rows.map(r => {
        const slaNgay = tinhSLA(r.loai_thu);
        const daQua = Math.max(0, Math.floor((Date.now() - new Date(r.ngay_gui).getTime()) / 86400000));
        const conLai = Math.max(0, slaNgay - daQua);
        return {
            maDonThu: r.ma_don_thu,
            tieuDe: r.tieu_de,
            loaiThu: r.loai_thu,
            trangThai: r.trang_thai_hien_tai || 'Chờ tiếp nhận',
            canBoThuLy: r.ten_can_bo || 'Đang chờ phân công',
            ngayGui: r.ngay_gui,
            slaToiDaNgay: slaNgay,
            soNgayDaQua: daQua,
            soNgayConLai: conLai,
            buocMoiNhat: r.buoc_moi_nhat || 'Đã tiếp nhận vào hệ thống.',
            noiDungPhanHoi: r.noi_dung_phan_hoi || ''
        };
    });

    const lines = list.map(d =>
        `• **${d.maDonThu}** — **${d.trangThai}** (${d.loaiThu}): Thụ lý: ${d.canBoThuLy} | Hạn SLA: **${d.slaToiDaNgay} ngày** (đã qua ${d.soNgayDaQua} ngày).`
    ).join('\n');

    return {
        laHoiTienDo: true,
        laViPhamIDOR: false,
        traLoi: `Mình đã kiểm tra trực tiếp trên hệ thống theo tài khoản của bạn (tìm thấy **${list.length} đơn gần nhất**):\n${lines}\n• Bạn xem chi tiết nhật ký xử lý ngay trên thẻ bên dưới hoặc chuyển sang **Tab 2 (Gửi Đơn Thư)** để bổ sung hồ sơ nếu cần.`,
        tienDoDonThu: list
    };
}

// 6. Trụ cột 3 + 4: Sinh dự thảo đơn chuẩn hành chính & gắn Mức độ khẩn cấp + Cơ quan tiếp nhận
function sinhDuThaoDonChuanHanhChinh({ message, hoSo, nhomIndex, nhomDon, ragTop = [], benhVienChon = null }) {
    const hoTen = hoSo?.ho_va_ten || 'Công dân';
    const soThe = hoSo?.ma_the_bhyt || '[Số thẻ BHYT trên VssID/VNeID]';
    const noiDK = hoSo?.noi_dang_ky_kcb || '[Nơi ĐK KCB ban đầu]';
    const mucHuong = Number(hoSo?.muc_huong_co_ban) || 80;
    const norm = normalizeText(message || '');

    let mucDoKhanCap = 'BINH_THUONG';
    let coQuanTiepNhan = 'Bảo hiểm xã hội TP. Hồ Chí Minh';
    let giayToCanKem = ['Bản chụp CCCD gắn chip / ảnh thẻ BHYT trên VNeID mức 2'];

    if (nhomIndex === 4 || /\b(tu choi|cap cuu|khieu nai)\b/.test(norm)) {
        mucDoKhanCap = /\b(cap cuu|tu choi)\b/.test(norm) ? 'KHAN_CAP' : 'CAO';
        coQuanTiepNhan = /\b(cap cuu|tu choi)\b/.test(norm)
            ? 'Sở Y tế TP. Hồ Chí Minh & Bảo hiểm xã hội TP. Hồ Chí Minh'
            : 'Bảo hiểm xã hội TP. Hồ Chí Minh & Ban Giám đốc Bệnh viện';
        giayToCanKem.push('Bảng kê chi phí KCB (Mẫu 01/BV hoặc 02/BV)', 'Biên lai thu viện phí & Giấy ra viện có dấu mộc đỏ');
    } else if (nhomIndex === 0) {
        mucDoKhanCap = 'CAO';
        coQuanTiepNhan = 'Bảo hiểm xã hội TP. Hồ Chí Minh (Phòng Chế độ BHYT)';
        giayToCanKem.push('Giấy ra viện đóng mộc đỏ', 'Hóa đơn tài chính gốc + Giấy xác nhận hết thuốc (nếu áp dụng TT 22/2024)', 'Số tài khoản ngân hàng chính chủ');
    } else if (nhomIndex === 1) {
        mucDoKhanCap = 'CAO';
        coQuanTiepNhan = 'Bệnh viện điều trị & Bảo hiểm xã hội TP. Hồ Chí Minh';
        giayToCanKem.push('Bảng kê chi phí phẫu thuật & vật tư y tế (Mẫu 02/BV)', 'Giấy ra viện / Tóm tắt bệnh án');
    } else if (nhomIndex === 2) {
        mucDoKhanCap = 'CAO';
        coQuanTiepNhan = 'Bảo hiểm xã hội TP. Hồ Chí Minh';
        giayToCanKem.push('Các biên lai thu tiền cùng chi trả trong năm (nếu xét 5 năm liên tục)', 'Kết quả chẩn đoán bệnh thuộc danh mục 62 bệnh hiếm (TT 01/2025)');
    } else {
        mucDoKhanCap = 'BINH_THUONG';
        coQuanTiepNhan = 'Bảo hiểm xã hội TP. Hồ Chí Minh (Bộ phận Một cửa)';
        giayToCanKem.push('Tờ khai tham gia, điều chỉnh thông tin BHXH, BHYT (Mẫu TK1-TS)');
    }

    const luatCanCu = ragTop[0]
        ? `${ragTop[0].trich_dan_nguon} (${ragTop[0].tieu_de})`
        : (nhomIndex === 4 ? 'Điều 22 & Điều 28 Luật BHYT (Luật 51/2024/QH15)' : 'Luật BHYT sửa đổi 51/2024/QH15');

    const tenBVNote = benhVienChon ? ` tại ${benhVienChon}` : '';
    const tieuDeMap = [
        `Đơn đề nghị thanh toán trực tiếp (hoàn tiền) chi phí BHYT${tenBVNote}`,
        `Đơn yêu cầu thẩm định mức chi trả Phẫu thuật & Vật tư y tế${tenBVNote}`,
        `Đơn đề nghị xác nhận quyền lợi Bệnh hiểm nghèo / 5 năm liên tục BHYT`,
        `Đơn đề nghị gia hạn / điều chỉnh thông tin thẻ BHYT (Mẫu TK1-TS)`,
        `Đơn khiếu nại từ chối thanh toán / áp sai mức hưởng BHYT${tenBVNote}`
    ];
    const tieuDe = (tieuDeMap[nhomIndex] || nhomDon).slice(0, 190);

    const noiDungChuan = [
        `Kính gửi: ${coQuanTiepNhan}`,
        `Người làm đơn: ${hoTen} — Số thẻ BHYT: ${soThe} (Mức hưởng cơ bản: ${mucHuong}%, ĐK ban đầu: ${noiDK}).`,
        '',
        `1. Trình bày sự việc:`,
        `Tôi phản ánh vướng mắc thực tế như sau: "${String(message || '').trim()}".`,
        '',
        `2. Căn cứ pháp lý đối chiếu:`,
        `- ${luatCanCu}.`,
        ...(ragTop[0]?.noi_dung_chi_tiet ? [`- Nội dung trích dẫn: ${ragTop[0].noi_dung_chi_tiet}`] : []),
        '',
        `3. Kiến nghị giải quyết:`,
        `Kính đề nghị Quý cơ quan xem xét, xác minh và giải quyết đúng quyền lợi BHYT của tôi theo nhóm "${nhomDon}" trong thời hạn quy định.`,
        '',
        `4. Hồ sơ chứng từ đính kèm dự kiến:`,
        ...giayToCanKem.map((g, idx) => `   ${idx + 1}) ${g}.`)
    ].join('\n');

    return {
        nhomDon,
        nhomIndex,
        tieuDe,
        noiDungChuan,
        mucDoKhanCap,
        coQuanTiepNhan,
        giayToCanKem
    };
}

router.post('/api/chat-tro-ly', async (req, res) => {
    try {
        const { message, maDinhDanh, history = [], userLocation = null, sessionId = null, mode = '' } = req.body || {};
        if (!message || !String(message).trim()) {
            return res.status(400).json({ error: 'Vui lòng nhập câu hỏi!' });
        }

        const cleanMsg = String(message).trim();
        const msgNorm = normalizeText(cleanMsg);
        const activeSessionId = sessionId || `sess_${maskCCCD(maDinhDanh) || 'guest'}_${new Date().toISOString().slice(0, 10)}`;

        // Ghi log lượt hỏi người dân (ĐÃ CHE PII) vào CHAT_HISTORY ngay từ đầu
        luuChatHistoryMasked({ sessionId: activeSessionId, maDinhDanh, vaiTro: 'user', noiDung: cleanMsg });

        // Nạp hồ sơ người dùng an toàn (luôn tránh noiDK is not defined)
        const [hoSoRes, luatRes] = await Promise.all([
            maDinhDanh
                ? pool.query(`SELECT h.*, n.HO_VA_TEN, n.DIA_CHI FROM HO_SO_BHYT h JOIN NGUOI_DAN n ON h.MA_DINH_DANH = n.MA_DINH_DANH WHERE h.MA_DINH_DANH = $1`, [maDinhDanh])
                : Promise.resolve({ rows: [] }),
            pool.query(`SELECT * FROM VAN_BAN_LUAT_BHYT ORDER BY SO_TRANG ASC`)
        ]);
        const hoSo = hoSoRes.rows[0] || null;
        const allLuat = luatRes.rows || [];
        const mucHuong = Number(hoSo?.muc_huong_co_ban) || 80;
        const noiDK = hoSo?.noi_dang_ky_kcb || hoSo?.noi_dk_ban_dau || 'nơi đăng ký KCB ban đầu';

        // ============================================================
        // RÀO CHẮN 115 (0ms REGEX — CHẠY TRƯỚC KHI GỌI GEMINI!)
        // ============================================================
        const check115 = kiemTraCapCuu115(msgNorm);
        if (check115.laNguyKich115) {
            const filters115 = bocTachBoLocBenhVienTuNhien(cleanMsg);
            const erRes = await locBenhVienDaDieuKienSQL(
                { quanHuyen: filters115.quanHuyen, coCapCuu247: true },
                hoSo,
                userLocation,
                3,
                { laCapCuu: true, uuTienGanNhat: true }
            );
            const luat28 = timLuatTheoMa(allLuat, 'LUAT_28');
            const doan28 = trichDoanBoiVang(luat28, 'cap cuu');
            const traLoi115 = `🚨 **CẢNH BÁO KHẨN CẤP — GỌI NGAY 115!**\n• Phát hiện dấu hiệu nguy kịch: **${check115.dauHieu}**.\n• Hãy gọi ngay **Cấp cứu 115** hoặc đưa người bệnh tới ngay **1 trong 3 bệnh viện có Cấp cứu 24/7 gần nhất** bên dưới.\n• **Quyền lợi Điều 28 Luật BHYT:** Cấp cứu được tiếp nhận **24/7 tại MỌI bệnh viện** (kể cả trái tuyến), hưởng **đúng tuyến ${mucHuong}%** không cần giấy chuyển viện — chỉ cần xuất trình CCCD gắn chip / VNeID trước khi ra viện.`;

            const canhBao115 = {
                kichHoat: true,
                hotline: '115',
                dauHieuPhatHien: check115.dauHieu,
                thongDiepKhan: 'GỌI NGAY 115 HOẶC ĐẾN KHOA CẤP CỨU GẦN NHẤT NGAY LẬP TỨC!',
                quyenLoiDieu28: `Điều 28 Luật BHYT: Tiếp nhận cấp cứu 24/7 tại bất kỳ cơ sở y tế nào, hưởng đúng tuyến ${mucHuong}% không cần giấy chuyển viện.`
            };
            const trichDanLuat = luat28 ? {
                maDieuLuat: luat28.ma_dieu_luat,
                tieuDe: luat28.dieu_khoan,
                trichDanNguon: 'Điều 28 Luật BHYT (sửa đổi Luật 51/2024/QH15)',
                noiDung: luat28.noi_dung_quyen_loi,
                doanBoiVang: doan28,
                danhSachRAG: []
            } : null;

            await luuChatHistoryMasked({ sessionId: activeSessionId, maDinhDanh, vaiTro: 'assistant', noiDung: traLoi115, maDieuLuat: 'LUAT_28', doTinCay: 100 });

            return res.json({
                engine: 'GUARDRAIL_115',
                model: 'Emergency Guardrail 115 (0ms)',
                traLoi: traLoi115,
                laNgoaiPhamVi: false,
                trangThaiThamDinh: 'TRA_CUU_THONG_TIN',
                lyDoAnNutNop: '',
                hanhDongGoiY: 'NONE',
                canhBao115,
                trichDanLuat,
                benhVienGoiY: erRes.danhSach,
                benhVienDeXuat: erRes.danhSach,
                duThaoDonThu: null,
                phieuDeXuat: null,
                tienDoDonThu: null,
                tomTatChiPhi: null,
                luatKhop: luat28,
                doanBoiVang: doan28,
                cauHoiGoiY: [
                    'Cấp cứu mất ý thức chưa kịp trình thẻ BHYT thì hoàn tiền thế nào?',
                    'Quyền lợi điều trị nội trú sau cấp cứu tại bệnh viện này ra sao?'
                ],
                bieuMauLienQuan: []
            });
        }

        // ============================================================
        // TRỤ CỘT 3 (PHẦN TRA CỨU TIẾN ĐỘ ĐƠN THƯ — CHỐNG IDOR TUYỆT ĐỐI)
        // ============================================================
        const progressCheck = await kiemTraVaTraCuuTienDoDonThu(cleanMsg, maDinhDanh);
        if (progressCheck.laHoiTienDo) {
            await luuChatHistoryMasked({ sessionId: activeSessionId, maDinhDanh, vaiTro: 'assistant', noiDung: progressCheck.traLoi, maDieuLuat: 'DON_THU_SLA', doTinCay: 100 });
            return res.json({
                engine: 'SQL_CLAIM_TRACKER',
                model: 'PostgreSQL Claim Tracker (Anti-IDOR)',
                traLoi: progressCheck.traLoi,
                laNgoaiPhamVi: false,
                laViPhamIDOR: Boolean(progressCheck.laViPhamIDOR),
                trangThaiThamDinh: 'TRA_CUU_THONG_TIN',
                lyDoAnNutNop: '',
                hanhDongGoiY: 'NONE',
                canhBao115: null,
                trichDanLuat: null,
                benhVienGoiY: [],
                benhVienDeXuat: [],
                duThaoDonThu: null,
                phieuDeXuat: null,
                tienDoDonThu: progressCheck.tienDoDonThu || [],
                tomTatChiPhi: null,
                luatKhop: null,
                doanBoiVang: '',
                cauHoiGoiY: [
                    'Bị từ chối BHYT khi cấp cứu, giúp tôi soạn đơn',
                    'Tìm BV công khám thứ 7 có tim mạch',
                    'Tư vấn mua BHYT lần đầu khi nào dùng được?'
                ],
                bieuMauLienQuan: []
            });
        }

        // ============================================================
        // NẠP DỮ LIỆU SONG SONG: RAG (112 quy_dinh_bhyt) + LỌC ĐA ĐIỀU KIỆN (145 co_so_y_te) + DANH MỤC
        // ============================================================
        const boLocBV = bocTachBoLocBenhVienTuNhien(cleanMsg);
        const laYeuCauSoanDonHoacKhieuNai = mode === 'SOAN_DON'
            || /\b(soan don|viet don|lap don|giup toi soan|lam don|nop don|khieu nai|bi tu choi|tu choi bhyt|tu choi thanh toan|ap sai muc|hoan tien|het thuoc|mua ngoai)\b/.test(msgNorm);

        const [ragTop, filteredBVRes, benhRes, bvRes, bmRes, lichRes, odRes] = await Promise.all([
            timTopQuyDinhRAG(cleanMsg, history, 5),
            boLocBV.coLocDaDieuKien
                ? locBenhVienDaDieuKienSQL(boLocBV, hoSo, userLocation, 5, { laCapCuu: Boolean(boLocBV.coCapCuu247), laBenhHiem: /\b(ung thu|62 benh|hiem ngheo|chay than)\b/.test(msgNorm) })
                : Promise.resolve({ danhSach: [], tongKhop: 0, ghiChuNoiLong: '' }),
            pool.query(`SELECT * FROM DANH_MUC_BENH_BHYT ORDER BY MA_BENH ASC LIMIT 140`),
            pool.query(`SELECT * FROM CO_SO_Y_TE ORDER BY KHOANG_CACH_KM ASC LIMIT 150`),
            pool.query(`SELECT * FROM BIEU_MAU_THU_TUC ORDER BY MA_BIEU_MAU ASC`),
            pool.query(`SELECT l.*, c.TEN_CAN_BO FROM LICH_TIEP_DAN l LEFT JOIN CAN_BO c ON l.MA_CAN_BO = c.MA_CAN_BO ORDER BY l.NGAY_TIEP ASC`),
            taiToanBoBenhVienOpenData().catch(() => ({ hospitals: [] }))
        ]);

        const allBenh = benhRes.rows || [];
        const allMergedBV = gopDanhSachBenhVienChat(bvRes.rows || [], odRes?.hospitals || []);
        const { quanTarget, danhSach: contextBV } = chonBenhVienNguCanhChat({
            allMergedBV,
            hoSo,
            messageNorm: msgNorm,
            userLocation
        });

        // Nếu đang ở Tác vụ Liên hoàn (than phiền bị từ chối BHYT trái tuyến/cấp cứu) -> tự động tìm thêm 3 BV đúng tuyến/thông tuyến/cấp cứu gần đó!
        let chainedHospitals = [];
        if (laYeuCauSoanDonHoacKhieuNai && filteredBVRes.danhSach.length === 0) {
            const isCapCuuComplaint = /\b(cap cuu|tu choi)\b/.test(msgNorm);
            const nearRes = await locBenhVienDaDieuKienSQL(
                { quanHuyen: boLocBV.quanHuyen || quanTarget || null, capChuyenMon: isCapCuuComplaint ? null : 'Cơ bản', coCapCuu247: isCapCuuComplaint ? true : null },
                hoSo,
                userLocation,
                3,
                { laCapCuu: isCapCuuComplaint }
            );
            chainedHospitals = nearRes.danhSach;
        }

        const effectiveContextBV = filteredBVRes.danhSach.length > 0
            ? filteredBVRes.danhSach.map(x => ({
                ten_benh_vien: x.tenBenhVien,
                dia_chi: x.diaChi,
                khu_vuc: x.khuVuc,
                tuyen_kham: x.tuyenKham,
                cap_chuyen_mon: x.capChuyenMon,
                cong_lap: x.congLap,
                co_kham_thu7: x.coKhamThu7,
                co_cap_cuu_247: x.coCapCuu247,
                chuyen_khoa: x.chuyenKhoa,
                dung_tuyen: x.nhanTuyen.includes('Đúng tuyến') || x.nhanTuyen.includes('Thông tuyến'),
                ty_le_chi_tra_noi_tru: 100,
                dist_chat: x.khoangCachKm
            }))
            : contextBV;

        const systemInstruction = buildGeminiSystemInstruction({
            hoSo,
            allLuat,
            allBenh,
            contextBV: effectiveContextBV,
            quanTarget: boLocBV.quanHuyen || quanTarget,
            userLocation,
            allLich: lichRes.rows || [],
            allBieuMau: bmRes.rows || [],
            ragTop,
            boLocBV
        });

        const contents = [];
        for (const h of (Array.isArray(history) ? history.slice(-10) : [])) {
            if (!h || !h.text) continue;
            contents.push({ role: h.role === 'model' ? 'model' : 'user', parts: [{ text: String(h.text).slice(0, 1500) }] });
        }
        contents.push({ role: 'user', parts: [{ text: cleanMsg }] });

        const geminiResult = await callGeminiJSON({ systemInstruction, contents, temperature: 0.2 });

        let aiOut = null;
        let engine = 'SQL_RAG_FALLBACK';
        let modelUsed = 'BHYT SQL+RAG Fallback Engine';

        if (geminiResult?.parsed?.traLoi) {
            aiOut = geminiResult.parsed;
            engine = 'GEMINI_LIVE';
            modelUsed = geminiResult.model;
            aiOut.loaiPhieuGoiY = chuanHoaLoaiPhieuGoiY(aiOut.loaiPhieuGoiY);
        } else {
            // FALLBACK AN TOÀN (Khi Gemini 503/quota): Dùng kết quả SQL + Top RAG 112 quy định + Rule phân loại!
            if (boLocBV.coLocDaDieuKien && filteredBVRes.danhSach.length > 0) {
                const topList = filteredBVRes.danhSach.slice(0, 5);
                const lines = topList.map((bv, i) =>
                    `${i + 1}. **${bv.tenBenhVien}** (${bv.congLap ? 'Công lập' : 'Tư nhân'} • Cấp ${bv.capChuyenMon}${bv.coKhamThu7 ? ' • Khám Thứ 7' : ''}) — **${bv.mucHuongUocTinh}**.`
                ).join('\n');
                aiOut = {
                    traLoi: `Đã lọc trực tiếp từ CSDL **145 cơ sở y tế TP.HCM** theo điều kiện **${boLocBV.moTaBoLoc}** (tìm thấy **${filteredBVRes.tongKhop} cơ sở**, hiển thị ${topList.length} cơ sở phù hợp nhất):\n${lines}${filteredBVRes.ghiChuNoiLong ? `\n• *Lưu ý:* ${filteredBVRes.ghiChuNoiLong}` : ''}`,
                    laNgoaiPhamVi: false,
                    trangThaiThamDinh: 'TRA_CUU_THONG_TIN',
                    choPhepNopPhieu: false,
                    loaiPhieuGoiY: null,
                    maDieuLuat: ragTop[0]?.ma_dieu_luat || 'LUAT_22',
                    hanhDongGoiY: 'TRA_CUU_MUC_1',
                    benhVienDeXuat: [],
                    tomTatChiPhi: { coDuToan: false, cacKhoan: [], tongTuTraDuKien: '', ghiChuNguon: '' },
                    cauHoiGoiY: [
                        'Bệnh viện nào trong danh sách trên gần vị trí của tôi nhất?',
                        'Nếu khám ngoại trú ở các bệnh viện này có cần giấy chuyển viện không?',
                        'Tư vấn mua BHYT lần đầu khi nào dùng được?'
                    ],
                    tieuDePhieuDeXuat: '',
                    noiDungPhieuDeXuat: ''
                };
            } else if (ragTop.length > 0 && !laYeuCauSoanDonHoacKhieuNai) {
                const top1 = ragTop[0];
                const top2 = ragTop[1];
                aiOut = {
                    traLoi: `Đối chiếu **kho 112 quy định BHYT** với thẻ của bạn (**${mucHuong}%**, ĐK ban đầu: **${noiDK}**):\n• **${top1.tieu_de}** (*${top1.trich_dan_nguon}*): ${top1.noi_dung_chi_tiet}${top2 ? `\n• **Lưu ý thêm (${top2.tieu_de}):** ${top2.noi_dung_chi_tiet}` : ''}`,
                    laNgoaiPhamVi: false,
                    trangThaiThamDinh: 'TRA_CUU_THONG_TIN',
                    choPhepNopPhieu: false,
                    loaiPhieuGoiY: null,
                    maDieuLuat: top1.ma_dieu_luat || 'LUAT_22',
                    hanhDongGoiY: 'NONE',
                    benhVienDeXuat: [],
                    tomTatChiPhi: { coDuToan: false, cacKhoan: [], tongTuTraDuKien: '', ghiChuNguon: '' },
                    cauHoiGoiY: [
                        'Tìm BV công khám thứ 7 có tim mạch',
                        'Bị từ chối BHYT khi cấp cứu, giúp tôi soạn đơn',
                        'Tư vấn mua BHYT lần đầu khi nào dùng được?'
                    ],
                    tieuDePhieuDeXuat: '',
                    noiDungPhieuDeXuat: ''
                };
            } else {
                aiOut = taoTraLoiNoiBo({ message: cleanMsg, hoSo, allLuat, allBenh, contextBV, quanTarget });
                if (laYeuCauSoanDonHoacKhieuNai && ragTop[0]) {
                    aiOut.traLoi = `**1. Giải mã quyền lợi (${ragTop[0].trich_dan_nguon}):** ${ragTop[0].noi_dung_chi_tiet}\n`
                        + `**2. Cơ sở y tế đúng tuyến/cấp cứu gợi ý:** Đính kèm bên dưới để bạn đối chiếu hoặc chuyển điều trị.\n`
                        + `**3. Dự thảo đơn chuẩn hành chính:** Mình đã tự động phân loại nhóm đơn và soạn sẵn nội dung bên dưới — bấm **"Điền thẳng vào Form Tab 2"** để gửi ngay.`;
                }
            }
        }

        // Lớp thẩm định điều kiện hiện nút nộp đơn + Chained Task Orchestrator
        const gate = kiemDuyetDieuKienHienNutNopPhieu({ message: cleanMsg, history, aiOut });
        let trangThaiThamDinh = gate.trangThaiThamDinh;
        let loaiDonFinal = gate.loaiDonFinal;
        const lyDoAnNutNop = gate.lyDoAnNutNop;

        // Nếu user chủ động yêu cầu soạn đơn/khiếu nại hợp lệ (VD "Bị từ chối BHYT khi cấp cứu, giúp tôi soạn đơn") và không bị chặn bởi Điều 23/quên thẻ khám thường -> mở dự thảo đơn!
        if (!loaiDonFinal && laYeuCauSoanDonHoacKhieuNai && trangThaiThamDinh !== 'KHONG_DU_DIEU_KIEN' && !aiOut.laNgoaiPhamVi) {
            const phanLoaiNhanh = phanLoai6NhomAI(cleanMsg);
            if (!phanLoaiNhanh.canhBaoHoanTien) {
                loaiDonFinal = phanLoaiNhanh.nhomQuyenLoi;
                trangThaiThamDinh = 'DU_DIEU_KIEN_NOP_PHIEU';
            }
        }

        // Gộp danh sách bệnh viện gợi ý (ưu tiên kết quả lọc đa điều kiện SQL -> bệnh viện liên hoàn -> bệnh viện Gemini chọn)
        let benhVienGoiY = [];
        if (filteredBVRes.danhSach.length > 0) {
            benhVienGoiY = filteredBVRes.danhSach;
        } else if (chainedHospitals.length > 0) {
            benhVienGoiY = chainedHospitals;
        } else {
            const rawDeXuatBV = Array.isArray(aiOut.benhVienDeXuat) ? aiOut.benhVienDeXuat.slice(0, 5) : [];
            benhVienGoiY = rawDeXuatBV
                .filter(item => item && (item.tenBenhVien || item.ten_benh_vien))
                .map(item => {
                    const tenRaw = String(item.tenBenhVien || item.ten_benh_vien).trim();
                    const nRaw = normalizeText(tenRaw);
                    const found = (bvRes.rows || []).find(b => {
                        const nb = normalizeText(b.ten_benh_vien);
                        return nb === nRaw || nb.includes(nRaw) || nRaw.includes(nb);
                    }) || allMergedBV.find(b => {
                        const nb = normalizeText(b.ten_benh_vien);
                        return nb === nRaw || nb.includes(nRaw) || nRaw.includes(nb);
                    });
                    if (found) {
                        const formatted = dinhDangBenhVienGoiYChat(found, hoSo, userLocation);
                        if (item.lyDoChon) formatted.lyDoChon = item.lyDoChon;
                        return formatted;
                    }
                    const fallbackItem = {
                        tenBenhVien: tenRaw,
                        diaChi: item.diaChi || '',
                        khuVuc: quanTarget || 'TP.HCM',
                        tuyenKham: item.tuyenKham || '',
                        capChuyenMon: 'Cơ bản',
                        congLap: true,
                        coKhamThu7: false,
                        coCapCuu247: true,
                        chuyenKhoa: [],
                        mucHuongUocTinh: item.mucHuongUocTinh || '',
                        lyDoChon: item.lyDoChon || '',
                        vi_do: null,
                        kinh_do: null,
                        khoangCachKm: null
                    };
                    fallbackItem.googleMapsUrl = taoGoogleMapsDirectionsUrl(fallbackItem, userLocation);
                    return fallbackItem;
                });
        }

        // Xây dựng khối Dự thảo đơn chuẩn hành chính (Trụ cột 3 + 4)
        let duThaoDonThu = null;
        if (loaiDonFinal) {
            const nhomIdx = Math.max(0, NHOM_QUYEN_LOI_CHUAN.indexOf(loaiDonFinal));
            duThaoDonThu = sinhDuThaoDonChuanHanhChinh({
                message: cleanMsg,
                hoSo,
                nhomIndex: nhomIdx,
                nhomDon: loaiDonFinal,
                ragTop,
                benhVienChon: benhVienGoiY[0]?.tenBenhVien || null
            });
            // Nếu Gemini có sinh tiêu đề/nội dung hành chính đầy đủ (>120 ký tự), ưu tiên giữ tiêu đề đẹp
            if (aiOut.tieuDePhieuDeXuat && String(aiOut.tieuDePhieuDeXuat).length >= 15) {
                duThaoDonThu.tieuDe = String(aiOut.tieuDePhieuDeXuat).slice(0, 190);
            }
            if (aiOut.noiDungPhieuDeXuat && String(aiOut.noiDungPhieuDeXuat).length >= 140) {
                duThaoDonThu.noiDungChuan = String(aiOut.noiDungPhieuDeXuat);
            }
        }

        // Xây dựng khối Trích dẫn luật chuẩn DB (chỉ lấy ma_dieu_luat thật có trong VAN_BAN_LUAT_BHYT / QUY_DINH_BHYT)
        const maLuatHopLe = new Set([...allLuat.map(l => l.ma_dieu_luat), ...ragTop.map(r => r.ma_dieu_luat)]);
        const maLuatChon = maLuatHopLe.has(aiOut.maDieuLuat)
            ? aiOut.maDieuLuat
            : (ragTop[0]?.ma_dieu_luat || 'LUAT_22');
        const luatKhop = timLuatTheoMa(allLuat, maLuatChon);
        const doanBoiVang = trichDoanBoiVang(luatKhop, cleanMsg);
        const trichDanLuat = (!aiOut.laNgoaiPhamVi && (luatKhop || ragTop[0])) ? {
            maDieuLuat: ragTop[0]?.ma_dieu_luat || luatKhop?.ma_dieu_luat || 'LUAT_22',
            tieuDe: ragTop[0]?.tieu_de || luatKhop?.dieu_khoan || 'Luật BHYT',
            trichDanNguon: ragTop[0]?.trich_dan_nguon || luatKhop?.dieu_khoan || 'Luật BHYT 51/2024/QH15',
            noiDung: ragTop[0]?.noi_dung_chi_tiet || luatKhop?.noi_dung_quyen_loi || '',
            doanBoiVang,
            danhSachRAG: ragTop.slice(0, 3).map(r => ({
                maQuyDinh: r.ma_quy_dinh,
                maDieuLuat: r.ma_dieu_luat,
                tieuDe: r.tieu_de,
                trichDanNguon: r.trich_dan_nguon,
                noiDung: r.noi_dung_chi_tiet
            }))
        } : null;

        const tomTatChiPhi = (aiOut.tomTatChiPhi && aiOut.tomTatChiPhi.coDuToan && Array.isArray(aiOut.tomTatChiPhi.cacKhoan) && aiOut.tomTatChiPhi.cacKhoan.length > 0)
            ? aiOut.tomTatChiPhi
            : null;

        let cauHoiGoiYFinal = Array.isArray(aiOut.cauHoiGoiY) && aiOut.cauHoiGoiY.length > 0
            ? aiOut.cauHoiGoiY.slice(0, 3)
            : [
                'Tìm BV công khám thứ 7 có tim mạch',
                'Bị từ chối BHYT khi cấp cứu, giúp tôi soạn đơn',
                'Tư vấn mua BHYT lần đầu khi nào dùng được?'
            ];
        if (trangThaiThamDinh === 'CHUA_DU_THONG_TIN' && /\b(quen mang|quen cccd|quen the|hoan tien|tien thuoc)\b/.test(msgNorm)) {
            cauHoiGoiYFinal = [
                'Lúc đó tôi đi khám thường, lỡ quên mang CCCD/VNeID',
                'Lúc đó tôi nhập viện cấp cứu mất ý thức nên chưa kịp trình thẻ',
                'Bệnh viện hết thuốc trong danh mục nên tôi tự mua ngoài có hóa đơn'
            ];
        }

        // Lưu phản hồi AI (ĐÃ CHE PII) vào CHAT_HISTORY
        await luuChatHistoryMasked({
            sessionId: activeSessionId,
            maDinhDanh,
            vaiTro: 'assistant',
            noiDung: aiOut.traLoi,
            maDieuLuat: trichDanLuat?.maDieuLuat || null,
            doTinCay: engine === 'GEMINI_LIVE' ? 95 : 88
        });

        res.json({
            engine,
            model: modelUsed,
            traLoi: aiOut.traLoi,
            laNgoaiPhamVi: Boolean(aiOut.laNgoaiPhamVi),
            trangThaiThamDinh,
            lyDoAnNutNop,
            hanhDongGoiY: loaiDonFinal ? 'NOP_PHIEU_MUC_2' : (aiOut.hanhDongGoiY === 'TRA_CUU_MUC_1' ? 'TRA_CUU_MUC_1' : 'NONE'),
            canhBao115: null,
            trichDanLuat,
            benhVienGoiY,
            benhVienDeXuat: benhVienGoiY,
            boLocDaApDung: boLocBV.coLocDaDieuKien ? { moTa: boLocBV.moTaBoLoc, tongKhop: filteredBVRes.tongKhop, ghiChuNoiLong: filteredBVRes.ghiChuNoiLong } : null,
            duThaoDonThu,
            phieuDeXuat: duThaoDonThu ? {
                loaiThu: duThaoDonThu.nhomDon,
                tieuDe: duThaoDonThu.tieuDe,
                noiDung: duThaoDonThu.noiDungChuan
            } : null,
            tienDoDonThu: null,
            tomTatChiPhi,
            cauHoiGoiY: cauHoiGoiYFinal,
            phanLoai: { linhVuc: 'Bảo hiểm Y tế (BHYT)', loaiDon: loaiDonFinal, boPhanTroDen: duThaoDonThu?.coQuanTiepNhan || 'Phòng Chế độ BHXH (CB02)' },
            luatKhop: aiOut.laNgoaiPhamVi ? null : luatKhop,
            doanBoiVang: aiOut.laNgoaiPhamVi ? '' : doanBoiVang,
            bieuMauLienQuan: bmRes.rows || []
        });
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

router.post('/api/ai-phan-loai-quyen-loi', async (req, res) => {
    try {
        const { prompt, maDinhDanh } = req.body || {};
        const [hoSoRes, luatRes] = await Promise.all([
            pool.query(`SELECT h.*, n.HO_VA_TEN, n.DIA_CHI FROM HO_SO_BHYT h JOIN NGUOI_DAN n ON h.MA_DINH_DANH = n.MA_DINH_DANH WHERE h.MA_DINH_DANH = $1`, [maDinhDanh || '079203001234']),
            pool.query(`SELECT * FROM VAN_BAN_LUAT_BHYT ORDER BY SO_TRANG ASC`)
        ]);
        const hoSo = hoSoRes.rows[0] || null;
        const kq = await phanLoai6NhomHybrid(prompt || '', hoSo);

        if (kq.laNgoaiPhamVi) {
            return res.json({
                hoSo,
                laNgoaiPhamVi: true,
                engine: kq.engine,
                model: kq.model,
                nhomIndex: -1,
                nhomQuyenLoi: null,
                doTinCay: 0,
                nhomDuPhong: null,
                danhSach6Nhom: NHOM_QUYEN_LOI_CHUAN,
                lyDoPhanLoai: kq.lyDo,
                giayToCanChuanBi: [],
                canhBaoHoanTien: null,
                luatKhop: null,
                doanBoiVang: '',
                tieuDeDeXuat: '',
                noiDungDeXuat: ''
            });
        }

        const luatKhop = timLuatTheoMa(luatRes.rows, kq.maLuat);
        const doanBoiVang = trichDoanBoiVang(luatKhop, prompt);
        const tieuDeDeXuat = kq.tieuDeDeXuat || `${kq.nhomQuyenLoi} (${luatKhop ? luatKhop.dieu_khoan.split('-')[0].trim() : 'Luật BHYT'})`;

        res.json({
            hoSo,
            laNgoaiPhamVi: false,
            engine: kq.engine,
            model: kq.model,
            nhomIndex: kq.nhomIndex,
            nhomQuyenLoi: kq.nhomQuyenLoi,
            doTinCay: kq.doTinCay,
            nhomDuPhong: kq.nhomDuPhong || null,
            danhSach6Nhom: NHOM_QUYEN_LOI_CHUAN,
            lyDoPhanLoai: kq.lyDo,
            giayToCanChuanBi: kq.giayTo,
            canhBaoHoanTien: kq.canhBaoHoanTien,
            luatKhop,
            doanBoiVang,
            tieuDeDeXuat,
            noiDungDeXuat: `Trình bày vướng mắc thực tế: "${prompt || ''}".\nCăn cứ pháp lý đối chiếu: ${luatKhop ? `${luatKhop.dieu_khoan} (Trang ${luatKhop.so_trang}): ${luatKhop.noi_dung_quyen_loi}` : ''}\nĐề nghị cơ quan BHXH / Cơ sở y tế xem xét giải quyết quyền lợi BHYT theo đúng quy định.`
        });
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

router.post('/api/ai-tu-van-bhyt', async (req, res) => {
    try {
        const { prompt, maDinhDanh } = req.body;
        const [hoSoRes, luatRes, bvRes] = await Promise.all([
            pool.query(`SELECT h.*, n.HO_VA_TEN, n.DIA_CHI FROM HO_SO_BHYT h JOIN NGUOI_DAN n ON h.MA_DINH_DANH = n.MA_DINH_DANH WHERE h.MA_DINH_DANH = $1`, [maDinhDanh]),
            pool.query(`SELECT * FROM VAN_BAN_LUAT_BHYT ORDER BY SO_TRANG ASC`),
            pool.query(`SELECT * FROM CO_SO_Y_TE ORDER BY KHOANG_CACH_KM ASC`)
        ]);
        const kq = phanLoai6NhomAI(prompt || '');
        const luatKhop = timLuatTheoMa(luatRes.rows, kq.maLuat);

        res.json({
            hoSo: hoSoRes.rows[0] || null,
            luatKhop,
            benhVienGanNhat: bvRes.rows,
            phanLoaiTuDong: {
                loaiThu: kq.nhomQuyenLoi,
                linhVuc: 'Bảo hiểm Y tế (BHYT)',
                tieuDeDeXuat: kq.nhomQuyenLoi,
                noiDungDeXuat: `Vấn đề gặp phải: "${prompt}".\nCăn cứ pháp lý: ${luatKhop?.dieu_khoan || ''} (Trang ${luatKhop?.so_trang || ''}): ${luatKhop?.noi_dung_quyen_loi || ''}`
            }
        });
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

const TU_KHOA_Y_TE_HOP_LE = [
    'benh', 'dau', 'sot', 'ho', 'viem', 'nhiem', 'mo', 'phau thuat', 'kham', 'dieu tri',
    'xuong', 'khop', 'day chang', 'chan thuong', 'gay', 'bong gan', 'thoat vi', 'cot song',
    'mat', 'can thi', 'vien thi', 'loan thi', 'thuy tinh the', 'cuom', 'phaco', 'lasik', 'nha khoa', 'rang',
    'tim', 'mach', 'huyet ap', 'dot quy', 'tieu duong', 'gan', 'than', 'chay than', 'soi than', 'phoi', 'hen', 'suyen',
    'da day', 'ruot', 'ruot thua', 'tri', 'dai trang', 'tieu hoa', 'noi soi',
    'ung thu', 'khoi u', 'buou', 'xa tri', 'hoa tri', 'hiem ngheo',
    'thai', 'sinh', 'de', 'san', 'phu khoa', 'nhi', 'tre em', 'tiem chung', 'vac xin',
    'tai', 'mui', 'hong', 'xoang', 'amidan', 'da lieu', 'di ung', 'nam da', 'man ngua', 'bo',
    'cap cuu', 'noi tru', 'ngoai tru', 'xet nghiem', 'chup x quang', 'mri', 'ct', 'sieu am',
    'thuoc', 'vat tu', 'bhyt', 'bao hiem', 'tham my', 'lam dep', 'suc khoe', 'dinh ky', 'tong quat',
    'nhuc', 'chong mat', 'mat ngu', 'tam than', 'tram cam', 'covid', 'cum', 'sot xuat huyet', 'tay chan mieng',
    'suy tim', 'suy than', 'suy ho hap', 'bong', 'vet thuong', 'khau', 'nep oc', 'thay khop', 'dat stent'
];

function kiemTraYTeHopLeLocal(tuKhoa) {
    const t = normalizeText(tuKhoa);
    if (!t || t.length < 2) return false;
    return TU_KHOA_Y_TE_HOP_LE.some(kw => {
        const re = new RegExp(`(?:^|\\s)${kw.replace(/\s+/g, '\\s+')}(?:$|\\s)`);
        return re.test(t) || (kw.length >= 4 && t.includes(kw));
    });
}

async function phanTichBenhBangAI(tuKhoa) {
    const { kiemTraNhom62BenhHiem } = require('./db');
    const prompt = `Bạn là chuyên gia Luật BHYT Việt Nam sửa đổi 2025 (Luật số 51/2024/QH15 & Thông tư 01/2025/TT-BYT hiệu lực từ 01/7/2025, Điều 21, 22, 23, 28).
Người dùng vừa nhập nội dung: "${tuKhoa}".

NHIỆM VỤ QUAN TRỌNG NHẤT:
Bước 1: Kiểm tra xem "${tuKhoa}" có thực sự là tên bệnh lý, triệu chứng sức khỏe, thủ thuật/phẫu thuật y tế, dịch vụ khám chữa bệnh (kể cả thẩm mỹ, khám tổng quát, cận thị) hay câu hỏi về quyền lợi BHYT không.
- Nếu là tên người nổi tiếng/streamer/ca sĩ (VD: Độ Mixi, Sơn Tùng...), đồ ăn, giải trí, game, bóng đá, thời tiết, từ tục tĩu, chuỗi vô nghĩa hoặc chủ đề KHÔNG liên quan đến y tế & BHYT -> BẮT BUỘC đặt "la_y_te_hop_le": false!
- Nếu là bệnh, triệu chứng, khám chữa bệnh hoặc dịch vụ y tế -> đặt "la_y_te_hop_le": true.
- Nếu thuộc danh mục 62 bệnh hiếm / bệnh hiểm nghèo theo Thông tư 01/2025/TT-BYT (ung thư, chạy thận suy thận mạn, ghép tạng, lupus ban đỏ, tim bẩm sinh, Thalassemia, hemophilia, u não, bệnh hiếm...) -> đặt "la_benh_hiem_ngheo": true.

Trả về DUY NHẤT 1 JSON hợp lệ:
{
  "la_y_te_hop_le": true hoặc false,
  "ly_do_khong_phu_hop": "Giải thích ngắn gọn nếu la_y_te_hop_le là false, ngược lại để chuỗi rỗng",
  "ten_benh": "Tên bệnh/phẫu thuật chuẩn hóa tiếng Việt",
  "duoc_chi_tra": true hoặc false,
  "la_phau_thuat": true hoặc false,
  "la_benh_hiem_ngheo": true hoặc false,
  "chuyen_khoa": "mat | chan_thuong | ung_buou | san | tim | nhi | da_khoa",
  "chi_phi_du_kien": số nguyên VNĐ ước tính thực tế (VD: 14000000),
  "ly_do_quy_dinh": "Giải thích súc tích 1-2 câu theo Luật BHYT (kèm lưu ý vật tư ngoài danh mục hoặc loại trừ Điều 23 nếu có)",
  "dieu_luat_tham_chieu": "Điều 21 và Điều 22 Luật BHYT (hoặc Điều 23 nếu không chi trả)"
}`;

    const gem = await callGeminiJSON({
        contents: [{ role: 'user', parts: [{ text: prompt }] }],
        temperature: 0.1
    });

    if (gem?.parsed) {
        if (gem.parsed.la_y_te_hop_le === false) {
            return {
                khong_phu_hop_y_te: true,
                thong_bao_khong_phu_hop: `Từ ngữ "${tuKhoa}" không phù hợp hoặc không liên quan đến bệnh lý và chính sách Y tế / BHYT. ${gem.parsed.ly_do_khong_phu_hop ? `(${gem.parsed.ly_do_khong_phu_hop}) ` : ''}Vui lòng nhập tên bệnh, triệu chứng hoặc dịch vụ khám chữa bệnh cụ thể.`
            };
        }
        if (gem.parsed.ten_benh) {
            const normAll = normalizeText(`${tuKhoa} ${gem.parsed.ten_benh}`);
            const autoPhauThuat = Boolean(gem.parsed.la_phau_thuat) || /\b(mo|phau thuat|gay xuong|day chang|nep oc|thay khop|phaco)\b/.test(normAll);
            const autoHiem = Boolean(gem.parsed.la_benh_hiem_ngheo) || kiemTraNhom62BenhHiem({ ten_benh: `${tuKhoa} ${gem.parsed.ten_benh}` });
            return {
                ma_benh: 'AI_' + Date.now(),
                ten_benh: gem.parsed.ten_benh,
                duoc_chi_tra: Boolean(gem.parsed.duoc_chi_tra),
                la_phau_thuat: autoPhauThuat,
                la_benh_hiem_ngheo: autoHiem,
                chuyen_khoa: gem.parsed.chuyen_khoa || 'da_khoa',
                chi_phi_du_kien: Number(gem.parsed.chi_phi_du_kien) || 6000000,
                ly_do_quy_dinh: gem.parsed.ly_do_quy_dinh || 'Được BHYT chi trả theo phạm vi quy định.',
                dieu_luat_tham_chieu: gem.parsed.dieu_luat_tham_chieu || (autoHiem ? 'Luật 51/2024/QH15 & Thông tư 01/2025/TT-BYT (62 bệnh hiếm/hiểm nghèo)' : 'Điều 21 & 22 Luật BHYT')
            };
        }
    }

    // Bộ lọc dự phòng cục bộ nếu Gemini tạm gián đoạn
    if (!kiemTraYTeHopLeLocal(tuKhoa)) {
        return {
            khong_phu_hop_y_te: true,
            thong_bao_khong_phu_hop: `Từ ngữ "${tuKhoa}" không phù hợp với chính sách Y tế & Bảo hiểm Y tế. Vui lòng nhập tên bệnh, triệu chứng hoặc dịch vụ khám chữa bệnh (VD: mổ mắt, gãy xương chân, viêm ruột thừa, khám thai...).`
        };
    }

    const t = normalizeText(tuKhoa);
    if (t.includes('can thi') || t.includes('lasik') || t.includes('khuc xa')) {
        return {
            ma_benh: 'AI_MAT_LOAITRU',
            ten_benh: `Phẫu thuật tật khúc xạ / Cận thị (${tuKhoa})`,
            duoc_chi_tra: false, la_phau_thuat: true, la_benh_hiem_ngheo: false, chuyen_khoa: 'mat',
            chi_phi_du_kien: 22000000,
            ly_do_quy_dinh: 'Điều trị cận thị, lác và tật khúc xạ của mắt cho người từ đủ 18 tuổi trở lên thuộc trường hợp KHÔNG được Quỹ BHYT chi trả.',
            dieu_luat_tham_chieu: 'Điều 23 Luật BHYT'
        };
    }
    if (t.includes('mo mat') || t.includes('thuy tinh the') || t.includes('phaco') || t.includes('cuom')) {
        return {
            ma_benh: 'AI_MAT',
            ten_benh: 'Phẫu thuật mắt bệnh lý (Đục thủy tinh thể / Phaco)',
            duoc_chi_tra: true, la_phau_thuat: true, la_benh_hiem_ngheo: false, chuyen_khoa: 'mat',
            chi_phi_du_kien: 14000000,
            ly_do_quy_dinh: 'Phẫu thuật mắt do bệnh lý (đục thủy tinh thể, tăng nhãn áp...) được Quỹ BHYT chi trả theo Điều 21 & 22. Lưu ý: Thủy tinh thể nhân tạo cao cấp ngoài danh mục phải tự đồng chi trả; mổ cận thị từ 18 tuổi không thuộc phạm vi chi trả (Điều 23).',
            dieu_luat_tham_chieu: 'Điều 21 và Điều 22 Luật BHYT'
        };
    }
    if (t.includes('gay xuong') || t.includes('xuong chan') || t.includes('xuong tay') || t.includes('nep oc') || t.includes('day chang')) {
        return {
            ma_benh: 'AI_XUONG',
            ten_benh: `Phẫu thuật chấn thương chỉnh hình (${tuKhoa})`,
            duoc_chi_tra: true, la_phau_thuat: true, la_benh_hiem_ngheo: false, chuyen_khoa: 'chan_thuong',
            chi_phi_du_kien: 18000000,
            ly_do_quy_dinh: 'Phẫu thuật kết hợp xương / tái tạo dây chằng là kỹ thuật ngoại khoa nằm trong danh mục được BHYT chi trả. Lưu ý: Nẹp vít đặc biệt, đinh nội tủy hoặc vật tư thay thế ngoài danh mục có thể phải đồng chi trả theo quy định Bộ Y tế.',
            dieu_luat_tham_chieu: 'Điều 21 và Điều 22 Luật BHYT'
        };
    }
    if (t.includes('kham thai') || t.includes('sinh con') || t.includes('sinh mo') || t.includes('de thuong') || t.includes('thai san')) {
        const isSinh = t.includes('sinh') || t.includes('de ');
        return {
            ma_benh: 'AI_THAISAN',
            ten_benh: isSinh ? 'Khám thai & Sinh con bằng BHYT' : 'Khám thai định kỳ bằng BHYT',
            duoc_chi_tra: true, la_phau_thuat: t.includes('sinh mo'), la_benh_hiem_ngheo: false, chuyen_khoa: 'san',
            chi_phi_du_kien: isSinh ? 8500000 : 1200000,
            ly_do_quy_dinh: 'Khám thai định kỳ và sinh con (sinh thường / sinh mổ theo chỉ định chuyên môn) thuộc phạm vi chi trả của Quỹ BHYT theo Điều 21 Luật BHYT. Lưu ý: Chênh lệch phòng dịch vụ, chọn bác sĩ hoặc gói sinh VIP người bệnh tự trả thêm.',
            dieu_luat_tham_chieu: 'Điều 21 Luật BHYT'
        };
    }
    if (t.includes('x quang') || t.includes('xquang') || t.includes('mri') || t.includes('ct') || t.includes('sieu am')) {
        return {
            ma_benh: 'AI_CDHA',
            ten_benh: `Chẩn đoán hình ảnh (${tuKhoa})`,
            duoc_chi_tra: true, la_phau_thuat: false, la_benh_hiem_ngheo: false, chuyen_khoa: 'da_khoa',
            chi_phi_du_kien: t.includes('mri') || t.includes('ct') ? 2200000 : 650000,
            ly_do_quy_dinh: 'Chụp X-quang, siêu âm, CT, MRI theo chỉ định chẩn đoán bệnh lý của bác sĩ được Quỹ BHYT chi trả theo mức hưởng thẻ tại Điều 21 Luật BHYT.',
            dieu_luat_tham_chieu: 'Điều 21 Luật BHYT'
        };
    }
    if (t.includes('da day') || t.includes('noi soi')) {
        return {
            ma_benh: 'AI_DADAY',
            ten_benh: `Khám & điều trị bệnh lý dạ dày (${tuKhoa})`,
            duoc_chi_tra: true, la_phau_thuat: false, la_benh_hiem_ngheo: false, chuyen_khoa: 'da_khoa',
            chi_phi_du_kien: 2500000,
            ly_do_quy_dinh: 'Khám, nội soi chẩn đoán bệnh lý dạ dày và thuốc điều trị trong danh mục được BHYT chi trả theo đúng tỷ lệ tuyến.',
            dieu_luat_tham_chieu: 'Điều 21 và Điều 22 Luật BHYT'
        };
    }
    const khongChiTra = t.includes('tham my') || t.includes('lam dep') || t.includes('tay trang') || t.includes('dinh ky');
    const laPhauThuat = t.includes('mo ') || t.startsWith('mo') || t.includes('phau thuat') || t.includes('day chang') || t.includes('gay');

    const laHiem62 = kiemTraNhom62BenhHiem({ ten_benh: tuKhoa });
    return {
        ma_benh: 'AI_GEN',
        ten_benh: `Khám & điều trị: ${tuKhoa}`,
        duoc_chi_tra: !khongChiTra,
        la_phau_thuat: laPhauThuat,
        la_benh_hiem_ngheo: laHiem62,
        chuyen_khoa: laHiem62 ? 'ung_buou' : 'da_khoa',
        chi_phi_du_kien: khongChiTra ? 15000000 : (laHiem62 ? 25000000 : (laPhauThuat ? 15000000 : 3500000)),
        ly_do_quy_dinh: khongChiTra
            ? 'Thuộc nhóm dịch vụ theo yêu cầu/thẩm mỹ, không nằm trong phạm vi thanh toán của quỹ BHYT.'
            : (laHiem62
                ? 'Thuộc nhóm 62 bệnh hiếm / bệnh hiểm nghèo (Thông tư 01/2025/TT-BYT): được lên thẳng Cấp Chuyên sâu hưởng 100% mức thẻ không cần giấy chuyển viện.'
                : (laPhauThuat
                    ? 'Thuộc danh mục điều trị/phẫu thuật được BHYT chi trả theo cấp chuyên môn. Lưu ý: Chưa gồm vật tư kỹ thuật cao ngoài danh mục.'
                    : 'Thuộc phạm vi khám chữa bệnh thông thường được quỹ BHYT chi trả tiền khám, giường bệnh và thuốc thiết yếu.')),
        dieu_luat_tham_chieu: khongChiTra ? 'Điều 23 Luật BHYT' : (laHiem62 ? 'Luật 51/2024/QH15 & Thông tư 01/2025/TT-BYT' : 'Điều 21 & 22 Luật BHYT')
    };
}

// ==========================================
// AI TẦNG 3 ĐA LƯỢT KHÁM: TÁCH & PHÂN TÍCH TỪNG BỆNH / LƯỢT KHÁM CHƯA CÓ TRONG POSTGRESQL
// ==========================================
async function phanTichNhieuLuotKhamBangAI(rawQuery, existingDbDiseases = []) {
    const { kiemTraNhom62BenhHiem } = require('./db');
    const q = String(rawQuery || '').trim();
    const existingNames = (Array.isArray(existingDbDiseases) ? existingDbDiseases : [])
        .map(b => String(b?.ten_benh || '').trim())
        .filter(Boolean);

    const daCoText = existingNames.length > 0
        ? `CÁC BỆNH ĐÃ ĐƯỢC TÌM THẤY SẴN TRONG CSDL POSTGRESQL (KHÔNG trả lại trùng nhóm này): ${existingNames.join('; ')}.`
        : 'Hiện chưa có bệnh nào trong câu hỏi khớp sẵn với bảng DANH_MUC_BENH_BHYT của PostgreSQL.';

    const prompt = `Bạn là chuyên gia Luật BHYT Việt Nam hợp nhất (40/VBHN-VPQH tích hợp Luật 51/2024/QH15 & Thông tư 01/2025/TT-BYT — Điều 21, 22, 23, 28).
Người dân vừa hỏi: "${q}"

${daCoText}

NHIỆM VỤ:
1. Kiểm tra câu hỏi có thực sự liên quan đến bệnh lý / dịch vụ khám chữa bệnh / sức khỏe y tế không. Nếu hoàn toàn ngoài y tế (tên ca sĩ, game, đồ ăn, câu vô nghĩa...) -> đặt "la_y_te_hop_le": false.
2. Tách CHÍNH XÁC từng bệnh lý / lượt khám CÒN THIẾU (chưa nằm trong danh sách đã có ở PostgreSQL phía trên), theo đúng thứ tự xuất hiện trong câu hỏi (tối đa 4 mục, KHÔNG gộp 2 bệnh khác nhau thành 1 mục, KHÔNG trùng lặp nhau).
   - Ví dụ: nếu người dân hỏi "vừa khám răng xong đi qua khám da luôn" -> tách thành 2 mục riêng:
     (1) Khám & điều trị răng bệnh lý (nha khoa BHYT) — Điều 21 & 22 (được chi trả theo mức thẻ, lưu ý răng giả/niềng răng thẩm mỹ không thuộc BHYT Điều 23)
     (2) Khám & điều trị Da liễu bệnh lý — Điều 21 & 22 (được chi trả theo mức thẻ, lưu ý chăm sóc da thẩm mỹ không thuộc BHYT Điều 23)
   - Nếu người dân hỏi về dịch vụ loại trừ Điều 23 (khám tổng quát không bệnh lý, thẩm mỹ, trồng răng giả, niềng răng, bọc răng sứ, mổ cận thị LASIK từ đủ 18 tuổi) -> đặt "duoc_chi_tra": false, "dieu_luat_tham_chieu": "Điều 23 Luật BHYT (40/VBHN-VPQH)".
   - Ước tính "chi_phi_du_kien" sát thực tế viện phí BHYT công lập tại Việt Nam (VD: khám răng bệnh lý ~500000, khám da liễu ~450000, khám mắt ~450000, nội soi dạ dày ~1200000, phẫu thuật ~8000000-18000000).
   - TUYỆT ĐỐI viết 100% tiếng Việt chuẩn chính tả, không lẫn từ tiếng nước ngoài.

Trả về DUY NHẤT 1 JSON hợp lệ:
{
  "la_y_te_hop_le": true,
  "ly_do_khong_phu_hop": "",
  "danh_sach_benh": [
    {
      "ten_benh": "Tên bệnh / lượt khám chuẩn hóa ngắn gọn tiếng Việt",
      "duoc_chi_tra": true,
      "la_phau_thuat": false,
      "la_benh_hiem_ngheo": false,
      "hinh_thuc_rieng": "NGOAI_TRU hoặc NOI_TRU",
      "chuyen_khoa": "rang_ham_mat | da_lieu | mat | tai_mui_hong | tieu_hoa | chan_thuong | san_phu_khoa | tim_mach | ung_buou | da_khoa",
      "chi_phi_du_kien": 500000,
      "ly_do_quy_dinh": "Giải thích ngắn 1-2 câu theo Luật BHYT (40/VBHN-VPQH)",
      "canh_bao_rieng": "Lưu ý ngắn quan trọng nếu có (VD: dịch vụ thẩm mỹ/vật tư ngoài danh mục không thuộc BHYT Điều 23), không có để chuỗi rỗng",
      "dieu_luat_tham_chieu": "Điều 21 & Điều 22 Luật BHYT (hoặc Điều 23 Luật BHYT)",
      "tu_khoa_ngu_canh": "chuỗi từ khóa không dấu ngắn gọn để bôi vàng đúng điều khoản (VD: kham rang benh ly dieu 21)"
    }
  ]
}`;

    const gem = await callGeminiJSON({
        contents: [{ role: 'user', parts: [{ text: prompt }] }],
        temperature: 0.1,
        timeoutMs: 14000
    });

    const p = gem?.parsed;
    if (p) {
        if (p.la_y_te_hop_le === false) {
            return {
                khong_phu_hop_y_te: true,
                thong_bao_khong_phu_hop: `Từ ngữ "${q}" không phù hợp hoặc không liên quan đến bệnh lý và chính sách Y tế / BHYT. ${p.ly_do_khong_phu_hop ? `(${lamSachChinhTaVanBanChinhSach(p.ly_do_khong_phu_hop)}) ` : ''}Vui lòng nhập tên bệnh, triệu chứng hoặc dịch vụ khám chữa bệnh cụ thể.`
            };
        }
        if (Array.isArray(p.danh_sach_benh) && p.danh_sach_benh.length > 0) {
            const existingNorms = existingNames.map(x => normalizeText(x));
            const seenNorms = new Set(existingNorms);
            const items = [];
            for (let i = 0; i < p.danh_sach_benh.length && items.length < 4; i++) {
                const rawItem = p.danh_sach_benh[i] || {};
                const tenBenh = lamSachChinhTaVanBanChinhSach(rawItem.ten_benh || '');
                if (!tenBenh) continue;
                const nt = normalizeText(tenBenh);
                if (seenNorms.has(nt)) continue;
                seenNorms.add(nt);

                const autoPhauThuat = Boolean(rawItem.la_phau_thuat) || /\b(mo |phau thuat|gay xuong|day chang|nep vit|thay khop|phaco)\b/.test(nt);
                const autoHiem = Boolean(rawItem.la_benh_hiem_ngheo) || kiemTraNhom62BenhHiem({ ten_benh: tenBenh });
                const hinhThucRieng = rawItem.hinh_thuc_rieng === 'NOI_TRU'
                    ? 'NOI_TRU'
                    : (rawItem.hinh_thuc_rieng === 'NGOAI_TRU' ? 'NGOAI_TRU' : (autoPhauThuat ? 'NOI_TRU' : 'NGOAI_TRU'));

                items.push({
                    ma_benh: `AI_MULTI_${Date.now()}_${i + 1}`,
                    ten_benh: tenBenh,
                    duoc_chi_tra: rawItem.duoc_chi_tra !== false,
                    la_phau_thuat: autoPhauThuat,
                    la_benh_hiem_ngheo: autoHiem,
                    hinh_thuc_rieng: hinhThucRieng,
                    chuyen_khoa: rawItem.chuyen_khoa || 'da_khoa',
                    chi_phi_du_kien: Math.max(100000, Number(rawItem.chi_phi_du_kien) || (autoPhauThuat ? 10000000 : 500000)),
                    ly_do_quy_dinh: lamSachChinhTaVanBanChinhSach(rawItem.ly_do_quy_dinh || 'Đối chiếu theo quy định Luật BHYT (40/VBHN-VPQH).'),
                    canh_bao_rieng: lamSachChinhTaVanBanChinhSach(rawItem.canh_bao_rieng || ''),
                    dieu_luat_tham_chieu: lamSachChinhTaVanBanChinhSach(rawItem.dieu_luat_tham_chieu || (rawItem.duoc_chi_tra === false ? 'Điều 23 Luật BHYT' : 'Điều 21 & Điều 22 Luật BHYT')),
                    tu_khoa_ngu_canh: normalizeText(rawItem.tu_khoa_ngu_canh || `${tenBenh} ${rawItem.duoc_chi_tra === false ? 'dieu 23' : 'dieu 21'}`),
                    _nguonLuot: 'GEMINI_AI'
                });
            }
            if (items.length > 0) {
                return { success: true, model: gem.model || 'gemini', danh_sach_benh: items };
            }
        }
    }

    // Fallback cục bộ CHỈ dùng khi Gemini API tạm gián đoạn / hết quota (vẫn giữ nguyên nhãn AI Tầng 3 & báo Admin thiếu CSDL)
    const normQ = normalizeText(q);
    if (!kiemTraYTeHopLeLocal(q) && existingNames.length === 0) {
        return {
            khong_phu_hop_y_te: true,
            thong_bao_khong_phu_hop: `Từ ngữ "${q}" không phù hợp với chính sách Y tế & Bảo hiểm Y tế. Vui lòng nhập tên bệnh, triệu chứng hoặc dịch vụ khám chữa bệnh cụ thể.`
        };
    }

    const FALLBACK_AI_RULES = [
        {
            nhom: 'RANG',
            regex: /\b(rang gia|trong rang|nieng rang|boc rang su|boc su|tay trang rang|implant|chinh nha)\b/,
            ten_benh: 'Trồng răng giả / Niềng răng / Răng thẩm mỹ',
            duoc_chi_tra: false, la_phau_thuat: false, hinh_thuc_rieng: 'NGOAI_TRU', chuyen_khoa: 'rang_ham_mat', chi_phi_du_kien: 5000000,
            ly_do_quy_dinh: 'Trồng răng giả, niềng răng, bọc răng sứ thẩm mỹ KHÔNG thuộc phạm vi chi trả của Quỹ BHYT theo Điều 23 Luật BHYT.',
            canh_bao_rieng: 'Chỉ khám & điều trị răng bệnh lý (sâu răng, viêm nướu, nhổ răng bệnh lý) mới thuộc phạm vi BHYT theo Điều 21.',
            dieu_luat_tham_chieu: 'Điều 23 Luật BHYT (40/VBHN-VPQH)', tu_khoa_ngu_canh: 'rang gia trong rang tham my dieu 23'
        },
        {
            nhom: 'RANG',
            regex: /\b(kham rang|dau rang|sau rang|nho rang|tram rang|viem nuou|viem loi|nha khoa|chua tuy|lay tuy|rang khon)\b/,
            ten_benh: 'Khám & điều trị răng bệnh lý (nha khoa BHYT)',
            duoc_chi_tra: true, la_phau_thuat: false, hinh_thuc_rieng: 'NGOAI_TRU', chuyen_khoa: 'rang_ham_mat', chi_phi_du_kien: 500000,
            ly_do_quy_dinh: 'Khám răng bệnh lý (sâu răng, đau răng, viêm nướu, trám răng sâu, nhổ răng bệnh lý) thuộc phạm vi Quỹ BHYT chi trả theo Điều 21 & Điều 22 Luật BHYT.',
            canh_bao_rieng: 'Trồng răng giả, niềng răng, bọc răng sứ hoặc tẩy trắng thẩm mỹ KHÔNG thuộc phạm vi BHYT (0% theo Điều 23).',
            dieu_luat_tham_chieu: 'Điều 21 & Điều 22 Luật BHYT', tu_khoa_ngu_canh: 'kham rang benh ly dieu 21'
        },
        {
            nhom: 'DA_LIEU',
            regex: /\b(da lieu|kham da|viem da|di ung|noi me day|nam da)\b/,
            ten_benh: 'Khám & điều trị Da liễu bệnh lý',
            duoc_chi_tra: true, la_phau_thuat: false, hinh_thuc_rieng: 'NGOAI_TRU', chuyen_khoa: 'da_lieu', chi_phi_du_kien: 450000,
            ly_do_quy_dinh: 'Khám và điều trị các bệnh lý ngoài da (viêm da, dị ứng, nấm da...) được Quỹ BHYT chi trả theo Điều 21 & Điều 22 Luật BHYT.',
            canh_bao_rieng: 'Các dịch vụ chăm sóc da, trị mụn/nám thẩm mỹ không thuộc phạm vi BHYT (Điều 23).',
            dieu_luat_tham_chieu: 'Điều 21 & Điều 22 Luật BHYT', tu_khoa_ngu_canh: 'da lieu benh ly dieu 21'
        },
        {
            nhom: 'MAT',
            regex: /\b(mo mat can|mo can thi|can thi|lasik|khuc xa)\b/,
            ten_benh: 'Điều trị tật khúc xạ / Mổ cận thị (từ đủ 18 tuổi)',
            duoc_chi_tra: false, la_phau_thuat: false, hinh_thuc_rieng: 'NGOAI_TRU', chuyen_khoa: 'mat', chi_phi_du_kien: 20000000,
            ly_do_quy_dinh: 'Điều trị lác và tật khúc xạ của mắt (cận thị, LASIK) cho người từ đủ 18 tuổi KHÔNG thuộc phạm vi BHYT (Điều 23).',
            canh_bao_rieng: 'Trẻ em dưới 18 tuổi vẫn được Quỹ BHYT chi trả theo Luật 51/2024/QH15.',
            dieu_luat_tham_chieu: 'Điều 23 Luật BHYT (40/VBHN-VPQH)', tu_khoa_ngu_canh: 'can thi lasik khuc xa dieu 23'
        },
        {
            nhom: 'MAT',
            regex: /\b(kham mat|dau mat|viem ket mac|mo mat|thuy tinh the|phaco)\b/,
            ten_benh: 'Khám & điều trị mắt bệnh lý',
            duoc_chi_tra: true, la_phau_thuat: /\b(mo mat|thuy tinh the|phaco)\b/.test(normQ), hinh_thuc_rieng: /\b(mo mat|thuy tinh the|phaco)\b/.test(normQ) ? 'NOI_TRU' : 'NGOAI_TRU', chuyen_khoa: 'mat', chi_phi_du_kien: /\b(mo mat|thuy tinh the|phaco)\b/.test(normQ) ? 8000000 : 450000,
            ly_do_quy_dinh: 'Khám và điều trị bệnh lý mắt thuộc phạm vi Quỹ BHYT chi trả theo Điều 21 & Điều 22 Luật BHYT.',
            canh_bao_rieng: 'Mổ cận thị / tật khúc xạ từ đủ 18 tuổi không thuộc phạm vi BHYT (Điều 23).',
            dieu_luat_tham_chieu: 'Điều 21 & Điều 22 Luật BHYT', tu_khoa_ngu_canh: 'kham mat benh ly dieu 21'
        },
        {
            nhom: 'TIEU_HOA',
            regex: /\b(da day|dau bao tu|noi soi)\b/,
            ten_benh: 'Khám & điều trị đau dạ dày / Nội soi tiêu hóa',
            duoc_chi_tra: true, la_phau_thuat: false, hinh_thuc_rieng: 'NGOAI_TRU', chuyen_khoa: 'tieu_hoa', chi_phi_du_kien: 1200000,
            ly_do_quy_dinh: 'Khám, nội soi tiêu hóa chẩn đoán bệnh lý theo chỉ định bác sĩ và thuốc trong danh mục được BHYT chi trả theo Điều 21.',
            canh_bao_rieng: 'Nếu chọn nội soi gây mê / dịch vụ theo yêu cầu sẽ tự trả phần chênh lệch.',
            dieu_luat_tham_chieu: 'Điều 21 & Điều 22 Luật BHYT', tu_khoa_ngu_canh: 'da day noi soi dieu 21'
        },
        {
            nhom: 'TMH',
            regex: /\b(tai mui hong|viem hong|viem xoang|amidan|viem tai)\b/,
            ten_benh: 'Khám & điều trị Tai Mũi Họng',
            duoc_chi_tra: true, la_phau_thuat: false, hinh_thuc_rieng: 'NGOAI_TRU', chuyen_khoa: 'tai_mui_hong', chi_phi_du_kien: 450000,
            ly_do_quy_dinh: 'Khám, nội soi Tai Mũi Họng và thuốc điều trị bệnh lý trong danh mục được BHYT chi trả theo Điều 21.',
            canh_bao_rieng: '', dieu_luat_tham_chieu: 'Điều 21 & Điều 22 Luật BHYT', tu_khoa_ngu_canh: 'tai mui hong dieu 21'
        },
        {
            nhom: 'CDHA',
            regex: /\b(chup x quang|x quang|chup mri|chup ct|sieu am|xet nghiem)\b/,
            ten_benh: 'Chụp X-quang / Siêu âm / Xét nghiệm chẩn đoán bệnh lý',
            duoc_chi_tra: true, la_phau_thuat: false, hinh_thuc_rieng: 'NGOAI_TRU', chuyen_khoa: 'da_khoa', chi_phi_du_kien: 650000,
            ly_do_quy_dinh: 'Chụp X-quang, siêu âm, CT, MRI, xét nghiệm theo chỉ định bác sĩ được BHYT chi trả theo Điều 21 Luật BHYT.',
            canh_bao_rieng: '', dieu_luat_tham_chieu: 'Điều 21 & Điều 22 Luật BHYT', tu_khoa_ngu_canh: 'x quang sieu am dieu 21'
        },
        {
            nhom: 'THAI_SAN',
            regex: /\b(kham thai|sinh con|sinh mo|de thuong|thai san)\b/,
            ten_benh: /\b(sinh con|sinh mo|de thuong)\b/.test(normQ) ? 'Sinh con / Sinh mổ theo BHYT' : 'Khám thai định kỳ theo BHYT',
            duoc_chi_tra: true, la_phau_thuat: /\b(sinh mo)\b/.test(normQ), hinh_thuc_rieng: /\b(sinh con|sinh mo|de thuong)\b/.test(normQ) ? 'NOI_TRU' : 'NGOAI_TRU', chuyen_khoa: 'san_phu_khoa', chi_phi_du_kien: /\b(sinh con|sinh mo|de thuong)\b/.test(normQ) ? 7500000 : 600000,
            ly_do_quy_dinh: 'Khám thai định kỳ và sinh con thuộc phạm vi quyền lợi BHYT theo Điều 21 Luật BHYT.',
            canh_bao_rieng: 'Gói sinh dịch vụ, phòng VIP, chọn bác sĩ sẽ tự trả phần chênh lệch.',
            dieu_luat_tham_chieu: 'Điều 21 & Điều 22 Luật BHYT', tu_khoa_ngu_canh: 'kham thai sinh con dieu 21'
        },
        {
            nhom: 'CHAN_THUONG',
            regex: /\b(gay xuong|day chang|thay khop|chan thuong)\b/,
            ten_benh: 'Điều trị chấn thương / Gãy xương / Đứt dây chằng',
            duoc_chi_tra: true, la_phau_thuat: true, hinh_thuc_rieng: 'NOI_TRU', chuyen_khoa: 'chan_thuong', chi_phi_du_kien: 15000000,
            ly_do_quy_dinh: 'Phẫu thuật chấn thương chỉnh hình nằm trong danh mục được BHYT chi trả theo Điều 21 & Điều 22.',
            canh_bao_rieng: 'Nẹp vít / vật tư kỹ thuật cao vượt mức trần hoặc ngoài danh mục sẽ tự trả phần chênh lệch.',
            dieu_luat_tham_chieu: 'Điều 21 & Điều 22 Luật BHYT', tu_khoa_ngu_canh: 'phau thuat vat tu nep vit dieu 21'
        },
        {
            nhom: 'TIM_MACH',
            regex: /\b(tim mach|huyet ap|tieu duong|dai thao duong)\b/,
            ten_benh: 'Khám & điều trị Tim mạch / Huyết áp / Tiểu đường',
            duoc_chi_tra: true, la_phau_thuat: false, hinh_thuc_rieng: 'NGOAI_TRU', chuyen_khoa: 'tim_mach', chi_phi_du_kien: 650000,
            ly_do_quy_dinh: 'Khám định kỳ bệnh mạn tính và thuốc trong danh mục được BHYT chi trả theo Điều 21 & Điều 22.',
            canh_bao_rieng: '', dieu_luat_tham_chieu: 'Điều 21 & Điều 22 Luật BHYT', tu_khoa_ngu_canh: 'tim mach huyet ap dieu 21'
        }
    ];

    const daCoNhom = new Set();
    const existingNorms = existingNames.map(x => normalizeText(x));
    const fallbackItems = [];
    for (const r of FALLBACK_AI_RULES) {
        if (daCoNhom.has(r.nhom)) continue;
        const m = normQ.match(r.regex);
        if (!m) continue;
        const nr = normalizeText(r.ten_benh);
        if (existingNorms.some(en => en === nr || en.includes(nr))) continue;
        daCoNhom.add(r.nhom);
        fallbackItems.push({
            ma_benh: `AI_FB_${r.nhom}`,
            ten_benh: r.ten_benh,
            duoc_chi_tra: r.duoc_chi_tra,
            la_phau_thuat: r.la_phau_thuat,
            la_benh_hiem_ngheo: false,
            hinh_thuc_rieng: r.hinh_thuc_rieng,
            chuyen_khoa: r.chuyen_khoa,
            chi_phi_du_kien: r.chi_phi_du_kien,
            ly_do_quy_dinh: r.ly_do_quy_dinh,
            canh_bao_rieng: r.canh_bao_rieng,
            dieu_luat_tham_chieu: r.dieu_luat_tham_chieu,
            tu_khoa_ngu_canh: r.tu_khoa_ngu_canh,
            _viTriXuatHien: m.index ?? 9999,
            _nguonLuot: 'GEMINI_AI'
        });
    }
    fallbackItems.sort((a, b) => (a._viTriXuatHien ?? 9999) - (b._viTriXuatHien ?? 9999));

    if (fallbackItems.length > 0) {
        return { success: true, model: 'fallback_tier3', danh_sach_benh: fallbackItems };
    }

    if (existingNames.length === 0) {
        const single = await phanTichBenhBangAI(q);
        if (single?.khong_phu_hop_y_te) return single;
        if (single?.ten_benh) {
            return { success: true, model: 'single_fallback', danh_sach_benh: [{ ...single, _nguonLuot: 'GEMINI_AI' }] };
        }
    }
    return { success: true, model: 'none', danh_sach_benh: [] };
}

const BANG_TRANG_40_VBHN = {
    12: 5, 13: 7, 14: 8, 15: 9, 16: 10, 17: 11, 18: 11, 19: 12, 20: 12,
    21: 13, 22: 14, 23: 18, 24: 19, 25: 19, 26: 19, 27: 20, 28: 21,
    29: 22, 30: 23, 31: 24, 32: 25, 33: 26, 36: 27, 37: 28, 49: 33
};

function lamSachChinhTaVanBanChinhSach(text = '') {
    return String(text || '')
        .replace(/\bzdj[ęe]ci[ae]\b/gi, 'ảnh')
        .replace(/\b(?:photo|picture|image)\b/gi, 'ảnh')
        .replace(/[\u4e00-\u9fff\u0400-\u04ff]+/g, '')
        .replace(/\bniếu\b/gi, 'nếu')
        .replace(/\btiệp\b/gi, 'tệp')
        .replace(/\btoài khoản\b/gi, 'tài khoản')
        .replace(/\bmộc đổ\b/gi, 'mộc đỏ')
        .replace(/\bphẩu thuật\b/gi, 'phẫu thuật')
        .replace(/khác địa giới/gi, 'khác nơi ở')
        .replace(/\s{2,}/g, ' ')
        .trim();
}

function xacDinhDieuVaTrang40VBHN(dieuLuatTrichDan = '', noiDung = '') {
    const combined = `${dieuLuatTrichDan} ${noiDung}`;
    const m = combined.match(/(?:Khoản\s+(\d+(?:\s*,\s*\d+)?)\s+)?Điều\s+(\d+)/i);
    if (m) {
        const khoan = m[1] ? m[1].replace(/\s+/g, ' ').trim() : '';
        const soDieu = Number(m[2]);
        const maDieuLuat = `LUAT_${soDieu}`;
        const nhanDieu = khoan ? `Khoản ${khoan} Điều ${soDieu}` : `Điều ${soDieu}`;
        const soTrang = BANG_TRANG_40_VBHN[soDieu] || null;
        return { maDieuLuat, nhanDieu, soDieu, soTrang };
    }
    return { maDieuLuat: 'LUAT_22', nhanDieu: 'Luật BHYT (40/VBHN-VPQH)', soDieu: null, soTrang: null };
}

// Giải đáp câu hỏi quy định/thủ tục BHYT tự do bằng Gemini AI (Hallucination Guard: KHÔNG bịa bệnh & KHÔNG bịa chi phí)
async function giaiDapQuyDinhBHYTBangAI(rawQuery, hoSo = null) {
    const keys = getGeminiKeys();
    if (keys.length === 0) return null;

    const mucThe = Number(hoSo?.muc_huong_co_ban) || 80;
    const noiDK = hoSo?.noi_dang_ky_kcb || hoSo?.noi_dk_ban_dau || 'chưa cập nhật';
    const prompt = `Bạn là chuyên gia Luật Bảo hiểm Y tế Việt Nam (Văn bản hợp nhất 40/VBHN-VPQH tích hợp Luật BHYT sửa đổi 51/2024/QH15 hiệu lực 01/7/2025, Thông tư 01/2025/TT-BYT, Thông tư 22/2024/TT-BYT).
Thông tin thẻ người hỏi: mức hưởng ${mucThe}%, nơi ĐK KCB ban đầu "${noiDK}", đủ 5 năm liên tục: ${hoSo?.du_5_nam_lien_tuc ? 'Có' : 'Chưa'}.

Câu hỏi của người dân: "${rawQuery}"

YÊU CẦU BẮT BUỘC:
- Trả lời TRỰC TIẾP, dễ hiểu, chính xác theo Luật BHYT Việt Nam.
- TUYỆT ĐỐI chỉ viết 100% tiếng Việt chuẩn chính tả; KHÔNG lẫn bất kỳ từ tiếng nước ngoài nào (như tiếng Anh, tiếng Ba Lan, tiếng Trung...). Tự soát lỗi chính tả trước khi trả kết quả.
- TUYỆT ĐỐI KHÔNG bịa tên bệnh, KHÔNG bịa số tiền dự toán chi phí.
- Chỉ trích dẫn ĐÚNG 1 điều/khoản luật cụ thể (phải nêu rõ số Điều, VD: "Khoản 1 Điều 20 Luật BHYT" hoặc "Điều 28 Luật BHYT") và chỉ ra đúng 1 câu cần bôi vàng trong nội dung điều luật đó.

Trả về DUY NHẤT 1 JSON hợp lệ:
{
  "tieuDe": "Tiêu đề ngắn gọn tóm tắt câu hỏi",
  "badgeKetLuan": "Kết luận ngắn IN HOA (VD: CÓ ĐƯỢC HƯỞNG / CHỜ 30 NGÀY / THEO QUY ĐỊNH)",
  "loaiBadge": "success | warning | info",
  "ketLuanNgan": "1-2 câu trả lời trực tiếp CÓ/KHÔNG và lý do chính",
  "cacYChinh": ["Ý chính 1 ngắn gọn", "Ý chính 2 ngắn gọn", "Ý chính 3 ngắn gọn"],
  "dieuLuatTrichDan": "VD: Khoản 1 Điều 20 Luật BHYT (40/VBHN-VPQH)",
  "noiDungDieuLuat": "Nội dung tóm tắt chuẩn xác bằng tiếng Việt của đúng 1 điều luật áp dụng (2-3 câu)",
  "doanBoiVang": "Đúng 1 cụm câu quan trọng nhất nằm nguyên văn trong noiDungDieuLuat để bôi vàng"
}`;

    const gem = await callGeminiJSON({
        contents: [{ role: 'user', parts: [{ text: prompt }] }],
        temperature: 0.15
    });

    const p = gem?.parsed || gem?.data;
    if (!p || !p.ketLuanNgan) return null;

    const noiDungDieuLuat = lamSachChinhTaVanBanChinhSach(p.noiDungDieuLuat || '');
    const doanBoiVang = lamSachChinhTaVanBanChinhSach(p.doanBoiVang || '');
    const dieuLuatTrichDan = lamSachChinhTaVanBanChinhSach(p.dieuLuatTrichDan || 'Luật BHYT sửa đổi 51/2024/QH15');
    const mappedLaw = xacDinhDieuVaTrang40VBHN(dieuLuatTrichDan, noiDungDieuLuat);

    return {
        chuDe: 'AI_POLICY_QA',
        laCauHoiThuTuc: true,
        tieuDe: lamSachChinhTaVanBanChinhSach(p.tieuDe || rawQuery),
        badgeKetLuan: lamSachChinhTaVanBanChinhSach(p.badgeKetLuan || `MỨC THẺ ${mucThe}%`),
        mucChiTraTomTat: lamSachChinhTaVanBanChinhSach(p.ketLuanNgan),
        loaiBadge: ['success', 'warning', 'info'].includes(p.loaiBadge) ? p.loaiBadge : 'info',
        ketLuanNgan: lamSachChinhTaVanBanChinhSach(p.ketLuanNgan),
        cacYChinh: Array.isArray(p.cacYChinh) ? p.cacYChinh.map(x => lamSachChinhTaVanBanChinhSach(x)).filter(Boolean).slice(0, 4) : [],
        mucHuongThe: mucThe,
        noiDangKyKcb: noiDK,
        du5NamLienTuc: Boolean(hoSo?.du_5_nam_lien_tuc),
        maDieuLuat: mappedLaw.maDieuLuat,
        dieuLuatTrichDan,
        luatDanChung: noiDungDieuLuat ? {
            ma_dieu_luat: mappedLaw.maDieuLuat,
            dieu_khoan: dieuLuatTrichDan,
            nhan_dieu_luat: mappedLaw.nhanDieu,
            so_trang: mappedLaw.soTrang,
            tu_khoa: dieuLuatTrichDan,
            noi_dung_quyen_loi: noiDungDieuLuat
        } : null,
        doanBoiVang: doanBoiVang || noiDungDieuLuat,
        cauHoiGoc: rawQuery,
        engine: 'GEMINI_AI',
        checklistGiayTo: {
            canGiayChuyenVien: false,
            nhanGiayChuyenVien: 'Không cần giấy chuyển viện',
            giayToCanMang: ['CCCD gắn chip hoặc ứng dụng VNeID mức độ 2 (thay thế hoàn toàn thẻ BHYT giấy)']
        }
    };
}

// Đánh giá độ chính xác đúng ngữ cảnh (%) & phát hiện dữ liệu còn thiếu cho Lịch sử tra cứu + Thống kê Admin
function tinhDiemNguCanhCoBan({
    cauHoi = '',
    loaiYDinh = 'DISEASE_DB',
    nguonDuLieu = 'POSTGRESQL',
    ketQuaTomTat = '',
    dieuLuatApDung = '',
    doiTuongTraCuu = '',
    tuKhoaBenh = '',
    suDungHoSoCaNhan = true,
    khopLuatCung = false
} = {}) {
    const q = String(cauHoi || '').trim();
    const normQ = normalizeText(q);
    let score = 84;
    let thieuDuLieu = false;
    let loaiDuLieuThieu = 'KHONG';
    let goiYBoSung = '';
    let lyDo = '';

    if (nguonDuLieu === 'POSTGRESQL' || loaiYDinh === 'DISEASE_DB') {
        score = 93;
        lyDo = 'Khớp trực tiếp tên bệnh/dịch vụ chuẩn trong danh mục PostgreSQL và ánh xạ đúng điều luật BHYT.';
    } else if (nguonDuLieu === 'LUAT_BHYT_QA' && khopLuatCung) {
        score = 94;
        lyDo = `Nhận diện đúng câu hỏi quy định pháp lý và trích xuất chính xác ${dieuLuatApDung || 'điều luật BHYT trọng tâm'}.`;
    } else if (nguonDuLieu === 'TRA_CUU_BENH_VIEN' || nguonDuLieu === 'TRA_CUU_KHU_VUC') {
        score = 91;
        lyDo = 'Xác định đúng cơ sở y tế / quận khám trong câu hỏi và đối chiếu đúng phân cấp tuyến BHYT.';
    } else if (nguonDuLieu === 'AI_NGAM' || loaiYDinh === 'DISEASE_AI_NGAM') {
        score = 72;
        thieuDuLieu = true;
        loaiDuLieuThieu = 'DANH_MUC_BENH';
        const tenGoiY = (tuKhoaBenh || q).trim().slice(0, 120);
        goiYBoSung = `Bổ sung bệnh/dịch vụ "${tenGoiY}" vào bảng DANH_MUC_BENH_BHYT để chuẩn hóa khung chi phí & điều luật.`;
        lyDo = 'Chưa có bệnh/dịch vụ này trong danh mục chuẩn PostgreSQL, hệ thống phải nhờ AI suy luận tạm thời.';
    } else if (nguonDuLieu === 'GEMINI_POLICY_QA' || loaiYDinh === 'POLICY_QA_AI') {
        score = 78;
        thieuDuLieu = true;
        loaiDuLieuThieu = 'VAN_BAN_LUAT';
        goiYBoSung = `Bổ sung văn bản/quy định giải đáp cho tình huống "${q.slice(0, 120)}" vào bảng VAN_BAN_LUAT_BHYT.`;
        lyDo = 'Câu hỏi quy định mở chưa có sẵn trong luật cứng, đã dùng Gemini AI giải đáp theo ngữ cảnh.';
    } else if (nguonDuLieu === 'FILTERED' || loaiYDinh === 'FILTERED') {
        const coYTeGan = /\b(dau|sot|ho|kham|thuoc|benh|vien|mo|phau|bhyt|the|tuyen|chuyen|hoan|tien|xet nghiem|sieu am|chup)\b/.test(normQ);
        score = coYTeGan ? 42 : 88;
        thieuDuLieu = coYTeGan;
        loaiDuLieuThieu = coYTeGan ? 'DANH_MUC_BENH' : 'KHONG';
        goiYBoSung = coYTeGan ? `Kiểm tra và bổ sung từ khóa/bệnh lý "${q.slice(0, 120)}" vào danh mục tra cứu.` : '';
        lyDo = coYTeGan
            ? 'Câu hỏi có dấu hiệu liên quan y tế nhưng chưa khớp được danh mục bệnh/quy định hiện có.'
            : 'Đã lọc chính xác nội dung ngoài phạm vi chính sách Y tế & BHYT.';
    } else {
        score = 80;
        thieuDuLieu = true;
        loaiDuLieuThieu = 'VAN_BAN_LUAT';
        goiYBoSung = `Rà soát và bổ sung quy định cho truy vấn "${q.slice(0, 120)}".`;
        lyDo = 'Hệ thống trả kết quả tổng quát, nên đối chiếu bổ sung thêm dữ liệu chuyên sâu.';
    }

    if (!suDungHoSoCaNhan && score >= 65) {
        score = Math.min(98, score + 2);
        lyDo += ' Đã tách riêng ngữ cảnh người được hỏi, không lẫn hồ sơ tài khoản.';
    }

    score = Math.max(0, Math.min(100, Math.round(score)));
    const mucDoTinCay = score >= 85 ? 'CAO' : (score >= 65 ? 'TRUNG_BINH' : 'CAN_BO_SUNG');

    return {
        doChinhXacNguCanh: score,
        mucDoTinCay,
        nguonDanhGia: 'HE_THONG_PHAN_TICH',
        lyDoPhanTichAI: lyDo,
        thieuDuLieu,
        loaiDuLieuThieu,
        goiYBoSung
    };
}

async function danhGiaDoChinhXacNguCanhBangAI(params = {}) {
    const baseline = tinhDiemNguCanhCoBan(params);
    const keys = getGeminiKeys();
    if (keys.length === 0 || !String(params.cauHoi || '').trim()) {
        return baseline;
    }

    const prompt = `Bạn là hệ thống kiểm định chất lượng AI (AI Context Accuracy Auditor) cho Cổng Tra cứu Quyền lợi BHYT Việt Nam.
Hãy chấm điểm % độ chính xác đúng ngữ cảnh (0 đến 100) giữa CÂU HỎI của người dân và KẾT QUẢ hệ thống đã trả về, đồng thời xác định xem CSDL có đang THIẾU dữ liệu bệnh/luật để Admin bổ sung hay không.

Dữ liệu kiểm định:
- Câu hỏi gốc: "${String(params.cauHoi || '').slice(0, 300)}"
- Loại ý định phát hiện: ${params.loaiYDinh || ''} (Nguồn: ${params.nguonDuLieu || ''})
- Phạm vi đối tượng: ${params.doiTuongTraCuu || 'Chính chủ'}
- Điều luật áp dụng: ${params.dieuLuatApDung || 'Chưa rõ'}
- Kết quả tóm tắt trả cho dân: "${String(params.ketQuaTomTat || '').slice(0, 400)}"
- Gợi ý baseline (tham khảo): ${baseline.doChinhXacNguCanh}%, thiếu dữ liệu: ${baseline.thieuDuLieu ? 'Có' : 'Không'}

Quy tắc chấm điểm:
- 90-100%: Trả lời đúng trọng tâm câu hỏi, đúng bệnh/tình huống, đúng điều luật BHYT, đúng đối tượng (không nhầm hồ sơ cá nhân khi hỏi cho người khác).
- 70-89%: Đúng hướng nhưng phải suy luận tạm do CSDL chưa có bệnh/quy định chi tiết hoặc còn hơi chung chung.
- <70%: Lệch ngữ cảnh, chưa bắt đúng bệnh/ý định hoặc CSDL đang thiếu dữ liệu quan trọng.

Trả về DUY NHẤT 1 JSON hợp lệ:
{
  "doChinhXacNguCanh": 88,
  "thieuDuLieu": false,
  "loaiDuLieuThieu": "KHONG | DANH_MUC_BENH | VAN_BAN_LUAT",
  "lyDoPhanTichAI": "1 câu ngắn gọn giải thích vì sao đạt mức % này",
  "goiYBoSung": "Nếu thieuDuLieu=true thì nêu cụ thể tên bệnh hoặc quy định cần Admin bổ sung; nếu false để chuỗi rỗng"
}`;

    try {
        const gem = await callGeminiJSON({
            contents: [{ role: 'user', parts: [{ text: prompt }] }],
            temperature: 0.1
        });
        const p = gem?.parsed || gem?.data;
        if (!p || !Number.isFinite(Number(p.doChinhXacNguCanh))) return baseline;

        const score = Math.max(0, Math.min(100, Math.round(Number(p.doChinhXacNguCanh))));
        const thieuDuLieu = Boolean(p.thieuDuLieu) || baseline.thieuDuLieu || score < 75;
        const validLoai = ['DANH_MUC_BENH', 'VAN_BAN_LUAT', 'KHONG'];
        let loaiDuLieuThieu = validLoai.includes(p.loaiDuLieuThieu) ? p.loaiDuLieuThieu : baseline.loaiDuLieuThieu;
        if (thieuDuLieu && loaiDuLieuThieu === 'KHONG') {
            loaiDuLieuThieu = String(params.loaiYDinh || '').includes('POLICY') ? 'VAN_BAN_LUAT' : 'DANH_MUC_BENH';
        }
        const mucDoTinCay = score >= 85 ? 'CAO' : (score >= 65 ? 'TRUNG_BINH' : 'CAN_BO_SUNG');

        return {
            doChinhXacNguCanh: score,
            mucDoTinCay,
            nguonDanhGia: 'GEMINI_AI',
            lyDoPhanTichAI: String(p.lyDoPhanTichAI || baseline.lyDoPhanTichAI).trim(),
            thieuDuLieu,
            loaiDuLieuThieu,
            goiYBoSung: thieuDuLieu ? String(p.goiYBoSung || baseline.goiYBoSung).trim() : ''
        };
    } catch {
        return baseline;
    }
}

// Quét & đối chiếu Bảng kê chi phí khám chữa bệnh (Mẫu 01/BV, 02/BV) / Hóa đơn viện phí bằng Gemini Vision AI
async function quetBangKeChiPhiBangAI({ fileBuffer, mimeType, fileName = '', hoSo = null }) {
    const keys = getGeminiKeys();
    if (keys.length === 0) {
        return { error: 'Hệ thống chưa cấu hình GEMINI_API_KEY để quét bảng kê bằng AI.' };
    }
    if (!fileBuffer || !Buffer.isBuffer(fileBuffer) || fileBuffer.length === 0) {
        return { error: 'Không đọc được dữ liệu tệp bảng kê tải lên.' };
    }

    const safeMime = ['image/jpeg', 'image/png', 'image/webp', 'application/pdf'].includes(String(mimeType || '').toLowerCase())
        ? String(mimeType).toLowerCase()
        : 'image/jpeg';
    const base64Data = fileBuffer.toString('base64');
    const mucThe = Number(hoSo?.muc_huong_co_ban) || 80;
    const noiDK = hoSo?.noi_dang_ky_kcb || 'Chưa cập nhật';
    const du5Nam = Boolean(hoSo?.du_5_nam_lien_tuc);

    const prompt = `Bạn là chuyên gia thẩm định & đối chiếu chi phí Bảo hiểm Y tế Việt Nam (Văn bản hợp nhất 40/VBHN-VPQH tích hợp Luật 51/2024/QH15, Điều 21, Điều 22, Điều 23 và Thông tư 22/2024/TT-BYT).

Thông tin thẻ BHYT của người dân đang tải bảng kê lên:
- Mức hưởng cơ bản trên thẻ: ${mucThe}%
- Nơi đăng ký KCB ban đầu: ${noiDK}
- Mốc 5 năm liên tục: ${du5Nam ? 'Đã đủ 5 năm liên tục' : 'Chưa đủ 5 năm liên tục'}

NHIỆM VỤ:
Hãy đọc thật kỹ hình ảnh / tệp PDF đính kèm (tên tệp: "${fileName}"):
1. Trước tiên xác định đây có phải là Bảng kê chi phí khám chữa bệnh (Mẫu 01/BV, 02/BV), hóa đơn viện phí, biên lai thu tiền bệnh viện hoặc đơn thuốc/phiếu chỉ định chi phí y tế hay không. Nếu KHÔNG phải (hoặc quá mờ không đọc được chữ/số), đặt "laBangKeYTe": false và giải thích ngắn gọn trong "lyDoKhongHopLe".
2. Nếu ĐÚNG là chứng từ/bảng kê chi phí y tế ("laBangKeYTe": true):
   - Trích xuất chính xác các thông tin & con số CÓ THẬT trên chứng từ (tuyệt đối KHÔNG bịa số nếu chứng từ không ghi; trường nào không thấy để null hoặc 0).
   - Phân tích từng khoản mục chi phí chính (tối đa 12 khoản nổi bật nhất): phân loại nhóm ("Thuốc", "Phẫu thuật/Thủ thuật", "Thiết bị/Vật tư y tế", "Xét nghiệm/CĐHA", "Tiền giường/Khám", "Khác") và đánh giá theo Điều 21, 23 Luật BHYT:
     + "TRONG_DANH_MUC": Nằm trong phạm vi chi trả BHYT bình thường.
     + "VUOT_TRAN_HOAC_NGOAI_DM": Vật tư/thiết bị kỹ thuật cao vượt mức trần, dịch vụ theo yêu cầu hoặc ngoài danh mục BHYT (Điều 21, 23).
     + "CAN_KIEM_TRA": Khoản nghi vấn bị tính sai tỷ lệ % BHYT hoặc cần cán bộ BHXH đối chiếu lại.
   - Kiểm tra xem tỷ lệ % BHYT áp trên bảng kê có bất thường so với mức hưởng thẻ ${mucThe}% không, có mục nào bị thu ngoài danh mục đáng lưu ý không.
   - Soạn sẵn "goiYTieuDeDon" và "goiYNoiDungDon" ngắn gọn, chuẩn hành chính để người dân bấm 1 nút gửi lên Bộ phận Tiếp nhận đối chiếu.
   - TUYỆT ĐỐI chỉ viết 100% tiếng Việt chuẩn chính tả, không lẫn từ tiếng nước ngoài.

Trả về DUY NHẤT 1 JSON hợp lệ:
{
  "laBangKeYTe": true,
  "lyDoKhongHopLe": "",
  "tenBenhVien": "Tên bệnh viện đọc được hoặc null",
  "chanDoan": "Chẩn đoán / phương pháp phẫu thuật đọc được hoặc null",
  "ngayKham": "Ngày vào/ra viện đọc được hoặc null",
  "tongChiPhi": 0,
  "quyBHYTDaTra": 0,
  "nguoiBenhTuTra": 0,
  "tyLeApDungTrenBangKe": "VD: 80% hoặc Chưa ghi rõ",
  "cacKhoanMuc": [
    {
      "tenMuc": "Tên dịch vụ / thuốc / thiết bị y tế",
      "nhom": "Phẫu thuật/Thủ thuật",
      "soTien": 0,
      "bhytTra": 0,
      "tuTra": 0,
      "trangThaiBHYT": "TRONG_DANH_MUC",
      "giaiThich": "Giải thích ngắn 1 câu theo Điều 21/23 Luật BHYT"
    }
  ],
  "phatHienCanDoiChieu": [
    "Điểm cần đối chiếu hoặc lưu ý 1",
    "Điểm cần đối chiếu hoặc lưu ý 2"
  ],
  "ketLuanDoiChieu": "Kết luận tổng quan 1-2 câu dễ hiểu cho người dân",
  "dieuLuatApDung": "Điều 21 & Điều 22 Luật BHYT (40/VBHN-VPQH)",
  "goiYTieuDeDon": "Đề nghị đối chiếu mức chi trả BHYT theo bảng kê viện phí...",
  "goiYNoiDungDon": "Nội dung trình bày ngắn gọn, nêu rõ tên bệnh viện, ngày khám, tổng chi phí, số tiền BHYT đã trả/tự trả và các khoản đề nghị cơ quan BHXH đối chiếu lại theo Điều 21 Luật BHYT."
}`;

    const gem = await callGeminiJSON({
        contents: [{
            role: 'user',
            parts: [
                { text: prompt },
                { inlineData: { mimeType: safeMime, data: base64Data } }
            ]
        }],
        temperature: 0.1,
        timeoutMs: 28000
    });

    const p = gem?.parsed || gem?.data;
    if (!p) {
        return { error: 'AI hiện đang bận hoặc không đọc được tệp này. Vui lòng thử lại sau vài giây hoặc chụp ảnh rõ nét hơn.' };
    }

    const cleanNum = (v) => {
        if (v === null || v === undefined || v === '') return 0;
        const n = Number(String(v).replace(/[^\d.-]/g, ''));
        return Number.isFinite(n) && n >= 0 ? Math.round(n) : 0;
    };

    const cacKhoanMuc = Array.isArray(p.cacKhoanMuc)
        ? p.cacKhoanMuc.slice(0, 15).map(m => ({
            tenMuc: lamSachChinhTaVanBanChinhSach(m?.tenMuc || 'Khoản mục chi phí'),
            nhom: lamSachChinhTaVanBanChinhSach(m?.nhom || 'Khác'),
            soTien: cleanNum(m?.soTien),
            bhytTra: cleanNum(m?.bhytTra),
            tuTra: cleanNum(m?.tuTra),
            trangThaiBHYT: ['TRONG_DANH_MUC', 'VUOT_TRAN_HOAC_NGOAI_DM', 'CAN_KIEM_TRA'].includes(m?.trangThaiBHYT)
                ? m.trangThaiBHYT
                : 'CAN_KIEM_TRA',
            giaiThich: lamSachChinhTaVanBanChinhSach(m?.giaiThich || '')
        }))
        : [];

    return {
        success: true,
        model: gem.model || 'gemini',
        ketQua: {
            laBangKeYTe: p.laBangKeYTe !== false,
            lyDoKhongHopLe: lamSachChinhTaVanBanChinhSach(p.lyDoKhongHopLe || ''),
            tenBenhVien: p.tenBenhVien ? lamSachChinhTaVanBanChinhSach(p.tenBenhVien) : null,
            chanDoan: p.chanDoan ? lamSachChinhTaVanBanChinhSach(p.chanDoan) : null,
            ngayKham: p.ngayKham ? lamSachChinhTaVanBanChinhSach(p.ngayKham) : null,
            tongChiPhi: cleanNum(p.tongChiPhi),
            quyBHYTDaTra: cleanNum(p.quyBHYTDaTra),
            nguoiBenhTuTra: cleanNum(p.nguoiBenhTuTra),
            tyLeApDungTrenBangKe: lamSachChinhTaVanBanChinhSach(p.tyLeApDungTrenBangKe || 'Chưa ghi rõ'),
            mucHuongTheCaNhan: mucThe,
            cacKhoanMuc,
            phatHienCanDoiChieu: Array.isArray(p.phatHienCanDoiChieu)
                ? p.phatHienCanDoiChieu.map(x => lamSachChinhTaVanBanChinhSach(x)).filter(Boolean).slice(0, 6)
                : [],
            ketLuanDoiChieu: lamSachChinhTaVanBanChinhSach(p.ketLuanDoiChieu || ''),
            dieuLuatApDung: lamSachChinhTaVanBanChinhSach(p.dieuLuatApDung || 'Điều 21 Luật BHYT (40/VBHN-VPQH)'),
            goiYTieuDeDon: lamSachChinhTaVanBanChinhSach(p.goiYTieuDeDon || ''),
            goiYNoiDungDon: lamSachChinhTaVanBanChinhSach(p.goiYNoiDungDon || '')
        }
    };
}

// =========================================================================
// ADMIN AI KNOWLEDGE EXPANDER: ĐỀ XUẤT BIẾN THỂ ĐA KHU VỰC & CÂU HỎI RẼ NHÁNH
// =========================================================================
async function deXuatBienTheVaReNhanhCauHoiAI({ cauHoi = '', dieuLuat = '', ketQua = '' } = {}) {
    const qRaw = String(cauHoi || '').trim();
    if (!qRaw) return { error: 'Vui lòng nhập câu hỏi gốc để AI đề xuất biến thể.' };
    const norm = normalizeText(qRaw);

    // Fallback thông minh theo ngữ cảnh nếu Gemini tạm bận hoặc chưa cấu hình API key
    const taoFallbackThongMinh = () => {
        const laTongQuat = /\b(tong quat|suc khoe dinh ky|kham suc khoe)\b/.test(norm);
        const laDungChung = /\b(dung chung|muon the|nguoi than|ca hai)\b/.test(norm);
        const laTraiTuyen = /\b(trai tuyen|khac quan|khac noi|khac tinh|thu duc|binh thanh|quan )\b/.test(norm);

        if (laTongQuat) {
            return {
                nguon: 'FALLBACK_CHUAN_BHYT',
                cauHoiChuanHoa: 'Khám sức khỏe tổng quát định kỳ khác nơi đăng ký BHYT ban đầu (tại TP. Thủ Đức, Quận 1, Quận 7, Gò Vấp hoặc khu vực bất kỳ) có được BHYT chi trả không?',
                tuKhoaMoRong: [
                    'khám tổng quát',
                    'khám sức khỏe định kỳ',
                    'khám tổng quát khác quận',
                    'khám tổng quát trái tuyến',
                    'khám sức khỏe không bệnh lý',
                    'tổng quát thủ đức bình thạnh quận 1 quận 7 gò vấp'
                ],
                dieuKhoanDeXuat: 'Khoản 1 Điều 23 Luật BHYT (40/VBHN-VPQH)',
                soTrangDeXuat: 18,
                noiDungChinhSachChuan: 'Khám sức khỏe định kỳ, khám tổng quát không nhằm mục đích điều trị bệnh lý KHÔNG thuộc phạm vi chi trả của Quỹ BHYT (0%), áp dụng thống nhất tại mọi quận/huyện và tỉnh thành trên toàn quốc dù đúng tuyến hay trái tuyến.\nLưu ý: Nếu người bệnh có triệu chứng đau bệnh cụ thể và bác sĩ chỉ định xét nghiệm, chụp chiếu để chẩn đoán bệnh lý thì phần khám chữa bệnh đó vẫn được hưởng BHYT theo Điều 21 và Điều 22.',
                bienTheKhuVucVaCachHoi: [
                    'Đăng ký BHYT ở Quận Bình Thạnh nhưng qua Quận 1 / Quận 7 / Gò Vấp khám sức khỏe tổng quát có được giảm tiền không?',
                    'Khám sức khỏe định kỳ tại bệnh viện tư nhân hoặc bệnh viện quận khác tỉnh có áp dụng BHYT không?',
                    'Đi xét nghiệm máu, siêu âm tổng quát kiểm tra sức khỏe khi không bị bệnh có được BHYT thanh toán không?'
                ],
                cauHoiReNhanh: [
                    {
                        tieuDeNhanh: 'Nhánh 1: Khám tổng quát nhưng phát hiện bệnh cần điều trị',
                        cauHoi: 'Đi khám tổng quát tự túc nhưng bác sĩ phát hiện bệnh cần kê thuốc hoặc nhập viện thì phần điều trị sau đó có được BHYT chi trả không?',
                        tuKhoa: 'khám tổng quát phát hiện bệnh, chuyển sang điều trị bhyt, phát hiện bệnh khi khám định kỳ',
                        dieuKhoan: 'Điều 21 & Điều 23 Luật BHYT (40/VBHN-VPQH)',
                        soTrang: 13,
                        noiDungChinhSach: 'Gói khám sức khỏe tổng quát ban đầu vẫn tự thanh toán 100% theo Điều 23. Tuy nhiên, khi bác sĩ chẩn đoán xác định có bệnh lý cần kê đơn thuốc hoặc điều trị, phần chi phí khám chữa bệnh lý phát sinh theo chỉ định bác sĩ sẽ được Quỹ BHYT chi trả theo Điều 21 và Điều 22.\nLưu ý: Cần xuất trình CCCD gắn chip hoặc VNeID mức 2 để bệnh viện tách hồ sơ điều trị bệnh lý theo diện BHYT.'
                    },
                    {
                        tieuDeNhanh: 'Nhánh 2: Khám có triệu chứng bệnh tại quận khác (Thủ Đức, Q1, Q7, Gò Vấp...)',
                        cauHoi: 'Đang đau bụng/mệt mỏi (có triệu chứng bệnh) đi khám tại Bệnh viện TP. Thủ Đức hoặc Quận khác khi thẻ ĐK ở Bình Thạnh thì hưởng bao nhiêu %?',
                        tuKhoa: 'khám có triệu chứng khác quận, đau bệnh khám thủ đức quận khác, thông tuyến cấp cơ bản',
                        dieuKhoan: 'Điều 22 Luật BHYT (40/VBHN-VPQH) & Luật 51/2024',
                        soTrang: 14,
                        noiDungChinhSach: 'Khi đi khám chữa bệnh có triệu chứng bệnh lý tại các cơ sở Cấp Ban đầu và Cấp Cơ bản (Bệnh viện TP. Thủ Đức, Bệnh viện Quận/Huyện trên toàn quốc), người có thẻ BHYT đăng ký ở Bình Thạnh hoặc bất kỳ quận/tỉnh nào đều được hưởng 100% mức hưởng thẻ (thông tuyến toàn quốc) cả ngoại trú và nội trú mà không cần giấy chuyển viện.\nLưu ý: Riêng nếu tự đi khám ngoại trú tại Cấp Chuyên sâu (Chợ Rẫy, ĐH Y Dược...) không có giấy chuyển tuyến thì ngoại trú BHYT trả 0%.'
                    },
                    {
                        tieuDeNhanh: 'Nhánh 3: So sánh đi khám tại Bệnh viện Tư nhân khác quận',
                        cauHoi: 'Thẻ BHYT đăng ký ở Bình Thạnh đi khám bệnh tại Bệnh viện Tư nhân ở Thủ Đức hoặc Quận khác có được hưởng BHYT không?',
                        tuKhoa: 'bệnh viện tư nhân khác quận, khám bệnh viện tư có bhyt, chênh lệch dịch vụ tư nhân',
                        dieuKhoan: 'Điều 22 Luật BHYT (40/VBHN-VPQH)',
                        soTrang: 14,
                        noiDungChinhSach: 'Nếu Bệnh viện Tư nhân có ký hợp đồng khám chữa bệnh BHYT và xếp Cấp Cơ bản (tương đương tuyến quận/huyện), người dân vẫn được hưởng trọn % mức thẻ trên khung giá BHYT Nhà nước không cần giấy chuyển viện.\nLưu ý: Người bệnh sẽ tự thanh toán thêm phần chênh lệch giá dịch vụ ngoài khung BHYT công lập do bệnh viện tư niêm yết.'
                    }
                ]
            };
        }

        if (laDungChung) {
            return {
                nguon: 'FALLBACK_CHUAN_BHYT',
                cauHoiChuanHoa: 'Thẻ BHYT của người thân (vợ/chồng/con/bố mẹ) có dùng chung hoặc mượn đi khám chữa bệnh được không?',
                tuKhoaMoRong: ['dùng chung thẻ bhyt', 'mượn thẻ bhyt người thân', 'áp dụng cho cả hai', 'chuyển nhượng thẻ bhyt', 'khám hộ bằng thẻ người khác'],
                dieuKhoanDeXuat: 'Khoản 1 Điều 20 & Điều 28 Luật BHYT (40/VBHN-VPQH)',
                soTrangDeXuat: 12,
                noiDungChinhSachChuan: 'KHÔNG — Thẻ bảo hiểm y tế gắn liền với nhân thân từng cá nhân, không được cho mượn, dùng chung hoặc chuyển nhượng cho người khác sử dụng dưới mọi hình thức.\nLưu ý: Mượn thẻ BHYT người khác đi khám bị từ chối thanh toán 100% và có thể bị xử phạt vi phạm hành chính theo Nghị định 117/2020/NĐ-CP.',
                bienTheKhuVucVaCachHoi: [
                    'Đưa người thân đi khám tại bất kỳ bệnh viện nào ở TP.HCM có áp dụng chung 1 thẻ BHYT cho cả hai người được không?',
                    'Con mượn thẻ BHYT của bố/mẹ hoặc vợ dùng thẻ của chồng đi khám có được giảm viện phí không?',
                    'Người thân chưa có thẻ BHYT có thể dùng tạm CCCD/VNeID gắn BHYT của mình không?'
                ],
                cauHoiReNhanh: [
                    {
                        tieuDeNhanh: 'Nhánh 1: Mua BHYT hộ gia đình cho người thân chưa có thẻ',
                        cauHoi: 'Người thân chưa có thẻ BHYT muốn mua mới theo hộ gia đình thì bao lâu mới dùng đi khám được?',
                        tuKhoa: 'mua mới bhyt cho người thân, bhyt hộ gia đình 30 ngày, mới mua bhyt khi nào dùng được',
                        dieuKhoan: 'Điều 16 Luật BHYT (40/VBHN-VPQH)',
                        soTrang: 10,
                        noiDungChinhSach: 'Người tham gia BHYT lần đầu (hoặc gián đoạn từ 3 tháng trở lên) thì thẻ BHYT có giá trị sử dụng sau 30 ngày kể từ ngày đóng tiền.\nLưu ý: Nếu mua cùng lúc nhiều người trong hộ gia đình sẽ được giảm trừ mức đóng từ thành viên thứ 2 trở đi.'
                    },
                    {
                        tieuDeNhanh: 'Nhánh 2: Đưa người thân đi cấp cứu khi chưa kịp mang thẻ',
                        cauHoi: 'Đưa người thân đi cấp cứu gấp nhưng quên mang thẻ BHYT / CCCD thì xử lý sao để vẫn được hưởng quyền lợi?',
                        tuKhoa: 'đưa người thân đi cấp cứu quên thẻ, cấp cứu mất ý thức, xuất trình trước khi ra viện',
                        dieuKhoan: 'Điều 28 & Điều 31 Luật BHYT (40/VBHN-VPQH)',
                        soTrang: 21,
                        noiDungChinhSach: 'Trường hợp cấp cứu được tiếp nhận tại mọi cơ sở y tế và hưởng đúng tuyến; người nhà chỉ cần xuất trình CCCD gắn chip hoặc ứng dụng VNeID/VssID của chính người bệnh trước khi kết thúc đợt điều trị.\nLưu ý: Nếu cấp cứu mất ý thức chưa kịp trình thẻ trước khi ra viện, giữ hóa đơn & giấy ra viện mộc đỏ để nộp hoàn tiền trực tiếp theo Điều 31.'
                    }
                ]
            };
        }

        return {
            nguon: 'FALLBACK_CHUAN_BHYT',
            cauHoiChuanHoa: `${qRaw} (áp dụng chung cho mọi quận/huyện TP.HCM & toàn quốc)`,
            tuKhoaMoRong: [
                qRaw.slice(0, 65),
                ...(laTraiTuyen ? ['khám khác quận', 'trái tuyến cấp cơ bản', 'thông tuyến toàn quốc', 'khám khác nơi đăng ký'] : ['quyền lợi bhyt', 'mức hưởng bhyt', 'điều kiện chi trả bhyt'])
            ],
            dieuKhoanDeXuat: (dieuLuat || 'Điều 21 & Điều 22 Luật BHYT (40/VBHN-VPQH)').slice(0, 100),
            soTrangDeXuat: 14,
            noiDungChinhSachChuan: `${ketQua || 'Áp dụng đối chiếu quyền lợi BHYT theo phạm vi chi trả (Điều 21), mức hưởng thông tuyến/trái tuyến (Điều 22) và các trường hợp loại trừ (Điều 23) Luật BHYT (40/VBHN-VPQH).'}\nLưu ý: Mức hưởng cụ thể phụ thuộc phân cấp cơ sở y tế (Cấp Ban đầu, Cấp Cơ bản, Cấp Chuyên sâu) và tình trạng khám ngoại trú hay nội trú.`,
            bienTheKhuVucVaCachHoi: [
                'Áp dụng tương tự khi người dân ở Quận 1, Quận 7, Quận Gò Vấp, Quận Bình Tân hoặc TP. Thủ Đức đi khám khác nơi ĐK ban đầu.',
                'Hỏi với cách diễn đạt ngắn hơn về mức % chi trả và điều kiện cần giấy chuyển viện.',
                'Hỏi trường hợp tạm trú, đi công tác hoặc sinh viên học xa tỉnh đăng ký thẻ ban đầu.'
            ],
            cauHoiReNhanh: [
                {
                    tieuDeNhanh: 'Nhánh 1: Khám tại Cấp Cơ bản vs Cấp Chuyên sâu ở khu vực khác',
                    cauHoi: 'Đi khám khác quận tại Bệnh viện Cấp Cơ bản so với Cấp Chuyên sâu (Chợ Rẫy, ĐH Y Dược) có khác nhau về mức hưởng không?',
                    tuKhoa: 'so sánh cấp cơ bản cấp chuyên sâu, khám khác quận bệnh viện tuyến trên, ngoại trú chuyên sâu',
                    dieuKhoan: 'Điều 22 Luật BHYT (40/VBHN-VPQH)',
                    soTrang: 14,
                    noiDungChinhSach: 'Tại Cấp Cơ bản (Bệnh viện Quận/Huyện cũ) toàn quốc: hưởng 100% mức thẻ cả ngoại trú và nội trú không cần giấy chuyển viện. Tại Cấp Chuyên sâu không có giấy chuyển tuyến: ngoại trú 0%, nội trú tuyến tỉnh 100% mức thẻ, nội trú tuyến Trung ương 40% mức thẻ.\nLưu ý: Riêng 62 bệnh hiếm/hiểm nghèo (TT 01/2025) hoặc Cấp cứu (Điều 28) được lên thẳng Cấp Chuyên sâu hưởng đủ % thẻ.'
                },
                {
                    tieuDeNhanh: 'Nhánh 2: Thủ tục đổi nơi đăng ký KCB ban đầu về gần nơi đang ở',
                    cauHoi: 'Muốn đổi nơi đăng ký khám chữa bệnh BHYT ban đầu sang bệnh viện gần nơi đang ở (Thủ Đức, Quận 7, Gò Vấp...) thì làm khi nào?',
                    tuKhoa: 'đổi nơi đăng ký kcb ban đầu, chuyển nơi đăng ký bhyt, 15 ngày đầu mỗi quý, mẫu tk1-ts',
                    dieuKhoan: 'Điều 26 Luật BHYT (40/VBHN-VPQH)',
                    soTrang: 19,
                    noiDungChinhSach: 'Người tham gia BHYT được đổi nơi đăng ký KCB ban đầu vào 15 ngày đầu của mỗi quý (tháng 1, 4, 7, 10 hằng năm) bằng Tờ khai Mẫu TK1-TS trực tuyến hoặc tại cơ quan BHXH.\nLưu ý: Cơ sở mới phải thuộc danh sách nhận đăng ký KCB BHYT ban đầu của địa phương.'
                }
            ]
        };
    };

    const prompt = `Bạn là chuyên gia dữ liệu tri thức BHYT Việt Nam (Văn bản hợp nhất 40/VBHN-VPQH, Luật 51/2024/QH15, Thông tư 01/2025/TT-BYT, Thông tư 22/2024/TT-BYT).
Quản trị viên (Admin) vừa chọn một câu hỏi từ log tra cứu thực tế của người dân để chuẩn hóa nạp vào kho CSDL PostgreSQL (VAN_BAN_LUAT_BHYT):
- Câu hỏi gốc của người dân: "${qRaw}"
- Điều luật log hiện ghi: "${dieuLuat || 'Chưa rõ'}"
- Tóm tắt kết quả log: "${ketQua || 'Chưa rõ'}"

NHIỆM VỤ CỦA BẠN:
1. Chuẩn hóa câu hỏi sao cho TỔNG QUÁT ĐA KHU VỰC (không bị đóng khung ở 1 quận duy nhất như chỉ Thủ Đức hay Bình Thạnh — phải mở rộng bao phủ cả Quận 1, Quận 7, Gò Vấp, Bình Tân, TP. Thủ Đức, hoặc tỉnh khác).
2. Sinh 5-7 cụm từ khóa nhận diện nhanh (tiếng Việt rõ ràng, không sai chính tả) để hệ thống khớp Tầng 1 siêu nhanh.
3. Sinh 3 biến thể câu hỏi ở các khu vực khác / cách diễn đạt khác mà người dân thường hỏi.
4. Sinh 3 CÂU HỎI RẼ NHÁNH thông minh phát sinh trực tiếp từ câu hỏi gốc (VD: nếu hỏi khám tổng quát khác quận -> rẽ nhánh sang: (1) khám có triệu chứng bệnh ở quận khác, (2) khám tổng quát phát hiện bệnh chuyển sang điều trị, (3) khám tại bệnh viện tư nhân khác quận / đổi nơi đăng ký ban đầu...).
5. Mọi nội dung chính sách phải chính xác theo 40/VBHN-VPQH, có dòng "Lưu ý: ..." ở cuối, viết hoàn toàn bằng tiếng Việt chuẩn (TUYỆT ĐỐI KHÔNG dùng từ nước ngoài).

Trả về DUY NHẤT JSON hợp lệ đúng cấu trúc:
{
  "cauHoiChuanHoa": "Câu hỏi tổng quát đa khu vực (<= 140 ký tự)",
  "tuKhoaMoRong": ["từ khóa 1", "từ khóa 2", "từ khóa 3", "từ khóa 4", "từ khóa 5"],
  "dieuKhoanDeXuat": "Tên điều khoản chuẩn (<= 90 ký tự, VD: Khoản 1 Điều 23 Luật BHYT (40/VBHN-VPQH))",
  "soTrangDeXuat": 18,
  "noiDungChinhSachChuan": "Nội dung chính sách chuẩn 2-4 dòng, dòng cuối bắt đầu bằng 'Lưu ý: '",
  "bienTheKhuVucVaCachHoi": ["Biến thể 1 ở quận/khu vực khác", "Biến thể 2", "Biến thể 3"],
  "cauHoiReNhanh": [
    {
      "tieuDeNhanh": "Nhánh 1: Tiêu đề ngắn",
      "cauHoi": "Câu hỏi rẽ nhánh cụ thể",
      "tuKhoa": "từ khóa 1, từ khóa 2, từ khóa 3",
      "dieuKhoan": "Điều ... Luật BHYT (40/VBHN-VPQH)",
      "soTrang": 14,
      "noiDungChinhSach": "Câu trả lời chuẩn theo luật...\nLưu ý: ..."
    }
  ]
}`;

    const gem = await callGeminiJSON({
        contents: [{ role: 'user', parts: [{ text: prompt }] }],
        temperature: 0.25,
        timeoutMs: 14000
    });

    const p = gem?.parsed || gem?.data;
    if (!p || !p.cauHoiChuanHoa) {
        return { success: true, ...taoFallbackThongMinh() };
    }

    const cleanBranches = Array.isArray(p.cauHoiReNhanh)
        ? p.cauHoiReNhanh.slice(0, 4).map((br, i) => ({
            tieuDeNhanh: lamSachChinhTaVanBanChinhSach(br?.tieuDeNhanh || `Nhánh ${i + 1}`),
            cauHoi: lamSachChinhTaVanBanChinhSach(br?.cauHoi || ''),
            tuKhoa: lamSachChinhTaVanBanChinhSach(br?.tuKhoa || ''),
            dieuKhoan: lamSachChinhTaVanBanChinhSach(br?.dieuKhoan || 'Điều 22 Luật BHYT (40/VBHN-VPQH)').slice(0, 100),
            soTrang: Number(br?.soTrang) || 14,
            noiDungChinhSach: lamSachChinhTaVanBanChinhSach(br?.noiDungChinhSach || '')
        })).filter(br => br.cauHoi && br.noiDungChinhSach)
        : [];

    return {
        success: true,
        nguon: 'GEMINI_AI',
        model: gem.model || 'gemini',
        cauHoiChuanHoa: lamSachChinhTaVanBanChinhSach(p.cauHoiChuanHoa),
        tuKhoaMoRong: Array.isArray(p.tuKhoaMoRong)
            ? p.tuKhoaMoRong.map(x => lamSachChinhTaVanBanChinhSach(x)).filter(Boolean).slice(0, 8)
            : [],
        dieuKhoanDeXuat: lamSachChinhTaVanBanChinhSach(p.dieuKhoanDeXuat || dieuLuat || 'Luật BHYT (40/VBHN-VPQH)').slice(0, 100),
        soTrangDeXuat: Number(p.soTrangDeXuat) || 14,
        noiDungChinhSachChuan: lamSachChinhTaVanBanChinhSach(p.noiDungChinhSachChuan || ''),
        bienTheKhuVucVaCachHoi: Array.isArray(p.bienTheKhuVucVaCachHoi)
            ? p.bienTheKhuVucVaCachHoi.map(x => lamSachChinhTaVanBanChinhSach(x)).filter(Boolean).slice(0, 4)
            : [],
        cauHoiReNhanh: cleanBranches
    };
}

router.phanTichBenhBangAI = phanTichBenhBangAI;
router.phanTichNhieuLuotKhamBangAI = phanTichNhieuLuotKhamBangAI;
router.giaiDapQuyDinhBHYTBangAI = giaiDapQuyDinhBHYTBangAI;
router.quetBangKeChiPhiBangAI = quetBangKeChiPhiBangAI;
router.deXuatBienTheVaReNhanhCauHoiAI = deXuatBienTheVaReNhanhCauHoiAI;
router.tinhDiemNguCanhCoBan = tinhDiemNguCanhCoBan;
router.danhGiaDoChinhXacNguCanhBangAI = danhGiaDoChinhXacNguCanhBangAI;
router.phanLoai6NhomAI = phanLoai6NhomAI;
router.phanLoai6NhomHybrid = phanLoai6NhomHybrid;
module.exports = router;
