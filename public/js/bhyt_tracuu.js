// ==========================================================
// CHỨC NĂNG 1: TRA CỨU BHYT, THẺ VssID, AI CHATBOX & BẢN ĐỒ Y TẾ
// ==========================================================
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
        .replace(/\(\s*(?:đúng tuyến|trái tuyến|tuyến\s+[^)]*|quận\s*(?:2|9|thủ\s*đức)\s*cũ|trực thuộc[^)]*)\s*\)/gi, '')
        .replace(/\s*[-–]\s*(?:chi nhánh|thuộc)\s+(?:công ty|cty)[^,;]*/gi, '')
        .replace(/^(?:công ty\s+(?:tnhh|cổ phần|cp)\s+)/i, '')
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
    // Nếu có sẵn URI định danh trực tiếp từ Google Places API -> mở thẳng trang địa điểm (ảnh + đánh giá)
    if (bv.google_maps_uri && String(bv.google_maps_uri).startsWith('http')) {
        return bv.google_maps_uri;
    }

    // LUÔN dùng /maps/search/?api=1&query=... (KHÔNG dùng /maps/dir/) để Google Maps mở thẳng vào
    // trang hồ sơ bệnh viện có HÌNH ẢNH THỰC TẾ, ĐÁNH GIÁ SAO, NHẬN XÉT và nút Chỉ đường cho TẤT CẢ các quận!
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
        // Gắn đúng Quận/Huyện để Google Maps khóa đúng cơ sở tại quận đó (tránh lặp nếu tên đã có sẵn quận)
        if (khuVuc && !normKV.includes('ho chi minh') && !normTen.includes(normKV) && (!normKVCore || normKVCore.length < 3 || !normTen.includes(normKVCore))) {
            parts.push(khuVuc);
        }
        if (!normTen.includes('ho chi minh') && !normTen.includes('tp hcm') && !normTen.includes('tphcm')) {
            parts.push('TP. Hồ Chí Minh');
        }
        placeQuery = parts.join(', ');
    } else {
        // Chỉ dùng địa chỉ số nhà khi cơ sở không có tên riêng rõ ràng
        placeQuery = chuanHoaDiaChiGoogleMapsClient(bv.dia_chi || bv.diaChi || '', khuVuc);
    }

    if (!placeQuery && Number.isFinite(Number(bv.vi_do)) && Number.isFinite(Number(bv.kinh_do))) {
        const coord = `${Number(bv.vi_do)},${Number(bv.kinh_do)}`;
        return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(coord)}`;
    }

    const encoded = encodeURIComponent(placeQuery || 'Bệnh viện TP. Hồ Chí Minh');
    return `https://www.google.com/maps/search/?api=1&query=${encoded}`;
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
                <strong class="font-bold text-black text-[13px]">${escapeHTML(item.nhom)}</strong>
                <span class="px-2 py-0.5 rounded bg-slate-900 text-white font-bold text-[10px] shrink-0">${escapeHTML(item.tyLe)}</span>
            </div>
            <p class="text-[13px] text-black leading-relaxed">${escapeHTML(item.chiTiet)}</p>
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
    capNhatCheDoKhamThongMinh(
        document.getElementById('muc1Query')?.value.trim() || '',
        muc1BenhList.find(b => b.ma_benh === selBenh.value) || null
    );

    // Không tự động hiện danh sách bệnh mặc định; chỉ tra cứu khi người dùng đã nhập hoặc chọn bệnh
    const hasSearch = Boolean(document.getElementById('muc1Query')?.value.trim() || document.getElementById('muc1SelectBenh')?.value);
    if (hasSearch) {
        thucHienTraCuuMuc1();
    } else {
        muc1LocationMode = null;
        muc1BenhVienLoadingMsg = '';
        muc1BenhVienErrorMsg = '';
        document.getElementById('muc1KetQuaContainer')?.replaceChildren();
        renderMuc1BenhVienPanel();
    }
}

// Đã bỏ khung banner "Quyền lợi tại cơ sở đang chọn" theo yêu cầu giao diện gọn tối giản
function capNhatBannerBenhVienDangChon() {}

function phanTichCheDoKhamTheoBenh(queryText = '', benhObj = null) {
    const normQ = normalizeClient(`${queryText || ''} ${benhObj?.ten_benh || ''}`);
    if (!normQ) return { mode: 'NGOAI_TRU', locked: false, reason: '' };

    // 1) Trường hợp phẫu thuật, sinh con, hồi sức, nhập viện -> Bắt buộc Nội trú
    const laPhauThuatHoacNhapVien = Boolean(benhObj?.la_phau_thuat)
        || /\b(phau thuat|mo|nhap vien|nam vien|hoi suc|icu|sinh con|sinh mo|de thuong|thay khop|dat stent|ket hop xuong|nep oc|ghep tang|cat ruot thua|phaco|noi tru)\b/.test(normQ);
    if (laPhauThuatHoacNhapVien) {
        return {
            mode: 'NOI_TRU',
            locked: true,
            reason: 'Tự động áp dụng Nội trú (trường hợp phẫu thuật, sinh con hoặc cần nhập viện).'
        };
    }

    // 2) Bệnh lý có thể khám ngoại trú hoặc nhập viện nội trú tùy mức độ nặng -> mở cả 2 lựa chọn
    const laBenhLinhHoat = /\b(gay xuong|sot xuat huyet|viem phoi|ung thu|suy than|chay than|tai bien|dot quy|nhoi mau|dau tim|tieu duong|tang huyet ap|huyet ap|xo gan|viem gan|hen suyen|dong kinh|tram cam|viem ruot thua|soi than|thoat vi)\b/.test(normQ);
    if (laBenhLinhHoat) {
        return { mode: null, locked: false, reason: '' };
    }

    // 3) Khám kiểm tra thông thường, triệu chứng nhẹ, xét nghiệm, ngoại trú -> Bắt buộc Ngoại trú
    const laKhamNgoaiTru = (benhObj && benhObj.duoc_chi_tra === false)
        || /\b(kham tong quat|kham suc khoe|kiem tra|tai kham|lay thuoc|kham mat|kham rang|cao voi|nho rang|do mat|sieu am|xet nghiem|chup x quang|cam cum|viem hong|so mui|ho|dau chan|dau tay|dau lung|dau dau|dau vai|dau khop|dau da day|dau bung nhe|kham thai|tiem ngua|tiem chung|ngoai tru|kham thuong|tham my|nieng rang|can thi|vien thi|loan thi)\b/.test(normQ);
    if (laKhamNgoaiTru) {
        return {
            mode: 'NGOAI_TRU',
            locked: true,
            reason: 'Tự động áp dụng Ngoại trú (khám kiểm tra / điều trị ngoại trú).'
        };
    }

    return { mode: null, locked: false, reason: '' };
}

function capNhatCheDoKhamThongMinh(queryText = '', benhObj = null) {
    const rNgoai = document.getElementById('muc1RadioNgoaiTru');
    const rNoi = document.getElementById('muc1RadioNoiTru');
    const lNgoai = document.getElementById('muc1LabelNgoaiTru');
    const lNoi = document.getElementById('muc1LabelNoiTru');
    const noteEl = document.getElementById('muc1CheDoNote');
    if (!rNgoai || !rNoi) return 'NGOAI_TRU';

    const rule = phanTichCheDoKhamTheoBenh(queryText, benhObj);

    if (rule.locked && rule.mode === 'NOI_TRU') {
        rNoi.checked = true;
        rNoi.disabled = false;
        rNgoai.disabled = true;
        if (lNgoai) lNgoai.className = 'inline-flex items-center gap-1 cursor-not-allowed bg-slate-100 text-slate-400 px-2.5 py-1.5 rounded-xl border border-slate-200 opacity-60';
        if (lNoi) lNoi.className = 'inline-flex items-center gap-1 cursor-pointer bg-sky-50 text-sky-900 font-semibold px-2.5 py-1.5 rounded-xl border border-sky-300';
    } else if (rule.locked && rule.mode === 'NGOAI_TRU') {
        rNgoai.checked = true;
        rNgoai.disabled = false;
        rNoi.disabled = true;
        if (lNoi) lNoi.className = 'inline-flex items-center gap-1 cursor-not-allowed bg-slate-100 text-slate-400 px-2.5 py-1.5 rounded-xl border border-slate-200 opacity-60';
        if (lNgoai) lNgoai.className = 'inline-flex items-center gap-1 cursor-pointer bg-sky-50 text-sky-900 font-semibold px-2.5 py-1.5 rounded-xl border border-sky-300';
    } else {
        rNgoai.disabled = false;
        rNoi.disabled = false;
        if (rule.mode === 'NGOAI_TRU') rNgoai.checked = true;
        if (lNgoai) lNgoai.className = 'inline-flex items-center gap-1 cursor-pointer bg-slate-50 hover:bg-slate-100 text-slate-800 px-2.5 py-1.5 rounded-xl border border-slate-200';
        if (lNoi) lNoi.className = 'inline-flex items-center gap-1 cursor-pointer bg-slate-50 hover:bg-slate-100 text-slate-800 px-2.5 py-1.5 rounded-xl border border-slate-200';
    }

    if (noteEl) {
        if (rule.locked && rule.reason) {
            noteEl.innerText = rule.reason;
            noteEl.classList.remove('hidden');
        } else {
            noteEl.innerText = '';
            noteEl.classList.add('hidden');
        }
    }

    return rNoi.checked ? 'NOI_TRU' : 'NGOAI_TRU';
}

function onNhapTuKhoaMuc1() {
    const q = document.getElementById('muc1Query')?.value.trim() || '';
    const maBenh = document.getElementById('muc1SelectBenh')?.value || '';
    const benhObj = maBenh ? (muc1BenhList.find(b => b.ma_benh === maBenh) || null) : null;
    capNhatCheDoKhamThongMinh(q, benhObj);
}

function onDoiCheDoMuc1() {
    capNhatBannerBenhVienDangChon();
    const hasSearch = Boolean(document.getElementById('muc1Query')?.value.trim() || document.getElementById('muc1SelectBenh')?.value);
    if (hasSearch) {
        thucHienTraCuuMuc1({ keepLocationMode: true });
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
    const benhObj = maBenh ? (muc1BenhList.find(b => b.ma_benh === maBenh) || null) : null;
    capNhatCheDoKhamThongMinh('', benhObj);
    if (!maBenh) {
        muc1LastKetQua = [];
        muc1LocationMode = null;
        document.getElementById('muc1KetQuaContainer')?.replaceChildren();
        capNhatBannerBenhVienDangChon();
        renderMuc1BenhVienPanel();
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
    const markCls = `bg-yellow-200/90 text-slate-950 px-1 py-0.5 rounded font-semibold${isFocus ? ' mark-auto-focus' : ''}`;
    if (escapedFull.includes(escapedHi)) {
        return escapedFull.replace(escapedHi, `<mark${focusAttr} class="${markCls}">${escapedHi}</mark>`);
    }
    return `<mark${focusAttr} class="${markCls}">${escapedFull}</mark>`;
}

function renderNoiDungVanBanCoCauTruc(rawText, doanBoiVang = '', isFocus = false) {
    const text = String(rawText || '').trim();
    if (!text) return '';

    // Chỉ bôi vàng khi có đoạn trích cụ thể ngắn hơn toàn văn bản (tránh bôi vàng kín cả trang)
    const hiTrim = String(doanBoiVang || '').trim();
    const dungHighlight = hiTrim && hiTrim !== text && hiTrim.length < text.length * 0.85;
    const focusAttr = isFocus ? ' data-focus-mark="true"' : '';
    const markCls = `bg-yellow-200/90 text-slate-950 px-1 py-0.5 rounded font-semibold${isFocus ? ' mark-auto-focus' : ''}`;
    let focusedUsed = false;

    const apDungHighlightDong = (lineText) => {
        const esc = escapeHTML(lineText);
        if (!dungHighlight) return esc;
        const escHi = escapeHTML(hiTrim);
        if (esc.includes(escHi)) {
            const attr = !focusedUsed ? focusAttr : '';
            focusedUsed = true;
            return esc.replace(escHi, `<mark${attr} class="${markCls}">${escHi}</mark>`);
        }
        return esc;
    };

    const lines = text.split(/\r?\n/).map(l => l.trim()).filter(Boolean);
    let insideNumberedClause = false;

    return `<div class="space-y-2 text-[16px] text-black">${lines.map((line) => {
        // Lưu ý quan trọng cuối văn bản
        const mLuuY = line.match(/^(Lưu ý:)\s*(.+)$/i);
        if (mLuuY) {
            insideNumberedClause = false;
            return `<div class="mt-3 px-4 py-2.5 rounded-lg bg-amber-50/90 border-l-4 border-amber-500 text-[15px] leading-7 text-black text-left"><strong class="font-bold text-black">${escapeHTML(mLuuY[1])}</strong> ${apDungHighlightDong(mLuuY[2])}</div>`;
        }

        // Tiêu đề Mục / Điều / Khoản
        const mDieuMuc = line.match(/^((?:Mục|Điều|Khoản)\s+[^:\n]+:?)(.*)$/i);
        if (mDieuMuc) {
            insideNumberedClause = true;
            const head = escapeHTML(mDieuMuc[1]);
            const tail = mDieuMuc[2] ? `<span class="font-bold text-black">${apDungHighlightDong(mDieuMuc[2])}</span>` : '';
            return `<div class="pt-2 first:pt-0 text-[16px] leading-7 text-black font-bold">${head}${tail}</div>`;
        }

        // Khoản đánh số: "1. Tiêu đề:" hoặc "1. Tiêu đề: nội dung"
        const mKhoanColon = line.match(/^(\d+\.\s+[^:]+:)(\s+.+)?$/);
        if (mKhoanColon) {
            insideNumberedClause = true;
            const head = escapeHTML(mKhoanColon[1]);
            const tail = mKhoanColon[2] ? ` <span class="font-normal text-black">${apDungHighlightDong(mKhoanColon[2].trim())}</span>` : '';
            return `<div class="pt-2 first:pt-0 text-[16px] leading-7 text-black font-bold">${head}${tail}</div>`;
        }

        // Khoản đánh số không có dấu hai chấm
        const mKhoan = line.match(/^(\d+\.)\s+(.+)$/);
        if (mKhoan) {
            insideNumberedClause = true;
            return `<div class="pt-2 first:pt-0 text-[16px] leading-7 text-black"><strong class="font-bold text-black mr-1">${escapeHTML(mKhoan[1])}</strong>${apDungHighlightDong(mKhoan[2])}</div>`;
        }

        // Điểm a), b), c), đ)
        const mDiem = line.match(/^([a-zđ]\))\s+(.+)$/i);
        if (mDiem) {
            return `<div class="pl-5 leading-7 text-black flex items-start gap-2"><span class="font-bold text-black shrink-0">${escapeHTML(mDiem[1])}</span><span class="flex-1">${apDungHighlightDong(mDiem[2])}</span></div>`;
        }

        // Gạch đầu dòng
        const mBullet = line.match(/^[-•]\s+(.+)$/);
        if (mBullet) {
            return `<div class="pl-5 leading-7 text-black flex items-start gap-2"><span class="font-bold text-black shrink-0">•</span><span class="flex-1">${apDungHighlightDong(mBullet[1])}</span></div>`;
        }

        return `<p class="${insideNumberedClause ? 'pl-4 ' : ''}leading-7 text-black">${apDungHighlightDong(line)}</p>`;
    }).join('')}</div>`;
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
    const fullList = Array.isArray(item.danhSachBenhVienXepHang) && item.danhSachBenhVienXepHang.length > 0
        ? item.danhSachBenhVienXepHang
        : [item];
    const isSingleSelected = muc1LocationMode === 'MAP_SINGLE';
    const targetIdx = Math.max(0, fullList.findIndex(x => x.laBenhVienDangHoi));
    const listWithIdx = isSingleSelected
        ? [{ bvItem: fullList[targetIdx] || fullList[0], origIdx: targetIdx }]
        : fullList.map((bvItem, origIdx) => ({ bvItem, origIdx }));
    const list = listWithIdx.map(x => x.bvItem);
    const khuVuc = item.khuVucApDung || item.benhVien?.khu_vuc || 'Khu vực đang chọn';
    const datDK = item.trangThai === 'ĐẠT ĐIỀU KIỆN';

    const hasRealGoogleRatings = list.some(x => Number.isFinite(Number(x?.benhVien?.diem_google_maps)) && Number(x.benhVien.diem_google_maps) > 0);
    const hasSoYTeQuality = list.some(x => (Number.isFinite(Number(x?.benhVien?.diem_so_y_te)) && Number(x.benhVien.diem_so_y_te) > 0) || Boolean(x?.benhVien?.chung_nhan_chat_luong));

    return `
        <div class="space-y-1.5">
            <div class="flex flex-wrap justify-between items-center gap-1.5 text-[11px]">
                <span class="font-bold text-slate-900">
                    ${isSingleSelected
                        ? '🏥 Cơ sở y tế đang tra cứu'
                        : (muc1LocationMode === 'MY_GPS' && muc1UserAddressText
                            ? `📍 Gần ${escapeHTML(muc1UserAddressText)} (${list.length} cơ sở)`
                            : `🏥 Tại ${escapeHTML(khuVuc)} (${list.length} cơ sở)`)}
                </span>
                ${isSingleSelected ? '' : `
                    <span class="text-[10px] text-slate-500">
                        ${hasSoYTeQuality
                            ? 'Ưu tiên đúng tuyến • Chất lượng Sở Y tế TP.HCM & gần nhất'
                            : (hasRealGoogleRatings
                                ? 'Ưu tiên đúng tuyến • Đánh giá Google Maps & gần nhất'
                                : 'Ưu tiên đúng tuyến & gần vị trí nhất')}
                    </span>
                `}
            </div>
            <div class="space-y-1.5 ${isSingleSelected ? '' : 'max-h-[250px] overflow-y-auto pr-1'}">
                ${listWithIdx.map(({ bvItem, origIdx: bvIdx }) => {
                    const bv = bvItem.benhVien || {};
                    const isTarget = Boolean(bvItem.laBenhVienDangHoi);
                    const isBest = (bvIdx === 0 && datDK) || isTarget;
                    const dungTuyen = bvItem.nhanTuyen === 'Đúng tuyến';
                    const previewKey = `${diseaseIdx}::${bv.ma_bv || bv.ten_benh_vien}`;
                    const daXem = muc1PreviewedHospitals.has(previewKey);
                    const gmapsUrl = bv.google_maps_uri || taoLinkGoogleMapsClient(bv);
                    const rankLabel = isTarget ? 'Đang tra cứu' : (bvIdx === 0 && datDK ? '#1 Tối ưu' : `#${bvIdx + 1}`);
                    const hasSoYTe = Number.isFinite(Number(bv.diem_so_y_te)) && Number(bv.diem_so_y_te) > 0;
                    const sytScore = hasSoYTe ? Number(bv.diem_so_y_te).toFixed(2) : '';
                    const sytTitle = hasSoYTe
                        ? `Điểm chất lượng Sở Y tế TP.HCM (${bv.nam_danh_gia_so_y_te || 'mới nhất'}): ${sytScore}/5.0${bv.diem_so_y_te_thang_1000 ? ` (${bv.diem_so_y_te_thang_1000}/1.000)` : ''}${bv.chung_nhan_chat_luong ? ` — ${bv.chung_nhan_chat_luong}` : ''}`
                        : (bv.chung_nhan_chat_luong || '');
                    const hasRating = Number.isFinite(Number(bv.diem_google_maps)) && Number(bv.diem_google_maps) > 0;
                    const gmapsScore = hasRating ? Number(bv.diem_google_maps).toFixed(1) : '';
                    const reviewCount = Number.isFinite(Number(bv.so_luot_danh_gia)) && Number(bv.so_luot_danh_gia) > 0
                        ? ` (${Number(bv.so_luot_danh_gia).toLocaleString('vi-VN')})`
                        : '';

                    return `
                        <div id="muc1-bv-row-${diseaseIdx}-${bvIdx}" class="p-2.5 rounded-xl border transition-all flex flex-col sm:flex-row sm:items-center justify-between gap-2 ${
                            isBest
                                ? 'border-slate-900 bg-slate-50/90'
                                : 'border-slate-200 bg-white hover:border-slate-400'
                        }">
                            <div class="space-y-0.5 flex-1 min-w-0">
                                <div class="flex flex-wrap items-center gap-1.5">
                                    <span class="px-1.5 py-0.5 rounded-full text-[10px] font-bold ${
                                        isBest
                                            ? 'bg-slate-900 text-white'
                                            : 'bg-slate-100 text-slate-700'
                                    }">
                                        ${rankLabel}
                                    </span>
                                    <span class="font-bold text-xs text-slate-950 truncate">${escapeHTML(bv.ten_benh_vien)}</span>
                                    ${renderBadgeTrangThaiHoatDong(bv.trang_thai_hoat_dong)}
                                    ${daXem ? '<span class="px-1.5 py-0.5 rounded bg-slate-100 text-slate-700 text-[10px] font-medium">✓ Đã xem</span>' : ''}
                                </div>
                                <div class="flex flex-wrap items-center gap-1 text-[11px] text-slate-600">
                                    ${hasSoYTe
                                        ? `<span class="px-1.5 py-0.5 rounded bg-sky-50 text-sky-900 border border-sky-200 font-bold text-[10px]" title="${escapeHTML(sytTitle)}">★ ${sytScore}/5 Sở Y tế</span><span>•</span>`
                                        : (bv.chung_nhan_chat_luong
                                            ? `<span class="px-1.5 py-0.5 rounded bg-slate-100 text-slate-800 border border-slate-300 font-semibold text-[10px]" title="${escapeHTML(bv.chung_nhan_chat_luong)}">✓ ${escapeHTML(bv.chung_nhan_chat_luong)}</span><span>•</span>`
                                            : '')}
                                    ${hasRating ? `<span class="font-bold text-amber-600" title="Đánh giá trực tiếp từ Google Maps">★ ${gmapsScore}${reviewCount}</span><span>•</span>` : ''}
                                    <span class="font-semibold ${dungTuyen ? 'text-emerald-800' : 'text-amber-800'}">
                                        ${escapeHTML(bvItem.nhanTuyen)}
                                    </span>
                                    <span>•</span>
                                    <strong class="text-slate-950">BHYT ${bvItem.tyLeBHYT}%</strong>
                                    ${bvItem.nhanHangCoSo ? `<span>• <span class="text-slate-700">${escapeHTML(bvItem.nhanHangCoSo)}</span></span>` : ''}
                                    ${bv.toa_do_chinh_xac !== false && bv.khoang_cach_km !== undefined ? `<span>• <strong class="text-slate-900">${bv.khoang_cach_km} km</strong></span>` : ''}
                                    <span>• Ước tính tự trả: <strong class="text-slate-950">${formatVND(bvItem.tienDanTuTra)}</strong></span>
                                </div>
                            </div>

                            <div class="flex items-center gap-1.5 shrink-0">
                                <a href="${escapeHTML(gmapsUrl)}" target="_blank" rel="noopener noreferrer"
                                    title="Mở trang Google Maps xem hình ảnh & đánh giá thực tế của cơ sở y tế này"
                                    class="bg-white hover:bg-slate-100 text-slate-900 border border-slate-300 font-semibold px-2 py-1 rounded-lg text-[11px] whitespace-nowrap">
                                    📍 Xem Map
                                </a>
                                <button type="button" onclick="moPopupPreviewChinhSach(${diseaseIdx}, ${bvIdx})"
                                    class="bg-sky-700 hover:bg-sky-800 text-white font-semibold px-2 py-1 rounded-lg text-[11px] whitespace-nowrap">
                                    Chính sách
                                </button>
                            </div>
                        </div>
                    `;
                }).join('')}
            </div>
        </div>
    `;
}

function renderMuc1BenhVienPanel(diseaseIdx = 0) {
    const panel = document.getElementById('muc1BenhVienPanel');
    if (!panel) return;

    const item = muc1LastKetQua[diseaseIdx];
    if (muc1BenhVienLoadingMsg) {
        panel.classList.remove('hidden');
        panel.innerHTML = `
            <div class="p-3 rounded-xl bg-sky-50 border border-sky-200 text-xs text-sky-900 font-semibold animate-pulse">
                ${escapeHTML(muc1BenhVienLoadingMsg)}
            </div>
        `;
        return;
    }

    if (!item) {
        if (muc1BenhVienErrorMsg) {
            panel.classList.remove('hidden');
            panel.innerHTML = `<div class="p-3 rounded-xl bg-amber-50 border border-amber-300 text-xs text-amber-950">${escapeHTML(muc1BenhVienErrorMsg)}</div>`;
        } else {
            panel.classList.add('hidden');
            panel.replaceChildren();
        }
        return;
    }

    panel.classList.remove('hidden');
    const noiDK = muc1HoSo?.noi_dang_ky_kcb || 'Nơi đăng ký BHYT ban đầu';
    const khuVucDK = muc1HoSo?.khu_vuc_sinh_song || '';
    const subDK = khuVucDK ? `${noiDK} • ${khuVucDK}` : noiDK;

    const errHtml = muc1BenhVienErrorMsg
        ? `<div class="p-2.5 rounded-xl bg-amber-50 border border-amber-300 text-[11px] text-amber-950">${escapeHTML(muc1BenhVienErrorMsg)}</div>`
        : '';

    // Trước khi đổ danh sách bệnh viện: cho người dân chọn vị trí theo nơi ĐK BHYT hoặc vị trí hiện tại
    if (!muc1LocationMode) {
        panel.innerHTML = `
            <div class="space-y-2">
                <div class="text-xs font-bold text-slate-900">
                    Chọn khu vực để xem danh sách bệnh viện phù hợp:
                </div>
                ${errHtml}
                <button type="button" onclick="chonViTriTheoBHYTMuc1()"
                    class="w-full text-left p-2.5 rounded-xl border border-slate-300 bg-slate-50/80 hover:bg-sky-50 hover:border-sky-600 transition-all flex items-center justify-between gap-2">
                    <div class="min-w-0">
                        <div class="text-xs font-bold text-slate-950">🏥 Chọn vị trí theo nơi đăng ký BHYT</div>
                        <div class="text-[11px] text-slate-600 truncate mt-0.5">${escapeHTML(subDK)}</div>
                    </div>
                    <span class="text-[11px] font-bold text-sky-700 shrink-0">Xem danh sách &rarr;</span>
                </button>
                <button type="button" onclick="chonViTriCuaToiMuc1()"
                    class="w-full text-left p-2.5 rounded-xl border border-slate-300 bg-white hover:bg-sky-50 hover:border-sky-600 transition-all flex items-center justify-between gap-2">
                    <div class="min-w-0">
                        <div class="text-xs font-bold text-slate-950">📍 Chọn vị trí hiện tại của tôi</div>
                        <div class="text-[11px] text-slate-600 truncate mt-0.5">Định vị GPS và xếp bệnh viện gần vị trí hiện tại nhất</div>
                    </div>
                    <span class="text-[11px] font-bold text-sky-700 shrink-0">Định vị &rarr;</span>
                </button>
            </div>
        `;
        return;
    }

    const isReg = muc1LocationMode === 'BHYT_REGISTERED';
    const isGps = muc1LocationMode === 'MY_GPS';
    panel.innerHTML = `
        <div class="space-y-2">
            <div class="grid grid-cols-1 sm:grid-cols-2 gap-1.5 text-[11px]">
                <button type="button" onclick="chonViTriTheoBHYTMuc1()"
                    class="px-2.5 py-1.5 rounded-xl border font-semibold text-left truncate transition-all ${
                        isReg
                            ? 'bg-sky-700 text-white border-sky-700'
                            : 'bg-white hover:bg-slate-50 text-slate-800 border-slate-300'
                    }">
                    🏥 Theo nơi ĐK BHYT
                </button>
                <button type="button" onclick="chonViTriCuaToiMuc1()"
                    class="px-2.5 py-1.5 rounded-xl border font-semibold text-left truncate transition-all ${
                        isGps
                            ? 'bg-sky-700 text-white border-sky-700'
                            : 'bg-white hover:bg-slate-50 text-slate-800 border-slate-300'
                    }">
                    📍 Vị trí hiện tại của tôi
                </button>
            </div>
            ${errHtml}
            ${renderDanhSachBenhVienXepHangHTML(item, diseaseIdx)}
        </div>
    `;
}

async function chonViTriTheoBHYTMuc1() {
    muc1LocationMode = 'BHYT_REGISTERED';
    muc1BenhVienErrorMsg = '';
    muc1BenhVienLoadingMsg = '⏳ Đang tải danh sách bệnh viện theo khu vực đăng ký BHYT...';
    renderMuc1BenhVienPanel();
    await thucHienTraCuuMuc1({ keepLocationMode: true });
}

function chonViTriCuaToiMuc1() {
    muc1BenhVienErrorMsg = '';
    if (!navigator.geolocation) {
        muc1LocationMode = null;
        muc1BenhVienLoadingMsg = '';
        muc1BenhVienErrorMsg = 'Trình duyệt không hỗ trợ định vị GPS. Bạn có thể chọn "Theo nơi đăng ký BHYT" hoặc mở Bản đồ ở bên phải để chọn Quận.';
        renderMuc1BenhVienPanel();
        return;
    }

    muc1LocationMode = 'MY_GPS';
    muc1BenhVienLoadingMsg = '⏳ Bước 1/2: Đang lấy tín hiệu GPS từ thiết bị...';
    renderMuc1BenhVienPanel();

    navigator.geolocation.getCurrentPosition(
        async (pos) => {
            const lat = pos.coords.latitude;
            const lon = pos.coords.longitude;
            muc1BenhVienLoadingMsg = '⏳ Bước 1/2: Đang chuyển đổi tọa độ sang tên đường, phường, quận/huyện...';
            renderMuc1BenhVienPanel();

            let resolvedDistrict = '';
            let resolvedAddress = '';
            try {
                const revResp = await fetch(`/api/map/reverse-geocode?lat=${encodeURIComponent(lat)}&lon=${encodeURIComponent(lon)}`);
                const revData = await revResp.json();
                if (revData && revData.success) {
                    resolvedDistrict = (revData.quan || '').trim();
                    const resolvedProvince = (revData.tinh || 'TP. Hồ Chí Minh').trim();
                    resolvedAddress = (revData.diaChiDep || (resolvedDistrict ? `${resolvedDistrict}, ${resolvedProvince}` : resolvedProvince)).trim();
                }
            } catch {
                // Giữ nguyên tọa độ nếu reverse-geocode tạm thời gián đoạn
            }

            muc1UserAddressText = resolvedAddress || resolvedDistrict || 'vị trí hiện tại';
            mapUserGPS = {
                lat,
                lon,
                address: muc1UserAddressText,
                district: resolvedDistrict
            };
            if (resolvedDistrict) mapSelectedDistrictName = resolvedDistrict;

            muc1BenhVienLoadingMsg = `⏳ Bước 2/2: Đang tìm và sắp xếp bệnh viện gần ${muc1UserAddressText}...`;
            renderMuc1BenhVienPanel();

            await thucHienTraCuuMuc1({ keepLocationMode: true });
        },
        (err) => {
            muc1LocationMode = null;
            muc1BenhVienLoadingMsg = '';
            const reason = err?.code === 1
                ? 'Bạn chưa cấp quyền vị trí cho trình duyệt'
                : 'Không lấy được tín hiệu GPS từ thiết bị';
            muc1BenhVienErrorMsg = `${reason}. Vui lòng chọn "Theo nơi đăng ký BHYT" hoặc mở Bản đồ ở khung bên phải để chọn Quận.`;
            renderMuc1BenhVienPanel();
        },
        { enableHighAccuracy: true, timeout: 10000, maximumAge: 0 }
    );
}

async function thucHienTraCuuMuc1(opts = {}) {
    const fromMapSelect = Boolean(opts && opts.fromMapSelect);
    const keepLocationMode = Boolean(opts && opts.keepLocationMode);
    const cccd = currentUser?.ma_lien_ket || '';
    const query = document.getElementById('muc1Query').value.trim();
    const maBenh = document.getElementById('muc1SelectBenh').value;
    const benhDropdownObj = maBenh ? (muc1BenhList.find(b => b.ma_benh === maBenh) || null) : null;
    const hinhThuc = capNhatCheDoKhamThongMinh(query, benhDropdownObj);
    const laCapCuu = document.getElementById('muc1CapCuu').checked;

    const container = document.getElementById('muc1KetQuaContainer');
    if (!keepLocationMode) {
        muc1BenhVienErrorMsg = '';
        muc1BenhVienLoadingMsg = '';
        muc1LocationMode = fromMapSelect ? 'MAP_SINGLE' : null;
        container.replaceChildren();
    }

    // Không tự động đổ danh sách đề xuất mặc định khi người dùng chưa nhập bệnh và chưa chọn bệnh viện từ Map
    if (!query && !maBenh && !fromMapSelect) {
        muc1LastKetQua = [];
        muc1LocationMode = null;
        muc1BenhVienLoadingMsg = '';
        muc1BenhVienErrorMsg = 'Vui lòng nhập tên bệnh, triệu chứng hoặc tên bệnh viện cần tra cứu BHYT.';
        capNhatBannerBenhVienDangChon();
        renderMuc1BenhVienPanel();
        return;
    }

    if (!keepLocationMode) {
        muc1BenhVienLoadingMsg = '⏳ Đang kiểm tra quyền lợi BHYT...';
        renderMuc1BenhVienPanel();
    }

    try {
        // Khi người dùng gõ/sửa nội dung tìm kiếm mới: KHÔNG gửi dính quận/bệnh viện cũ từ lần tra cứu trước!
        const isFreshTextSearch = Boolean(query) && !fromMapSelect && !keepLocationMode;
        const activeLocMode = muc1LocationMode === 'BHYT_REGISTERED'
            ? 'BHYT_REGISTERED'
            : (muc1LocationMode === 'MY_GPS' ? 'MY_GPS' : '');
        const sendLat = activeLocMode === 'MY_GPS' ? (mapUserGPS?.lat ?? null) : null;
        const sendLon = activeLocMode === 'MY_GPS' ? (mapUserGPS?.lon ?? null) : null;
        const sendKhuVuc = activeLocMode === 'MY_GPS'
            ? (mapUserGPS?.district || mapSelectedDistrictName || '')
            : (activeLocMode === 'BHYT_REGISTERED' ? '' : (isFreshTextSearch ? '' : (mapSelectedDistrictName || '')));

        const res = await fetch('/api/muc1/de-xuat-quyen-loi', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                maDinhDanh: cccd,
                query,
                maBenh: maBenh || null,
                maBv: (isFreshTextSearch || activeLocMode) ? null : muc1SelectedBV,
                customBV: (isFreshTextSearch || activeLocMode) ? null : muc1SelectedCustomBV,
                khuVuc: sendKhuVuc,
                userLat: sendLat,
                userLon: sendLon,
                fromMapSelect,
                locationMode: activeLocMode,
                hinhThuc,
                laCapCuu
            })
        });
        const data = await res.json();
        muc1BenhVienLoadingMsg = '';
        if (data.error) {
            muc1BenhVienErrorMsg = `Không thể tra cứu lúc này: ${data.error}`;
            renderMuc1BenhVienPanel();
            return;
        }

        // Cập nhật đồng hồ giờ Việt Nam trả về từ máy chủ
        if (data.gioVietNam) capNhatDongHoVietNam(data.gioVietNam);

        // Chặn & thông báo rõ nếu người dùng nhập từ ngữ KHÔNG liên quan đến bệnh lý / chính sách y tế
        if (data.khongPhuHopYTe) {
            muc1LastKetQua = [];
            muc1LocationMode = null;
            muc1BenhVienErrorMsg = data.thongBaoKhongPhuHop || 'Nội dung chưa rõ bệnh lý hoặc tên bệnh viện. Vui lòng nhập lại.';
            capNhatBannerBenhVienDangChon();
            renderMuc1BenhVienPanel();
            return;
        }

        // Cập nhật hiển thị bệnh viện đang chọn khớp với kết quả mới
        if (data.selectedBV) {
            const existsInDB = muc1BVList.some(b => b.ma_bv === data.selectedBV.ma_bv);
            muc1SelectedBV = data.selectedBV.ma_bv;
            muc1SelectedCustomBV = existsInDB ? null : data.selectedBV;
            renderDanhSachBVMuc1();
        }

        muc1LastKetQua = data.ketQua || [];
        muc1PreviewedHospitals = new Set();
        const first = muc1LastKetQua[0];

        // Tinh chỉnh khóa Nội/Ngoại trú theo bệnh thực tế trả về từ hệ thống/AI
        if (first?.benh) {
            const lockedMode = capNhatCheDoKhamThongMinh(query, first.benh);
            if (lockedMode !== hinhThuc && !opts.autoModeRetried) {
                return thucHienTraCuuMuc1({ ...opts, autoModeRetried: true });
            }
        }

        // Nếu người dùng bấm "Chọn cơ sở" từ Bản đồ -> chỉ hiển thị duy nhất cơ sở đang tra cứu
        // Nếu nêu đích danh bệnh viện/quận trong câu hỏi -> mở sẵn danh sách gọn; ngược lại hiện trước 2 nút chọn vị trí
        if (!keepLocationMode) {
            if (fromMapSelect) {
                muc1LocationMode = 'MAP_SINGLE';
            } else if (data.benhVienPhatHien || data.quanPhatHien) {
                muc1LocationMode = 'EXPLICIT';
            } else {
                muc1LocationMode = null;
            }
        }

        if (first && data.selectedBV) {
            capNhatBannerBenhVienDangChon(first.aiGoiYTheoBenhVien, first.nhanTuyen, data.selectedBV, data.khuVucApDung || '');
        } else {
            capNhatBannerBenhVienDangChon();
        }

        if (muc1LastKetQua.length === 0) {
            muc1BenhVienErrorMsg = 'Không tìm thấy thông tin phù hợp với nội dung bạn nhập.';
            renderMuc1BenhVienPanel();
            return;
        }

        // Đẩy khung chọn vị trí & danh sách bệnh viện gọn lên khoảng trắng ngay dưới Mục 1 (bỏ thẻ đề xuất dưới)
        muc1BenhVienErrorMsg = '';
        if (container) container.replaceChildren();
        renderMuc1BenhVienPanel(0);
    } catch (err) {
        muc1BenhVienLoadingMsg = '';
        muc1BenhVienErrorMsg = `Không thể kết nối lúc này: ${err.message}`;
        renderMuc1BenhVienPanel();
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
    if (headerEl) headerEl.innerText = `📄 ${String(pv.tieuDeVanBan || 'Văn Bản Chính Sách Y Tế & Quyền Lợi BHYT').replace(/\s*\([^)]*dẫn\s*chứng[^)]*\)/gi, '').trim()}`;
    const soTrangClean = chuanHoaNhanDieuTrongChuoi(pv.soTrangThamChieu || 'Công báo 40/VBHN-VPQH');
    document.getElementById('popupSoTrang').innerText = soTrangClean;

    document.getElementById('popupTenDieu').innerText = `${pv.dieuKhoanChinh || ''} — Quyền lợi tại ${bvItem.benhVien?.ten_benh_vien || ''}`;
    renderCanCuPhapLyKemLink(`${dinhDangMaDieuLuat(pv.maDieuLuatChinh || 'Luật BHYT')}, ${bvItem.benhVien?.tuyen_kham || ''}, ${bvItem.nhanTuyen || ''}, Thông tư 22/2024/TT-BYT`);

    // Chọn đoạn bôi vàng quan trọng nhất của ĐIỀU LUẬT bệnh lý để tự trỏ tới
    const primaryLawIdx = pv.cacMucChinhSach.findIndex((s, i) => i > 0 && s.laTrongTam && s.doanBoiVang);
    const focusSecIdx = primaryLawIdx >= 0 ? primaryLawIdx : 0;

    const sectionsHtml = pv.cacMucChinhSach.map((sec, sIdx) => {
        const isFocusSec = sIdx === focusSecIdx;
        return `
            <div class="p-4 rounded-xl border border-slate-300 bg-white space-y-2">
                <h4 class="font-bold text-[16px] uppercase text-black leading-snug">
                    ${escapeHTML(sec.muc)}
                </h4>
                <div class="text-[15.5px] leading-7 text-black">
                    ${renderNoiDungVanBanCoCauTruc(sec.noiDung, sec.doanBoiVang, isFocusSec)}
                </div>
            </div>
        `;
    }).join('');

    const surgeryNote = pv.ghiChuPhauThuat ? `
        <div class="p-3.5 rounded-xl bg-amber-50 border border-amber-300 text-[15px] text-black leading-7">
            <strong class="font-bold text-black">Lưu ý phẫu thuật / thiết bị y tế:</strong> ${escapeHTML(pv.ghiChuPhauThuat)}
        </div>
    ` : '';

    // Khung hình chữ nhật bo tròn: Kết quả tính toán đề xuất % chi trả BHYT
    const datDK = bvItem.trangThai === 'ĐẠT ĐIỀU KIỆN';
    const cheDoLabel = bvItem.laCapCuu
        ? 'Cấp cứu'
        : (bvItem.hinhThuc === 'NGOAI_TRU' ? 'Ngoại trú' : 'Nội trú');
    const hasSoYTe = Number.isFinite(Number(bvItem.benhVien?.diem_so_y_te)) && Number(bvItem.benhVien.diem_so_y_te) > 0;
    const sytScore = hasSoYTe ? Number(bvItem.benhVien.diem_so_y_te).toFixed(2) : '';
    const sytSub = bvItem.benhVien?.diem_so_y_te_thang_1000
        ? ` (${bvItem.benhVien.diem_so_y_te_thang_1000}/1.000)`
        : (bvItem.benhVien?.nam_danh_gia_so_y_te ? ` (${bvItem.benhVien.nam_danh_gia_so_y_te})` : '');
    const hasRealRating = Number.isFinite(Number(bvItem.benhVien?.diem_google_maps)) && Number(bvItem.benhVien.diem_google_maps) > 0;
    const gmapsScore = hasRealRating ? Number(bvItem.benhVien.diem_google_maps).toFixed(1) : '';
    const gmapsReviews = Number.isFinite(Number(bvItem.benhVien?.so_luot_danh_gia)) && Number(bvItem.benhVien.so_luot_danh_gia) > 0
        ? ` (${Number(bvItem.benhVien.so_luot_danh_gia).toLocaleString('vi-VN')} đánh giá)`
        : '';
    const gmapsUrl = bvItem.benhVien?.google_maps_uri || taoLinkGoogleMapsClient(bvItem.benhVien || {});
    const ketQuaDeXuatBox = `
        <div class="p-4 rounded-2xl border-2 ${datDK ? 'border-slate-800 bg-slate-50' : 'border-rose-300 bg-rose-50/40'} space-y-3 text-left">
            <div class="flex flex-wrap justify-between items-start gap-2">
                <div class="space-y-0.5">
                    <div class="font-bold text-[15px] uppercase text-black">
                        Kết quả tính toán đề xuất chi trả BHYT
                    </div>
                    <div class="text-sm text-black">
                        <strong class="font-bold text-black">${escapeHTML(bvItem.benh?.ten_benh || item.benh?.ten_benh || '')}</strong>
                        • ${escapeHTML(bvItem.benhVien?.ten_benh_vien || '')}
                    </div>
                    <div class="flex flex-wrap items-center gap-1.5 text-xs text-slate-800 pt-0.5">
                        <span class="px-2 py-0.5 rounded bg-white border border-slate-300 font-bold text-black">Chế độ: ${escapeHTML(cheDoLabel)}</span>
                        <span class="px-2 py-0.5 rounded bg-white border border-slate-300 font-bold text-black">${escapeHTML(bvItem.nhanTuyen || '')}</span>
                        ${bvItem.nhanHangCoSo ? `<span class="px-2 py-0.5 rounded bg-white border border-slate-300 font-bold text-black">${escapeHTML(bvItem.nhanHangCoSo)}</span>` : ''}
                        ${hasSoYTe
                            ? `<span class="px-2 py-0.5 rounded bg-sky-50 border border-sky-300 font-bold text-black">★ ${sytScore}/5.0 Sở Y tế TP.HCM${escapeHTML(sytSub)}</span>`
                            : (bvItem.benhVien?.chung_nhan_chat_luong
                                ? `<span class="px-2 py-0.5 rounded bg-white border border-slate-300 font-bold text-black">✓ ${escapeHTML(bvItem.benhVien.chung_nhan_chat_luong)}</span>`
                                : '')}
                        ${hasRealRating ? `<span class="px-2 py-0.5 rounded bg-white border border-slate-300 font-bold text-black">★ ${gmapsScore}${gmapsReviews} Google Maps</span>` : ''}
                        ${bvItem.benhVien?.toa_do_chinh_xac !== false && bvItem.benhVien?.khoang_cach_km !== undefined ? `<span class="px-2 py-0.5 rounded bg-white border border-slate-300 font-bold text-black">Cách ${bvItem.benhVien.khoang_cach_km} km</span>` : ''}
                    </div>
                </div>
                <span class="px-3 py-1 rounded-full text-xs font-bold shrink-0 ${datDK ? 'bg-emerald-100 text-emerald-900 border border-emerald-300' : 'bg-rose-100 text-rose-900 border border-rose-300'}">
                    ${datDK ? `✓ BHYT TRẢ ${bvItem.tyLeBHYT}%` : '✕ KHÔNG CHI TRẢ (0%)'}
                </span>
            </div>

            <div class="bg-white p-3 rounded-xl border border-slate-300 grid grid-cols-3 gap-2 text-center">
                <div>
                    <div class="text-[11px] uppercase font-bold text-slate-700">Tổng chi phí dự kiến</div>
                    <div class="font-bold text-black text-base mt-0.5">${formatVND(bvItem.chiPhiDuKien)}</div>
                </div>
                <div class="border-x border-slate-200">
                    <div class="text-[11px] uppercase font-bold text-slate-700">BHYT chi trả (${bvItem.tyLeBHYT}%)</div>
                    <div class="font-bold text-emerald-800 text-base mt-0.5">${formatVND(bvItem.tienBHYTTra)}</div>
                </div>
                <div>
                    <div class="text-[11px] uppercase font-bold text-slate-700">Dự kiến tự trả</div>
                    <div class="font-bold text-black text-base mt-0.5">${formatVND(bvItem.tienDanTuTra)}</div>
                </div>
            </div>

            ${Number(bvItem.chenhLechDichVu) > 0 ? `
                <div class="px-3 py-2 rounded-xl bg-amber-50 border border-amber-300 text-xs text-black leading-relaxed">
                    <strong class="font-bold text-black">Phân tách chi phí tại ${escapeHTML(bvItem.nhanHangCoSo || 'cơ sở ngoài công lập')}:</strong>
                    Khung giá BHYT <strong>${formatVND(bvItem.chiPhiKhungBHYT)}</strong> (Quỹ trả ${formatVND(bvItem.tienBHYTTra)}, bạn cùng chi trả ${formatVND(bvItem.tienCungChiTraBHYT)})
                    + Chênh lệch dịch vụ ngoài khung BHYT <strong>${formatVND(bvItem.chenhLechDichVu)}</strong> (người bệnh tự thanh toán).
                </div>
            ` : (bvItem.moTaGiaHangCoSo ? `<div class="text-xs text-slate-800"><strong class="font-bold text-black">Khung giá áp dụng:</strong> ${escapeHTML(bvItem.moTaGiaHangCoSo)}</div>` : '')}

            <div class="flex flex-wrap justify-between items-center gap-2 text-xs text-slate-800">
                <span><strong class="font-bold text-black">Công thức:</strong> ${escapeHTML(bvItem.congThucTyLe || `${bvItem.tyLeBHYT}%`)} (chi phí ước tính tham khảo theo hạng cơ sở y tế).</span>
                <a href="${escapeHTML(gmapsUrl)}" target="_blank" rel="noopener noreferrer"
                    class="bg-slate-900 hover:bg-slate-800 text-white font-bold px-3 py-1.5 rounded-lg text-xs whitespace-nowrap">
                    📍 Chỉ đường & Xem đánh giá Google Maps
                </a>
            </div>
        </div>
    `;

    document.getElementById('popupNoiDungDayDu').innerHTML = `${sectionsHtml}${surgeryNote}${ketQuaDeXuatBox}`;
    openModal('modalLuatBHYT');

    // Tự động cuộn & trỏ thẳng đến đoạn văn bản được bôi vàng liên quan đến chính sách bệnh lý đó
    setTimeout(() => {
        const focusMark = document.querySelector('#popupNoiDungDayDu mark[data-focus-mark="true"]') || document.querySelector('#popupNoiDungDayDu mark');
        if (focusMark) {
            focusMark.scrollIntoView({ behavior: 'smooth', block: 'center' });
        }
    }, 120);
}

const LINK_CONG_BAO_40_VBHN = 'https://congbao.chinhphu.vn/van-ban/van-ban-hop-nhat-so-40-vbhn-vpqh-469125.html';

function dinhDangMaDieuLuat(ma) {
    const code = String(ma || '').trim().toUpperCase();
    if (!code) return 'Luật BHYT';
    if (code === 'LUAT_22_TRAI_TUYEN') return 'Khoản 1, 4 Điều 22';
    if (code === 'LUAT_19_26') return 'Điều 16, 19, 26';
    const m = code.match(/^LUAT_(\d+)/);
    if (m) return `Điều ${m[1]}`;
    return String(ma);
}

function chuanHoaNhanDieuTrongChuoi(str) {
    return String(str || '')
        .replace(/LUAT_22_TRAI_TUYEN/gi, 'Khoản 1, 4 Điều 22')
        .replace(/LUAT_19_26/gi, 'Điều 16, 19, 26')
        .replace(/LUAT_(\d+)/gi, 'Điều $1');
}

function renderCanCuPhapLyKemLink(tuKhoaText) {
    const el = document.getElementById('popupTuKhoa');
    if (!el) return;
    const cleanText = chuanHoaNhanDieuTrongChuoi(tuKhoaText || '').trim().replace(/[.,;:\s]+$/, '');
    const prefix = cleanText ? `${escapeHTML(cleanText)} — ` : '';
    el.innerHTML = `${prefix}<span class="not-italic text-slate-700">hoặc <a href="${LINK_CONG_BAO_40_VBHN}" target="_blank" rel="noopener noreferrer" class="text-sky-800 hover:text-sky-950 underline font-semibold">xem đầy đủ văn bản BHYT</a></span>`;
}

function moPopupLuatMuc1(idx) {
    moPopupPreviewChinhSach(idx, 0);
}

function moPopupLuatTheoObj(luat, doanBoiVang) {
    if (!luat) return;
    const headerEl = document.getElementById('popupLuatHeaderTitle');
    if (headerEl) headerEl.innerText = '📄 Trích Lục Văn Bản Luật BHYT';
    document.getElementById('popupSoTrang').innerText = `Công báo 40/VBHN-VPQH — Trang ${luat.so_trang || 1} (${dinhDangMaDieuLuat(luat.ma_dieu_luat)})`;
    document.getElementById('popupTenDieu').innerText = luat.dieu_khoan;
    renderCanCuPhapLyKemLink(luat.tu_khoa || '');
    document.getElementById('popupNoiDungDayDu').innerHTML = renderNoiDungVanBanCoCauTruc(luat.noi_dung_quyen_loi || '', doanBoiVang || '');
    openModal('modalLuatBHYT');
}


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

        // Danh sách biểu mẫu gọn nhẹ
        document.getElementById('listBieuMauGoiY').innerHTML = (data.bieuMauLienQuan || []).map(bm => `
            <div class="p-2.5 border border-slate-200 rounded-lg bg-slate-50 flex justify-between items-center gap-2">
                <div>
                    <strong class="text-slate-900">${escapeHTML(bm.ten_bieu_mau)}</strong>
                    <span class="text-slate-500 ml-1">(${escapeHTML(bm.loai_thu_tuc)})</span>
                    <p class="text-slate-500 mt-0.5">${escapeHTML(bm.mo_ta_ngan)}</p>
                </div>
                <button type="button" onclick='chonBieuMau(${JSON.stringify(bm.ten_bieu_mau)}, ${JSON.stringify(loaiDon || NHOM_QUYEN_LOI_6[3].ten)}, ${JSON.stringify(bm.mo_ta_ngan)})'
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

    if (typeof chuanBiFormGuiDonSach === 'function') {
        chuanBiFormGuiDonSach(p.loaiThu, true);
    } else {
        document.getElementById('inputLoaiThu').value = p.loaiThu;
        document.getElementById('inputTieuDe').value = '';
        document.getElementById('inputNoiDung').value = '';
    }

    closeModal('modalChatbox');
    openModal('modalGuiDon');
}

function chonBieuMau(tieuDe, loaiDon, moTa) {
    const nhomIdx = NHOM_QUYEN_LOI_6.findIndex(n => n.ten === loaiDon);
    if (nhomIdx >= 0) chonNhomQuyenLoi(nhomIdx, false);
    if (typeof chuanBiFormGuiDonSach === 'function') {
        chuanBiFormGuiDonSach(loaiDon, false);
    } else {
        document.getElementById('inputLoaiThu').value = loaiDon;
        document.getElementById('inputTieuDe').value = '';
        document.getElementById('inputNoiDung').value = '';
    }
    closeModal('modalChatbox');
    openModal('modalGuiDon');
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
                            📍 Map & Đánh giá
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
                            class="text-[11px] text-sky-700 hover:underline font-semibold">📍 Map & Đánh giá</a>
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
