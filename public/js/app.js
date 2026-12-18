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
    'modalHoSoCaNhan', 'modalBanDoBV'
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
        ? `✓ Đã đủ 5 năm${hoSo.ngay_du_5_nam ? ' (từ ' + formatDateVN(hoSo.ngay_du_5_nam) + ')' : ''}`
        : 'Chưa đủ 5 năm liên tục';

    document.getElementById('vssid_moTaDoiTuong').innerText = ql.moTaDoiTuong || `Mức hưởng cơ bản ${muc}%`;
    document.getElementById('vssid_listQuyenLoi').innerHTML = (ql.danhSachQuyenLoi || []).map(item => `
        <div class="bg-white p-2.5 rounded-lg border border-sky-200 space-y-0.5">
            <div class="flex justify-between items-center gap-2">
                <strong class="text-sky-950 text-[11px]">${escapeHTML(item.nhom)}</strong>
                <span class="px-2 py-0.5 rounded-full bg-teal-100 text-teal-900 font-bold text-[10px] shrink-0">${escapeHTML(item.tyLe)}</span>
            </div>
            <p class="text-[11px] text-slate-600 leading-relaxed">${escapeHTML(item.chiTiet)}</p>
        </div>
    `).join('');
}

async function moPopupHoSoCaNhan() {
    const cccd = currentUser?.ma_lien_ket;
    if (!cccd) return alert('Tài khoản hiện tại không gắn mã định danh công dân!');

    const res = await fetch(`/api/ca-nhan/${encodeURIComponent(cccd)}`);
    const data = await res.json();
    if (data.error) return alert('Lỗi tải hồ sơ cá nhân: ' + data.error);

    const nd = data.nguoiDan || {};
    const hs = data.hoSo || {};

    renderTheVssID(nd, hs, data.quyenLoiVssID);

    document.getElementById('pf_hoTen').value = nd.ho_va_ten || currentUser.ho_ten || '';
    document.getElementById('pf_cccd').value = cccd;
    document.getElementById('pf_tuoi').value = nd.tuoi || '';
    document.getElementById('pf_gioiTinh').value = nd.gioi_tinh || 'Nam';
    document.getElementById('pf_sdt').value = nd.sdt || '';
    document.getElementById('pf_diaChi').value = hs.khu_vuc_sinh_song || nd.dia_chi || '';
    document.getElementById('pf_soThe').value = hs.ma_the_bhyt || '';
    document.getElementById('pf_maQuyenLoi').value = String(hs.ma_quyen_loi || (hs.muc_huong_co_ban === 100 ? '2' : hs.muc_huong_co_ban === 95 ? '3' : '4'));
    document.getElementById('pf_noiDK').value = hs.noi_dang_ky_kcb || 'Bệnh viện Quận Bình Thạnh';
    document.getElementById('pf_du5Nam').checked = Boolean(hs.du_5_nam_lien_tuc);
    document.getElementById('pf_ngay5Nam').value = toInputDate(hs.ngay_du_5_nam);
    document.getElementById('pf_lichSu').value = hs.lich_su_huong_quyen_loi || '';

    openModal('modalHoSoCaNhan');
}

async function luuHoSoCaNhan(e) {
    e.preventDefault();
    const cccd = document.getElementById('pf_cccd').value;
    const payload = {
        ho_va_ten: document.getElementById('pf_hoTen').value.trim(),
        tuoi: document.getElementById('pf_tuoi').value ? Number(document.getElementById('pf_tuoi').value) : null,
        gioi_tinh: document.getElementById('pf_gioiTinh').value,
        sdt: document.getElementById('pf_sdt').value.trim(),
        dia_chi: document.getElementById('pf_diaChi').value.trim(),
        khu_vuc_sinh_song: document.getElementById('pf_diaChi').value.trim(),
        ma_the_bhyt: document.getElementById('pf_soThe').value.trim(),
        ma_quyen_loi: document.getElementById('pf_maQuyenLoi').value,
        noi_dang_ky_kcb: document.getElementById('pf_noiDK').value.trim(),
        du_5_nam_lien_tuc: document.getElementById('pf_du5Nam').checked,
        ngay_du_5_nam: document.getElementById('pf_ngay5Nam').value || null,
        lich_su_huong_quyen_loi: document.getElementById('pf_lichSu').value.trim()
    };

    const res = await fetch(`/api/ca-nhan/${encodeURIComponent(cccd)}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload)
    });
    const data = await res.json();
    if (!data.success) return alert('Lỗi lưu hồ sơ: ' + (data.error || ''));

    // Đồng bộ lại tên người dùng trên Header & localStorage
    currentUser.ho_ten = data.nguoiDan.ho_va_ten;
    localStorage.setItem('user_is027', JSON.stringify(currentUser));
    document.getElementById('userGreeting').innerText = `${currentUser.ho_ten} (${currentUser.vai_tro})`;
    document.getElementById('formHoTen').value = currentUser.ho_ten;

    // Cập nhật ngay thẻ VssID & ô quyền lợi
    renderTheVssID(data.nguoiDan, data.hoSo, data.quyenLoiVssID);

    // Tự động tính lại Đúng tuyến / Trái tuyến & dự toán quyền lợi ở Mục 1 theo hồ sơ vừa cập nhật
    muc1HoSo = data.hoSo;
    await khoiTaoMuc1();
    alert('Đã lưu Thông tin cá nhân & Thẻ BHYT! Hệ thống đã tự động tính lại Đúng tuyến / Trái tuyến theo tài khoản của bạn.');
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

    // Hiển thị thanh tóm tắt Thẻ BHYT cá nhân kiểu VssID
    const hoSoBar = document.getElementById('muc1HoSoBar');
    if (muc1HoSo) {
        const maQL = muc1HoSo.ma_quyen_loi || (muc1HoSo.muc_huong_co_ban === 100 ? '2' : muc1HoSo.muc_huong_co_ban === 95 ? '3' : '4');
        hoSoBar.innerHTML = `
            <span>🪪 Thẻ: <strong class="text-teal-900">${escapeHTML(muc1HoSo.ma_the_bhyt)}</strong></span>
            <span class="bg-sky-100 text-sky-900 px-2 py-0.5 rounded font-bold border border-sky-300">Quyền lợi Mã ${escapeHTML(maQL)} (${muc1HoSo.muc_huong_co_ban}%)</span>
            <span>🏥 Nơi ĐK KCB ban đầu: <strong class="text-red-700">${escapeHTML(muc1HoSo.noi_dang_ky_kcb)}</strong></span>
            ${muc1HoSo.du_5_nam_lien_tuc ? '<span class="text-emerald-700 font-semibold">✓ Đủ 5 năm liên tục</span>' : ''}
            <button type="button" onclick="moPopupHoSoCaNhan()" class="text-sky-700 hover:underline font-bold">✏️ Đổi nơi ĐK / Quyền lợi</button>
        `;
    } else {
        hoSoBar.innerHTML = `
            <span class="text-amber-800">Tài khoản chưa có Thẻ BHYT (CCCD: ${escapeHTML(cccd)}).</span>
            <button type="button" onclick="moPopupHoSoCaNhan()" class="bg-sky-600 text-white px-2.5 py-0.5 rounded font-bold">Khởi tạo Thẻ BHYT ngay</button>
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

function capNhatBannerBenhVienDangChon(customText = null, customNhanTuyen = null, customBV = null, customKhuVuc = '') {
    const aiBanner = document.getElementById('muc1AIBanner');
    if (!aiBanner) return;
    const bv = customBV || muc1SelectedCustomBV || muc1BVList.find(x => x.ma_bv === muc1SelectedBV) || muc1BVList[0];
    if (!bv) {
        aiBanner.classList.add('hidden');
        return;
    }

    const mucThe = Number(muc1HoSo?.muc_huong_co_ban) || 80;
    const noiDK = muc1HoSo?.noi_dang_ky_kcb || 'nơi đăng ký ban đầu trên thẻ';
    const hinhThuc = document.querySelector('input[name="muc1HinhThuc"]:checked')?.value || 'NOI_TRU';
    const laCapCuu = Boolean(document.getElementById('muc1CapCuu')?.checked);
    const route = kiemTraDungTuyenNhanh(bv);
    const tuyenNorm = normalizeClient(bv.tuyen_kham);
    const isTuyenTinh = tuyenNorm.includes('tinh') || tuyenNorm.includes('thanh pho');
    const isTuyenTW = tuyenNorm.includes('trung uong');

    const nhanTuyen = customNhanTuyen || (laCapCuu ? 'Đúng tuyến' : (route.dungTuyen ? 'Đúng tuyến' : 'Trái tuyến'));
    let message = customText;
    if (!message) {
        if (laCapCuu) {
            message = `Tại ${bv.ten_benh_vien}: Trường hợp cấp cứu được hưởng trọn ${mucThe}% như đúng tuyến. Bạn chỉ cần xuất trình CCCD/VNeID hoặc thẻ BHYT trước khi ra viện.`;
        } else if (route.nhan.includes('Nơi ĐK ban đầu')) {
            message = `Tại ${bv.ten_benh_vien}: Đây là nơi đăng ký khám chữa bệnh ban đầu trên thẻ BHYT của bạn nên bạn được hưởng đủ ${mucThe}% cho cả khám ngoại trú và điều trị nội trú (Điều 22 Luật BHYT).`;
        } else if (route.dungTuyen) {
            message = `Tại ${bv.ten_benh_vien}: Cơ sở thuộc Tuyến Quận/Huyện nên được thông tuyến toàn quốc — bạn hưởng đủ ${mucThe}% cho cả khám ngoại trú và nội trú mà không cần giấy chuyển tuyến.`;
        } else if (isTuyenTinh) {
            message = hinhThuc === 'NGOAI_TRU'
                ? `Lưu ý tại ${bv.ten_benh_vien}: Khám ngoại trú trái tuyến Tuyến Tỉnh không được BHYT chi trả (0%). Bạn nên xin giấy chuyển tuyến từ ${noiDK} hoặc chỉ được hưởng ${mucThe}% khi nằm viện nội trú.`
                : `Tại ${bv.ten_benh_vien}: Điều trị nội trú trái tuyến Tuyến Tỉnh vẫn được Quỹ BHYT chi trả ${mucThe}% theo mức thẻ của bạn (khám ngoại trú không được chi trả nếu không có giấy chuyển tuyến).`;
        } else if (isTuyenTW) {
            const tyLeTW = Math.round((mucThe * 40) / 100);
            message = hinhThuc === 'NGOAI_TRU'
                ? `Lưu ý tại ${bv.ten_benh_vien}: Khám ngoại trú trái tuyến Tuyến Trung ương không được BHYT chi trả (0%). Bạn cần giấy chuyển tuyến từ ${noiDK} để được hưởng đủ ${mucThe}%.`
                : `Lưu ý tại ${bv.ten_benh_vien}: Điều trị nội trú trái tuyến Tuyến Trung ương được BHYT chi trả 40% mức thẻ (${tyLeTW}%). Nếu có giấy chuyển tuyến từ ${noiDK} hoặc thuộc bệnh hiểm nghèo, bạn sẽ được hưởng đủ ${mucThe}%.`;
        } else {
            message = `Tại ${bv.ten_benh_vien}: Mang theo CCCD/VNeID hoặc thẻ BHYT khi đi khám để được đối chiếu đúng mức hưởng ${mucThe}% theo quy định.`;
        }
    }

    aiBanner.classList.remove('hidden');
    const kv = customKhuVuc || bv.khu_vuc || '';
    const khuVucText = kv ? ` • ${kv}` : '';
    document.getElementById('muc1BannerBVName').innerText = `${bv.ten_benh_vien} (${bv.tuyen_kham}${khuVucText})`;
    const tuyenEl = document.getElementById('muc1BannerTuyen');
    tuyenEl.innerText = nhanTuyen;
    tuyenEl.className = nhanTuyen === 'Đúng tuyến'
        ? 'px-2.5 py-0.5 rounded-full font-bold bg-emerald-600 text-white'
        : 'px-2.5 py-0.5 rounded-full font-bold bg-amber-500 text-slate-950';
    document.getElementById('muc1BannerText').innerText = message;
}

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
    nameEl.innerHTML = `🏥 ${escapeHTML(bv.ten_benh_vien)}`;
    metaEl.innerText = `${bv.tuyen_kham} • ${bv.khu_vuc || ''} • Cách ${bv.khoang_cach_km ?? 0} km`;
    badgeEl.innerText = route.nhan;
    badgeEl.className = route.dungTuyen
        ? 'px-2.5 py-0.5 rounded-full text-[10px] font-bold shrink-0 bg-emerald-100 text-emerald-800 border border-emerald-300'
        : 'px-2.5 py-0.5 rounded-full text-[10px] font-bold shrink-0 bg-amber-100 text-amber-900 border border-amber-300';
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
        <div class="pt-3 border-t border-sky-100 space-y-2.5">
            <div class="flex flex-wrap justify-between items-center gap-2">
                <div class="text-xs font-bold text-sky-950">
                    🏥 Toàn bộ bệnh viện tại <span class="underline decoration-sky-400 decoration-2">${escapeHTML(khuVuc)}</span> (${list.length} cơ sở — Ưu tiên quyền lợi tốt nhất)
                </div>
                <span class="text-[10px] text-slate-500 italic">Cập nhật trạng thái mở/đóng cửa theo giờ Việt Nam</span>
            </div>
            <div class="space-y-2 max-h-[420px] overflow-y-auto pr-1">
                ${list.map((bvItem, bvIdx) => {
                    const bv = bvItem.benhVien || {};
                    const isBest = bvIdx === 0 && datDK;
                    const dungTuyen = bvItem.nhanTuyen === 'Đúng tuyến';
                    const previewKey = `${diseaseIdx}::${bv.ma_bv || bv.ten_benh_vien}`;
                    const daXem = muc1PreviewedHospitals.has(previewKey);

                    return `
                        <div id="muc1-bv-row-${diseaseIdx}-${bvIdx}" class="p-3 rounded-xl border transition-all flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 ${
                            isBest
                                ? 'border-sky-400 bg-sky-50/70 shadow-2xs ring-1 ring-sky-200'
                                : (daXem ? 'border-emerald-300 bg-emerald-50/25' : 'border-slate-200 bg-white hover:border-sky-300')
                        }">
                            <div class="space-y-1 flex-1 min-w-0">
                                <div class="flex flex-wrap items-center gap-1.5">
                                    <span class="px-2 py-0.5 rounded-full text-[10px] font-bold ${
                                        isBest
                                            ? 'bg-sky-600 text-white'
                                            : 'bg-slate-100 text-slate-700'
                                    }">
                                        ${isBest ? '⭐ #1 Tối ưu nhất' : `#${bvIdx + 1}`}
                                    </span>
                                    <span class="font-bold text-xs text-slate-900">${escapeHTML(bv.ten_benh_vien)}</span>
                                    ${renderBadgeTrangThaiHoatDong(bv.trang_thai_hoat_dong)}
                                    ${bvItem.diemChuyenKhoa >= 25 ? '<span class="px-1.5 py-0.5 rounded bg-sky-100 text-sky-800 text-[10px] font-bold">🎯 Chuyên khoa phù hợp</span>' : ''}
                                    ${daXem ? '<span class="px-1.5 py-0.5 rounded bg-emerald-100 text-emerald-800 text-[10px] font-bold border border-emerald-200">✓ Đã xem chính sách</span>' : ''}
                                </div>
                                <div class="flex flex-wrap items-center gap-1.5 text-[11px] text-slate-600">
                                    <span>${escapeHTML(bv.tuyen_kham || '')}</span>
                                    <span>•</span>
                                    <span class="px-1.5 py-0.5 rounded font-semibold text-[10px] ${dungTuyen ? 'bg-emerald-50 text-emerald-700 border border-emerald-200' : 'bg-amber-50 text-amber-800 border border-amber-200'}">
                                        ${escapeHTML(bvItem.nhanTuyen)}
                                    </span>
                                    <span class="px-1.5 py-0.5 rounded font-bold text-[10px] bg-sky-700 text-white">
                                        BHYT trả ${bvItem.tyLeBHYT}%
                                    </span>
                                    ${bv.so_giay_phep ? `<span class="text-[10px] text-slate-500">• GPHĐ: ${escapeHTML(bv.so_giay_phep)}</span>` : ''}
                                </div>
                                <div class="text-[11px] text-slate-500 line-clamp-1">${escapeHTML(bv.dia_chi || bvItem.chiTietTuyen || '')}</div>
                            </div>

                            <div class="flex sm:flex-col items-center sm:items-end justify-between gap-1.5 shrink-0 border-t sm:border-t-0 pt-2 sm:pt-0">
                                <div class="text-right">
                                    <div class="text-xs font-extrabold ${datDK && bvItem.tienBHYTTra > 0 ? 'text-emerald-700' : 'text-rose-700'}">
                                        Quỹ trả: ${formatVND(bvItem.tienBHYTTra)}
                                    </div>
                                    <div class="text-[10px] text-slate-500">
                                        Tự trả: <strong class="text-rose-700">${formatVND(bvItem.tienDanTuTra)}</strong>
                                    </div>
                                </div>
                                <button type="button" onclick="moPopupPreviewChinhSach(${diseaseIdx}, ${bvIdx})"
                                    class="bg-sky-600 hover:bg-sky-700 text-white font-bold px-3 py-1.5 rounded-lg text-[11px] shadow-2xs whitespace-nowrap">
                                    📄 Xem chính sách chi trả
                                </button>
                            </div>
                        </div>
                    `;
                }).join('')}
            </div>
        </div>
    `;
}

async function thucHienTraCuuMuc1() {
    const cccd = currentUser?.ma_lien_ket || '';
    const query = document.getElementById('muc1Query').value.trim();
    const maBenh = document.getElementById('muc1SelectBenh').value;
    const hinhThuc = document.querySelector('input[name="muc1HinhThuc"]:checked')?.value || 'NOI_TRU';
    const laCapCuu = document.getElementById('muc1CapCuu').checked;

    const container = document.getElementById('muc1KetQuaContainer');
    container.replaceChildren();

    // Không tự động đổ danh sách đề xuất mặc định khi người dùng chưa nhập hoặc chưa chọn bệnh
    if (!query && !maBenh) {
        capNhatBannerBenhVienDangChon();
        container.innerHTML = `
            <div class="bg-white p-4 rounded-xl border border-teal-200 text-center text-xs text-slate-600">
                Vui lòng nhập tên bệnh, triệu chứng (VD: <strong>mổ mắt ở Quận 3</strong>, <strong>gãy xương chân ở Quận 5</strong>) hoặc chọn bệnh ở ô phía trên để xem quyền lợi BHYT.
            </div>
        `;
        return;
    }

    container.innerHTML = `
        <div class="bg-white p-6 rounded-xl border border-teal-200 text-center text-xs text-teal-800 font-semibold animate-pulse">
            ⏳ Đang kiểm tra quyền lợi BHYT và tìm các bệnh viện tốt nhất trong khu vực...
        </div>
    `;

    try {
        const res = await fetch('/api/muc1/de-xuat-quyen-loi', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                maDinhDanh: cccd,
                query,
                maBenh: maBenh || null,
                maBv: muc1SelectedBV,
                customBV: muc1SelectedCustomBV,
                khuVuc: mapSelectedDistrictName || '',
                hinhThuc,
                laCapCuu
            })
        });
        const data = await res.json();
        if (data.error) {
            container.innerHTML = `<div class="bg-red-50 p-4 rounded-xl border border-red-300 text-xs text-red-700 font-semibold">Không thể tra cứu lúc này: ${escapeHTML(data.error)}</div>`;
            return;
        }

        // Cập nhật đồng hồ giờ Việt Nam trả về từ máy chủ
        if (data.gioVietNam) capNhatDongHoVietNam(data.gioVietNam);

        // Chặn & thông báo rõ nếu người dùng nhập từ ngữ KHÔNG liên quan đến bệnh lý / chính sách y tế
        if (data.khongPhuHopYTe) {
            muc1LastKetQua = [];
            capNhatBannerBenhVienDangChon();
            container.innerHTML = `
                <div class="bg-amber-50 border-2 border-amber-300 rounded-2xl p-5 shadow-xs space-y-3">
                    <div class="flex items-start gap-3">
                        <div class="w-10 h-10 rounded-xl bg-amber-200 text-amber-900 flex items-center justify-center text-xl shrink-0">⚠️</div>
                        <div class="space-y-1.5">
                            <h3 class="font-bold text-amber-950 text-sm">Từ ngữ không phù hợp với chính sách Y tế & Bảo hiểm Y tế</h3>
                            <p class="text-xs text-amber-900 leading-relaxed">${escapeHTML(data.thongBaoKhongPhuHop || 'Nội dung bạn nhập không liên quan đến bệnh lý hoặc dịch vụ khám chữa bệnh BHYT.')}</p>
                        </div>
                    </div>
                    <div class="flex flex-wrap items-center gap-1.5 pt-2 border-t border-amber-200 text-xs">
                        <span class="text-amber-800 font-semibold">Thử tra cứu bệnh lý hợp lệ:</span>
                        <button type="button" onclick="thuCauHoiMuc1('Tôi cần mổ mắt ở Quận 3')" class="bg-white hover:bg-sky-50 text-sky-800 px-2.5 py-1 rounded-full border border-sky-200 font-medium">👁️ Mổ mắt Quận 3</button>
                        <button type="button" onclick="thuCauHoiMuc1('Gãy xương chân ở Quận 5')" class="bg-white hover:bg-sky-50 text-sky-800 px-2.5 py-1 rounded-full border border-sky-200 font-medium">🦴 Gãy xương Quận 5</button>
                        <button type="button" onclick="thuCauHoiMuc1('Viêm ruột thừa ở Quận Gò Vấp')" class="bg-white hover:bg-sky-50 text-sky-800 px-2.5 py-1 rounded-full border border-sky-200 font-medium">🩺 Viêm ruột thừa Gò Vấp</button>
                    </div>
                </div>
            `;
            return;
        }

        // Đồng bộ bệnh viện & quận nếu người dùng nhập tên quận trong câu hỏi
        if (data.quanPhatHien) {
            mapSelectedDistrictName = data.quanPhatHien;
        }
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
                        <div class="bg-white rounded-2xl shadow-sm border-2 p-4 sm:p-5 flex flex-col justify-between gap-3.5 ${datDK ? 'border-emerald-300' : 'border-red-300'}">
                            <div class="space-y-3">
                                <div class="flex flex-wrap justify-between items-start gap-2">
                                    <div class="space-y-1">
                                        <div class="flex flex-wrap items-center gap-1.5">
                                            <span class="px-2 py-0.5 rounded font-bold text-[10px] bg-teal-100 text-teal-800 border border-teal-200">
                                                📋 Quyền lợi theo Luật BHYT
                                            </span>
                                            <span class="px-2 py-0.5 rounded font-bold text-[10px] bg-sky-100 text-sky-900 border border-sky-200">
                                                📍 ${escapeHTML(khuVuc)} (${totalBV} bệnh viện)
                                            </span>
                                            ${item.laBenhHiemNgheo ? '<span class="px-2 py-0.5 rounded bg-purple-100 text-purple-900 text-[10px] font-bold border border-purple-300">🩺 Bệnh hiếm/hiểm nghèo (Lên thẳng tuyến trên)</span>' : ''}
                                        </div>
                                        <h3 class="font-bold text-slate-900 text-base">${escapeHTML(item.benh.ten_benh)}</h3>
                                        <p class="text-xs text-slate-600 leading-relaxed">
                                            ${escapeHTML(item.benh.ly_do_quy_dinh || '')}
                                            ${item.benh.dieu_luat_tham_chieu ? `<em class="text-teal-800 font-medium"> (${escapeHTML(item.benh.dieu_luat_tham_chieu)})</em>` : ''}
                                        </p>
                                    </div>
                                    <span class="px-3 py-1 rounded-full text-xs font-bold shrink-0 ${datDK ? 'bg-emerald-700 text-white' : 'bg-red-700 text-white'}">
                                        ${datDK ? '✓ ĐƯỢC CHI TRẢ' : '✕ KHÔNG CHI TRẢ'}
                                    </span>
                                </div>

                                <!-- Bảng dự toán chi phí tại bệnh viện ưu tiên #1 -->
                                <div class="grid grid-cols-3 gap-2 bg-slate-50 p-3 rounded-xl border text-center text-xs">
                                    <div>
                                        <div class="text-[10px] text-slate-500 uppercase">Chi phí dự kiến</div>
                                        <div class="font-bold text-slate-900 mt-0.5">${formatVND(item.chiPhiDuKien)}</div>
                                    </div>
                                    <div class="border-x border-slate-200">
                                        <div class="text-[10px] text-emerald-700 uppercase font-semibold">BHYT trả tối ưu (${item.tyLeBHYT}%)</div>
                                        <div class="font-bold text-emerald-700 mt-0.5">${formatVND(item.tienBHYTTra)}</div>
                                    </div>
                                    <div>
                                        <div class="text-[10px] text-red-700 uppercase font-semibold">Người bệnh tự trả</div>
                                        <div class="font-bold text-red-700 mt-0.5">${formatVND(item.tienDanTuTra)}</div>
                                    </div>
                                </div>

                                <!-- Cảnh báo riêng cho ca mổ / phẫu thuật -->
                                ${item.canhBaoPhauThuat ? `
                                    <div class="bg-amber-50 border border-amber-400 text-amber-950 rounded-xl p-2.5 text-xs font-medium">
                                        ⚠️ ${escapeHTML(item.canhBaoPhauThuat)}
                                    </div>
                                ` : ''}

                                <!-- Danh sách toàn bộ bệnh viện trong quận, ưu tiên quyền lợi tốt nhất -->
                                ${renderDanhSachBenhVienXepHangHTML(item, idx)}
                            </div>

                            <div class="flex flex-wrap justify-between items-center gap-2 pt-2.5 border-t text-xs">
                                <span class="text-[11px] text-slate-500 italic">
                                    Căn cứ: ${escapeHTML(item.luatDanChung?.dieu_khoan || item.benh.dieu_luat_tham_chieu || 'Luật BHYT & Bộ Y tế')}
                                </span>
                                <button type="button" onclick="moPopupPreviewChinhSach(${idx}, 0)"
                                    class="bg-teal-800 hover:bg-teal-900 text-white font-bold px-3.5 py-1.5 rounded-lg shadow-xs">
                                    📄 Xem chính sách BV tối ưu nhất (#1)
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

function resetChatbox() {
    chatHistory = [];
    chatRepliesCache = [];
    const hoTen = currentUser?.ho_ten || 'bạn';
    const theInfo = muc1HoSo
        ? `Mình đã đồng bộ thẻ BHYT của bạn (<strong>Mức hưởng ${muc1HoSo.muc_huong_co_ban}%</strong>, Nơi ĐK ban đầu: <strong>${escapeHTML(muc1HoSo.noi_dang_ky_kcb)}</strong>${muc1HoSo.du_5_nam_lien_tuc ? ', <strong>đã đủ 5 năm liên tục</strong>' : ''}).`
        : 'Bạn có thể cập nhật Thẻ BHYT trong mục Thông tin cá nhân để mình tính Đúng tuyến / Trái tuyến chính xác hơn.';

    const chatBox = document.getElementById('chatBox');
    chatBox.innerHTML = `
        <div class="flex items-start gap-2.5">
            <div class="w-7 h-7 rounded-full bg-gradient-to-br from-indigo-600 to-teal-600 text-white flex items-center justify-center text-xs shrink-0 shadow">✨</div>
            <div class="bg-gradient-to-br from-indigo-50/70 to-teal-50/80 border border-indigo-200 text-slate-800 p-3 rounded-2xl rounded-tl-sm max-w-[88%] text-xs leading-relaxed space-y-1.5">
                <div>Xin chào <strong>${escapeHTML(hoTen)}</strong>! Mình là <strong>Trợ lý AI chuyên sâu về Quyền lợi Bảo hiểm Y tế & 6 Loại Phiếu Quyền Lợi</strong>.</div>
                <div>${theInfo}</div>
                <div class="text-slate-600">Hãy hỏi mình về chi phí chi trả theo bệnh/bệnh viện, điều kiện hoàn tiền mộc đỏ (Thông tư 22/2024), hoặc nhờ mình chọn sẵn đúng loại phiếu cần gửi nhé!</div>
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

    // 1. Hiển thị tin nhắn người dân
    chatBox.innerHTML += `
        <div class="flex justify-end items-start gap-2">
            <div class="bg-teal-800 text-white px-3.5 py-2.5 rounded-2xl rounded-tr-sm max-w-[82%] text-xs leading-relaxed shadow-xs">
                ${escapeHTML(msg)}
            </div>
            <div class="w-7 h-7 rounded-full bg-slate-200 text-slate-700 flex items-center justify-center text-xs font-bold shrink-0">👤</div>
        </div>`;

    // 2. Hiển thị hiệu ứng AI đang suy nghĩ (kiểu Gemini)
    const typingId = 'typing-' + Date.now();
    chatBox.innerHTML += `
        <div id="${typingId}" class="flex items-start gap-2.5">
            <div class="w-7 h-7 rounded-full bg-gradient-to-br from-indigo-600 to-teal-600 text-white flex items-center justify-center text-xs shrink-0 animate-pulse">✨</div>
            <div class="bg-slate-100 border border-slate-200 text-slate-600 px-3.5 py-2.5 rounded-2xl rounded-tl-sm text-xs flex items-center gap-2">
                <span class="inline-block w-2 h-2 rounded-full bg-indigo-500 animate-bounce"></span>
                <span class="inline-block w-2 h-2 rounded-full bg-teal-500 animate-bounce" style="animation-delay:0.15s"></span>
                <span class="inline-block w-2 h-2 rounded-full bg-emerald-500 animate-bounce" style="animation-delay:0.3s"></span>
                <span class="italic">AI đang đối chiếu thẻ BHYT & Luật BHYT...</span>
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
                history: chatHistory
            })
        });
        const data = await res.json();
        document.getElementById(typingId)?.remove();

        if (data.error) {
            chatBox.innerHTML += `<div class="text-xs text-red-700 bg-red-50 border border-red-200 p-2.5 rounded-xl">Lỗi: ${escapeHTML(data.error)}</div>`;
            return;
        }

        // Lưu lịch sử hội thoại đa lượt
        chatHistory.push({ role: 'user', text: msg });
        chatHistory.push({ role: 'model', text: data.traLoi });
        if (chatHistory.length > 14) chatHistory = chatHistory.slice(-14);

        const replyIdx = chatRepliesCache.push(data) - 1;
        const isGeminiLive = data.engine === 'GEMINI_LIVE';

        // Cập nhật badge engine thực tế vừa phản hồi
        const badge = document.getElementById('chatEngineBadge');
        if (badge && isGeminiLive) {
            badge.innerText = `✨ Gemini Live (${data.model})`;
            badge.className = 'text-[10px] px-2 py-0.5 rounded-full bg-emerald-500/25 text-emerald-200 border border-emerald-400/50 font-bold';
        }

        const loaiDon = data.phanLoai?.loaiDon;
        chatBox.innerHTML += `
            <div class="flex items-start gap-2.5">
                <div class="w-7 h-7 rounded-full bg-gradient-to-br from-indigo-600 to-teal-600 text-white flex items-center justify-center text-xs shrink-0 shadow">✨</div>
                <div class="bg-white border-2 ${data.laNgoaiPhamVi ? 'border-amber-300 bg-amber-50/40' : 'border-indigo-200'} text-slate-800 p-3.5 rounded-2xl rounded-tl-sm max-w-[90%] text-xs leading-relaxed space-y-2.5 shadow-xs">
                    <div class="flex items-center justify-between gap-2 text-[10px] text-slate-400 border-b border-slate-100 pb-1">
                        <span class="font-bold ${isGeminiLive ? 'text-indigo-700' : 'text-teal-700'}">
                            ${isGeminiLive ? `✨ Gemini AI (${escapeHTML(data.model)})` : '🤖 Trợ Lý AI BHYT (Grounded PostgreSQL)'}
                        </span>
                        ${data.laNgoaiPhamVi ? '<span class="text-amber-700 font-semibold">Ngoài phạm vi BHYT</span>' : ''}
                    </div>

                    <div class="text-slate-800">${formatMarkdownChat(data.traLoi)}</div>

                    ${loaiDon ? `
                        <div class="bg-teal-50 border border-teal-200 rounded-xl p-2.5 space-y-1.5">
                            <div class="text-[11px] text-teal-900">
                                🏷️ <strong>Loại phiếu quyền lợi phù hợp:</strong>
                                <span class="font-bold text-red-700">${escapeHTML(loaiDon)}</span>
                            </div>
                            <div class="flex flex-wrap gap-1.5">
                                <button type="button" onclick="taoPhieuTuChat(${replyIdx})"
                                    class="bg-teal-800 hover:bg-teal-900 text-white font-bold px-3 py-1 rounded-lg text-[11px] shadow-xs">
                                    📝 Điền sẵn & Nộp phiếu này
                                </button>
                                ${data.luatKhop ? `
                                    <button type="button" onclick="moPopupLuatTuChat(${replyIdx})"
                                        class="bg-amber-400 hover:bg-amber-500 text-slate-900 font-bold px-2.5 py-1 rounded-lg text-[11px]">
                                        📄 Xem dẫn chứng luật
                                    </button>
                                ` : ''}
                                ${data.hanhDongGoiY === 'TRA_CUU_MUC_1' ? `
                                    <button type="button" onclick="closeModal('modalChatbox'); switchTab('TRA_CUU');"
                                        class="bg-indigo-100 hover:bg-indigo-200 text-indigo-900 font-bold px-2.5 py-1 rounded-lg text-[11px]">
                                        🔍 Mở Mục 1 Tra cứu
                                    </button>
                                ` : ''}
                            </div>
                        </div>
                    ` : (data.luatKhop ? `
                        <div>
                            <button type="button" onclick="moPopupLuatTuChat(${replyIdx})"
                                class="bg-amber-400 hover:bg-amber-500 text-slate-900 font-bold px-2.5 py-1 rounded-lg text-[11px]">
                                📄 Xem dẫn chứng luật liên quan
                            </button>
                        </div>
                    ` : '')}
                </div>
            </div>`;
        chatBox.scrollTop = chatBox.scrollHeight;

        // Cập nhật câu hỏi gợi ý nối tiếp theo ngữ cảnh
        document.getElementById('suggestedQuestions').innerHTML = (data.cauHoiGoiY || []).map(q => `
            <button type="button" onclick='guiChat(${JSON.stringify(q)})'
                class="text-xs bg-indigo-50 hover:bg-indigo-100 text-indigo-900 border border-indigo-200 px-3 py-1 rounded-full font-medium transition-colors">
                ✨ ${escapeHTML(q)}
            </button>
        `).join('');

        // Cập nhật danh sách biểu mẫu gọn nhẹ
        document.getElementById('listBieuMauGoiY').innerHTML = (data.bieuMauLienQuan || []).map(bm => `
            <div class="p-2.5 border rounded-lg bg-slate-50 flex justify-between items-center gap-2">
                <div>
                    <span class="px-1.5 py-0.5 bg-teal-100 text-teal-800 rounded font-bold">${escapeHTML(bm.loai_thu_tuc)}</span>
                    <strong class="ml-1">${escapeHTML(bm.ten_bieu_mau)}</strong>
                    <p class="text-slate-500 mt-0.5">${escapeHTML(bm.mo_ta_ngan)} (${escapeHTML(bm.bo_phan_tiep_nhan)})</p>
                </div>
                <button type="button" onclick='chonBieuMau(${JSON.stringify(bm.ten_bieu_mau)}, ${JSON.stringify(loaiDon || NHOM_QUYEN_LOI_6[5].ten)}, ${JSON.stringify(bm.mo_ta_ngan)})'
                    class="bg-red-700 hover:bg-red-800 text-white px-2.5 py-1 rounded shrink-0 font-semibold">Dùng mẫu</button>
            </div>
        `).join('');
    } catch (err) {
        document.getElementById(typingId)?.remove();
        chatBox.innerHTML += `<div class="text-xs text-red-700 bg-red-50 border border-red-200 p-2.5 rounded-xl">Không kết nối được máy chủ AI: ${escapeHTML(err.message)}</div>`;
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

function khoiTaoLeafletMap(lat = 10.8037, lon = 106.6951) {
    if (typeof L === 'undefined') return;
    if (!leafletMap) {
        leafletMap = L.map('leafletMapContainer').setView([lat, lon], 13);
        // Thay cờ mặc định của Leaflet thành nhãn Bản đồ Y tế Việt Nam
        if (leafletMap.attributionControl) {
            leafletMap.attributionControl.setPrefix('🇻🇳 Bản đồ Y tế Việt Nam');
        }
        L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
            maxZoom: 19,
            attribution: '&copy; OpenStreetMap'
        }).addTo(leafletMap);
        leafletMarkersLayer = L.layerGroup().addTo(leafletMap);
        leafletBeaconLayer = L.layerGroup().addTo(leafletMap);

        // Cho phép bấm trực tiếp lên bản đồ để đặt lại vị trí chính xác nếu GPS máy tính bàn/Wi-Fi bị lệch
        leafletMap.on('click', (ev) => {
            const { lat: cLat, lng: cLon } = ev.latlng;
            mapUserGPS = { lat: cLat, lon: cLon, manual: true };
            mapSelectedDistrictName = '';
            document.getElementById('mapModalKhuVuc').value = `Vị trí đã chọn (${cLat.toFixed(4)}, ${cLon.toFixed(4)})`;
            hienThongBaoGPS(`📍 Đã chốt vị trí chính xác của bạn tại (${cLat.toFixed(4)}, ${cLon.toFixed(4)}) — đang tìm toàn bộ cơ sở y tế gần nhất trong bán kính 6 km!`);
            timBenhVienQuaMapAPI({ flashUserNode: true, nearbyOnly: true });
        });
    } else {
        leafletMap.setView([lat, lon], 13);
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

    await taiQuanHuyenTheoTinh(provinceCode || mapCurrentProvince.code || 79);

    if (autoGPS) {
        quetQuanhViTriCuaToi();
        return;
    }

    const inputKV = document.getElementById('mapModalKhuVuc');
    if (!inputKV.value.trim()) {
        inputKV.value = muc1HoSo?.khu_vuc_sinh_song || muc1HoSo?.dia_chi || 'Quận Bình Thạnh, Thành phố Hồ Chí Minh';
    }
    timBenhVienQuaMapAPI();
}

let mapAllProvincesCache = [];
let mapDropdownTab = 'DISTRICTS'; // 'DISTRICTS' | 'PROVINCES'

function toggleDropdownDiaGioi() {
    const dd = document.getElementById('mapDiaGioiDropdown');
    if (!dd) return;
    if (!dd.classList.contains('hidden')) {
        anGoiYDiaGioi();
    } else {
        moDropdownDiaGioi('DISTRICTS');
    }
}

async function moDropdownDiaGioi(mode = 'AUTO') {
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
    mapSelectedDistrictName = '';
    mapUserGPS = null;
    document.getElementById('mapModalKhuVuc').value = name;
    await taiQuanHuyenTheoTinh(code);
    // Giữ mở dropdown và chuyển ngay sang list Quận/Huyện của Tỉnh vừa chọn!
    mapDropdownTab = 'DISTRICTS';
    renderDropdownListDiaGioi();
    timBenhVienQuaMapAPI();
}

async function taiQuanHuyenTheoTinh(code = 79) {
    const res = await fetch(`/api/dia-gioi/tinh-thanh/${encodeURIComponent(code)}/quan-huyen`);
    const data = await res.json();
    if (data.error) return;

    mapCurrentProvince = data.province || { code: 79, name: 'Thành phố Hồ Chí Minh' };
    mapCurrentDistricts = data.districts || [];

    document.getElementById('mapCurrentProvinceName').innerText = mapCurrentProvince.name;
    const badge = document.getElementById('mapDiaGioiApiBadge');
    if (badge) badge.innerText = data.apiOnline ? '🌐 Provinces API' : '🗄️ Danh mục chuẩn';
}

function renderDistrictChips() {
    // Giữ tương thích nếu nơi khác gọi
}

async function chonQuanHuyen(districtName) {
    mapSelectedDistrictName = districtName;
    mapUserGPS = null;
    anGoiYDiaGioi();
    document.getElementById('mapModalKhuVuc').value = `${districtName}, ${mapCurrentProvince.name}`;
    document.getElementById('mapModalTenBV').value = '';
    await timBenhVienQuaMapAPI({ openHospitalDropdown: true });
}

function chonToanTinh() {
    mapSelectedDistrictName = '';
    mapUserGPS = null;
    anGoiYDiaGioi();
    document.getElementById('mapModalKhuVuc').value = mapCurrentProvince.name;
    document.getElementById('mapModalTenBV').value = '';
    timBenhVienQuaMapAPI();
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
    const dd = document.getElementById('mapBenhVienDropdown');
    const q = normalizeClient(document.getElementById('mapModalTenBV')?.value || '');
    if (!dd) return;

    const filtered = mapSearchHospitals
        .map((bv, idx) => ({ bv, idx }))
        .filter(({ bv }) => !q || normalizeClient(bv.ten_benh_vien).includes(q) || normalizeClient(bv.tuyen_kham).includes(q));

    if (filtered.length === 0) {
        dd.innerHTML = `<div class="p-3 text-xs text-slate-400">Chưa có bệnh viện khớp "${escapeHTML(document.getElementById('mapModalTenBV')?.value || '')}" — bấm <strong>🔍 Quét Map</strong> để tìm mới qua API.</div>`;
    } else {
        dd.innerHTML = `
            <div class="px-3 py-1.5 bg-emerald-50 text-[10px] font-bold text-emerald-900 uppercase sticky top-0 border-b">
                Danh sách ${filtered.length} bệnh viện tại ${escapeHTML(mapSelectedDistrictName || mapCurrentProvince.name)}
            </div>
            ${filtered.map(({ bv, idx }) => `
                <button type="button" onmousedown="event.preventDefault(); chonBenhVienTuDropdown(${idx})"
                    class="w-full text-left px-3 py-2 hover:bg-emerald-50 flex justify-between items-center gap-2 transition-colors">
                    <div class="min-w-0">
                        <div class="font-bold text-slate-900 text-xs truncate">
                            🏥 ${escapeHTML(bv.ten_benh_vien)}
                        </div>
                        <div class="text-[10px] text-slate-500">
                            ${escapeHTML(bv.tuyen_kham)} • Cách <strong>${bv.khoang_cach_km} km</strong> • ${nhanNguonBV(bv.nguon)}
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
    const dd = document.getElementById('mapBenhVienDropdown');
    if (!dd) return;
    if (dd.classList.contains('hidden')) hienListBenhVienAPI();
    else anListBenhVienAPI();
}

function chonBenhVienTuDropdown(idx) {
    const bv = mapSearchHospitals[idx];
    if (!bv) return;
    document.getElementById('mapModalTenBV').value = bv.ten_benh_vien;
    anListBenhVienAPI();
    focusMarkerTrenMap(idx);
}

// Gõ từng chữ cái -> hiện ngay các Tỉnh/Thành phố & Quận/Huyện khớp ngay bên dưới thanh tìm kiếm
function goiYDiaGioiLive() {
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
    const item = mapSuggestionsCache[idx];
    if (!item) return;
    mapUserGPS = null;

    if (item.type === 'PROVINCE') {
        await chonTinhTuDropdown(item.provinceCode, item.provinceName);
    } else {
        anGoiYDiaGioi();
        mapSelectedDistrictName = item.districtName;
        document.getElementById('mapModalKhuVuc').value = `${item.districtName}, ${item.provinceName}`;
        if (item.provinceCode !== mapCurrentProvince.code) {
            await taiQuanHuyenTheoTinh(item.provinceCode);
        }
        timBenhVienQuaMapAPI({ openHospitalDropdown: true });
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

function quetQuanhViTriCuaToi() {
    anGoiYDiaGioi();
    anListBenhVienAPI();
    const btn = document.getElementById('btnGPSLocation');
    if (btn) btn.innerHTML = '📡 Định vị...';

    const finishWithCoords = (lat, lon, label, note) => {
        if (btn) btn.innerHTML = '📍 Vị trí tôi';
        mapUserGPS = { lat, lon };
        mapSelectedDistrictName = '';
        if (label) document.getElementById('mapModalKhuVuc').value = label;
        hienThongBaoGPS(note);
        timBenhVienQuaMapAPI({ flashUserNode: true, nearbyOnly: true });
    };

    if (!navigator.geolocation) {
        finishWithCoords(10.8037, 106.6951, 'Vị trí quanh tôi (TP.HCM)',
            '📍 Trình duyệt không hỗ trợ GPS — bạn hãy bấm trực tiếp lên vị trí của mình trên bản đồ hoặc kéo ghim xanh để định vị chính xác 100%!');
        return;
    }

    navigator.geolocation.getCurrentPosition(
        (pos) => {
            const acc = Math.round(pos.coords.accuracy || 0);
            const isDesktopInaccurate = acc > 100;
            const note = isDesktopInaccurate
                ? `📍 Đã định vị qua Wi-Fi/máy tính (sai số ±${acc}m nên có thể lệch sang quận kế bên). Hãy BẤM TRỰC TIẾP lên vị trí nhà bạn trên bản đồ hoặc KÉO GHIM XANH để chốt chính xác 100%!`
                : `📍 Đã xác định vị trí GPS chính xác của bạn (sai số ±${acc}m) — đang liệt kê toàn bộ cơ sở y tế gần nhất trong bán kính 6 km!`;
            finishWithCoords(
                pos.coords.latitude,
                pos.coords.longitude,
                `Quanh vị trí của tôi (${pos.coords.latitude.toFixed(4)}, ${pos.coords.longitude.toFixed(4)})`,
                note
            );
        },
        () => {
            finishWithCoords(10.8037, 106.6951, 'Vị trí quanh tôi (TP.HCM)',
                '📍 Không lấy được GPS trình duyệt — hãy bấm trực tiếp lên vị trí của bạn trên bản đồ để tìm các bệnh viện gần nhất!');
        },
        { enableHighAccuracy: true, timeout: 8000, maximumAge: 0 }
    );
}

async function timBenhVienQuaMapAPI(opts = {}) {
    anGoiYDiaGioi();
    const khuVuc = (document.getElementById('mapModalKhuVuc')?.value || '').trim() || mapCurrentProvince.name;
    const tenBenhVien = (document.getElementById('mapModalTenBV')?.value || '').trim();

    const btn = document.getElementById('btnSearchMapModal');
    const oldText = btn ? btn.innerHTML : '';
    if (btn) {
        btn.disabled = true;
        btn.innerHTML = '⏳ Đang quét...';
    }

    try {
        const cccd = currentUser?.ma_lien_ket || '';
        const params = new URLSearchParams({ khuVuc, tenBenhVien, maDinhDanh: cccd });
        if (mapUserGPS) {
            params.set('userLat', String(mapUserGPS.lat));
            params.set('userLon', String(mapUserGPS.lon));
            if (opts.nearbyOnly) params.set('nearbyOnly', 'true');
        }

        const res = await fetch(`/api/map/tim-benh-vien?${params.toString()}`);
        const data = await res.json();
        if (data.error) return alert('Lỗi gọi Map API: ' + data.error);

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

        const titleEl = document.getElementById('mapHospitalListTitle');
        if (titleEl) {
            titleEl.innerText = opts.nearbyOnly
                ? 'Cơ sở y tế gần vị trí của bạn (bán kính 6 km):'
                : `Toàn bộ cơ sở y tế tại ${mapSelectedDistrictName || khuVuc}:`;
        }
        const countEl = document.getElementById('mapHospitalCount');
        if (countEl) countEl.innerText = `${mapSearchHospitals.length} cơ sở y tế`;

        renderBanDoLeaflet(data.center, mapSearchHospitals, data.userLocation, Boolean(opts.flashUserNode));
        renderKetQuaMapModal(mapSearchHospitals);

        if (opts.openHospitalDropdown && mapSearchHospitals.length > 0) {
            hienListBenhVienAPI();
        }
    } finally {
        if (btn) {
            btn.disabled = false;
            btn.innerHTML = oldText;
        }
    }
}

function renderBanDoLeaflet(center, hospitals, userLocation, flashUserNode = false) {
    if (typeof L === 'undefined') return;
    const cLat = Number(userLocation?.lat || center?.lat) || 10.8037;
    const cLon = Number(userLocation?.lon || center?.lon) || 106.6951;
    khoiTaoLeafletMap(cLat, cLon);

    if (!leafletMarkersLayer) return;
    leafletMarkersLayer.clearLayers();
    hospitalMarkersByIdx = {};

    // Node vị trí của bạn / tâm khu vực
    L.circle([cLat, cLon], {
        radius: 300, color: '#0284c7', fillColor: '#38bdf8', fillOpacity: 0.16, weight: 1.5
    }).addTo(leafletMarkersLayer);

    const userPinIcon = L.divIcon({
        className: '',
        iconSize: [24, 24],
        iconAnchor: [12, 12],
        html: `<div style="width:22px;height:22px;border-radius:9999px;background:#0284c7;border:3px solid #fff;box-shadow:0 2px 8px rgba(2,132,199,0.65);cursor:grab;"></div>`
    });
    const nodeMarker = L.marker([cLat, cLon], { icon: userPinIcon, draggable: true, zIndexOffset: 900 }).addTo(leafletMarkersLayer);
    nodeMarker.on('dragend', (ev) => {
        const p = ev.target.getLatLng();
        mapUserGPS = { lat: p.lat, lon: p.lng, manual: true };
        mapSelectedDistrictName = '';
        document.getElementById('mapModalKhuVuc').value = `Vị trí đã chọn (${p.lat.toFixed(4)}, ${p.lng.toFixed(4)})`;
        hienThongBaoGPS(`📍 Đã kéo ghim tới vị trí (${p.lat.toFixed(4)}, ${p.lng.toFixed(4)}) — đang cập nhật các bệnh viện gần bạn nhất!`);
        timBenhVienQuaMapAPI({ flashUserNode: true, nearbyOnly: true });
    });

    nodeMarker.bindPopup(
        userLocation
            ? `<strong>📍 Vị trí của bạn</strong><br/>Tọa độ: ${cLat.toFixed(4)}, ${cLon.toFixed(4)}<br/><span style="color:#0369a1;font-size:11px;">(Kéo ghim xanh này hoặc bấm lên bản đồ để chỉnh chuẩn 100%)</span>`
            : `<strong>📍 Tâm khu vực đang quét</strong><br/>${escapeHTML(center?.label || '')}`
    );
    nodeMarker.bindTooltip(userLocation ? '📍 Vị trí của bạn (Kéo để chỉnh)' : '📍 Tâm khu vực', { permanent: false, direction: 'top' });

    const bounds = [[cLat, cLon]];
    hospitals.forEach((bv, idx) => {
        if (!bv.vi_do || !bv.kinh_do) return;
        const lat = Number(bv.vi_do);
        const lon = Number(bv.kinh_do);
        bounds.push([lat, lon]);

        const isDungTuyen = Boolean(bv.dung_tuyen);
        const marker = L.circleMarker([lat, lon], {
            radius: 10,
            color: isDungTuyen ? '#065f46' : '#b45309',
            fillColor: isDungTuyen ? '#10b981' : '#f59e0b',
            fillOpacity: 0.92,
            weight: 2.5
        }).addTo(leafletMarkersLayer);

        marker.bindPopup(`
            <div style="min-width:215px;font-size:12px;">
                <div style="font-weight:700;color:#0f766e;">${escapeHTML(bv.ten_benh_vien)}</div>
                <div style="color:#475569;margin-top:2px;">${escapeHTML(bv.tuyen_kham)} • Cách ${bv.khoang_cach_km} km</div>
                <div style="margin-top:4px;font-weight:700;color:${isDungTuyen ? '#047857' : '#b45309'};">${escapeHTML(bv.nhan_tuyen_chi_tiet)}</div>
                <button type="button" onclick="chonBenhVienTuMap(${idx})"
                    style="margin-top:6px;background:#0f766e;color:#fff;border:none;border-radius:6px;padding:5px 10px;font-weight:700;cursor:pointer;width:100%;">
                    ✓ Chọn tính quyền lợi BHYT
                </button>
            </div>
        `);
        hospitalMarkersByIdx[idx] = marker;
    });

    if (flashUserNode || userLocation) {
        // Phóng mượt tới vị trí của bạn & làm sáng node trong 4.5 giây để người dùng nhận diện ngay!
        leafletMap.flyTo([cLat, cLon], 15, { duration: 0.7 });
        hieuUngSangNode(cLat, cLon, 'blue', 4500);
        setTimeout(() => nodeMarker.openPopup(), 450);
    } else if (bounds.length > 1) {
        leafletMap.fitBounds(bounds, { padding: [32, 32], maxZoom: 14 });
        hieuUngSangNode(cLat, cLon, 'blue', 2800);
    }
    setTimeout(() => leafletMap?.invalidateSize(), 150);
}

function renderKetQuaMapModal(hospitals) {
    const listEl = document.getElementById('mapHospitalResults');
    listEl.innerHTML = hospitals.map((bv, idx) => `
        <div class="p-3 hover:bg-sky-50/70 transition-colors space-y-1.5">
            <div class="flex justify-between items-start gap-2">
                <div class="min-w-0">
                    <div class="font-bold text-slate-900 flex items-center gap-1.5 flex-wrap">
                        <span class="text-sky-700">${idx + 1}.</span>
                        <span>${escapeHTML(bv.ten_benh_vien)}</span>
                        <span class="text-[9px] px-1.5 py-0.5 rounded font-bold ${bv.nguon === 'OPENDATA_TPHCM' ? 'bg-sky-100 text-sky-800' : (bv.nguon === 'OPENDATA_BO_YTE' ? 'bg-emerald-100 text-emerald-800' : 'bg-slate-100 text-slate-700')}">
                            ${nhanNguonBV(bv.nguon)}
                        </span>
                    </div>
                    <div class="flex flex-wrap items-center gap-1.5 mt-1">
                        ${renderBadgeTrangThaiHoatDong(bv.trang_thai_hoat_dong)}
                        ${bv.so_giay_phep ? `<span class="text-[10px] text-slate-500">GPHĐ: ${escapeHTML(bv.so_giay_phep)}</span>` : ''}
                    </div>
                    <div class="text-[11px] text-slate-500 mt-0.5">${escapeHTML(bv.tuyen_kham)} • Cách <strong>${bv.khoang_cach_km} km</strong></div>
                    <div class="text-[10px] text-slate-400 line-clamp-1">${escapeHTML(bv.dia_chi || bv.khu_vuc)}</div>
                </div>
                <span class="px-2 py-0.5 rounded-full text-[10px] font-bold shrink-0 ${bv.dung_tuyen
                    ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                    : 'bg-amber-50 text-amber-800 border border-amber-200'}">
                    ${escapeHTML(bv.nhan_tuyen_chi_tiet)}
                </span>
            </div>
            <div class="flex justify-between items-center pt-1">
                <button type="button" onclick="focusMarkerTrenMap(${idx})"
                    class="text-[11px] text-sky-700 hover:underline font-semibold">✨ Xem vị trí trên bản đồ</button>
                <button type="button" onclick="chonBenhVienTuMap(${idx})"
                    class="bg-sky-600 hover:bg-sky-700 text-white px-3 py-1 rounded-lg text-[11px] font-bold">
                    ✓ Chọn bệnh viện này
                </button>
            </div>
        </div>
    `).join('') || '<p class="text-slate-400 text-xs p-3">Không tìm thấy bệnh viện nào ở khu vực này.</p>';
}

function focusMarkerTrenMap(idx) {
    const bv = mapSearchHospitals[idx];
    if (!bv || !leafletMap || !bv.vi_do || !bv.kinh_do) return;
    const lat = Number(bv.vi_do);
    const lon = Number(bv.kinh_do);
    leafletMap.flyTo([lat, lon], 15, { duration: 0.65 });
    // Làm sáng node bệnh viện trong 4.5 giây + mở popup để dễ nhận diện ngay
    hieuUngSangNode(lat, lon, bv.dung_tuyen ? 'green' : 'amber', 4500);
    setTimeout(() => hospitalMarkersByIdx[idx]?.openPopup(), 400);
}

function chonBenhVienTuMap(idx) {
    const bv = mapSearchHospitals[idx];
    if (!bv) return;

    if (!muc1BVList.some(x => x.ma_bv === bv.ma_bv)) {
        muc1BVList = [bv, ...muc1BVList];
    }
    muc1SelectedBV = bv.ma_bv;
    muc1SelectedCustomBV = bv.nguon !== 'DB_POSTGRES' ? bv : null;

    closeModal('modalBanDoBV');
    renderDanhSachBVMuc1();
    capNhatBannerBenhVienDangChon();

    const container = document.getElementById('muc1KetQuaContainer');
    container.replaceChildren();
    const hasSearch = Boolean(document.getElementById('muc1Query')?.value.trim() || document.getElementById('muc1SelectBenh')?.value);
    if (hasSearch) thucHienTraCuuMuc1();
}

window.addEventListener('DOMContentLoaded', () => {
    apDungPhanQuyen();
    capNhatDongHoVietNam();
    setInterval(() => capNhatDongHoVietNam(), 30000);
});
