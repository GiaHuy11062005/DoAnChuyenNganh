let adminBVList = [];
let adminBenhList = [];
let adminLuatList = [];
let adminTaiKhoanTNList = [];
let adminDonRollbackList = [];

function badgeTrangThaiAdmin(st) {
    const t = st || 'Chờ tiếp nhận';
    if (t === 'Đã hoàn thành' || t === 'Đã giải quyết') return `<span class="px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-100 text-emerald-800">${escapeHTML(t)}</span>`;
    if (t === 'Từ chối tiếp nhận') return `<span class="px-2 py-0.5 rounded-full text-[10px] font-bold bg-rose-100 text-rose-800">${escapeHTML(t)}</span>`;
    if (t === 'Yêu cầu bổ sung hồ sơ') return `<span class="px-2 py-0.5 rounded-full text-[10px] font-bold bg-amber-100 text-amber-900">${escapeHTML(t)}</span>`;
    if (t === 'Đang xử lý') return `<span class="px-2 py-0.5 rounded-full text-[10px] font-bold bg-sky-100 text-sky-800">${escapeHTML(t)}</span>`;
    return `<span class="px-2 py-0.5 rounded-full text-[10px] font-bold bg-slate-100 text-slate-700">${escapeHTML(t)}</span>`;
}

async function loadAdminData() {
    const [resBV, resB, resL, resTK, resRB] = await Promise.all([
        fetch('/api/admin/benh-vien'),
        fetch('/api/admin/benh'),
        fetch('/api/admin/luat'),
        fetch('/api/admin/tai-khoan-tiep-nhan'),
        fetch('/api/admin/don-thu-rollback')
    ]);
    adminBVList = await resBV.json();
    adminBenhList = await resB.json();
    adminLuatList = await resL.json();
    adminTaiKhoanTNList = await resTK.json();
    adminDonRollbackList = await resRB.json();

    // 1. Bảng Khôi phục (Rollback) hồ sơ đơn thư
    const rbBody = document.getElementById('adminTableRollback');
    if (rbBody) {
        rbBody.innerHTML = adminDonRollbackList.map((d, idx) => `
            <tr class="border-b hover:bg-amber-50/40 align-top">
                <td class="p-2.5 border font-bold text-sky-800 whitespace-nowrap">
                    ${escapeHTML(d.ma_don_thu)}
                    <div class="text-[10px] text-slate-400 font-normal">${d.so_buoc_xu_ly || 0} bước lịch sử</div>
                </td>
                <td class="p-2.5 border">
                    <div class="font-semibold text-slate-900">${escapeHTML(d.ten_nguoi_dan || 'Công dân')}</div>
                    <div class="text-[10px] text-slate-500">CCCD: ${escapeHTML(d.ma_dinh_danh)}</div>
                </td>
                <td class="p-2.5 border max-w-[240px]">
                    <div class="font-semibold text-slate-900">${escapeHTML(d.tieu_de)}</div>
                    <div class="text-[10px] text-sky-700 mt-0.5">${escapeHTML(d.loai_thu || '')}</div>
                </td>
                <td class="p-2.5 border whitespace-nowrap">
                    ${badgeTrangThaiAdmin(d.trang_thai_hien_tai)}
                    ${d.ten_can_bo ? `<div class="text-[10px] text-slate-500 mt-1">Thụ lý: ${escapeHTML(d.ten_can_bo)}</div>` : '<div class="text-[10px] text-slate-400 mt-1">Chưa phân công</div>'}
                    ${d.so_phieu_phan_hoi > 0 ? `<div class="text-[10px] text-emerald-700 font-semibold">Có ${d.so_phieu_phan_hoi} phiếu phản hồi</div>` : ''}
                </td>
                <td class="p-2.5 border text-slate-600 max-w-[240px]">
                    <div class="line-clamp-3">${escapeHTML(d.ghi_chu_moi_nhat || 'Chưa có nhật ký xử lý')}</div>
                </td>
                <td class="p-2.5 border text-center whitespace-nowrap">
                    <button type="button" onclick="moPopupRollbackDon(${idx})"
                        class="bg-amber-600 hover:bg-amber-700 text-white font-bold px-3 py-1.5 rounded-lg text-[11px] shadow-2xs">
                        ⏪ Rollback hồ sơ
                    </button>
                </td>
            </tr>
        `).join('') || '<tr><td colspan="6" class="p-4 text-center text-slate-400">Chưa có hồ sơ đơn thư nào trong hệ thống.</td></tr>';
    }

    // 2. Bảng Tài khoản Bộ phận Tiếp nhận (TIEP_NHAN)
    const tkBody = document.getElementById('adminTableTaiKhoanTN');
    if (tkBody) {
        tkBody.innerHTML = adminTaiKhoanTNList.map((tk, idx) => `
            <tr class="border-b hover:bg-sky-50/40">
                <td class="p-2.5 border font-bold text-sky-800 whitespace-nowrap">
                    TK#${tk.ma_tk} • ${escapeHTML(tk.ma_lien_ket || tk.ma_can_bo || '---')}
                </td>
                <td class="p-2.5 border font-mono font-semibold text-slate-900">${escapeHTML(tk.ten_dang_nhap)}</td>
                <td class="p-2.5 border font-semibold">${escapeHTML(tk.ho_ten)}</td>
                <td class="p-2.5 border">
                    <span class="px-2 py-0.5 rounded-full text-[10px] font-bold ${tk.vai_tro === 'CAN_BO' ? 'bg-teal-100 text-teal-800' : 'bg-sky-100 text-sky-800'}">
                        ${tk.vai_tro === 'CAN_BO' ? 'Cán bộ Chuyên môn (CAN_BO)' : 'Bộ phận Tiếp nhận (TIEP_NHAN)'}
                    </span>
                    <div class="text-[10px] text-slate-500 mt-0.5">${escapeHTML(tk.chuc_vu || '')}${tk.nhiem_vu ? ` • ${escapeHTML(tk.nhiem_vu)}` : ''}</div>
                </td>
                <td class="p-2.5 border">${escapeHTML(tk.sdt || '---')}</td>
                <td class="p-2.5 border space-x-1 whitespace-nowrap">
                    <button type="button" onclick="suaTaiKhoanTN(${idx})" class="bg-amber-500 hover:bg-amber-600 text-white px-2.5 py-1 rounded-lg">Sửa / Đổi MK</button>
                    <button type="button" onclick="xoaTaiKhoanTN(${tk.ma_tk}, '${escapeHTML(tk.ten_dang_nhap)}')" class="bg-rose-600 hover:bg-rose-700 text-white px-2.5 py-1 rounded-lg">Xóa</button>
                </td>
            </tr>
        `).join('') || '<tr><td colspan="6" class="p-4 text-center text-slate-400">Chưa có tài khoản Bộ phận Tiếp nhận nào.</td></tr>';
    }

    // 3. Bảng Bệnh viện
    document.getElementById('adminTableBV').innerHTML = adminBVList.map((bv, idx) => `
        <tr class="border-b hover:bg-slate-50">
            <td class="p-2.5 border font-bold text-sky-800">${escapeHTML(bv.ma_bv)}</td>
            <td class="p-2.5 border">${escapeHTML(bv.ten_benh_vien)} (${escapeHTML(bv.khu_vuc)})</td>
            <td class="p-2.5 border">${escapeHTML(bv.tuyen_kham)}</td>
            <td class="p-2.5 border">${bv.ty_le_chi_tra_noi_tru}% / ${bv.ty_le_chi_tra_ngoai_tru}%</td>
            <td class="p-2.5 border">${bv.khoang_cach_km} km</td>
            <td class="p-2.5 border space-x-1 whitespace-nowrap">
                <button type="button" onclick="suaBV(${idx})" class="bg-amber-500 hover:bg-amber-600 text-white px-2.5 py-1 rounded-lg">Sửa</button>
                <button type="button" onclick="xoaBV('${escapeHTML(bv.ma_bv)}')" class="bg-rose-600 hover:bg-rose-700 text-white px-2.5 py-1 rounded-lg">Xóa</button>
            </td>
        </tr>
    `).join('');

    // 4. Bảng Danh mục bệnh
    document.getElementById('adminTableBenh').innerHTML = adminBenhList.map((b, idx) => `
        <tr class="border-b hover:bg-slate-50">
            <td class="p-2.5 border font-bold text-sky-800">${escapeHTML(b.ma_benh)}</td>
            <td class="p-2.5 border">${escapeHTML(b.ten_benh)}</td>
            <td class="p-2.5 border font-semibold ${b.duoc_chi_tra ? 'text-emerald-700' : 'text-rose-700'}">${b.duoc_chi_tra ? 'Có' : 'Không'}</td>
            <td class="p-2.5 border space-x-1 whitespace-nowrap">
                ${b.la_phau_thuat ? '<span class="px-1.5 py-0.5 rounded bg-amber-100 text-amber-900 font-semibold">Phẫu thuật</span>' : ''}
                ${b.la_benh_hiem_ngheo ? '<span class="px-1.5 py-0.5 rounded bg-purple-100 text-purple-900 font-semibold">Hiểm nghèo</span>' : ''}
                ${!b.la_phau_thuat && !b.la_benh_hiem_ngheo ? '<span class="text-slate-400">Thường</span>' : ''}
            </td>
            <td class="p-2.5 border">${formatVND(b.chi_phi_du_kien)}</td>
            <td class="p-2.5 border">${escapeHTML(b.dieu_luat_tham_chieu)}</td>
            <td class="p-2.5 border space-x-1 whitespace-nowrap">
                <button type="button" onclick="suaBenh(${idx})" class="bg-amber-500 hover:bg-amber-600 text-white px-2.5 py-1 rounded-lg">Sửa</button>
                <button type="button" onclick="xoaBenh('${escapeHTML(b.ma_benh)}')" class="bg-rose-600 hover:bg-rose-700 text-white px-2.5 py-1 rounded-lg">Xóa</button>
            </td>
        </tr>
    `).join('');

    // 5. Bảng Văn bản Luật trọng tâm
    document.getElementById('adminTableLuat').innerHTML = adminLuatList.map((l, idx) => `
        <tr class="border-b hover:bg-slate-50 align-top text-black">
            <td class="p-2.5 border font-bold text-black whitespace-nowrap">${escapeHTML(typeof dinhDangMaDieuLuat === 'function' ? dinhDangMaDieuLuat(l.ma_dieu_luat) : l.ma_dieu_luat)}</td>
            <td class="p-2.5 border font-bold text-black">${escapeHTML(l.dieu_khoan)}</td>
            <td class="p-2.5 border text-center text-black">${l.so_trang || '-'}</td>
            <td class="p-2.5 border text-slate-800 max-w-[160px]">${escapeHTML(l.tu_khoa)}</td>
            <td class="p-2.5 border text-black max-w-[300px]"><div class="line-clamp-3 whitespace-pre-line">${escapeHTML(l.noi_dung_quyen_loi)}</div></td>
            <td class="p-2.5 border space-x-1 whitespace-nowrap">
                <button type="button" onclick="suaLuat(${idx})" class="bg-amber-500 hover:bg-amber-600 text-white px-2.5 py-1 rounded-lg">Sửa</button>
                <button type="button" onclick="xoaLuat('${escapeHTML(l.ma_dieu_luat)}')" class="bg-rose-600 hover:bg-rose-700 text-white px-2.5 py-1 rounded-lg">Xóa</button>
            </td>
        </tr>
    `).join('');
}

// === QUẢN LÝ & TẠO TÀI KHOẢN CÁN BỘ TIẾP NHẬN / CHUYÊN MÔN ===
function moPopupThemTaiKhoanTN() {
    document.getElementById('formAdminTKTN').reset();
    document.getElementById('tn_ma_tk').value = '';
    if (document.getElementById('tn_vai_tro')) document.getElementById('tn_vai_tro').value = 'TIEP_NHAN';
    document.getElementById('tn_chuc_vu').value = 'Chuyên viên Bộ phận Tiếp nhận BHYT';
    if (document.getElementById('tn_nhiem_vu')) document.getElementById('tn_nhiem_vu').value = '';
    document.getElementById('tn_pass_hint').innerText = '(Mặc định 123456 nếu để trống)';
    document.getElementById('titleModalTKTN').innerText = '👤 Tạo Tài Khoản Cán Bộ (Tiếp nhận / Chuyên môn)';
    openModal('modalAdminTaiKhoanTN');
}

function suaTaiKhoanTN(idx) {
    const tk = adminTaiKhoanTNList[idx];
    if (!tk) return;
    document.getElementById('titleModalTKTN').innerText = `✏️ Cập Nhật Tài Khoản Cán Bộ: ${tk.ten_dang_nhap}`;
    document.getElementById('tn_ma_tk').value = tk.ma_tk;
    document.getElementById('tn_ho_ten').value = tk.ho_ten || '';
    document.getElementById('tn_username').value = tk.ten_dang_nhap || '';
    document.getElementById('tn_password').value = '';
    document.getElementById('tn_pass_hint').innerText = '(Để trống nếu giữ mật khẩu cũ)';
    document.getElementById('tn_ma_cb').value = tk.ma_lien_ket || tk.ma_can_bo || '';
    document.getElementById('tn_sdt').value = tk.sdt || '';
    if (document.getElementById('tn_vai_tro')) document.getElementById('tn_vai_tro').value = tk.vai_tro === 'CAN_BO' ? 'CAN_BO' : 'TIEP_NHAN';
    document.getElementById('tn_chuc_vu').value = tk.chuc_vu || (tk.vai_tro === 'CAN_BO' ? 'Cán bộ chuyên môn BHYT' : 'Chuyên viên Bộ phận Tiếp nhận BHYT');
    if (document.getElementById('tn_nhiem_vu')) document.getElementById('tn_nhiem_vu').value = tk.nhiem_vu || '';
    openModal('modalAdminTaiKhoanTN');
}

async function luuTaiKhoanTN(e) {
    e.preventDefault();
    const res = await fetch('/api/admin/tai-khoan-tiep-nhan', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
            ma_tk: document.getElementById('tn_ma_tk').value || null,
            ho_ten: document.getElementById('tn_ho_ten').value.trim(),
            ten_dang_nhap: document.getElementById('tn_username').value.trim(),
            mat_khau: document.getElementById('tn_password').value.trim(),
            ma_can_bo: document.getElementById('tn_ma_cb').value.trim(),
            sdt: document.getElementById('tn_sdt').value.trim(),
            vai_tro: document.getElementById('tn_vai_tro')?.value || 'TIEP_NHAN',
            chuc_vu: document.getElementById('tn_chuc_vu').value.trim(),
            nhiem_vu: document.getElementById('tn_nhiem_vu')?.value.trim() || ''
        })
    });
    const data = await res.json();
    if (!data.success) return alert('Lỗi lưu tài khoản cán bộ: ' + (data.error || ''));
    closeModal('modalAdminTaiKhoanTN');
    alert(`Đã lưu tài khoản "${data.taiKhoan?.ten_dang_nhap}" (${data.taiKhoan?.vai_tro === 'CAN_BO' ? 'Cán bộ Chuyên môn' : 'Bộ phận Tiếp nhận'}) thành công!`);
    loadAdminData();
}

async function xoaTaiKhoanTN(maTk, username) {
    if (!confirm(`Xóa tài khoản Bộ phận Tiếp nhận "${username}"?`)) return;
    const res = await fetch(`/api/admin/tai-khoan-tiep-nhan/${maTk}`, { method: 'DELETE' });
    const data = await res.json();
    if (!data.success) return alert('Lỗi xóa tài khoản: ' + (data.error || ''));
    loadAdminData();
}

// === KHÔI PHỤC (ROLLBACK) DỮ LIỆU XỬ LÝ HỒ SƠ ĐƠN THƯ ===
async function moPopupRollbackDon(idx) {
    const d = adminDonRollbackList[idx];
    if (!d) return;

    document.getElementById('formAdminRollback').reset();
    document.getElementById('rb_ma_don').value = d.ma_don_thu;
    document.getElementById('rbHeaderSub').innerText = `Mã hồ sơ: ${d.ma_don_thu} • Trạng thái hiện tại: ${d.trang_thai_hien_tai}`;
    document.getElementById('rbThongTinDon').innerHTML = `
        <div class="flex flex-wrap justify-between items-center gap-2">
            <span class="font-bold text-slate-900">${escapeHTML(d.ma_don_thu)} — ${escapeHTML(d.tieu_de)}</span>
            ${badgeTrangThaiAdmin(d.trang_thai_hien_tai)}
        </div>
        <div class="text-slate-600">Công dân: <strong>${escapeHTML(d.ten_nguoi_dan || '')}</strong> (CCCD: ${escapeHTML(d.ma_dinh_danh)}) • Cán bộ thụ lý: <strong>${escapeHTML(d.ten_can_bo || 'Chưa phân công')}</strong></div>
    `;

    // Gợi ý mặc định hợp lý: nếu bị Từ chối nhầm hoặc Yêu cầu bổ sung nhầm -> khôi phục về "Đang xử lý"
    document.getElementById('rb_kieu').value = 'TRANG_THAI_CU_THE';
    document.getElementById('rb_trang_thai_dich').value = (d.trang_thai_hien_tai === 'Đang xử lý') ? 'Chờ tiếp nhận' : 'Đang xử lý';
    document.getElementById('rb_xoa_phieu').checked = d.so_phieu_phan_hoi > 0;
    document.getElementById('rb_bo_phan_cong').checked = false;
    onDoiKieuRollback();

    const tlEl = document.getElementById('rbLichSuTimeline');
    tlEl.innerHTML = '<div class="text-slate-400 animate-pulse">Đang tải lịch sử xử lý hồ sơ...</div>';
    openModal('modalAdminRollback');

    try {
        const res = await fetch(`/api/don-thu/${encodeURIComponent(d.ma_don_thu)}/chi-tiet`);
        const detail = await res.json();
        const ls = detail.lichSuXuLy || [];
        tlEl.innerHTML = ls.map((step, i) => `
            <div class="p-2 rounded-lg bg-white border ${String(step.trang_thai || '').includes('ROLLBACK') ? 'border-amber-300 bg-amber-50/50' : 'border-slate-200'}">
                <div class="flex justify-between items-center gap-2">
                    <span class="font-bold text-sky-900">Bước ${i + 1}: ${escapeHTML(step.trang_thai)}</span>
                    <span class="text-[10px] text-slate-400">${step.ngay_va_gio ? new Date(step.ngay_va_gio).toLocaleString('vi-VN') : ''}</span>
                </div>
                <p class="text-slate-600 mt-0.5">${escapeHTML(step.noi_dung_xu_ly || '')}</p>
            </div>
        `).join('') || '<div class="text-slate-400">Chưa có lịch sử xử lý.</div>';
    } catch {
        tlEl.innerHTML = '<div class="text-rose-600">Không tải được lịch sử chi tiết.</div>';
    }
}

function onDoiKieuRollback() {
    const kieu = document.getElementById('rb_kieu')?.value;
    const wrap = document.getElementById('rbTrangThaiDichWrap');
    if (wrap) wrap.classList.toggle('hidden', kieu === 'BUOC_TRUOC');
}

async function thucHienRollbackDon(e) {
    e.preventDefault();
    const maDon = document.getElementById('rb_ma_don').value;
    const kieuRollback = document.getElementById('rb_kieu').value;
    const trangThaiDich = document.getElementById('rb_trang_thai_dich').value;
    const xoaPhieuPhanHoi = document.getElementById('rb_xoa_phieu').checked;
    const boPhanCongCanBo = document.getElementById('rb_bo_phan_cong').checked;
    const lyDoRollback = document.getElementById('rb_ly_do').value.trim();

    if (!confirm(`Xác nhận Rollback dữ liệu hồ sơ ${maDon}? Thao tác này sẽ được ghi vào Nhật ký kiểm toán.`)) return;

    const res = await fetch(`/api/admin/don-thu/${encodeURIComponent(maDon)}/rollback`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
            kieuRollback,
            trangThaiDich,
            xoaPhieuPhanHoi,
            boPhanCongCanBo,
            lyDoRollback,
            nguoiThucHien: currentUser?.ho_ten || 'Quản trị viên Hệ thống'
        })
    });
    const data = await res.json();
    if (!data.success) return alert('Lỗi Rollback hồ sơ: ' + (data.error || ''));
    closeModal('modalAdminRollback');
    alert(`✅ ${data.thongBao}`);
    loadAdminData();
}

// === CRUD BỆNH VIỆN ===
function moPopupThemBV() {
    document.getElementById('formAdminBV').reset();
    document.getElementById('titleModalBV').innerText = 'Thêm Cơ Sở Y Tế Mới';
    openModal('modalAdminBV');
}

function suaBV(idx) {
    const bv = adminBVList[idx];
    if (!bv) return;
    document.getElementById('titleModalBV').innerText = `Cập Nhật Bệnh Viện: ${bv.ma_bv}`;
    document.getElementById('bv_ma').value = bv.ma_bv;
    document.getElementById('bv_ten').value = bv.ten_benh_vien;
    document.getElementById('bv_khuvuc').value = bv.khu_vuc;
    document.getElementById('bv_tuyen').value = bv.tuyen_kham;
    document.getElementById('bv_noitru').value = bv.ty_le_chi_tra_noi_tru;
    document.getElementById('bv_ngoaitru').value = bv.ty_le_chi_tra_ngoai_tru;
    document.getElementById('bv_km').value = bv.khoang_cach_km;
    openModal('modalAdminBV');
}

async function luuBenhVien(e) {
    e.preventDefault();
    const res = await fetch('/api/admin/benh-vien', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
            ma_bv: document.getElementById('bv_ma').value.trim(),
            ten_benh_vien: document.getElementById('bv_ten').value.trim(),
            khu_vuc: document.getElementById('bv_khuvuc').value.trim(),
            tuyen_kham: document.getElementById('bv_tuyen').value,
            ty_le_chi_tra_noi_tru: Number(document.getElementById('bv_noitru').value),
            ty_le_chi_tra_ngoai_tru: Number(document.getElementById('bv_ngoaitru').value),
            khoang_cach_km: Number(document.getElementById('bv_km').value)
        })
    });
    const data = await res.json();
    if (!data.success) return alert('Lỗi lưu bệnh viện: ' + (data.error || ''));
    closeModal('modalAdminBV');
    loadAdminData();
}

async function xoaBV(id) {
    if (!confirm(`Xóa bệnh viện ${id}?`)) return;
    await fetch(`/api/admin/benh-vien/${encodeURIComponent(id)}`, { method: 'DELETE' });
    loadAdminData();
}

// === CRUD DANH MỤC BỆNH ===
function moPopupThemBenh() {
    document.getElementById('formAdminBenh').reset();
    document.getElementById('b_phauthuat').checked = false;
    document.getElementById('b_hiemngheo').checked = false;
    document.getElementById('titleModalBenh').innerText = 'Thêm Danh Mục Bệnh Mới';
    openModal('modalAdminBenh');
}

function suaBenh(idx) {
    const b = adminBenhList[idx];
    if (!b) return;
    document.getElementById('titleModalBenh').innerText = `Cập Nhật Bệnh: ${b.ma_benh}`;
    document.getElementById('b_ma').value = b.ma_benh;
    document.getElementById('b_ten').value = b.ten_benh;
    document.getElementById('b_chitra').value = String(b.duoc_chi_tra);
    document.getElementById('b_chiphi').value = b.chi_phi_du_kien;
    document.getElementById('b_luat').value = b.dieu_luat_tham_chieu || '';
    document.getElementById('b_lydo').value = b.ly_do_quy_dinh || '';
    document.getElementById('b_phauthuat').checked = Boolean(b.la_phau_thuat);
    document.getElementById('b_hiemngheo').checked = Boolean(b.la_benh_hiem_ngheo);
    openModal('modalAdminBenh');
}

async function luuBenh(e) {
    e.preventDefault();
    const res = await fetch('/api/admin/benh', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
            ma_benh: document.getElementById('b_ma').value.trim(),
            ten_benh: document.getElementById('b_ten').value.trim(),
            duoc_chi_tra: document.getElementById('b_chitra').value === 'true',
            chi_phi_du_kien: Number(document.getElementById('b_chiphi').value),
            dieu_luat_tham_chieu: document.getElementById('b_luat').value.trim(),
            ly_do_quy_dinh: document.getElementById('b_lydo').value.trim(),
            la_phau_thuat: document.getElementById('b_phauthuat').checked,
            la_benh_hiem_ngheo: document.getElementById('b_hiemngheo').checked
        })
    });
    const data = await res.json();
    if (!data.success) return alert('Lỗi lưu danh mục bệnh: ' + (data.error || ''));
    closeModal('modalAdminBenh');
    loadAdminData();
}

async function xoaBenh(id) {
    if (!confirm(`Xóa danh mục bệnh ${id}?`)) return;
    await fetch(`/api/admin/benh/${encodeURIComponent(id)}`, { method: 'DELETE' });
    loadAdminData();
}

// === CRUD VĂN BẢN LUẬT TRỌNG TÂM ===
function moPopupThemLuat() {
    document.getElementById('formAdminLuat').reset();
    document.getElementById('titleModalLuat').innerText = 'Thêm Văn Bản Luật Trọng Tâm';
    openModal('modalAdminLuat');
}

function suaLuat(idx) {
    const l = adminLuatList[idx];
    if (!l) return;
    document.getElementById('titleModalLuat').innerText = `Cập Nhật Văn Bản Luật: ${l.ma_dieu_luat}`;
    document.getElementById('l_ma').value = l.ma_dieu_luat;
    document.getElementById('l_dieu').value = l.dieu_khoan || '';
    document.getElementById('l_trang').value = l.so_trang || 1;
    document.getElementById('l_tukhoa').value = l.tu_khoa || '';
    document.getElementById('l_noidung').value = l.noi_dung_quyen_loi || '';
    openModal('modalAdminLuat');
}

async function luuLuat(e) {
    e.preventDefault();
    const res = await fetch('/api/admin/luat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
            ma_dieu_luat: document.getElementById('l_ma').value.trim(),
            dieu_khoan: document.getElementById('l_dieu').value.trim(),
            so_trang: Number(document.getElementById('l_trang').value),
            tu_khoa: document.getElementById('l_tukhoa').value.trim(),
            noi_dung_quyen_loi: document.getElementById('l_noidung').value.trim()
        })
    });
    const data = await res.json();
    if (!data.success) return alert('Lỗi lưu văn bản luật: ' + (data.error || ''));
    closeModal('modalAdminLuat');
    loadAdminData();
}

async function xoaLuat(id) {
    if (!confirm(`Xóa văn bản luật ${id}?`)) return;
    await fetch(`/api/admin/luat/${encodeURIComponent(id)}`, { method: 'DELETE' });
    loadAdminData();
}
