// ==========================================================
// MODULE DÙNG CHUNG: TRẠNG THÁI, ĐĂNG NHẬP, PHÂN QUYỀN & MODAL
// ==========================================================
let currentUser = JSON.parse(localStorage.getItem('user_is027')) || null;
let danhSachCanBo = [];
let chartTTInstance = null;
let chartLVInstance = null;

// State Mục 1 (Chỉ tra cứu - SELECT)
let muc1HoSo = null;
let muc1MucHuongGiaLap = 80;
let muc1BenhList = [];

function taiKhoanDaCoTheBHYT() {
    if (muc1HoSo && muc1HoSo.ma_the_bhyt) return true;
    if (currentUser && currentUser.coTheBHYT === true) return true;
    return false;
}
let muc1BVList = [];
let muc1SelectedBV = null;
let muc1SelectedCustomBV = null;
let muc1LastKetQua = [];
let muc1PreviewedHospitals = new Set();
let muc1LocationMode = null; // null | 'BHYT_REGISTERED' | 'MY_GPS' | 'EXPLICIT'
let muc1UserAddressText = '';
let muc1BenhVienLoadingMsg = '';
let muc1BenhVienErrorMsg = '';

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

// State Mục 2 (Phân loại AI 5 nhóm chuẩn BHXH & Nộp phiếu)
const NHOM_QUYEN_LOI_6 = [
    {
        ten: 'Đề nghị thanh toán trực tiếp chi phí BHYT (Hoàn tiền)',
        icon: '💰',
        maDieuLuat: 'LUAT_31',
        tuKhoaChinhSach: 'thanh toán trực tiếp',
        sla: 'Tối đa 40 ngày làm việc (kể từ ngày nhận đủ hồ sơ)',
        coDieuKienHoanTien: true,
        luuYNgan: 'Áp dụng thanh toán trực tiếp khi thuộc 1 trong 4 trường hợp luật định tại Điều 31 Luật BHYT & Thông tư 22/2024/TT-BYT.',
        moTa: 'Hoàn tiền theo Điều 31 (cấp cứu, mua thuốc hiếm/thiết bị y tế TT 22/2024, lỗi thẻ, cơ sở chưa ký HĐ).',
        canBoXuLy: 'Kiểm tra có thuộc 1 trong 4 trường hợp Điều 31 & Thông tư 22/2024/TT-BYT và đối chiếu hóa đơn hợp pháp bạn nộp.',
        checklistChuanBi: [
            'Giấy ra viện / Phiếu khám bệnh có đóng mộc đỏ của cơ sở y tế',
            'Hóa đơn tài chính / biên lai gốc hợp lệ (kèm chỉ định bác sĩ & xác nhận hết thuốc nếu mua ngoài theo TT 22/2024/TT-BYT)',
            'Bản chụp Thẻ BHYT / CCCD gắn chip hoặc VNeID mức 2',
            'Số tài khoản ngân hàng chính chủ (để cơ quan BHXH chuyển khoản tiền hoàn)'
        ],
        giayToCanNop: [
            'Thiếu Hóa đơn tài chính / biên lai gốc mua thuốc, thiết bị y tế hợp pháp',
            'Thiếu Giấy ra viện, phiếu khám bệnh có đóng mộc đỏ của đợt điều trị',
            'Thiếu Đơn thuốc / Phiếu chỉ định của bác sĩ (trường hợp mua ngoài theo TT 22/2024/TT-BYT)',
            'Thiếu Bản chụp Thẻ BHYT / CCCD và Số tài khoản ngân hàng nhận tiền hoàn'
        ]
    },
    {
        ten: 'Yêu cầu thẩm định quyền lợi Phẫu thuật & Vật tư y tế',
        tenHienThi: 'Đối chiếu mức chi trả BHYT Phẫu thuật & Thiết bị y tế',
        icon: '🔪',
        maDieuLuat: 'LUAT_21',
        tuKhoaChinhSach: 'phẫu thuật',
        sla: '10 – 15 ngày làm việc',
        coDieuKienHoanTien: false,
        luuYNgan: 'Đối chiếu phạm vi & mức trần thanh toán BHYT cho ca phẫu thuật, kỹ thuật cao (stent, khớp nhân tạo, nẹp vít, thủy tinh thể...) theo Điều 21 Luật BHYT. Vật tư tiêu hao ngoài danh mục hoặc vượt mức trần sẽ phải đồng chi trả.',
        moTa: 'Đối chiếu phạm vi & mức trần chi trả BHYT ca mổ, thiết bị y tế theo Điều 21.',
        canBoXuLy: 'Đối chiếu bảng kê chi phí bạn nộp với danh mục & mức trần chi trả BHYT (Điều 21, không tự đọc bệnh án).',
        checklistChuanBi: [
            'Bảng kê chi tiết chi phí phẫu thuật & vật tư y tế (Mẫu 01/BV hoặc 02/BV)',
            'Giấy ra viện có đóng dấu mộc đỏ của bệnh viện',
            'Hóa đơn thanh toán phần vật tư y tế / dịch vụ kỹ thuật cao',
            'Phiếu chuyển cơ sở KCB BHYT (nếu có)'
        ],
        giayToCanNop: [
            'Thiếu Bảng kê chi tiết chi phí phẫu thuật & thiết bị y tế (Mẫu 01/BV, 02/BV)',
            'Thiếu Giấy ra viện có đóng dấu của cơ sở khám chữa bệnh',
            'Thiếu Hóa đơn thanh toán phần thiết bị y tế / dịch vụ kỹ thuật',
            'Thiếu Phiếu chuyển cơ sở khám chữa bệnh BHYT (nếu có)'
        ]
    },
    {
        ten: 'Đề nghị xác nhận quyền lợi Bệnh hiểm nghèo / 5 năm liên tục',
        icon: '🩺',
        maDieuLuat: 'LUAT_22_TRAI_TUYEN',
        tuKhoaChinhSach: '5 năm liên tục',
        sla: '05 – 10 ngày làm việc',
        coDieuKienHoanTien: false,
        luuYNgan: 'Cấp Giấy chứng nhận không cùng chi trả trong năm (đủ 5 năm liên tục + cùng chi trả vượt 6 lần mức tham chiếu) hoặc xác nhận nhóm 62 bệnh hiếm/hiểm nghèo được lên thẳng Cấp Chuyên sâu theo Thông tư 01/2025/TT-BYT.',
        moTa: 'Miễn cùng chi trả 5 năm liên tục (>6 lần mức tham chiếu) hoặc bệnh hiếm/hiểm nghèo lên thẳng cấp trên.',
        canBoXuLy: 'Kiểm tra mốc 5 năm trên thẻ BHYT, tổng biên lai cùng chi trả và chẩn đoán bệnh hiếm/hiểm nghèo (Điều 22).',
        checklistChuanBi: [
            'Các biên lai đồng chi trả BHYT trong năm (tổng vượt 6 lần mức tham chiếu)',
            'Giấy xác nhận chẩn đoán bệnh hiếm / bệnh hiểm nghèo của cơ sở y tế',
            'Ảnh chụp Thẻ BHYT / VssID thể hiện mốc thời điểm đủ 5 năm liên tục',
            'Giấy ra viện của đợt điều trị gần nhất'
        ],
        giayToCanNop: [
            'Thiếu Các biên lai cùng chi trả BHYT trong năm (đối chiếu vượt 6 lần mức tham chiếu)',
            'Thiếu Giấy xác nhận chẩn đoán bệnh hiếm / bệnh hiểm nghèo của cơ sở y tế',
            'Thiếu Bản chụp Thẻ BHYT / VssID thể hiện thời điểm đủ 5 năm liên tục',
            'Thiếu Giấy ra viện của đợt điều trị gần nhất'
        ]
    },
    {
        ten: 'Đề nghị gia hạn / Chuyển đổi thông tin thẻ BHYT',
        icon: '🪪',
        maDieuLuat: 'LUAT_19_26',
        tuKhoaChinhSach: 'gia hạn thẻ BHYT',
        sla: '03 – 05 ngày làm việc',
        coDieuKienHoanTien: false,
        luuYNgan: 'Áp dụng khi gia hạn thẻ BHYT liên tục tránh gián đoạn mốc 5 năm, sửa sai thông tin cá nhân trên thẻ hoặc đổi nơi đăng ký KCB ban đầu (tiếp nhận trong 15 ngày đầu mỗi quý: tháng 1, 4, 7, 10).',
        moTa: 'Gia hạn thẻ liên tục, đổi thẻ sửa sai thông tin hoặc đổi nơi ĐK KCB ban đầu (15 ngày đầu mỗi quý).',
        canBoXuLy: 'Kiểm tra thông tin thẻ hiện tại và đối chiếu Tờ khai Mẫu TK1-TS, CCCD bạn nộp (Điều 16, 19, 26).',
        checklistChuanBi: [
            'CCCD gắn chip (2 mặt) hoặc Giấy khai sinh để đối chiếu thông tin',
            'Tờ khai tham gia, điều chỉnh thông tin BHXH, BHYT (Mẫu TK1-TS)',
            'Biên lai đóng tiền gia hạn BHYT (nếu đề nghị gia hạn thẻ)'
        ],
        giayToCanNop: [
            'Thiếu Ảnh chụp CCCD (2 mặt) hoặc Giấy khai sinh để đối chiếu thông tin',
            'Thiếu Tờ khai điều chỉnh thông tin / đổi nơi ĐK KCB ban đầu (Mẫu TK1-TS)',
            'Thiếu Biên lai đóng gia hạn BHYT (nếu đề nghị gia hạn thẻ)'
        ]
    },
    {
        ten: 'Khiếu nại mức hưởng / Từ chối thanh toán BHYT',
        icon: '⚖️',
        maDieuLuat: 'LUAT_22',
        tuKhoaChinhSach: 'mức hưởng',
        sla: '15 – 30 ngày làm việc (theo Luật Khiếu nại)',
        coDieuKienHoanTien: false,
        luuYNgan: 'Gửi khi cơ sở y tế tính sai tỷ lệ % BHYT (Đúng tuyến / Trái tuyến / Cấp cứu / 62 bệnh hiếm / Khám khác nơi ở) hoặc từ chối thanh toán quyền lợi không đúng Điều 21, 22, 28 Luật BHYT.',
        moTa: 'Khiếu nại tính sai mức hưởng %, sai tuyến hoặc bị từ chối thanh toán BHYT không đúng quy định.',
        canBoXuLy: 'Đối chiếu tỷ lệ % trên bảng kê viện phí với mã quyền lợi thẻ BHYT, tình trạng cấp cứu/chuyển tuyến và quy định Điều 21, 22, 28.',
        checklistChuanBi: [
            'Bảng kê chi phí khám chữa bệnh (Mẫu 01/BV hoặc 02/BV) thể hiện tỷ lệ BHYT đã áp',
            'Biên lai thu viện phí / hóa đơn đã thanh toán tại cơ sở y tế',
            'Giấy ra viện / Giấy chuyển tuyến / Giấy xác nhận cấp cứu (nếu có)',
            'Bản chụp Thẻ BHYT / CCCD / VNeID thể hiện đúng mã quyền lợi'
        ],
        giayToCanNop: [
            'Thiếu Bảng kê chi phí khám chữa bệnh (Mẫu 01/BV, 02/BV) có thể hiện tỷ lệ BHYT',
            'Thiếu Biên lai thu viện phí / hóa đơn đã thanh toán',
            'Thiếu Giấy ra viện / Giấy chuyển tuyến / Giấy xác nhận cấp cứu (nếu có)',
            'Thiếu Bản chụp Thẻ BHYT / CCCD / VNeID'
        ]
    }
];

function timNhomQuyenLoiTheoTen(loaiThu) {
    const val = String(loaiThu || '').trim();
    return NHOM_QUYEN_LOI_6.find(n => n.ten === val) || NHOM_QUYEN_LOI_6[0];
}

let muc2SelectedIndex = 0;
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
    'authOverlay', 'modalGuiDon', 'modalChatbox', 'modalLuatBHYT', 'modalBieuDo',
    'modalPhanHoi', 'modalBoSungHoSo', 'modalKiemDuyetAI', 'modalChiTietDon',
    'modalAdminBV', 'modalAdminBenh', 'modalAdminLuat',
    'modalAdminTaiKhoanTN', 'modalAdminRollback', 'modalAdminThemCauHoiAI', 'modalAdminDoiChieuCSDL', 'modalZoomBangLogAI',
    'modalHoSoCaNhan', 'modalChiTietLichSuKham', 'modalBanDoBV', 'modalPreviewAnh',
    'modalDanhMucChiTra', 'modalLienKetTheBHYT', 'modalConfirmTatChinhSachBV'
];

// === CHẾ ĐỘ CHỮ TO (A+) CHO NGƯỜI LỚN TUỔI (LƯU LOCALSTORAGE) ===
const LARGE_TEXT_STORAGE_KEY = 'bhyt_large_text_mode';

function apDungCheDoChuTo(enabled) {
    const isOn = Boolean(enabled);
    document.documentElement.classList.toggle('mode-large-text', isOn);
    try {
        localStorage.setItem(LARGE_TEXT_STORAGE_KEY, isOn ? '1' : '0');
    } catch { }
    const btn = document.getElementById('btnToggleLargeText');
    if (btn) {
        btn.innerText = isOn ? '🔍 A+ Chữ to: BẬT' : '🔍 A+ Chữ to';
        btn.setAttribute('aria-pressed', isOn ? 'true' : 'false');
        btn.className = isOn
            ? 'bg-amber-300 hover:bg-amber-400 text-slate-950 px-2.5 py-1 rounded-lg font-extrabold shadow-xs ring-2 ring-white transition-colors whitespace-nowrap'
            : 'bg-white/95 hover:bg-amber-200 text-slate-900 px-2.5 py-1 rounded-lg font-bold shadow-2xs transition-colors whitespace-nowrap';
    }
}

function toggleCheDoChuTo() {
    const isCurrentlyOn = document.documentElement.classList.contains('mode-large-text');
    apDungCheDoChuTo(!isCurrentlyOn);
}

// Khôi phục ngay chế độ chữ to (nếu người dùng đã bật trước đó) để không bị nhấp nháy cỡ chữ
try {
    if (localStorage.getItem(LARGE_TEXT_STORAGE_KEY) === '1') {
        document.documentElement.classList.add('mode-large-text');
    }
} catch { }

function openModal(id) {
    if (id === 'modalGuiDon' && typeof capNhatHuongDanLoaiDonPopup === 'function') {
        capNhatHuongDanLoaiDonPopup();
    }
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

// === ĐĂNG NHẬP & PHÂN QUYỀN ===
function dongPopupDangNhap() {
    closeModal('authOverlay');
}

function xuLyNutAuthHeader() {
    if (currentUser) {
        dangXuat();
    } else {
        openModal('authOverlay');
    }
}

function hienThongBaoAuth(msg, isSuccess = false) {
    const el = document.getElementById('authFeedbackMsg');
    if (!el) return;
    el.innerText = msg || 'Đăng nhập thất bại, vui lòng kiểm tra lại tài khoản/mật khẩu.';
    el.className = isSuccess
        ? 'mb-3 px-3 py-2 rounded-xl text-xs font-semibold leading-snug bg-emerald-50 border border-emerald-300 text-emerald-900'
        : 'mb-3 px-3 py-2 rounded-xl text-xs font-semibold leading-snug bg-rose-50 border border-rose-300 text-rose-800';
    el.classList.remove('hidden');
}

function anThongBaoAuth() {
    const el = document.getElementById('authFeedbackMsg');
    if (el) {
        el.innerText = '';
        el.classList.add('hidden');
    }
}

function resetTrangThaiPhienMoi() {
    if (typeof dungTatCaRealtimeLich === 'function') dungTatCaRealtimeLich();
    ALL_MODALS.forEach(closeModal);
    muc1HoSo = null;
    muc1MucHuongGiaLap = 80;
    muc1SelectedBV = null;
    muc1SelectedCustomBV = null;
    muc1LastKetQua = [];
    muc1LocationMode = null;
    muc1BenhVienLoadingMsg = '';
    muc1BenhVienErrorMsg = '';
    if (typeof muc1LastGiaiDapNhanh !== 'undefined') muc1LastGiaiDapNhanh = null;
    if (typeof muc1LastDanhGiaAI !== 'undefined') muc1LastDanhGiaAI = null;
    if (typeof chatHistory !== 'undefined') chatHistory = [];
    if (typeof chatRepliesCache !== 'undefined') chatRepliesCache = [];
    if (typeof chatInitialized !== 'undefined') chatInitialized = false;
}

function chuyenTabAuth(mode = 'LOGIN') {
    anThongBaoAuth();
    const isReg = mode === 'REGISTER';
    document.getElementById('formLogin')?.classList.toggle('hidden', isReg);
    document.getElementById('formRegister')?.classList.toggle('hidden', !isReg);
    const bL = document.getElementById('btnAuthTabLogin');
    const bR = document.getElementById('btnAuthTabRegister');
    if (bL) bL.className = !isReg ? 'py-1.5 rounded-lg bg-white text-sky-800 font-bold shadow-2xs' : 'py-1.5 rounded-lg text-slate-600 font-semibold hover:text-slate-900';
    if (bR) bR.className = isReg ? 'py-1.5 rounded-lg bg-white text-teal-800 font-bold shadow-2xs' : 'py-1.5 rounded-lg text-slate-600 font-semibold hover:text-slate-900';
}

async function xuLyDangKy(e) {
    e.preventDefault();
    anThongBaoAuth();
    const btn = document.getElementById('btnSubmitRegister');
    const tenDangNhap = document.getElementById('regUser')?.value.trim() || '';
    const matKhau = document.getElementById('regPass')?.value || '';
    const hoTen = document.getElementById('regHoTen')?.value.trim() || '';
    const maDinhDanh = document.getElementById('regCCCD')?.value.trim() || '';
    const sdt = document.getElementById('regSDT')?.value.trim() || '';
    const diaChi = document.getElementById('regDiaChi')?.value.trim() || '';

    if (!tenDangNhap || !matKhau || !hoTen || !maDinhDanh) {
        return hienThongBaoAuth('Vui lòng nhập đầy đủ Tên đăng nhập, Mật khẩu, Họ tên và số CCCD.', false);
    }

    if (btn) { btn.disabled = true; btn.innerText = '⏳ Đang tạo tài khoản...'; }
    try {
        const res = await fetch('/api/register', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ tenDangNhap, matKhau, hoTen, maDinhDanh, sdt, diaChi })
        });
        let data = null;
        try { data = await res.json(); } catch { }
        if (!res.ok || !data?.success) {
            return hienThongBaoAuth(data?.error || data?.message || 'Đăng ký thất bại, vui lòng kiểm tra lại thông tin.', false);
        }
        chuyenTabAuth('LOGIN');
        const uEl = document.getElementById('loginUser');
        const pEl = document.getElementById('loginPass');
        if (uEl) uEl.value = tenDangNhap;
        if (pEl) pEl.value = matKhau;
        hienThongBaoAuth(data.message || 'Đăng ký thành công! Bạn hãy bấm Đăng nhập.', true);
    } catch (err) {
        hienThongBaoAuth(err?.message || 'Không thể kết nối máy chủ để đăng ký. Vui lòng thử lại.', false);
    } finally {
        if (btn) { btn.disabled = false; btn.innerText = 'Đăng ký tài khoản'; }
    }
}

async function xuLyDangNhap(e) {
    e.preventDefault();
    anThongBaoAuth();
    const btn = document.getElementById('btnSubmitLogin');
    const tenDangNhap = document.getElementById('loginUser')?.value.trim() || '';
    const matKhau = document.getElementById('loginPass')?.value || '';

    if (!tenDangNhap || !matKhau) {
        return hienThongBaoAuth('Vui lòng nhập đầy đủ tên đăng nhập và mật khẩu.', false);
    }

    if (btn) { btn.disabled = true; btn.innerText = '⏳ Đang đăng nhập...'; }
    try {
        const res = await fetch('/api/login', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ tenDangNhap, matKhau })
        });
        let data = null;
        try { data = await res.json(); } catch { }
        if (!res.ok || !data?.success || !data?.user) {
            const errMsg = data?.error || data?.message || 'Đăng nhập thất bại, vui lòng kiểm tra lại tài khoản/mật khẩu.';
            return hienThongBaoAuth(errMsg, false);
        }

        resetTrangThaiPhienMoi();
        currentUser = data.user;
        localStorage.setItem('user_is027', JSON.stringify(currentUser));

        // Mọi vai trò (NGUOI_DAN, TIEP_NHAN, CAN_BO, ADMIN) mở trực tiếp giao diện hợp nhất trên /bhyt.html
        apDungPhanQuyen();
    } catch (err) {
        hienThongBaoAuth(err?.message || 'Đăng nhập thất bại, vui lòng kiểm tra kết nối máy chủ.', false);
    } finally {
        if (btn) { btn.disabled = false; btn.innerText = 'Đăng nhập'; }
    }
}

function dangXuat() {
    resetTrangThaiPhienMoi();
    currentUser = null;
    localStorage.removeItem('user_is027');
    location.reload();
}

function quayLaiTrangTruocAdmin() {
    try {
        if (document.referrer) {
            const refUrl = new URL(document.referrer);
            if (refUrl.origin === window.location.origin && refUrl.href !== window.location.href) {
                window.history.back();
                return;
            }
        }
    } catch { }
    window.location.href = '/index.html';
}

function chuyenVeCongTiepDan() {
    if (currentUser) {
        localStorage.setItem('user_is027', JSON.stringify(currentUser));
    }
    window.location.href = '/index.html';
}

function apDungPhanQuyen() {
    const authBtn = document.getElementById('btnHeaderAuth');
    if (!currentUser) {
        if (authBtn) {
            authBtn.innerText = 'Đăng nhập';
            authBtn.className = 'bg-white hover:bg-sky-50 text-sky-800 px-2.5 py-1 rounded-lg font-semibold';
        }
        openModal('authOverlay');
        return;
    }
    if (authBtn) {
        authBtn.innerText = 'Thoát';
        authBtn.className = 'bg-rose-500 hover:bg-rose-600 text-white px-2.5 py-1 rounded-lg font-semibold';
    }
    // Tương thích dữ liệu phiên đăng nhập cũ trong localStorage
    if (/^tiepnhan/i.test(currentUser.ten_dang_nhap || '') && currentUser.vai_tro === 'CAN_BO') {
        currentUser.vai_tro = 'TIEP_NHAN';
        localStorage.setItem('user_is027', JSON.stringify(currentUser));
    }
    closeModal('authOverlay');
    const role = currentUser.vai_tro;
    const roleLabelMap = {
        NGUOI_DAN: 'Người dân',
        TIEP_NHAN: 'Bộ phận Tiếp nhận',
        CAN_BO: 'Cán bộ Chuyên môn',
        ADMIN: 'Quản trị'
    };
    document.getElementById('userGreeting').innerText = `${currentUser.ho_ten} (${roleLabelMap[role] || role})`;

    // Phân quyền rõ theo vai trò:
    // - NGUOI_DAN: Trang cá nhân + 1. Tra Cứu BHYT + 2. Gửi Đơn Thư
    // - TIEP_NHAN / CAN_BO: Xử Lý Đơn Thư
    // - ADMIN: Chỉ hiển thị Quản Trị Hệ Thống Hợp Nhất
    document.getElementById('navAdminPortal')?.classList.add('hidden');
    document.getElementById('tab-CA_NHAN')?.classList.toggle('hidden', role !== 'NGUOI_DAN');
    document.getElementById('tab-TRA_CUU')?.classList.toggle('hidden', role !== 'NGUOI_DAN');
    document.getElementById('tab-BOI_THUONG')?.classList.toggle('hidden', role !== 'NGUOI_DAN');
    document.getElementById('tab-CAN_BO')?.classList.toggle('hidden', role !== 'TIEP_NHAN' && role !== 'CAN_BO');
    document.getElementById('tab-ADMIN')?.classList.toggle('hidden', role !== 'ADMIN');
    document.getElementById('floatingChatBtn')?.classList.toggle('hidden', role !== 'NGUOI_DAN');
    document.getElementById('btnHeaderHoSo')?.classList.toggle('hidden', role !== 'NGUOI_DAN');

    // Bộ phận Tiếp nhận mới xem được Thời khóa biểu thông minh & Thống kê chung; Cán bộ Chuyên môn có khung Lịch hôm nay Realtime
    document.getElementById('tiepNhanViewSwitch')?.classList.toggle('hidden', role !== 'TIEP_NHAN');
    document.getElementById('btnCbBieuDo')?.classList.toggle('hidden', role !== 'TIEP_NHAN');
    document.getElementById('cbTodayScheduleBox')?.classList.toggle('hidden', role !== 'CAN_BO');
    if (typeof dungTatCaRealtimeLich === 'function') dungTatCaRealtimeLich();

    // Lọc sẵn tùy chọn trạng thái cho đúng vai trò Cán bộ Chuyên môn (không hiện Chờ tiếp nhận / Từ chối)
    const statusFilter = document.getElementById('cbFilterTrangThai');
    if (statusFilter) {
        Array.from(statusFilter.options).forEach(opt => {
            if (role === 'CAN_BO' && (opt.value === 'Chờ tiếp nhận' || opt.value === 'Từ chối tiếp nhận')) {
                opt.hidden = true;
            } else {
                opt.hidden = false;
            }
        });
    }

    if (typeof render6NhomGrid === 'function') render6NhomGrid();

    const tabCanBoBtn = document.getElementById('tab-CAN_BO');
    if (role === 'NGUOI_DAN') {
        const cccd = currentUser.ma_lien_ket || '079203001234';
        const badgeCccd = document.getElementById('badgeCCCD');
        if (badgeCccd) badgeCccd.innerText = `CCCD: ${cccd}`;
        const fCccd = document.getElementById('formCCCD');
        if (fCccd) fCccd.value = cccd;
        const fHoTen = document.getElementById('formHoTen');
        if (fHoTen) fHoTen.value = currentUser.ho_ten;
        // Đọc tham số URL (?tab=tracuu | ?tab=donthu & focus=map) khi chuyển từ Trang tổng quan index.html sang bhyt.html
        let targetTab = 'CA_NHAN';
        let focusTarget = '';
        try {
            const urlParams = new URLSearchParams(window.location.search);
            const rawTab = (urlParams.get('tab') || '').trim().toLowerCase();
            focusTarget = (urlParams.get('focus') || '').trim().toLowerCase();
            if (rawTab === 'tracuu' || rawTab === 'tra-cuu' || rawTab === 'tra_cuu') {
                targetTab = 'TRA_CUU';
            } else if (rawTab === 'donthu' || rawTab === 'don-thu' || rawTab === 'boi_thuong') {
                targetTab = 'BOI_THUONG';
            }
        } catch { }

        switchTab(targetTab);

        if (targetTab === 'TRA_CUU' && focusTarget === 'map') {
            setTimeout(() => {
                const bvNameEl = document.getElementById('muc1SelectedBVName');
                const mapSection = bvNameEl?.closest('.lg\\:col-span-5') || bvNameEl;
                if (mapSection) {
                    mapSection.scrollIntoView({ behavior: 'smooth', block: 'center' });
                    mapSection.classList.add('ring-2', 'ring-sky-500', 'rounded-2xl');
                    setTimeout(() => mapSection.classList.remove('ring-2', 'ring-sky-500', 'rounded-2xl'), 2600);
                }
            }, 280);
        }
    } else if (role === 'ADMIN') {
        switchTab('ADMIN');
    } else if (role === 'CAN_BO') {
        if (tabCanBoBtn) tabCanBoBtn.innerText = '📥 Nhận đơn thư từ Bộ phận Tiếp nhận';
        const titleEl = document.getElementById('cbSectionTitle');
        if (titleEl) titleEl.innerText = 'Nhận Đơn Thư Từ Bộ Phận Tiếp Nhận — Xử Lý Chuyên Môn';
        const specNote = currentUser.nhiem_vu ? ` • ${currentUser.nhiem_vu}` : '';
        document.getElementById('roleBadge').innerText = `Cán bộ chuyên môn: ${currentUser.ho_ten} (Mã: ${currentUser.ma_lien_ket || '---'})${specNote}`;
        if (typeof chuyenCheDoXemCanBo === 'function') chuyenCheDoXemCanBo('LIST', true);
        switchTab('CAN_BO');
        if (typeof batRealtimeLichCanBo === 'function') batRealtimeLichCanBo();
    } else {
        if (tabCanBoBtn) tabCanBoBtn.innerText = '📋 Tiếp Nhận & Thời Khóa Biểu';
        const titleEl = document.getElementById('cbSectionTitle');
        if (titleEl) titleEl.innerText = 'Bộ Phận Tiếp Nhận — Kiểm Tra Đơn, Điều Phối & Thời Khóa Biểu Thông Minh';
        document.getElementById('roleBadge').innerText = `Bộ phận tiếp nhận: ${currentUser.ho_ten} (Mã: ${currentUser.ma_lien_ket || '---'}) — Xem chi tiết đơn, chuyển chuyên môn & kéo thả xếp Thời khóa biểu Realtime`;
        if (typeof chuyenCheDoXemCanBo === 'function') chuyenCheDoXemCanBo('LIST', true);
        switchTab('CAN_BO');
    }
}

function switchTab(tab) {
    if (typeof dungDocKetQua === 'function') dungDocKetQua();
    const role = currentUser?.vai_tro;
    // Ràng buộc chặt mỗi vai trò chỉ mở đúng màn hình thuộc chức năng của mình
    const allowedByRole = {
        NGUOI_DAN: ['CA_NHAN', 'TRA_CUU', 'BOI_THUONG'],
        TIEP_NHAN: ['CAN_BO'],
        CAN_BO: ['CAN_BO'],
        ADMIN: ['ADMIN']
    };
    const allowed = allowedByRole[role] || ['CA_NHAN'];
    if (!allowed.includes(tab)) {
        tab = allowed[0];
    }

    ['CA_NHAN', 'TRA_CUU', 'BOI_THUONG', 'CAN_BO', 'ADMIN'].forEach(t => {
        document.getElementById(`view-${t}`)?.classList.add('hidden');
        const btn = document.getElementById(`tab-${t}`);
        if (btn) {
            btn.classList.remove('bg-white', 'text-sky-800', 'font-bold', 'shadow-xs', 'bg-amber-400', 'text-slate-900');
            btn.classList.add('text-sky-100', 'hover:bg-white/15', 'font-medium');
        }
    });

    document.getElementById(`view-${tab}`)?.classList.remove('hidden');
    const activeBtn = document.getElementById(`tab-${tab}`);
    if (activeBtn) {
        activeBtn.classList.remove('text-sky-100', 'hover:bg-white/15', 'font-medium', 'text-teal-100', 'hover:text-white');
        activeBtn.classList.add('bg-white', 'text-sky-800', 'font-bold', 'shadow-xs');
    }

    if (tab === 'CA_NHAN' && typeof khoiTaoTrangCaNhan === 'function') khoiTaoTrangCaNhan();
    else if (tab === 'TRA_CUU' && typeof khoiTaoMuc1 === 'function') khoiTaoMuc1();
    else if (tab === 'BOI_THUONG' && typeof loadDonThu === 'function') loadDonThu();
    else if (tab === 'ADMIN' && typeof loadAdminData === 'function') loadAdminData();
    else if (tab === 'CAN_BO' && typeof loadDonThu === 'function') loadDonThu();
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


window.addEventListener('DOMContentLoaded', () => {
    try {
        apDungCheDoChuTo(localStorage.getItem(LARGE_TEXT_STORAGE_KEY) === '1');
    } catch { }
    apDungPhanQuyen();
    capNhatDongHoVietNam();
    setInterval(() => capNhatDongHoVietNam(), 30000);
});

