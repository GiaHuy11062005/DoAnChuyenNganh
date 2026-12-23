// ==========================================================
// MODULE DÙNG CHUNG: TRẠNG THÁI, ĐĂNG NHẬP, PHÂN QUYỀN & MODAL
// ==========================================================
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

// State Mục 2 (Phân loại AI 4 nhóm & Nộp phiếu)
const NHOM_QUYEN_LOI_6 = [
    {
        ten: 'Đề nghị thanh toán trực tiếp chi phí BHYT (Hoàn tiền)',
        icon: '💰',
        maDieuLuat: 'LUAT_31',
        tuKhoaChinhSach: 'thanh toán trực tiếp',
        moTa: 'Hoàn tiền theo Điều 31 (cấp cứu, mua thuốc hiếm/thiết bị y tế TT 22/2024, lỗi thẻ, cơ sở chưa ký HĐ).',
        canBoXuLy: 'Kiểm tra có thuộc 1 trong 4 trường hợp Điều 31 & Thông tư 22/2024/TT-BYT và đối chiếu hóa đơn hợp pháp bạn nộp.',
        giayToCanNop: [
            'Thiếu Hóa đơn tài chính / biên lai mua thuốc, thiết bị y tế hợp pháp',
            'Thiếu Giấy ra viện, phiếu khám bệnh hoặc sổ khám bệnh của đợt điều trị',
            'Thiếu Đơn thuốc / Phiếu chỉ định của bác sĩ (trường hợp mua ngoài theo TT 22/2024/TT-BYT)',
            'Thiếu Bản chụp Thẻ BHYT / CCCD (hoặc chứng từ cấp cứu mất ý thức, lỗi thẻ)'
        ]
    },
    {
        ten: 'Yêu cầu thẩm định quyền lợi Phẫu thuật & Vật tư y tế',
        tenHienThi: 'Đối chiếu mức chi trả BHYT Phẫu thuật & Thiết bị y tế',
        icon: '🔪',
        maDieuLuat: 'LUAT_21',
        tuKhoaChinhSach: 'phẫu thuật',
        moTa: 'Đối chiếu phạm vi & mức trần chi trả BHYT ca mổ, thiết bị y tế theo Điều 21.',
        canBoXuLy: 'Đối chiếu bảng kê chi phí bạn nộp với danh mục & mức trần chi trả BHYT (Điều 21, không tự đọc bệnh án).',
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
        moTa: 'Miễn cùng chi trả 5 năm liên tục (>6 lần mức tham chiếu) hoặc bệnh hiếm/hiểm nghèo lên thẳng cấp trên.',
        canBoXuLy: 'Kiểm tra mốc 5 năm trên thẻ BHYT, tổng biên lai cùng chi trả và chẩn đoán bệnh hiếm/hiểm nghèo (Điều 22).',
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
        moTa: 'Gia hạn thẻ liên tục, đổi thẻ sửa sai thông tin hoặc đổi nơi ĐK KCB ban đầu (15 ngày đầu mỗi quý).',
        canBoXuLy: 'Kiểm tra thông tin thẻ hiện tại và đối chiếu Tờ khai Mẫu TK1-TS, CCCD bạn nộp (Điều 16, 19, 26).',
        giayToCanNop: [
            'Thiếu Ảnh chụp CCCD (2 mặt) hoặc Giấy khai sinh để đối chiếu thông tin',
            'Thiếu Tờ khai điều chỉnh thông tin / đổi nơi ĐK KCB ban đầu (Mẫu TK1-TS)',
            'Thiếu Biên lai đóng gia hạn BHYT (nếu đề nghị gia hạn thẻ)'
        ]
    }
];

function timNhomQuyenLoiTheoTen(loaiThu) {
    const val = String(loaiThu || '').trim();
    return NHOM_QUYEN_LOI_6.find(n => n.ten === val) || NHOM_QUYEN_LOI_6[0];
}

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
    'authOverlay', 'modalGuiDon', 'modalChatbox', 'modalLuatBHYT', 'modalBieuDo',
    'modalPhanHoi', 'modalBoSungHoSo', 'modalKiemDuyetAI', 'modalChiTietDon',
    'modalAdminBV', 'modalAdminBenh', 'modalAdminLuat',
    'modalAdminTaiKhoanTN', 'modalAdminRollback',
    'modalHoSoCaNhan', 'modalChiTietLichSuKham', 'modalBanDoBV', 'modalPreviewAnh'
];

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

async function xuLyDangNhap(e) {
    e.preventDefault();
    const res = await fetch('/api/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
            tenDangNhap: document.getElementById('loginUser').value.trim(),
            matKhau: document.getElementById('loginPass').value
        })
    });
    const data = await res.json();
    if (!data.success) return alert(data.message);

    currentUser = data.user;
    localStorage.setItem('user_is027', JSON.stringify(currentUser));
    apDungPhanQuyen();
}

function dangXuat() {
    localStorage.removeItem('user_is027');
    location.reload();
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

    // MỖI VAI TRÒ CHỈ CÓ 1 CHỨC NĂNG DUY NHẤT — RIÊNG NGƯỜI DÂN CÓ TRANG CÁ NHÂN + 2 CHỨC NĂNG (BHYT & ĐƠN THƯ)
    document.getElementById('tab-CA_NHAN')?.classList.toggle('hidden', role !== 'NGUOI_DAN');
    document.getElementById('tab-TRA_CUU')?.classList.toggle('hidden', role !== 'NGUOI_DAN');
    document.getElementById('tab-BOI_THUONG')?.classList.toggle('hidden', role !== 'NGUOI_DAN');
    document.getElementById('tab-CAN_BO')?.classList.toggle('hidden', role !== 'TIEP_NHAN' && role !== 'CAN_BO');
    document.getElementById('tab-ADMIN')?.classList.toggle('hidden', role !== 'ADMIN');
    document.getElementById('floatingChatBtn')?.classList.toggle('hidden', role !== 'NGUOI_DAN');
    document.getElementById('btnHeaderHoSo')?.classList.toggle('hidden', role !== 'NGUOI_DAN');

    // Bộ phận Tiếp nhận mới xem được Lịch xử lý tuần & Thống kê chung; Cán bộ Chuyên môn chỉ xử lý hồ sơ được giao
    document.getElementById('tiepNhanViewSwitch')?.classList.toggle('hidden', role !== 'TIEP_NHAN');
    document.getElementById('btnCbBieuDo')?.classList.toggle('hidden', role !== 'TIEP_NHAN');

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
        // Người dân mở thẳng Trang cá nhân (chọn vào 1 trong 2 chức năng: Tra cứu BHYT hoặc Xử lý Đơn thư)
        switchTab('CA_NHAN');
    } else if (role === 'ADMIN') {
        switchTab('ADMIN');
    } else if (role === 'CAN_BO') {
        if (tabCanBoBtn) tabCanBoBtn.innerText = '🩺 Xử Lý Chuyên Môn';
        const titleEl = document.getElementById('cbSectionTitle');
        if (titleEl) titleEl.innerText = 'Cán Bộ Chuyên Môn — Xử Lý Hồ Sơ Được Giao';
        const specNote = currentUser.nhiem_vu ? ` • ${currentUser.nhiem_vu}` : '';
        document.getElementById('roleBadge').innerText = `Cán bộ chuyên môn: ${currentUser.ho_ten} (Mã: ${currentUser.ma_lien_ket || '---'})${specNote}`;
        if (typeof chuyenCheDoXemCanBo === 'function') chuyenCheDoXemCanBo('LIST', true);
        switchTab('CAN_BO');
    } else {
        if (tabCanBoBtn) tabCanBoBtn.innerText = '📋 Tiếp Nhận & Điều Phối';
        const titleEl = document.getElementById('cbSectionTitle');
        if (titleEl) titleEl.innerText = 'Bộ Phận Tiếp Nhận — Kiểm Tra, Chuyển Chuyên Môn & Xem Lịch Tuần';
        document.getElementById('roleBadge').innerText = `Bộ phận tiếp nhận: ${currentUser.ho_ten} (Mã: ${currentUser.ma_lien_ket || '---'}) — Xem chi tiết đơn, chuyển đúng Cán bộ chuyên môn & theo dõi lịch xử lý tuần`;
        if (typeof chuyenCheDoXemCanBo === 'function') chuyenCheDoXemCanBo('LIST', true);
        switchTab('CAN_BO');
    }
}

function switchTab(tab) {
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
    apDungPhanQuyen();
    capNhatDongHoVietNam();
    setInterval(() => capNhatDongHoVietNam(), 30000);
});

