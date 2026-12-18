let currentUser = JSON.parse(localStorage.getItem('user_is027')) || null;
let danhSachCanBo = [];
let chartTTInstance = null;
let chartLVInstance = null;

// State Mục 1 (Chỉ tra cứu - SELECT)
let muc1HoSo = null;
let muc1BenhList = [];
let muc1BVList = [];
let muc1SelectedBV = null;
let muc1SelectedCustomBV = null;
let muc1LastKetQua = [];
let muc1PreviewedHospitals = new Set();

// State Bản Đồ Leaflet + Danh Mục Tỉnh/Quận (Map API)
let leafletMap = null;
let leafletMarkersLayer = null;
let mapSearchHospitals = [];
let mapCurrentProvince = { code: 79, name: 'Thành phố Hồ Chí Minh' };
let mapCurrentDistricts = [];
let mapSelectedDistrictName = '';
let mapSuggestionsCache = [];
let mapUserGPS = null;
let diaGioiDebounceTimer = null;

// State Mục 2 (Phân loại AI 6 nhóm & Nộp phiếu)
const NHOM_QUYEN_LOI_6 = [
    {
        ten: 'Khiếu nại mức hưởng / Từ chối thanh toán BHYT',
        icon: '⚖️',
        moTa: 'Sai tỷ lệ %, sai đúng/trái tuyến hoặc bị từ chối chi trả BHYT.'
    },
    {
        ten: 'Đề nghị thanh toán trực tiếp chi phí BHYT (Hoàn tiền)',
        icon: '💰',
        moTa: 'Hoàn tiền theo 4 điều kiện luật định (cấp cứu, mua thuốc ngoài TT 22/2024, lỗi thẻ...).'
    },
    {
        ten: 'Yêu cầu thẩm định quyền lợi Phẫu thuật & Vật tư y tế',
        icon: '🔪',
        moTa: 'Thẩm định chi phí ca mổ, kỹ thuật cao & vật tư y tế tiêu hao.'
    },
    {
        ten: 'Đề nghị xác nhận quyền lợi Bệnh hiểm nghèo / 5 năm liên tục',
        icon: '🩺',
        moTa: 'Miễn cùng chi trả 5 năm liên tục (>6 tháng lương cơ sở) & bệnh hiếm lên thẳng tuyến trên.'
    },
    {
        ten: 'Kiến nghị, phản ánh chất lượng khám chữa bệnh BHYT',
        icon: '📝',
        moTa: 'Phản ánh quy trình tiếp đón, thời gian chờ hoặc chất lượng phục vụ KCB BHYT.'
    },
    {
        ten: 'Đề nghị gia hạn / Chuyển đổi thông tin thẻ BHYT',
        icon: '🪪',
        moTa: 'Gia hạn thẻ hết hạn, đổi nơi đăng ký KCB ban đầu, điều chỉnh thông tin thẻ.'
    }
];

let muc2SelectedIndex = -1;
let muc2IsAISelected = false;
let muc2LastAIData = null;

const formatVND = (n) => new Intl.NumberFormat('vi-VN', { style: 'currency', currency: 'VND' }).format(Number(n) || 0);

function escapeHTML(str) {
    return String(str || '')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#39;');
}

function normalizeClient(str) {
    return (str || '')
        .toLowerCase()
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .replace(/đ/g, 'd')
        .replace(/\([^)]*\)/g, ' ')
        .replace(/[^a-z0-9\s]/g, ' ')
        .replace(/\s+/g, ' ')
        .trim();
}

// === BỘ ĐIỀU KHIỂN POPUP (MODAL) DÙNG CHUNG ===
const ALL_MODALS = [
    'modalGuiDon', 'modalChatbox', 'modalLuatBHYT', 'modalBieuDo',
    'modalPhanHoi', 'modalBoSungHoSo', 'modalKiemDuyetAI', 'modalChiTietDon',
    'modalAdminBV', 'modalAdminBenh', 'modalAdminLuat',
    'modalAdminTaiKhoanTN', 'modalAdminRollback',
    'modalHoSoCaNhan', 'modalChiTietLichSuKham', 'modalBanDoBV'
];

function openModal(id) {
    document.getElementById(id)?.classList.remove('hidden');
}

function closeModal(id) {
    document.getElementById(id)?.classList.add('hidden');
}

function closeOnBackdrop(event, id) {
    if (event.target.id === id) closeModal(id);
}

document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') ALL_MODALS.forEach(closeModal);
});

// === ĐĂNG NHẬP / ĐĂNG KÝ / PHÂN QUYỀN ===
function toggleAuthMode(mode) {
    document.getElementById('formLogin').classList.toggle('hidden', mode !== 'LOGIN');
    document.getElementById('formRegister').classList.toggle('hidden', mode !== 'REGISTER');
    document.getElementById('btnModeLogin').className = mode === 'LOGIN' ? 'flex-1 py-2 border-b-2 border-teal-700 text-teal-800' : 'flex-1 py-2 text-slate-400';
    document.getElementById('btnModeRegister').className = mode === 'REGISTER' ? 'flex-1 py-2 border-b-2 border-teal-700 text-teal-800' : 'flex-1 py-2 text-slate-400';
}

async function xuLyDangNhap(e) {
    e.preventDefault();
    const res = await fetch('/api/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
            tenDangNhap: document.getElementById('loginUser').value,
            matKhau: document.getElementById('loginPass').value
        })
    });
    const data = await res.json();
    if (!data.success) return alert(data.message);

    currentUser = data.user;
    localStorage.setItem('user_is027', JSON.stringify(currentUser));
    apDungPhanQuyen();
}

async function xuLyDangKy(e) {
    e.preventDefault();
    const res = await fetch('/api/register', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
            hoTen: document.getElementById('regName').value,
            maDinhDanh: document.getElementById('regCCCD').value,
            tenDangNhap: document.getElementById('regUser').value,
            matKhau: document.getElementById('regPass').value,
            noiDangKyKcb: document.getElementById('regNoiDK').value,
            maQuyenLoi: document.getElementById('regMaQuyenLoi').value,
            diaChi: document.getElementById('regDiaChi').value,
            du5NamLienTuc: document.getElementById('reg5Nam').checked
        })
    });
    const data = await res.json();
    alert(data.message);
    if (data.success) toggleAuthMode('LOGIN');
}

function dangXuat() {
    localStorage.removeItem('user_is027');
    location.reload();
}

function apDungPhanQuyen() {
    if (!currentUser) {
        openModal('authOverlay');
        return;
    }
    closeModal('authOverlay');
    document.getElementById('userGreeting').innerText = `${currentUser.ho_ten} (${currentUser.vai_tro})`;

    const role = currentUser.vai_tro;
    document.getElementById('tab-TRA_CUU').classList.toggle('hidden', role !== 'NGUOI_DAN');
    document.getElementById('tab-BOI_THUONG').classList.toggle('hidden', role !== 'NGUOI_DAN');
    // Tách biệt hoàn toàn vai trò: ADMIN chỉ vào Quản trị (CRUD, Tạo TK Tiếp nhận, Rollback), KHÔNG hiện tab Cán Bộ
    document.getElementById('tab-CAN_BO').classList.toggle('hidden', role !== 'TIEP_NHAN' && role !== 'CAN_BO');
    document.getElementById('tab-ADMIN').classList.toggle('hidden', role !== 'ADMIN');
    document.getElementById('floatingChatBtn').classList.toggle('hidden', role !== 'NGUOI_DAN');
    document.getElementById('btnHeaderHoSo')?.classList.toggle('hidden', role !== 'NGUOI_DAN');

    render6NhomGrid();

    if (role === 'NGUOI_DAN') {
        const cccd = currentUser.ma_lien_ket || '079203001234';
        document.getElementById('badgeCCCD').innerText = `CCCD: ${cccd}`;
        document.getElementById('formCCCD').value = cccd;
        document.getElementById('formHoTen').value = currentUser.ho_ten;
        switchTab('TRA_CUU');
    } else if (role === 'ADMIN') {
        switchTab('ADMIN');
    } else {
        document.getElementById('roleBadge').innerText = 'Quyền: Bộ phận tiếp nhận (Kiểm duyệt AI, Phân công, Yêu cầu bổ sung HS, Phản hồi & Biểu đồ)';
        switchTab('CAN_BO');
    }
}

function switchTab(tab) {
    // Chặn tuyệt đối ADMIN mở tab Cán bộ tiếp nhận
    if (currentUser?.vai_tro === 'ADMIN' && tab !== 'ADMIN') {
        tab = 'ADMIN';
    }
    ['TRA_CUU', 'BOI_THUONG', 'CAN_BO', 'ADMIN'].forEach(t => {
        document.getElementById(`view-${t}`).classList.add('hidden');
        const btn = document.getElementById(`tab-${t}`);
        btn.classList.remove('bg-white', 'text-sky-800', 'font-bold', 'shadow-xs', 'bg-amber-400', 'text-slate-900');
        btn.classList.add('text-sky-100', 'hover:bg-white/15', 'font-medium');
    });

    document.getElementById(`view-${tab}`).classList.remove('hidden');
    const activeBtn = document.getElementById(`tab-${tab}`);
    activeBtn.classList.remove('text-sky-100', 'hover:bg-white/15', 'font-medium', 'text-teal-100', 'hover:text-white');
    activeBtn.classList.add('bg-white', 'text-sky-800', 'font-bold', 'shadow-xs');

    if (tab === 'TRA_CUU') khoiTaoMuc1();
    else if (tab === 'BOI_THUONG') loadDonThu();
    else if (tab === 'ADMIN') loadAdminData();
    else loadDonThu();
}

// === WEB SPEECH API (vi-VN) DÙNG CHUNG ===
function batGiongNoi(inputId, btnId, onComplete) {
    const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!SpeechRecognition) return alert('Hãy mở bằng Google Chrome hoặc Microsoft Edge để sử dụng nhận diện giọng nói vi-VN!');

    const recognition = new SpeechRecognition();
    recognition.lang = 'vi-VN';
    recognition.interimResults = false;
    const btn = document.getElementById(btnId);
    const textGoc = btn.innerHTML;

    recognition.onstart = () => {
        btn.innerHTML = '🔴 Đang nghe...';
        btn.classList.add('animate-pulse');
    };
    recognition.onresult = (e) => {
        const transcript = e.results[0][0].transcript;
        document.getElementById(inputId).value = transcript;
        if (typeof onComplete === 'function') onComplete();
    };
    recognition.onerror = (e) => alert('Lỗi Micro: ' + e.error);
    recognition.onend = () => {
        btn.innerHTML = textGoc;
        btn.classList.remove('animate-pulse');
    };
    recognition.start();
}

// ==========================================================
// THÔNG TIN CÁ NHÂN & THẺ BHYT KIỂU APP VssID (POPUP 12)
// ==========================================================
function formatDateVN(d) {
    if (!d) return '';
    const dt = new Date(d);
    if (Number.isNaN(dt.getTime())) return String(d);
    return dt.toLocaleDateString('vi-VN');
}

function toInputDate(d) {
    if (!d) return '';
    const dt = new Date(d);
    if (Number.isNaN(dt.getTime())) return '';
    return dt.toISOString().slice(0, 10);
}

function chuanHoaTenChoGoogleMapsClient(rawName = '') {
    return String(rawName || '')
        .replace(/\(\s*(?:đúng tuyến|trái tuyến|tuyến\s+[^)]*|quận\s*(?:2|9|thủ\s*đức)\s*cũ)\s*\)/gi, '')
        .replace(/\s+/g, ' ')
        .trim();
}

function chuanHoaDiaChiGoogleMapsClient(rawAddr = '', khuVuc = '') {
    let addr = String(rawAddr || '')
        .replace(/([a-zà-ỹ0-9])(Phường|Quận|Huyện|Thành phố|TP\.?\s*Hồ Chí Minh)/g, '$1, $2')
        .replace(/\([^)]*\)/g, ' ')
        .replace(/\b(?:tòa\s+nhà\s+[^,]+|lô\s+[a-z0-9-]+|khu\s+phố\s+[a-z0-9à-ỹ\s]+|kp\.?\s*[a-z0-9]+)\b,?/gi, ' ')
        .replace(/\bTP\.?\s*HCM\b/gi, 'Thành phố Hồ Chí Minh')
        .replace(/\bTP\.?\s*Hồ Chí Minh\b/gi, 'Thành phố Hồ Chí Minh')
        .replace(/\s*,\s*,+/g, ', ')
        .replace(/^,\s*|\s*,$/g, '')
        .replace(/\s+/g, ' ')
        .trim();
    if (!addr && khuVuc) addr = khuVuc;
    if (addr && !/hồ\s*chí\s*minh|tphcm/i.test(addr)) {
        addr = `${addr}, Thành phố Hồ Chí Minh`;
    }
    return addr;
}

function tinhKhoangCachKmClient(lat1, lon1, lat2, lon2) {
    const a1 = Number(lat1), o1 = Number(lon1), a2 = Number(lat2), o2 = Number(lon2);
    if (![a1, o1, a2, o2].every(Number.isFinite)) return null;
    const toRad = (v) => (v * Math.PI) / 180;
    const dLat = toRad(a2 - a1);
    const dLon = toRad(o2 - o1);
    const x = Math.sin(dLat / 2) ** 2 + Math.cos(toRad(a1)) * Math.cos(toRad(a2)) * Math.sin(dLon / 2) ** 2;
    return Number((6371 * 2 * Math.atan2(Math.sqrt(x), Math.sqrt(1 - x))).toFixed(1));
}

function taoLinkGoogleMapsClient(bv) {
    if (!bv) return 'https://www.google.com/maps';
    const hasOrigin = Boolean(mapUserGPS && Number.isFinite(Number(mapUserGPS.lat)) && Number.isFinite(Number(mapUserGPS.lon)));
    const origin = hasOrigin ? `&origin=${Number(mapUserGPS.lat)},${Number(mapUserGPS.lon)}` : '';

    // ƯU TIÊN TÌM THEO TÊN CHÍNH THỨC CỦA BỆNH VIỆN / CƠ SỞ Y TẾ (+ Quận/TP.HCM) để Google Maps khóa thẳng vào POI chính thức,
    // không phụ thuộc vào số nhà / tên đường dễ sai lệch ở dữ liệu hành chính cũ!
    const tenSach = chuanHoaTenChoGoogleMapsClient(bv.ten_benh_vien || bv.tenBenhVien || '');
    const khuVuc = String(bv.khu_vuc || bv.khuVuc || '').trim();
    const isGenericNoBrand = !tenSach
        || /^phòng\s+khám\s*(?:đa\s+khoa)?$/i.test(tenSach)
        || /thuộc\s+chi\s+nhánh|vệ\s+tinh|điều\s+trị\s+hiv/i.test(tenSach);

    let placeQuery = '';
    if (!isGenericNoBrand) {
        const parts = [tenSach];
        const normTen = normalizeClient(tenSach);
        const normKV = normalizeClient(khuVuc);
        const normKVCore = normKV.replace(/^(?:quan|huyen|thanh pho|tp\.?)\s+/, '');
        // Chỉ gắn thêm Quận/Huyện nếu tên cơ sở chưa chứa sẵn tên quận đó (tránh lặp "Bệnh viện Quận 4, Quận 4")
        if (khuVuc && !normKV.includes('ho chi minh') && !normTen.includes(normKV) && (!normKVCore || normKVCore.length < 3 || !normTen.includes(normKVCore))) {
            parts.push(khuVuc);
        }
        if (!normTen.includes('ho chi minh') && !normTen.includes('tp hcm') && !normTen.includes('tphcm')) {
            parts.push('TP. Hồ Chí Minh');
        }
        placeQuery = parts.join(', ');
    } else {
        // Chỉ dùng địa chỉ số nhà khi cơ sở không có tên riêng rõ ràng (VD: phòng khám chi nhánh không tên)
        placeQuery = chuanHoaDiaChiGoogleMapsClient(bv.dia_chi || bv.diaChi || '', khuVuc);
    }

    if (!placeQuery && Number.isFinite(Number(bv.vi_do)) && Number.isFinite(Number(bv.kinh_do))) {
        const coord = `${Number(bv.vi_do)},${Number(bv.kinh_do)}`;
        return hasOrigin
            ? `https://www.google.com/maps/dir/?api=1${origin}&destination=${coord}&travelmode=driving`
            : `https://www.google.com/maps/search/?api=1&query=${coord}`;
    }

    const encoded = encodeURIComponent(placeQuery || 'Bệnh viện TP. Hồ Chí Minh');
    return hasOrigin
        ? `https://www.google.com/maps/dir/?api=1${origin}&destination=${encoded}&travelmode=driving`
        : `https://www.google.com/maps/search/?api=1&query=${encoded}`;
}

function renderTheVssID(nguoiDan, hoSo, quyenLoiVssID) {
    const cccd = currentUser?.ma_lien_ket || nguoiDan?.ma_dinh_danh || '';
    const hoTen = nguoiDan?.ho_va_ten || currentUser?.ho_ten || 'Công dân';
    const ql = quyenLoiVssID || {};
    const maQL = ql.maQuyenLoi || hoSo?.ma_quyen_loi || '4';
    const muc = ql.mucHuongCoBan || hoSo?.muc_huong_co_ban || 80;

    document.getElementById('vssid_badgeMuc').innerText = `MÃ ${maQL} • ${muc}%`;
    document.getElementById('vssid_maQLPill').innerText = `Mã ${maQL} (${muc}%)`;
    document.getElementById('vssid_soThe').innerText = hoSo?.ma_the_bhyt || 'Chưa khởi tạo thẻ';
    document.getElementById('vssid_hoTen').innerText = hoTen;
    document.getElementById('vssid_cccd').innerText = cccd;
    document.getElementById('vssid_noiDK').innerText = hoSo?.noi_dang_ky_kcb || 'Chưa đăng ký';
    document.getElementById('vssid_hanSD').innerText = `${formatDateVN(hoSo?.han_su_dung_tu) || '01/01/2026'} - ${formatDateVN(hoSo?.han_su_dung_den) || '31/12/2026'}`;
    document.getElementById('vssid_5nam').innerText = hoSo?.du_5_nam_lien_tuc
        ? `Đã đủ 5 năm${hoSo.ngay_du_5_nam ? ' (từ ' + formatDateVN(hoSo.ngay_du_5_nam) + ')' : ''}`
        : 'Chưa đủ 5 năm liên tục';

    const setText = (id, val) => {
        const el = document.getElementById(id);
        if (el) el.innerText = val;
    };
    setText('vssid_tuoi', nguoiDan?.tuoi ? `${nguoiDan.tuoi} tuổi` : 'Chưa cập nhật');
    setText('vssid_gioiTinh', nguoiDan?.gioi_tinh || 'Chưa cập nhật');
    setText('vssid_sdt', nguoiDan?.sdt || 'Chưa cập nhật');
    setText('vssid_diaChi', hoSo?.khu_vuc_sinh_song || nguoiDan?.dia_chi || 'Chưa cập nhật');

    document.getElementById('vssid_moTaDoiTuong').innerText = ql.moTaDoiTuong || `Mức hưởng cơ bản ${muc}%`;
    document.getElementById('vssid_listQuyenLoi').innerHTML = (ql.danhSachQuyenLoi || []).map(item => `
        <div class="bg-slate-50/70 p-2.5 rounded-lg border border-slate-200 space-y-0.5">
            <div class="flex justify-between items-center gap-2">
                <strong class="text-slate-900 text-[11px]">${escapeHTML(item.nhom)}</strong>
                <span class="px-2 py-0.5 rounded bg-slate-900 text-white font-bold text-[10px] shrink-0">${escapeHTML(item.tyLe)}</span>
            </div>
            <p class="text-[11px] text-slate-600 leading-relaxed">${escapeHTML(item.chiTiet)}</p>
        </div>
    `).join('');
}

let vssidLichSuKhamCache = [];

function chuyenTabHoSoVssID(tab = 'LICH_SU') {
    const isLichSu = tab === 'LICH_SU';
    document.getElementById('vssidPanelLichSu')?.classList.toggle('hidden', !isLichSu);
    document.getElementById('vssidPanelQuyenLoi')?.classList.toggle('hidden', isLichSu);

    const btnLS = document.getElementById('btnVssidTabLichSu');
    const btnQL = document.getElementById('btnVssidTabQuyenLoi');
    if (btnLS) {
        btnLS.className = isLichSu
            ? 'py-1.5 px-2.5 rounded-lg text-xs font-bold bg-slate-900 text-white transition-colors'
            : 'py-1.5 px-2.5 rounded-lg text-xs font-semibold text-slate-700 hover:bg-white transition-colors';
    }
    if (btnQL) {
        btnQL.className = !isLichSu
            ? 'py-1.5 px-2.5 rounded-lg text-xs font-bold bg-slate-900 text-white transition-colors'
            : 'py-1.5 px-2.5 rounded-lg text-xs font-semibold text-slate-700 hover:bg-white transition-colors';
    }
}

function renderLichSuKhamVssID(list = [], tongCungChiTraNamNay = 0, mocMienCungChiTra = 14040000) {
    vssidLichSuKhamCache = Array.isArray(list) ? list : [];

    const countEl = document.getElementById('vssid_countLichSu');
    if (countEl) countEl.innerText = `(${vssidLichSuKhamCache.length})`;

    const tongEl = document.getElementById('vssid_tongCungChiTra');
    if (tongEl) tongEl.innerText = formatVND(tongCungChiTraNamNay);

    const mocEl = document.getElementById('vssid_moc5NamHint');
    if (mocEl) {
        const daVuot = tongCungChiTraNamNay >= mocMienCungChiTra;
        mocEl.innerHTML = daVuot
            ? `<strong class="text-emerald-800">Đã đạt mốc miễn cùng chi trả 100%</strong>`
            : `Mốc miễn cùng chi trả (5 năm): <strong class="text-slate-700">${formatVND(mocMienCungChiTra)}</strong>`;
    }

    const container = document.getElementById('vssid_listLichSuKham');
    if (!container) return;

    if (vssidLichSuKhamCache.length === 0) {
        container.innerHTML = `<div class="text-center text-slate-500 py-8 border border-dashed border-slate-200 rounded-xl">Chưa có dữ liệu lịch sử khám chữa bệnh BHYT cho tài khoản này.</div>`;
        return;
    }

    container.innerHTML = vssidLichSuKhamCache.map((item, idx) => {
        const ngayVao = formatDateVN(item.ngay_vao);
        const ngayRa = item.ngay_ra && formatDateVN(item.ngay_ra) !== ngayVao ? ` – ${formatDateVN(item.ngay_ra)}` : '';
        const tuTra = (Number(item.benh_nhan_cung_chi_tra) || 0) + (Number(item.chi_phi_ngoai_danh_muc) || 0);
        const isDungTuyen = normalizeClient(item.hinh_thuc_tuyen).includes('dung tuyen');

        return `
            <div onclick="moChiTietLichSuKham(${idx})"
                class="cursor-pointer bg-white hover:bg-slate-50 border border-slate-200 hover:border-slate-400 rounded-xl p-3 flex items-center justify-between gap-3 transition-colors">
                <div class="min-w-0 space-y-1">
                    <div class="flex flex-wrap items-center gap-1.5">
                        <strong class="text-slate-950 text-xs">${escapeHTML(item.ten_benh_chinh)}</strong>
                        ${item.ma_icd10 ? `<span class="text-[10px] font-mono text-slate-500 bg-slate-100 px-1.5 py-0.5 rounded">${escapeHTML(item.ma_icd10)}</span>` : ''}
                    </div>
                    <div class="text-[11px] text-slate-600">
                        <strong class="text-slate-800">${escapeHTML(ngayVao)}${escapeHTML(ngayRa)}</strong>
                        <span> • ${escapeHTML(item.ten_co_so_kcb)}</span>
                    </div>
                    <div class="flex flex-wrap items-center gap-2 text-[11px] text-slate-500">
                        <span>${escapeHTML(item.loai_hinh || 'Khám ngoại trú')}</span>
                        <span>•</span>
                        <span class="${isDungTuyen ? 'text-emerald-800 font-semibold' : 'text-slate-700 font-medium'}">
                            BHYT trả ${Number(item.ty_le_huong_bhyt) || 0}%
                        </span>
                        <span>•</span>
                        <span>Tự trả: <strong class="text-slate-900">${formatVND(tuTra)}</strong></span>
                    </div>
                </div>
                <button type="button" onclick="event.stopPropagation(); moChiTietLichSuKham(${idx})"
                    title="Xem chi tiết quyền lợi, thuốc & chi phí đợt khám này"
                    class="w-9 h-9 rounded-xl bg-slate-100 hover:bg-slate-900 text-slate-800 hover:text-white border border-slate-200 flex items-center justify-center shrink-0 transition-colors"
                    aria-label="Xem chi tiết đợt khám">
                    <svg xmlns="http://www.w3.org/2000/svg" class="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" stroke-width="2">
                        <path stroke-linecap="round" stroke-linejoin="round" d="M2.458 12C3.732 7.943 7.523 5 12 5c4.478 0 8.268 2.943 9.542 7-1.274 4.057-5.064 7-9.542 7-4.477 0-8.268-2.943-9.542-7z" />
                        <circle cx="12" cy="12" r="3" />
                    </svg>
                </button>
            </div>
        `;
    }).join('');
}

function chuyenTabChiTietKCB(tab) {
    const isThuoc = tab === 'THUOC';
    document.getElementById('kcbPanelThuoc')?.classList.toggle('hidden', !isThuoc);
    document.getElementById('kcbPanelDichVu')?.classList.toggle('hidden', isThuoc);

    const bT = document.getElementById('kcbTabThuoc');
    const bD = document.getElementById('kcbTabDichVu');
    if (bT) bT.className = isThuoc ? 'py-1.5 px-3 rounded-lg text-xs font-bold bg-slate-900 text-white' : 'py-1.5 px-3 rounded-lg text-xs font-semibold text-slate-700 hover:bg-white';
    if (bD) bD.className = !isThuoc ? 'py-1.5 px-3 rounded-lg text-xs font-bold bg-slate-900 text-white' : 'py-1.5 px-3 rounded-lg text-xs font-semibold text-slate-700 hover:bg-white';
}

function moChiTietLichSuKham(idx) {
    const item = vssidLichSuKhamCache[idx];
    if (!item) return;

    const ngayVao = formatDateVN(item.ngay_vao);
    const ngayRa = formatDateVN(item.ngay_ra || item.ngay_vao);
    const tongCP = Number(item.tong_chi_phi) || 0;
    const quyTra = Number(item.quy_bhyt_tra) || 0;
    const cungChiTra = Number(item.benh_nhan_cung_chi_tra) || 0;
    const ngoaiDM = Number(item.chi_phi_ngoai_danh_muc) || 0;
    const tongTuTra = cungChiTra + ngoaiDM;
    const thuocList = Array.isArray(item.danh_sach_thuoc) ? item.danh_sach_thuoc : [];
    const dvList = Array.isArray(item.danh_sach_dich_vu) ? item.danh_sach_dich_vu : [];

    document.getElementById('kcb_modalTitle').innerText = `Chi Tiết Đợt Khám — ${item.ma_luot_kham || ''}`;
    document.getElementById('kcb_modalSub').innerText = `${item.ten_co_so_kcb} • ${ngayVao}${ngayRa !== ngayVao ? ' đến ' + ngayRa : ''}`;

    document.getElementById('kcb_modalBody').innerHTML = `
        <!-- 1. Thông tin hành chính & chẩn đoán -->
        <div class="bg-white border border-slate-200 rounded-xl p-4 space-y-2">
            <div class="flex flex-wrap justify-between items-start gap-2 border-b border-slate-100 pb-2">
                <div>
                    <div class="text-sm font-bold text-slate-950">${escapeHTML(item.ten_benh_chinh)}</div>
                    <div class="text-[11px] text-slate-600 mt-0.5">
                        Mã bệnh ICD-10: <strong class="font-mono text-slate-900">${escapeHTML(item.ma_icd10 || '---')}</strong>
                        ${item.benh_kem_theo && item.benh_kem_theo !== 'Không có' ? ` • Bệnh kèm theo: <span class="text-slate-800">${escapeHTML(item.benh_kem_theo)}</span>` : ''}
                    </div>
                </div>
                <span class="px-2.5 py-1 rounded-full bg-slate-100 text-slate-900 border border-slate-200 font-bold text-[11px]">
                    ${escapeHTML(item.loai_hinh || 'Khám ngoại trú')}
                </span>
            </div>
            <div class="grid grid-cols-1 sm:grid-cols-2 gap-y-1.5 gap-x-4 text-slate-600 pt-1">
                <div>Cơ sở KCB: <strong class="text-slate-950">${escapeHTML(item.ten_co_so_kcb)}</strong></div>
                <div>Thời gian: <strong class="text-slate-950">${escapeHTML(ngayVao)} – ${escapeHTML(ngayRa)}</strong> (${Number(item.so_ngay_dieu_tri) || 1} ngày)</div>
                <div>Kết quả điều trị: <strong class="text-slate-900">${escapeHTML(item.ket_qua_dieu_tri || 'Ổn định')}</strong></div>
                <div>Tình trạng ra viện: <strong class="text-slate-900">${escapeHTML(item.tinh_trang_ra_vien || 'Ra viện')}</strong></div>
                <div class="sm:col-span-2">Bác sĩ điều trị: <strong class="text-slate-900">${escapeHTML(item.bac_si_dieu_tri || 'Chưa cập nhật')}</strong></div>
            </div>
        </div>

        <!-- 2. Quyền lợi BHYT & Bảng kê chi phí đợt khám -->
        <div class="bg-white border border-slate-200 rounded-xl p-4 space-y-3">
            <div class="flex flex-wrap justify-between items-center gap-2 border-b border-slate-100 pb-2">
                <span class="font-bold text-slate-950 uppercase text-xs">Chi tiết quyền lợi BHYT & Chi phí</span>
                <span class="px-2.5 py-0.5 rounded-full bg-emerald-50 text-emerald-800 border border-emerald-200 font-bold text-[11px]">
                    ${escapeHTML(item.hinh_thuc_tuyen || 'Đúng tuyến')} • Hưởng ${Number(item.ty_le_huong_bhyt) || 0}%
                </span>
            </div>

            <div class="grid grid-cols-2 sm:grid-cols-4 gap-2 text-center">
                <div class="bg-slate-50 border border-slate-200 rounded-lg p-2.5">
                    <div class="text-[10px] text-slate-500 uppercase">Tổng chi phí</div>
                    <div class="font-bold text-slate-950 text-xs mt-0.5">${formatVND(tongCP)}</div>
                </div>
                <div class="bg-slate-50 border border-slate-200 rounded-lg p-2.5">
                    <div class="text-[10px] text-slate-600 uppercase">Quỹ BHYT trả</div>
                    <div class="font-bold text-emerald-800 text-xs mt-0.5">${formatVND(quyTra)}</div>
                </div>
                <div class="bg-slate-50 border border-slate-200 rounded-lg p-2.5">
                    <div class="text-[10px] text-slate-600 uppercase">Cùng chi trả BHYT</div>
                    <div class="font-bold text-slate-950 text-xs mt-0.5">${formatVND(cungChiTra)}</div>
                </div>
                <div class="bg-slate-50 border border-slate-200 rounded-lg p-2.5">
                    <div class="text-[10px] text-slate-500 uppercase">Ngoài danh mục</div>
                    <div class="font-bold text-slate-900 text-xs mt-0.5">${formatVND(ngoaiDM)}</div>
                </div>
            </div>

            <div class="flex justify-between items-center bg-slate-900 text-white rounded-lg px-3.5 py-2.5">
                <span class="text-xs">Tổng số tiền người bệnh đã tự thanh toán:</span>
                <strong class="text-sm">${formatVND(tongTuTra)}</strong>
            </div>

            ${item.ghi_chu_quyen_loi ? `
                <div class="text-[11px] text-slate-700 bg-slate-50 border-l-4 border-slate-900 px-3 py-2 rounded-r-lg">
                    <strong class="text-slate-950">Căn cứ quyền lợi áp dụng:</strong> ${escapeHTML(item.ghi_chu_quyen_loi)}
                </div>
            ` : ''}
        </div>

        <!-- 3. Thuốc đã cấp & Xét nghiệm / Thủ thuật (Chuẩn VssID) -->
        <div class="bg-white border border-slate-200 rounded-xl p-4 space-y-3">
            <div class="grid grid-cols-2 gap-1.5 bg-slate-100 p-1 rounded-xl">
                <button type="button" id="kcbTabThuoc" onclick="chuyenTabChiTietKCB('THUOC')"
                    class="py-1.5 px-3 rounded-lg text-xs font-bold bg-slate-900 text-white">
                    Thuốc đã cấp (${thuocList.length})
                </button>
                <button type="button" id="kcbTabDichVu" onclick="chuyenTabChiTietKCB('DICH_VU')"
                    class="py-1.5 px-3 rounded-lg text-xs font-semibold text-slate-700 hover:bg-white">
                    Xét nghiệm & Thủ thuật (${dvList.length})
                </button>
            </div>

            <div id="kcbPanelThuoc" class="space-y-1.5">
                ${thuocList.length > 0 ? thuocList.map((t, i) => `
                    <div class="p-2.5 rounded-lg border border-slate-200 bg-slate-50/60 flex justify-between items-start gap-2">
                        <div>
                            <div class="font-bold text-slate-950">${i + 1}. ${escapeHTML(t.ten)} <span class="font-normal text-slate-600">(${escapeHTML(t.so_luong || '')})</span></div>
                            ${t.cach_dung ? `<div class="text-[11px] text-slate-600 mt-0.5">Cách dùng: ${escapeHTML(t.cach_dung)}</div>` : ''}
                            <div class="text-[10px] text-slate-500 mt-0.5">${escapeHTML(t.pham_vi || 'Trong danh mục BHYT')}</div>
                        </div>
                        <strong class="text-slate-950 shrink-0">${formatVND(t.thanh_tien)}</strong>
                    </div>
                `).join('') : '<p class="text-slate-500 text-center py-3">Không có thuốc cấp phát trong đợt khám này.</p>'}
            </div>

            <div id="kcbPanelDichVu" class="hidden space-y-1.5">
                ${dvList.length > 0 ? dvList.map((d, i) => `
                    <div class="p-2.5 rounded-lg border border-slate-200 bg-slate-50/60 flex justify-between items-start gap-2">
                        <div>
                            <div class="font-bold text-slate-950">${i + 1}. ${escapeHTML(d.ten)} ${d.so_luong ? `<span class="font-normal text-slate-600">(SL: ${escapeHTML(d.so_luong)})</span>` : ''}</div>
                            <div class="text-[10px] text-slate-500 mt-0.5">${escapeHTML(d.pham_vi || 'Trong danh mục BHYT')}</div>
                        </div>
                        <strong class="text-slate-950 shrink-0">${formatVND(d.thanh_tien)}</strong>
                    </div>
                `).join('') : '<p class="text-slate-500 text-center py-3">Không có dịch vụ kỹ thuật / xét nghiệm ghi nhận.</p>'}
            </div>
        </div>

        <!-- 4. Lời dặn bác sĩ & Hành động nhanh -->
        ${item.loi_dan_bac_si ? `
            <div class="bg-white border border-slate-200 rounded-xl p-3.5 text-slate-700">
                <strong class="text-slate-950 block mb-1">Lời dặn của bác sĩ:</strong>
                <p class="leading-relaxed">${escapeHTML(item.loi_dan_bac_si)}</p>
            </div>
        ` : ''}

        <div class="flex flex-wrap justify-between items-center gap-2 pt-1">
            <div class="flex flex-wrap gap-2">
                <button type="button" onclick="hoiAiVeDotKham(${idx})"
                    class="bg-sky-700 hover:bg-sky-800 text-white font-semibold px-3 py-2 rounded-xl text-xs">
                    ✨ Hỏi AI về đợt khám này
                </button>
                <button type="button" onclick="khieuNaiDotKham(${idx})"
                    class="bg-white hover:bg-slate-100 text-slate-900 border border-slate-300 font-semibold px-3 py-2 rounded-xl text-xs">
                    Thắc mắc / Khiếu nại chi phí
                </button>
            </div>
            <button type="button" onclick="closeModal('modalChiTietLichSuKham')"
                class="bg-slate-900 hover:bg-slate-800 text-white font-semibold px-4 py-2 rounded-xl text-xs">
                Đóng
            </button>
        </div>
    `;

    openModal('modalChiTietLichSuKham');
}

function hoiAiVeDotKham(idx) {
    const item = vssidLichSuKhamCache[idx];
    if (!item) return;
    closeModal('modalChiTietLichSuKham');
    closeModal('modalHoSoCaNhan');
    moPopupChatbox();
    const cauHoi = `Hãy kiểm tra giúp tôi quyền lợi BHYT của đợt khám "${item.ten_benh_chinh}" ngày ${formatDateVN(item.ngay_vao)} tại ${item.ten_co_so_kcb} (Tổng ${formatVND(item.tong_chi_phi)}, BHYT trả ${item.ty_le_huong_bhyt}% = ${formatVND(item.quy_bhyt_tra)}, ngoài danh mục ${formatVND(item.chi_phi_ngoai_danh_muc)}) có đúng quy định không?`;
    setTimeout(() => guiChat(cauHoi), 200);
}

function khieuNaiDotKham(idx) {
    const item = vssidLichSuKhamCache[idx];
    if (!item) return;
    closeModal('modalChiTietLichSuKham');
    closeModal('modalHoSoCaNhan');
    chonNhomQuyenLoi(0, false);
    document.getElementById('inputTieuDe').value = `Đề nghị kiểm tra quyền lợi BHYT đợt khám ${item.ma_luot_kham} - ${item.ten_benh_chinh}`;
    document.getElementById('inputNoiDung').value = `Hồ sơ đợt khám: ${item.ma_luot_kham}\nNgày khám: ${formatDateVN(item.ngay_vao)} tại ${item.ten_co_so_kcb}\nChẩn đoán: ${item.ten_benh_chinh} (${item.ma_icd10 || ''})\nTổng chi phí: ${formatVND(item.tong_chi_phi)} | Quỹ BHYT trả: ${formatVND(item.quy_bhyt_tra)} (${item.ty_le_huong_bhyt}%) | Ngoài danh mục: ${formatVND(item.chi_phi_ngoai_danh_muc)}.\nNội dung thắc mắc / đề nghị xem xét: `;
    openModal('modalGuiDon');
}

async function moPopupHoSoCaNhan(defaultTab = 'LICH_SU') {
    const cccd = currentUser?.ma_lien_ket;
    if (!cccd) return alert('Tài khoản hiện tại không gắn mã định danh công dân!');

    const res = await fetch(`/api/ca-nhan/${encodeURIComponent(cccd)}`);
    const data = await res.json();
    if (data.error) return alert('Lỗi tải hồ sơ cá nhân: ' + data.error);

    renderTheVssID(data.nguoiDan || {}, data.hoSo || {}, data.quyenLoiVssID);
    renderLichSuKhamVssID(data.lichSuKham || [], data.tongCungChiTraNamNay || 0, data.mocMienCungChiTra || 14040000);
    chuyenTabHoSoVssID(defaultTab || 'LICH_SU');
    openModal('modalHoSoCaNhan');
}

// ==========================================================
// MỤC 1: ĐỀ XUẤT QUYỀN LỢI BHYT (CHỈ ĐỌC SELECT + MAP API)
// ==========================================================
async function khoiTaoMuc1() {
    const cccd = currentUser?.ma_lien_ket || '';
    const res = await fetch(`/api/muc1/danh-muc?maDinhDanh=${encodeURIComponent(cccd)}`);
    const data = await res.json();
    if (data.error) return alert('Lỗi tải dữ liệu Mục 1: ' + data.error);

    muc1HoSo = data.hoSo;
    muc1BenhList = data.benhList || [];
    // Giữ lại bệnh viện từ Map API nếu đang hiển thị, hoặc nạp từ DB
    if (muc1BVList.length === 0 || !muc1SelectedCustomBV) {
        muc1BVList = (data.benhVienList || []).map(bv => ({ ...bv, nguon: 'DB_POSTGRES' }));
    }

    // Tự điền khu vực sinh sống của tài khoản vào ô tìm Map API nếu ô đang trống
    const khuVucUser = muc1HoSo?.khu_vuc_sinh_song || muc1HoSo?.dia_chi || 'Quận Bình Thạnh, Thành phố Hồ Chí Minh';
    const mapKVModal = document.getElementById('mapModalKhuVuc');
    if (mapKVModal && !mapKVModal.value) mapKVModal.value = khuVucUser;

    // Hiển thị thanh tóm tắt Thẻ BHYT cá nhân (chỉ xem, tối giản màu chữ)
    const hoSoBar = document.getElementById('muc1HoSoBar');
    if (muc1HoSo) {
        const maQL = muc1HoSo.ma_quyen_loi || (muc1HoSo.muc_huong_co_ban === 100 ? '2' : muc1HoSo.muc_huong_co_ban === 95 ? '3' : '4');
        hoSoBar.innerHTML = `
            <span>Thẻ: <strong class="text-slate-950 font-mono">${escapeHTML(muc1HoSo.ma_the_bhyt)}</strong></span>
            <span class="bg-slate-100 text-slate-950 px-2 py-0.5 rounded font-bold border border-slate-300">Mã ${escapeHTML(maQL)} • Hưởng ${muc1HoSo.muc_huong_co_ban}%</span>
            <span>Nơi ĐK ban đầu: <strong class="text-slate-950">${escapeHTML(muc1HoSo.noi_dang_ky_kcb)}</strong></span>
            ${muc1HoSo.du_5_nam_lien_tuc ? '<span class="text-slate-900 font-semibold">• Đủ 5 năm liên tục</span>' : ''}
            <button type="button" onclick="moPopupHoSoCaNhan()" class="text-sky-700 hover:underline font-semibold">Xem thẻ</button>
        `;
    } else {
        hoSoBar.innerHTML = `
            <span class="text-slate-700">Tài khoản chưa có Thẻ BHYT (CCCD: <strong class="text-slate-950">${escapeHTML(cccd)}</strong>).</span>
        `;
    }

    // Đổ danh mục bệnh vào dropdown
    const selBenh = document.getElementById('muc1SelectBenh');
    const prevVal = selBenh.value;
    selBenh.innerHTML = `<option value="">-- Chọn bệnh muốn tra cứu --</option>` + muc1BenhList.map(b => `
        <option value="${escapeHTML(b.ma_benh)}">${escapeHTML(b.ten_benh)} ${b.duoc_chi_tra ? '' : '(Không chi trả)'}</option>
    `).join('');
    if (prevVal) selBenh.value = prevVal;

    if (!muc1SelectedBV && muc1BVList.length > 0) {
        muc1SelectedBV = muc1BVList[0].ma_bv;
    }

    renderDanhSachBVMuc1();
    capNhatBannerBenhVienDangChon();

    // Không tự động hiện danh sách bệnh mặc định; chỉ tra cứu khi người dùng đã nhập hoặc chọn bệnh
    const hasSearch = Boolean(document.getElementById('muc1Query')?.value.trim() || document.getElementById('muc1SelectBenh')?.value);
    if (hasSearch) {
        thucHienTraCuuMuc1();
    } else {
        document.getElementById('muc1KetQuaContainer')?.replaceChildren();
    }
}

// Đã bỏ khung banner "Quyền lợi tại cơ sở đang chọn" theo yêu cầu giao diện gọn tối giản
function capNhatBannerBenhVienDangChon() {}

function onDoiCheDoMuc1() {
    capNhatBannerBenhVienDangChon();
    const hasSearch = Boolean(document.getElementById('muc1Query')?.value.trim() || document.getElementById('muc1SelectBenh')?.value);
    if (hasSearch) {
        thucHienTraCuuMuc1();
    }
}

function kiemTraDungTuyenNhanh(bv) {
    const normBV = normalizeClient(bv.ten_benh_vien);
    const normDK = normalizeClient(muc1HoSo?.noi_dang_ky_kcb || '');
    const tuyenNorm = normalizeClient(bv.tuyen_kham);

    if (normDK && (normBV.includes(normDK) || normDK.includes(normBV))) {
        return { dungTuyen: true, nhan: 'Đúng tuyến (Nơi ĐK ban đầu)' };
    }
    if (tuyenNorm.includes('huyen') || tuyenNorm.includes('quan') || tuyenNorm.includes('xa')) {
        return { dungTuyen: true, nhan: 'Đúng tuyến (Thông tuyến Huyện)' };
    }
    return { dungTuyen: false, nhan: 'Trái tuyến' };
}

function renderDanhSachBVMuc1() {
    // Cập nhật thẻ tóm tắt Bước 2
    const bv = muc1SelectedCustomBV || muc1BVList.find(x => x.ma_bv === muc1SelectedBV) || muc1BVList[0];
    const nameEl = document.getElementById('muc1SelectedBVName');
    const metaEl = document.getElementById('muc1SelectedBVMeta');
    const badgeEl = document.getElementById('muc1SelectedBVRouteBadge');
    if (!bv || !nameEl) return;

    const route = kiemTraDungTuyenNhanh(bv);
    nameEl.innerHTML = `${escapeHTML(bv.ten_benh_vien)}`;
    metaEl.innerText = `${bv.tuyen_kham} • ${bv.khu_vuc || ''} • Cách ${bv.khoang_cach_km ?? 0} km`;
    badgeEl.innerText = route.nhan;
    badgeEl.className = route.dungTuyen
        ? 'px-2.5 py-0.5 rounded-full text-[10px] font-bold shrink-0 bg-emerald-50 text-emerald-800 border border-emerald-200'
        : 'px-2.5 py-0.5 rounded-full text-[10px] font-bold shrink-0 bg-slate-100 text-slate-800 border border-slate-300';
}

function chonBenhVienMuc1(maBv) {
    muc1SelectedBV = maBv;
    const found = muc1BVList.find(b => b.ma_bv === maBv);
    muc1SelectedCustomBV = (found && found.nguon === 'MAP_API_OSM') ? found : null;
    renderDanhSachBVMuc1();
    capNhatBannerBenhVienDangChon();
    const container = document.getElementById('muc1KetQuaContainer');
    container.replaceChildren();
    const hasSearch = Boolean(document.getElementById('muc1Query')?.value.trim() || document.getElementById('muc1SelectBenh')?.value);
    if (hasSearch) thucHienTraCuuMuc1();
}

function onChonBenhMuc1() {
    document.getElementById('muc1Query').value = '';
    const maBenh = document.getElementById('muc1SelectBenh').value;
    if (!maBenh) {
        document.getElementById('muc1KetQuaContainer')?.replaceChildren();
        capNhatBannerBenhVienDangChon();
        return;
    }
    thucHienTraCuuMuc1();
}

function chonViDuMuc1(maBenh, maBv, hinhThuc, laCapCuu) {
    document.getElementById('muc1Query').value = '';
    document.getElementById('muc1SelectBenh').value = maBenh;
    muc1SelectedBV = maBv;
    muc1SelectedCustomBV = null;
    const radio = document.querySelector(`input[name="muc1HinhThuc"][value="${hinhThuc}"]`);
    if (radio) radio.checked = true;
    document.getElementById('muc1CapCuu').checked = laCapCuu;
    renderDanhSachBVMuc1();
    thucHienTraCuuMuc1();
}

function thuCauHoiMuc1(text) {
    const input = document.getElementById('muc1Query');
    if (input) input.value = text;
    const sel = document.getElementById('muc1SelectBenh');
    if (sel) sel.value = '';
    muc1SelectedCustomBV = null;
    thucHienTraCuuMuc1();
}

function boiVangDoanVanBan(fullText, doanBoiVang, isFocus = false) {
    const escapedFull = escapeHTML(fullText || '');
    const highlight = (doanBoiVang || '').trim();
    if (!highlight) return escapedFull;
    const escapedHi = escapeHTML(highlight);
    const focusAttr = isFocus ? ' data-focus-mark="true"' : '';
    const markCls = `bg-yellow-300 text-slate-950 px-1.5 py-0.5 rounded font-semibold${isFocus ? ' mark-auto-focus' : ''}`;
    if (escapedFull.includes(escapedHi)) {
        return escapedFull.replace(escapedHi, `<mark${focusAttr} class="${markCls}">${escapedHi}</mark>`);
    }
    return `<mark${focusAttr} class="${markCls}">${escapedFull}</mark>`;
}

function capNhatDongHoVietNam(serverGioVN = '') {
    const el = document.getElementById('muc1ClockVN');
    if (!el) return;
    if (serverGioVN) {
        el.innerText = `🕐 Giờ VN: ${serverGioVN}`;
        return;
    }
    try {
        const now = new Date();
        const fmt = new Intl.DateTimeFormat('vi-VN', {
            timeZone: 'Asia/Ho_Chi_Minh',
            weekday: 'short',
            day: '2-digit',
            month: '2-digit',
            year: 'numeric',
            hour: '2-digit',
            minute: '2-digit',
            hour12: false
        }).format(now);
        el.innerText = `🕐 Giờ VN: ${fmt}`;
    } catch {
        el.innerText = '🕐 Giờ Việt Nam (UTC+7)';
    }
}

function renderBadgeTrangThaiHoatDong(tt) {
    if (!tt || !tt.maTrangThai) return '';
    if (tt.maTrangThai === 'DANG_MO') {
        return `<span title="${escapeHTML(tt.chiTiet || '')}" class="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-50 text-emerald-700 border border-emerald-200"><span class="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse"></span>${escapeHTML(tt.nhan)}</span>`;
    }
    if (tt.maTrangThai === 'CAP_CUU_247') {
        return `<span title="${escapeHTML(tt.chiTiet || '')}" class="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-amber-50 text-amber-800 border border-amber-200">🟠 ${escapeHTML(tt.nhan)}</span>`;
    }
    if (tt.maTrangThai === 'NGUNG_HOAT_DONG') {
        return `<span title="${escapeHTML(tt.chiTiet || '')}" class="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-slate-200 text-slate-700 border border-slate-300">⛔ ${escapeHTML(tt.nhan)}</span>`;
    }
    return `<span title="${escapeHTML(tt.chiTiet || '')}" class="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-rose-50 text-rose-700 border border-rose-200">🔴 ${escapeHTML(tt.nhan)}</span>`;
}

function renderDanhSachBenhVienXepHangHTML(item, diseaseIdx) {
    const list = Array.isArray(item.danhSachBenhVienXepHang) && item.danhSachBenhVienXepHang.length > 0
        ? item.danhSachBenhVienXepHang
        : [item];
    const khuVuc = item.khuVucApDung || item.benhVien?.khu_vuc || 'Khu vực đang chọn';
    const datDK = item.trangThai === 'ĐẠT ĐIỀU KIỆN';

    return `
        <div class="pt-3 border-t border-slate-200 space-y-2.5">
            <div class="flex flex-wrap justify-between items-center gap-2">
                <div class="text-xs font-bold text-slate-950">
                    Bệnh viện tại ${escapeHTML(khuVuc)} (${list.length} cơ sở — xếp theo mức hưởng tốt nhất)
                </div>
                <span class="text-[10px] text-slate-500">Trạng thái mở/đóng cửa cập nhật theo giờ Việt Nam</span>
            </div>
            <div class="space-y-2 max-h-[420px] overflow-y-auto pr-1">
                ${list.map((bvItem, bvIdx) => {
                    const bv = bvItem.benhVien || {};
                    const isTarget = Boolean(bvItem.laBenhVienDangHoi);
                    const isBest = (bvIdx === 0 && datDK) || isTarget;
                    const dungTuyen = bvItem.nhanTuyen === 'Đúng tuyến';
                    const previewKey = `${diseaseIdx}::${bv.ma_bv || bv.ten_benh_vien}`;
                    const daXem = muc1PreviewedHospitals.has(previewKey);
                    const gmapsUrl = taoLinkGoogleMapsClient(bv);
                    const rankLabel = isTarget ? 'Đang tra cứu' : (bvIdx === 0 && datDK ? '#1 Tối ưu nhất' : `#${bvIdx + 1}`);

                    return `
                        <div id="muc1-bv-row-${diseaseIdx}-${bvIdx}" class="p-3 rounded-xl border transition-all flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 ${
                            isBest
                                ? 'border-slate-900 bg-slate-50/80'
                                : 'border-slate-200 bg-white hover:border-slate-400'
                        }">
                            <div class="space-y-1 flex-1 min-w-0">
                                <div class="flex flex-wrap items-center gap-1.5">
                                    <span class="px-2 py-0.5 rounded-full text-[10px] font-bold ${
                                        isBest
                                            ? 'bg-slate-900 text-white'
                                            : 'bg-slate-100 text-slate-700'
                                    }">
                                        ${rankLabel}
                                    </span>
                                    <span class="font-bold text-xs text-slate-950">${escapeHTML(bv.ten_benh_vien)}</span>
                                    ${renderBadgeTrangThaiHoatDong(bv.trang_thai_hoat_dong)}
                                    ${bvItem.diemChuyenKhoa >= 25 ? '<span class="px-1.5 py-0.5 rounded bg-slate-100 text-slate-800 border border-slate-200 text-[10px] font-semibold">Đúng chuyên khoa</span>' : ''}
                                    ${daXem ? '<span class="px-1.5 py-0.5 rounded bg-slate-100 text-slate-700 text-[10px] font-medium">✓ Đã xem</span>' : ''}
                                </div>
                                <div class="flex flex-wrap items-center gap-1.5 text-[11px] text-slate-600">
                                    <span>${escapeHTML(bv.tuyen_kham || '')}</span>
                                    <span>•</span>
                                    <span class="font-semibold ${dungTuyen ? 'text-emerald-800' : 'text-slate-700'}">
                                        ${escapeHTML(bvItem.nhanTuyen)}
                                    </span>
                                    <span>•</span>
                                    <strong class="text-slate-950">BHYT trả ${bvItem.tyLeBHYT}%</strong>
                                    ${bv.toa_do_chinh_xac !== false && bv.khoang_cach_km !== undefined ? `<span>• Cách <strong class="text-slate-900">${bv.khoang_cach_km} km</strong></span>` : ''}
                                </div>
                                <div class="text-[11px] text-slate-500 line-clamp-1">${escapeHTML(bv.dia_chi || bvItem.chiTietTuyen || '')}</div>
                            </div>

                            <div class="flex sm:flex-col items-center sm:items-end justify-between gap-1.5 shrink-0 border-t sm:border-t-0 pt-2 sm:pt-0">
                                <div class="text-right">
                                    <div class="text-xs text-slate-700">
                                        Quỹ trả: <strong class="text-slate-950">${formatVND(bvItem.tienBHYTTra)}</strong>
                                    </div>
                                    <div class="text-[11px] text-slate-600">
                                        Tự trả: <strong class="text-slate-950">${formatVND(bvItem.tienDanTuTra)}</strong>
                                    </div>
                                </div>
                                <div class="flex items-center gap-1.5">
                                    <a href="${escapeHTML(gmapsUrl)}" target="_blank" rel="noopener noreferrer"
                                        class="bg-white hover:bg-slate-100 text-slate-900 border border-slate-300 font-semibold px-2.5 py-1.5 rounded-lg text-[11px] whitespace-nowrap">
                                        📍 Chỉ đường
                                    </a>
                                    <button type="button" onclick="moPopupPreviewChinhSach(${diseaseIdx}, ${bvIdx})"
                                        class="bg-sky-700 hover:bg-sky-800 text-white font-semibold px-2.5 py-1.5 rounded-lg text-[11px] whitespace-nowrap">
                                        Xem chính sách
                                    </button>
                                </div>
                            </div>
                        </div>
                    `;
                }).join('')}
            </div>
        </div>
    `;
}

async function thucHienTraCuuMuc1(opts = {}) {
    const fromMapSelect = Boolean(opts && opts.fromMapSelect);
    const cccd = currentUser?.ma_lien_ket || '';
    const query = document.getElementById('muc1Query').value.trim();
    const maBenh = document.getElementById('muc1SelectBenh').value;
    const hinhThuc = document.querySelector('input[name="muc1HinhThuc"]:checked')?.value || 'NOI_TRU';
    const laCapCuu = document.getElementById('muc1CapCuu').checked;

    const container = document.getElementById('muc1KetQuaContainer');
    container.replaceChildren();

    // Không tự động đổ danh sách đề xuất mặc định khi người dùng chưa nhập bệnh và chưa chọn bệnh viện từ Map
    if (!query && !maBenh && !fromMapSelect) {
        capNhatBannerBenhVienDangChon();
        container.innerHTML = `
            <div class="bg-white p-4 rounded-xl border border-slate-200 text-center text-xs text-slate-600">
                Vui lòng nhập tên bệnh, tên bệnh viện (VD: <strong>Quyền lợi ở Bệnh viện Đại học Y Dược</strong>, <strong>mổ mắt ở Quận 3</strong>) hoặc chọn bệnh viện trên Bản đồ.
            </div>
        `;
        return;
    }

    container.innerHTML = `
        <div class="bg-white p-6 rounded-xl border border-slate-200 text-center text-xs text-slate-700 font-semibold animate-pulse">
            ⏳ Đang kiểm tra quyền lợi BHYT và đối chiếu danh sách bệnh viện phù hợp...
        </div>
    `;

    try {
        // Khi người dùng gõ/sửa nội dung tìm kiếm mới: KHÔNG gửi dính quận/bệnh viện cũ từ lần tra cứu trước!
        const isFreshTextSearch = Boolean(query) && !fromMapSelect;
        const res = await fetch('/api/muc1/de-xuat-quyen-loi', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                maDinhDanh: cccd,
                query,
                maBenh: maBenh || null,
                maBv: isFreshTextSearch ? null : muc1SelectedBV,
                customBV: isFreshTextSearch ? null : muc1SelectedCustomBV,
                khuVuc: isFreshTextSearch ? '' : (mapSelectedDistrictName || ''),
                userLat: mapUserGPS?.lat ?? null,
                userLon: mapUserGPS?.lon ?? null,
                fromMapSelect,
                hinhThuc,
                laCapCuu
            })
        });
        const data = await res.json();
        if (data.error) {
            container.innerHTML = `<div class="bg-rose-50 p-4 rounded-xl border border-rose-200 text-xs text-rose-800 font-semibold">Không thể tra cứu lúc này: ${escapeHTML(data.error)}</div>`;
            return;
        }

        // Cập nhật đồng hồ giờ Việt Nam trả về từ máy chủ
        if (data.gioVietNam) capNhatDongHoVietNam(data.gioVietNam);

        // Chặn & thông báo rõ nếu người dùng nhập từ ngữ KHÔNG liên quan đến bệnh lý / chính sách y tế
        if (data.khongPhuHopYTe) {
            muc1LastKetQua = [];
            capNhatBannerBenhVienDangChon();
            container.innerHTML = `
                <div class="bg-white border border-slate-300 rounded-2xl p-5 shadow-xs space-y-3">
                    <div class="flex items-start gap-3">
                        <div class="w-9 h-9 rounded-xl bg-slate-100 text-slate-800 flex items-center justify-center text-lg shrink-0">⚠️</div>
                        <div class="space-y-1">
                            <h3 class="font-bold text-slate-950 text-sm">Nội dung chưa rõ bệnh lý hoặc tên bệnh viện</h3>
                            <p class="text-xs text-slate-600 leading-relaxed">${escapeHTML(data.thongBaoKhongPhuHop || 'Nội dung bạn nhập không liên quan đến bệnh lý hoặc dịch vụ khám chữa bệnh BHYT.')}</p>
                        </div>
                    </div>
                    <div class="flex flex-wrap items-center gap-1.5 pt-2 border-t border-slate-200 text-xs">
                        <span class="text-slate-600 font-semibold">Thử tra cứu mẫu:</span>
                        <button type="button" onclick="thuCauHoiMuc1('Tôi cần mổ mắt ở Quận 3')" class="bg-slate-50 hover:bg-slate-100 text-slate-800 px-2.5 py-1 rounded-full border border-slate-200 font-medium">Mổ mắt Quận 3</button>
                        <button type="button" onclick="thuCauHoiMuc1('Quyền lợi BHYT ở Bệnh viện Đại học Y Dược, tôi đang ở Thủ Đức')" class="bg-slate-50 hover:bg-slate-100 text-slate-800 px-2.5 py-1 rounded-full border border-slate-200 font-medium">BV Đại học Y Dược</button>
                        <button type="button" onclick="thuCauHoiMuc1('Viêm ruột thừa ở Quận Gò Vấp')" class="bg-slate-50 hover:bg-slate-100 text-slate-800 px-2.5 py-1 rounded-full border border-slate-200 font-medium">Viêm ruột thừa Gò Vấp</button>
                    </div>
                </div>
            `;
            return;
        }

        // Cập nhật hiển thị bệnh viện đang chọn khớp với kết quả mới (KHÔNG ghi đè cứng mapSelectedDistrictName để tránh dính quận cũ!)
        if (data.selectedBV) {
            const existsInDB = muc1BVList.some(b => b.ma_bv === data.selectedBV.ma_bv);
            muc1SelectedBV = data.selectedBV.ma_bv;
            muc1SelectedCustomBV = existsInDB ? null : data.selectedBV;
            renderDanhSachBVMuc1();
        }

        muc1LastKetQua = data.ketQua || [];
        muc1PreviewedHospitals = new Set();
        const first = muc1LastKetQua[0];

        // Giữ và cập nhật Banner quyền lợi bệnh viện đang chọn (Hình 3)
        if (first && data.selectedBV) {
            capNhatBannerBenhVienDangChon(first.aiGoiYTheoBenhVien, first.nhanTuyen, data.selectedBV, data.khuVucApDung || '');
        } else {
            capNhatBannerBenhVienDangChon();
        }

        if (muc1LastKetQua.length === 0) {
            container.innerHTML = `<div class="bg-white p-6 rounded-xl border text-center text-xs text-slate-500">Không tìm thấy thông tin phù hợp với nội dung bạn nhập.</div>`;
            return;
        }

        const isSingleCard = muc1LastKetQua.length === 1;
        container.innerHTML = `
            <div class="grid grid-cols-1 ${isSingleCard ? '' : 'xl:grid-cols-2'} gap-4">
                ${muc1LastKetQua.map((item, idx) => {
                    const datDK = item.trangThai === 'ĐẠT ĐIỀU KIỆN';
                    const khuVuc = item.khuVucApDung || item.benhVien?.khu_vuc || 'TP.HCM';
                    const totalBV = item.danhSachBenhVienXepHang?.length || 1;
                    return `
                        <div class="bg-white rounded-2xl shadow-sm border p-4 sm:p-5 flex flex-col justify-between gap-3.5 ${datDK ? 'border-slate-300' : 'border-rose-300'}">
                            <div class="space-y-3">
                                <div class="flex flex-wrap justify-between items-start gap-2">
                                    <div class="space-y-1">
                                        <div class="flex flex-wrap items-center gap-1.5 text-[11px] text-slate-600">
                                            <span class="px-2 py-0.5 rounded bg-slate-100 text-slate-800 border border-slate-200 font-medium">
                                                📍 ${escapeHTML(khuVuc)} (${totalBV} cơ sở)
                                            </span>
                                            ${item.laBenhHiemNgheo ? '<span class="px-2 py-0.5 rounded bg-slate-900 text-white text-[10px] font-semibold">Bệnh hiếm / hiểm nghèo (lên thẳng tuyến trên)</span>' : ''}
                                        </div>
                                        <h3 class="font-bold text-slate-950 text-base">${escapeHTML(item.benh.ten_benh)}</h3>
                                        <p class="text-xs text-slate-700 leading-relaxed">
                                            ${escapeHTML(item.benh.ly_do_quy_dinh || '')}
                                            ${item.benh.dieu_luat_tham_chieu ? `<span class="text-slate-500"> (${escapeHTML(item.benh.dieu_luat_tham_chieu)})</span>` : ''}
                                        </p>
                                    </div>
                                    <span class="px-3 py-1 rounded-full text-xs font-bold shrink-0 ${datDK ? 'bg-emerald-50 text-emerald-800 border border-emerald-200' : 'bg-rose-50 text-rose-800 border border-rose-200'}">
                                        ${datDK ? '✓ ĐƯỢC CHI TRẢ' : '✕ KHÔNG CHI TRẢ'}
                                    </span>
                                </div>

                                <!-- Bảng dự toán chi phí tham khảo (tối giản màu, in đậm số liệu chính) -->
                                <div class="bg-slate-50 p-3 rounded-xl border border-slate-200 space-y-2">
                                    <div class="grid grid-cols-3 gap-2 text-center text-xs">
                                        <div>
                                            <div class="text-[10px] text-slate-500 uppercase">Chi phí tham khảo</div>
                                            <div class="font-bold text-slate-950 text-sm mt-0.5">${formatVND(item.chiPhiDuKien)}</div>
                                        </div>
                                        <div class="border-x border-slate-200">
                                            <div class="text-[10px] text-slate-600 uppercase">BHYT trả (${item.tyLeBHYT}%)</div>
                                            <div class="font-bold text-emerald-800 text-sm mt-0.5">${formatVND(item.tienBHYTTra)}</div>
                                        </div>
                                        <div>
                                            <div class="text-[10px] text-slate-600 uppercase">Dự kiến tự trả</div>
                                            <div class="font-bold text-slate-950 text-sm mt-0.5">${formatVND(item.tienDanTuTra)}</div>
                                        </div>
                                    </div>
                                    <div class="text-[10px] text-slate-500 text-center border-t border-slate-200 pt-1.5">
                                        * Tỷ lệ <strong>${item.tyLeBHYT}%</strong> tính theo Luật BHYT; số tiền là ước tính tham khảo trong danh mục, thực tế phụ thuộc bảng giá bệnh viện.
                                    </div>
                                </div>

                                <!-- Cảnh báo riêng cho ca mổ / phẫu thuật -->
                                ${item.canhBaoPhauThuat ? `
                                    <div class="bg-slate-50 border-l-4 border-slate-900 text-slate-800 rounded-r-xl p-2.5 text-xs">
                                        <strong class="text-slate-950">Lưu ý ca mổ:</strong> ${escapeHTML(item.canhBaoPhauThuat)}
                                    </div>
                                ` : ''}

                                <!-- Danh sách toàn bộ bệnh viện trong quận, ưu tiên quyền lợi tốt nhất -->
                                ${renderDanhSachBenhVienXepHangHTML(item, idx)}
                            </div>

                            <div class="flex flex-wrap justify-between items-center gap-2 pt-2.5 border-t border-slate-200 text-xs">
                                <span class="text-[11px] text-slate-500">
                                    Căn cứ: ${escapeHTML(item.luatDanChung?.dieu_khoan || item.benh.dieu_luat_tham_chieu || 'Luật BHYT & Bộ Y tế')}
                                </span>
                                <button type="button" onclick="moPopupPreviewChinhSach(${idx}, 0)"
                                    class="bg-slate-900 hover:bg-slate-800 text-white font-semibold px-3.5 py-1.5 rounded-lg">
                                    Xem chính sách BV #1
                                </button>
                            </div>
                        </div>
                    `;
                }).join('')}
            </div>
        `;
    } catch (err) {
        container.innerHTML = `<div class="bg-red-50 p-4 rounded-xl border border-red-300 text-xs text-red-700 font-semibold">Không thể kết nối lúc này: ${escapeHTML(err.message)}</div>`;
    }
}

function moPopupPreviewChinhSach(diseaseIdx, bvIdx = 0) {
    const item = muc1LastKetQua[diseaseIdx];
    if (!item) return;
    const list = Array.isArray(item.danhSachBenhVienXepHang) && item.danhSachBenhVienXepHang.length > 0
        ? item.danhSachBenhVienXepHang
        : [item];
    const bvItem = list[bvIdx] || item;
    const pv = bvItem.previewChinhSach;

    // Đánh dấu đã xem chính sách cho bệnh viện này mà không xóa list bên dưới
    const bvKey = `${diseaseIdx}::${bvItem.benhVien?.ma_bv || bvItem.benhVien?.ten_benh_vien}`;
    muc1PreviewedHospitals.add(bvKey);
    const rowEl = document.getElementById(`muc1-bv-row-${diseaseIdx}-${bvIdx}`);
    if (rowEl && !rowEl.innerText.includes('✓ Đã xem chính sách')) {
        const badgeTarget = rowEl.querySelector('.flex.flex-wrap.items-center.gap-1\\.5');
        if (badgeTarget) {
            const span = document.createElement('span');
            span.className = 'px-1.5 py-0.5 rounded bg-emerald-100 text-emerald-800 text-[10px] font-bold border border-emerald-300';
            span.innerText = '✓ Đã xem chính sách';
            badgeTarget.appendChild(span);
        }
    }

    if (!pv || !Array.isArray(pv.cacMucChinhSach)) {
        return moPopupLuatTheoObj(bvItem.luatDanChung || item.luatDanChung, bvItem.doanBoiVang || item.doanBoiVang);
    }

    const headerEl = document.getElementById('popupLuatHeaderTitle');
    if (headerEl) headerEl.innerText = `📄 ${pv.tieuDeVanBan}`;
    document.getElementById('popupSoTrang').innerText = pv.soTrangThamChieu || 'Trích lục Chính sách Y tế & Luật BHYT';

    const tomTatEl = document.getElementById('popupTomTatApDung');
    if (tomTatEl) {
        tomTatEl.classList.remove('hidden');
        tomTatEl.innerText = pv.tomTatApDung || '';
    }

    const locBadgeEl = document.getElementById('popupLocBadge');
    if (locBadgeEl) {
        if (pv.tomTatLocChinhSach) {
            locBadgeEl.innerText = `✓ ${pv.tomTatLocChinhSach}`;
            locBadgeEl.classList.remove('hidden');
        } else {
            locBadgeEl.classList.add('hidden');
        }
    }

    document.getElementById('popupTenDieu').innerText = `${pv.dieuKhoanChinh || ''} — Quyền lợi tại ${bvItem.benhVien?.ten_benh_vien || ''}`;
    document.getElementById('popupTuKhoa').innerText = `${pv.maDieuLuatChinh || 'Luật BHYT'}, ${bvItem.benhVien?.tuyen_kham || ''}, ${bvItem.nhanTuyen || ''}, Thông tư 22/2024/TT-BYT`;

    // Chọn đoạn bôi vàng quan trọng nhất của ĐIỀU LUẬT bệnh lý (ưu tiên mục luật cụ thể, không cố định ở 1 chỗ) để tự trỏ tới
    const primaryLawIdx = pv.cacMucChinhSach.findIndex((s, i) => i > 0 && s.laTrongTam && s.doanBoiVang);
    const focusSecIdx = primaryLawIdx >= 0 ? primaryLawIdx : 0;

    const sectionsHtml = pv.cacMucChinhSach.map((sec, sIdx) => {
        const isFocusSec = sIdx === focusSecIdx;
        return `
            <div class="p-3.5 rounded-xl border ${sec.laTrongTam ? 'border-amber-300 bg-amber-50/70 shadow-2xs' : 'border-slate-200 bg-slate-50/60'} space-y-1.5">
                <div class="flex flex-wrap items-center justify-between gap-2">
                    <h4 class="font-bold text-xs uppercase ${sec.laTrongTam ? 'text-amber-950' : 'text-sky-900'}">
                        ${sec.laTrongTam ? '⭐ ' : '📌 '}${escapeHTML(sec.muc)}
                    </h4>
                    ${sec.laTrongTam ? '<span class="px-2 py-0.5 rounded-full text-[10px] font-bold bg-yellow-300 text-slate-950">Áp dụng trực tiếp</span>' : ''}
                </div>
                <p class="text-sm leading-7 text-slate-800">
                    ${boiVangDoanVanBan(sec.noiDung, sec.doanBoiVang, isFocusSec)}
                </p>
            </div>
        `;
    }).join('');

    const surgeryNote = pv.ghiChuPhauThuat ? `
        <div class="p-3 rounded-xl bg-amber-100/80 border border-amber-300 text-xs text-amber-950 font-semibold">
            ⚠️ Lưu ý phẫu thuật / vật tư: ${escapeHTML(pv.ghiChuPhauThuat)}
        </div>
    ` : '';

    const rankHint = `
        <div class="p-3 rounded-xl bg-sky-50 border border-sky-200 text-xs text-sky-900">
            💡 <strong>Gợi ý so sánh:</strong> Bạn đang xem chính sách chi trả của <strong>${escapeHTML(bvItem.benhVien?.ten_benh_vien || '')}</strong> (Hạng #${bvIdx + 1}/${list.length} tại <strong>${escapeHTML(item.khuVucApDung || 'khu vực')}</strong> — BHYT trả <strong>${bvItem.tyLeBHYT}%</strong>). Đóng cửa sổ này để xem tiếp toàn bộ ${list.length} cơ sở đang xếp theo mức quyền lợi tốt nhất ngay bên dưới.
        </div>
    `;

    document.getElementById('popupNoiDungDayDu').innerHTML = `${sectionsHtml}${surgeryNote}${rankHint}`;
    openModal('modalLuatBHYT');

    // Tự động cuộn & trỏ thẳng đến đoạn văn bản được bôi vàng liên quan đến chính sách bệnh lý đó
    setTimeout(() => {
        const focusMark = document.querySelector('#popupNoiDungDayDu mark[data-focus-mark="true"]') || document.querySelector('#popupNoiDungDayDu mark');
        if (focusMark) {
            focusMark.scrollIntoView({ behavior: 'smooth', block: 'center' });
        }
    }, 120);
}

function moPopupLuatMuc1(idx) {
    moPopupPreviewChinhSach(idx, 0);
}

function moPopupLuatTheoObj(luat, doanBoiVang) {
    if (!luat) return;
    const headerEl = document.getElementById('popupLuatHeaderTitle');
    if (headerEl) headerEl.innerText = '📄 Trích Lục Văn Bản Luật BHYT (Dẫn Chứng Trọng Tâm)';
    const tomTatEl = document.getElementById('popupTomTatApDung');
    if (tomTatEl) {
        tomTatEl.innerText = '';
        tomTatEl.classList.add('hidden');
    }
    document.getElementById('popupSoTrang').innerText = `Công báo Luật BHYT — Trang ${luat.so_trang || 1} (${luat.ma_dieu_luat})`;
    document.getElementById('popupTenDieu').innerText = luat.dieu_khoan;
    document.getElementById('popupTuKhoa').innerText = luat.tu_khoa || '';
    document.getElementById('popupNoiDungDayDu').innerHTML = `<p class="leading-7">${boiVangDoanVanBan(luat.noi_dung_quyen_loi || '', doanBoiVang || luat.noi_dung_quyen_loi)}</p>`;
    openModal('modalLuatBHYT');
}

// ==========================================================
// MỤC 2: GIẢI QUYẾT & PHÂN LOẠI QUYỀN LỢI BỒI THƯỜNG (6 NHÓM)
// ==========================================================
function render6NhomGrid() {
    const grid = document.getElementById('grid6Nhom');
    if (!grid) return;

    grid.innerHTML = NHOM_QUYEN_LOI_6.map((nhom, idx) => {
        const isSelected = idx === muc2SelectedIndex;
        return `
            <div onclick="chonNhomQuyenLoi(${idx}, false)"
                class="p-3 rounded-xl border-2 cursor-pointer transition-all flex flex-col justify-between gap-2 ${isSelected
                    ? 'border-teal-700 bg-teal-50 ring-2 ring-amber-400 shadow-md scale-[1.01]'
                    : 'border-slate-200 bg-white hover:border-teal-400 hover:bg-slate-50'}">
                <div class="flex items-start justify-between gap-2">
                    <div class="flex items-start gap-2">
                        <span class="text-lg leading-none mt-0.5">${nhom.icon}</span>
                        <div>
                            <div class="font-bold text-xs text-slate-900">${idx + 1}. ${escapeHTML(nhom.ten)}</div>
                            <p class="text-[11px] text-slate-500 mt-0.5">${escapeHTML(nhom.moTa)}</p>
                        </div>
                    </div>
                    ${isSelected ? `<span class="px-2 py-0.5 rounded-full text-[10px] font-bold shrink-0 ${muc2IsAISelected ? 'bg-amber-400 text-slate-950' : 'bg-teal-700 text-white'}">${muc2IsAISelected ? '✨ AI đã chọn' : '✓ Đã chọn'}</span>` : ''}
                </div>
                <div class="flex justify-end">
                    <button type="button" onclick="event.stopPropagation(); chonNhomVaMoPopup(${idx})"
                        class="text-[11px] font-bold px-2.5 py-1 rounded-lg ${isSelected ? 'bg-teal-800 text-white hover:bg-teal-900' : 'bg-slate-100 text-teal-800 hover:bg-teal-100'}">
                        Nộp phiếu nhóm này &rarr;
                    </button>
                </div>
            </div>
        `;
    }).join('');

    const badge = document.getElementById('badgeSelectedNhom');
    if (badge) {
        badge.innerText = muc2SelectedIndex >= 0
            ? `Đang chọn: Nhóm ${muc2SelectedIndex + 1}`
            : 'Chưa chọn nhóm (Hãy hỏi AI hoặc bấm chọn)';
    }
}

function chonNhomQuyenLoi(idx, isAI = false) {
    muc2SelectedIndex = idx;
    muc2IsAISelected = isAI;
    render6NhomGrid();

    const loai = NHOM_QUYEN_LOI_6[idx].ten;
    const selectEl = document.getElementById('inputLoaiThu');
    if (selectEl) {
        selectEl.value = loai;
        selectEl.classList.add('ring-2', 'ring-amber-400', 'bg-amber-50');
    }
    const aiBadge = document.getElementById('popupAiBadge');
    if (aiBadge) aiBadge.classList.toggle('hidden', !isAI);
}

function chonNhomVaMoPopup(idx) {
    chonNhomQuyenLoi(idx, false);
    const nhom = NHOM_QUYEN_LOI_6[idx];
    document.getElementById('inputNhanAIGoiY').value = nhom.ten;
    if (!document.getElementById('inputTieuDe').value) {
        document.getElementById('inputTieuDe').value = nhom.ten;
    }
    openModal('modalGuiDon');
}

function moPopupGuiDonTuMuc2() {
    if (muc2SelectedIndex >= 0) {
        document.getElementById('inputLoaiThu').value = NHOM_QUYEN_LOI_6[muc2SelectedIndex].ten;
    }
    openModal('modalGuiDon');
}

function thuViDuMuc2(text) {
    document.getElementById('muc2AiInput').value = text;
    phanLoaiQuyenLoiAI('muc2');
}

async function phanLoaiQuyenLoiAI(source) {
    const inputId = source === 'popup' ? 'popupAiInput' : 'muc2AiInput';
    const prompt = document.getElementById(inputId).value.trim();
    if (!prompt) return alert('Hãy nhập hoặc nói câu hỏi về quyền lợi bạn cần biết!');

    const cccd = currentUser?.ma_lien_ket || '079203001234';
    const res = await fetch('/api/ai-phan-loai-quyen-loi', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ prompt, maDinhDanh: cccd })
    });
    const data = await res.json();
    if (data.error) return alert('Lỗi AI phân loại: ' + data.error);

    muc2LastAIData = data;
    // Tự động chọn (auto-select) & làm nổi bật đúng nhóm trong 6 nhóm chuẩn
    chonNhomQuyenLoi(data.nhomIndex, true);

    // Đồng bộ trường form
    document.getElementById('inputLoaiThu').value = data.nhomQuyenLoi;
    document.getElementById('inputNhanAIGoiY').value = data.nhomQuyenLoi;
    document.getElementById('inputTieuDe').value = data.tieuDeDeXuat;
    document.getElementById('inputNoiDung').value = data.noiDungDeXuat;

    // Hiển thị panel kết quả ở Mục 2
    const box = document.getElementById('muc2AiResult');
    box.classList.remove('hidden');
    document.getElementById('muc2AiSelectedLabel').innerText = `${data.nhomIndex + 1}. ${data.nhomQuyenLoi}`;
    document.getElementById('muc2AiReason').innerText = data.lyDoPhanLoai;

    const warnEl = document.getElementById('muc2AiWarn');
    if (data.canhBaoHoanTien) {
        warnEl.classList.remove('hidden');
        warnEl.innerText = '⚠️ ' + data.canhBaoHoanTien;
    } else {
        warnEl.classList.add('hidden');
    }

    document.getElementById('muc2AiDocs').innerHTML = `
        <strong>Hồ sơ/chứng từ nên chuẩn bị đính kèm:</strong> ${(data.giayToCanChuanBi || []).map(escapeHTML).join(' • ')}
    `;
}

function moPopupLuatTuMuc2() {
    if (!muc2LastAIData || !muc2LastAIData.luatKhop) return;
    moPopupLuatTheoObj(muc2LastAIData.luatKhop, muc2LastAIData.doanBoiVang);
}

function apDungMuc2VaoPopupDon() {
    if (muc2LastAIData) {
        document.getElementById('inputLoaiThu').value = muc2LastAIData.nhomQuyenLoi;
        document.getElementById('inputNhanAIGoiY').value = muc2LastAIData.nhomQuyenLoi;
        document.getElementById('inputTieuDe').value = muc2LastAIData.tieuDeDeXuat;
        document.getElementById('inputNoiDung').value = muc2LastAIData.noiDungDeXuat;
        document.getElementById('popupAiBadge').classList.remove('hidden');
    }
    openModal('modalGuiDon');
}

document.getElementById('formDonThu').addEventListener('submit', async (e) => {
    e.preventDefault();
    const res = await fetch('/api/don-thu', { method: 'POST', body: new FormData(e.target) });
    const data = await res.json();
    if (data.success) {
        alert(`Đã gửi phiếu/đơn thành công sang Bộ phận Tiếp nhận! Mã hồ sơ: ${data.maDonThu}`);
        e.target.reset();
        // Khôi phục lại thông tin công dân sau reset
        if (currentUser) {
            document.getElementById('formCCCD').value = currentUser.ma_lien_ket || '079203001234';
            document.getElementById('formHoTen').value = currentUser.ho_ten;
        }
        document.getElementById('inputLinhVuc').value = 'Bảo hiểm Y tế (BHYT)';
        closeModal('modalGuiDon');
        loadDonThu();
    } else {
        alert('Lỗi gửi đơn: ' + data.error);
    }
});

// === CHATBOX AI GEMINI CHUYÊN SÂU QUYỀN LỢI BHYT (POPUP 2) ===
let chatHistory = [];
let chatRepliesCache = [];
let chatInitialized = false;

function formatMarkdownChat(text) {
    return escapeHTML(text || '')
        .replace(/\*\*(.*?)\*\*/g, '<strong class="text-slate-950">$1</strong>')
        .replace(/\n/g, '<br/>');
}

async function moPopupChatbox() {
    openModal('modalChatbox');

    // Cập nhật ngữ cảnh thẻ BHYT cá nhân của tài khoản đang đăng nhập
    const sub = document.getElementById('chatContextSubtitle');
    if (sub && muc1HoSo) {
        sub.innerText = `Thẻ BHYT: ${muc1HoSo.muc_huong_co_ban}% • ĐK ban đầu: ${muc1HoSo.noi_dang_ky_kcb}${muc1HoSo.du_5_nam_lien_tuc ? ' • Đủ 5 năm liên tục' : ''}`;
    }

    // Kiểm tra trạng thái kết nối Gemini Live API
    try {
        const stRes = await fetch('/api/chat-tro-ly/status');
        const st = await stRes.json();
        const badge = document.getElementById('chatEngineBadge');
        if (badge) {
            if (st.geminiConfigured) {
                badge.innerText = `✨ Gemini Live (${st.model})`;
                badge.className = 'text-[10px] px-2 py-0.5 rounded-full bg-emerald-500/25 text-emerald-200 border border-emerald-400/50 font-bold';
            } else {
                badge.innerText = '🤖 BHYT Smart AI (Gắn GEMINI_API_KEY trong .env để bật Gemini Live)';
                badge.className = 'text-[10px] px-2 py-0.5 rounded-full bg-amber-400/20 text-amber-200 border border-amber-300/40 font-semibold';
            }
        }
    } catch {}

    if (!chatInitialized) {
        resetChatbox();
        chatInitialized = true;
    }
    setTimeout(() => document.getElementById('chatInput')?.focus(), 100);
}

async function dichToaDoSangDiaChi(lat, lon) {
    try {
        const res = await fetch(`/api/map/reverse-geocode?lat=${encodeURIComponent(lat)}&lon=${encodeURIComponent(lon)}`);
        const data = await res.json();
        if (data && data.diaChiDep) {
            return data;
        }
    } catch {}
    return { diaChiDep: 'TP. Hồ Chí Minh', quan: '', duong: '', phuong: '', tinh: 'TP. Hồ Chí Minh' };
}

function layViTriChoChatbox() {
    const btn = document.getElementById('btnChatGPS');
    if (!navigator.geolocation) {
        return alert('Trình duyệt không hỗ trợ định vị GPS. Bạn cứ gõ tên quận (VD: "Tôi đang ở Quận 5") trong tin nhắn là AI hiểu ngay!');
    }
    if (btn) {
        btn.disabled = true;
        btn.classList.add('opacity-60', 'cursor-wait');
        btn.innerText = '📡 Bước 1/2: Lấy GPS...';
    }
    navigator.geolocation.getCurrentPosition(
        async (pos) => {
            try {
                const lat = pos.coords.latitude;
                const lon = pos.coords.longitude;
                if (btn) btn.innerText = '⏳ Bước 2/2: Đổi địa chỉ...';
                const rev = await dichToaDoSangDiaChi(lat, lon);
                mapUserGPS = { lat, lon, address: rev.diaChiDep, district: rev.quan || '' };
                if (rev.quan) mapSelectedDistrictName = rev.quan;
                if (btn) {
                    btn.innerText = `📍 ${rev.quan || 'Đã bật vị trí'}`;
                    btn.title = rev.diaChiDep;
                }
                const sub = document.getElementById('chatContextSubtitle');
                if (sub) {
                    const theShort = muc1HoSo ? `Thẻ ${muc1HoSo.muc_huong_co_ban}% (${muc1HoSo.noi_dang_ky_kcb}) • ` : '';
                    sub.innerText = `${theShort}Vị trí: ${rev.diaChiDep}`;
                }
                const chatBox = document.getElementById('chatBox');
                if (chatBox) {
                    chatBox.innerHTML += `
                        <div class="text-[11px] text-slate-600 bg-slate-50 border border-slate-200 rounded-xl px-3 py-2">
                            📍 Đã xác định vị trí của bạn tại: <strong class="text-slate-950">${escapeHTML(rev.diaChiDep)}</strong>. Bạn có thể hỏi bệnh viện gần nhất & chỉ đường Google Maps ngay bây giờ.
                        </div>`;
                    chatBox.scrollTop = chatBox.scrollHeight;
                }
            } finally {
                if (btn) {
                    btn.disabled = false;
                    btn.classList.remove('opacity-60', 'cursor-wait');
                }
            }
        },
        () => {
            if (btn) {
                btn.disabled = false;
                btn.classList.remove('opacity-60', 'cursor-wait');
                btn.innerText = '📍 Bật vị trí';
            }
            alert('Không lấy được vị trí GPS trình duyệt. Bạn cứ gõ tên Đường/Phường/Quận trong câu hỏi nhé!');
        },
        { enableHighAccuracy: true, timeout: 10000, maximumAge: 0 }
    );
}

function moBanDoTuChat(replyIdx, bvIdx) {
    const data = chatRepliesCache[replyIdx];
    const bv = data?.benhVienDeXuat?.[bvIdx];
    if (!bv) return;
    closeModal('modalChatbox');
    openModal('modalBanDoBV');
    khoiTaoLeafletMap(bv.vi_do || 10.8037, bv.kinh_do || 106.6951);
    document.getElementById('mapModalKhuVuc').value = bv.khuVuc || 'Thành phố Hồ Chí Minh';
    document.getElementById('mapModalTenBV').value = bv.tenBenhVien || '';
    mapSelectedDistrictName = bv.khuVuc || '';
    timBenhVienQuaMapAPI({ flashUserNode: false });
}

function resetChatbox() {
    chatHistory = [];
    chatRepliesCache = [];
    const hoTen = currentUser?.ho_ten || 'bạn';
    const theInfo = muc1HoSo
        ? `Thẻ của bạn: <strong class="text-slate-950">hưởng ${muc1HoSo.muc_huong_co_ban}%</strong> • Nơi ĐK ban đầu: <strong class="text-slate-950">${escapeHTML(muc1HoSo.noi_dang_ky_kcb)}</strong>${muc1HoSo.du_5_nam_lien_tuc ? ' • <strong class="text-slate-950">Đủ 5 năm liên tục</strong>' : ''}.`
        : 'Bạn có thể hỏi bất kỳ tình huống khám chữa bệnh hoặc quyền lợi BHYT nào.';

    const chatBox = document.getElementById('chatBox');
    chatBox.innerHTML = `
        <div class="flex items-start gap-2.5">
            <div class="w-7 h-7 rounded-full bg-slate-900 text-white flex items-center justify-center text-xs shrink-0">✨</div>
            <div class="bg-slate-50 border border-slate-200 text-slate-700 p-3.5 rounded-2xl rounded-tl-sm max-w-[88%] text-xs leading-relaxed space-y-1.5">
                <div>Xin chào <strong class="text-slate-950">${escapeHTML(hoTen)}</strong>!</div>
                <div>${theInfo}</div>
                <div>Hãy nhắn nhu cầu của bạn (VD: <strong class="text-slate-950">đang ở quận nào</strong>, <strong class="text-slate-950">khám/nhập viện bệnh gì</strong>, <strong class="text-slate-950">tính tổng chi phí dự kiến</strong>) — mình sẽ trả lời ngắn gọn và gắn nút <strong class="text-slate-950">Chỉ đường Google Maps</strong> tới bệnh viện hưởng BHYT tốt nhất.</div>
            </div>
        </div>
    `;
}

async function guiChat(presetText) {
    const input = document.getElementById('chatInput');
    const msg = (presetText || input.value).trim();
    if (!msg) return;
    input.value = '';

    const chatBox = document.getElementById('chatBox');
    const sendBtn = document.getElementById('btnSendChat');
    if (sendBtn) sendBtn.disabled = true;

    // 1. Hiển thị tin nhắn người dân (tối giản màu)
    chatBox.innerHTML += `
        <div class="flex justify-end items-start gap-2">
            <div class="bg-slate-900 text-white px-3.5 py-2.5 rounded-2xl rounded-tr-sm max-w-[82%] text-xs leading-relaxed">
                ${escapeHTML(msg)}
            </div>
            <div class="w-7 h-7 rounded-full bg-slate-200 text-slate-700 flex items-center justify-center text-xs font-bold shrink-0">👤</div>
        </div>`;

    // 2. Hiển thị hiệu ứng AI đang trả lời
    const typingId = 'typing-' + Date.now();
    chatBox.innerHTML += `
        <div id="${typingId}" class="flex items-start gap-2.5">
            <div class="w-7 h-7 rounded-full bg-slate-900 text-white flex items-center justify-center text-xs shrink-0 animate-pulse">✨</div>
            <div class="bg-slate-50 border border-slate-200 text-slate-600 px-3.5 py-2.5 rounded-2xl rounded-tl-sm text-xs flex items-center gap-2">
                <span class="inline-block w-1.5 h-1.5 rounded-full bg-slate-500 animate-bounce"></span>
                <span class="inline-block w-1.5 h-1.5 rounded-full bg-slate-500 animate-bounce" style="animation-delay:0.15s"></span>
                <span class="inline-block w-1.5 h-1.5 rounded-full bg-slate-500 animate-bounce" style="animation-delay:0.3s"></span>
                <span>Đang đối chiếu thẻ BHYT & bệnh viện phù hợp...</span>
            </div>
        </div>`;
    chatBox.scrollTop = chatBox.scrollHeight;

    try {
        const res = await fetch('/api/chat-tro-ly', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                message: msg,
                maDinhDanh: currentUser?.ma_lien_ket || '',
                userLocation: mapUserGPS || null,
                history: chatHistory
            })
        });
        const data = await res.json();
        document.getElementById(typingId)?.remove();

        if (data.error) {
            chatBox.innerHTML += `<div class="text-xs text-rose-800 bg-rose-50 border border-rose-200 p-2.5 rounded-xl">Lỗi: ${escapeHTML(data.error)}</div>`;
            return;
        }

        // Lưu lịch sử hội thoại đa lượt
        chatHistory.push({ role: 'user', text: msg });
        chatHistory.push({ role: 'model', text: data.traLoi });
        if (chatHistory.length > 14) chatHistory = chatHistory.slice(-14);

        const replyIdx = chatRepliesCache.push(data) - 1;
        const isGeminiLive = data.engine === 'GEMINI_LIVE';

        const badge = document.getElementById('chatEngineBadge');
        if (badge && isGeminiLive) {
            badge.innerText = `Gemini Live (${data.model})`;
            badge.className = 'text-[10px] px-2 py-0.5 rounded-full bg-white/15 text-white border border-white/20 font-medium';
        }

        // Khối tóm tắt chi phí (nếu có) — chỉ nhấn đậm số tiền & ghi rõ nguồn tham khảo
        const costHtml = data.tomTatChiPhi ? `
            <div class="bg-slate-50 border border-slate-200 rounded-xl p-3 space-y-2">
                <div class="text-[11px] font-bold text-slate-950 uppercase">Ước tính chi phí tham khảo</div>
                <div class="divide-y divide-slate-200 text-[11px]">
                    ${data.tomTatChiPhi.cacKhoan.map(k => `
                        <div class="py-1.5 flex flex-wrap justify-between gap-2">
                            <span class="text-slate-800 font-medium">${escapeHTML(k.muc)}</span>
                            <span class="text-slate-600">BHYT: <strong class="text-slate-900">${escapeHTML(k.bhytTra)}</strong> • Tự trả: <strong class="text-slate-950">${escapeHTML(k.tuTra)}</strong></span>
                        </div>
                    `).join('')}
                </div>
                ${data.tomTatChiPhi.tongTuTraDuKien ? `
                    <div class="pt-1.5 border-t border-slate-300 flex justify-between items-center text-xs">
                        <span class="text-slate-700 font-semibold">Tổng dự kiến tự chuẩn bị:</span>
                        <strong class="text-slate-950 text-sm">${escapeHTML(data.tomTatChiPhi.tongTuTraDuKien)}</strong>
                    </div>
                ` : ''}
                ${data.tomTatChiPhi.ghiChuNguon ? `<div class="text-[10px] text-slate-500">${escapeHTML(data.tomTatChiPhi.ghiChuNguon)}</div>` : ''}
            </div>
        ` : '';

        // Khối gợi ý bệnh viện + nút Chỉ đường Google Maps trực tiếp
        const hospitalsHtml = (Array.isArray(data.benhVienDeXuat) && data.benhVienDeXuat.length > 0) ? `
            <div class="space-y-1.5 pt-1">
                <div class="text-[11px] font-bold text-slate-950 uppercase">Bệnh viện đề xuất & Chỉ đường</div>
                ${data.benhVienDeXuat.map((bv, bvIdx) => `
                    <div class="p-2.5 rounded-xl border border-slate-200 bg-slate-50/70 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                        <div class="space-y-0.5 min-w-0">
                            <div class="font-bold text-slate-950 text-xs">${escapeHTML(bv.tenBenhVien)}</div>
                            <div class="text-[11px] text-slate-700">
                                <strong class="text-slate-950">${escapeHTML(bv.mucHuongUocTinh || bv.tuyenKham)}</strong>
                                ${bv.khoangCachKm !== null && bv.khoangCachKm !== undefined ? ` • Cách ${bv.khoangCachKm} km` : ''}
                            </div>
                            ${bv.diaChi ? `<div class="text-[10px] text-slate-500">${escapeHTML(bv.diaChi)}</div>` : ''}
                            ${bv.lyDoChon ? `<div class="text-[11px] text-slate-600">${escapeHTML(bv.lyDoChon)}</div>` : ''}
                        </div>
                        <div class="flex items-center gap-1.5 shrink-0">
                            <a href="${escapeHTML(bv.googleMapsUrl)}" target="_blank" rel="noopener noreferrer"
                                class="bg-sky-700 hover:bg-sky-800 text-white font-semibold px-3 py-1.5 rounded-lg text-[11px] whitespace-nowrap">
                                📍 Chỉ đường Google Maps
                            </a>
                            <button type="button" onclick="moBanDoTuChat(${replyIdx}, ${bvIdx})"
                                class="bg-white hover:bg-slate-100 text-slate-800 border border-slate-300 font-medium px-2.5 py-1.5 rounded-lg text-[11px] whitespace-nowrap">
                                Xem bản đồ
                            </button>
                        </div>
                    </div>
                `).join('')}
            </div>
        ` : '';

        const loaiDon = data.trangThaiThamDinh === 'DU_DIEU_KIEN_NOP_PHIEU' ? data.phanLoai?.loaiDon : null;
        const canCuHtml = (data.luatKhop && !data.laNgoaiPhamVi) ? `
            <div class="pt-0.5 space-y-1.5">
                ${data.lyDoAnNutNop ? `<div class="text-[11px] text-slate-600 bg-slate-50 border border-slate-200 rounded-lg px-2.5 py-1.5">${escapeHTML(data.lyDoAnNutNop)}</div>` : ''}
                <button type="button" onclick="moPopupLuatTuChat(${replyIdx})"
                    class="bg-white hover:bg-slate-100 text-slate-800 border border-slate-300 font-medium px-3 py-1 rounded-lg text-[11px]">
                    Xem căn cứ luật & Thông tư liên quan
                </button>
            </div>
        ` : '';

        chatBox.innerHTML += `
            <div class="flex items-start gap-2.5">
                <div class="w-7 h-7 rounded-full bg-slate-900 text-white flex items-center justify-center text-xs shrink-0">✨</div>
                <div class="bg-white border border-slate-200 text-slate-700 p-3.5 rounded-2xl rounded-tl-sm max-w-[92%] text-xs leading-relaxed space-y-2.5">
                    <div class="flex items-center justify-between gap-2 text-[10px] text-slate-400 border-b border-slate-100 pb-1">
                        <span class="font-semibold text-slate-600">
                            ${isGeminiLive ? `Gemini AI (${escapeHTML(data.model)})` : 'Trợ Lý AI BHYT'}
                        </span>
                        ${data.laNgoaiPhamVi ? '<span class="text-slate-600 font-medium">Ngoài phạm vi y tế</span>' : ''}
                    </div>

                    <div class="text-slate-700 leading-6">${formatMarkdownChat(data.traLoi)}</div>

                    ${costHtml}
                    ${hospitalsHtml}

                    ${loaiDon ? `
                        <div class="bg-slate-50 border border-slate-200 rounded-xl p-2.5 space-y-1.5">
                            <div class="text-[11px] text-slate-700">
                                Đủ điều kiện nộp phiếu: <strong class="text-slate-950">${escapeHTML(loaiDon)}</strong>
                            </div>
                            <div class="flex flex-wrap gap-1.5">
                                <button type="button" onclick="taoPhieuTuChat(${replyIdx})"
                                    class="bg-slate-900 hover:bg-slate-800 text-white font-semibold px-3 py-1 rounded-lg text-[11px]">
                                    Điền sẵn & Nộp phiếu này
                                </button>
                                ${data.luatKhop ? `
                                    <button type="button" onclick="moPopupLuatTuChat(${replyIdx})"
                                        class="bg-white hover:bg-slate-100 text-slate-800 border border-slate-300 font-medium px-2.5 py-1 rounded-lg text-[11px]">
                                        Xem căn cứ luật & Thông tư
                                    </button>
                                ` : ''}
                            </div>
                        </div>
                    ` : canCuHtml}
                </div>
            </div>`;
        chatBox.scrollTop = chatBox.scrollHeight;

        // Câu hỏi gợi ý nối tiếp (tối giản màu)
        document.getElementById('suggestedQuestions').innerHTML = (data.cauHoiGoiY || []).map(q => `
            <button type="button" onclick='guiChat(${JSON.stringify(q)})'
                class="text-xs bg-white hover:bg-slate-100 text-slate-800 border border-slate-300 px-3 py-1 rounded-full font-medium transition-colors">
                ${escapeHTML(q)}
            </button>
        `).join('');

        // Danh sách biểu mẫu gọn nhẹ
        document.getElementById('listBieuMauGoiY').innerHTML = (data.bieuMauLienQuan || []).map(bm => `
            <div class="p-2.5 border border-slate-200 rounded-lg bg-slate-50 flex justify-between items-center gap-2">
                <div>
                    <strong class="text-slate-900">${escapeHTML(bm.ten_bieu_mau)}</strong>
                    <span class="text-slate-500 ml-1">(${escapeHTML(bm.loai_thu_tuc)})</span>
                    <p class="text-slate-500 mt-0.5">${escapeHTML(bm.mo_ta_ngan)}</p>
                </div>
                <button type="button" onclick='chonBieuMau(${JSON.stringify(bm.ten_bieu_mau)}, ${JSON.stringify(loaiDon || NHOM_QUYEN_LOI_6[5].ten)}, ${JSON.stringify(bm.mo_ta_ngan)})'
                    class="bg-slate-900 hover:bg-slate-800 text-white px-2.5 py-1 rounded shrink-0 font-semibold">Dùng mẫu</button>
            </div>
        `).join('');
    } catch (err) {
        document.getElementById(typingId)?.remove();
        chatBox.innerHTML += `<div class="text-xs text-rose-800 bg-rose-50 border border-rose-200 p-2.5 rounded-xl">Không kết nối được máy chủ AI: ${escapeHTML(err.message)}</div>`;
    } finally {
        if (sendBtn) sendBtn.disabled = false;
    }
}

function moPopupLuatTuChat(replyIdx) {
    const data = chatRepliesCache[replyIdx];
    if (!data || !data.luatKhop) return;
    moPopupLuatTheoObj(data.luatKhop, data.doanBoiVang);
}

function taoPhieuTuChat(replyIdx) {
    const data = chatRepliesCache[replyIdx];
    if (!data || !data.phieuDeXuat) return;
    const p = data.phieuDeXuat;
    const nhomIdx = NHOM_QUYEN_LOI_6.findIndex(n => n.ten === p.loaiThu);
    if (nhomIdx >= 0) chonNhomQuyenLoi(nhomIdx, true);

    document.getElementById('inputLoaiThu').value = p.loaiThu;
    document.getElementById('inputNhanAIGoiY').value = p.loaiThu;
    document.getElementById('inputTieuDe').value = p.tieuDe;
    document.getElementById('inputNoiDung').value = p.noiDung;
    document.getElementById('popupAiBadge')?.classList.remove('hidden');

    closeModal('modalChatbox');
    openModal('modalGuiDon');
}

function chonBieuMau(tieuDe, loaiDon, moTa) {
    document.getElementById('inputLoaiThu').value = loaiDon;
    document.getElementById('inputNhanAIGoiY').value = loaiDon;
    document.getElementById('inputTieuDe').value = tieuDe;
    document.getElementById('inputNoiDung').value = `Yêu cầu thực hiện thủ tục: ${tieuDe}.\nChi tiết: ${moTa}`;
    closeModal('modalChatbox');
    openModal('modalGuiDon');
}

// ==========================================================
// MỤC 3A: CÁN BỘ TIẾP NHẬN (KIỂM DUYỆT AI, BỔ SUNG HS, PHẢN HỒI, BIỂU ĐỒ)
// ==========================================================
function badgeTrangThai(tt) {
    if (tt === 'Đã hoàn thành') return 'bg-emerald-100 text-emerald-800 border border-emerald-300';
    if (tt === 'Đang xử lý') return 'bg-sky-100 text-sky-800 border border-sky-300';
    if (tt === 'Yêu cầu bổ sung hồ sơ') return 'bg-red-100 text-red-800 border border-red-300';
    return 'bg-amber-100 text-amber-900 border border-amber-300';
}

async function loadDonThu() {
    if (danhSachCanBo.length === 0) {
        const cbRes = await fetch('/api/can-bo');
        danhSachCanBo = await cbRes.json();
    }

    const q = document.getElementById('cbSearch')?.value || '';
    const loai = document.getElementById('cbFilterLoai')?.value || '';
    const trangThai = document.getElementById('cbFilterTrangThai')?.value || '';
    const isDan = currentUser?.vai_tro === 'NGUOI_DAN';

    const params = new URLSearchParams();
    if (q) params.set('q', q);
    if (loai) params.set('loai', loai);
    if (trangThai) params.set('trangThai', trangThai);
    if (isDan && currentUser?.ma_lien_ket) params.set('maDinhDanh', currentUser.ma_lien_ket);

    const res = await fetch(`/api/don-thu?${params.toString()}`);
    const list = await res.json();

    // Danh sách đơn phía Người dân (Mục 2)
    const userDonList = document.getElementById('userDonList');
    if (userDonList) {
        userDonList.innerHTML = list.map(d => `
            <div class="p-3 border rounded-xl bg-slate-50 space-y-1.5">
                <div class="flex justify-between items-start gap-2">
                    <span class="font-bold text-teal-800">${escapeHTML(d.ma_don_thu)}</span>
                    <span class="px-2 py-0.5 rounded-full text-[10px] font-bold shrink-0 ${badgeTrangThai(d.trang_thai_hien_tai)}">
                        ${escapeHTML(d.trang_thai_hien_tai)}
                    </span>
                </div>
                <div class="font-semibold text-slate-900">${escapeHTML(d.tieu_de)}</div>
                <div class="text-[11px] text-teal-800 bg-teal-50 px-2 py-0.5 rounded inline-block">${escapeHTML(d.loai_thu)}</div>
                ${d.trang_thai_hien_tai === 'Yêu cầu bổ sung hồ sơ' && d.ghi_chu_moi_nhat ? `
                    <div class="text-[11px] text-red-800 bg-red-50 border border-red-200 p-2 rounded">
                        📎 ${escapeHTML(d.ghi_chu_moi_nhat)}
                    </div>
                ` : ''}
                ${d.ma_phieu_phan_hoi ? `
                    <div class="text-[11px] text-emerald-800 bg-emerald-50 border border-emerald-200 p-2 rounded">
                        ✓ Phiếu phản hồi <strong>${escapeHTML(d.ma_phieu_phan_hoi)}</strong>: ${escapeHTML(d.noi_dung_phan_hoi)}
                    </div>
                ` : ''}
                <div class="pt-1 flex justify-end">
                    <button type="button" onclick="moPopupChiTietDon('${escapeHTML(d.ma_don_thu)}')"
                        class="text-[11px] font-semibold text-teal-700 hover:underline">Xem chi tiết & lịch sử &rarr;</button>
                </div>
            </div>
        `).join('') || '<p class="text-slate-400">Chưa có phiếu/đơn nào được gửi.</p>';
    }

    // Bảng quản lý phía Cán bộ (Mục 3)
    const cbOptions = danhSachCanBo.map(c => `<option value="${escapeHTML(c.ma_can_bo)}">${escapeHTML(c.ten_can_bo)}</option>`).join('');
    const cbTableBody = document.getElementById('cbTableBody');
    if (cbTableBody) {
        cbTableBody.innerHTML = list.map(d => `
            <tr class="border-b hover:bg-slate-50 align-top">
                <td class="p-2.5 border font-bold text-teal-800 whitespace-nowrap">
                    <div>${escapeHTML(d.ma_don_thu)}</div>
                    <button type="button" onclick="moPopupChiTietDon('${escapeHTML(d.ma_don_thu)}')"
                        class="mt-1 text-[10px] font-semibold text-indigo-700 hover:underline">🔍 Chi tiết</button>
                </td>
                <td class="p-2.5 border max-w-[230px]">
                    <span class="px-2 py-0.5 rounded text-[11px] bg-teal-100 text-teal-900 font-semibold block mb-1">${escapeHTML(d.loai_thu)}</span>
                    <div class="flex flex-wrap items-center gap-1.5">
                        <span class="text-[10px] font-bold px-1.5 py-0.5 rounded ${d.da_kiem_duyet_ai ? 'bg-emerald-100 text-emerald-800' : 'bg-amber-100 text-amber-800'}">
                            ${d.da_kiem_duyet_ai ? '✓ Đã kiểm duyệt' : '🤖 AI gợi ý (Chờ duyệt)'}
                        </span>
                        <button type="button" onclick='moPopupKiemDuyetAI(${JSON.stringify({ ma_don_thu: d.ma_don_thu, loai_thu: d.loai_thu, nhan_ai_goi_y: d.nhan_ai_goi_y || d.loai_thu })})'
                            class="text-[10px] bg-slate-200 hover:bg-slate-300 text-slate-800 font-semibold px-2 py-0.5 rounded">
                            Kiểm duyệt AI
                        </button>
                    </div>
                </td>
                <td class="p-2.5 border whitespace-nowrap">
                    <div class="font-semibold">${escapeHTML(d.ten_nguoi_dan || d.ma_dinh_danh)}</div>
                    <div class="text-[10px] text-slate-500">CCCD: ${escapeHTML(d.ma_dinh_danh)}</div>
                </td>
                <td class="p-2.5 border max-w-[260px]">
                    <div class="font-semibold text-slate-900">${escapeHTML(d.tieu_de)}</div>
                    <div class="text-[11px] text-slate-500 line-clamp-2 mt-0.5">${escapeHTML(d.noi_dung)}</div>
                    ${d.hinh_anh ? `<a href="${escapeHTML(d.hinh_anh)}" target="_blank" class="inline-block mt-1 text-[10px] text-blue-700 underline font-semibold">📎 Xem chứng từ đính kèm</a>` : ''}
                </td>
                <td class="p-2.5 border whitespace-nowrap">
                    <span class="px-2 py-1 rounded-full text-[10px] font-bold ${badgeTrangThai(d.trang_thai_hien_tai)}">${escapeHTML(d.trang_thai_hien_tai)}</span>
                    ${d.ten_can_bo ? `<div class="text-[10px] text-slate-500 mt-1">Thụ lý: ${escapeHTML(d.ten_can_bo)}</div>` : ''}
                </td>
                <td class="p-2.5 border space-y-1.5 min-w-[165px]">
                    ${(d.trang_thai_hien_tai === 'Chờ tiếp nhận' || d.trang_thai_hien_tai === 'Yêu cầu bổ sung hồ sơ') ? `
                        <select id="sel-${escapeHTML(d.ma_don_thu)}" class="w-full border rounded px-1.5 py-1 text-[11px]">${cbOptions}</select>
                        <button type="button" onclick="tiepNhanDon('${escapeHTML(d.ma_don_thu)}')"
                            class="w-full bg-teal-700 hover:bg-teal-800 text-white px-2.5 py-1 rounded text-[11px] font-semibold">Phân công xử lý</button>
                    ` : ''}
                    ${d.trang_thai_hien_tai !== 'Đã hoàn thành' ? `
                        <button type="button" onclick="moPopupBoSung('${escapeHTML(d.ma_don_thu)}')"
                            class="w-full bg-amber-500 hover:bg-amber-600 text-white px-2.5 py-1 rounded text-[11px] font-semibold">📎 Yêu cầu bổ sung HS</button>
                    ` : ''}
                    ${d.trang_thai_hien_tai === 'Đang xử lý' ? `
                        <button type="button" onclick="moPopupPhanHoi('${escapeHTML(d.ma_don_thu)}', '${escapeHTML(d.ma_can_bo || currentUser?.ma_lien_ket || 'CB01')}')"
                            class="w-full bg-green-700 hover:bg-green-800 text-white px-2.5 py-1 rounded text-[11px] font-semibold">✓ Lập Phiếu Phản Hồi</button>
                    ` : ''}
                    ${d.trang_thai_hien_tai === 'Đã hoàn thành' ? `<span class="text-xs text-emerald-700 font-bold block">✓ Đã giải quyết</span>` : ''}
                </td>
            </tr>
        `).join('') || '<tr><td colspan="6" class="p-4 text-center text-slate-400">Không có đơn thư nào phù hợp bộ lọc.</td></tr>';
    }
}

async function tiepNhanDon(maDon) {
    const maCanBo = document.getElementById(`sel-${maDon}`).value;
    await fetch(`/api/don-thu/${maDon}/tiep-nhan`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ maCanBo })
    });
    loadDonThu();
}

function moPopupKiemDuyetAI(don) {
    document.getElementById('kd_maDon').value = don.ma_don_thu;
    document.getElementById('kd_labelDon').innerText = `Kiểm duyệt phân loại AI cho hồ sơ: ${don.ma_don_thu}`;
    document.getElementById('kd_nhanAI').innerText = don.nhan_ai_goi_y || don.loai_thu;
    document.getElementById('kd_loaiMoi').value = don.loai_thu;
    document.getElementById('kd_ghiChu').value = '';
    openModal('modalKiemDuyetAI');
}

async function submitKiemDuyetAI(e) {
    e.preventDefault();
    const maDon = document.getElementById('kd_maDon').value;
    const loaiThuMoi = document.getElementById('kd_loaiMoi').value;
    const ghiChu = document.getElementById('kd_ghiChu').value;
    const maCanBo = currentUser?.ma_lien_ket || 'CB01';

    await fetch(`/api/don-thu/${maDon}/kiem-duyet-ai`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ loaiThuMoi, maCanBo, ghiChu })
    });
    closeModal('modalKiemDuyetAI');
    loadDonThu();
}

function moPopupBoSung(maDon) {
    document.getElementById('bs_maDon').value = maDon;
    document.getElementById('bs_labelDon').innerText = `Yêu cầu công dân bổ sung chứng từ cho hồ sơ: ${maDon}`;
    document.getElementById('bs_ghiChu').value = '';
    document.querySelectorAll('.bs-check').forEach(cb => { cb.checked = false; });
    openModal('modalBoSungHoSo');
}

async function submitBoSungHoSo(e) {
    e.preventDefault();
    const maDon = document.getElementById('bs_maDon').value;
    const danhSachThieu = Array.from(document.querySelectorAll('.bs-check:checked')).map(cb => cb.value);
    const ghiChu = document.getElementById('bs_ghiChu').value.trim();
    if (danhSachThieu.length === 0 && !ghiChu) {
        return alert('Vui lòng chọn ít nhất 1 giấy tờ còn thiếu hoặc nhập ghi chú yêu cầu!');
    }

    await fetch(`/api/don-thu/${maDon}/bo-sung-ho-so`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
            maCanBo: currentUser?.ma_lien_ket || 'CB01',
            danhSachThieu,
            ghiChu
        })
    });
    closeModal('modalBoSungHoSo');
    loadDonThu();
}

function moPopupPhanHoi(maDon, maCanBo) {
    document.getElementById('ph_maDon').value = maDon;
    document.getElementById('ph_maCanBo').value = maCanBo;
    document.getElementById('ph_labelDon').innerText = `Đang lập phiếu phản hồi cho hồ sơ: ${maDon}`;
    document.getElementById('ph_noiDung').value = '';
    openModal('modalPhanHoi');
}

async function submitPhanHoi(e) {
    e.preventDefault();
    const maDon = document.getElementById('ph_maDon').value;
    const maCanBo = document.getElementById('ph_maCanBo').value;
    const tieuDe = document.getElementById('ph_tieuDe').value;
    const noiDung = document.getElementById('ph_noiDung').value;

    await fetch(`/api/don-thu/${maDon}/phan-hoi`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ maCanBo, tieuDe, noiDung })
    });
    closeModal('modalPhanHoi');
    loadDonThu();
}

async function moPopupChiTietDon(maDon) {
    const res = await fetch(`/api/don-thu/${encodeURIComponent(maDon)}/chi-tiet`);
    const data = await res.json();
    if (data.error) return alert(data.error);

    const d = data.donThu;
    document.getElementById('ct_title').innerText = `Chi Tiết Hồ Sơ ${d.ma_don_thu} — ${d.trang_thai_hien_tai}`;
    document.getElementById('ct_body').innerHTML = `
        <div class="bg-slate-50 p-3.5 rounded-xl border space-y-1.5">
            <div class="flex flex-wrap justify-between gap-2">
                <strong class="text-sm text-teal-900">${escapeHTML(d.tieu_de)}</strong>
                <span class="px-2 py-0.5 rounded-full text-[10px] font-bold ${badgeTrangThai(d.trang_thai_hien_tai)}">${escapeHTML(d.trang_thai_hien_tai)}</span>
            </div>
            <div><strong>Công dân:</strong> ${escapeHTML(d.ten_nguoi_dan || d.ma_dinh_danh)} (CCCD: ${escapeHTML(d.ma_dinh_danh)})</div>
            <div><strong>Phân loại chính thức:</strong> <span class="text-teal-800 font-semibold">${escapeHTML(d.loai_thu)}</span></div>
            <div><strong>Nội dung trình bày:</strong><pre class="whitespace-pre-wrap font-sans bg-white p-2.5 rounded border mt-1 text-slate-700">${escapeHTML(d.noi_dung)}</pre></div>
            ${d.hinh_anh ? `<div><a href="${escapeHTML(d.hinh_anh)}" target="_blank" class="text-blue-700 underline font-semibold">📎 Mở tệp chứng từ đính kèm</a></div>` : ''}
        </div>

        ${data.phieuPhanHoi.length > 0 ? `
            <div class="bg-emerald-50 p-3.5 rounded-xl border border-emerald-300 space-y-1.5">
                <div class="font-bold text-emerald-900">✓ Phiếu Phản Hồi Kết Quả</div>
                ${data.phieuPhanHoi.map(p => `
                    <div class="bg-white p-2.5 rounded border border-emerald-200">
                        <div class="font-bold">${escapeHTML(p.ma_phieu)} — ${escapeHTML(p.tieu_de)}</div>
                        <p class="mt-1 text-slate-700">${escapeHTML(p.noi_dung)}</p>
                        <div class="text-[10px] text-slate-500 mt-1">Cán bộ ký: ${escapeHTML(p.ten_can_bo || p.ma_can_bo || 'Bộ phận tiếp nhận')}</div>
                    </div>
                `).join('')}
            </div>
        ` : ''}

        <div class="space-y-2">
            <div class="font-bold text-slate-700 uppercase text-[11px]">Lịch sử tiếp nhận & xử lý hồ sơ:</div>
            <div class="space-y-1.5">
                ${data.lichSuXuLy.map(ls => `
                    <div class="p-2.5 rounded-lg border bg-white flex justify-between items-start gap-2">
                        <div>
                            <span class="font-bold text-teal-800">${escapeHTML(ls.trang_thai)}</span>
                            ${ls.ten_can_bo ? `<span class="text-slate-500"> (${escapeHTML(ls.ten_can_bo)})</span>` : ''}
                            <p class="text-slate-700 mt-0.5">${escapeHTML(ls.noi_dung_xu_ly)}</p>
                        </div>
                        <span class="text-[10px] text-slate-400 shrink-0">${new Date(ls.ngay_va_gio).toLocaleString('vi-VN')}</span>
                    </div>
                `).join('')}
            </div>
        </div>
    `;
    openModal('modalChiTietDon');
}

async function moPopupBieuDo() {
    openModal('modalBieuDo');
    const res = await fetch('/api/thong-ke');
    const data = await res.json();

    if (chartTTInstance) chartTTInstance.destroy();
    chartTTInstance = new Chart(document.getElementById('chartTrangThai'), {
        type: 'doughnut',
        data: {
            labels: data.theoTrangThai.map(i => i.nhan),
            datasets: [{ data: data.theoTrangThai.map(i => i.so_luong), backgroundColor: ['#f59e0b', '#0284c7', '#16a34a', '#dc2626', '#7c3aed'] }]
        },
        options: { responsive: true, maintainAspectRatio: false }
    });

    if (chartLVInstance) chartLVInstance.destroy();
    const chartDataLoai = (data.theoLoaiDon && data.theoLoaiDon.length > 0) ? data.theoLoaiDon : data.theoLinhVuc;
    chartLVInstance = new Chart(document.getElementById('chartLinhVuc'), {
        type: 'bar',
        data: {
            labels: chartDataLoai.map(i => i.nhan.length > 26 ? i.nhan.slice(0, 26) + '…' : i.nhan),
            datasets: [{ label: 'Số lượng hồ sơ', data: chartDataLoai.map(i => i.so_luong), backgroundColor: '#0f766e' }]
        },
        options: { responsive: true, maintainAspectRatio: false, scales: { y: { beginAtZero: true, ticks: { stepSize: 1 } } } }
    });
}

// ==========================================================
// DANH MỤC TỈNH/QUẬN DẠNG LIST + API BỆNH VIỆN + GPS SÁNG NODE (POPUP 13)
// ==========================================================
let leafletBeaconLayer = null;
let leafletBeaconTimer = null;
let hospitalMarkersByIdx = {};

function hieuUngSangNode(lat, lon, colorType = 'blue', durationMs = 4500) {
    if (typeof L === 'undefined' || !leafletMap) return;
    if (!leafletBeaconLayer) {
        leafletBeaconLayer = L.layerGroup().addTo(leafletMap);
    }
    leafletBeaconLayer.clearLayers();
    if (leafletBeaconTimer) clearTimeout(leafletBeaconTimer);

    const palette = {
        blue: { color: '#0284c7', bg: 'rgba(56,189,248,0.28)', glow: 'rgba(14,165,233,0.95)' },
        green: { color: '#059669', bg: 'rgba(16,185,129,0.28)', glow: 'rgba(16,185,129,0.95)' },
        amber: { color: '#d97706', bg: 'rgba(245,158,11,0.30)', glow: 'rgba(245,158,11,0.95)' }
    }[colorType] || { color: '#0284c7', bg: 'rgba(56,189,248,0.28)', glow: 'rgba(14,165,233,0.95)' };

    const icon = L.divIcon({
        className: '',
        iconSize: [36, 36],
        iconAnchor: [18, 18],
        html: `
            <div class="map-beacon-wrap" style="--beacon-color:${palette.color};--beacon-bg:${palette.bg};--beacon-glow:${palette.glow};">
                <span class="map-beacon-ring"></span>
                <span class="map-beacon-ring map-beacon-ring-2"></span>
                <span class="map-beacon-core"></span>
            </div>`
    });

    L.marker([Number(lat), Number(lon)], { icon, interactive: false, zIndexOffset: 1000 }).addTo(leafletBeaconLayer);

    leafletBeaconTimer = setTimeout(() => {
        leafletBeaconLayer?.clearLayers();
    }, durationMs);
}

let mapClickDebounceTimer = null;
let leafletCanvasRenderer = null;

function khoiTaoLeafletMap(lat = 10.7769, lon = 106.7009, forceResetView = false) {
    if (typeof L === 'undefined') return;
    if (!leafletMap) {
        leafletCanvasRenderer = L.canvas({ padding: 0.5 });
        leafletMap = L.map('leafletMapContainer', {
            preferCanvas: true,
            zoomControl: true,
            scrollWheelZoom: true,
            doubleClickZoom: true,
            zoomAnimation: true,
            fadeAnimation: true,
            markerZoomAnimation: true
        }).setView([lat, lon], 13);
        if (leafletMap.attributionControl) {
            leafletMap.attributionControl.setPrefix('🇻🇳 Bản đồ Y tế Việt Nam');
        }
        // Dùng maxNativeZoom: 18 giúp zoom gần tới mức 19 vẫn mượt, không bị lỗi ô trắng tile
        L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
            minZoom: 5,
            maxNativeZoom: 18,
            maxZoom: 19,
            keepBuffer: 4,
            attribution: '&copy; OpenStreetMap'
        }).addTo(leafletMap);
        leafletMarkersLayer = L.layerGroup().addTo(leafletMap);
        leafletBeaconLayer = L.layerGroup().addTo(leafletMap);

        // Chống xung đột giữa double-click để zoom và single-click để chốt vị trí trên bản đồ
        leafletMap.on('dblclick', () => {
            if (mapClickDebounceTimer) {
                clearTimeout(mapClickDebounceTimer);
                mapClickDebounceTimer = null;
            }
        });
        leafletMap.on('zoomstart', () => {
            if (mapClickDebounceTimer) {
                clearTimeout(mapClickDebounceTimer);
                mapClickDebounceTimer = null;
            }
        });

        // Bấm 1 lần lên bản đồ để chốt lại vị trí hiện tại chính xác (giữ nguyên mức zoom đang xem!)
        leafletMap.on('click', (ev) => {
            if (mapIsBusyLoading) return;
            if (mapClickDebounceTimer) clearTimeout(mapClickDebounceTimer);
            const { lat: cLat, lng: cLon } = ev.latlng;
            mapClickDebounceTimer = setTimeout(() => {
                mapClickDebounceTimer = null;
                xacDinhViTriVaCapNhatBenhVien(cLat, cLon, { manual: true, preserveZoom: true });
            }, 260);
        });
    } else if (forceResetView) {
        leafletMap.setView([lat, lon], 13, { animate: false });
    }
    setTimeout(() => leafletMap?.invalidateSize(), 120);
}

function hienThongBaoGPS(msg) {
    const box = document.getElementById('mapGpsHint');
    const txt = document.getElementById('mapGpsHintText');
    if (box && txt) {
        txt.innerText = msg;
        box.classList.remove('hidden');
    }
}

async function moPopupBanDoBV(provinceCode = 79, autoGPS = false) {
    openModal('modalBanDoBV');
    khoiTaoLeafletMap();

    if (autoGPS) {
        // Khóa ngay thanh tìm kiếm & chạy đủ quy trình GPS -> Đổi địa chỉ -> Tải cơ sở y tế (không bỏ bước nào)
        setMapControlsLoading(true, {
            isGPS: true,
            areaText: '⏳ Đang khởi tạo định vị GPS...',
            apiText: '⏳ Đang chờ xác định vị trí hiện tại...',
            badgeText: '📡 Đang định vị...',
            listTitle: 'Đang chuẩn bị lấy tọa độ vị trí hiện tại...',
            listMessage: 'Hệ thống sẽ chuyển tọa độ sang Đường/Phường/Quận trước rồi mới cập nhật danh sách cơ sở y tế gần nhất.'
        });
        await taiQuanHuyenTheoTinh(provinceCode || mapCurrentProvince.code || 79);
        quetQuanhViTriCuaToi({ forceStart: true });
        return;
    }

    await taiQuanHuyenTheoTinh(provinceCode || mapCurrentProvince.code || 79);

    const inputKV = document.getElementById('mapModalKhuVuc');
    if (!inputKV.value.trim()) {
        inputKV.value = muc1HoSo?.khu_vuc_sinh_song || muc1HoSo?.dia_chi || 'Quận Bình Thạnh, Thành phố Hồ Chí Minh';
    }
    timBenhVienQuaMapAPI();
}

let mapAllProvincesCache = [];
let mapDropdownTab = 'DISTRICTS'; // 'DISTRICTS' | 'PROVINCES'
let mapFetchSeq = 0;
let mapIsBusyLoading = false;

function setMapControlsLoading(isLoading, opts = {}) {
    mapIsBusyLoading = Boolean(isLoading);
    const inputKV = document.getElementById('mapModalKhuVuc');
    const btnKV = document.getElementById('btnToggleDiaGioiList');
    const badgeProv = document.getElementById('mapCurrentProvinceName');
    const inputBV = document.getElementById('mapModalTenBV');
    const btnBV = document.getElementById('btnToggleBVList');
    const btnSearch = document.getElementById('btnSearchMapModal');
    const btnGPS = document.getElementById('btnGPSLocation');
    const listEl = document.getElementById('mapHospitalResults');
    const countEl = document.getElementById('mapHospitalCount');

    const lockTargets = [inputKV, btnKV, inputBV, btnBV, btnSearch, btnGPS];
    if (isLoading) {
        anGoiYDiaGioi();
        anListBenhVienAPI();
        lockTargets.forEach(el => {
            if (!el) return;
            el.disabled = true;
            el.classList.add('opacity-60', 'cursor-wait');
        });
        if (inputKV) {
            inputKV.classList.add('bg-slate-100', 'text-slate-600');
            if (opts.areaText !== undefined) inputKV.value = opts.areaText;
        }
        if (btnKV) btnKV.innerHTML = '⏳';
        if (badgeProv) badgeProv.innerText = opts.badgeText || '⏳ Đang cập nhật...';
        if (inputBV) {
            inputBV.classList.add('bg-slate-100', 'text-slate-600');
            inputBV.value = opts.apiText || '⏳ Đang tải danh sách cơ sở y tế từ API...';
        }
        if (btnBV) btnBV.innerHTML = '⏳';
        if (btnSearch) btnSearch.innerHTML = '⏳ Đang tải...';
        if (btnGPS && opts.isGPS) btnGPS.innerHTML = '📡 Định vị...';
        if (countEl) countEl.innerText = '⏳ Đang tải...';
        if (listEl) {
            listEl.innerHTML = `
                <div class="p-6 text-center text-xs text-slate-600 space-y-2 animate-pulse">
                    <div class="font-bold text-slate-900">⏳ ${escapeHTML(opts.listTitle || 'Đang đồng bộ vị trí & dữ liệu cơ sở y tế...')}</div>
                    <div class="text-[11px] text-slate-500">${escapeHTML(opts.listMessage || 'Vui lòng đợi hoàn tất cập nhật khu vực và danh sách bệnh viện trước khi chọn tiếp.')}</div>
                </div>
            `;
        }
    } else {
        lockTargets.forEach(el => {
            if (!el) return;
            el.disabled = false;
            el.classList.remove('opacity-60', 'cursor-wait');
        });
        if (inputKV) {
            inputKV.classList.remove('bg-slate-100', 'text-slate-600');
            if (opts.finalAreaValue !== undefined) inputKV.value = opts.finalAreaValue;
        }
        if (btnKV) btnKV.innerHTML = '📋 List ▾';
        if (badgeProv) {
            badgeProv.innerText = mapSelectedDistrictName || mapCurrentProvince.name || 'Thành phố Hồ Chí Minh';
        }
        if (inputBV) {
            inputBV.classList.remove('bg-slate-100', 'text-slate-600');
            inputBV.value = opts.finalBvValue !== undefined ? opts.finalBvValue : '';
            inputBV.placeholder = mapSearchHospitals.length > 0
                ? `Bấm hoặc gõ lọc trong ${mapSearchHospitals.length} cơ sở y tế...`
                : 'Bấm hoặc gõ lọc list bệnh viện...';
        }
        if (btnBV) btnBV.innerHTML = '▼';
        if (btnSearch) btnSearch.innerHTML = '🔍 Quét Map';
        if (btnGPS) btnGPS.innerHTML = '📍 Vị trí tôi';
    }
}

function toggleDropdownDiaGioi() {
    if (mapIsBusyLoading) return;
    const dd = document.getElementById('mapDiaGioiDropdown');
    if (!dd) return;
    if (!dd.classList.contains('hidden')) {
        anGoiYDiaGioi();
    } else {
        moDropdownDiaGioi('DISTRICTS');
    }
}

async function moDropdownDiaGioi(mode = 'AUTO') {
    if (mapIsBusyLoading) return;
    const q = (document.getElementById('mapModalKhuVuc')?.value || '').trim();
    if (mode === 'AUTO' && q && !q.includes(',')) {
        goiYDiaGioiLive();
        return;
    }
    mapDropdownTab = mode === 'PROVINCES' ? 'PROVINCES' : 'DISTRICTS';
    if (mapDropdownTab === 'PROVINCES' && mapAllProvincesCache.length === 0) {
        const res = await fetch('/api/dia-gioi/tinh-thanh');
        const data = await res.json();
        mapAllProvincesCache = data.provinces || [];
    }
    renderDropdownListDiaGioi();
}

function renderDropdownListDiaGioi() {
    const dd = document.getElementById('mapDiaGioiDropdown');
    if (!dd) return;

    const headerTabs = `
        <div class="sticky top-0 z-10 bg-slate-100 border-b border-slate-200 p-1.5 flex gap-1 text-[11px] font-bold">
            <button type="button" onmousedown="event.preventDefault(); moDropdownDiaGioi('DISTRICTS')"
                class="flex-1 py-1.5 px-2 rounded-lg transition-colors ${mapDropdownTab === 'DISTRICTS' ? 'bg-teal-800 text-amber-300 shadow-xs' : 'bg-white text-slate-600 hover:bg-teal-50'}">
                📍 Quận / Huyện (${mapCurrentDistricts.length})
            </button>
            <button type="button" onmousedown="event.preventDefault(); moDropdownDiaGioi('PROVINCES')"
                class="flex-1 py-1.5 px-2 rounded-lg transition-colors ${mapDropdownTab === 'PROVINCES' ? 'bg-teal-800 text-amber-300 shadow-xs' : 'bg-white text-slate-600 hover:bg-teal-50'}">
                🏛️ 63 Tỉnh / Thành phố
            </button>
        </div>`;

    let rowsHtml = '';
    if (mapDropdownTab === 'PROVINCES') {
        rowsHtml = mapAllProvincesCache.map((p, idx) => {
            const active = p.code === mapCurrentProvince.code;
            return `
                <button type="button" onmousedown="event.preventDefault(); chonTinhTuDropdown(${p.code}, '${escapeHTML(p.name)}')"
                    class="w-full text-left px-3 py-2 flex justify-between items-center gap-2 transition-colors ${active ? 'bg-teal-50 font-bold text-teal-900' : 'hover:bg-teal-50/70 text-slate-800'}">
                    <span class="text-xs"><span class="text-slate-400 mr-1.5">${idx + 1}.</span>🏛️ ${escapeHTML(p.name)}</span>
                    <span class="text-[10px] text-slate-500 shrink-0">${p.so_quan_huyen} quận/huyện ›</span>
                </button>`;
        }).join('');
    } else {
        rowsHtml = `
            <button type="button" onmousedown="event.preventDefault(); chonToanTinh()"
                class="w-full text-left px-3 py-2 bg-emerald-50/60 hover:bg-emerald-100 text-emerald-900 font-bold text-xs flex justify-between items-center">
                <span>🌐 Toàn bộ ${escapeHTML(mapCurrentProvince.name)}</span>
                <span class="text-[10px]">Xem tất cả ›</span>
            </button>
            ${mapCurrentDistricts.map((d, idx) => {
                const active = normalizeClient(d.name) === normalizeClient(mapSelectedDistrictName);
                return `
                    <button type="button" onmousedown="event.preventDefault(); chonQuanHuyen('${escapeHTML(d.name)}')"
                        class="w-full text-left px-3 py-2 flex justify-between items-center gap-2 transition-colors ${active ? 'bg-emerald-700 text-white font-bold' : 'hover:bg-emerald-50 text-slate-800'}">
                        <span class="text-xs"><span class="opacity-60 mr-1.5">${idx + 1}.</span>📍 ${escapeHTML(d.name)}</span>
                        <span class="text-[10px] shrink-0">${active ? '✓ Đang chọn' : 'Xem bệnh viện ›'}</span>
                    </button>`;
            }).join('')}`;
    }

    dd.innerHTML = `${headerTabs}<div class="divide-y divide-slate-100">${rowsHtml}</div>`;
    dd.classList.remove('hidden');
}

async function chonTinhTuDropdown(code, name) {
    if (mapIsBusyLoading) return;
    const reqSeq = ++mapFetchSeq;
    mapSelectedDistrictName = '';
    mapUserGPS = null;
    setMapControlsLoading(true, {
        areaText: `⏳ Đang chuyển sang ${name}...`,
        apiText: `⏳ Đang tải danh sách cơ sở y tế tại ${name}...`,
        badgeText: '⏳ Đang tải tỉnh...',
        listTitle: `Đang tải Quận/Huyện & cơ sở y tế tại ${name}...`,
        listMessage: 'Hệ thống đang cập nhật danh mục hành chính và danh sách bệnh viện theo khu vực mới.'
    });
    await taiQuanHuyenTheoTinh(code);
    if (reqSeq !== mapFetchSeq) return;
    mapDropdownTab = 'DISTRICTS';
    await timBenhVienQuaMapAPI({
        keepInputAddress: name,
        clearHospitalSearch: true,
        skipInitialLock: true,
        reqSeq
    });
}

async function taiQuanHuyenTheoTinh(code = 79) {
    const res = await fetch(`/api/dia-gioi/tinh-thanh/${encodeURIComponent(code)}/quan-huyen`);
    const data = await res.json();
    if (data.error) return;

    mapCurrentProvince = data.province || { code: 79, name: 'Thành phố Hồ Chí Minh' };
    mapCurrentDistricts = data.districts || [];

    if (!mapIsBusyLoading) {
        document.getElementById('mapCurrentProvinceName').innerText = mapSelectedDistrictName || mapCurrentProvince.name;
    }
    const badge = document.getElementById('mapDiaGioiApiBadge');
    if (badge) badge.innerText = data.apiOnline ? '🌐 Provinces API' : '🗄️ Danh mục chuẩn';
}

function renderDistrictChips() {
    // Giữ tương thích nếu nơi khác gọi
}

async function chonQuanHuyen(districtName) {
    if (mapIsBusyLoading) return;
    mapSelectedDistrictName = districtName;
    mapUserGPS = null;
    anGoiYDiaGioi();
    const targetArea = `${districtName}, ${mapCurrentProvince.name}`;
    await timBenhVienQuaMapAPI({
        keepInputAddress: targetArea,
        clearHospitalSearch: true,
        openHospitalDropdown: true,
        areaLoadingText: `⏳ Đang chuyển sang ${districtName}...`
    });
}

async function chonToanTinh() {
    if (mapIsBusyLoading) return;
    mapSelectedDistrictName = '';
    mapUserGPS = null;
    anGoiYDiaGioi();
    await timBenhVienQuaMapAPI({
        keepInputAddress: mapCurrentProvince.name,
        clearHospitalSearch: true,
        areaLoadingText: `⏳ Đang tải toàn bộ ${mapCurrentProvince.name}...`
    });
}

// === DROPDOWN LIST BỆNH VIỆN TỪ API ===
function nhanNguonBV(nguon) {
    if (nguon === 'OPENDATA_TPHCM') return '🏛️ Sở Y tế TP.HCM';
    if (nguon === 'OPENDATA_BO_YTE') return '🏥 Bộ Y tế / TP';
    if (nguon === 'MAP_API_OSM') return '📍 Bản đồ';
    if (nguon === 'JSON_DATASET') return '📋 Dữ liệu chuẩn';
    return '🏥 Hệ thống';
}

function hienListBenhVienAPI() {
    if (mapIsBusyLoading) return;
    const dd = document.getElementById('mapBenhVienDropdown');
    const q = normalizeClient(document.getElementById('mapModalTenBV')?.value || '');
    if (!dd) return;

    const filtered = mapSearchHospitals
        .map((bv, idx) => ({ bv, idx }))
        .filter(({ bv }) => !q || normalizeClient(bv.ten_benh_vien).includes(q) || normalizeClient(bv.tuyen_kham).includes(q));

    const displayList = filtered.slice(0, 120);
    if (filtered.length === 0) {
        dd.innerHTML = `<div class="p-3 text-xs text-slate-400">Chưa có cơ sở y tế khớp "${escapeHTML(document.getElementById('mapModalTenBV')?.value || '')}" — bấm <strong>🔍 Quét Map</strong> để tìm mới qua API.</div>`;
    } else {
        dd.innerHTML = `
            <div class="px-3 py-1.5 bg-emerald-50 text-[10px] font-bold text-emerald-900 uppercase sticky top-0 border-b">
                Danh sách ${filtered.length} cơ sở y tế tại ${escapeHTML(mapSelectedDistrictName || mapCurrentProvince.name)}${filtered.length > 120 ? ' (đang hiển thị 120 đầu — gõ tên để lọc)' : ''}
            </div>
            ${displayList.map(({ bv, idx }) => `
                <button type="button" onmousedown="event.preventDefault(); chonBenhVienTuDropdown(${idx})"
                    class="w-full text-left px-3 py-2 hover:bg-emerald-50 flex justify-between items-center gap-2 transition-colors">
                    <div class="min-w-0">
                        <div class="font-bold text-slate-900 text-xs truncate">
                            🏥 ${escapeHTML(bv.ten_benh_vien)}
                        </div>
                        <div class="text-[10px] text-slate-500">
                            ${escapeHTML(bv.tuyen_kham)} • ${mapUserGPS && bv.toa_do_chinh_xac !== false ? `Cách <strong>${bv.khoang_cach_km} km</strong>` : escapeHTML(bv.khu_vuc || 'TP.HCM')} • ${nhanNguonBV(bv.nguon)}
                        </div>
                    </div>
                    <span class="px-2 py-0.5 rounded-full text-[9px] font-bold shrink-0 ${bv.dung_tuyen
                        ? 'bg-emerald-100 text-emerald-800 border border-emerald-300'
                        : 'bg-amber-100 text-amber-900 border border-amber-300'}">
                        ${bv.dung_tuyen ? 'Đúng tuyến' : 'Trái tuyến'}
                    </span>
                </button>
            `).join('')}
        `;
    }
    dd.classList.remove('hidden');
}

function anListBenhVienAPI() {
    document.getElementById('mapBenhVienDropdown')?.classList.add('hidden');
}

function toggleListBenhVienAPI() {
    if (mapIsBusyLoading) return;
    const dd = document.getElementById('mapBenhVienDropdown');
    if (!dd) return;
    if (dd.classList.contains('hidden')) hienListBenhVienAPI();
    else anListBenhVienAPI();
}

function chonBenhVienTuDropdown(idx) {
    if (mapIsBusyLoading) return;
    const bv = mapSearchHospitals[idx];
    if (!bv) return;
    document.getElementById('mapModalTenBV').value = bv.ten_benh_vien;
    anListBenhVienAPI();
    focusMarkerTrenMap(idx);
}

// Gõ từng chữ cái -> hiện ngay các Tỉnh/Thành phố & Quận/Huyện khớp ngay bên dưới thanh tìm kiếm
function goiYDiaGioiLive() {
    if (mapIsBusyLoading) return;
    // Người dùng tự gõ khu vực khác -> bỏ neo GPS cũ để không bị dính quận cũ
    mapUserGPS = null;
    mapSelectedDistrictName = '';
    clearTimeout(diaGioiDebounceTimer);
    diaGioiDebounceTimer = setTimeout(async () => {
        const q = document.getElementById('mapModalKhuVuc')?.value.trim() || '';
        const dropdown = document.getElementById('mapDiaGioiDropdown');
        if (!dropdown) return;

        if (!q) {
            moDropdownDiaGioi('DISTRICTS');
            return;
        }

        const params = new URLSearchParams({ q, provinceCode: String(mapCurrentProvince.code || 79) });
        const res = await fetch(`/api/dia-gioi/goi-y?${params.toString()}`);
        const data = await res.json();
        mapSuggestionsCache = data.suggestions || [];

        if (mapSuggestionsCache.length === 0) {
            dropdown.innerHTML = `<div class="p-3 text-xs text-slate-400">Không tìm thấy tỉnh/quận khớp "${escapeHTML(q)}" — bấm Enter hoặc <strong>🔍 Quét Map</strong> để tìm tự do.</div>`;
        } else {
            dropdown.innerHTML = `
                <div class="px-3 py-1.5 bg-teal-50 text-[10px] font-bold text-teal-900 uppercase sticky top-0 border-b">
                    Gợi ý Tỉnh/Thành & Quận khớp "${escapeHTML(q)}" (${mapSuggestionsCache.length})
                </div>
                <div class="divide-y divide-slate-100">
                    ${mapSuggestionsCache.map((item, idx) => `
                        <button type="button" onmousedown="event.preventDefault(); chonGoiYDiaGioi(${idx})"
                            class="w-full text-left px-3 py-2 hover:bg-teal-50 flex justify-between items-center gap-2 transition-colors">
                            <div>
                                <div class="font-semibold text-slate-900 text-xs">
                                    ${item.type === 'PROVINCE' ? '🏛️' : '📍'} ${escapeHTML(item.label)}
                                </div>
                                <div class="text-[10px] text-slate-500">${escapeHTML(item.subLabel)}</div>
                            </div>
                            <span class="text-[10px] px-2 py-0.5 rounded-full font-bold shrink-0 ${item.type === 'PROVINCE'
                                ? 'bg-teal-100 text-teal-900'
                                : 'bg-emerald-100 text-emerald-900'}">
                                ${item.type === 'PROVINCE' ? 'Tỉnh / TP' : 'Quận / Huyện'}
                            </span>
                        </button>
                    `).join('')}
                </div>`;
        }
        dropdown.classList.remove('hidden');
    }, 100);
}

function anGoiYDiaGioi() {
    document.getElementById('mapDiaGioiDropdown')?.classList.add('hidden');
}

async function chonGoiYDiaGioi(idx) {
    if (mapIsBusyLoading) return;
    const item = mapSuggestionsCache[idx];
    if (!item) return;
    mapUserGPS = null;

    if (item.type === 'PROVINCE') {
        await chonTinhTuDropdown(item.provinceCode, item.provinceName);
    } else {
        const reqSeq = ++mapFetchSeq;
        anGoiYDiaGioi();
        mapSelectedDistrictName = item.districtName;
        const targetArea = `${item.districtName}, ${item.provinceName}`;
        setMapControlsLoading(true, {
            areaText: `⏳ Đang chuyển sang ${item.districtName}...`,
            apiText: `⏳ Đang tải danh sách cơ sở y tế tại ${item.districtName}...`,
            badgeText: '⏳ Đang cập nhật...',
            listTitle: `Đang tải cơ sở y tế tại ${item.districtName}...`,
            listMessage: 'Vui lòng đợi cập nhật danh sách bệnh viện theo khu vực vừa chọn.'
        });
        if (item.provinceCode !== mapCurrentProvince.code) {
            await taiQuanHuyenTheoTinh(item.provinceCode);
            if (reqSeq !== mapFetchSeq) return;
        }
        await timBenhVienQuaMapAPI({
            keepInputAddress: targetArea,
            clearHospitalSearch: true,
            openHospitalDropdown: true,
            skipInitialLock: true,
            reqSeq
        });
    }
}

// Đóng các dropdown khi click ra ngoài (không đóng nếu đang bấm nút List / ▼)
document.addEventListener('click', (e) => {
    const inputKV = document.getElementById('mapModalKhuVuc');
    const btnKV = document.getElementById('btnToggleDiaGioiList');
    const ddKV = document.getElementById('mapDiaGioiDropdown');
    if (ddKV && !ddKV.contains(e.target) && e.target !== inputKV && !btnKV?.contains(e.target)) anGoiYDiaGioi();

    const inputBV = document.getElementById('mapModalTenBV');
    const btnBV = document.getElementById('btnToggleBVList');
    const ddBV = document.getElementById('mapBenhVienDropdown');
    if (ddBV && !ddBV.contains(e.target) && e.target !== inputBV && !btnBV?.contains(e.target)) anListBenhVienAPI();
});

// QUY TRÌNH 2 BƯỚC CHUẨN LOGIC CHO VỊ TRÍ GPS / CLICK BẢN ĐỒ / KÉO THẢ ĐỐM XANH:
// Bước 1: Chuyển tọa độ -> địa chỉ thực tế (Đường, Phường, Quận/Huyện, TP.HCM) & cập nhật thanh khu vực
// Bước 2: Dùng đúng Quận/Huyện vừa xác định để tải toàn bộ cơ sở y tế trong khu vực + tính khoảng cách gần vị trí nhất -> mở khóa list cho chọn tiếp
async function xacDinhViTriVaCapNhatBenhVien(lat, lon, opts = {}) {
    const reqSeq = opts.reqSeq || ++mapFetchSeq;
    const isWifiInaccurate = Boolean(opts.isWifiInaccurate);
    const accuracyMeters = opts.accuracy || 0;

    setMapControlsLoading(true, {
        isGPS: true,
        areaText: '⏳ Bước 1/2: Đang chuyển tọa độ sang Đường, Phường, Quận...',
        apiText: '⏳ Đang chờ xác định khu vực hiện tại...',
        badgeText: '📡 Bước 1/2...',
        listTitle: 'Bước 1/2: Đang chuyển đổi tọa độ sang khu vực hiện tại...',
        listMessage: 'Hệ thống đang xác định tên Đường, Phường, Quận/Huyện trước khi quét bệnh viện gần bạn nhất.'
    });

    hienThongBaoGPS(
        isWifiInaccurate
            ? `⚠️ Trình duyệt máy tính định vị qua Wi-Fi (sai số ±${accuracyMeters}m). Bước 1/2: Đang chuyển đổi tọa độ sang địa chỉ...`
            : '📍 Bước 1/2: Đang chuyển đổi tọa độ sang địa chỉ hiện tại (Đường, Phường, Quận/Huyện)...'
    );

    let resolvedDistrict = '';
    let resolvedProvince = 'TP. Hồ Chí Minh';
    let resolvedAddress = '';

    try {
        const revResp = await fetch(`/api/map/reverse-geocode?lat=${encodeURIComponent(lat)}&lon=${encodeURIComponent(lon)}`);
        const revData = await revResp.json();
        if (reqSeq !== mapFetchSeq) return;
        if (revData && revData.success) {
            resolvedDistrict = (revData.quan || '').trim();
            resolvedProvince = (revData.tinh || 'TP. Hồ Chí Minh').trim();
            resolvedAddress = (revData.diaChiDep || (resolvedDistrict ? `${resolvedDistrict}, ${resolvedProvince}` : resolvedProvince)).trim();
        }
    } catch {
        if (reqSeq !== mapFetchSeq) return;
    }

    const displayAddr = resolvedAddress || (resolvedDistrict ? `${resolvedDistrict}, ${resolvedProvince}` : 'TP. Hồ Chí Minh');
    mapUserGPS = {
        lat,
        lon,
        address: displayAddr,
        district: resolvedDistrict,
        accuracy: accuracyMeters,
        isWifiInaccurate,
        manual: Boolean(opts.manual)
    };
    mapSelectedDistrictName = resolvedDistrict;

    // Cập nhật ngay khu vực đã xác định xong ở Bước 1, vẫn giữ khóa thanh API trong khi chạy Bước 2
    setMapControlsLoading(true, {
        isGPS: true,
        areaText: displayAddr,
        apiText: `⏳ Bước 2/2: Đang quét cơ sở y tế tại ${resolvedDistrict || resolvedProvince}...`,
        badgeText: `⏳ ${resolvedDistrict || resolvedProvince}`,
        listTitle: `Bước 2/2: Đang tìm cơ sở y tế tại ${resolvedDistrict || resolvedProvince}...`,
        listMessage: `Đã xác định bạn đang ở ${displayAddr}. Đang tải danh sách bệnh viện & xếp gần vị trí hiện tại nhất.`
    });

    await timBenhVienQuaMapAPI({
        flashUserNode: Boolean(opts.flashUserNode),
        preserveZoom: Boolean(opts.preserveZoom),
        nearbyOnly: true,
        resolvedDistrict,
        resolvedAddress: displayAddr,
        resolvedProvince,
        keepInputAddress: displayAddr,
        clearHospitalSearch: true,
        skipInitialLock: true,
        reqSeq
    });
}

function quetQuanhViTriCuaToi(opts = {}) {
    if (mapIsBusyLoading && !opts.forceStart) return;
    const prevArea = (document.getElementById('mapModalKhuVuc')?.value || '').startsWith('⏳')
        ? (mapSelectedDistrictName ? `${mapSelectedDistrictName}, ${mapCurrentProvince.name}` : mapCurrentProvince.name)
        : (document.getElementById('mapModalKhuVuc')?.value || '');
    const prevBv = (document.getElementById('mapModalTenBV')?.value || '').startsWith('⏳')
        ? ''
        : (document.getElementById('mapModalTenBV')?.value || '');
    const reqSeq = ++mapFetchSeq;

    setMapControlsLoading(true, {
        isGPS: true,
        areaText: '⏳ Đang lấy tín hiệu GPS từ thiết bị...',
        apiText: '⏳ Đang chờ định vị vị trí của bạn...',
        badgeText: '📡 Đang định vị...',
        listTitle: 'Đang lấy tọa độ vị trí hiện tại từ trình duyệt...',
        listMessage: 'Sau khi có tọa độ, hệ thống sẽ chuyển thành Quận/Huyện rồi cập nhật danh sách bệnh viện gần bạn nhất.'
    });

    if (!navigator.geolocation) {
        setMapControlsLoading(false, { finalAreaValue: prevArea, finalBvValue: prevBv });
        hienThongBaoGPS('⚠️ Trình duyệt không hỗ trợ GPS — vui lòng chọn Quận/Huyện ở ô tìm kiếm hoặc bấm 1 lần trực tiếp lên vị trí của bạn trên bản đồ (hệ thống không gán vị trí giả).');
        return;
    }

    navigator.geolocation.getCurrentPosition(
        (pos) => {
            if (reqSeq !== mapFetchSeq) return;
            const acc = Math.round(pos.coords.accuracy || 0);
            const isWifiInaccurate = acc > 300;
            xacDinhViTriVaCapNhatBenhVien(pos.coords.latitude, pos.coords.longitude, {
                accuracy: acc,
                isWifiInaccurate,
                flashUserNode: true,
                reqSeq
            });
        },
        (err) => {
            if (reqSeq !== mapFetchSeq) return;
            setMapControlsLoading(false, { finalAreaValue: prevArea, finalBvValue: prevBv });
            const reason = err?.code === 1
                ? 'Bạn chưa cấp quyền vị trí cho trình duyệt'
                : 'Không lấy được tín hiệu GPS từ thiết bị';
            hienThongBaoGPS(`⚠️ ${reason} — vui lòng chọn Quận/Huyện (VD: Thành phố Thủ Đức) hoặc bấm 1 lần trực tiếp lên vị trí của bạn trên bản đồ để xem toàn bộ bệnh viện.`);
        },
        { enableHighAccuracy: true, timeout: 10000, maximumAge: 0 }
    );
}

async function timBenhVienQuaMapAPI(opts = {}) {
    const reqSeq = opts.reqSeq || ++mapFetchSeq;
    const rawInputKV = (document.getElementById('mapModalKhuVuc')?.value || '').trim();
    const rawInputBV = (document.getElementById('mapModalTenBV')?.value || '').trim();

    const finalInputArea = opts.keepInputAddress !== undefined
        ? opts.keepInputAddress
        : (rawInputKV && !rawInputKV.startsWith('⏳') ? rawInputKV : (mapSelectedDistrictName ? `${mapSelectedDistrictName}, ${mapCurrentProvince.name}` : mapCurrentProvince.name));
    const tenBenhVien = opts.clearHospitalSearch
        ? ''
        : (rawInputBV && !rawInputBV.startsWith('⏳') ? rawInputBV : '');

    // Nếu đang ở chế độ GPS hoặc có resolvedDistrict -> luôn gửi đúng tên Quận/Huyện sạch lên backend để không bao giờ bị lọc nhầm theo tên đường!
    const effectiveDistrict = opts.resolvedDistrict || (mapUserGPS ? mapUserGPS.district : '') || mapSelectedDistrictName || '';
    const effectiveNearby = Boolean(opts.nearbyOnly || (mapUserGPS && !tenBenhVien));
    const khuVucQuery = effectiveDistrict
        ? `${effectiveDistrict}, ${opts.resolvedProvince || mapCurrentProvince.name || 'Thành phố Hồ Chí Minh'}`
        : (finalInputArea || mapCurrentProvince.name);

    if (!opts.skipInitialLock) {
        setMapControlsLoading(true, {
            isGPS: Boolean(opts.nearbyOnly),
            areaText: opts.areaLoadingText || (finalInputArea ? `⏳ Đang tải: ${finalInputArea}` : '⏳ Đang cập nhật khu vực...'),
            apiText: `⏳ Đang quét cơ sở y tế tại ${effectiveDistrict || finalInputArea}...`,
            badgeText: '⏳ Đang quét...',
            listTitle: `Đang gọi API lấy toàn bộ cơ sở y tế tại ${effectiveDistrict || finalInputArea}...`,
            listMessage: 'Hệ thống đang đồng bộ dữ liệu Sở Y tế TP.HCM và xếp hạng Đúng tuyến / Trái tuyến.'
        });
    }

    let resolvedAreaForInput = finalInputArea;

    try {
        const cccd = currentUser?.ma_lien_ket || '';
        const params = new URLSearchParams({ khuVuc: khuVucQuery, tenBenhVien, maDinhDanh: cccd });
        if (effectiveDistrict) params.set('resolvedDistrict', effectiveDistrict);
        if (opts.resolvedAddress || mapUserGPS?.address) {
            params.set('resolvedAddress', opts.resolvedAddress || mapUserGPS.address);
        }
        if (mapUserGPS) {
            params.set('userLat', String(mapUserGPS.lat));
            params.set('userLon', String(mapUserGPS.lon));
            if (effectiveNearby) params.set('nearbyOnly', 'true');
        }

        const res = await fetch(`/api/map/tim-benh-vien?${params.toString()}`);
        const data = await res.json();
        if (reqSeq !== mapFetchSeq) return;
        if (data.error) {
            alert('Lỗi gọi Map API: ' + data.error);
            return;
        }

        mapSearchHospitals = data.hospitals || [];

        const sourceBadge = document.getElementById('mapApiSourceBadge');
        if (sourceBadge) {
            sourceBadge.innerText = data.openDataOnline
                ? `🏛️ Dữ liệu trực tiếp Sở Y tế TP.HCM • 🕐 ${data.gioVietNam || ''}`
                : (data.mapApiOnline ? '📍 Bản đồ trực tuyến + Hệ thống' : '📋 Danh mục bệnh viện chuẩn');
        }
        if (data.gioVietNam) capNhatDongHoVietNam(data.gioVietNam);

        const sub = document.getElementById('mapModalSubtitle');
        if (sub) {
            sub.innerText = `Đối chiếu theo tài khoản: Nơi ĐK ban đầu "${data.noiDangKyKcb || 'Chưa ĐK'}" • Mức hưởng ${data.mucHuongThe || 80}%`;
        }

        const detectedDist = data.detectedDistrict || effectiveDistrict || '';
        const detectedAddr = data.detectedAddress || opts.resolvedAddress || (detectedDist ? `${detectedDist}, TP. Hồ Chí Minh` : '');
        if (detectedDist) mapSelectedDistrictName = detectedDist;

        if (effectiveNearby && (detectedAddr || detectedDist)) {
            if (mapUserGPS) {
                mapUserGPS.address = detectedAddr;
                mapUserGPS.district = detectedDist;
            }
            resolvedAreaForInput = detectedAddr || detectedDist;
            const wifiWarn = mapUserGPS?.isWifiInaccurate
                ? ` (Lưu ý: Wi-Fi máy tính có sai số ±${mapUserGPS.accuracy}m — nếu bị lệch quận, hãy bấm 1 lần trực tiếp lên vị trí của bạn trên bản đồ để chốt lại chuẩn 100%)`
                : '';
            hienThongBaoGPS(`📍 Vị trí hiện tại: ${detectedAddr} — đã cập nhật toàn bộ ${mapSearchHospitals.length} cơ sở y tế trong ${detectedDist || 'khu vực'} & lân cận, xếp gần bạn nhất.${wifiWarn}`);
            const btnChatGps = document.getElementById('btnChatGPS');
            if (btnChatGps && detectedDist) {
                btnChatGps.innerText = `📍 ${detectedDist}`;
                btnChatGps.title = detectedAddr;
            }
        }

        const titleEl = document.getElementById('mapHospitalListTitle');
        if (titleEl) {
            if (effectiveNearby) {
                titleEl.innerText = detectedDist ? `Cơ sở y tế tại ${detectedDist} & gần bạn nhất:` : 'Cơ sở y tế gần vị trí của bạn nhất:';
            } else if (tenBenhVien && mapSearchHospitals.length > 0) {
                const firstArea = mapSearchHospitals[0].khu_vuc || mapSelectedDistrictName || 'TP.HCM';
                titleEl.innerText = `Kết quả tìm "${tenBenhVien}" (${firstArea}):`;
            } else {
                titleEl.innerText = `Cơ sở y tế tại ${mapSelectedDistrictName || finalInputArea}:`;
            }
        }
        const countEl = document.getElementById('mapHospitalCount');
        if (countEl) countEl.innerText = `${mapSearchHospitals.length} cơ sở y tế`;

        if (!effectiveNearby && !mapUserGPS) {
            document.getElementById('mapGpsHint')?.classList.add('hidden');
        }

        renderBanDoLeaflet(data.center, mapSearchHospitals, data.userLocation, {
            flashUserNode: Boolean(opts.flashUserNode),
            preserveZoom: Boolean(opts.preserveZoom),
            autoFocusFirst: Boolean((tenBenhVien && mapSearchHospitals.length > 0) || mapSearchHospitals.length === 1)
        });
        renderKetQuaMapModal(mapSearchHospitals, Boolean(data.userLocation));
    } finally {
        if (reqSeq === mapFetchSeq) {
            setMapControlsLoading(false, {
                finalAreaValue: resolvedAreaForInput,
                finalBvValue: tenBenhVien
            });
            if (opts.openHospitalDropdown && mapSearchHospitals.length > 0) {
                hienListBenhVienAPI();
            }
        }
    }
}

function renderBanDoLeaflet(center, hospitals, userLocation, viewOpts = {}) {
    if (typeof L === 'undefined') return;
    const opts = typeof viewOpts === 'boolean' ? { flashUserNode: viewOpts } : (viewOpts || {});
    const hasUserPos = Boolean(userLocation && Number.isFinite(Number(userLocation.lat)) && Number.isFinite(Number(userLocation.lon)));
    const cLat = Number(hasUserPos ? userLocation.lat : center?.lat) || 10.7769;
    const cLon = Number(hasUserPos ? userLocation.lon : center?.lon) || 106.7009;
    khoiTaoLeafletMap(cLat, cLon, false);

    if (!leafletMarkersLayer) return;
    leafletMarkersLayer.clearLayers();
    if (leafletBeaconLayer) leafletBeaconLayer.clearLayers();
    hospitalMarkersByIdx = {};

    const bounds = [];

    // CHỈ vẽ đốm xanh nhấp nháy khi người dùng ĐÃ bấm "Vị trí tôi" hoặc tự bấm chốt vị trí lên bản đồ!
    if (hasUserPos) {
        bounds.push([cLat, cLon]);
        const userPinIcon = L.divIcon({
            className: '',
            iconSize: [16, 16],
            iconAnchor: [8, 8],
            html: `<div class="user-gps-dot"></div>`
        });
        const nodeMarker = L.marker([cLat, cLon], { icon: userPinIcon, draggable: true, zIndexOffset: 900 }).addTo(leafletMarkersLayer);
        nodeMarker.on('dragend', (ev) => {
            if (mapIsBusyLoading) return;
            const p = ev.target.getLatLng();
            xacDinhViTriVaCapNhatBenhVien(p.lat, p.lng, { manual: true, preserveZoom: true });
        });

        const userAddrDisplay = userLocation?.address || mapUserGPS?.address || center?.label || 'TP. Hồ Chí Minh';
        nodeMarker.bindPopup(
            `<strong>📍 Vị trí hiện tại của bạn</strong><br/>${escapeHTML(userAddrDisplay)}<br/><span style="color:#475569;font-size:11px;">(Kéo đốm xanh hoặc bấm 1 lần lên bản đồ để chỉnh vị trí)</span>`
        );
        nodeMarker.bindTooltip('Vị trí của bạn (Kéo để chỉnh)', { permanent: false, direction: 'top' });
    }

    const isDenseMap = hospitals.length > 150;
    hospitals.forEach((bv, idx) => {
        if (!bv.vi_do || !bv.kinh_do) return;
        const lat = Number(bv.vi_do);
        const lon = Number(bv.kinh_do);
        bounds.push([lat, lon]);

        const isDungTuyen = Boolean(bv.dung_tuyen);
        const isMainHospital = bv.la_benh_vien !== false;
        const marker = L.circleMarker([lat, lon], {
            renderer: leafletCanvasRenderer || undefined,
            radius: isDenseMap ? (isMainHospital ? 7.5 : 5.5) : 8.5,
            color: isDungTuyen ? '#065f46' : '#b45309',
            fillColor: isDungTuyen ? '#10b981' : '#f59e0b',
            fillOpacity: isMainHospital ? 0.92 : 0.78,
            weight: isDenseMap ? 1.8 : 2.5
        }).addTo(leafletMarkersLayer);

        // Bind popup lười (lazy function) để khởi tạo 500 điểm trên Canvas chỉ tốn < 15ms!
        marker.bindPopup(() => {
            const curBv = mapSearchHospitals[idx] || bv;
            const isExact = curBv.toa_do_chinh_xac !== false;
            const distText = (hasUserPos && isExact && Number.isFinite(Number(curBv.khoang_cach_km)))
                ? `Cách ${curBv.khoang_cach_km} km`
                : `${curBv.khu_vuc || 'TP.HCM'}`;
            const gmapsPinUrl = taoLinkGoogleMapsClient(curBv);
            const exactBadge = isExact
                ? `<span style="color:#047857;font-size:10px;font-weight:600;">✓ Đã định vị chính xác theo địa chỉ</span>`
                : `<span style="color:#b45309;font-size:10px;font-weight:600;">⏳ Đang định vị số nhà thực tế...</span>`;
            return `
                <div style="min-width:240px;font-size:12px;">
                    <div style="font-weight:700;color:#0f172a;">${escapeHTML(curBv.ten_benh_vien)}</div>
                    <div style="color:#475569;margin-top:2px;">${escapeHTML(curBv.tuyen_kham)} • ${escapeHTML(distText)}</div>
                    <div style="color:#64748b;font-size:11px;margin-top:2px;">${escapeHTML(curBv.dia_chi || curBv.khu_vuc || '')}</div>
                    <div style="margin-top:3px;">${exactBadge}</div>
                    <div style="margin-top:4px;font-weight:700;color:${isDungTuyen ? '#047857' : '#b45309'};">${escapeHTML(curBv.nhan_tuyen_chi_tiet)}</div>
                    <div style="display:flex;gap:6px;margin-top:7px;">
                        <a href="${escapeHTML(gmapsPinUrl)}" target="_blank" rel="noopener noreferrer"
                            style="flex:1;text-align:center;background:#0369a1;color:#fff;text-decoration:none;border-radius:6px;padding:5px 8px;font-weight:600;">
                            📍 Google Maps
                        </a>
                        <button type="button" onclick="chonBenhVienTuMap(${idx})"
                            style="flex:1;background:#0f172a;color:#fff;border:none;border-radius:6px;padding:5px 8px;font-weight:600;cursor:pointer;">
                            Chọn cơ sở này
                        </button>
                    </div>
                </div>
            `;
        });
        // Khi người dùng bấm trực tiếp lên ghim chưa có tọa độ chính xác -> tự định vị số nhà thực tế và cập nhật lại vị trí ghim + link Google Maps!
        marker.on('click', () => {
            const curBv = mapSearchHospitals[idx];
            if (curBv && curBv.toa_do_chinh_xac === false) {
                dinhViChinhXacCoSoTrenMap(idx, { panToResolved: true, reopenPopup: true });
            }
        });
        hospitalMarkersByIdx[idx] = marker;
    });

    // Giữ nguyên mức zoom mượt mà nếu người dùng tự click/kéo chốt vị trí trên bản đồ
    if (opts.preserveZoom) {
        leafletMap.panTo([cLat, cLon], { animate: true, duration: 0.35 });
    } else if (opts.autoFocusFirst && hospitals.length > 0) {
        // Khi tìm thẳng 1 bệnh viện bất kỳ (dù chưa bật vị trí của tôi) -> bay thẳng zoom gần tới đúng vị trí bệnh viện & mở popup!
        setTimeout(() => focusMarkerTrenMap(0), 180);
    } else if (hasUserPos && opts.flashUserNode) {
        const targetZoom = Math.max(leafletMap.getZoom() || 13, 14);
        leafletMap.setView([cLat, cLon], Math.min(targetZoom, 15), { animate: true });
    } else if (bounds.length > 1) {
        leafletMap.fitBounds(bounds, { padding: [32, 32], maxZoom: 14, animate: true });
    } else if (bounds.length === 1) {
        leafletMap.setView(bounds[0], 16, { animate: true });
    } else {
        leafletMap.setView([cLat, cLon], 13, { animate: true });
    }
    setTimeout(() => leafletMap?.invalidateSize(), 150);
}

function renderKetQuaMapModal(hospitals, hasUserPos = false) {
    const listEl = document.getElementById('mapHospitalResults');
    if (!hospitals || hospitals.length === 0) {
        listEl.innerHTML = '<p class="text-slate-500 text-xs p-3">Không tìm thấy bệnh viện nào ở khu vực này.</p>';
        return;
    }

    const dungTuyenItems = hospitals.map((bv, idx) => ({ bv, idx })).filter(x => x.bv.dung_tuyen);
    const traiTuyenItems = hospitals.map((bv, idx) => ({ bv, idx })).filter(x => !x.bv.dung_tuyen);

    const renderRow = ({ bv, idx }) => {
        const distLabel = (hasUserPos && bv.toa_do_chinh_xac !== false)
            ? `Cách <strong class="text-slate-950">${bv.khoang_cach_km} km</strong>`
            : `Khu vực <strong class="text-slate-900">${escapeHTML(bv.khu_vuc || '')}</strong>`;
        return `
            <div class="map-list-row p-3 hover:bg-slate-50 transition-colors space-y-1.5 border-l-4 ${bv.dung_tuyen ? 'border-l-emerald-500' : 'border-l-amber-400'}">
                <div class="flex justify-between items-start gap-2">
                    <div class="min-w-0">
                        <div class="font-bold text-slate-950 flex items-center gap-1.5 flex-wrap">
                            <span class="text-slate-500">${idx + 1}.</span>
                            <span>${escapeHTML(bv.ten_benh_vien)}</span>
                            ${hasUserPos && bv.la_gan_nhat_khu_vuc ? '<span class="px-1.5 py-0.5 rounded bg-slate-900 text-white text-[9px] font-bold">Gần bạn nhất</span>' : ''}
                        </div>
                        <div class="flex flex-wrap items-center gap-1.5 mt-1">
                            ${renderBadgeTrangThaiHoatDong(bv.trang_thai_hoat_dong)}
                            <span id="mapRowDist_${idx}" class="text-[11px] text-slate-600">${escapeHTML(bv.tuyen_kham)} • ${distLabel}</span>
                        </div>
                        <div class="text-[10px] text-slate-500 line-clamp-1 mt-0.5">${escapeHTML(bv.dia_chi || bv.khu_vuc)}</div>
                    </div>
                    <span class="px-2 py-0.5 rounded-full text-[10px] font-bold shrink-0 ${bv.dung_tuyen
                        ? 'bg-emerald-50 text-emerald-800 border border-emerald-200'
                        : 'bg-amber-50 text-amber-800 border border-amber-200'}">
                        ${bv.dung_tuyen ? 'Đúng tuyến' : 'Trái tuyến'}
                    </span>
                </div>
                <div class="flex justify-between items-center pt-1 gap-1.5">
                    <div class="flex items-center gap-2.5">
                        <button type="button" onclick="focusMarkerTrenMap(${idx})"
                            class="text-[11px] text-slate-700 hover:underline font-medium">Xem trên map</button>
                        <a id="mapRowGmaps_${idx}" href="${escapeHTML(taoLinkGoogleMapsClient(bv))}" target="_blank" rel="noopener noreferrer"
                            onclick="dinhViNenKhiMoGoogleMaps(${idx})"
                            class="text-[11px] text-sky-700 hover:underline font-semibold">📍 Google Maps</a>
                    </div>
                    <button type="button" onclick="chonBenhVienTuMap(${idx})"
                        class="bg-slate-900 hover:bg-slate-800 text-white px-3 py-1 rounded-lg text-[11px] font-semibold">
                        Chọn cơ sở này
                    </button>
                </div>
            </div>
        `;
    };

    let html = '';
    if (dungTuyenItems.length > 0) {
        html += `
            <div class="px-3 py-2 bg-emerald-600 text-white border-b border-emerald-700 text-[11px] font-bold sticky top-0 z-20 shadow-sm flex items-center justify-between gap-2">
                <span>🟢 1. Đúng tuyến / Cùng tuyến BHYT (${dungTuyenItems.length})</span>
                <span class="text-[10px] font-semibold text-emerald-100 shrink-0">${hasUserPos ? 'Ưu tiên & gần nhất' : 'Ưu tiên quyền lợi'}</span>
            </div>
            ${dungTuyenItems.map(renderRow).join('')}
        `;
    }
    if (traiTuyenItems.length > 0) {
        html += `
            <div class="px-3 py-2 bg-amber-500 text-slate-950 border-y border-amber-600 text-[11px] font-bold sticky top-0 z-20 shadow-sm flex items-center justify-between gap-2">
                <span>🟠 2. Trái tuyến trong khu vực (${traiTuyenItems.length})</span>
                <span class="text-[10px] font-semibold text-amber-950 shrink-0">${hasUserPos ? 'Xếp gần bạn nhất' : 'Bệnh viện tuyến Tỉnh/TW'}</span>
            </div>
            ${traiTuyenItems.map(renderRow).join('')}
        `;
    }
    listEl.innerHTML = html;
}

async function dinhViChinhXacCoSoTrenMap(idx, opts = {}) {
    const bv = mapSearchHospitals[idx];
    if (!bv || bv._geocoding) return false;
    if (bv.toa_do_chinh_xac !== false) return true;

    bv._geocoding = true;
    try {
        const params = new URLSearchParams({
            ten: bv.ten_benh_vien || '',
            diaChi: bv.dia_chi || '',
            khuVuc: bv.khu_vuc || ''
        });
        const resp = await fetch(`/api/map/dinh-vi-co-so?${params.toString()}`);
        const data = await resp.json();
        if (data && data.success && Number.isFinite(Number(data.lat)) && Number.isFinite(Number(data.lon))) {
            bv.vi_do = Number(data.lat);
            bv.kinh_do = Number(data.lon);
            bv.toa_do_chinh_xac = true;
            if (data.diaChiSach) bv.dia_chi = data.diaChiSach;

            // Tính lại khoảng cách chính xác từ vị trí GPS của người dùng (nếu đang bật GPS)
            if (mapUserGPS && Number.isFinite(Number(mapUserGPS.lat)) && Number.isFinite(Number(mapUserGPS.lon))) {
                const newKm = tinhKhoangCachKmClient(mapUserGPS.lat, mapUserGPS.lon, bv.vi_do, bv.kinh_do);
                if (newKm !== null) {
                    bv.khoang_cach_km = newKm;
                    const distEl = document.getElementById(`mapRowDist_${idx}`);
                    if (distEl) {
                        distEl.innerHTML = `${escapeHTML(bv.tuyen_kham)} • Cách <strong class="text-slate-950">${newKm} km</strong>`;
                    }
                }
            }

            // Đồng bộ lại link Google Maps ở dòng danh sách để mở đúng 100% tọa độ vừa xác định!
            const gmapsEl = document.getElementById(`mapRowGmaps_${idx}`);
            if (gmapsEl) gmapsEl.href = taoLinkGoogleMapsClient(bv);

            // Di chuyển ghim trên bản đồ preview sang đúng vị trí số nhà thật
            const marker = hospitalMarkersByIdx[idx];
            if (marker) {
                marker.setLatLng([bv.vi_do, bv.kinh_do]);
                if (opts.panToResolved && leafletMap) {
                    leafletMap.setView([bv.vi_do, bv.kinh_do], 17, { animate: true });
                }
                if (opts.reopenPopup) {
                    marker.closePopup();
                    setTimeout(() => marker.openPopup(), 180);
                }
            }
            return true;
        }
        return false;
    } catch {
        return false;
    } finally {
        bv._geocoding = false;
    }
}

function dinhViNenKhiMoGoogleMaps(idx) {
    const bv = mapSearchHospitals[idx];
    if (bv && bv.toa_do_chinh_xac === false) {
        dinhViChinhXacCoSoTrenMap(idx, { panToResolved: false, reopenPopup: false });
    }
}

async function focusMarkerTrenMap(idx) {
    const bv = mapSearchHospitals[idx];
    if (!bv || !leafletMap) return;

    // Nếu cơ sở chưa có tọa độ số nhà chính xác -> định vị trực tiếp theo địa chỉ trước rồi mới bay tới ghim chuẩn!
    if (bv.toa_do_chinh_xac === false) {
        const marker = hospitalMarkersByIdx[idx];
        if (marker && bv.vi_do && bv.kinh_do) {
            leafletMap.setView([Number(bv.vi_do), Number(bv.kinh_do)], 15, { animate: true });
            marker.openPopup();
        }
        await dinhViChinhXacCoSoTrenMap(idx, { panToResolved: true, reopenPopup: true });
        return;
    }

    if (!bv.vi_do || !bv.kinh_do) return;
    const lat = Number(bv.vi_do);
    const lon = Number(bv.kinh_do);
    const nextZoom = Math.max(leafletMap.getZoom() || 15, 16);
    leafletMap.setView([lat, lon], Math.min(nextZoom, 17), { animate: true });
    setTimeout(() => hospitalMarkersByIdx[idx]?.openPopup(), 220);
}

function chonBenhVienTuMap(idx) {
    const bv = mapSearchHospitals[idx];
    if (!bv) return;

    if (!muc1BVList.some(x => x.ma_bv === bv.ma_bv)) {
        muc1BVList = [bv, ...muc1BVList];
    }
    muc1SelectedBV = bv.ma_bv;
    muc1SelectedCustomBV = bv;

    closeModal('modalBanDoBV');
    renderDanhSachBVMuc1();
    capNhatBannerBenhVienDangChon();

    // Đưa thẳng bệnh viện vừa chọn trên Map vào ô tra cứu (giữ nguyên tên bệnh nếu user đang chọn/nhập bệnh)
    const queryEl = document.getElementById('muc1Query');
    const maBenh = document.getElementById('muc1SelectBenh')?.value || '';
    const oldVal = (queryEl?.value || '').trim();
    if (queryEl && !maBenh && (!oldVal || /^quyền lợi bhyt tại /i.test(oldVal))) {
        queryEl.value = `Quyền lợi BHYT tại ${bv.ten_benh_vien}`;
    }

    // Nhảy thẳng ra khung kết quả tra cứu đầy đủ (giống hệt khi bấm Tra cứu)
    thucHienTraCuuMuc1({ fromMapSelect: true });
    setTimeout(() => {
        document.getElementById('muc1KetQuaContainer')?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    }, 180);
}

window.addEventListener('DOMContentLoaded', () => {
    apDungPhanQuyen();
    capNhatDongHoVietNam();
    setInterval(() => capNhatDongHoVietNam(), 30000);
});
