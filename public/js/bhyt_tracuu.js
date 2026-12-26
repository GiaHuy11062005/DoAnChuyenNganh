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
function chonMucHuongGiaLap(val) {
    muc1MucHuongGiaLap = [0, 80, 95, 100].includes(Number(val)) ? Number(val) : 80;
    document.querySelectorAll('.btn-gialap-muc').forEach(btn => {
        const active = Number(btn.dataset.muc) === muc1MucHuongGiaLap;
        btn.className = active
            ? 'btn-gialap-muc px-2.5 py-1.5 rounded-lg font-bold border bg-sky-700 text-white border-sky-700 text-[11px]'
            : (Number(btn.dataset.muc) === 0
                ? 'btn-gialap-muc px-2.5 py-1.5 rounded-lg font-bold border bg-white text-rose-800 border-rose-300 hover:bg-rose-50 text-[11px]'
                : 'btn-gialap-muc px-2.5 py-1.5 rounded-lg font-bold border bg-white text-slate-800 border-amber-300 hover:bg-amber-100 text-[11px]');
    });
    const hoSoBar = document.getElementById('muc1HoSoBar');
    if (hoSoBar && !muc1HoSo) {
        const isAdminMode = currentUser?.vai_tro === 'ADMIN';
        hoSoBar.innerHTML = `
            <span class="bg-amber-100 text-amber-950 px-2 py-0.5 rounded font-bold border border-amber-300">${isAdminMode ? 'Kiểm thử Admin' : 'Chế độ giả lập'}: ${muc1MucHuongGiaLap === 0 ? 'Tự túc 0%' : `Hưởng ${muc1MucHuongGiaLap}%`}</span>
            <span class="text-slate-700">${isAdminMode ? 'Bấm "Quản Trị Hệ Thống" trên thanh Header để quay lại bảng Admin' : 'Tài khoản chưa liên kết thẻ BHYT'}</span>
        `;
    }
    // Chỉ cập nhật lại kết quả nếu người dùng ĐÃ bấm tra cứu trước đó
    const daCoKetQua = Boolean(muc1LastKetQua.length > 0 || muc1LastGiaiDapNhanh);
    if (daCoKetQua) thucHienTraCuuMuc1({ keepLocationMode: true });
}

async function khoiTaoMuc1() {
    const cccd = currentUser?.ma_lien_ket || '';
    const res = await fetch(`/api/muc1/danh-muc?maDinhDanh=${encodeURIComponent(cccd)}`);
    const data = await res.json();
    if (data.error) return alert('Lỗi tải dữ liệu Mục 1: ' + data.error);

    muc1HoSo = data.hoSo || null;
    if (currentUser) {
        currentUser.coTheBHYT = Boolean(muc1HoSo && muc1HoSo.ma_the_bhyt);
        localStorage.setItem('user_is027', JSON.stringify(currentUser));
    }
    muc1BenhList = data.benhList || [];
    // Giữ lại bệnh viện từ Map API nếu đang hiển thị, hoặc nạp từ DB
    if (muc1BVList.length === 0 || !muc1SelectedCustomBV) {
        muc1BVList = (data.benhVienList || []).map(bv => ({ ...bv, nguon: 'DB_POSTGRES' }));
    }

    // Tự điền khu vực sinh sống của tài khoản vào ô tìm Map API nếu ô đang trống
    const khuVucUser = muc1HoSo?.khu_vuc_sinh_song || muc1HoSo?.dia_chi || 'Quận Bình Thạnh, Thành phố Hồ Chí Minh';
    const mapKVModal = document.getElementById('mapModalKhuVuc');
    if (mapKVModal && !mapKVModal.value) mapKVModal.value = khuVucUser;

    // Hiển thị thanh tóm tắt Thẻ BHYT cá nhân hoặc bật tự động Chế độ Giả lập mức hưởng (coTheBHYT = false)
    const hoSoBar = document.getElementById('muc1HoSoBar');
    const giaLapBar = document.getElementById('muc1GiaLapBar');
    if (muc1HoSo && muc1HoSo.ma_the_bhyt) {
        giaLapBar?.classList.add('hidden');
        const maQL = muc1HoSo.ma_quyen_loi || (muc1HoSo.muc_huong_co_ban === 100 ? '2' : muc1HoSo.muc_huong_co_ban === 95 ? '3' : '4');
        hoSoBar.innerHTML = `
            <span>Thẻ: <strong class="text-slate-950 font-mono">${escapeHTML(muc1HoSo.ma_the_bhyt)}</strong></span>
            <span class="bg-slate-100 text-slate-950 px-2 py-0.5 rounded font-bold border border-slate-300">Mã ${escapeHTML(maQL)} • Hưởng ${muc1HoSo.muc_huong_co_ban}%</span>
            <span>Nơi ĐK ban đầu: <strong class="text-slate-950">${escapeHTML(muc1HoSo.noi_dang_ky_kcb)}</strong></span>
            ${muc1HoSo.du_5_nam_lien_tuc ? '<span class="text-slate-900 font-semibold">• Đủ 5 năm liên tục</span>' : ''}
        `;
    } else {
        giaLapBar?.classList.remove('hidden');
        const isAdminMode = currentUser?.vai_tro === 'ADMIN';
        document.getElementById('btnMuc1LienKetThe')?.classList.toggle('hidden', isAdminMode);
        hoSoBar.innerHTML = `
            <span class="bg-amber-100 text-amber-950 px-2 py-0.5 rounded font-bold border border-amber-300">${isAdminMode ? 'Kiểm thử Admin' : 'Chế độ giả lập'}: ${muc1MucHuongGiaLap === 0 ? 'Tự túc 0%' : `Hưởng ${muc1MucHuongGiaLap}%`}</span>
            <span class="text-slate-700">${isAdminMode ? 'Bấm "Quản Trị Hệ Thống" trên thanh Header để quay lại bảng Admin' : 'Tài khoản chưa liên kết thẻ BHYT'}</span>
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

    // Không tự động tra cứu khi vừa mở tab hoặc khi người dùng mới gõ chữ; chỉ tra khi bấm nút Tra cứu
    taiLichSuTraCuuMuc1();
    muc1LocationMode = null;
    muc1BenhVienLoadingMsg = '';
    muc1BenhVienErrorMsg = '';
    muc1LastGiaiDapNhanh = null;
    muc1LastKetQua = [];
    document.getElementById('muc1KetQuaContainer')?.replaceChildren();
    renderMuc1BenhVienPanel();
    capNhatBangTrangThaiMuc1('IDLE');
}

// Đã bỏ khung banner "Quyền lợi tại cơ sở đang chọn" theo yêu cầu giao diện gọn tối giản
function capNhatBannerBenhVienDangChon() {}

function phanTichCheDoKhamTheoBenh(queryText = '', benhObj = null, selectedBvObj = null) {
    const normQ = normalizeClient(`${queryText || ''} ${benhObj?.ten_benh || ''}`);

    // 0) LUÔN ưu tiên kiểm tra "cấp cứu" TRƯỚC (Điều 28 Luật BHYT)
    const laCapCuuQuery = /\b(cap cuu|bat tinh|mat y thuc|tai nan|nguy kich)\b/.test(normQ);
    if (laCapCuuQuery) {
        return {
            mode: 'CAP_CUU',
            capCuu: true,
            locked: false,
            reason: 'Chế độ Cấp cứu (Điều 28 Luật BHYT): Tiếp nhận 24/7 tại mọi cơ sở y tế và hưởng 100% mức thẻ như đúng tuyến, không cần giấy chuyển viện.'
        };
    }

    // 1) Nhận diện cơ sở y tế từ Bản đồ / chọn cơ sở chỉ tiếp nhận Ngoại trú (Phòng khám, Trạm Y tế, Nha khoa...)
    if (selectedBvObj) {
        const nTenBV = normalizeClient(selectedBvObj.ten_benh_vien || '');
        const nLoaiBV = normalizeClient(selectedBvObj.hinh_thuc_to_chuc || '');
        const nTuyenBV = normalizeClient(selectedBvObj.tuyen_kham || '');
        const laCoSoChiNgoaiTru = nTenBV.includes('tram y te')
            || nTenBV.includes('phong kham')
            || nTenBV.includes('nha khoa')
            || nTenBV.includes('tiem chung')
            || (nLoaiBV.includes('phong kham') && !nTenBV.includes('benh vien'))
            || (nTuyenBV.includes('xa') && !nTenBV.includes('benh vien'));
        if (laCoSoChiNgoaiTru) {
            return {
                mode: 'NGOAI_TRU',
                capCuu: false,
                locked: true,
                reason: 'Khóa Ngoại trú: Cơ sở y tế đang chọn chỉ tiếp nhận khám ngoại trú (không có giường điều trị nội trú).'
            };
        }
    }

    if (!normQ) return { mode: 'NGOAI_TRU', capCuu: false, locked: false, reason: '' };

    // 2) Trường hợp phẫu thuật, sinh con, hồi sức, nhập viện -> Khóa cứng Nội trú
    const laPhauThuatHoacNhapVien = Boolean(benhObj?.la_phau_thuat)
        || /\b(phau thuat|mo|nhap vien|nam vien|hoi suc|icu|sinh con|sinh mo|de thuong|thay khop|dat stent|ket hop xuong|nep oc|ghep tang|cat ruot thua|phaco|noi tru)\b/.test(normQ);
    if (laPhauThuatHoacNhapVien) {
        return {
            mode: 'NOI_TRU',
            capCuu: false,
            locked: true,
            reason: 'Khóa Nội trú (trường hợp phẫu thuật, sinh con hoặc cần nhập viện điều trị).'
        };
    }

    // 3) Bệnh lý có thể khám ngoại trú hoặc nhập viện nội trú tùy mức độ nặng -> mở cả 2 lựa chọn
    const laBenhLinhHoat = /\b(gay xuong|sot xuat huyet|viem phoi|ung thu|suy than|chay than|tai bien|dot quy|nhoi mau|dau tim|tieu duong|tang huyet ap|huyet ap|xo gan|viem gan|hen suyen|dong kinh|tram cam|viem ruot thua|soi than|thoat vi)\b/.test(normQ);
    if (laBenhLinhHoat) {
        return { mode: null, capCuu: false, locked: false, reason: '' };
    }

    // 4) Khám kiểm tra thông thường, triệu chứng nhẹ, xét nghiệm, ngoại trú -> Khóa cứng Ngoại trú
    const laKhamNgoaiTru = (benhObj && benhObj.duoc_chi_tra === false)
        || /\b(kham tong quat|kham suc khoe|kiem tra|tai kham|lay thuoc|kham mat|kham rang|cao voi|nho rang|do mat|sieu am|xet nghiem|chup x quang|cam cum|viem hong|so mui|ho|dau chan|dau tay|dau lung|dau dau|dau vai|dau khop|dau da day|dau bung nhe|kham thai|tiem ngua|tiem chung|ngoai tru|kham thuong|tham my|nieng rang|can thi|vien thi|loan thi)\b/.test(normQ);
    if (laKhamNgoaiTru) {
        return {
            mode: 'NGOAI_TRU',
            capCuu: false,
            locked: true,
            reason: 'Khóa Ngoại trú (khám kiểm tra, chẩn đoán hoặc điều trị ngoại trú).'
        };
    }

    return { mode: null, capCuu: false, locked: false, reason: '' };
}

// Ánh xạ song song phân cấp mới (Luật 51/2024/QH15 từ 01/7/2025) và tuyến cũ ở phía client
function layNhanCapChuyenMon2025Client(bv = {}) {
    if (bv.capChuyenMon2025) return bv.capChuyenMon2025;
    const nTen = normalizeClient(bv.ten_benh_vien || '');
    const nTuyen = normalizeClient(bv.tuyen_kham || '');
    const nLoai = normalizeClient(bv.hinh_thuc_to_chuc || '');
    if (nTuyen.includes('ban dau') || nTuyen.includes('xa') || nTen.includes('tram y te') || (nLoai.includes('phong kham') && !nTen.includes('benh vien'))) {
        return 'Cấp Ban đầu';
    }
    if (nTuyen.includes('trung uong') || nTuyen.includes('tinh') || nTuyen.includes('thanh pho') || nTuyen.includes('chuyen sau')) {
        return 'Cấp Chuyên sâu (Tuyến Tỉnh/Trung ương cũ)';
    }
    return 'Cấp Cơ bản (Tuyến Quận/Huyện cũ)';
}

function capNhatUI3PillsCheDo() {
    const rNgoai = document.getElementById('muc1RadioNgoaiTru');
    const rNoi = document.getElementById('muc1RadioNoiTru');
    const cbCapCuu = document.getElementById('muc1CapCuu');
    const pNgoai = document.getElementById('muc1PillNgoaiTru');
    const pNoi = document.getElementById('muc1PillNoiTru');
    const pCapCuu = document.getElementById('muc1PillCapCuu');
    if (!pNgoai || !pNoi || !pCapCuu) return;

    const isCapCuu = Boolean(cbCapCuu?.checked);
    const isNoi = !isCapCuu && Boolean(rNoi?.checked);
    const isNgoai = !isCapCuu && !isNoi;
    const lockNgoai = !isCapCuu && Boolean(rNgoai?.disabled);
    const lockNoi = !isCapCuu && Boolean(rNoi?.disabled);

    pNgoai.disabled = lockNgoai;
    pNoi.disabled = lockNoi;
    pNgoai.title = lockNgoai ? (rNgoai?.title || 'Đã khóa cứng theo loại bệnh / cơ sở y tế') : '';
    pNoi.title = lockNoi ? (rNoi?.title || 'Đã khóa cứng theo loại bệnh / cơ sở y tế') : '';

    pNgoai.className = isNgoai
        ? 'px-3 py-1.5 rounded-lg font-bold bg-sky-700 text-white shadow-2xs transition-all'
        : (lockNgoai
            ? 'px-3 py-1.5 rounded-lg font-semibold text-slate-400 bg-slate-100 opacity-50 cursor-not-allowed transition-all'
            : 'px-3 py-1.5 rounded-lg font-semibold text-slate-800 hover:bg-white transition-all');
    pNoi.className = isNoi
        ? 'px-3 py-1.5 rounded-lg font-bold bg-sky-700 text-white shadow-2xs transition-all'
        : (lockNoi
            ? 'px-3 py-1.5 rounded-lg font-semibold text-slate-400 bg-slate-100 opacity-50 cursor-not-allowed transition-all'
            : 'px-3 py-1.5 rounded-lg font-semibold text-slate-800 hover:bg-white transition-all');
    pCapCuu.className = isCapCuu
        ? 'px-3 py-1.5 rounded-lg font-bold bg-rose-600 text-white shadow-2xs transition-all'
        : 'px-3 py-1.5 rounded-lg font-semibold text-rose-700 hover:bg-rose-50 transition-all';
}

function chonCheDoKhamPill(mode) {
    const rNgoai = document.getElementById('muc1RadioNgoaiTru');
    const rNoi = document.getElementById('muc1RadioNoiTru');
    const cbCapCuu = document.getElementById('muc1CapCuu');
    if (!rNgoai || !rNoi || !cbCapCuu) return;

    if (mode === 'CAP_CUU') {
        cbCapCuu.checked = !cbCapCuu.checked;
        if (cbCapCuu.checked) {
            rNoi.checked = true;
        } else {
            const query = document.getElementById('muc1Query')?.value.trim() || '';
            const maBenh = document.getElementById('muc1SelectBenh')?.value || '';
            const benhObj = maBenh ? (muc1BenhList.find(b => b.ma_benh === maBenh) || null) : (muc1LastKetQua[0]?.benh || null);
            const activeBv = muc1SelectedCustomBV || muc1BVList.find(b => b.ma_bv === muc1SelectedBV) || null;
            capNhatCheDoKhamThongMinh(query, benhObj, true, activeBv);
            onDoiCheDoMuc1();
            return;
        }
    } else if (mode === 'NOI_TRU') {
        if (rNoi.disabled) return;
        cbCapCuu.checked = false;
        rNoi.checked = true;
    } else {
        if (rNgoai.disabled) return;
        cbCapCuu.checked = false;
        rNgoai.checked = true;
    }
    capNhatUI3PillsCheDo();
    onDoiCheDoMuc1();
}

function chonQuickChipMuc1(text, mode = 'NGOAI_TRU', laCapCuu = false) {
    anGoiYCauHoiMuc1();
    const input = document.getElementById('muc1Query');
    if (input) input.value = text;
    const sel = document.getElementById('muc1SelectBenh');
    if (sel) sel.value = '';
    const rNgoai = document.getElementById('muc1RadioNgoaiTru');
    const rNoi = document.getElementById('muc1RadioNoiTru');
    const cbCapCuu = document.getElementById('muc1CapCuu');
    if (rNoi && rNgoai) {
        rNoi.checked = mode === 'NOI_TRU';
        rNgoai.checked = mode !== 'NOI_TRU';
    }
    if (cbCapCuu) cbCapCuu.checked = Boolean(laCapCuu);
    muc1SelectedCustomBV = null;
    capNhatCheDoKhamThongMinh(text, null, true, null);
    thucHienTraCuuMuc1();
}

function capNhatCheDoKhamThongMinh(queryText = '', benhObj = null, allowAutoSelect = false, selectedBvObj = null) {
    const rNgoai = document.getElementById('muc1RadioNgoaiTru');
    const rNoi = document.getElementById('muc1RadioNoiTru');
    const cbCapCuu = document.getElementById('muc1CapCuu');
    const noteEl = document.getElementById('muc1CheDoNote');
    if (!rNgoai || !rNoi) return 'NGOAI_TRU';

    const rule = phanTichCheDoKhamTheoBenh(queryText, benhObj, selectedBvObj);
    const isEmergencyActive = Boolean(cbCapCuu?.checked) || Boolean(rule.capCuu && allowAutoSelect);

    // Mở khóa trước khi xét lại quy tắc khóa cứng
    rNgoai.disabled = false;
    rNoi.disabled = false;
    rNgoai.title = '';
    rNoi.title = '';

    if (rule.capCuu && cbCapCuu && allowAutoSelect) {
        cbCapCuu.checked = true;
        rNoi.checked = true;
    } else if (rule.locked && rule.mode === 'NOI_TRU') {
        if (!isEmergencyActive) {
            if (cbCapCuu) cbCapCuu.checked = false;
            rNoi.checked = true;
            rNgoai.checked = false;
        }
        rNgoai.disabled = true;
        rNgoai.title = rule.reason || 'Khóa cứng chế độ Nội trú theo loại bệnh / cơ sở y tế.';
    } else if (rule.locked && rule.mode === 'NGOAI_TRU') {
        if (!isEmergencyActive) {
            if (cbCapCuu) cbCapCuu.checked = false;
            rNgoai.checked = true;
            rNoi.checked = false;
        }
        rNoi.disabled = true;
        rNoi.title = rule.reason || 'Khóa cứng chế độ Ngoại trú theo loại bệnh / cơ sở y tế.';
    } else if (allowAutoSelect && rule.mode && rule.mode !== 'CAP_CUU') {
        if (cbCapCuu) cbCapCuu.checked = false;
        rNoi.checked = rule.mode === 'NOI_TRU';
        rNgoai.checked = rule.mode !== 'NOI_TRU';
    }

    capNhatUI3PillsCheDo();

    if (noteEl) {
        if (cbCapCuu?.checked || rule.capCuu) {
            noteEl.innerText = 'Chế độ Cấp cứu (Điều 28 Luật BHYT): Tiếp nhận 24/7 tại mọi cơ sở y tế và hưởng 100% mức thẻ như đúng tuyến, không cần giấy chuyển viện.';
            noteEl.classList.remove('hidden');
        } else if (rule.reason) {
            noteEl.innerText = rule.reason;
            noteEl.classList.remove('hidden');
        } else {
            noteEl.innerText = '';
            noteEl.classList.add('hidden');
        }
    }

    return rNoi.checked ? 'NOI_TRU' : 'NGOAI_TRU';
}

const CAU_HOI_PHO_BIEN_MUC1 = [
    {
        nhom: 'Khám bệnh & Phẫu thuật phổ biến',
        items: [
            { cauHoi: 'Đau chân cần kiểm tra, chụp X-quang', moTa: 'Khám ngoại trú, chẩn đoán hình ảnh & thuốc BHYT', nhan: 'Ngoại trú' },
            { cauHoi: 'Tôi cần mổ mắt ở Quận 3', moTa: 'Phẫu thuật mắt bệnh lý (đục thủy tinh thể / Phaco)', nhan: 'Phẫu thuật' },
            { cauHoi: 'Gãy xương chân ở Quận 5', moTa: 'Chấn thương chỉnh hình, kết hợp xương & vật tư y tế', nhan: 'Nội trú' },
            { cauHoi: 'Mổ đứt dây chằng đầu gối ở Thủ Đức', moTa: 'Phẫu thuật nội trú & lưu ý nẹp vít ngoài danh mục', nhan: 'Phẫu thuật' },
            { cauHoi: 'Phẫu thuật viêm ruột thừa ở Quận Bình Thạnh', moTa: 'Điều trị nội trú theo Điều 21 & 22 Luật BHYT', nhan: 'Nội trú' },
            { cauHoi: 'Điều trị viêm loét dạ dày, nội soi ở Quận Gò Vấp', moTa: 'Khám, nội soi chẩn đoán và thuốc trong danh mục', nhan: 'Ngoại trú' }
        ]
    },
    {
        nhom: 'Thai sản, Cấp cứu & Bệnh hiểm nghèo',
        items: [
            { cauHoi: 'Khám thai định kỳ và sinh con có được BHYT trả không?', moTa: 'Phạm vi quyền lợi thai sản theo Điều 21 Luật BHYT', nhan: 'Điều 21' },
            { cauHoi: 'Nhập viện cấp cứu trái tuyến có được hưởng đúng tuyến không?', moTa: 'Tiếp nhận cấp cứu tại mọi cơ sở y tế (Điều 28)', nhan: 'Cấp cứu', capCuu: true },
            { cauHoi: 'Điều trị ung thư hoặc chạy thận nhân tạo lên thẳng tuyến trên', moTa: 'Bệnh hiếm/hiểm nghèo không cần giấy chuyển tuyến', nhan: 'Lên thẳng' },
            { cauHoi: 'Điều trị sốt xuất huyết nội trú', moTa: 'Chi phí giường bệnh, xét nghiệm & thuốc thiết yếu', nhan: 'Nội trú' }
        ]
    },
    {
        nhom: 'Trường hợp hay hỏi về Không chi trả (Điều 23)',
        items: [
            { cauHoi: 'Khám sức khỏe tổng quát định kỳ có được BHYT chi trả không?', moTa: 'Khám tổng quát không bệnh lý không thuộc phạm vi trả', nhan: 'Điều 23', loaiTru: true },
            { cauHoi: 'Phẫu thuật thẩm mỹ ở Quận 1', moTa: 'Dịch vụ thẩm mỹ theo yêu cầu không được Quỹ BHYT trả', nhan: 'Điều 23', loaiTru: true },
            { cauHoi: 'Mổ cận thị cho người trên 18 tuổi có được BHYT trả không?', moTa: 'Điều trị tật khúc xạ cho người đủ 18 tuổi trở lên', nhan: 'Điều 23', loaiTru: true }
        ]
    }
];

function moGoiYCauHoiMuc1() {
    // Đã đưa 6 tình huống thông dụng ra trực tiếp màn hình chính (Zero-Typing UX), không dùng dropdown ẩn
}

function anGoiYCauHoiMuc1() {
    document.getElementById('muc1GoiYDropdown')?.classList.add('hidden');
}

async function chonTinhHuongNhanhMuc1(queryText, mode = 'NGOAI_TRU', laCapCuu = false, maBenh = null) {
    dungDocKetQua();
    const input = document.getElementById('muc1Query');
    const sel = document.getElementById('muc1SelectBenh');
    if (sel) sel.value = maBenh || '';
    if (input) input.value = maBenh ? '' : (queryText || '');

    const rNgoai = document.getElementById('muc1RadioNgoaiTru');
    const rNoi = document.getElementById('muc1RadioNoiTru');
    const cbCapCuu = document.getElementById('muc1CapCuu');
    if (rNoi && rNgoai) {
        rNoi.checked = mode === 'NOI_TRU' || Boolean(laCapCuu);
        rNgoai.checked = !rNoi.checked;
    }
    if (cbCapCuu) cbCapCuu.checked = Boolean(laCapCuu);
    muc1SelectedCustomBV = null;
    capNhatUI3PillsCheDo();
    capNhatCheDoKhamThongMinh(queryText || '', maBenh ? (muc1BenhList.find(b => b.ma_benh === maBenh) || null) : null, true);
    await thucHienTraCuuMuc1();
    setTimeout(() => {
        document.getElementById('muc1BenhVienPanel')?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    }, 80);
}

function chonCauHoiPhoBienMuc1(text, laCapCuu = false) {
    chonTinhHuongNhanhMuc1(text, laCapCuu ? 'NOI_TRU' : 'NGOAI_TRU', laCapCuu, null);
}

// Phân tích ngữ cảnh hiển thị: chỉ hiện các mục quan trọng khi đúng ngữ cảnh người dùng hỏi
function phanTichNguCanhHienThiMuc1(queryText = '', itemObj = null) {
    const rawQ = String(queryText || itemObj?.cauHoiGoc || document.getElementById('muc1Query')?.value || '').trim();
    const normQ = normalizeClient(rawQ);
    const datDK = itemObj?.trangThai ? itemObj.trangThai === 'ĐẠT ĐIỀU KIỆN' : true;
    const isDieu23 = itemObj?.trangThai === 'KHÔNG CHI TRẢ' && itemObj?.benh?.duoc_chi_tra === false;

    // Khung giá áp dụng & phân biệt Công lập / Tư nhân CHỈ hiện khi người dùng hỏi về bệnh viện tư nhân / nhà nước / công lập / chênh lệch giá
    const hoiVeCongLapTuNhan = /\b(tu nhan|benh vien tu|bv tu|quoc te|nha nuoc|cong lap|benh vien cong|bv cong|khung gia|chenh lech|dich vu tu)\b/.test(normQ);

    // Chế độ Ngoại trú / Nội trú / Cấp cứu CHỈ hiện khi đúng ngữ cảnh có phụ thuộc chế độ khám
    const hoiVeCheDoKham = !isDieu23 && (
        Boolean(itemObj?.laCapCuu)
        || Boolean(itemObj?.benh?.la_phau_thuat)
        || /\b(ngoai tru|noi tru|nhap vien|nam vien|phau thuat|mo |sinh con|sinh mo|cap cuu|trai tuyen|tuyen tren|tuyen tinh|tuyen trung uong)\b/.test(normQ)
        || itemObj?.nhanTuyen === 'Trái tuyến'
    );

    // Mục Giấy chuyển viện CHỈ hiện khi đúng ngữ cảnh (trái tuyến, khác nơi ở, 62 bệnh hiếm, chuyển tuyến, cấp cứu)
    const hoiVeChuyenVien = !isDieu23 && (
        Boolean(itemObj?.checklistGiayTo?.canGiayChuyenVien)
        || Boolean(itemObj?.laBenhHiemNgheo)
        || Boolean(itemObj?.khamKhacDiaGioi)
        || /\b(trai tuyen|dung tuyen|chuyen vien|chuyen tuyen|thong tuyen|khac tinh|khac noi o|khac noi dang ky|tam tru|cong tac|sinh vien|62 benh|benh hiem|hiem ngheo|cap cuu|tuyen tren|cho ray|y duoc)\b/.test(normQ)
    );

    // Mục Giấy tờ cần mang CHỈ hiện khi hỏi thủ tục/giấy tờ/hoàn tiền/cấp cứu hoặc đi khám thuộc diện BHYT chi trả
    const hoiVeGiayTo = !isDieu23 && (
        /\b(giay to|thu tuc|mang theo|quen the|quen cccd|vneid|vssid|hoan tien|thanh toan truc tiep|het thuoc|cap cuu|chuyen vien|trai tuyen|gia han|doi the|doi noi dang ky)\b/.test(normQ)
        || (Boolean(itemObj?.benh) && datDK)
    );

    return {
        rawQ,
        normQ,
        isDieu23,
        hoiVeCongLapTuNhan,
        hoiVeCheDoKham,
        hoiVeChuyenVien,
        hoiVeGiayTo
    };
}

// Đã bỏ thanh trạng thái 4 ô theo yêu cầu gọn giao diện người dân
function capNhatBangTrangThaiMuc1() {}

// Không tự động tra cứu khi người dùng đang gõ chữ — chỉ nhận diện khóa chế độ Ngoại trú/Nội trú + cập nhật bảng trạng thái ngay lập tức
function onNhapTuKhoaMuc1() {
    const val = document.getElementById('muc1Query')?.value.trim() || '';
    const maBenh = document.getElementById('muc1SelectBenh')?.value || '';
    const benhObj = maBenh ? (muc1BenhList.find(b => b.ma_benh === maBenh) || null) : null;
    capNhatCheDoKhamThongMinh(val, benhObj, true, muc1SelectedCustomBV || null);
    capNhatBangTrangThaiMuc1(val || maBenh ? 'TYPING' : 'IDLE', { benhObj });
}

function onDoiCheDoMuc1() {
    capNhatBannerBenhVienDangChon();
    capNhatBangTrangThaiMuc1(muc1LastKetQua.length > 0 || muc1LastGiaiDapNhanh ? 'LOADING' : 'IDLE');
    // Chỉ tính lại nếu đã có kết quả tra cứu đang hiển thị; không tự tra cứu khi mới gõ chữ chưa bấm nút Tra cứu
    const daCoKetQua = Boolean(muc1LastKetQua.length > 0 || muc1LastGiaiDapNhanh);
    if (daCoKetQua) {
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
    // Cập nhật thẻ tóm tắt Bước 2 (hiển thị song song phân cấp mới Luật 51/2024 & tuyến cũ)
    const bv = muc1SelectedCustomBV || muc1BVList.find(x => x.ma_bv === muc1SelectedBV) || muc1BVList[0];
    const nameEl = document.getElementById('muc1SelectedBVName');
    const metaEl = document.getElementById('muc1SelectedBVMeta');
    const badgeEl = document.getElementById('muc1SelectedBVRouteBadge');
    if (!bv || !nameEl) return;

    const route = kiemTraDungTuyenNhanh(bv);
    const cap2025 = layNhanCapChuyenMon2025Client(bv);
    nameEl.innerHTML = `${escapeHTML(bv.ten_benh_vien)}`;
    metaEl.innerText = `${cap2025} • ${bv.khu_vuc || ''} • Cách ${bv.khoang_cach_km ?? 0} km`;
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
    anGoiYCauHoiMuc1();
    muc1LastGiaiDapNhanh = null;
    document.getElementById('muc1Query').value = '';
    const maBenh = document.getElementById('muc1SelectBenh').value;
    const benhObj = maBenh ? (muc1BenhList.find(b => b.ma_benh === maBenh) || null) : null;
    capNhatCheDoKhamThongMinh('', benhObj, true);
    capNhatBangTrangThaiMuc1(maBenh ? 'TYPING' : 'IDLE', { benhObj });
    if (!maBenh) {
        muc1LastKetQua = [];
        muc1LocationMode = null;
        document.getElementById('muc1KetQuaContainer')?.replaceChildren();
        capNhatBannerBenhVienDangChon();
        renderMuc1BenhVienPanel();
    }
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
    anGoiYCauHoiMuc1();
    const input = document.getElementById('muc1Query');
    if (input) input.value = text;
    const sel = document.getElementById('muc1SelectBenh');
    if (sel) sel.value = '';
    muc1SelectedCustomBV = null;
    capNhatCheDoKhamThongMinh(text, null);
    thucHienTraCuuMuc1();
}

// Danh sách cụm/dòng pháp lý cốt lõi cần tự động bôi vàng nổi bật trong mọi văn bản chính sách BHYT
const BANG_BOI_VANG_DONG_QUAN_TRONG_LUAT = [
    // LUAT_19_26 (Điều 16, 19, 26)
    /không bị gián đoạn mốc 5 năm liên tục/gi,
    /Tờ khai Mẫu TK1-TS kèm bản chụp CCCD\/Giấy khai sinh đối chiếu/gi,
    /thay đổi nơi đăng ký khám chữa bệnh ban đầu vào 15 ngày đầu của mỗi quý\s*\([^)]+\)\s*bằng Tờ khai Mẫu TK1-TS/gi,
    // LUAT_21 (Phạm vi chi trả Phẫu thuật & Thiết bị y tế)
    /thuộc danh mục do Bộ trưởng Bộ Y tế ban hành theo đúng mức hưởng ghi trên thẻ\s*\([^)]+\)/gi,
    /Phần chênh lệch vượt mức trần thanh toán\s*\(nếu có\)\s*của thiết bị y tế kỹ thuật cao/gi,
    /Thiết bị y tế thay thế ngoài danh mục theo Điều 23/gi,
    // LUAT_22 & LUAT_22_TRAI_TUYEN (Mức hưởng, 5 năm liên tục, 62 bệnh hiếm, Trái tuyến)
    /5 năm liên tục trở lên và (?:có số tiền|tổng số tiền) cùng chi trả[^.\n]*?được hưởng 100% chi phí trong phạm vi được hưởng(?:\s+cho phần còn lại của năm)?/gi,
    /được lên thẳng cơ sở cấp cơ bản hoặc cấp chuyên sâu mà không cần phiếu chuyển cơ sở KCB và hưởng 100% mức hưởng thẻ/gi,
    /Điều trị nội trú tại cơ sở cấp cơ bản:\s*hưởng 100% mức hưởng/gi,
    /Điều trị nội trú tại cơ sở cấp chuyên sâu:\s*hưởng 40% mức hưởng/gi,
    /Được hưởng trọn mức hưởng đúng quy định tại bất kỳ cơ sở KCB nào trên toàn quốc khi xuất trình thông tin thẻ BHYT trước khi kết thúc đợt điều trị/gi,
    /\b(?:100%|95%|80%)\s+chi phí\b/gi,
    // LUAT_23 (Không được hưởng BHYT)
    /Khám sức khỏe định kỳ,\s*xét nghiệm,\s*chẩn đoán thai không nhằm mục đích điều trị/gi,
    /Sử dụng dịch vụ thẩm mỹ;\s*điều trị lác và tật khúc xạ của mắt\s*\(trừ trẻ em dưới 18 tuổi theo quy định mới\)/gi,
    /chân tay giả,\s*mắt giả,\s*răng giả,\s*kính mắt,\s*máy trợ nghe,\s*phương tiện trợ giúp vận động/gi,
    // LUAT_28 (Thủ tục KCB & Cấp cứu)
    /thẻ giấy,\s*ứng dụng VssID hoặc thẻ BHYT tích hợp trên Căn cước\/VNeID/gi,
    /được tiếp nhận khám chữa bệnh tại bất kỳ cơ sở y tế nào và phải xuất trình thông tin thẻ BHYT cùng giấy tờ nhân thân trước khi kết thúc đợt điều trị để hưởng đầy đủ quyền lợi/gi,
    /Phiếu chuyển cơ sở KCB BHYT\s*\(bản giấy hoặc điện tử\)/gi,
    // LUAT_31 (Thanh toán trực tiếp & TT 22/2024)
    /Cấp cứu mất ý thức hoặc lỗi dữ liệu thẻ\s*\(không do lỗi người dân\)\s*nên chưa kịp xuất trình thẻ BHYT\/CCCD\/VNeID trước khi kết thúc đợt điều trị/gi,
    /Tự mua thuốc thuộc Danh mục thuốc hiếm hoặc thiết bị y tế loại C,\s*D theo chỉ định bác sĩ khi cơ sở y tế không có sẵn do đang đấu thầu\s*\(Thông tư 22\/2024\/TT-BYT\)/gi,
    /Hóa đơn tài chính hợp pháp có mộc đỏ,\s*Bảng kê chi phí,\s*Giấy ra viện và Đơn thuốc\/Phiếu chỉ định của bác sĩ/gi,
    // Cụm pháp lý tổng quát cho các văn bản mở rộng / AI / Admin bổ sung
    /Thẻ bảo hiểm y tế không được cho mượn hoặc chuyển nhượng cho người khác sử dụng/gi,
    /có giá trị sử dụng sau 30 ngày kể từ ngày đóng[^.;\n]*/gi,
    /không cần (?:giấy|phiếu) chuyển[^.;\n]*/gi,
    /không được (?:quỹ BHYT )?(?:thanh toán|chi trả|hưởng)[^.;\n]*/gi,
    /hưởng\s+(?:100%|95%|80%|40%)[^.;\n]*/gi
];

// Bảng ánh xạ bôi vàng CHÍNH XÁC theo đúng ngữ cảnh câu hỏi của người dùng (không bôi vàng tràn lan khoản không liên quan)
const BANG_BOI_VANG_THEO_NGU_CANH_CAU_HOI = [
    {
        matchQuery: /\b(tong quat|suc khoe dinh ky|kham suc khoe)\b/,
        patterns: [
            /Khám sức khỏe định kỳ,\s*xét nghiệm,\s*chẩn đoán thai không nhằm mục đích điều trị/gi,
            /KHÔNG thuộc phạm vi chi trả của Quỹ BHYT theo Điều 23 Luật BHYT[^.\n]*/gi
        ]
    },
    {
        matchQuery: /\b(tham my|lam dep|can thi|lasik|khuc xa|mo mat can)\b/,
        patterns: [
            /Sử dụng dịch vụ thẩm mỹ;\s*điều trị lác và tật khúc xạ của mắt\s*\(trừ trẻ em dưới 18 tuổi theo quy định mới\)/gi,
            /KHÔNG thuộc phạm vi chi trả của Quỹ BHYT theo Điều 23 Luật BHYT[^.\n]*/gi
        ]
    },
    {
        matchQuery: /\b(chan tay gia|mat gia|rang gia|kinh mat|may tro nghe|vat tu thay the)\b/,
        patterns: [
            /chân tay giả,\s*mắt giả,\s*răng giả,\s*kính mắt,\s*máy trợ nghe,\s*phương tiện trợ giúp vận động/gi,
            /Thiết bị y tế thay thế ngoài danh mục theo Điều 23[^.\n]*/gi
        ]
    },
    {
        matchQuery: /\b(cap cuu|bat tinh|mat y thuc|tai nan)\b/,
        patterns: [
            /Được hưởng trọn mức hưởng đúng quy định tại bất kỳ cơ sở KCB nào trên toàn quốc khi xuất trình thông tin thẻ BHYT trước khi kết thúc đợt điều trị/gi,
            /được tiếp nhận khám chữa bệnh tại bất kỳ cơ sở y tế nào và phải xuất trình thông tin thẻ BHYT cùng giấy tờ nhân thân trước khi kết thúc đợt điều trị để hưởng đầy đủ quyền lợi/gi,
            /Cấp cứu mất ý thức[^.\n]*/gi
        ]
    },
    {
        matchQuery: /\b(5 nam|nam lien tuc|mien cung chi tra|6 thang)\b/,
        patterns: [
            /5 năm liên tục trở lên và (?:có số tiền|tổng số tiền) cùng chi trả[^.\n]*?được hưởng 100% chi phí trong phạm vi được hưởng(?:\s+cho phần còn lại của năm)?/gi
        ]
    },
    {
        matchQuery: /\b(62 benh|benh hiem|hiem ngheo|ung thu|chay than|ghep tang)\b/,
        patterns: [
            /được lên thẳng cơ sở cấp cơ bản hoặc cấp chuyên sâu mà không cần phiếu chuyển cơ sở KCB và hưởng 100% mức hưởng thẻ/gi
        ]
    },
    {
        matchQuery: /\b(hoan tien|thanh toan truc tiep|het thuoc|mua thuoc ngoai|thong tu 22)\b/,
        patterns: [
            /Tự mua thuốc thuộc Danh mục thuốc hiếm hoặc thiết bị y tế loại C,\s*D theo chỉ định bác sĩ khi cơ sở y tế không có sẵn do đang đấu thầu\s*\(Thông tư 22\/2024\/TT-BYT\)/gi,
            /Hóa đơn tài chính hợp pháp có mộc đỏ,\s*Bảng kê chi phí,\s*Giấy ra viện và Đơn thuốc\/Phiếu chỉ định của bác sĩ/gi
        ]
    },
    {
        matchQuery: /\b(phau thuat|mo |vat tu|stent|nep vit|khop nhan tao)\b/,
        patterns: [
            /thuộc danh mục do Bộ trưởng Bộ Y tế ban hành theo đúng mức hưởng ghi trên thẻ\s*\([^)]+\)/gi,
            /Phần chênh lệch vượt mức trần thanh toán\s*\(nếu có\)\s*của thiết bị y tế kỹ thuật cao/gi
        ]
    },
    {
        matchQuery: /\b(gia han|doi the|doi noi dang ky|chuyen noi dang ky|15 ngay|tk1)\b/,
        patterns: [
            /không bị gián đoạn mốc 5 năm liên tục/gi,
            /thay đổi nơi đăng ký khám chữa bệnh ban đầu vào 15 ngày đầu của mỗi quý\s*\([^)]+\)\s*bằng Tờ khai Mẫu TK1-TS/gi
        ]
    },
    {
        matchQuery: /\b(dung chung|muon the|chuyen nhuong)\b/,
        patterns: [
            /Thẻ bảo hiểm y tế không được cho mượn hoặc chuyển nhượng cho người khác sử dụng/gi,
            /không được cho mượn[^.\n]*/gi
        ]
    },
    {
        matchQuery: /\b(30 ngay|moi mua|vua dang ky|hieu luc)\b/,
        patterns: [
            /có giá trị sử dụng sau 30 ngày kể từ ngày đóng[^.;\n]*/gi
        ]
    },
    {
        matchQuery: /\b(kham rang|dieu tri rang|kham mat|da day|noi soi|tai mui hong|da lieu|tim mach|huyet ap|tieu duong|kham thai|sinh con|x quang|sieu am|xet nghiem|dieu 21)\b/,
        patterns: [
            /khám bệnh,\s*chữa bệnh,\s*phục hồi chức năng,\s*khám thai định kỳ,\s*sinh con/gi,
            /thuộc danh mục do Bộ trưởng Bộ Y tế ban hành theo đúng mức hưởng ghi trên thẻ\s*\([^)]+\)/gi,
            /được Quỹ BHYT chi trả[^.\n]*/gi
        ]
    },
    {
        matchQuery: /\b(trai tuyen|khac noi|khac tinh|chuyen vien|thong tuyen|tuyen tren|cho ray|y duoc)\b/,
        patterns: [
            /Điều trị nội trú tại cơ sở cấp cơ bản:\s*hưởng 100% mức hưởng/gi,
            /Điều trị nội trú tại cơ sở cấp chuyên sâu:\s*hưởng 40% mức hưởng/gi,
            /không cần (?:giấy|phiếu) chuyển[^.;\n]*/gi
        ]
    }
];

function chonBoRegexBoiVangTheoNguCanh(contextQuery = '') {
    const normCtx = normalizeClient(contextQuery || '');
    if (!normCtx) return BANG_BOI_VANG_DONG_QUAN_TRONG_LUAT;

    const matchedPatterns = [];
    for (const rule of BANG_BOI_VANG_THEO_NGU_CANH_CAU_HOI) {
        if (rule.matchQuery.test(normCtx)) {
            matchedPatterns.push(...rule.patterns);
        }
    }
    return matchedPatterns.length > 0 ? matchedPatterns : BANG_BOI_VANG_DONG_QUAN_TRONG_LUAT;
}

function boiVangCacDongQuanTrong(lineText, explicitHighlight = '', allowFocusAttr = false, contextQuery = '') {
    const raw = String(lineText || '');
    if (!raw) return '';
    const ranges = [];

    const hi = String(explicitHighlight || '').trim();
    if (hi && hi.length >= 6 && hi.length < raw.length * 0.95) {
        const idx = raw.toLowerCase().indexOf(hi.toLowerCase());
        if (idx >= 0) {
            ranges.push([idx, idx + hi.length]);
        }
    }

    const activePatterns = contextQuery
        ? chonBoRegexBoiVangTheoNguCanh(contextQuery)
        : BANG_BOI_VANG_DONG_QUAN_TRONG_LUAT;

    for (const re of activePatterns) {
        re.lastIndex = 0;
        let m;
        while ((m = re.exec(raw)) !== null) {
            if (m[0] && m[0].length > 0) {
                ranges.push([m.index, m.index + m[0].length]);
            }
            if (!re.global) break;
        }
    }

    if (ranges.length === 0) return escapeHTML(raw);

    // Gộp các đoạn trùng/giao nhau để không bao giờ lồng thẻ <mark>
    ranges.sort((a, b) => a[0] - b[0] || b[1] - a[1]);
    const merged = [];
    for (const [s, e] of ranges) {
        if (!merged.length || s > merged[merged.length - 1][1]) {
            merged.push([s, e]);
        } else if (e > merged[merged.length - 1][1]) {
            merged[merged.length - 1][1] = e;
        }
    }

    let html = '';
    let cursor = 0;
    merged.forEach(([s, e], i) => {
        if (s > cursor) html += escapeHTML(raw.slice(cursor, s));
        const isFirstFocus = allowFocusAttr && i === 0;
        const focusAttr = isFirstFocus ? ' data-focus-mark="true"' : '';
        const markCls = `bg-yellow-200/95 text-black px-1 py-0.5 rounded font-semibold${isFirstFocus ? ' mark-auto-focus' : ''}`;
        html += `<mark${focusAttr} class="${markCls}">${escapeHTML(raw.slice(s, e))}</mark>`;
        cursor = e;
    });
    if (cursor < raw.length) html += escapeHTML(raw.slice(cursor));
    return html;
}

function boiVangDoanVanBan(fullText, doanBoiVang, isFocus = false, contextQuery = '') {
    const raw = String(fullText || '');
    const highlight = String(doanBoiVang || '').trim();
    if (highlight && raw.toLowerCase().includes(highlight.toLowerCase())) {
        return boiVangCacDongQuanTrong(raw, highlight, isFocus, contextQuery);
    }
    return boiVangCacDongQuanTrong(raw, '', isFocus, contextQuery);
}

function renderNoiDungVanBanCoCauTruc(rawText, doanBoiVang = '', isFocus = false, contextQuery = '') {
    const text = String(rawText || '').trim();
    if (!text) return '';

    const hiTrim = String(doanBoiVang || '').trim();
    const dungExplicit = hiTrim && hiTrim !== text && hiTrim.length < text.length * 0.85 ? hiTrim : '';
    let focusedUsed = false;

    const apDungHighlightDong = (lineText) => {
        const result = boiVangCacDongQuanTrong(lineText, dungExplicit, isFocus && !focusedUsed, contextQuery);
        if (isFocus && !focusedUsed && result.includes('data-focus-mark="true"')) {
            focusedUsed = true;
        }
        return result;
    };

    const lines = text.split(/\r?\n/).map(l => l.trim()).filter(Boolean);
    let insideNumberedClause = false;

    return `<div class="space-y-2 text-[16px] text-black">${lines.map((line) => {
        // Lưu ý quan trọng cuối văn bản -> Chữ màu đỏ, "* Lưu ý:" bôi đỏ đậm và to hơn một chút
        const mLuuY = line.match(/^\*?\s*(Lưu ý(?:\s+[^:\n]{0,45})?:)\s*(.+)$/i);
        if (mLuuY) {
            insideNumberedClause = false;
            return `<div class="mt-3 px-4 py-3 rounded-lg bg-red-50/80 border-l-4 border-red-600 text-[15.5px] leading-7 text-red-700 font-medium text-left"><strong class="font-extrabold text-red-700 text-[18px]">* ${escapeHTML(mLuuY[1])}</strong> ${escapeHTML(mLuuY[2])}</div>`;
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

// Đã bỏ banner ngoài giờ hành chính theo yêu cầu tối giản giao diện người dân
function capNhatBannerNgoaiGioHanhChinhVN() {}

function capNhatDongHoVietNam(serverGioVN = '') {
    const el = document.getElementById('muc1ClockVN');
    if (el) {
        if (serverGioVN) {
            el.innerText = `🕐 Giờ VN: ${serverGioVN}`;
        } else {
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
    }
    capNhatBannerNgoaiGioHanhChinhVN();
}

function renderChecklistGiayToHTML(bvItem) {
    const cl = bvItem?.checklistGiayTo;
    if (!cl) return '';
    const isKhongCan = !cl.canGiayChuyenVien;
    const isDieu23 = bvItem?.trangThai === 'KHÔNG CHI TRẢ' && !bvItem?.benh?.duoc_chi_tra;
    const badgeCls = isDieu23
        ? 'bg-rose-50 text-rose-800 border-rose-200'
        : (isKhongCan
            ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
            : 'bg-amber-50 text-amber-900 border-amber-300');

    return `
        <div class="p-3 rounded-xl bg-sky-50/70 border border-sky-200 space-y-1.5 text-xs text-slate-800">
            <div class="flex flex-wrap justify-between items-center gap-2">
                <span class="font-bold text-sky-950">📋 Checklist giấy tờ cần mang</span>
                <span class="px-2.5 py-0.5 rounded-full text-[11px] font-bold border ${badgeCls}">
                    ${isDieu23 ? '✕ ' : (isKhongCan ? '✓ ' : '⚠️ ')}${escapeHTML(cl.nhanGiayChuyenVien)}
                </span>
            </div>
            <ul class="space-y-1 text-[11px] text-slate-700 list-disc ml-4">
                ${(cl.giayToCanMang || []).map(g => `<li>${escapeHTML(g)}</li>`).join('')}
            </ul>
        </div>
    `;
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

let muc1OwnershipFilter = 'ALL'; // 'ALL' | 'CONG_LAP' | 'TU_NHAN'
let muc1HospitalPromptState = 'ASK'; // 'ASK' | 'SHOW_OPTIONS' | 'DISMISSED'
let muc1LastDetectedDistrict = '';
let muc1LastDanhGiaAI = null;
let muc1LastTongUocTinh = null;
let muc1CollapsedLuotSet = new Set();
let muc1LichSuTraCuu = [];

// Đã bỏ ô Tag % chính xác ngữ cảnh ở phía người dân để giao diện gọn rõ, dễ hiểu
function renderTagDoChinhXacAIHTML() {
    return '';
}

async function taiLichSuTraCuuMuc1() {
    const listEl = document.getElementById('muc1LichSuTraCuuList');
    const countEl = document.getElementById('muc1LichSuCount');
    if (!listEl) return;
    try {
        const cccd = currentUser?.ma_lien_ket || '';
        const res = await fetch(`/api/muc1/lich-su-tra-cuu?maDinhDanh=${encodeURIComponent(cccd)}&limit=12`);
        const data = await res.json();
        muc1LichSuTraCuu = Array.isArray(data.lichSu) ? data.lichSu : [];
        if (countEl) countEl.innerText = `${muc1LichSuTraCuu.length} lượt gần nhất`;
        renderLichSuTraCuuMuc1();
    } catch {
        listEl.innerHTML = '<div class="text-xs text-slate-500 py-2">Không thể tải lịch sử tra cứu lúc này.</div>';
    }
}

function renderLichSuTraCuuMuc1() {
    const listEl = document.getElementById('muc1LichSuTraCuuList');
    if (!listEl) return;
    if (!muc1LichSuTraCuu.length) {
        listEl.innerHTML = '<div class="text-xs text-slate-500 py-2">Chưa có lịch sử tra cứu nào. Hãy nhập câu hỏi hoặc chọn 1 trong 6 tình huống phía trên để bắt đầu.</div>';
        return;
    }
    listEl.innerHTML = muc1LichSuTraCuu.map((item, idx) => {
        const tg = item.thoi_gian_tra_cuu
            ? new Date(item.thoi_gian_tra_cuu).toLocaleString('vi-VN', { hour: '2-digit', minute: '2-digit', day: '2-digit', month: '2-digit' })
            : '';
        const tagHtml = renderTagDoChinhXacAIHTML({
            doChinhXacNguCanh: item.do_chinh_xac_ngu_canh,
            thieuDuLieu: item.thieu_du_lieu,
            daBoSung: item.da_bo_sung,
            nguonDanhGia: item.nguon_danh_gia,
            lyDoPhanTichAI: item.ly_do_phan_tich_ai
        }, true);
        const isHybridAnswer = item.nguon_danh_gia === 'HYBRID_CSDL_AI';
        const isGeminiAnswer = ['GIAI_PHAP_3_AI', 'POLICY_QA_AI', 'DISEASE_AI_NGAM'].includes(item.loai_y_dinh);
        const sourceBadgeHtml = isHybridAnswer
            ? '<span class="px-1.5 py-0.5 rounded bg-violet-50 text-violet-900 border border-violet-300 text-[10px] font-bold">🔀 CSDL + GEMINI AI</span>'
            : (isGeminiAnswer
                ? '<span class="px-1.5 py-0.5 rounded bg-indigo-50 text-indigo-800 border border-indigo-200 text-[10px] font-bold">✨ GEMINI AI</span>'
                : '<span class="px-1.5 py-0.5 rounded bg-emerald-50 text-emerald-900 border border-emerald-300 text-[10px] font-bold">🗄️ CSDL</span>');
        return `
            <div class="py-2.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <div class="min-w-0 space-y-1">
                    <div class="flex flex-wrap items-center gap-1.5">
                        <span class="font-bold text-xs text-slate-950">${escapeHTML(item.cau_hoi_tra_cuu)}</span>
                        ${tagHtml}
                        ${sourceBadgeHtml}
                    </div>
                    <div class="text-[11px] text-slate-600 line-clamp-1">
                        ${escapeHTML(item.ket_qua_tom_tat || '')}${item.dieu_luat_ap_dung ? ` • ${escapeHTML(item.dieu_luat_ap_dung)}` : ''}${tg ? ` • ${escapeHTML(tg)}` : ''}
                    </div>
                </div>
                <button type="button" onclick="traCuuLaiTuLichSu(${idx})"
                    class="bg-sky-50 hover:bg-sky-100 text-sky-900 border border-sky-200 font-bold px-3 py-1.5 rounded-lg text-[11px] shrink-0 self-start sm:self-center">
                    Tra cứu lại &rarr;
                </button>
            </div>
        `;
    }).join('');
}

function traCuuLaiTuLichSu(idx) {
    const item = muc1LichSuTraCuu[idx];
    if (!item?.cau_hoi_tra_cuu) return;
    const inp = document.getElementById('muc1Query');
    const sel = document.getElementById('muc1SelectBenh');
    if (sel) sel.value = '';
    if (inp) inp.value = item.cau_hoi_tra_cuu;
    muc1SelectedCustomBV = null;
    thucHienTraCuuMuc1();
    document.getElementById('muc1Query')?.scrollIntoView({ behavior: 'smooth', block: 'center' });
}

function dongYXemChinhSachBenhVien() {
    muc1HospitalPromptState = 'SHOW_OPTIONS';
    renderMuc1BenhVienPanel(0);
}

function quayLaiHoiYesNoMuc1() {
    muc1HospitalPromptState = 'ASK';
    muc1LocationMode = null;
    muc1BenhVienErrorMsg = '';
    muc1BenhVienLoadingMsg = '';
    renderMuc1BenhVienPanel(0);
}

function tatKetQuaTraCuuMuc1() {
    dungDocKetQua();
    muc1LastKetQua = [];
    muc1LastGiaiDapNhanh = null;
    muc1LastDanhGiaAI = null;
    muc1LastTongUocTinh = null;
    muc1CollapsedLuotSet = new Set();
    muc1LocationMode = null;
    muc1HospitalPromptState = 'ASK';
    muc1BenhVienErrorMsg = '';
    muc1BenhVienLoadingMsg = '';
    muc1SelectedCustomBV = null;
    muc1PreviewedHospitals = new Set();

    const cbCapCuu = document.getElementById('muc1CapCuu');
    if (cbCapCuu) cbCapCuu.checked = false;
    const rNgoai = document.getElementById('muc1RadioNgoaiTru');
    const rNoi = document.getElementById('muc1RadioNoiTru');
    if (rNgoai && rNoi) {
        rNgoai.disabled = false;
        rNoi.disabled = false;
        rNgoai.title = '';
        rNoi.title = '';
        rNgoai.checked = true;
        rNoi.checked = false;
    }
    capNhatUI3PillsCheDo();
    document.getElementById('muc1CheDoNote')?.classList.add('hidden');
    document.getElementById('muc1KetQuaContainer')?.replaceChildren();
    renderMuc1BenhVienPanel();
    capNhatBangTrangThaiMuc1('IDLE');
}

function moPopupXacNhanTatChinhSachBV() {
    openModal('modalConfirmTatChinhSachBV');
}

function xacNhanTatChinhSachBV(dongYTat) {
    closeModal('modalConfirmTatChinhSachBV');
    if (dongYTat) {
        muc1HospitalPromptState = 'DISMISSED';
        muc1LocationMode = null;
        renderMuc1BenhVienPanel(0);
    }
    // Nếu chọn Không (No) -> giữ nguyên dòng câu hỏi Yes/No như cũ
}

function chonXemBenhVienTheoCauHoiMuc1() {
    muc1LocationMode = 'EXPLICIT';
    muc1BenhVienErrorMsg = '';
    renderMuc1BenhVienPanel(0);
}

function renderHopHoiXemBenhVienVaChinhSachHTML(khongDungHoSoCaNhan, subDK, errHtml = '') {
    if (muc1HospitalPromptState === 'DISMISSED') {
        return `
            <div class="px-3.5 py-2 rounded-xl bg-slate-50 border border-slate-200 flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-600">
                <span>🏥 Đã thu gọn phần tìm bệnh viện &amp; bản đồ bên dưới.</span>
                <button type="button" onclick="quayLaiHoiYesNoMuc1()"
                    class="font-bold text-sky-800 hover:underline">
                    Mở lại tùy chọn Có / Không &rarr;
                </button>
            </div>
        `;
    }

    if (muc1HospitalPromptState === 'SHOW_OPTIONS') {
        const hasDetectedArea = Boolean(muc1LastDetectedDistrict && muc1LastKetQua.length > 0);
        return `
            <div class="p-3.5 rounded-2xl bg-slate-50 border border-slate-200 space-y-2">
                <div class="flex flex-wrap items-center justify-between gap-2">
                    <div class="text-xs font-bold text-slate-900">
                        🏥 Chọn khu vực để xem danh sách bệnh viện (Công lập &amp; Tư nhân) &amp; chính sách chi trả ước tính:
                    </div>
                    <div class="flex flex-wrap items-center gap-2">
                        <button type="button" onclick="quayLaiHoiYesNoMuc1()"
                            class="px-2.5 py-0.5 rounded-lg text-[11px] font-bold text-slate-700 bg-white hover:bg-slate-100 border border-slate-300 transition-colors">
                            &larr; Quay lại
                        </button>
                        <button type="button" onclick="moPopupBanDoBV(79)"
                            class="text-[11px] font-bold text-sky-800 hover:underline">
                            🗺️ Chọn Quận trên Bản đồ &rarr;
                        </button>
                        <button type="button" onclick="moPopupXacNhanTatChinhSachBV()"
                            class="text-[11px] font-semibold text-slate-500 hover:text-rose-700">
                            ✕ Tắt
                        </button>
                    </div>
                </div>
                ${errHtml}
                ${hasDetectedArea ? `
                    <button type="button" onclick="chonXemBenhVienTheoCauHoiMuc1()"
                        class="w-full text-left p-2.5 rounded-xl border-2 border-sky-300 bg-sky-50/70 hover:bg-sky-50 hover:border-sky-600 transition-all flex items-center justify-between gap-2">
                        <div class="min-w-0">
                            <div class="text-xs font-bold text-sky-950">🏥 Xem danh sách bệnh viện tại ${escapeHTML(muc1LastDetectedDistrict)} (theo câu hỏi)</div>
                            <div class="text-[11px] text-sky-800 truncate mt-0.5">Hiển thị các bệnh viện Công lập &amp; Tư nhân tại khu vực bạn vừa nêu</div>
                        </div>
                        <span class="text-[11px] font-bold text-sky-800 shrink-0">Xem ngay &rarr;</span>
                    </button>
                ` : ''}
                <button type="button" onclick="chonViTriCuaToiMuc1()"
                    class="w-full text-left p-2.5 rounded-xl border border-slate-300 bg-white hover:bg-sky-50 hover:border-sky-600 transition-all flex items-center justify-between gap-2">
                    <div class="min-w-0">
                        <div class="text-xs font-bold text-slate-950">📍 Chọn vị trí hiện tại của tôi</div>
                        <div class="text-[11px] text-slate-600 truncate mt-0.5">Định vị GPS và xếp bệnh viện Công lập / Tư nhân gần nhất</div>
                    </div>
                    <span class="text-[11px] font-bold text-sky-700 shrink-0">Định vị &rarr;</span>
                </button>
                ${khongDungHoSoCaNhan ? `
                    <button type="button" onclick="moPopupBanDoBV(79)"
                        class="w-full text-left p-2.5 rounded-xl border border-slate-300 bg-white hover:bg-sky-50 hover:border-sky-600 transition-all flex items-center justify-between gap-2">
                        <div class="min-w-0">
                            <div class="text-xs font-bold text-slate-950">🗺️ Chọn Quận / Bệnh viện cần khám trên Bản đồ TP.HCM</div>
                            <div class="text-[11px] text-slate-600 truncate mt-0.5">Tra cứu theo khu vực thực tế của người được hỏi (không lấy theo quận ĐK tài khoản)</div>
                        </div>
                        <span class="text-[11px] font-bold text-sky-700 shrink-0">Mở bản đồ &rarr;</span>
                    </button>
                ` : `
                    <button type="button" onclick="chonViTriTheoBHYTMuc1()"
                        class="w-full text-left p-2.5 rounded-xl border border-slate-300 bg-white hover:bg-sky-50 hover:border-sky-600 transition-all flex items-center justify-between gap-2">
                        <div class="min-w-0">
                            <div class="text-xs font-bold text-slate-950">🏥 Chọn vị trí đăng ký BHYT ban đầu</div>
                            <div class="text-[11px] text-slate-600 truncate mt-0.5">${escapeHTML(subDK)}</div>
                        </div>
                        <span class="text-[11px] font-bold text-sky-700 shrink-0">Xem danh sách &rarr;</span>
                    </button>
                `}
            </div>
        `;
    }

    // Mặc định ('ASK'): Dòng câu hỏi Yes / No dưới danh sách chính sách
    return `
        <div class="p-3.5 rounded-2xl bg-sky-50/75 border border-sky-200 space-y-2">
            ${errHtml}
            <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
                <div class="text-xs font-bold text-slate-950 leading-relaxed">
                    🏥 Bạn có muốn xem bệnh viện đó ở đâu và chính sách chi trả ước tính của bệnh viện đó không?
                </div>
                <div class="flex items-center gap-2 shrink-0">
                    <button type="button" onclick="dongYXemChinhSachBenhVien()"
                        class="bg-sky-700 hover:bg-sky-800 text-white font-bold px-4 py-2 rounded-xl text-xs shadow-2xs transition-colors">
                        ✓ Có (Yes)
                    </button>
                    <button type="button" onclick="moPopupXacNhanTatChinhSachBV()"
                        class="bg-white hover:bg-rose-50 text-rose-800 border border-rose-300 font-bold px-4 py-2 rounded-xl text-xs transition-colors">
                        ✕ Không (No)
                    </button>
                </div>
            </div>
        </div>
    `;
}

function locBenhVienTheoLoaiHinh(filterKey = 'ALL', diseaseIdx = 0) {
    muc1OwnershipFilter = filterKey;
    renderMuc1BenhVienPanel(diseaseIdx);
}

function renderDanhSachBenhVienXepHangHTML(item, diseaseIdx) {
    const fullList = Array.isArray(item.danhSachBenhVienXepHang) && item.danhSachBenhVienXepHang.length > 0
        ? item.danhSachBenhVienXepHang
        : [item];
    const isSingleSelected = muc1LocationMode === 'MAP_SINGLE';
    const targetIdx = Math.max(0, fullList.findIndex(x => x.laBenhVienDangHoi));
    const baseListWithIdx = isSingleSelected
        ? [{ bvItem: fullList[targetIdx] || fullList[0], origIdx: targetIdx }]
        : fullList.map((bvItem, origIdx) => ({ bvItem, origIdx }));

    const isPrivateItem = (bvItem) => Boolean(bvItem.laTuNhan) || Number(bvItem.chenhLechDichVu) > 0 || /tư nhân|quốc tế/i.test(bvItem.nhanHangCoSo || '');
    const countAll = baseListWithIdx.length;
    const countPublic = baseListWithIdx.filter(x => !isPrivateItem(x.bvItem)).length;
    const countPrivate = baseListWithIdx.filter(x => isPrivateItem(x.bvItem)).length;

    const listWithIdx = isSingleSelected
        ? baseListWithIdx
        : baseListWithIdx.filter(x => {
            if (muc1OwnershipFilter === 'CONG_LAP') return !isPrivateItem(x.bvItem);
            if (muc1OwnershipFilter === 'TU_NHAN') return isPrivateItem(x.bvItem);
            return true;
        });

    const list = listWithIdx.map(x => x.bvItem);
    const khuVuc = item.khuVucApDung || item.benhVien?.khu_vuc || 'Khu vực đang chọn';
    const datDK = item.trangThai === 'ĐẠT ĐIỀU KIỆN';

    const hasRealGoogleRatings = list.some(x => Number.isFinite(Number(x?.benhVien?.diem_google_maps)) && Number(x.benhVien.diem_google_maps) > 0);
    const hasSoYTeQuality = list.some(x => (Number.isFinite(Number(x?.benhVien?.diem_so_y_te)) && Number(x.benhVien.diem_so_y_te) > 0) || Boolean(x?.benhVien?.chung_nhan_chat_luong));

    const filterTabsHtml = (!isSingleSelected && countAll > 1) ? `
        <div class="flex flex-wrap items-center justify-between gap-2 bg-slate-50 px-2.5 py-2 rounded-xl border border-slate-200 text-[11px]">
            <div class="flex flex-wrap items-center gap-1.5">
                <button type="button" onclick="locBenhVienTheoLoaiHinh('ALL', ${diseaseIdx})"
                    class="px-2.5 py-1 rounded-full font-bold border transition-colors ${muc1OwnershipFilter === 'ALL' ? 'bg-slate-900 text-white border-slate-900' : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-100'}">
                    Tất cả (${countAll})
                </button>
                <button type="button" onclick="locBenhVienTheoLoaiHinh('CONG_LAP', ${diseaseIdx})"
                    class="px-2.5 py-1 rounded-full font-bold border transition-colors ${muc1OwnershipFilter === 'CONG_LAP' ? 'bg-sky-700 text-white border-sky-700' : 'bg-white text-sky-900 border-sky-200 hover:bg-sky-50'}">
                    🏛️ Nhà nước / Công lập (${countPublic})
                </button>
                <button type="button" onclick="locBenhVienTheoLoaiHinh('TU_NHAN', ${diseaseIdx})"
                    class="px-2.5 py-1 rounded-full font-bold border transition-colors ${muc1OwnershipFilter === 'TU_NHAN' ? 'bg-violet-700 text-white border-violet-700' : 'bg-white text-violet-900 border-violet-200 hover:bg-violet-50'}">
                    🏢 Tư nhân / Quốc tế (${countPrivate})
                </button>
            </div>
            <button type="button" onclick="moPopupBanDoBV(79)"
                class="bg-white hover:bg-sky-50 text-sky-900 border border-sky-300 font-bold px-2.5 py-1 rounded-lg text-[11px] shrink-0">
                🗺️ Mở bản đồ Map
            </button>
        </div>
    ` : '';

    return `
        <div class="space-y-2">
            <div class="flex flex-wrap justify-between items-center gap-1.5 text-xs">
                <span class="font-bold text-slate-950">
                    ${isSingleSelected
                        ? '🏥 Cơ sở y tế đang tra cứu (Phân cấp & Ước tính chi phí)'
                        : (muc1LocationMode === 'MY_GPS' && muc1UserAddressText
                            ? `📍 Danh sách bệnh viện gần ${escapeHTML(muc1UserAddressText)} (${list.length}/${countAll} cơ sở)`
                            : `🏥 Toàn bộ bệnh viện tại ${escapeHTML(khuVuc)} (${list.length}/${countAll} cơ sở — Phân cấp Công lập & Tư nhân)`)}
                </span>
                ${isSingleSelected ? '' : `
                    <span class="text-[11px] text-slate-500">
                        ${hasSoYTeQuality
                            ? 'Ưu tiên đúng tuyến • Chất lượng Sở Y tế & chi phí tối ưu'
                            : (hasRealGoogleRatings
                                ? 'Ưu tiên đúng tuyến • Đánh giá Google Maps & gần nhất'
                                : 'Ưu tiên đúng tuyến & chi phí tối ưu')}
                    </span>
                `}
            </div>
            ${filterTabsHtml}
            <div class="space-y-2 ${isSingleSelected ? '' : 'max-h-[460px] overflow-y-auto pr-1'}">
                ${listWithIdx.length === 0 ? `<div class="p-4 text-center text-xs text-slate-500 bg-slate-50 rounded-xl border border-slate-200">Không có cơ sở thuộc nhóm này tại ${escapeHTML(khuVuc)}. Hãy chọn tab "Tất cả".</div>` : listWithIdx.map(({ bvItem, origIdx: bvIdx }) => {
                    const bv = bvItem.benhVien || {};
                    const isTarget = Boolean(bvItem.laBenhVienDangHoi);
                    const isBest = (bvIdx === 0 && datDK) || isTarget;
                    const dungTuyen = bvItem.nhanTuyen === 'Đúng tuyến';
                    const isPrivate = isPrivateItem(bvItem);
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
                    const hangLabel = bvItem.nhanHangCoSo || (isPrivate ? 'BV Tư nhân' : 'Nhà nước • Công lập');
                    const chenhLech = Number(bvItem.chenhLechDichVu) || 0;

                    return `
                        <div id="muc1-bv-row-${diseaseIdx}-${bvIdx}" class="p-3 rounded-xl border transition-all flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 ${
                            isBest
                                ? 'border-sky-600 bg-sky-50/40 shadow-2xs'
                                : 'border-slate-200 bg-white hover:border-slate-400'
                        }">
                            <div class="space-y-1 flex-1 min-w-0">
                                <div class="flex flex-wrap items-center gap-1.5">
                                    <span class="px-2 py-0.5 rounded-full text-[10px] font-bold ${
                                        isBest
                                            ? 'bg-sky-800 text-white'
                                            : 'bg-slate-100 text-slate-700'
                                    }">
                                        ${rankLabel}
                                    </span>
                                    <span class="font-bold text-xs text-slate-950">${escapeHTML(bv.ten_benh_vien)}</span>
                                    ${renderBadgeTrangThaiHoatDong(bv.trang_thai_hoat_dong)}
                                    ${daXem ? '<span class="px-1.5 py-0.5 rounded bg-emerald-100 text-emerald-800 text-[10px] font-bold border border-emerald-300">✓ Đã xem chính sách</span>' : ''}
                                </div>
                                <div class="flex flex-wrap items-center gap-1.5 text-[11px] text-slate-600">
                                    <span class="px-2 py-0.5 rounded-md font-bold text-[10px] border ${isPrivate ? 'bg-violet-50 text-violet-900 border-violet-300' : 'bg-sky-50 text-sky-900 border-sky-200'}">
                                        ${isPrivate ? '🏢 ' : '🏛️ '}${escapeHTML(hangLabel)}
                                    </span>
                                    <span class="px-1.5 py-0.5 rounded bg-slate-100 text-slate-800 border border-slate-200 font-medium text-[10px]">
                                        ${escapeHTML(bvItem.capChuyenMon2025 || layNhanCapChuyenMon2025Client(bv))}
                                    </span>
                                    <span class="px-1.5 py-0.5 rounded font-bold text-[10px] border ${dungTuyen ? 'bg-emerald-50 text-emerald-800 border-emerald-200' : 'bg-amber-50 text-amber-900 border-amber-300'}">
                                        ${escapeHTML(bvItem.nhanTuyen)} • BHYT ${bvItem.tyLeBHYT}%
                                    </span>
                                    ${hasSoYTe
                                        ? `<span class="px-1.5 py-0.5 rounded bg-amber-50 text-amber-900 border border-amber-200 font-bold text-[10px]" title="${escapeHTML(sytTitle)}">★ ${sytScore}/5 Sở Y tế</span>`
                                        : ''}
                                    ${hasRating ? `<span class="font-bold text-amber-600 text-[10px]" title="Đánh giá trực tiếp từ Google Maps">★ ${gmapsScore}${reviewCount}</span>` : ''}
                                    ${bv.toa_do_chinh_xac !== false && bv.khoang_cach_km !== undefined ? `<span class="text-[11px] font-semibold text-slate-700">• ${bv.khoang_cach_km} km</span>` : ''}
                                </div>
                                <!-- Dòng ước tính chi phí tách bạch Công lập vs Tư nhân -->
                                <div class="flex flex-wrap items-center gap-x-3 gap-y-0.5 text-[11px] pt-0.5">
                                    <span class="text-emerald-800 font-bold">Quỹ BHYT trả: ${formatVND(bvItem.tienBHYTTra)}</span>
                                    <span class="text-slate-950 font-bold">Tự trả: <span class="text-rose-800">${formatVND(bvItem.tienDanTuTra)}</span></span>
                                    ${chenhLech > 0
                                        ? `<span class="text-violet-800 font-semibold">(gồm chênh lệch tư nhân ~${formatVND(chenhLech)})</span>`
                                        : `<span class="text-slate-500">(khung giá Nhà nước, không chênh lệch tư nhân)</span>`}
                                </div>
                                ${bvItem.goiYPhuongAnTraiTuyen ? `
                                    <div class="mt-1 px-2.5 py-1.5 rounded-lg bg-amber-50 border border-amber-300 text-[11px] text-amber-950 leading-snug">
                                        👉 <strong class="font-extrabold text-slate-950">Hoặc xin Giấy chuyển tuyến từ ${escapeHTML(bvItem.goiYPhuongAnTraiTuyen.noiDkBanDau)}</strong>
                                        để nâng mức hưởng từ <strong>${bvItem.tyLeBHYT}%</strong> lên đủ <strong class="text-emerald-800">${bvItem.mucHuongThe}%</strong>
                                        ${Number(bvItem.tietKiemNeuXinGiayChuyen) > 0 ? `<span class="text-emerald-900 font-bold"> (tiết kiệm thêm ~${formatVND(bvItem.tietKiemNeuXinGiayChuyen)})</span>` : ''}.
                                    </div>
                                ` : ''}
                                ${bv.dia_chi ? `<div class="text-[10px] text-slate-500 truncate">${escapeHTML(bv.dia_chi)}</div>` : ''}
                            </div>

                            <div class="flex sm:flex-col items-center sm:items-end gap-1.5 shrink-0">
                                <button type="button" onclick="moPopupPreviewChinhSach(${diseaseIdx}, ${bvIdx})"
                                    class="bg-sky-700 hover:bg-sky-800 text-white font-bold px-3 py-1.5 rounded-lg text-[11px] whitespace-nowrap w-full sm:w-auto">
                                    📄 Xem chính sách chi trả
                                </button>
                                <a href="${escapeHTML(gmapsUrl)}" target="_blank" rel="noopener noreferrer"
                                    title="Mở trang Google Maps xem hình ảnh & chỉ đường tới cơ sở y tế này"
                                    class="bg-white hover:bg-slate-100 text-slate-900 border border-slate-300 font-semibold px-3 py-1 rounded-lg text-[11px] whitespace-nowrap text-center w-full sm:w-auto">
                                    📍 Xem Google Maps
                                </a>
                            </div>
                        </div>
                    `;
                }).join('')}
            </div>
        </div>
    `;
}

let muc1LastGiaiDapNhanh = null;
let ttsSpeakingKey = '';

function kiemTraTrangThaiGioKhamVN() {
    try {
        const now = new Date();
        const parts = new Intl.DateTimeFormat('en-GB', {
            timeZone: 'Asia/Ho_Chi_Minh',
            weekday: 'short',
            hour: '2-digit',
            minute: '2-digit',
            hour12: false
        }).formatToParts(now);
        const get = (t) => parts.find(p => p.type === t)?.value || '';
        const wd = get('weekday');
        const hour = Number(get('hour')) || 0;
        const minute = get('minute') || '00';
        const isWeekend = wd === 'Sat' || wd === 'Sun';
        const isOutside = hour < 7 || hour >= 17 || isWeekend;
        const thuMap = { Mon: 'Thứ 2', Tue: 'Thứ 3', Wed: 'Thứ 4', Thu: 'Thứ 5', Fri: 'Thứ 6', Sat: 'Thứ 7', Sun: 'Chủ nhật' };
        const gioStr = `${String(hour).padStart(2, '0')}:${minute} ${thuMap[wd] || ''}`.trim();
        return {
            isOutside,
            gioStr,
            canhBao: isOutside
                ? `Hiện ngoài giờ hành chính (${gioStr}) — Chỉ tiếp nhận Cấp cứu 24/7 hoặc khám BHYT ngoài giờ.`
                : `Trong giờ hành chính (${gioStr}) — Các cơ sở y tế đang tiếp nhận khám BHYT.`
        };
    } catch {
        return { isOutside: false, gioStr: '', canhBao: '' };
    }
}

function dungDocKetQua() {
    ttsSpeakingKey = '';
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
        try { window.speechSynthesis.cancel(); } catch {}
    }
    document.querySelectorAll('.btn-tts-ket-qua').forEach(btn => {
        btn.innerHTML = '🔊 Nghe đọc kết quả';
        btn.classList.remove('bg-amber-400', 'text-slate-950', 'border-amber-500');
        btn.classList.add('bg-sky-50', 'text-sky-950', 'border-sky-300');
    });
}

function taoNoiDungTomTatKetQua(type, idx = 0) {
    const gioInfo = kiemTraTrangThaiGioKhamVN();
    const noiDKTaiKhoan = muc1HoSo?.noi_dang_ky_kcb || 'Nơi đăng ký KCB ban đầu';

    if (type === 'POLICY_QA' && muc1LastGiaiDapNhanh) {
        const gd = muc1LastGiaiDapNhanh;
        const cl = gd.checklistGiayTo || {};
        const laNguCanh = gd.suDungHoSoCaNhan === false || Boolean(cl.laHoSoNguCanh);
        const noiDK = laNguCanh
            ? (gd.noiDangKyKcb || cl.noiChuyenTuyen || 'nơi ĐK BHYT ban đầu trên thẻ của người đó')
            : noiDKTaiKhoan;
        const giayTo = (cl.giayToCanMang && cl.giayToCanMang.length > 0)
            ? cl.giayToCanMang.join('; ')
            : 'CCCD gắn chip hoặc VNeID mức 2';
        const speechText = `Kết quả tra cứu BHYT: ${gd.tieuDe}. `
            + `Thứ nhất, mức BHYT chi trả: ${gd.mucChiTraTomTat || gd.ketLuanNgan}. `
            + `Thứ hai, về giấy chuyển viện: ${cl.nhanGiayChuyenVien || 'Theo quy định tuyến khám'}. `
            + `Thứ ba, giấy tờ cần mang theo: ${giayTo}. `
            + `Căn cứ pháp lý: ${gd.dieuLuatTrichDan || 'Luật BHYT'}. `
            + (gioInfo.isOutside ? `Lưu ý: ${gioInfo.canhBao}` : '');

        const copyText = [
            '🏥 TÓM TẮT QUYỀN LỢI BHYT (Gửi người thân)',
            `• Tình huống: ${gd.tieuDe}`,
            `• ${laNguCanh ? 'Nơi ĐK theo ngữ cảnh hỏi' : 'Bệnh viện đăng ký ban đầu'}: ${noiDK}`,
            `• 1) Mức BHYT chi trả: ${gd.mucChiTraTomTat || gd.ketLuanNgan}`,
            `• 2) Giấy chuyển viện: ${cl.nhanGiayChuyenVien || 'Không cần giấy chuyển viện'}`,
            `• 3) Giấy tờ cần mang: ${giayTo}`,
            `• Căn cứ: ${gd.dieuLuatTrichDan || 'Luật BHYT 51/2024/QH15'}`,
            `• Thời gian khám: ${gioInfo.canhBao}`
        ].join('\n');

        return { speechText, copyText };
    }

    const item = muc1LastKetQua[idx] || muc1LastKetQua[0];
    if (!item) return { speechText: '', copyText: '' };
    const tenBenh = item.benh?.ten_benh || 'Khám chữa bệnh BHYT';
    const cl = item.checklistGiayTo || {};
    const laNguCanh = item.suDungHoSoCaNhan === false || Boolean(cl.laHoSoNguCanh);
    const coBenhVienCuThe = !laNguCanh || Boolean(item.laBenhVienDangHoi) || muc1LocationMode === 'EXPLICIT' || muc1LocationMode === 'MAP_SINGLE';
    const tenBV = coBenhVienCuThe
        ? (item.benhVien?.ten_benh_vien || noiDKTaiKhoan)
        : (cl.noiChuyenTuyen || 'cơ sở y tế theo ngữ cảnh tra cứu');
    const cap2025 = item.capChuyenMon2025 || layNhanCapChuyenMon2025Client(item.benhVien || {});
    const giayTo = (cl.giayToCanMang && cl.giayToCanMang.length > 0)
        ? cl.giayToCanMang.join('; ')
        : 'CCCD gắn chip hoặc VNeID mức 2';
    const luatObj = item.previewChinhSach?.dieuLuatTrongTam;
    const luatName = luatObj?.dieuKhoan || item.luatDanChung?.dieu_khoan || 'Luật BHYT';
    const datDK = item.trangThai === 'ĐẠT ĐIỀU KIỆN';

    const mucTraSpeech = datDK
        ? `Quỹ BHYT chi trả ${item.tyLeBHYT} phần trăm, ước tính khoảng ${formatVND(item.tienBHYTTra)}. Người bệnh dự kiến tự trả khoảng ${formatVND(item.tienDanTuTra)}.`
        : `Trường hợp này không thuộc phạm vi chi trả của BHYT, tỷ lệ 0 phần trăm. Người bệnh tự thanh toán khoảng ${formatVND(item.chiPhiDuKien)}.`;

    const speechText = `Kết quả tra cứu cho ${tenBenh}${coBenhVienCuThe ? `, tại ${tenBV}` : ''}. `
        + `Thứ nhất, mức BHYT chi trả: ${mucTraSpeech} `
        + `Thứ hai, về giấy chuyển viện: ${cl.nhanGiayChuyenVien || 'Không cần giấy chuyển viện'}. `
        + `Thứ ba, giấy tờ cần mang theo: ${giayTo}. `
        + `Căn cứ pháp lý: ${luatName}. `
        + (gioInfo.isOutside ? `Lưu ý giờ khám: ${gioInfo.canhBao}` : '');

    const copyText = [
        '🏥 TÓM TẮT QUYỀN LỢI BHYT (Gửi người thân)',
        `• Bệnh / Dịch vụ: ${tenBenh}`,
        ...(coBenhVienCuThe
            ? [`• Bệnh viện: ${tenBV} (${cap2025} — ${item.nhanTuyen})`]
            : [`• Phạm vi tra cứu: Theo ngữ cảnh câu hỏi (${cl.noiChuyenTuyen || 'không dùng hồ sơ tài khoản'})`]),
        `• 1) Mức BHYT chi trả: ${datDK ? `${item.tyLeBHYT}% (Quỹ trả ~${formatVND(item.tienBHYTTra)}, dự kiến tự trả ~${formatVND(item.tienDanTuTra)})` : `0% - Không chi trả (Dự kiến tự trả ~${formatVND(item.chiPhiDuKien)})`}`,
        `• 2) Giấy chuyển viện: ${cl.nhanGiayChuyenVien || 'Không cần giấy chuyển viện'}`,
        `• 3) Giấy tờ cần mang: ${giayTo}`,
        `• Căn cứ: ${luatName}`,
        `• Thời gian khám: ${gioInfo.canhBao}`
    ].join('\n');

    return { speechText, copyText };
}

function docKetQuaTraCuu(type, idx = 0, btnEl = null) {
    if (!('speechSynthesis' in window)) {
        return alert('Trình duyệt hiện tại không hỗ trợ tính năng đọc giọng nói tiếng Việt.');
    }
    const key = `${type}_${idx}`;
    if (ttsSpeakingKey === key && window.speechSynthesis.speaking) {
        dungDocKetQua();
        return;
    }

    dungDocKetQua();
    const { speechText } = taoNoiDungTomTatKetQua(type, idx);
    if (!speechText) return;

    const utter = new SpeechSynthesisUtterance(speechText);
    utter.lang = 'vi-VN';
    utter.rate = 0.95;
    utter.pitch = 1.0;

    const voices = window.speechSynthesis.getVoices ? window.speechSynthesis.getVoices() : [];
    const viVoice = voices.find(v => /^vi\b/i.test(v.lang || '')) || voices.find(v => /vietnam/i.test(v.name || ''));
    if (viVoice) utter.voice = viVoice;

    ttsSpeakingKey = key;
    if (btnEl) {
        btnEl.innerHTML = '⏹️ Dừng đọc';
        btnEl.classList.remove('bg-sky-50', 'text-sky-950', 'border-sky-300');
        btnEl.classList.add('bg-amber-400', 'text-slate-950', 'border-amber-500');
    }

    utter.onend = () => dungDocKetQua();
    utter.onerror = () => dungDocKetQua();
    window.speechSynthesis.speak(utter);
}

async function saoChepKetQuaGuiNguoiThan(type, idx = 0, btnEl = null) {
    const { copyText } = taoNoiDungTomTatKetQua(type, idx);
    if (!copyText) return;

    let copied = false;
    try {
        if (navigator.clipboard && navigator.clipboard.writeText) {
            await navigator.clipboard.writeText(copyText);
            copied = true;
        }
    } catch {}

    if (!copied) {
        try {
            const ta = document.createElement('textarea');
            ta.value = copyText;
            ta.style.position = 'fixed';
            ta.style.left = '-9999px';
            document.body.appendChild(ta);
            ta.select();
            document.execCommand('copy');
            document.body.removeChild(ta);
            copied = true;
        } catch {}
    }

    if (copied && btnEl) {
        const oldHtml = btnEl.innerHTML;
        btnEl.innerHTML = '✅ Đã sao chép (Dán vào Zalo)';
        btnEl.classList.remove('bg-emerald-50', 'text-emerald-950', 'border-emerald-300');
        btnEl.classList.add('bg-emerald-600', 'text-white', 'border-emerald-600');
        setTimeout(() => {
            btnEl.innerHTML = oldHtml;
            btnEl.classList.remove('bg-emerald-600', 'text-white', 'border-emerald-600');
            btnEl.classList.add('bg-emerald-50', 'text-emerald-950', 'border-emerald-300');
        }, 2400);
    } else if (!copied) {
        alert('Không thể tự động sao chép. Nội dung tóm tắt:\n\n' + copyText);
    }
}

function renderDanhMucChiTra2CotHTML() {
    return `
        <details class="bg-white border border-slate-200 rounded-2xl overflow-hidden group">
            <summary class="px-3.5 py-2.5 cursor-pointer select-none flex flex-wrap justify-between items-center gap-2 bg-slate-50 hover:bg-slate-100 list-none">
                <div class="flex items-center gap-2">
                    <span class="text-slate-500 text-xs transition-transform group-open:rotate-90">▶</span>
                    <span class="font-bold text-xs text-slate-950">📊 Danh mục các phần được BHYT chi trả &amp; Tự trả thêm (Tránh sốc viện phí)</span>
                </div>
                <span class="text-[11px] font-semibold text-sky-800 group-open:hidden">Bấm xem 2 cột</span>
                <span class="text-[11px] font-semibold text-slate-500 hidden group-open:inline">Thu gọn</span>
            </summary>
            <div class="p-3.5 border-t border-slate-200 grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
                <div class="bg-emerald-50/90 border border-emerald-300 rounded-xl p-3 space-y-1.5">
                    <div class="font-bold text-emerald-950 text-xs border-b border-emerald-200 pb-1.5">✅ Quỹ BHYT chi trả theo mức hưởng thẻ</div>
                    <ul class="space-y-1 text-[11px] text-slate-900 leading-relaxed">
                        <li>✓ Tiền khám bệnh, giường bệnh tiêu chuẩn theo hạng BV</li>
                        <li>✓ Xét nghiệm, X-quang, siêu âm, CT, MRI theo chỉ định bác sĩ</li>
                        <li>✓ Thuốc &amp; vật tư y tế trong danh mục Bộ Y tế</li>
                        <li>✓ Phẫu thuật, thủ thuật y khoa cần thiết (gồm khám thai, sinh con)</li>
                    </ul>
                </div>
                <div class="bg-rose-50/90 border border-rose-300 rounded-xl p-3 space-y-1.5">
                    <div class="font-bold text-rose-950 text-xs border-b border-rose-200 pb-1.5">❌ Người bệnh tự trả thêm (Ngoài BHYT)</div>
                    <ul class="space-y-1 text-[11px] text-slate-900 leading-relaxed">
                        <li>✕ Chênh lệch khám dịch vụ, chọn bác sĩ, nằm phòng VIP</li>
                        <li>✕ Thuốc bổ, vitamin hỗ trợ, thực phẩm chức năng</li>
                        <li>✕ Vật tư kỹ thuật cao ngoài danh mục hoặc vượt mức trần</li>
                        <li>✕ Khám sức khỏe định kỳ không bệnh lý &amp; thẩm mỹ (Điều 23)</li>
                    </ul>
                </div>
            </div>
        </details>
    `;
}

const BANG_GIAI_THICH_DICH_VU_DANH_MUC_BHYT = [
    // Điều 21: Phạm vi được hưởng & Danh mục Bộ Y tế
    {
        regex: /khám bệnh,\s*chữa bệnh,\s*phục hồi chức năng,\s*khám thai định kỳ,\s*sinh con/i,
        giaiThichHtml: 'Hiểu đơn giản: <strong class="font-extrabold text-slate-950">Tiền khám bệnh, giường bệnh tiêu chuẩn, tập vật lý trị liệu, khám thai theo lịch và sinh thường/sinh mổ có chỉ định bác sĩ</strong> đều <strong class="font-extrabold text-slate-950">được Quỹ BHYT trả theo % thẻ</strong>.'
    },
    {
        regex: /chi phí thuốc,\s*hóa chất,\s*vật tư y tế,\s*dịch vụ kỹ thuật và phẫu thuật nằm trong danh mục do Bộ Y tế ban hành/i,
        giaiThichHtml: 'Hiểu đơn giản: <strong class="font-extrabold text-slate-950">Thuốc chữa bệnh, xét nghiệm máu, siêu âm, chụp X-quang/CT/MRI và ca mổ thiết yếu có tên trong danh sách chuẩn Bộ Y tế</strong> đều <strong class="font-extrabold text-slate-950">được BHYT chi trả</strong>.'
    },
    {
        regex: /không bao gồm vật tư tiêu hao ngoài danh mục/i,
        giaiThichHtml: 'Hiểu đơn giản: <strong class="font-extrabold text-slate-950">Dụng cụ dùng 1 lần, nẹp/vít/stent chọn loại cao cấp ngoài danh sách BHYT, thuốc bổ/vitamin và chênh lệch phòng VIP, chọn bác sĩ dịch vụ</strong> thì <strong class="font-extrabold text-slate-950">người bệnh tự trả thêm</strong>.'
    },
    // Điều 23: Các dịch vụ / danh mục không được BHYT chi trả
    {
        regex: /dịch vụ thẩm mỹ(?:,\s*làm đẹp theo yêu cầu)?|sử dụng dịch vụ thẩm mỹ/i,
        giaiThichHtml: 'Hiểu đơn giản: <strong class="font-extrabold text-slate-950">Cắt mí, nâng mũi, tiêm filler, xóa sẹo làm đẹp theo yêu cầu</strong> (không phải để chữa bệnh) thì <strong class="font-extrabold text-slate-950">BHYT không trả — tự thanh toán 100%</strong>.'
    },
    {
        regex: /khám sức khỏe định kỳ(?:\s+tổng quát)?\s+(?:không có bệnh lý|không nhằm mục đích điều trị bệnh lý)/i,
        giaiThichHtml: 'Hiểu đơn giản: <strong class="font-extrabold text-slate-950">Đi kiểm tra tổng quát cho yên tâm, khám xin việc hoặc khám lái xe khi cơ thể không có triệu chứng bệnh</strong> thì <strong class="font-extrabold text-slate-950">BHYT không trả (0%)</strong>; chỉ khi có đau bệnh cụ thể bác sĩ mới cho xét nghiệm theo diện BHYT.'
    },
    {
        regex: /khám nghiệm,\s*điều dưỡng tại cơ sở nghỉ dưỡng/i,
        giaiThichHtml: 'Hiểu đơn giản: <strong class="font-extrabold text-slate-950">Đi an dưỡng, nghỉ dưỡng sức tại khu nghỉ dưỡng</strong> không phải điều trị tại bệnh viện nên <strong class="font-extrabold text-slate-950">người bệnh tự trả 100%</strong>.'
    },
    {
        regex: /điều trị lác,\s*cận thị và tật khúc xạ của mắt cho người từ đủ 18 tuổi trở lên/i,
        giaiThichHtml: 'Hiểu đơn giản: <strong class="font-extrabold text-slate-950">Mổ cận thị, loạn thị, viễn thị (như mổ LASIK) cho người từ 18 tuổi trở lên</strong> phải <strong class="font-extrabold text-slate-950">tự thanh toán 100%</strong> (chỉ trẻ em dưới 18 tuổi mới thuộc diện BHYT).'
    },
    {
        regex: /vật tư y tế thay thế ngoài danh mục/i,
        giaiThichHtml: 'Hiểu đơn giản: <strong class="font-extrabold text-slate-950">Khớp nhân tạo, nẹp vít, stent, thủy tinh thể chọn loại cao cấp/nhập khẩu không có trong danh mục Bộ Y tế</strong> thì <strong class="font-extrabold text-slate-950">người bệnh tự trả phần ngoài danh mục</strong>.'
    },
    // Điều 22: Thông tuyến, Trái tuyến & 62 bệnh hiếm
    {
        regex: /(?:Tuyến Quận\/Huyện thông tuyến toàn quốc[^.)]*\)?|Thông tuyến toàn quốc tại Cấp Ban đầu & Cấp Cơ bản[^.;]*)/i,
        giaiThichHtml: 'Hiểu đơn giản: <strong class="font-extrabold text-slate-950">Bệnh viện Cấp Cơ bản (Bệnh viện Quận/Huyện cũ) trên toàn quốc</strong> được <strong class="font-extrabold text-slate-950">đi khám thẳng cả trong ngày (ngoại trú) lẫn nằm viện (nội trú), hưởng trọn % thẻ mà không cần giấy chuyển viện</strong>.'
    },
    {
        regex: /(?:Trái tuyến )?Tuyến Tỉnh(?: cũ)? hưởng 100%[^.;]*/i,
        giaiThichHtml: 'Hiểu đơn giản: <strong class="font-extrabold text-slate-950">Tự đến bệnh viện Tuyến Tỉnh/Thành phố (Cấp Chuyên sâu) không có giấy chuyển viện</strong> thì <strong class="font-extrabold text-slate-950">nằm viện (nội trú) mới được BHYT trả đủ % thẻ</strong>, còn <strong class="font-extrabold text-slate-950">khám lấy thuốc về trong ngày (ngoại trú) tự trả 100% (BHYT trả 0%)</strong>.'
    },
    {
        regex: /(?:Trái tuyến )?Tuyến Trung ương(?: cũ)? hưởng 40%[^.;]*/i,
        giaiThichHtml: 'Hiểu đơn giản: <strong class="font-extrabold text-slate-950">Tự lên bệnh viện Tuyến Trung ương (Chợ Rẫy, ĐH Y Dược...) không có giấy chuyển viện</strong> thì <strong class="font-extrabold text-slate-950">nằm viện (nội trú) chỉ được BHYT trả 40% của mức thẻ (VD thẻ 80% còn 32%)</strong>, còn <strong class="font-extrabold text-slate-950">khám trong ngày (ngoại trú) BHYT trả 0%</strong>.'
    },
    {
        regex: /(?:các )?(?:62 )?bệnh hiếm,\s*bệnh hiểm nghèo[^.]*/i,
        giaiThichHtml: 'Hiểu đơn giản: <strong class="font-extrabold text-slate-950">62 bệnh nặng/hiếm theo Thông tư 01/2025 (ung thư, suy thận chạy thận, ghép tạng...)</strong> được <strong class="font-extrabold text-slate-950">lên thẳng bệnh viện tuyến trên (Cấp Chuyên sâu) không cần giấy chuyển viện và hưởng trọn % thẻ</strong>.'
    },
    {
        regex: /mức hưởng(?: đối tượng| BHYT đúng tuyến)[^.]*(?:80%|100%)[^.]*/i,
        giaiThichHtml: 'Hiểu đơn giản: <strong class="font-extrabold text-slate-950">Tỷ lệ % BHYT trả phụ thuộc mã số trên thẻ</strong> — phổ biến nhất là <strong class="font-extrabold text-slate-950">thẻ mã 4 hưởng 80% (Quỹ BHYT trả 80%, người bệnh cùng chi trả 20%)</strong> trên khung giá BHYT.'
    },
    {
        regex: /đủ 5 năm liên tục trở lên và có số tiền cùng chi trả trong năm lớn hơn 6 tháng lương cơ sở[^.]*/i,
        giaiThichHtml: 'Hiểu đơn giản: <strong class="font-extrabold text-slate-950">Đóng BHYT liền mạch đủ 5 năm trở lên</strong> và <strong class="font-extrabold text-slate-950">tổng tiền tự đồng chi trả đúng tuyến trong năm vượt quá 6 tháng lương cơ sở</strong> thì <strong class="font-extrabold text-slate-950">được miễn phần đồng chi trả (BHYT trả 100%)</strong> cho các lần khám tiếp theo trong năm.'
    },
    // Điều 28: Thủ tục, Cấp cứu & Hoàn tiền mua ngoài
    {
        regex: /xuất trình (?:thẻ BHYT hoặc )?CCCD gắn chip\/VNeID[^.;]*/i,
        giaiThichHtml: 'Hiểu đơn giản: <strong class="font-extrabold text-slate-950">Chỉ cần mang CCCD gắn chip hoặc mở ứng dụng VNeID mức độ 2 trên điện thoại</strong> là đủ làm thủ tục khám BHYT, không bắt buộc mang thẻ giấy.'
    },
    {
        regex: /Trường hợp cấp cứu,\s*[^.;]*đúng tuyến/i,
        giaiThichHtml: 'Hiểu đơn giản: <strong class="font-extrabold text-slate-950">Đang cấp cứu khẩn cấp thì vào ngay bệnh viện gần nhất (kể cả trái tuyến)</strong> vẫn <strong class="font-extrabold text-slate-950">được hưởng trọn % như đúng tuyến</strong>, chỉ cần trình CCCD/VNeID trước khi ra viện.'
    },
    {
        regex: /tự mua thuốc\/vật tư ngoài do bệnh viện hết hàng \(Thông tư 22\/2024\/TT-BYT\)[^.]*/i,
        giaiThichHtml: 'Hiểu đơn giản: <strong class="font-extrabold text-slate-950">Thuốc/vật tư thuộc danh mục BHYT nhưng bệnh viện hết hàng, bác sĩ kê đơn ra ngoài mua</strong> thì <strong class="font-extrabold text-slate-950">giữ hóa đơn đỏ + giấy xác nhận hết thuốc + giấy ra viện có dấu đỏ để nộp BHXH hoàn tiền trực tiếp</strong>.'
    },
    // Điều 16: Hiệu lực thẻ 30 ngày
    {
        regex: /thẻ BHYT có giá trị sử dụng sau 30 ngày kể từ ngày đóng tiền BHYT/i,
        giaiThichHtml: 'Hiểu đơn giản: <strong class="font-extrabold text-slate-950">Mua BHYT lần đầu hoặc để thẻ hết hạn ngắt quãng từ 3 tháng trở lên</strong> thì <strong class="font-extrabold text-slate-950">chưa dùng được ngay ngày mai — phải chờ đủ 30 ngày sau ngày nộp tiền</strong>.'
    },
    {
        regex: /gia hạn liên tục trước khi thẻ cũ hết hạn[^.]*/i,
        giaiThichHtml: 'Hiểu đơn giản: <strong class="font-extrabold text-slate-950">Đóng tiền gia hạn trước khi thẻ cũ hết hạn (hoặc trễ dưới 3 tháng)</strong> thì <strong class="font-extrabold text-slate-950">thẻ có hiệu lực nối tiếp và dùng được ngay</strong>.'
    },
    // Điều 31 & Thông tư 22/2024: Thanh toán trực tiếp
    {
        regex: /thanh toán trực tiếp chi phí khám chữa bệnh BHYT[^:]*/i,
        giaiThichHtml: 'Hiểu đơn giản: <strong class="font-extrabold text-slate-950">Người bệnh tạm trả viện phí trước trong trường hợp bất khả kháng rồi mang chứng từ gốc nộp cơ quan BHXH để được chuyển khoản hoàn lại tiền</strong>.'
    },
    {
        regex: /tự mua thuốc hoặc thiết bị y tế thuộc danh mục BHYT do cơ sở y tế không có sẵn vì chưa đấu thầu được theo Thông tư 22\/2024\/TT-BYT[^;]*/i,
        giaiThichHtml: 'Hiểu đơn giản: <strong class="font-extrabold text-slate-950">Thuốc/vật tư có trong danh mục BHYT nhưng bệnh viện hết do đang chờ đấu thầu, có đơn bác sĩ &amp; hóa đơn tài chính hợp lệ</strong> thì <strong class="font-extrabold text-slate-950">được BHXH hoàn lại tiền theo mức hưởng thẻ</strong>.'
    },
    {
        regex: /Không hoàn tiền nếu tự ý khám dịch vụ hoặc cố ý không xuất trình CCCD\/VNeID/i,
        giaiThichHtml: 'Hiểu đơn giản: <strong class="font-extrabold text-slate-950">Tự chọn khám dịch vụ theo yêu cầu hoặc cố tình không trình CCCD/VNeID khi đi khám</strong> thì <strong class="font-extrabold text-slate-950">BHXH không hoàn tiền dù có giữ hóa đơn dấu đỏ</strong>.'
    }
];

function taoGiaiThichDeHieuTuVanBanGoc(noiDungGoc) {
    const text = String(noiDungGoc || '').trim();
    if (!text) return [];
    const ketQua = [];
    for (const item of BANG_GIAI_THICH_DICH_VU_DANH_MUC_BHYT) {
        const m = text.match(item.regex);
        if (m && m[0]) {
            const trichGoc = m[0].trim().replace(/[.;,\s]+$/, '');
            if (trichGoc) {
                ketQua.push({ trichGoc, giaiThichHtml: item.giaiThichHtml });
            }
        }
    }
    return ketQua;
}

// Đã bỏ phần "Giải thích dễ hiểu" trên mọi văn bản chính sách theo yêu cầu người dùng
function renderGiaiThichDeHieuListHTML() {
    return '';
}

function renderDieuLuatTrongTamBoxHTML(tieuDeDieu, noiDung, doanBoiVang, onClickFull = '', contextQuery = '') {
    if (!noiDung) return '';
    const cleanTieuDe = lamSachChinhTaClient(tieuDeDieu || 'Luật BHYT');
    const cleanNoiDung = lamSachChinhTaClient(noiDung);
    const cleanBoiVang = lamSachChinhTaClient(doanBoiVang || '');
    const activeQuery = String(contextQuery || document.getElementById('muc1Query')?.value || '').trim();

    const rawLines = cleanNoiDung.split(/\r?\n/).map(l => l.trim()).filter(Boolean);
    const bodyLines = [];
    const noteLines = [];
    rawLines.forEach(line => {
        const mLuuY = line.match(/^\*?\s*(Lưu ý(?:\s+[^:\n]{0,45})?:)\s*(.+)$/i);
        if (mLuuY) {
            noteLines.push({ label: mLuuY[1], body: mLuuY[2] });
        } else {
            bodyLines.push(line);
        }
    });

    const bodyHtml = bodyLines.length > 0
        ? `<div class="text-slate-900 leading-relaxed text-xs space-y-1">${bodyLines.map(l => `<p>${boiVangDoanVanBan(l, cleanBoiVang, false, activeQuery)}</p>`).join('')}</div>`
        : '';
    const notesHtml = noteLines.map(n => `
        <div class="mt-1.5 px-3 py-2 rounded-lg bg-red-50/85 border-l-4 border-red-600 text-xs text-red-700 font-medium leading-relaxed">
            <strong class="font-extrabold text-red-700 text-[14px]">* ${escapeHTML(n.label)}</strong> ${escapeHTML(n.body)}
        </div>
    `).join('');

    return `
        <div class="p-3.5 rounded-xl bg-amber-50/80 border border-amber-300 space-y-2 text-xs">
            <div class="flex flex-wrap justify-between items-center gap-1.5">
                <span class="font-bold text-amber-950">⚖️ Căn cứ pháp lý áp dụng:</span>
                ${onClickFull ? `<button type="button" onclick="${onClickFull}" class="text-[11px] font-bold text-sky-800 hover:underline">Xem bản trích lục &rarr;</button>` : ''}
            </div>
            <div class="p-2.5 rounded-lg bg-white/90 border border-amber-200 space-y-1.5">
                <div class="font-bold text-slate-950 text-xs">${escapeHTML(cleanTieuDe)}</div>
                ${bodyHtml}
                ${notesHtml}
            </div>
        </div>
    `;
}

function renderGoiYPhuongAnTraiTuyenHTML(goiY) {
    if (!goiY) return '';
    const laNguCanh = Boolean(goiY.laHoSoNguCanh);
    return `
        <div class="mt-2 p-3 rounded-xl bg-amber-50 border border-amber-300 space-y-1.5 text-xs text-slate-900">
            <div class="font-extrabold text-amber-950 text-[11px] uppercase tracking-wide">
                💡 ${laNguCanh
                    ? `Phương án tối ưu theo ngữ cảnh hỏi (ĐK ban đầu: ${escapeHTML(goiY.noiDkBanDau || '')})`
                    : `Phương án tối ưu cho thẻ BHYT cá nhân của bạn (ĐK ban đầu: ${escapeHTML(goiY.noiDkBanDau || '')})`}
            </div>
            <ul class="space-y-1 text-xs leading-relaxed">
                <li class="flex items-start gap-2">
                    <span class="mt-1.5 w-1.5 h-1.5 rounded-full bg-amber-900 shrink-0"></span>
                    <span><strong class="font-extrabold text-slate-950">Hoặc xin Giấy chuyển tuyến từ ${escapeHTML(goiY.noiDkBanDau || 'nơi ĐK ban đầu')}:</strong> ${escapeHTML(goiY.dongXinGiay || '')}</span>
                </li>
                ${goiY.dongThongTuyen ? `
                    <li class="flex items-start gap-2">
                        <span class="mt-1.5 w-1.5 h-1.5 rounded-full bg-amber-900 shrink-0"></span>
                        <span><strong class="font-extrabold text-slate-950">Hoặc đi khám thông tuyến không cần giấy:</strong> ${escapeHTML(goiY.dongThongTuyen)}</span>
                    </li>
                ` : ''}
            </ul>
        </div>
    `;
}

function renderDanhSachDauTronNguCanhHTML(lines = []) {
    if (!Array.isArray(lines) || lines.length === 0) return '';
    return `
        <ul class="space-y-1.5 pt-1.5 mt-1.5 border-t border-black/10 text-xs text-slate-900 leading-relaxed">
            ${lines.map(it => `
                <li class="flex items-start gap-2">
                    <span class="mt-1.5 w-1.5 h-1.5 rounded-full bg-slate-950 shrink-0"></span>
                    <span class="flex-1"><strong class="font-extrabold text-slate-950">${escapeHTML(it.tuKhoaBoiDen || '')}:</strong> ${escapeHTML(it.noiDung || '')}</span>
                </li>
            `).join('')}
        </ul>
    `;
}

function renderBadgeBuoc2ChuyenVienHTML(cl = {}, isDieu23 = false) {
    const laNguCanhKhacHoSo = Boolean(cl.laHoSoNguCanh);
    const noiDK = laNguCanhKhacHoSo
        ? (cl.noiChuyenTuyen || 'nơi ĐK BHYT ban đầu trên thẻ của người đó')
        : (cl.noiChuyenTuyen || muc1HoSo?.noi_dang_ky_kcb || 'Nơi ĐK KCB ban đầu trên thẻ');
    const capNoiDK = (!laNguCanhKhacHoSo && cl.capNoiDkBanDau) ? ` (${cl.capNoiDkBanDau})` : '';
    const st = cl.trangThaiChuyenVien || (isDieu23 ? 'KHONG_AP_DUNG' : (cl.canGiayChuyenVien ? 'CAN_GIAY' : 'KHONG_CAN'));

    let badgeCls = 'bg-emerald-600 text-white border-emerald-700';
    let badgeText = `✅ ${cl.nhanGiayChuyenVien || 'KHÔNG CẦN GIẤY CHUYỂN VIỆN'}`;
    if (st === 'KHONG_AP_DUNG' || isDieu23) {
        badgeCls = 'bg-rose-600 text-white border-rose-700';
        badgeText = `❌ ${cl.nhanGiayChuyenVien || 'KHÔNG ÁP DỤNG GIẤY CHUYỂN VIỆN (ĐIỀU 23)'}`;
    } else if (st === 'CAN_GIAY' || cl.canGiayChuyenVien) {
        badgeCls = 'bg-rose-600 text-white border-rose-700';
        badgeText = `❌ ${cl.nhanGiayChuyenVien || `CẦN GIẤY CHUYỂN TUYẾN TỪ ${noiDK}`}`;
    } else if (st === 'CHUA_HIEU_LUC') {
        badgeCls = 'bg-amber-500 text-slate-950 border-amber-600';
        badgeText = `⏳ ${cl.nhanGiayChuyenVien || 'CHỜ HIỆU LỰC 30 NGÀY (ĐIỀU 16)'}`;
    }

    return `
        <div class="p-3 rounded-xl bg-slate-50 border border-slate-200 space-y-1.5">
            <div class="flex flex-wrap items-center justify-between gap-2">
                <div class="space-y-0.5">
                    <div class="text-[11px] font-bold uppercase tracking-wide text-slate-700">2. Giấy chuyển viện</div>
                    <div class="text-[11px] text-slate-600">
                        ${laNguCanhKhacHoSo
                            ? `Nơi ĐK theo ngữ cảnh hỏi: <strong class="font-bold text-slate-950">${escapeHTML(noiDK)}</strong>`
                            : `Nơi ĐK BHYT cá nhân: <strong class="font-bold text-slate-950">${escapeHTML(noiDK)}</strong>${escapeHTML(capNoiDK)}`}
                    </div>
                </div>
                <span class="px-3 py-1 rounded-full text-xs font-extrabold border ${badgeCls}">
                    ${escapeHTML(badgeText)}
                </span>
            </div>
            ${cl.lyDoGiayChuyenVien ? `<p class="text-[11px] text-slate-700 leading-relaxed pt-1 border-t border-slate-200/80">${escapeHTML(cl.lyDoGiayChuyenVien)}</p>` : ''}
        </div>
    `;
}

function renderTheKetQua3DongChotHTML(item, diseaseIdx = 0) {
    if (!item) return '';
    const datDK = item.trangThai === 'ĐẠT ĐIỀU KIỆN';
    const tenBenh = item.benh?.ten_benh || 'Khám chữa bệnh BHYT';
    const bv = item.benhVien || {};
    const cap2025 = item.capChuyenMon2025 || layNhanCapChuyenMon2025Client(bv);
    const cl = item.checklistGiayTo || {};
    const isDieu23 = !datDK && item.benh?.duoc_chi_tra === false;

    const luat1 = item.previewChinhSach?.dieuLuatTrongTam || {
        dieuKhoan: item.luatDanChung?.dieu_khoan || 'Điều 22 Luật BHYT',
        noiDung: item.luatDanChung?.noi_dung_quyen_loi || '',
        doanBoiVang: item.doanBoiVang || ''
    };
    const giayToList = (cl.giayToCanMang && cl.giayToCanMang.length > 0)
        ? cl.giayToCanMang
        : ['CCCD gắn chip hoặc ứng dụng VNeID mức độ 2 (thay thế hoàn toàn thẻ BHYT giấy)'];

    const khongDungHoSoCaNhan = item.suDungHoSoCaNhan === false || Boolean(cl.laHoSoNguCanh);
    const ctx = phanTichNguCanhHienThiMuc1(item.cauHoiGoc || '', item);
    const contextBullets = [];
    const extracted = Array.isArray(item.cacDongNguCanh) ? item.cacDongNguCanh : [];
    if (extracted.length > 1) {
        contextBullets.push(...extracted);
    } else {
        contextBullets.push({
            tuKhoaBoiDen: tenBenh,
            noiDung: datDK
                ? `Thuộc phạm vi BHYT chi trả ${item.tyLeBHYT}% (~${formatVND(item.tienBHYTTra)}), dự kiến tự trả ~${formatVND(item.tienDanTuTra)}${ctx.hoiVeChuyenVien ? ` (${item.nhanTuyen})` : ''}.`
                : `Không thuộc phạm vi BHYT chi trả (0%), dự kiến tự thanh toán ~${formatVND(item.chiPhiDuKien)}.`
        });
    }
    const loaiCoSoText = item.nhanHangCoSo || (item.laTuNhan ? 'BV Tư nhân' : 'Nhà nước • Công lập');
    // Chỉ hiển thị dòng khung giá Công lập / Tư nhân khi người dùng thực sự hỏi về BV tư nhân / nhà nước
    if (ctx.hoiVeCongLapTuNhan && (!khongDungHoSoCaNhan || Boolean(item.laBenhVienDangHoi) || muc1LocationMode === 'EXPLICIT' || muc1LocationMode === 'MAP_SINGLE')) {
        contextBullets.push({
            tuKhoaBoiDen: `Khung giá áp dụng — ${bv.ten_benh_vien || 'Bệnh viện'} (${loaiCoSoText})`,
            noiDung: Number(item.chenhLechDichVu) > 0
                ? `${cap2025}. Quỹ BHYT trả trên khung giá công lập (${formatVND(item.tienBHYTTra)}); có phần chênh lệch dịch vụ tư nhân ~${formatVND(item.chenhLechDichVu)}.`
                : `${cap2025}. Áp dụng khung giá BHYT Nhà nước, không phát sinh phụ thu chênh lệch tư nhân.`
        });
    }

    return `
        <div class="relative bg-white border-2 ${datDK ? 'border-sky-300' : 'border-rose-300'} rounded-2xl p-4 space-y-3 shadow-xs">
            <button type="button" onclick="tatKetQuaTraCuuMuc1()"
                title="Đóng kết quả tra cứu"
                aria-label="Đóng kết quả tra cứu"
                class="absolute top-3 right-3 w-7 h-7 rounded-full bg-slate-100 hover:bg-rose-100 text-slate-500 hover:text-rose-700 border border-slate-200 hover:border-rose-300 flex items-center justify-center text-sm font-bold leading-none transition-colors">
                ✕
            </button>
            <div class="flex flex-wrap justify-between items-start gap-2 pr-9 border-b border-slate-100 pb-2.5">
                <div class="space-y-0.5 min-w-0">
                    <div class="flex flex-wrap items-center gap-1.5">
                        <span class="text-[11px] font-bold uppercase tracking-wide text-sky-800">Kết quả tính toán &amp; quyền lợi BHYT</span>
                        ${renderTagDoChinhXacAIHTML(muc1LastDanhGiaAI)}
                        ${khongDungHoSoCaNhan ? `<span class="px-2 py-0.5 rounded-full text-[10px] font-bold bg-indigo-100 text-indigo-900 border border-indigo-300">👥 ${escapeHTML(item.nhanDoiTuongTraCuu || 'Tra cứu theo ngữ cảnh — không áp hồ sơ tài khoản')}</span>` : ''}
                    </div>
                    ${(!khongDungHoSoCaNhan || Boolean(item.laBenhVienDangHoi) || muc1LocationMode === 'EXPLICIT' || muc1LocationMode === 'MAP_SINGLE') ? `
                        <div class="text-xs text-slate-700">
                            Cơ sở đối chiếu: <strong class="text-slate-950">${escapeHTML(bv.ten_benh_vien || '')}</strong>
                            ${ctx.hoiVeChuyenVien ? `<span> • <strong class="${item.nhanTuyen === 'Đúng tuyến' ? 'text-emerald-800' : 'text-amber-800'}">${escapeHTML(item.nhanTuyen || '')}</strong></span>` : ''}
                        </div>
                    ` : `
                        <div class="text-xs text-indigo-900 font-medium">
                            Đối chiếu theo ngữ cảnh người được hỏi.
                        </div>
                    `}
                </div>
                <span class="px-3 py-1 rounded-full text-xs font-extrabold shrink-0 ${datDK ? 'bg-emerald-100 text-emerald-900 border border-emerald-300' : 'bg-rose-100 text-rose-900 border border-rose-300'}">
                    ${datDK ? `✓ BHYT TRẢ ${item.tyLeBHYT}%` : '✕ KHÔNG CHI TRẢ (0%)'}
                </span>
            </div>

            <!-- CÁC MỤC CHỈ HIỂN THỊ KHI ĐÚNG NGỮ CẢNH NGƯỜI DÙNG HỎI -->
            <div class="space-y-2.5">
                <div class="p-3 rounded-xl ${datDK ? 'bg-emerald-50/80 border border-emerald-300' : 'bg-rose-50/80 border border-rose-300'} space-y-1">
                    <div class="text-[11px] font-bold uppercase tracking-wide ${datDK ? 'text-emerald-900' : 'text-rose-900'}">Mức BHYT chi trả &amp; ước tính chi phí</div>
                    <div class="flex flex-wrap items-baseline justify-between gap-2">
                        <div class="text-base font-extrabold ${datDK ? 'text-emerald-950' : 'text-rose-900'}">
                            ${datDK ? `Quỹ BHYT trả ${item.tyLeBHYT}% (~${formatVND(item.tienBHYTTra)})` : 'Quỹ BHYT trả 0% (0 đ)'}
                        </div>
                        <div class="text-sm font-bold text-slate-950">
                            Dự kiến tự trả: <span class="text-rose-800">${formatVND(item.tienDanTuTra)}</span>
                            <span class="text-xs font-normal text-slate-600"> / tổng ~${formatVND(item.chiPhiDuKien)}</span>
                        </div>
                    </div>
                    ${renderDanhSachDauTronNguCanhHTML(contextBullets)}
                    ${item.canhBaoRieng ? `<div class="text-[11px] text-red-700 font-semibold pt-1">* Lưu ý: ${escapeHTML(item.canhBaoRieng)}</div>` : ''}
                    ${item.canhBaoPhauThuat ? `<div class="text-[11px] text-red-700 font-semibold pt-1">* Lưu ý: ${escapeHTML(item.canhBaoPhauThuat)}</div>` : ''}
                </div>

                ${ctx.hoiVeChuyenVien ? renderBadgeBuoc2ChuyenVienHTML(cl, isDieu23) : ''}

                ${ctx.hoiVeGiayTo ? `
                    <div class="p-3 rounded-xl bg-sky-50/80 border border-sky-200 space-y-1">
                        <div class="text-[11px] font-bold uppercase tracking-wide text-sky-950">Giấy tờ cần mang theo khi đi khám</div>
                        <ul class="space-y-1 text-xs font-semibold text-slate-950">
                            ${giayToList.map(g => `<li class="flex items-start gap-1.5"><span class="text-sky-700 shrink-0">🪪</span><span>${escapeHTML(g)}</span></li>`).join('')}
                        </ul>
                    </div>
                ` : ''}
            </div>

            <!-- ĐIỀU LUẬT TRỌNG TÂM + BÔI VÀNG + LƯU Ý ĐỎ -->
            ${renderDieuLuatTrongTamBoxHTML(luat1.dieuKhoan, luat1.noiDung, luat1.doanBoiVang, `moPopupPreviewChinhSach(${diseaseIdx}, 0)`, item.tuKhoaNguCanhRieng || item.cauHoiGoc || '')}
        </div>
    `;
}

function toggleThuGonLuotKhamMuc1(idx) {
    const bodyEl = document.getElementById(`muc1-luot-body-${idx}`);
    const headerEl = document.getElementById(`muc1-luot-header-${idx}`);
    const iconEl = document.getElementById(`muc1-luot-chevron-${idx}`);
    const btnEl = document.getElementById(`muc1-luot-toggle-btn-${idx}`);
    if (!bodyEl) return;

    const isNowCollapsed = !muc1CollapsedLuotSet.has(idx);
    if (isNowCollapsed) {
        muc1CollapsedLuotSet.add(idx);
        bodyEl.classList.add('hidden');
        if (headerEl) {
            headerEl.classList.remove('border-b', 'border-slate-100', 'pb-2.5');
        }
        if (iconEl) iconEl.classList.remove('rotate-180');
        if (btnEl) {
            btnEl.title = `Mở rộng chi tiết Lượt ${idx + 1}`;
            btnEl.setAttribute('aria-expanded', 'false');
        }
    } else {
        muc1CollapsedLuotSet.delete(idx);
        bodyEl.classList.remove('hidden');
        if (headerEl) {
            headerEl.classList.add('border-b', 'border-slate-100', 'pb-2.5');
        }
        if (iconEl) iconEl.classList.add('rotate-180');
        if (btnEl) {
            btnEl.title = `Thu gọn chi tiết Lượt ${idx + 1}`;
            btnEl.setAttribute('aria-expanded', 'true');
        }
    }
}

// Hiển thị nhiều lượt khám / nhiều loại bệnh (tách riêng từng khung theo đúng giao diện khung chuẩn + nốt tròn góc trái theo từng bệnh + 1 ô Tổng ước tính gọn)
function renderKhungNhieuLuotKhamHTML(ketQuaList = [], tongUocTinh = null) {
    if (!Array.isArray(ketQuaList) || ketQuaList.length <= 1) {
        return ketQuaList[0] ? renderTheKetQua3DongChotHTML(ketQuaList[0], 0) : '';
    }

    const totalChiPhi = Number(tongUocTinh?.tongChiPhiDuKien ?? ketQuaList.reduce((s, k) => s + (Number(k.chiPhiDuKien) || 0), 0));
    const totalBHYT = Number(tongUocTinh?.tongTienBHYTTra ?? ketQuaList.reduce((s, k) => s + (Number(k.tienBHYTTra) || 0), 0));
    const totalTuTra = Number(tongUocTinh?.tongTienDanTuTra ?? ketQuaList.reduce((s, k) => s + (Number(k.tienDanTuTra) || 0), 0));

    const cardsHtml = ketQuaList.map((item, idx) => {
        const datDK = item.trangThai === 'ĐẠT ĐIỀU KIỆN';
        const tenBenh = item.benh?.ten_benh || `Lượt khám ${idx + 1}`;
        const bv = item.benhVien || {};
        const cl = item.checklistGiayTo || {};
        const isDieu23 = !datDK && item.benh?.duoc_chi_tra === false;
        const khongDungHoSoCaNhan = item.suDungHoSoCaNhan === false || Boolean(cl.laHoSoNguCanh);
        const ctx = phanTichNguCanhHienThiMuc1(item.cauHoiGoc || '', item);

        const luat1 = item.previewChinhSach?.dieuLuatTrongTam || {
            dieuKhoan: item.luatDanChung?.dieu_khoan || 'Điều 22 Luật BHYT',
            noiDung: item.luatDanChung?.noi_dung_quyen_loi || '',
            doanBoiVang: item.doanBoiVang || ''
        };
        const contextBullets = (Array.isArray(item.cacDongNguCanh) && item.cacDongNguCanh.length > 0)
            ? item.cacDongNguCanh
            : [{
                tuKhoaBoiDen: tenBenh,
                noiDung: datDK
                    ? `Thuộc phạm vi BHYT chi trả ${item.tyLeBHYT}% (~${formatVND(item.tienBHYTTra)}), dự kiến tự trả ~${formatVND(item.tienDanTuTra)}.`
                    : `Không thuộc phạm vi BHYT chi trả (0%), dự kiến tự thanh toán ~${formatVND(item.chiPhiDuKien)}.`
            }];

        const dotColorCls = datDK
            ? 'bg-emerald-500 ring-emerald-100'
            : 'bg-rose-500 ring-rose-100';
        const luotLabelCls = datDK ? 'text-emerald-800' : 'text-rose-700';
        const isCollapsed = muc1CollapsedLuotSet.has(idx);

        const chevronBtnHtml = `
            <button type="button" id="muc1-luot-toggle-btn-${idx}" onclick="toggleThuGonLuotKhamMuc1(${idx})"
                title="${isCollapsed ? `Mở rộng chi tiết Lượt ${idx + 1}` : `Thu gọn chi tiết Lượt ${idx + 1}`}"
                aria-label="${isCollapsed ? `Mở rộng Lượt ${idx + 1}` : `Thu gọn Lượt ${idx + 1}`}"
                aria-expanded="${isCollapsed ? 'false' : 'true'}"
                class="w-7 h-7 rounded-full bg-slate-100 hover:bg-sky-100 text-slate-600 hover:text-sky-800 border border-slate-200 hover:border-sky-300 flex items-center justify-center transition-colors">
                <svg id="muc1-luot-chevron-${idx}" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 20 20" fill="currentColor"
                    class="w-4 h-4 transition-transform duration-200 ${isCollapsed ? '' : 'rotate-180'}">
                    <path fill-rule="evenodd" d="M5.23 7.21a.75.75 0 011.06.02L10 11.168l3.71-3.938a.75.75 0 111.08 1.04l-4.25 4.5a.75.75 0 01-1.08 0l-4.25-4.5a.75.75 0 01.02-1.06z" clip-rule="evenodd" />
                </svg>
            </button>
        `;

        const topRightControlsHtml = idx === 0
            ? `
                <div class="absolute top-3 right-3 flex items-center gap-1.5">
                    ${chevronBtnHtml}
                    <button type="button" onclick="tatKetQuaTraCuuMuc1()"
                        title="Đóng kết quả tra cứu"
                        aria-label="Đóng kết quả tra cứu"
                        class="w-7 h-7 rounded-full bg-slate-100 hover:bg-rose-100 text-slate-500 hover:text-rose-700 border border-slate-200 hover:border-rose-300 flex items-center justify-center text-sm font-bold leading-none transition-colors">
                        ✕
                    </button>
                </div>
            `
            : `
                <div class="absolute top-3 right-3 flex items-center">
                    ${chevronBtnHtml}
                </div>
            `;

        return `
            <div class="relative bg-white border-2 ${datDK ? 'border-sky-300' : 'border-rose-300'} rounded-2xl p-4 space-y-3 shadow-xs">
                ${topRightControlsHtml}
                <div id="muc1-luot-header-${idx}" class="flex flex-wrap justify-between items-start gap-2 ${idx === 0 ? 'pr-20' : 'pr-10'} ${isCollapsed ? '' : 'border-b border-slate-100 pb-2.5'}">
                    <div class="flex items-start gap-2.5 min-w-0">
                        <span title="${escapeHTML(tenBenh)}" class="mt-1 w-3 h-3 rounded-full shrink-0 ring-4 ${dotColorCls}"></span>
                        <div class="space-y-0.5 min-w-0">
                            <div class="flex flex-wrap items-center gap-1.5">
                                <span class="text-[11px] font-extrabold uppercase tracking-wide ${luotLabelCls}">Lượt ${idx + 1} • ${escapeHTML(tenBenh)}</span>
                                ${item.nguon === 'GEMINI_AI'
                                    ? '<span class="px-1.5 py-0.5 rounded bg-indigo-50 text-indigo-800 border border-indigo-200 text-[10px] font-bold">✨ GEMINI AI</span>'
                                    : (ketQuaList.some(k => k.nguon === 'GEMINI_AI')
                                        ? '<span class="px-1.5 py-0.5 rounded bg-emerald-50 text-emerald-900 border border-emerald-300 text-[10px] font-bold">🗄️ CSDL</span>'
                                        : '')}
                            </div>
                            ${(!khongDungHoSoCaNhan || Boolean(item.laBenhVienDangHoi) || muc1LocationMode === 'EXPLICIT' || muc1LocationMode === 'MAP_SINGLE') ? `
                                <div class="text-xs text-slate-700">
                                    Cơ sở đối chiếu: <strong class="text-slate-950">${escapeHTML(bv.ten_benh_vien || '')}</strong>
                                    ${ctx.hoiVeChuyenVien ? `<span> • <strong class="${item.nhanTuyen === 'Đúng tuyến' ? 'text-emerald-800' : 'text-amber-800'}">${escapeHTML(item.nhanTuyen || '')}</strong></span>` : ''}
                                </div>
                            ` : `
                                <div class="text-xs text-indigo-900 font-medium">Đối chiếu theo ngữ cảnh người được hỏi.</div>
                            `}
                        </div>
                    </div>
                    <span class="px-3 py-1 rounded-full text-xs font-extrabold shrink-0 ${datDK ? 'bg-emerald-100 text-emerald-900 border border-emerald-300' : 'bg-rose-100 text-rose-900 border border-rose-300'}">
                        ${datDK ? `✓ BHYT TRẢ ${item.tyLeBHYT}%` : '✕ KHÔNG CHI TRẢ (0%)'}
                    </span>
                </div>

                <div id="muc1-luot-body-${idx}" class="space-y-3 ${isCollapsed ? 'hidden' : ''}">
                    <!-- Ước tính đơn chính sách của riêng lượt khám này -->
                    <div class="space-y-2.5">
                        <div class="p-3 rounded-xl ${datDK ? 'bg-emerald-50/80 border border-emerald-300' : 'bg-rose-50/80 border border-rose-300'} space-y-1">
                            <div class="text-[11px] font-bold uppercase tracking-wide ${datDK ? 'text-emerald-900' : 'text-rose-900'}">Mức BHYT chi trả &amp; ước tính chi phí (Lượt ${idx + 1})</div>
                            <div class="flex flex-wrap items-baseline justify-between gap-2">
                                <div class="text-base font-extrabold ${datDK ? 'text-emerald-950' : 'text-rose-900'}">
                                    ${datDK ? `Quỹ BHYT trả ${item.tyLeBHYT}% (~${formatVND(item.tienBHYTTra)})` : 'Quỹ BHYT trả 0% (0 đ)'}
                                </div>
                                <div class="text-sm font-bold text-slate-950">
                                    Dự kiến tự trả: <span class="text-rose-800">${formatVND(item.tienDanTuTra)}</span>
                                    <span class="text-xs font-normal text-slate-600"> / tổng ~${formatVND(item.chiPhiDuKien)}</span>
                                </div>
                            </div>
                            ${renderDanhSachDauTronNguCanhHTML(contextBullets)}
                            ${item.canhBaoRieng ? `<div class="text-[11px] text-red-700 font-semibold pt-1">* Lưu ý: ${escapeHTML(item.canhBaoRieng)}</div>` : ''}
                            ${item.canhBaoPhauThuat ? `<div class="text-[11px] text-red-700 font-semibold pt-1">* Lưu ý: ${escapeHTML(item.canhBaoPhauThuat)}</div>` : ''}
                        </div>
                        ${ctx.hoiVeChuyenVien ? renderBadgeBuoc2ChuyenVienHTML(cl, isDieu23) : ''}
                    </div>

                    <!-- Chính sách & căn cứ pháp lý của riêng lượt khám này -->
                    ${renderDieuLuatTrongTamBoxHTML(luat1.dieuKhoan, luat1.noiDung, luat1.doanBoiVang, `moPopupPreviewChinhSach(${idx}, 0)`, item.tuKhoaNguCanhRieng || tenBenh)}
                </div>
            </div>
        `;
    }).join('');

    // Ô Tổng ước tính gọn cho tất cả các lượt khám
    const miniBreakdownHtml = ketQuaList.map((k, idx) => {
        const dat = k.trangThai === 'ĐẠT ĐIỀU KIỆN';
        return `
            <span class="inline-flex items-center gap-1.5 text-[11px] text-slate-700">
                <span class="w-2 h-2 rounded-full ${dat ? 'bg-emerald-500' : 'bg-rose-500'} shrink-0"></span>
                <strong class="text-slate-900">Lượt ${idx + 1}:</strong> tự trả ${formatVND(k.tienDanTuTra)}
            </span>
        `;
    }).join('<span class="text-slate-300">•</span>');

    const totalBoxHtml = `
        <div class="bg-sky-50/90 border-2 border-sky-300 rounded-2xl px-4 py-3 space-y-2 shadow-2xs">
            <div class="flex flex-wrap items-center justify-between gap-2">
                <span class="text-xs font-extrabold uppercase tracking-wide text-sky-950">🧮 Tổng ước tính (${ketQuaList.length} lượt khám)</span>
                <div class="flex flex-wrap items-center gap-2">${miniBreakdownHtml}</div>
            </div>
            <div class="grid grid-cols-3 gap-2 pt-1.5 border-t border-sky-200/80 text-center sm:text-left">
                <div>
                    <div class="text-[10px] font-bold uppercase text-slate-500">Tổng chi phí</div>
                    <div class="text-sm font-extrabold text-slate-950">${formatVND(totalChiPhi)}</div>
                </div>
                <div>
                    <div class="text-[10px] font-bold uppercase text-emerald-700">Tổng BHYT trả</div>
                    <div class="text-sm font-extrabold text-emerald-800">${formatVND(totalBHYT)}</div>
                </div>
                <div>
                    <div class="text-[10px] font-bold uppercase text-rose-700">Tổng dự kiến tự trả</div>
                    <div class="text-sm font-extrabold text-rose-800">${formatVND(totalTuTra)}</div>
                </div>
            </div>
        </div>
    `;

    return `
        <div class="space-y-3.5">
            ${cardsHtml}
            ${totalBoxHtml}
        </div>
    `;
}

function hoiChiTietVoiAIBHYT(cauHoi = '') {
    dungDocKetQua();
    const q = (cauHoi || muc1LastGiaiDapNhanh?.cauHoiGoc || document.getElementById('muc1Query')?.value || '').trim();
    moPopupChatbox().then(() => {
        if (q) {
            setTimeout(() => guiChat(q), 220);
        }
    });
}

function moGuiDonHoanTienNhanh() {
    dungDocKetQua();
    switchTab('BOI_THUONG');
    if (typeof chonNhomQuyenLoi === 'function') chonNhomQuyenLoi(0, false);
}

function xemLuatGiaiDapNhanh() {
    if (!muc1LastGiaiDapNhanh?.luatDanChung) return;
    moPopupLuatTheoObj(muc1LastGiaiDapNhanh.luatDanChung, muc1LastGiaiDapNhanh.doanBoiVang, muc1LastGiaiDapNhanh.cauHoiGoc || '');
}

function renderTheGiaiDapNhanhHTML(gd) {
    if (!gd) return '';
    const isThuTucCard = Boolean(gd.laCauHoiThuTuc);
    const cl = gd.checklistGiayTo || {};
    const giayToList = (cl.giayToCanMang && cl.giayToCanMang.length > 0)
        ? cl.giayToCanMang
        : ['CCCD gắn chip hoặc ứng dụng VNeID mức độ 2 (thay thế hoàn toàn thẻ BHYT giấy)'];

    const luatObj = gd.luatDanChung;
    const contextBullets = (Array.isArray(gd.cacDongNguCanh) && gd.cacDongNguCanh.length > 0)
        ? gd.cacDongNguCanh
        : (Array.isArray(gd.cacYChinh) ? gd.cacYChinh.map(line => {
            const idxColon = line.indexOf(':');
            if (idxColon > 0 && idxColon < 65) {
                return { tuKhoaBoiDen: line.slice(0, idxColon).trim(), noiDung: line.slice(idxColon + 1).trim() };
            }
            return { tuKhoaBoiDen: 'Quy định áp dụng', noiDung: line };
        }) : []);

    const step1BgCls = gd.loaiBadge === 'warning'
        ? 'bg-amber-50/90 border border-amber-300'
        : 'bg-emerald-50/80 border border-emerald-300';
    const step1TitleCls = gd.loaiBadge === 'warning' ? 'text-amber-950' : 'text-emerald-900';
    const ctxQA = phanTichNguCanhHienThiMuc1(gd.cauHoiGoc || '', { ...gd, checklistGiayTo: cl });

    return `
        <div class="space-y-3">
            <div class="relative bg-white border-2 border-sky-300 rounded-2xl p-4 space-y-3 shadow-xs">
                <button type="button" onclick="tatKetQuaTraCuuMuc1()"
                    title="Đóng kết quả tra cứu"
                    aria-label="Đóng kết quả tra cứu"
                    class="absolute top-3 right-3 w-7 h-7 rounded-full bg-slate-100 hover:bg-rose-100 text-slate-500 hover:text-rose-700 border border-slate-200 hover:border-rose-300 flex items-center justify-center text-sm font-bold leading-none transition-colors">
                    ✕
                </button>
                <div class="flex flex-wrap justify-between items-start gap-2 pr-9 border-b border-slate-100 pb-2.5">
                    <div class="space-y-1">
                        <div class="flex flex-wrap items-center gap-1.5">
                            <span class="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10px] font-bold bg-sky-700 text-white uppercase tracking-wide">
                                📘 ${isThuTucCard ? 'Thẻ Giải Đáp Quy Định BHYT' : 'Giải đáp nhanh theo Luật BHYT'}
                            </span>
                            ${renderTagDoChinhXacAIHTML(muc1LastDanhGiaAI)}
                            ${(gd.suDungHoSoCaNhan === false || cl.laHoSoNguCanh) ? `<span class="px-2 py-0.5 rounded-full text-[10px] font-bold bg-indigo-100 text-indigo-900 border border-indigo-300">👥 ${escapeHTML(gd.nhanDoiTuongTraCuu || 'Theo ngữ cảnh — không áp hồ sơ tài khoản')}</span>` : ''}
                        </div>
                        <h3 class="font-bold text-base text-slate-950 leading-snug">${escapeHTML(gd.tieuDe)}</h3>
                    </div>
                    <span class="px-3 py-1 rounded-full text-xs font-extrabold border shrink-0 ${gd.loaiBadge === 'success' ? 'bg-emerald-100 text-emerald-900 border-emerald-300' : (gd.loaiBadge === 'warning' ? 'bg-amber-100 text-amber-950 border-amber-300' : 'bg-sky-100 text-sky-900 border-sky-300')}">
                        ${escapeHTML(gd.badgeKetLuan)}
                    </span>
                </div>

                <!-- CHỈ HIỂN THỊ CÁC MỤC PHÙ HỢP NGỮ CẢNH NGƯỜI DÙNG HỎI -->
                <div class="space-y-2.5">
                    <div class="p-3.5 rounded-xl ${step1BgCls} space-y-1">
                        <div class="text-[11px] font-bold uppercase tracking-wide ${step1TitleCls}">Chính sách &amp; Quyền lợi BHYT theo ngữ cảnh bạn hỏi</div>
                        <div class="text-sm font-extrabold text-slate-950 leading-snug">
                            ${escapeHTML(gd.ketLuanNgan)}
                        </div>
                        ${renderDanhSachDauTronNguCanhHTML(contextBullets)}
                    </div>

                    ${ctxQA.hoiVeChuyenVien ? renderBadgeBuoc2ChuyenVienHTML(cl, false) : ''}

                    ${ctxQA.hoiVeGiayTo ? `
                        <div class="p-3 rounded-xl bg-sky-50/80 border border-sky-200 space-y-1">
                            <div class="text-[11px] font-bold uppercase tracking-wide text-sky-950">Giấy tờ cần mang theo</div>
                            <ul class="space-y-1 text-xs font-semibold text-slate-950">
                                ${giayToList.map(g => `<li class="flex items-start gap-1.5"><span class="text-sky-700 shrink-0">🪪</span><span>${escapeHTML(g)}</span></li>`).join('')}
                            </ul>
                        </div>
                    ` : ''}
                </div>

                <!-- CHỈ 1 ĐIỀU LUẬT TRỌNG TÂM + BÔI VÀNG -->
                ${luatObj ? renderDieuLuatTrongTamBoxHTML(luatObj.dieu_khoan || gd.dieuLuatTrichDan, luatObj.noi_dung_quyen_loi, gd.doanBoiVang, 'xemLuatGiaiDapNhanh()') : ''}

                ${gd.coTheGuiDonHoanTien ? `
                    <div class="flex flex-wrap items-center gap-2 pt-1.5 border-t border-slate-100">
                        <button type="button" onclick="moGuiDonHoanTienNhanh()"
                            class="bg-amber-500 hover:bg-amber-600 text-white font-bold px-3.5 py-2 rounded-xl text-xs">
                            📝 Nộp đơn hoàn tiền &rarr;
                        </button>
                    </div>
                ` : ''}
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

    // Nếu là câu hỏi quy định/luật (Intent POLICY_QA) -> hiển thị thẻ "Giải đáp nhanh theo Luật BHYT" + dòng Yes/No (hoặc danh sách BV nếu đã chọn vị trí / chỉ đích danh quận)
    if (muc1LastGiaiDapNhanh) {
        panel.classList.remove('hidden');
        const noiDKQA = muc1HoSo?.noi_dang_ky_kcb || 'Nơi đăng ký BHYT ban đầu';
        const khuVucDKQA = muc1HoSo?.khu_vuc_sinh_song || '';
        const subDKQA = khuVucDKQA ? `${noiDKQA} • ${khuVucDKQA}` : noiDKQA;
        const errHtmlQA = muc1BenhVienErrorMsg
            ? `<div class="p-2.5 rounded-xl bg-amber-50 border border-amber-300 text-[11px] text-amber-950">${escapeHTML(muc1BenhVienErrorMsg)}</div>`
            : '';
        const khongDungHoSoCaNhanQA = muc1LastGiaiDapNhanh.suDungHoSoCaNhan === false || Boolean(muc1LastGiaiDapNhanh.checklistGiayTo?.laHoSoNguCanh);
        const qaCardHtml = renderTheGiaiDapNhanhHTML(muc1LastGiaiDapNhanh);

        if (muc1LocationMode && item) {
            const isExplicitQA = muc1LocationMode === 'EXPLICIT' || muc1LocationMode === 'MAP_SINGLE';
            const isRegQA = muc1LocationMode === 'BHYT_REGISTERED';
            const isGpsQA = muc1LocationMode === 'MY_GPS';
            const locSwitchQA = `
                <div class="space-y-1.5">
                    <div class="flex flex-wrap items-center justify-between gap-2 text-[11px]">
                        <button type="button" onclick="quayLaiHoiYesNoMuc1()"
                            class="px-2.5 py-1 rounded-lg font-bold text-slate-700 bg-white hover:bg-slate-100 border border-slate-300 transition-colors">
                            &larr; Quay lại chọn Có / Không
                        </button>
                        <button type="button" onclick="moPopupXacNhanTatChinhSachBV()"
                            class="text-[11px] font-semibold text-slate-500 hover:text-rose-700">
                            ✕ Tắt danh sách bệnh viện
                        </button>
                    </div>
                    ${isExplicitQA ? '' : `
                    <div class="grid grid-cols-1 sm:grid-cols-2 gap-1.5 text-[11px]">
                        <button type="button" onclick="chonViTriCuaToiMuc1()"
                            class="px-2.5 py-1.5 rounded-xl border font-semibold text-left truncate transition-all ${
                                isGpsQA ? 'bg-sky-700 text-white border-sky-700' : 'bg-white hover:bg-slate-50 text-slate-800 border-slate-300'
                            }">
                            📍 Vị trí hiện tại của tôi
                        </button>
                        ${khongDungHoSoCaNhanQA ? `
                            <button type="button" onclick="moPopupBanDoBV(79)"
                                class="px-2.5 py-1.5 rounded-xl border font-semibold text-left truncate transition-all bg-white hover:bg-slate-50 text-slate-800 border-slate-300">
                                🗺️ Chọn Quận trên Bản đồ
                            </button>
                        ` : `
                            <button type="button" onclick="chonViTriTheoBHYTMuc1()"
                                class="px-2.5 py-1.5 rounded-xl border font-semibold text-left truncate transition-all ${
                                    isRegQA ? 'bg-sky-700 text-white border-sky-700' : 'bg-white hover:bg-slate-50 text-slate-800 border-slate-300'
                                }">
                                🏥 Theo nơi ĐK BHYT ban đầu
                            </button>
                        `}
                    </div>
                    `}
                </div>
            `;
            panel.innerHTML = `
                <div class="space-y-3">
                    ${qaCardHtml}
                    ${locSwitchQA}
                    ${errHtmlQA}
                    ${renderDanhSachBenhVienXepHangHTML(item, diseaseIdx)}
                </div>
            `;
            return;
        }

        panel.innerHTML = `
            <div class="space-y-3">
                ${qaCardHtml}
                ${renderHopHoiXemBenhVienVaChinhSachHTML(khongDungHoSoCaNhanQA, subDKQA, errHtmlQA)}
            </div>
        `;
        return;
    }

    if (!item) {
        if (muc1BenhVienErrorMsg) {
            panel.classList.remove('hidden');
            panel.innerHTML = `
                <div class="p-3.5 rounded-2xl bg-amber-50 border border-amber-300 text-xs text-amber-950">
                    ${escapeHTML(muc1BenhVienErrorMsg)}
                </div>
            `;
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

    const isMultiVisit = muc1LastKetQua.length > 1;
    const summaryCardHtml = isMultiVisit
        ? renderKhungNhieuLuotKhamHTML(muc1LastKetQua, muc1LastTongUocTinh)
        : renderTheKetQua3DongChotHTML(item, diseaseIdx);

    const multiVisitHospitalSwitcherHtml = isMultiVisit ? `
        <div class="flex flex-wrap items-center gap-1.5 bg-white px-3 py-2 rounded-xl border border-slate-200 text-[11px]">
            <span class="font-bold text-slate-600 mr-1">Đối chiếu bệnh viện theo:</span>
            ${muc1LastKetQua.map((k, idx) => {
                const dat = k.trangThai === 'ĐẠT ĐIỀU KIỆN';
                const active = idx === diseaseIdx;
                return `
                    <button type="button" onclick="renderMuc1BenhVienPanel(${idx})"
                        class="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full font-bold border transition-colors ${active ? 'bg-sky-700 text-white border-sky-700' : 'bg-slate-50 text-slate-800 border-slate-300 hover:bg-slate-100'}">
                        <span class="w-2 h-2 rounded-full ${active ? 'bg-white' : (dat ? 'bg-emerald-500' : 'bg-rose-500')}"></span>
                        Lượt ${idx + 1}: ${escapeHTML((k.benh?.ten_benh || '').slice(0, 28))}
                    </button>
                `;
            }).join('')}
        </div>
    ` : '';

    // TÙY NGỮ CẢNH:
    // - Nếu người dùng ĐÃ chỉ đích danh bệnh viện hoặc quận cụ thể (EXPLICIT / MAP_SINGLE) -> xuất thẳng danh sách bệnh viện phân cấp Công lập & Tư nhân!
    // - Nếu CHƯA chỉ đích danh bệnh viện/quận -> hiện dòng câu hỏi Yes/No (chọn Yes mới liệt kê 2 lựa chọn vị trí; chọn No mở popup xác nhận tắt hay giữ)
    const khongDungHoSoCaNhan = item.suDungHoSoCaNhan === false || Boolean(item.checklistGiayTo?.laHoSoNguCanh);
    if (!muc1LocationMode) {
        panel.innerHTML = `
            <div class="space-y-3">
                ${summaryCardHtml}
                ${renderHopHoiXemBenhVienVaChinhSachHTML(khongDungHoSoCaNhan, subDK, errHtml)}
            </div>
        `;
        return;
    }

    const isExplicitDistrictOrHospital = muc1LocationMode === 'EXPLICIT' || muc1LocationMode === 'MAP_SINGLE';
    const isReg = muc1LocationMode === 'BHYT_REGISTERED';
    const isGps = muc1LocationMode === 'MY_GPS';
    const locationSwitchHtml = `
        <div class="space-y-1.5">
            <div class="flex flex-wrap items-center justify-between gap-2 text-[11px]">
                <button type="button" onclick="quayLaiHoiYesNoMuc1()"
                    class="px-2.5 py-1 rounded-lg font-bold text-slate-700 bg-white hover:bg-slate-100 border border-slate-300 transition-colors">
                    &larr; Quay lại chọn Có / Không
                </button>
                <button type="button" onclick="moPopupXacNhanTatChinhSachBV()"
                    class="text-[11px] font-semibold text-slate-500 hover:text-rose-700">
                    ✕ Tắt danh sách bệnh viện
                </button>
            </div>
            ${isExplicitDistrictOrHospital ? '' : `
            <div class="grid grid-cols-1 sm:grid-cols-2 gap-1.5 text-[11px]">
                <button type="button" onclick="chonViTriCuaToiMuc1()"
                    class="px-2.5 py-1.5 rounded-xl border font-semibold text-left truncate transition-all ${
                        isGps
                            ? 'bg-sky-700 text-white border-sky-700'
                            : 'bg-white hover:bg-slate-50 text-slate-800 border-slate-300'
                    }">
                    📍 Vị trí hiện tại của tôi
                </button>
                ${khongDungHoSoCaNhan ? `
                    <button type="button" onclick="moPopupBanDoBV(79)"
                        class="px-2.5 py-1.5 rounded-xl border font-semibold text-left truncate transition-all bg-white hover:bg-slate-50 text-slate-800 border-slate-300">
                        🗺️ Chọn Quận trên Bản đồ
                    </button>
                ` : `
                    <button type="button" onclick="chonViTriTheoBHYTMuc1()"
                        class="px-2.5 py-1.5 rounded-xl border font-semibold text-left truncate transition-all ${
                            isReg
                                ? 'bg-sky-700 text-white border-sky-700'
                                : 'bg-white hover:bg-slate-50 text-slate-800 border-slate-300'
                        }">
                        🏥 Theo nơi ĐK BHYT ban đầu
                    </button>
                `}
            </div>
            `}
        </div>
    `;

    panel.innerHTML = `
        <div class="space-y-3">
            ${summaryCardHtml}
            ${locationSwitchHtml}
            ${multiVisitHospitalSwitcherHtml}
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
    dungDocKetQua();
    anGoiYCauHoiMuc1();
    const fromMapSelect = Boolean(opts && opts.fromMapSelect);
    const keepLocationMode = Boolean(opts && opts.keepLocationMode);
    const isMapSingleMode = fromMapSelect || (keepLocationMode && muc1LocationMode === 'MAP_SINGLE');
    const cccd = currentUser?.ma_lien_ket || '';
    const query = document.getElementById('muc1Query').value.trim();
    const maBenh = document.getElementById('muc1SelectBenh').value;
    const benhDropdownObj = maBenh ? (muc1BenhList.find(b => b.ma_benh === maBenh) || null) : null;
    const activeBvPre = isMapSingleMode
        ? (muc1SelectedCustomBV || muc1BVList.find(b => b.ma_bv === muc1SelectedBV) || null)
        : null;
    const hinhThuc = capNhatCheDoKhamThongMinh(query, benhDropdownObj, !keepLocationMode, activeBvPre);
    const laCapCuu = Boolean(document.getElementById('muc1CapCuu')?.checked);
    const khamKhacDiaGioi = Boolean(document.getElementById('muc1KhacDiaGioi')?.checked);

    const container = document.getElementById('muc1KetQuaContainer');
    if (!keepLocationMode) {
        muc1LastGiaiDapNhanh = null;
        muc1LastDanhGiaAI = null;
        muc1BenhVienErrorMsg = '';
        muc1BenhVienLoadingMsg = '';
        muc1OwnershipFilter = 'ALL';
        muc1HospitalPromptState = 'ASK';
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
        capNhatBangTrangThaiMuc1('LOADING', { benhObj: benhDropdownObj, selectedBV: activeBvPre });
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

        const payloadBase = {
            maDinhDanh: cccd,
            query,
            maBenh: maBenh || null,
            maBv: (isFreshTextSearch || activeLocMode) ? null : muc1SelectedBV,
            customBV: (isFreshTextSearch || activeLocMode) ? null : muc1SelectedCustomBV,
            khuVuc: sendKhuVuc,
            userLat: sendLat,
            userLon: sendLon,
            fromMapSelect: isMapSingleMode,
            locationMode: activeLocMode,
            hinhThuc,
            laCapCuu,
            khamKhacDiaGioi,
            mucHuongGiaLap: (muc1HoSo && muc1HoSo.ma_the_bhyt) ? null : muc1MucHuongGiaLap
        };

        // Nhịp 1: Kiểm tra kho dữ liệu chuẩn trước (allowTier3AI: false); nếu độ phủ < 65% -> tự động chuyển sang loading Giải pháp 3 AI!
        const res = await fetch('/api/muc1/de-xuat-quyen-loi', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                ...payloadBase,
                allowTier3AI: Boolean(keepLocationMode || fromMapSelect || opts.forceTier3AI)
            })
        });
        let data = await res.json();

        if (data && data.canGiaiPhap3AI) {
            muc1BenhVienLoadingMsg = '✨ Tình huống này chưa có đủ dữ liệu chuẩn — Đang tự động chuyển sang Giải pháp 3 (AI phân tích & đề xuất theo ngữ cảnh)...';
            renderMuc1BenhVienPanel();
            capNhatBangTrangThaiMuc1('LOADING_AI', { benhObj: benhDropdownObj, selectedBV: activeBvPre });

            const resTier3 = await fetch('/api/muc1/de-xuat-quyen-loi', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    ...payloadBase,
                    allowTier3AI: true
                })
            });
            data = await resTier3.json();
        }

        muc1BenhVienLoadingMsg = '';
        if (data.error) {
            muc1BenhVienErrorMsg = `Không thể tra cứu lúc này: ${data.error}`;
            renderMuc1BenhVienPanel();
            return;
        }

        // Cập nhật đồng hồ giờ Việt Nam & Tag % chính xác ngữ cảnh AI trả về từ máy chủ
        if (data.gioVietNam) capNhatDongHoVietNam(data.gioVietNam);
        if (data.danhGiaNguCanhAI) {
            muc1LastDanhGiaAI = data.danhGiaNguCanhAI;
            taiLichSuTraCuuMuc1();
        }

        // INTENT ROUTING: Câu hỏi quy định / Luật BHYT -> Hiển thị ngay thẻ "Giải đáp nhanh theo Luật BHYT"
        // Nếu người dùng đã chỉ đích danh bệnh viện/quận HOẶC chọn Yes -> Vị trí -> hiển thị luôn danh sách bệnh viện tương ứng!
        if (data.intent === 'POLICY_QA' && data.giaiDapNhanh) {
            muc1LastKetQua = data.ketQua || [];
            muc1LastGiaiDapNhanh = data.giaiDapNhanh;
            muc1LastDetectedDistrict = data.quanPhatHien || data.benhVienPhatHien?.ten_benh_vien || '';
            muc1PreviewedHospitals = new Set();
            if (!keepLocationMode) {
                muc1LocationMode = fromMapSelect ? 'MAP_SINGLE' : null;
                muc1HospitalPromptState = 'ASK';
            }
            muc1BenhVienErrorMsg = '';
            if (data.laCapCuu) {
                const cbCC = document.getElementById('muc1CapCuu');
                if (cbCC) cbCC.checked = true;
            }
            const bvPolicy = isMapSingleMode
                ? (data.selectedBV || muc1SelectedCustomBV || muc1BVList.find(b => b.ma_bv === muc1SelectedBV) || null)
                : (data.benhVienPhatHien ? data.selectedBV : null);
            capNhatCheDoKhamThongMinh(query, null, Boolean(data.laCapCuu) || !keepLocationMode, bvPolicy);
            document.getElementById('muc1CheDoNote')?.classList.add('hidden');
            renderMuc1BenhVienPanel();
            capNhatBangTrangThaiMuc1(data.giaiPhap3AI ? 'DONE_AI' : 'DONE_DB', {
                selectedBV: bvPolicy,
                khongDungHoSoCaNhan: data.suDungHoSoCaNhan === false
            });
            return;
        }
        muc1LastGiaiDapNhanh = null;

        // Chặn & thông báo rõ nếu người dùng nhập từ ngữ KHÔNG liên quan đến bệnh lý / chính sách y tế
        if (data.khongPhuHopYTe) {
            muc1LastKetQua = [];
            muc1LocationMode = null;
            muc1BenhVienErrorMsg = data.thongBaoKhongPhuHop || 'Nội dung chưa rõ bệnh lý hoặc tên bệnh viện. Vui lòng nhập lại.';
            capNhatBannerBenhVienDangChon();
            renderMuc1BenhVienPanel();
            capNhatBangTrangThaiMuc1('ERROR', { errorText: 'Nội dung ngoài phạm vi Y tế / BHYT' });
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
        muc1LastTongUocTinh = data.tongUocTinhNhieuLuot || null;
        if (!keepLocationMode) muc1CollapsedLuotSet = new Set();
        muc1PreviewedHospitals = new Set();
        const first = muc1LastKetQua[0];

        // Áp dụng nhận diện & khóa cứng Ngoại trú / Nội trú theo bệnh và cơ sở y tế (khi tìm từ Map hoặc chỉ đích danh cơ sở)
        const bvForLock = (isMapSingleMode || Boolean(data.benhVienPhatHien))
            ? (data.selectedBV || muc1SelectedCustomBV || muc1BVList.find(b => b.ma_bv === muc1SelectedBV) || null)
            : null;
        capNhatCheDoKhamThongMinh(query, first?.benh || benhDropdownObj, !keepLocationMode, bvForLock);
        document.getElementById('muc1CheDoNote')?.classList.add('hidden');

        // Luôn quay về bước hỏi Yes / No cho phần Bản đồ & danh sách bệnh viện (chỉ mở thẳng khi user bấm "Chọn cơ sở" trực tiếp trên Bản đồ)
        muc1LastDetectedDistrict = data.quanPhatHien || data.benhVienPhatHien?.ten_benh_vien || '';
        if (!keepLocationMode) {
            muc1LocationMode = fromMapSelect ? 'MAP_SINGLE' : null;
            muc1HospitalPromptState = 'ASK';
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
        capNhatBangTrangThaiMuc1(data.giaiPhap3AI ? 'DONE_AI' : 'DONE_DB', {
            benhObj: first?.benh || benhDropdownObj,
            selectedBV: data.selectedBV || bvForLock,
            itemObj: first,
            khongDungHoSoCaNhan: data.suDungHoSoCaNhan === false
        });
    } catch (err) {
        muc1BenhVienLoadingMsg = '';
        muc1BenhVienErrorMsg = `Không thể kết nối lúc này: ${err.message}`;
        renderMuc1BenhVienPanel();
        capNhatBangTrangThaiMuc1('ERROR', { errorText: 'Lỗi kết nối máy chủ' });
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

    const activeContextQuery = String((muc1LastKetQua.length > 1 ? item.tuKhoaNguCanhRieng : '') || item.tuKhoaNguCanhRieng || item.cauHoiGoc || document.getElementById('muc1Query')?.value || bvItem.benh?.ten_benh || '').trim();
    const sectionsHtml = pv.cacMucChinhSach.map((sec, sIdx) => {
        const isFocusSec = sIdx === focusSecIdx;
        return `
            <div class="p-4 rounded-xl border ${sIdx > 0 ? 'border-amber-300 bg-amber-50/70' : 'border-slate-300 bg-white'} space-y-2">
                <h4 class="font-bold text-[16px] uppercase text-black leading-snug">
                    ${escapeHTML(sec.muc)}
                </h4>
                <div class="text-[15.5px] leading-7 text-black">
                    ${renderNoiDungVanBanCoCauTruc(sec.noiDung, sec.doanBoiVang, isFocusSec, activeContextQuery)}
                </div>
            </div>
        `;
    }).join('');

    const surgeryNote = pv.ghiChuPhauThuat ? `
        <div class="p-3.5 rounded-xl bg-red-50/80 border-l-4 border-red-600 text-[15.5px] text-red-700 font-medium leading-7 text-left">
            <strong class="font-extrabold text-red-700 text-[18px]">* Lưu ý phẫu thuật / thiết bị y tế:</strong> ${escapeHTML(pv.ghiChuPhauThuat)}
        </div>
    ` : '';

    // Khung hình chữ nhật bo tròn: Kết quả tính toán đề xuất % chi trả BHYT (chỉ hiện các mục đúng ngữ cảnh, không rập khuôn)
    const datDK = bvItem.trangThai === 'ĐẠT ĐIỀU KIỆN';
    const cheDoLabel = bvItem.laCapCuu
        ? 'Cấp cứu'
        : (bvItem.hinhThuc === 'NGOAI_TRU' ? 'Ngoại trú' : 'Nội trú');
    const ctxPopup = phanTichNguCanhHienThiMuc1(item.cauHoiGoc || '', bvItem);
    const gmapsUrl = bvItem.benhVien?.google_maps_uri || taoLinkGoogleMapsClient(bvItem.benhVien || {});

    const contextTags = [];
    if (ctxPopup.hoiVeCheDoKham) {
        contextTags.push(`<span class="px-2 py-0.5 rounded bg-white border border-slate-300 font-bold text-black">Chế độ: ${escapeHTML(cheDoLabel)}</span>`);
    }
    if (ctxPopup.hoiVeChuyenVien) {
        contextTags.push(`<span class="px-2 py-0.5 rounded bg-sky-50 border border-sky-300 font-bold text-sky-950">${escapeHTML(bvItem.capChuyenMon2025 || layNhanCapChuyenMon2025Client(bvItem.benhVien || {}))}</span>`);
        contextTags.push(`<span class="px-2 py-0.5 rounded bg-white border border-slate-300 font-bold text-black">${escapeHTML(bvItem.nhanTuyen || '')}</span>`);
        if (bvItem.laBenhHiemNgheo) contextTags.push('<span class="px-2 py-0.5 rounded bg-emerald-50 border border-emerald-300 font-bold text-emerald-900">🩺 Nhóm 62 bệnh hiếm (TT 01/2025)</span>');
        if (bvItem.khamKhacDiaGioi) contextTags.push('<span class="px-2 py-0.5 rounded bg-sky-50 border border-sky-300 font-bold text-sky-900">📍 Khám khác nơi ở</span>');
    }
    if (ctxPopup.hoiVeCongLapTuNhan && bvItem.nhanHangCoSo) {
        contextTags.push(`<span class="px-2 py-0.5 rounded bg-white border border-slate-300 font-bold text-black">${escapeHTML(bvItem.nhanHangCoSo)}</span>`);
    }

    const khungGiaHtml = ctxPopup.hoiVeCongLapTuNhan
        ? (Number(bvItem.chenhLechDichVu) > 0
            ? `<div class="px-3 py-2 rounded-xl bg-amber-50 border border-amber-300 text-xs text-black leading-relaxed">
                    <strong class="font-bold text-black">Phân tách chi phí tại ${escapeHTML(bvItem.nhanHangCoSo || 'cơ sở ngoài công lập')}:</strong>
                    Khung giá BHYT <strong>${formatVND(bvItem.chiPhiKhungBHYT)}</strong> (Quỹ trả ${formatVND(bvItem.tienBHYTTra)}, bạn cùng chi trả ${formatVND(bvItem.tienCungChiTraBHYT)})
                    + Chênh lệch dịch vụ ngoài khung BHYT <strong>${formatVND(bvItem.chenhLechDichVu)}</strong> (người bệnh tự thanh toán).
               </div>`
            : (bvItem.moTaGiaHangCoSo
                ? `<div class="text-xs text-slate-800"><strong class="font-bold text-black">Khung giá áp dụng:</strong> ${escapeHTML(bvItem.moTaGiaHangCoSo)}</div>`
                : ''))
        : '';

    const ketQuaDeXuatBox = `
        <div class="p-4 rounded-2xl border-2 ${datDK ? 'border-slate-800 bg-slate-50' : 'border-rose-300 bg-rose-50/40'} space-y-3 text-left">
            <div class="flex flex-wrap justify-between items-start gap-2">
                <div class="space-y-1">
                    <div class="font-bold text-[15px] uppercase text-black">
                        Kết quả tính toán đề xuất chi trả BHYT
                    </div>
                    <div class="text-sm font-bold text-black">
                        ${escapeHTML(bvItem.benhVien?.ten_benh_vien || '')}
                    </div>
                    ${contextTags.length > 0 ? `<div class="flex flex-wrap items-center gap-1.5 text-xs text-slate-800 pt-0.5">${contextTags.join('')}</div>` : ''}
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

            ${khungGiaHtml}

            ${ctxPopup.hoiVeGiayTo ? renderChecklistGiayToHTML(bvItem) : ''}

            <div class="flex flex-wrap justify-between items-center gap-2 text-xs text-slate-800">
                <span><strong class="font-bold text-black">Công thức:</strong> ${escapeHTML(bvItem.congThucTyLe || `${bvItem.tyLeBHYT}%`)}.</span>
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

const BANG_TRANG_40_VBHN_CLIENT = {
    12: 5, 13: 7, 14: 8, 15: 9, 16: 10, 17: 11, 18: 11, 19: 12, 20: 12,
    21: 13, 22: 14, 23: 18, 24: 19, 25: 19, 26: 19, 27: 20, 28: 21,
    29: 22, 30: 23, 31: 24, 32: 25, 33: 26, 36: 27, 37: 28, 49: 33
};

function lamSachChinhTaClient(text = '') {
    return String(text || '')
        .replace(/\bzdj[ęe]ci[ae]\b/gi, 'ảnh')
        .replace(/\b(?:photo|picture|image)\b/gi, 'ảnh')
        .replace(/khác địa giới/gi, 'khác nơi ở')
        .replace(/\s{2,}/g, ' ')
        .trim();
}

function dinhDangMaDieuLuat(ma, fallbackDieuKhoan = '') {
    const code = String(ma || '').trim().toUpperCase();
    if (code === 'LUAT_22_TRAI_TUYEN') return 'Khoản 1, 4 Điều 22';
    if (code === 'LUAT_19_26') return 'Điều 16, 19, 26';
    const mCode = code.match(/^LUAT_(\d+)/);
    if (mCode) return `Điều ${mCode[1]}`;
    const fb = String(fallbackDieuKhoan || '');
    const mFb = fb.match(/(?:Khoản\s+(\d+(?:\s*,\s*\d+)?)\s+)?Điều\s+(\d+)/i);
    if (mFb) {
        return mFb[1] ? `Khoản ${mFb[1].replace(/\s+/g, ' ').trim()} Điều ${mFb[2]}` : `Điều ${mFb[2]}`;
    }
    if (!code || code === 'LUAT_AI') return 'Luật BHYT';
    return String(ma);
}

function xacDinhTrangTheoDieu40VBHN(luat) {
    if (!luat) return null;
    const text = `${luat.dieu_khoan || ''} ${luat.nhan_dieu_luat || ''} ${luat.ma_dieu_luat || ''}`;
    const mDieu = text.match(/Điều\s+(\d+)/i) || text.match(/LUAT_(\d+)/i);
    if (mDieu) {
        const soDieu = Number(mDieu[1]);
        if (BANG_TRANG_40_VBHN_CLIENT[soDieu]) return BANG_TRANG_40_VBHN_CLIENT[soDieu];
    }
    if (Number.isFinite(Number(luat.so_trang)) && Number(luat.so_trang) > 0 && String(luat.ma_dieu_luat || '').toUpperCase() !== 'LUAT_AI') {
        return Number(luat.so_trang);
    }
    return null;
}

function chuanHoaNhanDieuTrongChuoi(str, fallbackDieuKhoan = '') {
    const nhanFb = dinhDangMaDieuLuat('', fallbackDieuKhoan);
    return String(str || '')
        .replace(/LUAT_22_TRAI_TUYEN/gi, 'Khoản 1, 4 Điều 22')
        .replace(/LUAT_19_26/gi, 'Điều 16, 19, 26')
        .replace(/LUAT_AI/gi, nhanFb)
        .replace(/LUAT_(\d+)/gi, 'Điều $1');
}

function renderCanCuPhapLyKemLink(tuKhoaText) {
    const el = document.getElementById('popupTuKhoa');
    if (!el) return;
    const cleanText = lamSachChinhTaClient(chuanHoaNhanDieuTrongChuoi(tuKhoaText || '')).replace(/[.,;:\s]+$/, '');
    const prefix = cleanText ? `${escapeHTML(cleanText)} — ` : '';
    el.innerHTML = `${prefix}<span class="not-italic text-slate-700">${prefix ? 'hoặc ' : ''}<a href="${LINK_CONG_BAO_40_VBHN}" target="_blank" rel="noopener noreferrer" class="text-sky-800 hover:text-sky-950 underline font-semibold">xem đầy đủ văn bản BHYT</a></span>`;
}

function moPopupLuatMuc1(idx) {
    moPopupPreviewChinhSach(idx, 0);
}

function moPopupLuatTheoObj(luat, doanBoiVang, contextQuery = '') {
    if (!luat) return;
    const headerEl = document.getElementById('popupLuatHeaderTitle');
    if (headerEl) headerEl.innerText = '📄 Trích Lục Văn Bản Luật BHYT';
    const dieuKhoanClean = lamSachChinhTaClient(luat.dieu_khoan || 'Luật BHYT (40/VBHN-VPQH)');
    const nhanDieu = luat.nhan_dieu_luat || dinhDangMaDieuLuat(luat.ma_dieu_luat, dieuKhoanClean);
    const soTrang = xacDinhTrangTheoDieu40VBHN(luat);
    document.getElementById('popupSoTrang').innerText = soTrang
        ? `Công báo 40/VBHN-VPQH — Trang ${soTrang} (${nhanDieu})`
        : `Công báo 40/VBHN-VPQH — ${nhanDieu}`;
    document.getElementById('popupTenDieu').innerText = dieuKhoanClean;
    renderCanCuPhapLyKemLink(luat.tu_khoa || dieuKhoanClean);
    const rawLawText = lamSachChinhTaClient(luat.noi_dung_quyen_loi || '');
    const cleanHi = lamSachChinhTaClient(doanBoiVang || '');
    document.getElementById('popupNoiDungDayDu').innerHTML = `
        <div class="p-4 rounded-xl border border-amber-300 bg-amber-50/70 space-y-2.5">
            ${renderNoiDungVanBanCoCauTruc(rawLawText, cleanHi, true, contextQuery)}
        </div>
    `;
    openModal('modalLuatBHYT');
    setTimeout(() => {
        const focusMark = document.querySelector('#popupNoiDungDayDu mark[data-focus-mark="true"]') || document.querySelector('#popupNoiDungDayDu mark');
        if (focusMark) {
            focusMark.scrollIntoView({ behavior: 'smooth', block: 'center' });
        }
    }, 120);
}


// === CHATBOX AI GEMINI CHUYÊN SÂU QUYỀN LỢI BHYT (POPUP 2 — 4 TRỤ CỘT + RÀO CHẮN 115/PII) ===
let chatHistory = [];
let chatRepliesCache = [];
let chatInitialized = false;
let chatSessionId = 'chat_' + Date.now();
let chatActiveMode = '';

function moChatboxSoanDon() {
    chatActiveMode = 'SOAN_DON';
    moPopupChatbox().then(() => {
        const chatBox = document.getElementById('chatBox');
        if (chatBox) {
            chatBox.innerHTML += `
                <div class="flex items-start gap-2.5">
                    <div class="w-7 h-7 rounded-full bg-teal-700 text-white flex items-center justify-center text-xs shrink-0">📝</div>
                    <div class="bg-teal-50 border border-teal-200 text-teal-950 p-3 rounded-2xl rounded-tl-sm max-w-[90%] text-xs leading-relaxed space-y-1">
                        <div class="font-bold">Chế độ Phỏng vấn &amp; Soạn đơn chuẩn hành chính đã bật!</div>
                        <div>Hãy kể ngắn gọn sự việc bạn gặp phải (VD: <em>"Bị từ chối BHYT khi cấp cứu tại BV..."</em>, <em>"Bệnh viện hết thuốc bắt tự mua ngoài hết 3 triệu..."</em>) — mình sẽ tự chọn đúng nhóm đơn, trích dẫn điều luật và soạn sẵn nội dung đổ thẳng vào Form Tab 2.</div>
                    </div>
                </div>`;
            chatBox.scrollTop = chatBox.scrollHeight;
        }
        setTimeout(() => document.getElementById('chatInput')?.focus(), 120);
    });
}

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
    chatSessionId = 'chat_' + Date.now();
    chatActiveMode = '';
    const hoTen = currentUser?.ho_ten || 'bạn';
    const theInfo = muc1HoSo
        ? `Thẻ của bạn: <strong class="text-slate-950">hưởng ${muc1HoSo.muc_huong_co_ban}%</strong> • Nơi ĐK ban đầu: <strong class="text-slate-950">${escapeHTML(muc1HoSo.noi_dang_ky_kcb)}</strong>${muc1HoSo.du_5_nam_lien_tuc ? ' • <strong class="text-slate-950">Đủ 5 năm liên tục</strong>' : ''}.`
        : 'Bạn có thể hỏi bất kỳ tình huống khám chữa bệnh hoặc quyền lợi BHYT nào.';

    const chatBox = document.getElementById('chatBox');
    chatBox.innerHTML = `
        <div class="flex items-start gap-2.5">
            <div class="w-7 h-7 rounded-full bg-slate-900 text-white flex items-center justify-center text-xs shrink-0">✨</div>
            <div class="bg-slate-50 border border-slate-200 text-slate-700 p-3.5 rounded-2xl rounded-tl-sm max-w-[90%] text-xs leading-relaxed space-y-1.5">
                <div>Xin chào <strong class="text-slate-950">${escapeHTML(hoTen)}</strong>! Mình là <strong class="text-slate-950">Trợ lý Hồ sơ &amp; Y tế AI</strong>.</div>
                <div>${theInfo}</div>
                <div>Mình hỗ trợ 4 việc chuyên sâu: <strong class="text-slate-950">① Giải mã 112 quy định BHYT (RAG)</strong> • <strong class="text-slate-950">② Lọc 145 BV TP.HCM đa điều kiện</strong> • <strong class="text-slate-950">③ Soạn đơn hành chính &amp; Kiểm tra tiến độ đơn</strong> • <strong class="text-slate-950">④ Cảnh báo Cấp cứu 115 &amp; Bảo mật che PII</strong>.</div>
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
                sessionId: chatSessionId,
                mode: chatActiveMode,
                history: chatHistory
            })
        });
        chatActiveMode = '';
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

        // Khối 0: Cảnh báo khẩn cấp 115 (nếu kích hoạt Rào chắn 115)
        const canhBao115Html = data.canhBao115?.kichHoat ? `
            <div class="p-3.5 rounded-xl bg-rose-600 text-white border-2 border-rose-800 space-y-2 shadow-sm">
                <div class="flex flex-wrap items-center justify-between gap-2">
                    <div class="font-extrabold text-sm flex items-center gap-1.5">
                        <span>🚨</span>
                        <span>${escapeHTML(data.canhBao115.thongDiepKhan || 'GỌI NGAY 115!')}</span>
                    </div>
                    <a href="tel:115" class="bg-white hover:bg-rose-50 text-rose-700 font-extrabold px-3.5 py-1.5 rounded-lg text-xs shadow-2xs shrink-0">
                        📞 Gọi 115 ngay
                    </a>
                </div>
                <div class="text-[11px] bg-rose-700/70 rounded-lg px-2.5 py-1.5 leading-relaxed">
                    <strong>⚖️ ${escapeHTML(data.canhBao115.quyenLoiDieu28 || 'Điều 28 Luật BHYT: Cấp cứu 24/7 hưởng đúng tuyến tại mọi bệnh viện.')}</strong>
                </div>
            </div>
        ` : '';

        // Khối 1: Tóm tắt chi phí (nếu có)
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

        // Khối 2: Trích dẫn Luật & RAG (từ kho 112 quy_dinh_bhyt)
        const ragCardHtml = (data.trichDanLuat && !data.laNgoaiPhamVi) ? `
            <div class="p-2.5 rounded-xl bg-amber-50/85 border border-amber-300 space-y-1.5 text-[11px]">
                <div class="flex flex-wrap items-center justify-between gap-1.5">
                    <span class="font-bold text-amber-950">⚖️ Căn cứ RAG: ${escapeHTML(data.trichDanLuat.trichDanNguon || data.trichDanLuat.maDieuLuat)}</span>
                    ${data.luatKhop ? `<button type="button" onclick="moPopupLuatTuChat(${replyIdx})" class="text-sky-800 hover:underline font-bold">Xem bản trích lục &rarr;</button>` : ''}
                </div>
                <div class="font-semibold text-slate-950">${escapeHTML(data.trichDanLuat.tieuDe || '')}</div>
                <div class="text-slate-800 leading-relaxed line-clamp-3">${escapeHTML(data.trichDanLuat.noiDung || '')}</div>
            </div>
        ` : '';

        // Khối 3: Bệnh viện lọc đa điều kiện / Cấp cứu 24/7 + Chỉ đường Google Maps & Bản đồ
        const bvList = Array.isArray(data.benhVienGoiY) && data.benhVienGoiY.length > 0
            ? data.benhVienGoiY
            : (Array.isArray(data.benhVienDeXuat) ? data.benhVienDeXuat : []);
        const hospitalsHtml = bvList.length > 0 ? `
            <div class="space-y-1.5 pt-1">
                <div class="flex flex-wrap items-center justify-between gap-1.5">
                    <div class="text-[11px] font-bold text-slate-950 uppercase">
                        ${data.canhBao115?.kichHoat ? '🚑 3 Bệnh viện Cấp cứu 24/7 gần nhất' : '🏥 Cơ sở y tế phù hợp & Chỉ đường'}
                    </div>
                    ${data.boLocDaApDung?.moTa ? `<span class="text-[10px] px-2 py-0.5 rounded-full bg-sky-50 text-sky-900 border border-sky-200 font-semibold">${escapeHTML(data.boLocDaApDung.moTa)}</span>` : ''}
                </div>
                ${bvList.map((bv, bvIdx) => `
                    <div class="p-2.5 rounded-xl border ${data.canhBao115?.kichHoat ? 'border-rose-300 bg-rose-50/40' : 'border-slate-200 bg-slate-50/70'} flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                        <div class="space-y-1 min-w-0">
                            <div class="flex flex-wrap items-center gap-1.5">
                                <span class="font-bold text-slate-950 text-xs">${escapeHTML(bv.tenBenhVien)}</span>
                                ${bv.capChuyenMon ? `<span class="px-1.5 py-0.5 rounded bg-white border border-slate-200 text-[10px] font-semibold text-slate-700">Cấp ${escapeHTML(bv.capChuyenMon)}</span>` : ''}
                                ${bv.congLap === true ? '<span class="px-1.5 py-0.5 rounded bg-sky-50 border border-sky-200 text-[10px] font-bold text-sky-900">Công lập</span>' : (bv.congLap === false ? '<span class="px-1.5 py-0.5 rounded bg-violet-50 border border-violet-200 text-[10px] font-bold text-violet-900">Tư nhân</span>' : '')}
                                ${bv.coKhamThu7 ? '<span class="px-1.5 py-0.5 rounded bg-emerald-50 border border-emerald-200 text-[10px] font-bold text-emerald-800">Khám Thứ 7</span>' : ''}
                                ${bv.coCapCuu247 ? '<span class="px-1.5 py-0.5 rounded bg-rose-50 border border-rose-200 text-[10px] font-bold text-rose-800">Cấp cứu 24/7</span>' : ''}
                            </div>
                            <div class="text-[11px] text-slate-700">
                                <strong class="text-emerald-800">${escapeHTML(bv.mucHuongUocTinh || bv.tuyenKham)}</strong>
                                ${bv.khoangCachKm !== null && bv.khoangCachKm !== undefined ? ` • Cách ${bv.khoangCachKm} km` : ''}
                            </div>
                            ${bv.diaChi ? `<div class="text-[10px] text-slate-500">${escapeHTML(bv.diaChi)}</div>` : ''}
                            ${Array.isArray(bv.chuyenKhoa) && bv.chuyenKhoa.length ? `<div class="text-[10px] text-slate-600">Chuyên khoa: ${escapeHTML(bv.chuyenKhoa.slice(0, 4).join(', '))}</div>` : ''}
                        </div>
                        <div class="flex items-center gap-1.5 shrink-0">
                            <a href="${escapeHTML(bv.googleMapsUrl)}" target="_blank" rel="noopener noreferrer"
                                class="bg-sky-700 hover:bg-sky-800 text-white font-semibold px-3 py-1.5 rounded-lg text-[11px] whitespace-nowrap">
                                📍 Chỉ đường
                            </a>
                            <button type="button" onclick="moBanDoTuChat(${replyIdx}, ${bvIdx})"
                                class="bg-white hover:bg-slate-100 text-slate-800 border border-slate-300 font-medium px-2.5 py-1.5 rounded-lg text-[11px] whitespace-nowrap">
                                Mở bản đồ
                            </button>
                        </div>
                    </div>
                `).join('')}
            </div>
        ` : '';

        // Khối 4: Tiến độ đơn thư cá nhân (Chống IDOR)
        const tienDoHtml = (Array.isArray(data.tienDoDonThu) && data.tienDoDonThu.length > 0) ? `
            <div class="space-y-1.5 pt-1">
                <div class="text-[11px] font-bold text-slate-950 uppercase">📋 Tiến độ đơn thư của bạn (Xác thực chính chủ)</div>
                ${data.tienDoDonThu.map(d => `
                    <div class="p-2.5 rounded-xl border border-slate-200 bg-slate-50 space-y-1 text-[11px]">
                        <div class="flex flex-wrap items-center justify-between gap-1.5">
                            <span class="font-extrabold text-sky-900">${escapeHTML(d.maDonThu)}</span>
                            <span class="px-2 py-0.5 rounded-full text-[10px] font-bold bg-sky-100 text-sky-900 border border-sky-200">${escapeHTML(d.trangThai)}</span>
                        </div>
                        <div class="font-semibold text-slate-900">${escapeHTML(d.tieuDe)}</div>
                        <div class="text-slate-600">Cán bộ thụ lý: <strong>${escapeHTML(d.canBoThuLy)}</strong> • Hạn SLA: <strong>${d.slaToiDaNgay} ngày</strong> (đã qua ${d.soNgayDaQua} ngày)</div>
                        <div class="text-slate-700 bg-white border border-slate-200 rounded-lg px-2 py-1">Nhật ký mới nhất: ${escapeHTML(d.buocMoiNhat)}</div>
                    </div>
                `).join('')}
            </div>
        ` : '';

        // Khối 5: Dự thảo đơn chuẩn hành chính + nút 1-click "Điền thẳng vào Form Tab 2"
        const duThao = data.duThaoDonThu || null;
        const loaiDon = duThao ? duThao.nhomDon : (data.trangThaiThamDinh === 'DU_DIEU_KIEN_NOP_PHIEU' ? data.phanLoai?.loaiDon : null);
        const duThaoHtml = duThao ? `
            <div class="p-3 rounded-xl bg-teal-50/90 border-2 border-teal-300 space-y-2 text-[11px]">
                <div class="flex flex-wrap items-center justify-between gap-1.5">
                    <span class="font-extrabold text-teal-950 uppercase">✍️ Dự thảo đơn chuẩn hành chính</span>
                    <span class="px-2 py-0.5 rounded-full text-[10px] font-bold ${duThao.mucDoKhanCap === 'KHAN_CAP' ? 'bg-rose-600 text-white' : (duThao.mucDoKhanCap === 'CAO' ? 'bg-amber-500 text-slate-950' : 'bg-teal-100 text-teal-900')}">
                        Mức độ: ${duThao.mucDoKhanCap === 'KHAN_CAP' ? 'KHẨN CẤP' : (duThao.mucDoKhanCap === 'CAO' ? 'Ưu tiên cao' : 'Bình thường')}
                    </span>
                </div>
                <div class="space-y-0.5 text-slate-800">
                    <div><strong>Nhóm đơn (tự phân loại):</strong> ${escapeHTML(duThao.nhomDon)}</div>
                    <div><strong>Cơ quan tiếp nhận:</strong> ${escapeHTML(duThao.coQuanTiepNhan)}</div>
                    <div><strong>Tiêu đề dự thảo:</strong> ${escapeHTML(duThao.tieuDe)}</div>
                </div>
                <pre class="whitespace-pre-wrap font-sans text-[11px] text-slate-800 bg-white border border-teal-200 rounded-lg p-2.5 max-h-40 overflow-y-auto leading-relaxed">${escapeHTML(duThao.noiDungChuan)}</pre>
                <div class="flex flex-wrap items-center gap-2 pt-0.5">
                    <button type="button" onclick="dienThangDuThaoVaoFormTab2(${replyIdx})"
                        class="bg-teal-800 hover:bg-teal-900 text-white font-bold px-3.5 py-2 rounded-xl text-xs shadow-2xs">
                        📝 Điền thẳng vào Form Tab 2 &rarr;
                    </button>
                </div>
            </div>
        ` : (data.lyDoAnNutNop ? `<div class="text-[11px] text-slate-600 bg-slate-50 border border-slate-200 rounded-lg px-2.5 py-1.5">${escapeHTML(data.lyDoAnNutNop)}</div>` : '');

        chatBox.innerHTML += `
            <div class="flex items-start gap-2.5">
                <div class="w-7 h-7 rounded-full ${data.canhBao115?.kichHoat ? 'bg-rose-600' : 'bg-slate-900'} text-white flex items-center justify-center text-xs shrink-0">${data.canhBao115?.kichHoat ? '🚨' : '✨'}</div>
                <div class="bg-white border ${data.canhBao115?.kichHoat ? 'border-rose-400' : 'border-slate-200'} text-slate-700 p-3.5 rounded-2xl rounded-tl-sm max-w-[94%] text-xs leading-relaxed space-y-2.5">
                    <div class="flex items-center justify-between gap-2 text-[10px] text-slate-400 border-b border-slate-100 pb-1">
                        <span class="font-semibold text-slate-600">
                            ${isGeminiLive ? `Gemini AI (${escapeHTML(data.model)})` : escapeHTML(data.model || 'Trợ Lý Hồ Sơ AI')}
                        </span>
                        <span class="text-[10px] text-emerald-700 font-medium">🔒 Đã bảo vệ PII</span>
                    </div>

                    ${canhBao115Html}
                    <div class="text-slate-800 leading-6">${formatMarkdownChat(data.traLoi)}</div>
                    ${ragCardHtml}
                    ${costHtml}
                    ${hospitalsHtml}
                    ${tienDoHtml}
                    ${duThaoHtml}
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

function dienThangDuThaoVaoFormTab2(replyIdx) {
    const data = chatRepliesCache[replyIdx];
    const duThao = data?.duThaoDonThu || (data?.phieuDeXuat ? {
        nhomDon: data.phieuDeXuat.loaiThu,
        tieuDe: data.phieuDeXuat.tieuDe,
        noiDungChuan: data.phieuDeXuat.noiDung
    } : null);
    if (!duThao) return;

    closeModal('modalChatbox');
    if (typeof switchTab === 'function') switchTab('BOI_THUONG');

    const nhomIdx = NHOM_QUYEN_LOI_6.findIndex(n => n.ten === duThao.nhomDon);
    if (nhomIdx >= 0 && typeof chonNhomQuyenLoi === 'function') {
        chonNhomQuyenLoi(nhomIdx, true);
    }

    if (typeof chuanBiFormGuiDonSach === 'function') {
        chuanBiFormGuiDonSach(duThao.nhomDon, true);
    } else {
        const selLoai = document.getElementById('inputLoaiThu');
        if (selLoai) selLoai.value = duThao.nhomDon;
    }

    const inpTieuDe = document.getElementById('inputTieuDe');
    const inpNoiDung = document.getElementById('inputNoiDung');
    const inpAi = document.getElementById('inputNhanAIGoiY');
    const badgeAi = document.getElementById('popupAiBadge');
    if (inpTieuDe) inpTieuDe.value = duThao.tieuDe || '';
    if (inpNoiDung) inpNoiDung.value = duThao.noiDungChuan || '';
    if (inpAi) inpAi.value = duThao.nhomDon || '';
    if (badgeAi) badgeAi.classList.remove('hidden');

    openModal('modalGuiDon');
}

function taoPhieuTuChat(replyIdx) {
    return dienThangDuThaoVaoFormTab2(replyIdx);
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
                    <div style="color:#475569;margin-top:2px;">${escapeHTML(layNhanCapChuyenMon2025Client(curBv))} • ${escapeHTML(distText)}</div>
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
                            <span id="mapRowDist_${idx}" class="text-[11px] text-slate-600">${escapeHTML(layNhanCapChuyenMon2025Client(bv))} • ${distLabel}</span>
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

    // Nhận diện & khóa cứng Ngoại trú / Nội trú ngay khi chọn cơ sở từ Bản đồ
    const benhObjMap = maBenh ? (muc1BenhList.find(b => b.ma_benh === maBenh) || null) : null;
    capNhatCheDoKhamThongMinh(queryEl?.value.trim() || '', benhObjMap, true, bv);

    // Nhảy thẳng ra khung kết quả tra cứu đầy đủ (giống hệt khi bấm Tra cứu)
    thucHienTraCuuMuc1({ fromMapSelect: true });
    setTimeout(() => {
        document.getElementById('muc1KetQuaContainer')?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    }, 180);
}
