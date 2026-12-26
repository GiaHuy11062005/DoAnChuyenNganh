// ==========================================================
// CHỨC NĂNG 2: QUY TRÌNH ĐƠN THƯ (NGƯỜI DÂN -> TIẾP NHẬN -> CHUYÊN MÔN)
// ==========================================================
// ==========================================================
// MỤC 2: GỬI ĐƠN THƯ & PHÂN LOẠI QUYỀN LỢI BHYT (5 NHÓM CHUẨN BHXH)
// ==========================================================
const ALLOWED_UPLOAD_ACCEPT = '.jpg,.jpeg,.png,.webp,.pdf,image/jpeg,image/png,image/webp,application/pdf';
const ALLOWED_UPLOAD_EXT_RE = /\.(jpe?g|png|webp|pdf)$/i;

function layDanhSachTepDon(don) {
    if (Array.isArray(don?.danh_sach_tep) && don.danh_sach_tep.length > 0) return don.danh_sach_tep;
    const raw = don?.hinh_anh;
    if (!raw) return [];
    const str = String(raw).trim();
    if (!str) return [];
    if (str.startsWith('[')) {
        try {
            const arr = JSON.parse(str);
            if (Array.isArray(arr)) return arr.filter(x => x && x.url);
        } catch {}
    }
    return [{
        loaiGiayTo: 'Chứng từ đính kèm',
        tenTep: str.split('/').pop() || 'tep-dinh-kem',
        url: str,
        kieu: str.toLowerCase().endsWith('.pdf') ? 'PDF' : 'IMAGE'
    }];
}

function renderDanhSachTepCompact(don) {
    const files = layDanhSachTepDon(don);
    if (files.length === 0) return '';
    return `
        <div class="mt-1.5 flex flex-wrap gap-1">
            ${files.map(f => {
                const isPdf = String(f.kieu || '').toUpperCase() === 'PDF' || String(f.url || '').toLowerCase().endsWith('.pdf');
                const icon = isPdf ? '📄' : '🖼️';
                return `<a href="${escapeHTML(f.url)}" target="_blank" title="${escapeHTML(f.tenTep || f.loaiGiayTo)}"
                    class="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-sky-50 hover:bg-sky-100 text-sky-900 border border-sky-200 text-[10px] font-semibold">
                    <span>${icon}</span>
                    <span class="truncate max-w-[165px]">${escapeHTML(f.loaiGiayTo)}</span>
                </a>`;
            }).join('')}
        </div>
    `;
}

const slotPreviewUrls = {};
let previewAnhScale = 1;
let previewAnhPanX = 0;
let previewAnhPanY = 0;
let previewAnhDragging = false;
let previewAnhDragStartX = 0;
let previewAnhDragStartY = 0;

function capNhatTransformAnhZoom(smooth = true) {
    const imgEl = document.getElementById('previewAnhImg');
    const badgeEl = document.getElementById('previewAnhZoomBadge');
    const vpEl = document.getElementById('previewAnhViewport');
    if (imgEl) {
        imgEl.style.transition = smooth ? 'transform 140ms ease-out' : 'none';
        imgEl.style.transform = `translate(${previewAnhPanX}px, ${previewAnhPanY}px) scale(${previewAnhScale})`;
    }
    if (badgeEl) {
        badgeEl.innerText = `${Math.round(previewAnhScale * 100)}%`;
    }
    if (vpEl) {
        vpEl.classList.remove('cursor-zoom-in', 'cursor-grab', 'cursor-grabbing');
        if (previewAnhDragging) vpEl.classList.add('cursor-grabbing');
        else if (previewAnhScale > 1) vpEl.classList.add('cursor-grab');
        else vpEl.classList.add('cursor-zoom-in');
    }
}

function datLaiZoomAnh() {
    previewAnhScale = 1;
    previewAnhPanX = 0;
    previewAnhPanY = 0;
    previewAnhDragging = false;
    capNhatTransformAnhZoom(true);
}

function dieuChinhZoomAnh(delta) {
    const next = Math.min(4, Math.max(0.5, Math.round((previewAnhScale + delta) * 100) / 100));
    previewAnhScale = next;
    if (previewAnhScale <= 1) {
        previewAnhPanX = 0;
        previewAnhPanY = 0;
    }
    capNhatTransformAnhZoom(true);
}

function chuyenDoiZoomNhanhAnh() {
    if (previewAnhScale > 1.05) {
        datLaiZoomAnh();
    } else {
        previewAnhScale = 2.25;
        previewAnhPanX = 0;
        previewAnhPanY = 0;
        capNhatTransformAnhZoom(true);
    }
}

function xuLyLanChuotZoomAnh(event) {
    event.preventDefault();
    const step = event.deltaY < 0 ? 0.25 : -0.25;
    dieuChinhZoomAnh(step);
}

function batDauKeoAnhZoom(event) {
    if (previewAnhScale <= 1) return;
    event.preventDefault();
    previewAnhDragging = true;
    previewAnhDragStartX = event.clientX - previewAnhPanX;
    previewAnhDragStartY = event.clientY - previewAnhPanY;
    capNhatTransformAnhZoom(false);
}

window.addEventListener('mousemove', (event) => {
    if (!previewAnhDragging) return;
    previewAnhPanX = event.clientX - previewAnhDragStartX;
    previewAnhPanY = event.clientY - previewAnhDragStartY;
    capNhatTransformAnhZoom(false);
});

window.addEventListener('mouseup', () => {
    if (!previewAnhDragging) return;
    previewAnhDragging = false;
    capNhatTransformAnhZoom(false);
});

document.addEventListener('keydown', (e) => {
    const modal = document.getElementById('modalPreviewAnh');
    if (!modal || modal.classList.contains('hidden')) return;
    if (e.key === '+' || e.key === '=') { e.preventDefault(); dieuChinhZoomAnh(0.25); }
    else if (e.key === '-') { e.preventDefault(); dieuChinhZoomAnh(-0.25); }
    else if (e.key === '0') { e.preventDefault(); datLaiZoomAnh(); }
});

function moXemTruocAnh(src, title = 'Xem trước hình ảnh') {
    const imgEl = document.getElementById('previewAnhImg');
    const titleEl = document.getElementById('previewAnhTitle');
    const tabLink = document.getElementById('previewAnhOpenTab');
    if (imgEl) imgEl.src = src || '';
    if (titleEl) titleEl.innerText = title || 'Xem trước hình ảnh';
    if (tabLink) tabLink.href = src || '#';
    datLaiZoomAnh();
    openModal('modalPreviewAnh');
}

function kiemTraTepHopLeClient(inputEl, nameSpanId, clearBtnId, previewWrapId) {
    const file = inputEl?.files?.[0];
    const nameEl = document.getElementById(nameSpanId);
    const clearBtn = document.getElementById(clearBtnId);
    const previewEl = previewWrapId ? document.getElementById(previewWrapId) : null;
    const key = inputEl?.id || nameSpanId;

    if (slotPreviewUrls[key]) {
        try { URL.revokeObjectURL(slotPreviewUrls[key]); } catch {}
        delete slotPreviewUrls[key];
    }

    if (!file) {
        if (nameEl) {
            nameEl.innerText = 'Chưa chọn tệp (.JPG, .PNG, .WEBP, .PDF)';
            nameEl.className = 'text-[10px] text-slate-400 truncate';
        }
        if (clearBtn) clearBtn.classList.add('hidden');
        if (previewEl) {
            previewEl.classList.add('hidden');
            previewEl.innerHTML = '';
        }
        return;
    }
    if (!ALLOWED_UPLOAD_EXT_RE.test(file.name)) {
        alert('Định dạng tệp không hợp lệ! Chỉ chấp nhận ảnh (.JPG, .JPEG, .PNG, .WEBP) và tài liệu (.PDF).');
        inputEl.value = '';
        kiemTraTepHopLeClient(inputEl, nameSpanId, clearBtnId, previewWrapId);
        return;
    }
    if (file.size > 10 * 1024 * 1024) {
        alert('Tệp vượt quá 10MB. Vui lòng chọn tệp nhẹ hơn.');
        inputEl.value = '';
        kiemTraTepHopLeClient(inputEl, nameSpanId, clearBtnId, previewWrapId);
        return;
    }
    const isPdf = /\.pdf$/i.test(file.name);
    const sizeMB = (file.size / (1024 * 1024)).toFixed(2);
    const blobUrl = URL.createObjectURL(file);
    slotPreviewUrls[key] = blobUrl;

    if (nameEl) {
        nameEl.innerText = `${isPdf ? '📄' : '🖼️'} ${file.name} (${sizeMB} MB)`;
        nameEl.className = 'text-[11px] font-semibold text-teal-800 truncate';
    }
    if (clearBtn) clearBtn.classList.remove('hidden');

    if (previewEl) {
        previewEl.classList.remove('hidden');
        if (isPdf) {
            previewEl.innerHTML = `
                <a href="${blobUrl}" target="_blank"
                    class="inline-flex items-center gap-1 text-[11px] font-semibold text-sky-800 bg-sky-50 hover:bg-sky-100 border border-sky-200 px-2.5 py-1 rounded-lg">
                    👁️ Xem trước PDF
                </a>
            `;
        } else {
            previewEl.innerHTML = `
                <div class="flex items-center gap-2.5">
                    <img src="${blobUrl}" alt="Xem trước" onclick='moXemTruocAnh(${JSON.stringify(blobUrl)}, ${JSON.stringify(file.name)})'
                        class="w-14 h-14 object-cover rounded-lg border border-slate-300 cursor-zoom-in shadow-2xs hover:opacity-90">
                    <button type="button" onclick='moXemTruocAnh(${JSON.stringify(blobUrl)}, ${JSON.stringify(file.name)})'
                        class="text-[11px] font-semibold text-teal-800 hover:underline">
                        👁️ Phóng to xem trước ảnh
                    </button>
                </div>
            `;
        }
    }
}

function xoaTepSlot(inputId, nameSpanId, clearBtnId, previewWrapId) {
    const inp = document.getElementById(inputId);
    if (inp) inp.value = '';
    kiemTraTepHopLeClient(inp, nameSpanId, clearBtnId, previewWrapId);
}

let danhSachLuatChinhSachCache = null;

async function moVanBanChinhSachTheoNhom(idx) {
    const nhom = NHOM_QUYEN_LOI_6[idx];
    if (!nhom) return;
    try {
        if (!Array.isArray(danhSachLuatChinhSachCache) || danhSachLuatChinhSachCache.length === 0) {
            const res = await fetch('/api/admin/luat');
            const rows = await res.json();
            if (Array.isArray(rows)) danhSachLuatChinhSachCache = rows;
        }
        const list = danhSachLuatChinhSachCache || [];
        const luat = list.find(l => l.ma_dieu_luat === nhom.maDieuLuat)
            || list.find(l => String(l.noi_dung_quyen_loi || '').toLowerCase().includes(String(nhom.tuKhoaChinhSach || '').toLowerCase()))
            || list[0];
        if (!luat) {
            return alert('Chưa có văn bản chính sách tương ứng trong cơ sở dữ liệu.');
        }

        moPopupLuatTheoObj(luat, '');
    } catch {
        alert('Không thể tải văn bản chính sách lúc này.');
    }
}

function taoHtmlDieuKienHoanTienVang() {
    return `
        <div class="p-3 bg-red-50/80 border-l-4 border-red-600 rounded-xl text-red-700 space-y-1.5">
            <div class="font-extrabold text-red-700 text-[13.5px]">* Lưu ý 4 điều kiện được thanh toán trực tiếp / hoàn tiền BHYT (Điều 31 — 40/VBHN-VPQH):</div>
            <ol class="list-decimal ml-4 space-y-0.5 leading-snug text-[11.5px] font-medium">
                <li><strong>Cấp cứu mất ý thức:</strong> Chưa kịp xuất trình thẻ BHYT / CCCD / VNeID trước khi kết thúc đợt điều trị.</li>
                <li><strong>Mua thuốc hiếm / thiết bị y tế loại C, D (TT 22/2024/TT-BYT):</strong> Bệnh viện không có sẵn do đang đấu thầu, có chỉ định bác sĩ &amp; hóa đơn hợp pháp.</li>
                <li><strong>Lỗi thẻ / dữ liệu:</strong> Thẻ tạm khóa hoặc lỗi không do lỗi người dân, hoặc chưa kịp cấp thẻ.</li>
                <li><strong>Cơ sở chưa ký hợp đồng BHYT:</strong> Thuộc các trường hợp luật định có đủ chứng từ hợp lệ.</li>
            </ol>
            <p class="text-[11.5px] text-red-800 font-bold pt-0.5">
                * Không hoàn tiền nếu tự ý khám dịch vụ hoặc cố ý không xuất trình thẻ BHYT / CCCD / VNeID dù có hóa đơn mộc đỏ.
            </p>
        </div>
    `;
}

let aiBangKeSelectedFile = null;
let aiBangKePreviewUrl = '';
let aiBangKeLastResult = null;
let aiBangKeIsScanning = false;
let aiBangKeError = '';

function chonTepQuetBangKeAI(inputEl) {
    const file = inputEl?.files?.[0];
    aiBangKeError = '';
    if (!file) return;

    const ext = file.name.includes('.') ? file.name.slice(file.name.lastIndexOf('.')).toLowerCase() : '';
    const allowed = ['.jpg', '.jpeg', '.png', '.webp', '.pdf'];
    if (!allowed.includes(ext)) {
        aiBangKeError = 'Chỉ hỗ trợ ảnh chụp (.JPG, .JPEG, .PNG, .WEBP) hoặc tệp .PDF.';
        inputEl.value = '';
        render6NhomGrid();
        return;
    }
    if (file.size > 10 * 1024 * 1024) {
        aiBangKeError = 'Tệp vượt quá 10MB. Vui lòng chọn ảnh hoặc PDF nhẹ hơn.';
        inputEl.value = '';
        render6NhomGrid();
        return;
    }

    if (aiBangKePreviewUrl) {
        try { URL.revokeObjectURL(aiBangKePreviewUrl); } catch {}
        aiBangKePreviewUrl = '';
    }
    aiBangKeSelectedFile = file;
    aiBangKeLastResult = null;
    if (ext !== '.pdf') {
        aiBangKePreviewUrl = URL.createObjectURL(file);
    }
    render6NhomGrid();
}

function xoaTepQuetBangKeAI() {
    if (aiBangKePreviewUrl) {
        try { URL.revokeObjectURL(aiBangKePreviewUrl); } catch {}
    }
    aiBangKeSelectedFile = null;
    aiBangKePreviewUrl = '';
    aiBangKeLastResult = null;
    aiBangKeError = '';
    aiBangKeIsScanning = false;
    render6NhomGrid();
}

async function thucHienQuetBangKeAI() {
    if (!aiBangKeSelectedFile) {
        aiBangKeError = 'Vui lòng chọn ảnh chụp hoặc tệp PDF bảng kê chi phí trước khi quét.';
        render6NhomGrid();
        return;
    }
    aiBangKeIsScanning = true;
    aiBangKeError = '';
    aiBangKeLastResult = null;
    render6NhomGrid();

    try {
        const fd = new FormData();
        fd.append('bangKe', aiBangKeSelectedFile);
        const cccd = currentUser?.ma_lien_ket || document.getElementById('formCCCD')?.value || '';
        if (cccd) fd.append('maDinhDanh', cccd);

        const res = await fetch('/api/don-thu/quet-bang-ke-ai', {
            method: 'POST',
            body: fd
        });
        const data = await res.json();
        if (!res.ok || !data.success) {
            aiBangKeError = data.error || 'Không thể quét bảng kê bằng AI lúc này.';
            return;
        }
        aiBangKeLastResult = data.ketQua || null;
    } catch (err) {
        aiBangKeError = `Lỗi kết nối khi quét bảng kê: ${err.message}`;
    } finally {
        aiBangKeIsScanning = false;
        render6NhomGrid();
    }
}

function doKetQuaQuetBangKeVaoDon() {
    const kq = aiBangKeLastResult;
    if (!kq || !kq.laBangKeYTe) return;
    if (!hanMucDonHomNay.coTheGui) {
        return alert(`Bạn đã gửi đủ ${hanMucDonHomNay.gioiHanNgay}/${hanMucDonHomNay.gioiHanNgay} đơn trong hôm nay. Vui lòng quay lại gửi tiếp vào ngày mai nhé.`);
    }

    const tieuDe = kq.goiYTieuDeDon
        || `Đề nghị đối chiếu mức chi trả BHYT${kq.tenBenhVien ? ' tại ' + kq.tenBenhVien : ''}`;

    let noiDung = kq.goiYNoiDungDon || '';
    if (!noiDung) {
        const lines = [];
        if (kq.tenBenhVien) lines.push(`- Cơ sở khám chữa bệnh: ${kq.tenBenhVien}`);
        if (kq.chanDoan) lines.push(`- Chẩn đoán / Phẫu thuật: ${kq.chanDoan}`);
        if (kq.ngayKham) lines.push(`- Thời gian khám/điều trị: ${kq.ngayKham}`);
        lines.push(`- Tổng chi phí trên bảng kê: ${formatVND(kq.tongChiPhi)} (Quỹ BHYT đã trả: ${formatVND(kq.quyBHYTDaTra)}, Người bệnh tự trả: ${formatVND(kq.nguoiBenhTuTra)})`);
        if (Array.isArray(kq.phatHienCanDoiChieu) && kq.phatHienCanDoiChieu.length) {
            lines.push('- Các khoản cần đối chiếu lại:');
            kq.phatHienCanDoiChieu.forEach(p => lines.push(`  + ${p}`));
        }
        if (kq.ketLuanDoiChieu) lines.push(`- Đề nghị cơ quan BHXH đối chiếu theo ${kq.dieuLuatApDung || 'Điều 21 Luật BHYT'}: ${kq.ketLuanDoiChieu}`);
        noiDung = lines.join('\n');
    }

    chonNhomQuyenLoi(1, true);
    chuanBiFormGuiDonSach(NHOM_QUYEN_LOI_6[1].ten, true, { tieuDe, noiDung });
    openModal('modalGuiDon');

    // Tự động gắn sẵn tệp bảng kê vừa quét vào ô đính kèm số 1 (Bảng kê chi phí)
    if (aiBangKeSelectedFile && typeof DataTransfer === 'function') {
        try {
            const slot0 = document.getElementById('popupSlotFile_0');
            if (slot0) {
                const dt = new DataTransfer();
                dt.items.add(aiBangKeSelectedFile);
                slot0.files = dt.files;
                kiemTraTepHopLeClient(slot0, 'popupSlotName_0', 'popupSlotClear_0', 'popupSlotPrev_0');
            }
        } catch {}
    }
}

function renderKhungQuetBangKeAIHTML() {
    const file = aiBangKeSelectedFile;
    const isPdf = file && file.name.toLowerCase().endsWith('.pdf');
    const kq = aiBangKeLastResult;

    let resultHtml = '';
    if (aiBangKeIsScanning) {
        resultHtml = `
            <div class="p-3 rounded-xl bg-sky-50 border border-sky-200 text-xs text-sky-950 font-semibold animate-pulse">
                ⏳ AI đang đọc từng khoản mục trên bảng kê chi phí &amp; đối chiếu theo Điều 21 Luật BHYT...
            </div>
        `;
    } else if (aiBangKeError) {
        resultHtml = `
            <div class="p-2.5 rounded-xl bg-rose-50 border border-rose-200 text-[11px] text-rose-800 font-semibold">
                ⚠️ ${escapeHTML(aiBangKeError)}
            </div>
        `;
    } else if (kq && !kq.laBangKeYTe) {
        resultHtml = `
            <div class="p-3 rounded-xl bg-amber-50 border border-amber-300 text-xs text-amber-950 space-y-1">
                <div class="font-bold">⚠️ Tệp tải lên chưa phải bảng kê chi phí / hóa đơn y tế rõ nét</div>
                <div>${escapeHTML(kq.lyDoKhongHopLe || 'Vui lòng chụp rõ bảng kê chi phí khám chữa bệnh (Mẫu 01/BV, 02/BV) hoặc hóa đơn viện phí để AI đối chiếu.')}</div>
            </div>
        `;
    } else if (kq && kq.laBangKeYTe) {
        const items = Array.isArray(kq.cacKhoanMuc) ? kq.cacKhoanMuc : [];
        const flags = Array.isArray(kq.phatHienCanDoiChieu) ? kq.phatHienCanDoiChieu : [];
        const badgeTrangThai = (st) => {
            if (st === 'TRONG_DANH_MUC') return '<span class="px-1.5 py-0.5 rounded bg-emerald-50 text-emerald-800 border border-emerald-200 font-bold text-[10px] whitespace-nowrap">✓ Trong DM BHYT</span>';
            if (st === 'VUOT_TRAN_HOAC_NGOAI_DM') return '<span class="px-1.5 py-0.5 rounded bg-amber-50 text-amber-900 border border-amber-300 font-bold text-[10px] whitespace-nowrap">⚠️ Ngoài DM / Vượt trần</span>';
            return '<span class="px-1.5 py-0.5 rounded bg-rose-50 text-rose-800 border border-rose-200 font-bold text-[10px] whitespace-nowrap">🔍 Cần đối chiếu</span>';
        };

        resultHtml = `
            <div class="p-3 rounded-xl bg-white border-2 border-teal-300 space-y-2.5 text-xs">
                <div class="flex flex-wrap justify-between items-start gap-2 border-b border-slate-100 pb-2">
                    <div class="space-y-0.5 min-w-0">
                        <div class="font-bold text-slate-950 text-xs">✅ Kết quả AI quét &amp; đối chiếu bảng kê chi phí</div>
                        <div class="text-[11px] text-slate-600">
                            ${kq.tenBenhVien ? `<span>🏥 <strong class="text-slate-900">${escapeHTML(kq.tenBenhVien)}</strong></span>` : ''}
                            ${kq.chanDoan ? `<span> • ${escapeHTML(kq.chanDoan)}</span>` : ''}
                            ${kq.ngayKham ? `<span> • 📅 ${escapeHTML(kq.ngayKham)}</span>` : ''}
                        </div>
                    </div>
                    <span class="px-2 py-0.5 rounded-full bg-sky-50 text-sky-900 border border-sky-200 text-[10px] font-bold shrink-0">
                        Tỷ lệ trên bảng kê: ${escapeHTML(kq.tyLeApDungTrenBangKe || 'Chưa rõ')} (Thẻ: ${Number(kq.mucHuongTheCaNhan) || 80}%)
                    </span>
                </div>

                <div class="grid grid-cols-3 gap-2 text-center">
                    <div class="p-2 rounded-lg bg-slate-50 border border-slate-200">
                        <div class="text-[10px] text-slate-500 uppercase font-semibold">Tổng chi phí</div>
                        <div class="font-bold text-slate-950 text-xs mt-0.5">${formatVND(kq.tongChiPhi)}</div>
                    </div>
                    <div class="p-2 rounded-lg bg-emerald-50/70 border border-emerald-200">
                        <div class="text-[10px] text-emerald-800 uppercase font-semibold">BHYT đã trả</div>
                        <div class="font-bold text-emerald-900 text-xs mt-0.5">${formatVND(kq.quyBHYTDaTra)}</div>
                    </div>
                    <div class="p-2 rounded-lg bg-rose-50/70 border border-rose-200">
                        <div class="text-[10px] text-rose-800 uppercase font-semibold">Người bệnh tự trả</div>
                        <div class="font-bold text-rose-900 text-xs mt-0.5">${formatVND(kq.nguoiBenhTuTra)}</div>
                    </div>
                </div>

                ${items.length > 0 ? `
                    <div class="space-y-1">
                        <div class="text-[11px] font-bold text-slate-900">Chi tiết các khoản mục đã bóc tách (${items.length} mục):</div>
                        <div class="max-h-[210px] overflow-y-auto border border-slate-200 rounded-lg divide-y divide-slate-100">
                            ${items.map(it => `
                                <div class="p-2 flex flex-col sm:flex-row sm:items-center justify-between gap-1.5 bg-white hover:bg-slate-50">
                                    <div class="min-w-0 flex-1 space-y-0.5">
                                        <div class="flex flex-wrap items-center gap-1.5">
                                            <span class="font-bold text-[11px] text-slate-950">${escapeHTML(it.tenMuc)}</span>
                                            <span class="text-[10px] text-slate-500 bg-slate-100 px-1.5 py-0.5 rounded">${escapeHTML(it.nhom)}</span>
                                            ${badgeTrangThai(it.trangThaiBHYT)}
                                        </div>
                                        ${it.giaiThich ? `<div class="text-[11px] text-slate-600">${escapeHTML(it.giaiThich)}</div>` : ''}
                                    </div>
                                    <div class="text-right shrink-0 text-[11px]">
                                        <div class="font-bold text-slate-950">${formatVND(it.soTien)}</div>
                                        ${it.tuTra > 0 ? `<div class="text-[10px] text-rose-700">Tự trả: ${formatVND(it.tuTra)}</div>` : ''}
                                    </div>
                                </div>
                            `).join('')}
                        </div>
                    </div>
                ` : ''}

                ${flags.length > 0 ? `
                    <div class="p-2.5 rounded-lg bg-amber-50 border border-amber-300 space-y-1 text-[11px] text-amber-950">
                        <div class="font-bold">⚠️ Điểm cần lưu ý / đối chiếu lại:</div>
                        <ul class="list-disc ml-4 space-y-0.5">
                            ${flags.map(f => `<li>${escapeHTML(f)}</li>`).join('')}
                        </ul>
                    </div>
                ` : ''}

                ${kq.ketLuanDoiChieu ? `
                    <div class="text-[11px] text-slate-800 bg-slate-50 p-2.5 rounded-lg border border-slate-200 leading-relaxed">
                        <strong class="text-slate-950">Kết luận (${escapeHTML(kq.dieuLuatApDung || 'Điều 21 Luật BHYT')}):</strong> ${escapeHTML(kq.ketLuanDoiChieu)}
                    </div>
                ` : ''}

                <div class="flex flex-wrap items-center justify-between gap-2 pt-1">
                    <span class="text-[10px] text-slate-500">* Kết quả AI hỗ trợ đối chiếu sơ bộ; cán bộ BHXH sẽ kiểm duyệt chính thức theo chứng từ gốc.</span>
                    <button type="button" onclick="doKetQuaQuetBangKeVaoDon()"
                        class="bg-teal-800 hover:bg-teal-900 text-white font-bold px-3.5 py-1.5 rounded-lg text-[11px] shadow-2xs shrink-0">
                        📝 Đổ kết quả &amp; gửi đơn đối chiếu &rarr;
                    </button>
                </div>
            </div>
        `;
    }

    return `
        <div class="p-3 rounded-xl bg-gradient-to-br from-sky-50/90 to-teal-50/70 border border-teal-300 space-y-2.5">
            <div class="flex flex-wrap items-center justify-between gap-2">
                <div>
                    <div class="font-bold text-xs text-slate-950">🧾 Quét Bảng Kê Chi Phí bằng AI (Mẫu 01/BV, 02/BV / Hóa đơn)</div>
                    <div class="text-[11px] text-slate-600">Tải ảnh chụp hoặc tệp PDF bảng kê viện phí để AI bóc tách khoản chi, kiểm tra danh mục &amp; mức hưởng BHYT.</div>
                </div>
            </div>

            <div class="flex flex-wrap items-center gap-2">
                <input type="file" id="aiScanBangKeInput" class="hidden" accept="${ALLOWED_UPLOAD_ACCEPT}"
                    onchange="chonTepQuetBangKeAI(this)">
                <label for="aiScanBangKeInput"
                    class="cursor-pointer bg-white hover:bg-teal-50 text-teal-900 border border-teal-400 font-bold px-3 py-1.5 rounded-lg text-[11px] inline-flex items-center gap-1.5">
                    📷 ${file ? 'Đổi ảnh / PDF khác' : 'Chọn ảnh / PDF bảng kê'}
                </label>
                <button type="button" onclick="thucHienQuetBangKeAI()" ${(!file || aiBangKeIsScanning) ? 'disabled' : ''}
                    class="px-3.5 py-1.5 rounded-lg text-[11px] font-bold transition-all ${(!file || aiBangKeIsScanning)
                        ? 'bg-slate-200 text-slate-500 cursor-not-allowed'
                        : 'bg-slate-900 hover:bg-slate-800 text-white shadow-2xs'}">
                    ${aiBangKeIsScanning ? '⏳ Đang quét AI...' : '✨ Quét & Đối chiếu bằng AI'}
                </button>
                ${file ? `
                    <button type="button" onclick="xoaTepQuetBangKeAI()"
                        class="text-[11px] font-semibold text-rose-700 hover:bg-rose-50 px-2 py-1 rounded-lg">
                        ✕ Bỏ tệp
                    </button>
                ` : ''}
            </div>

            ${file ? `
                <div class="flex items-center gap-2.5 p-2 rounded-lg bg-white border border-slate-200">
                    ${!isPdf && aiBangKePreviewUrl
                        ? `<img src="${aiBangKePreviewUrl}" alt="Ảnh bảng kê" onclick="moXemTruocAnh('${aiBangKePreviewUrl}', '${escapeHTML(file.name)}')"
                            class="w-12 h-12 object-cover rounded border border-slate-300 cursor-zoom-in shrink-0" title="Bấm để phóng to ảnh bảng kê">`
                        : `<span class="w-10 h-10 rounded bg-rose-50 border border-rose-200 text-rose-700 font-bold text-[10px] flex items-center justify-center shrink-0">PDF</span>`}
                    <div class="min-w-0 flex-1">
                        <div class="font-semibold text-[11px] text-slate-900 truncate">${escapeHTML(file.name)}</div>
                        <div class="text-[10px] text-slate-500">${(file.size / 1024 / 1024).toFixed(2)} MB • Sẵn sàng quét AI</div>
                    </div>
                </div>
            ` : ''}

            ${resultHtml}
        </div>
    `;
}

function render6NhomGrid() {
    const grid = document.getElementById('grid6Nhom');
    if (!grid) return;
    const coThe = typeof taiKhoanDaCoTheBHYT === 'function' ? taiKhoanDaCoTheBHYT() : Boolean(muc1HoSo);

    grid.innerHTML = NHOM_QUYEN_LOI_6.map((nhom, idx) => {
        const isSelected = idx === muc2SelectedIndex;
        const tenShow = nhom.tenHienThi || nhom.ten;
        const checklist = nhom.checklistChuanBi || (nhom.giayToCanNop || []).map(x => x.replace(/^Thiếu\s+/i, ''));
        const canLienKetTheTruoc = !coThe && (idx === 0 || idx === 2);

        const expandedDetailHtml = isSelected ? `
            <div class="mt-2.5 pt-2.5 border-t border-teal-200/80 space-y-2.5 text-xs" onclick="event.stopPropagation()">
                ${canLienKetTheTruoc ? `
                    <div class="p-3 rounded-xl bg-amber-50 border border-amber-300 text-amber-950 flex flex-wrap items-center justify-between gap-2 text-[11px]">
                        <span>🔒 <strong>Tài khoản chưa liên kết thẻ BHYT:</strong> Nhóm đơn này yêu cầu thẻ BHYT đang có hiệu lực. Hãy liên kết thẻ trước hoặc dùng Nhóm 4.</span>
                        <button type="button" onclick="moPopupLienKetTheBHYT()" class="bg-teal-700 hover:bg-teal-800 text-white font-bold px-3 py-1 rounded-lg shrink-0">🔗 Liên kết thẻ ngay</button>
                    </div>
                ` : ''}
                <div class="flex flex-wrap items-center gap-2">
                    <span class="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-sky-100 text-sky-950 border border-sky-300 text-[11px] font-bold">
                        ⏱️ Thời hạn giải quyết (SLA): ${escapeHTML(nhom.sla || 'Theo quy định BHXH')}
                    </span>
                </div>

                ${nhom.coDieuKienHoanTien
                    ? taoHtmlDieuKienHoanTienVang()
                    : `<div class="p-3 bg-red-50/80 border-l-4 border-red-600 rounded-xl text-xs text-red-700 font-medium leading-relaxed">
                        <strong class="font-extrabold text-red-700 text-[14px]">* Lưu ý:</strong> ${escapeHTML(nhom.luuYNgan || nhom.moTa || '')}
                       </div>`
                }

                ${idx === 1 ? renderKhungQuetBangKeAIHTML() : ''}

                <div class="p-2.5 bg-white border border-slate-200 rounded-xl space-y-1">
                    <div class="text-[11px] font-bold text-slate-900">📋 Checklist chứng từ cần chuẩn bị:</div>
                    <ul class="space-y-1 text-[11px] text-slate-700">
                        ${checklist.map(item => `
                            <li class="flex items-start gap-1.5">
                                <span class="text-teal-700 font-bold shrink-0">✓</span>
                                <span>${escapeHTML(item)}</span>
                            </li>
                        `).join('')}
                    </ul>
                </div>
            </div>
        ` : '';

        return `
            <div id="muc2NhomCard_${idx}" onclick="chonNhomQuyenLoi(${idx}, false)"
                class="px-4 py-3 cursor-pointer transition-colors ${isSelected
                    ? 'bg-teal-50/90 border-l-4 border-l-teal-700'
                    : 'bg-white hover:bg-slate-50'}">
                <div class="flex flex-wrap sm:flex-nowrap items-center justify-between gap-2.5">
                    <div class="flex items-center gap-2.5 min-w-0 flex-1">
                        <span class="text-base leading-none shrink-0">${nhom.icon}</span>
                        <div class="flex flex-wrap items-center gap-1.5 min-w-0">
                            <span class="font-bold text-xs text-slate-900">${idx + 1}. ${escapeHTML(tenShow)}</span>
                            <button type="button" onclick="event.stopPropagation(); moVanBanChinhSachTheoNhom(${idx})"
                                title="Xem văn bản chính sách & quyền lợi của mục này"
                                class="w-5 h-5 rounded-full border border-sky-400 bg-sky-50 hover:bg-sky-600 text-sky-800 hover:text-white font-bold text-[11px] inline-flex items-center justify-center shrink-0 transition-colors leading-none">
                                !
                            </button>
                            ${canLienKetTheTruoc ? '<span class="px-2 py-0.5 rounded-full text-[10px] font-bold bg-amber-100 text-amber-950 border border-amber-300">🔒 Cần liên kết thẻ</span>' : ''}
                            ${!isSelected && nhom.sla ? `<span class="text-[10px] text-slate-500 hidden md:inline">• ⏱️ ${escapeHTML(nhom.sla.split('(')[0].trim())}</span>` : ''}
                            ${isSelected ? `<span class="px-2 py-0.5 rounded-full text-[10px] font-bold shrink-0 ${muc2IsAISelected ? 'bg-amber-300 text-slate-950' : 'bg-teal-700 text-white'}">${muc2IsAISelected ? '✨ AI chọn' : '✓ Đang chọn'}</span>` : ''}
                        </div>
                    </div>
                    <button type="button" onclick="event.stopPropagation(); ${canLienKetTheTruoc ? 'moPopupLienKetTheBHYT()' : `chonNhomVaMoPopup(${idx})`}"
                        class="text-[11px] font-bold px-3 py-1.5 rounded-lg shrink-0 ${canLienKetTheTruoc ? 'bg-amber-100 text-amber-950 hover:bg-amber-200 border border-amber-300' : (isSelected ? 'bg-teal-800 text-white hover:bg-teal-900' : 'bg-slate-100 text-teal-800 hover:bg-teal-100')}">
                        ${canLienKetTheTruoc ? '🔗 Liên kết thẻ' : 'Gửi đơn &rarr;'}
                    </button>
                </div>
                ${expandedDetailHtml}
            </div>
        `;
    }).join('');

    const badge = document.getElementById('badgeSelectedNhom');
    if (badge) {
        badge.innerText = muc2SelectedIndex >= 0
            ? `Đang chọn: Nhóm ${muc2SelectedIndex + 1}`
            : 'Chọn 1 mục để gửi';
    }
}

function capNhatHuongDanLoaiDonPopup() {
    const slotsEl = document.getElementById('popupFileSlotsContainer');
    const selectEl = document.getElementById('inputLoaiThu');
    const noticeBox = document.getElementById('popupGroupNoticeBox');
    if (!selectEl || !slotsEl) return;
    const nhom = timNhomQuyenLoiTheoTen(selectEl.value);

    if (noticeBox) {
        if (nhom.coDieuKienHoanTien) {
            noticeBox.innerHTML = `
                <details class="bg-amber-50 border border-amber-300 rounded-lg text-[11px] text-amber-950">
                    <summary class="px-3 py-2 font-bold text-amber-900 cursor-pointer select-none flex flex-wrap justify-between items-center gap-1">
                        <span>⚠️ Xem 4 điều kiện hoàn tiền BHYT (Bấm để mở)</span>
                        <span class="font-semibold text-sky-900">⏱️ SLA: ${escapeHTML(nhom.sla || '')}</span>
                    </summary>
                    <div class="px-3 pb-2.5 pt-1 border-t border-amber-200 space-y-1">
                        <ul class="list-disc ml-4 space-y-0.5">
                            <li><strong>Cấp cứu mất ý thức:</strong> Chưa kịp xuất trình thẻ BHYT / CCCD / VNeID trước khi kết thúc đợt điều trị.</li>
                            <li><strong>Mua thuốc hiếm / thiết bị y tế loại C, D (TT 22/2024/TT-BYT):</strong> Bệnh viện không có sẵn do đang đấu thầu, có chỉ định &amp; hóa đơn hợp pháp.</li>
                            <li><strong>Lỗi thẻ:</strong> Khóa/lỗi không do người dân hoặc chưa kịp cấp thẻ.</li>
                            <li><strong>Cơ sở chưa ký HĐ BHYT:</strong> Theo các trường hợp luật định.</li>
                        </ul>
                        <div class="text-rose-700 font-medium">* Không hoàn tiền nếu tự ý khám dịch vụ hoặc không trình CCCD/VNeID.</div>
                    </div>
                </details>
            `;
        } else {
            noticeBox.innerHTML = `
                <div class="bg-sky-50 border border-sky-200 rounded-lg px-3 py-2 text-[11px] text-slate-700 space-y-1">
                    <div class="font-bold text-sky-950">⏱️ Thời hạn giải quyết (SLA): ${escapeHTML(nhom.sla || 'Theo quy định BHXH')}</div>
                    <div>${escapeHTML(nhom.luuYNgan || nhom.moTa || '')}</div>
                </div>
            `;
        }
    }

    const docs = (nhom.checklistChuanBi && nhom.checklistChuanBi.length > 0)
        ? nhom.checklistChuanBi
        : (nhom.giayToCanNop || []).map(x => x.replace(/^Thiếu\s+/i, ''));

    const allSlots = [...docs, 'Giấy tờ bổ sung khác (nếu có)'];
    slotsEl.innerHTML = allSlots.map((docLabel, i) => {
        const inpId = `popupSlotFile_${i}`;
        const nameId = `popupSlotName_${i}`;
        const clearId = `popupSlotClear_${i}`;
        const prevId = `popupSlotPrev_${i}`;
        return `
            <div class="p-2 rounded-lg border border-slate-200 bg-slate-50/70 space-y-2">
                <div class="flex flex-wrap sm:flex-nowrap items-center justify-between gap-2">
                    <div class="min-w-0 flex-1">
                        <div class="text-[11px] font-semibold text-slate-800">${i + 1}. ${escapeHTML(docLabel)}</div>
                        <div id="${nameId}" class="text-[10px] text-slate-400 truncate">Chưa chọn tệp (.JPG, .PNG, .WEBP, .PDF)</div>
                    </div>
                    <div class="flex items-center gap-1.5 shrink-0">
                        <input type="file" id="${inpId}" class="hidden popup-doc-file" data-doc-label="${escapeHTML(docLabel)}"
                            accept="${ALLOWED_UPLOAD_ACCEPT}"
                            onchange="kiemTraTepHopLeClient(this, '${nameId}', '${clearId}', '${prevId}')">
                        <label for="${inpId}"
                            class="cursor-pointer bg-white hover:bg-teal-50 text-teal-900 border border-teal-300 font-semibold px-2.5 py-1 rounded-lg text-[11px]">
                            📎 Chọn tệp
                        </label>
                        <button type="button" id="${clearId}" onclick="xoaTepSlot('${inpId}', '${nameId}', '${clearId}', '${prevId}')"
                            class="hidden text-[11px] font-bold text-rose-600 hover:bg-rose-50 px-1.5 py-0.5 rounded" title="Bỏ tệp này">&times;</button>
                    </div>
                </div>
                <div id="${prevId}" class="hidden pt-1 border-t border-slate-200/70"></div>
            </div>
        `;
    }).join('');
}

function chonNhomQuyenLoi(idx, isAI = false) {
    muc2SelectedIndex = idx;
    muc2IsAISelected = isAI;
    render6NhomGrid();

    const loai = NHOM_QUYEN_LOI_6[idx].ten;
    const selectEl = document.getElementById('inputLoaiThu');
    if (selectEl) {
        selectEl.value = loai;
    }
    capNhatHuongDanLoaiDonPopup();
    const aiBadge = document.getElementById('popupAiBadge');
    if (aiBadge) aiBadge.classList.toggle('hidden', !isAI);
}

function chuanBiFormGuiDonSach(loaiThuChon, isAI = false, prefill = null) {
    const selectEl = document.getElementById('inputLoaiThu');
    if (selectEl && loaiThuChon) selectEl.value = loaiThuChon;
    if (selectEl) selectEl.disabled = true;
    document.getElementById('inputNhanAIGoiY').value = loaiThuChon || (selectEl ? selectEl.value : '');
    document.getElementById('inputTieuDe').value = prefill?.tieuDe ? String(prefill.tieuDe).trim() : '';
    document.getElementById('inputNoiDung').value = prefill?.noiDung ? String(prefill.noiDung).trim() : '';
    if (currentUser) {
        document.getElementById('formCCCD').value = currentUser.ma_lien_ket || '079203001234';
        document.getElementById('formHoTen').value = currentUser.ho_ten || '';
    }
    const aiBadge = document.getElementById('popupAiBadge');
    if (aiBadge) aiBadge.classList.toggle('hidden', !isAI);
    capNhatHuongDanLoaiDonPopup();
    capNhatHanMucDonNgay();
}

function chonNhomVaMoPopup(idx) {
    if (!hanMucDonHomNay.coTheGui) {
        return alert(`Bạn đã gửi đủ ${hanMucDonHomNay.gioiHanNgay}/${hanMucDonHomNay.gioiHanNgay} đơn trong hôm nay. Vui lòng quay lại gửi tiếp vào ngày mai nhé.`);
    }
    chonNhomQuyenLoi(idx, false);
    const nhom = NHOM_QUYEN_LOI_6[idx];
    chuanBiFormGuiDonSach(nhom.ten, false);
    openModal('modalGuiDon');
}

let hanMucDonHomNay = { daGuiHomNay: 0, gioiHanNgay: 3, conLai: 3, coTheGui: true };

async function capNhatHanMucDonNgay() {
    if (currentUser?.vai_tro !== 'NGUOI_DAN') return;
    const cccd = currentUser?.ma_lien_ket || document.getElementById('formCCCD')?.value || '';
    if (!cccd) return;
    try {
        const res = await fetch(`/api/don-thu/han-muc-ngay?maDinhDanh=${encodeURIComponent(cccd)}`);
        const data = await res.json();
        if (data && typeof data.daGuiHomNay === 'number') {
            hanMucDonHomNay = data;
        }
    } catch {}

    const { daGuiHomNay, gioiHanNgay, conLai, coTheGui } = hanMucDonHomNay;
    const banner = document.getElementById('muc2HanMucBanner');
    const txt = document.getElementById('muc2HanMucText');
    const badge = document.getElementById('muc2HanMucBadge');
    const popBadge = document.getElementById('popupHanMucBadge');
    const btnOpen = document.getElementById('btnMoPopupGuiDonMuc2');
    const btnSubmit = document.getElementById('btnSubmitFormDon');

    if (badge) {
        badge.innerText = `Hôm nay: ${daGuiHomNay}/${gioiHanNgay} đơn`;
        badge.className = coTheGui
            ? 'px-2.5 py-0.5 rounded-full bg-white border border-sky-300 text-sky-900 font-bold text-[11px]'
            : 'px-2.5 py-0.5 rounded-full bg-rose-100 border border-rose-300 text-rose-800 font-bold text-[11px]';
    }
    if (popBadge) {
        popBadge.innerText = coTheGui ? `Hôm nay: ${daGuiHomNay}/${gioiHanNgay} đơn (còn ${conLai} lượt)` : `Đã đủ ${gioiHanNgay}/${gioiHanNgay} đơn hôm nay`;
        popBadge.className = coTheGui ? 'font-bold text-sky-900' : 'font-bold text-rose-700';
    }
    if (txt) {
        if (coTheGui) {
            txt.className = 'text-xs text-slate-600';
            txt.innerHTML = `📌 Tối đa <strong>${gioiHanNgay} đơn/ngày</strong> — Hôm nay bạn còn <strong class="text-teal-800">${conLai} lượt gửi</strong>.`;
        } else {
            txt.className = 'text-xs text-rose-700 font-semibold';
            txt.innerHTML = `⛔ Đã đủ <strong>${gioiHanNgay}/${gioiHanNgay} đơn</strong> hôm nay. Vui lòng gửi tiếp vào ngày mai.`;
        }
    }
    if (banner) {
        banner.className = coTheGui
            ? 'bg-sky-50 border border-sky-200 rounded-xl px-3.5 py-2 text-xs text-slate-700 flex items-center justify-between gap-2'
            : 'bg-rose-50 border border-rose-200 rounded-xl px-3.5 py-2 text-xs text-rose-900 flex items-center justify-between gap-2';
    }
    if (btnOpen) {
        btnOpen.disabled = !coTheGui;
        btnOpen.classList.toggle('opacity-50', !coTheGui);
        btnOpen.classList.toggle('cursor-not-allowed', !coTheGui);
        btnOpen.innerText = coTheGui ? '+ Gửi Đơn Mới' : 'Đã đủ 3/3 đơn hôm nay';
    }
    if (btnSubmit) {
        btnSubmit.disabled = !coTheGui;
        btnSubmit.classList.toggle('opacity-50', !coTheGui);
        btnSubmit.classList.toggle('cursor-not-allowed', !coTheGui);
        btnSubmit.innerText = coTheGui ? 'Gửi đơn lên Bộ phận Tiếp nhận' : 'Đã hết lượt gửi hôm nay (3/3)';
    }
}

function moPopupGuiDonTuMuc2() {
    if (!hanMucDonHomNay.coTheGui) {
        return alert(`Bạn đã gửi đủ ${hanMucDonHomNay.gioiHanNgay}/${hanMucDonHomNay.gioiHanNgay} đơn trong hôm nay. Vui lòng quay lại gửi tiếp vào ngày mai nhé.`);
    }
    if (muc2SelectedIndex < 0) {
        return alert('Vui lòng chọn 1 loại đơn trong Danh mục loại đơn (5 nhóm) hoặc nhờ AI phân loại trước khi gửi đơn!');
    }
    chuanBiFormGuiDonSach(NHOM_QUYEN_LOI_6[muc2SelectedIndex].ten, muc2IsAISelected);
    openModal('modalGuiDon');
}

function thuViDuMuc2(text) {
    const inp = document.getElementById('muc2AiInput');
    if (inp) inp.value = text;
    phanLoaiQuyenLoiAI('muc2');
}

async function phanLoaiQuyenLoiAI() {
    const inp = document.getElementById('muc2AiInput');
    const prompt = inp ? inp.value.trim() : '';
    if (!prompt) return alert('Hãy nhập ngắn gọn việc cần giải quyết để hệ thống phân loại!');

    const btnEl = document.getElementById('btnPhanLoaiMuc2');
    const oldBtnText = btnEl ? btnEl.innerText : 'Phân loại';
    if (btnEl) {
        btnEl.disabled = true;
        btnEl.innerText = 'Đang phân tích...';
    }

    let data;
    try {
        const cccd = currentUser?.ma_lien_ket || '079203001234';
        const res = await fetch('/api/ai-phan-loai-quyen-loi', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ prompt, maDinhDanh: cccd })
        });
        data = await res.json();
    } catch (err) {
        data = { error: 'Không thể kết nối máy chủ phân loại.' };
    } finally {
        if (btnEl) {
            btnEl.disabled = false;
            btnEl.innerText = oldBtnText;
        }
    }

    if (data.error) return alert('Lỗi AI phân loại: ' + data.error);

    const aiDet = document.getElementById('muc2AiDetails');
    if (aiDet) aiDet.open = true;
    const box = document.getElementById('muc2AiResult');
    const confBadge = document.getElementById('muc2AiConfidenceBadge');
    const actionsEl = document.getElementById('muc2AiActions');
    const warnEl = document.getElementById('muc2AiWarn');

    const reasonEl = document.getElementById('muc2AiReason');

    // Trường hợp câu hỏi NGOÀI PHẠM VI BHYT / đơn thư -> Chặn rõ, KHÔNG ép chọn bừa
    if (data.laNgoaiPhamVi || data.nhomIndex < 0) {
        muc2LastAIData = null;
        if (box) {
            box.classList.remove('hidden');
            box.className = 'bg-amber-50/80 border border-amber-300 rounded-xl p-3 space-y-2 text-xs';
            const lblHint = document.getElementById('muc2AiLabelHint');
            const lblSel = document.getElementById('muc2AiSelectedLabel');
            if (lblHint) lblHint.innerText = 'Không thể phân loại:';
            if (lblSel) lblSel.innerText = '⚠️ Nội dung ngoài phạm vi đơn thư BHYT';
            if (reasonEl) {
                reasonEl.classList.remove('hidden');
                reasonEl.innerText = data.lyDoPhanLoai || 'Vui lòng mô tả rõ vướng mắc về quyền lợi BHYT để hệ thống phân loại.';
            }
            if (confBadge) {
                confBadge.classList.remove('hidden');
                confBadge.className = 'px-2 py-0.5 rounded-full text-[10px] font-bold bg-amber-200 text-amber-950';
                confBadge.innerText = data.engine === 'GEMINI_AI' ? '✨ Gemini AI' : '⚡ Bộ lọc';
            }
            if (actionsEl) actionsEl.classList.add('hidden');
            if (warnEl) warnEl.classList.add('hidden');
        }
        return;
    }

    muc2LastAIData = { ...data, promptGoc: prompt };
    const nhomInfo = NHOM_QUYEN_LOI_6[data.nhomIndex] || timNhomQuyenLoiTheoTen(data.nhomQuyenLoi);
    const tenShow = nhomInfo?.tenHienThi || data.nhomQuyenLoi;

    // Tự động mở danh mục 5 nhóm, chọn (auto-select) & làm nổi bật đúng nhóm tương ứng
    const listDet = document.getElementById('muc2ListDetails');
    if (listDet) listDet.open = true;
    chonNhomQuyenLoi(data.nhomIndex, true);

    // Đồng bộ loại đơn
    document.getElementById('inputLoaiThu').value = data.nhomQuyenLoi;
    document.getElementById('inputNhanAIGoiY').value = data.nhomQuyenLoi;
    capNhatHuongDanLoaiDonPopup();

    const conf = Number(data.doTinCay) || 80;
    const engineLabel = data.engine === 'GEMINI_AI' ? '✨ Gemini AI' : '⚡ Chấm điểm trọng số';
    const confTone = conf >= 80
        ? 'bg-emerald-100 text-emerald-900 border border-emerald-300'
        : (conf >= 65 ? 'bg-amber-100 text-amber-950 border border-amber-300' : 'bg-slate-200 text-slate-800 border border-slate-300');

    // Hiển thị panel kết quả gọn ở Mục 2 + nút mở form điền sẵn tiêu đề & nội dung
    if (box) {
        box.classList.remove('hidden');
        box.className = 'bg-teal-50/70 border border-teal-200 rounded-xl p-3 space-y-2 text-xs';
        const lblHint = document.getElementById('muc2AiLabelHint');
        const lblSel = document.getElementById('muc2AiSelectedLabel');
        if (lblHint) lblHint.innerText = 'AI đã chọn & làm nổi bật bên dưới:';
        if (lblSel) lblSel.innerText = `${data.nhomIndex + 1}. ${tenShow}`;
        if (reasonEl) {
            if (data.lyDoPhanLoai) {
                reasonEl.classList.remove('hidden');
                reasonEl.innerText = data.lyDoPhanLoai;
            } else {
                reasonEl.classList.add('hidden');
            }
        }
        if (actionsEl) actionsEl.classList.remove('hidden');

        if (confBadge) {
            confBadge.classList.remove('hidden');
            confBadge.className = `px-2 py-0.5 rounded-full text-[10px] font-bold ${confTone}`;
            confBadge.innerText = `${engineLabel} • ${conf}%`;
        }

        if (warnEl) {
            if (data.canhBaoHoanTien) {
                warnEl.classList.remove('hidden');
                warnEl.innerText = '⚠️ ' + data.canhBaoHoanTien;
            } else {
                warnEl.classList.add('hidden');
            }
        }
    }
}

function moPopupLuatTuMuc2() {
    if (!muc2LastAIData || !muc2LastAIData.luatKhop) return;
    moPopupLuatTheoObj(muc2LastAIData.luatKhop, muc2LastAIData.doanBoiVang);
}

function apDungMuc2VaoPopupDon(prefillContent = true) {
    if (!hanMucDonHomNay.coTheGui) {
        return alert(`Bạn đã gửi đủ ${hanMucDonHomNay.gioiHanNgay}/${hanMucDonHomNay.gioiHanNgay} đơn trong hôm nay. Vui lòng quay lại gửi tiếp vào ngày mai nhé.`);
    }
    const loai = muc2LastAIData?.nhomQuyenLoi || (muc2SelectedIndex >= 0 ? NHOM_QUYEN_LOI_6[muc2SelectedIndex].ten : NHOM_QUYEN_LOI_6[0].ten);
    const prefill = (prefillContent && muc2LastAIData)
        ? {
            tieuDe: muc2LastAIData.tieuDeDeXuat || `${loai}`,
            noiDung: muc2LastAIData.noiDungDeXuat || `Trình bày sự việc: ${muc2LastAIData.promptGoc || ''}`
        }
        : null;
    chuanBiFormGuiDonSach(loai, true, prefill);
    openModal('modalGuiDon');
}

document.getElementById('formDonThu').addEventListener('submit', async (e) => {
    e.preventDefault();
    if (!hanMucDonHomNay.coTheGui) {
        return alert(`Bạn đã gửi đủ ${hanMucDonHomNay.gioiHanNgay}/${hanMucDonHomNay.gioiHanNgay} đơn trong hôm nay. Vui lòng gửi tiếp vào ngày mai nhé.`);
    }
    const fd = new FormData(e.target);
    // Đảm bảo luôn gửi đúng loại đơn & CCCD/Họ tên dù trường đang khóa cứng (disabled/readonly)
    const selLoai = document.getElementById('inputLoaiThu');
    if (selLoai) fd.set('loaiThu', selLoai.value);
    if (currentUser) {
        fd.set('maDinhDanh', currentUser.ma_lien_ket || document.getElementById('formCCCD').value);
        fd.set('hoVaTen', currentUser.ho_ten || document.getElementById('formHoTen').value);
    }
    const fileInputs = e.target.querySelectorAll('.popup-doc-file');
    fileInputs.forEach(inp => {
        if (inp.files && inp.files[0]) {
            fd.append('filesDinhKem', inp.files[0]);
            fd.append('fileLabels', inp.dataset.docLabel || 'Giấy tờ đính kèm');
        }
    });

    const res = await fetch('/api/don-thu', { method: 'POST', body: fd });
    const data = await res.json();
    if (data.success) {
        if (data.hanMuc) hanMucDonHomNay = data.hanMuc;
        alert(`Gửi đơn thành công! Mã đơn của bạn là: ${data.maDonThu}.\nHôm nay bạn đã gửi ${hanMucDonHomNay.daGuiHomNay}/${hanMucDonHomNay.gioiHanNgay} đơn (còn ${hanMucDonHomNay.conLai} lượt).`);
        e.target.reset();
        if (currentUser) {
            document.getElementById('formCCCD').value = currentUser.ma_lien_ket || '079203001234';
            document.getElementById('formHoTen').value = currentUser.ho_ten;
        }
        if (muc2SelectedIndex >= 0 && selLoai) {
            selLoai.value = NHOM_QUYEN_LOI_6[muc2SelectedIndex].ten;
        }
        document.getElementById('inputLinhVuc').value = 'Bảo hiểm Y tế (BHYT)';
        capNhatHuongDanLoaiDonPopup();
        closeModal('modalGuiDon');
        await capNhatHanMucDonNgay();
        loadDonThu();
    } else {
        if (data.hanMuc) {
            hanMucDonHomNay = data.hanMuc;
            capNhatHanMucDonNgay();
        }
        alert(data.error || 'Không thể gửi đơn lúc này.');
    }
});


// ==========================================================
// MỤC 3A: BỘ PHẬN TIẾP NHẬN & CÁN BỘ CHUYÊN MÔN (QUY TRÌNH 2 TUYẾN CHẶT CHẼ)
// ==========================================================
function badgeTrangThai(tt) {
    if (tt === 'Đã hoàn thành') return 'bg-emerald-100 text-emerald-800 border border-emerald-300';
    if (tt === 'Đang xử lý') return 'bg-sky-100 text-sky-800 border border-sky-300';
    if (tt === 'Yêu cầu bổ sung hồ sơ') return 'bg-amber-100 text-amber-900 border border-amber-300';
    if (tt === 'Từ chối tiếp nhận') return 'bg-rose-100 text-rose-800 border border-rose-300';
    return 'bg-slate-100 text-slate-800 border border-slate-300';
}

function nhanTrangThaiDonGian(tt) {
    if (tt === 'Yêu cầu bổ sung hồ sơ') return 'Chờ bổ sung hồ sơ';
    return tt || 'Chờ tiếp nhận';
}

// Hiển thị thẳng trạng thái kết quả (✓ Được chấp thuận / ✕ Không được chấp thuận) cho đơn đã giải quyết
function layNhanVaMauTrangThaiDon(d) {
    const tt = d?.trang_thai_hien_tai || 'Chờ tiếp nhận';
    if (tt === 'Đã hoàn thành') {
        const checkText = `${d?.tieu_de_phan_hoi || ''} ${d?.moc_moi_nhat || ''}`;
        if (/không được chấp thuận/i.test(checkText)) {
            return {
                label: '✕ Không được chấp thuận',
                cls: 'bg-rose-100 text-rose-800 border border-rose-300'
            };
        }
        return {
            label: '✓ Được chấp thuận',
            cls: 'bg-emerald-100 text-emerald-800 border border-emerald-300'
        };
    }
    return {
        label: nhanTrangThaiDonGian(tt),
        cls: badgeTrangThai(tt)
    };
}

function timChuyenMonPhuHop(loaiThu, specialistList) {
    const nLoai = normalizeClient(loaiThu || '');
    if (!specialistList || specialistList.length === 0) return null;
    const scored = specialistList.map(cb => {
        const nNV = normalizeClient(`${cb.nhiem_vu || ''} ${cb.chuc_vu || ''}`);
        let score = 0;
        if (nLoai && nNV.includes(nLoai)) score += 100;
        const keywords = [
            ['hoan tien', 'hoan tien'],
            ['thanh toan truc tiep', 'thanh toan truc tiep'],
            ['khieu nai', 'khieu nai'],
            ['phau thuat', 'phau thuat'],
            ['vat tu', 'vat tu'],
            ['hiem ngheo', 'hiem ngheo'],
            ['5 nam', '5 nam'],
            ['chat luong', 'chat luong'],
            ['gia han', 'gia han'],
            ['the bhyt', 'the bhyt']
        ];
        for (const [k1, k2] of keywords) {
            if (nLoai.includes(k1) && nNV.includes(k2)) score += 30;
        }
        return { cb, score };
    });
    scored.sort((a, b) => b.score - a.score);
    return scored[0]?.score > 0 ? scored[0].cb : specialistList[0];
}

function renderBadgeSLA(sla) {
    if (!sla || !sla.nhanSLA || sla.mucSLA === 'HOAN_THANH') return '';
    if (sla.mucSLA === 'QUA_HAN') {
        return `<span class="inline-block px-2 py-0.5 rounded-full text-[10px] font-bold bg-rose-100 text-rose-800 border border-rose-300">🔴 ${escapeHTML(sla.nhanSLA)}</span>`;
    }
    if (sla.mucSLA === 'SAP_HAN') {
        return `<span class="inline-block px-2 py-0.5 rounded-full text-[10px] font-semibold bg-amber-100 text-amber-900 border border-amber-300">🟡 ${escapeHTML(sla.nhanSLA)}</span>`;
    }
    return `<span class="inline-block px-2 py-0.5 rounded-full text-[10px] font-medium bg-emerald-50 text-emerald-800 border border-emerald-200">🟢 ${escapeHTML(sla.nhanSLA)}</span>`;
}

function hienThongBaoLienKetThe(msg, isSuccess = false) {
    const el = document.getElementById('lk_statusMsg');
    if (!el) return;
    el.innerText = msg || 'Có lỗi xảy ra, vui lòng thử lại.';
    el.className = isSuccess
        ? 'px-3 py-2 rounded-xl text-xs font-semibold leading-snug bg-emerald-50 border border-emerald-300 text-emerald-900'
        : 'px-3 py-2 rounded-xl text-xs font-semibold leading-snug bg-rose-50 border border-rose-300 text-rose-800';
    el.classList.remove('hidden');
}

function anThongBaoLienKetThe() {
    const el = document.getElementById('lk_statusMsg');
    if (el) {
        el.innerText = '';
        el.classList.add('hidden');
    }
}

function moPopupLienKetTheBHYT() {
    document.getElementById('formLienKetThe')?.reset();
    anThongBaoLienKetThe();
    const btn = document.getElementById('btnSubmitLienKetThe');
    if (btn) {
        btn.disabled = false;
        btn.innerHTML = 'Gửi yêu cầu liên kết &rarr;';
    }
    openModal('modalLienKetTheBHYT');
    setTimeout(() => document.getElementById('lk_soThe')?.focus(), 80);
}

function dongPopupLienKetTheBHYT() {
    anThongBaoLienKetThe();
    const btn = document.getElementById('btnSubmitLienKetThe');
    if (btn) {
        btn.disabled = false;
        btn.innerHTML = 'Gửi yêu cầu liên kết &rarr;';
    }
    closeModal('modalLienKetTheBHYT');
}

async function guiYeuCauLienKetTheBHYT(e) {
    e.preventDefault();
    anThongBaoLienKetThe();
    const btn = document.getElementById('btnSubmitLienKetThe');
    const cccd = String(currentUser?.ma_lien_ket || '').trim();
    const hoVaTen = String(currentUser?.ho_ten || 'Công dân').trim();
    const soTheBHYT = String(document.getElementById('lk_soThe')?.value || '').trim().toUpperCase().replace(/\s+/g, '');
    const noiDangKyKcb = String(document.getElementById('lk_noiDK')?.value || '').trim();

    if (!cccd) {
        return hienThongBaoLienKetThe('Phiên đăng nhập chưa có số CCCD hợp lệ. Vui lòng đăng nhập lại.', false);
    }
    if (!soTheBHYT || soTheBHYT.length < 10 || !/^[A-Z0-9]+$/.test(soTheBHYT)) {
        return hienThongBaoLienKetThe('Số thẻ BHYT chưa hợp lệ (cần tối thiểu 10 ký tự chữ/số không dấu, VD: GD4790123456789).', false);
    }
    if (!noiDangKyKcb || noiDangKyKcb.length < 4) {
        return hienThongBaoLienKetThe('Vui lòng nhập đầy đủ tên Nơi đăng ký KCB ban đầu ghi trên thẻ.', false);
    }

    if (btn) {
        btn.disabled = true;
        btn.innerText = '⏳ Đang gửi yêu cầu...';
    }
    try {
        const res = await fetch('/api/ca-nhan/yeu-cau-lien-ket-the', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ maDinhDanh: cccd, hoVaTen, soTheBHYT, noiDangKyKcb })
        });
        let data = null;
        try { data = await res.json(); } catch {}
        if (!res.ok || !data?.success) {
            return hienThongBaoLienKetThe(data?.error || data?.message || 'Không thể gửi yêu cầu liên kết thẻ lúc này. Vui lòng thử lại.', false);
        }
        hienThongBaoLienKetThe(`✅ ${data.message || 'Đã gửi yêu cầu xác thực & liên kết thẻ BHYT thành công!'}`, true);
        if (typeof khoiTaoTrangCaNhan === 'function') khoiTaoTrangCaNhan();
        if (typeof loadDonThu === 'function') loadDonThu();
        setTimeout(() => {
            if (!document.getElementById('modalLienKetTheBHYT')?.classList.contains('hidden')) {
                dongPopupLienKetTheBHYT();
            }
        }, 2200);
    } catch (err) {
        hienThongBaoLienKetThe(err?.message || 'Lỗi kết nối máy chủ khi gửi yêu cầu liên kết thẻ.', false);
    } finally {
        if (btn) {
            btn.disabled = false;
            btn.innerHTML = 'Gửi yêu cầu liên kết &rarr;';
        }
    }
}

function xemHuongDanMuaBHYTDieu16() {
    switchTab('TRA_CUU');
    setTimeout(() => {
        if (typeof chonTinhHuongNhanhMuc1 === 'function') {
            chonTinhHuongNhanhMuc1('Mua BHYT lần đầu hôm nay thì ngày mai có sử dụng liền được không?', 'NGOAI_TRU', false, null);
        }
    }, 150);
}

// Trang cá nhân công dân (hiển thị Thẻ BHYT tóm tắt hoặc trạng thái chưa liên kết thẻ, 2 lối tắt chức năng & các đơn gần đây)
async function khoiTaoTrangCaNhan() {
    if (currentUser?.vai_tro !== 'NGUOI_DAN') return;
    const cccd = currentUser.ma_lien_ket || '079203001234';
    const setT = (id, v) => { const el = document.getElementById(id); if (el) el.innerText = v; };
    const warnEl = document.getElementById('cn_dataWarn');
    if (warnEl) warnEl.classList.add('hidden');
    setT('cn_hoTen', currentUser.ho_ten || 'Công dân');
    setT('cn_cccd', `CCCD: ${cccd}`);

    const cardCoThe = document.getElementById('cn_theBHYT_coThe');
    const cardChuaCoThe = document.getElementById('cn_theBHYT_chuaCoThe');

    // Tải độc lập từng API để 1 API lỗi không làm mất dữ liệu các phần còn lại
    let apiErrorMsg = '';
    try {
        const caNhanRes = await fetch(`/api/ca-nhan/${encodeURIComponent(cccd)}`);
        const caNhan = await caNhanRes.json();
        if (!caNhanRes.ok || caNhan?.error) {
            apiErrorMsg = caNhan?.error || 'Không kết nối được cơ sở dữ liệu hồ sơ BHYT.';
        } else {
            const hs = caNhan?.hoSo || null;
            const coThe = Boolean(caNhan?.coTheBHYT && hs && hs.ma_the_bhyt);
            currentUser.coTheBHYT = coThe;
            localStorage.setItem('user_is027', JSON.stringify(currentUser));

            if (coThe) {
                muc1HoSo = hs;
                cardCoThe?.classList.remove('hidden');
                cardChuaCoThe?.classList.add('hidden');
                setT('cn_badgeMuc', `Mã ${hs.ma_quyen_loi || 4} • Hưởng ${hs.muc_huong_co_ban || 80}%`);
                setT('cn_soThe', hs.ma_the_bhyt);
                setT('cn_noiDK', hs.noi_dang_ky_kcb || 'Đang cập nhật');
                setT('cn_khuVuc', hs.khu_vuc_sinh_song || caNhan?.nguoiDan?.dia_chi || 'TP. Hồ Chí Minh');
                setT('cn_5nam', hs.du_5_nam_lien_tuc ? 'Đã đủ 5 năm liên tục' : 'Chưa đủ 5 năm liên tục');
            } else {
                muc1HoSo = null;
                cardCoThe?.classList.add('hidden');
                cardChuaCoThe?.classList.remove('hidden');
            }
            if (typeof render6NhomGrid === 'function') render6NhomGrid();
        }
    } catch (err) {
        apiErrorMsg = err.message;
    }

    try {
        const hanMucRes = await fetch(`/api/don-thu/han-muc-ngay?maDinhDanh=${encodeURIComponent(cccd)}`);
        if (hanMucRes.ok) {
            const hanMuc = await hanMucRes.json();
            if (hanMuc && typeof hanMuc.daGuiHomNay === 'number') {
                hanMucDonHomNay = hanMuc;
                setT('cn_hanMucPill', `Hôm nay: ${hanMuc.daGuiHomNay}/${hanMuc.gioiHanNgay} đơn`);
            }
        }
    } catch {}

    try {
        const donRes = await fetch(`/api/don-thu?maDinhDanh=${encodeURIComponent(cccd)}`);
        const donList = donRes.ok ? await donRes.json() : [];
        const listArr = Array.isArray(donList) ? donList : [];
        const dangXL = listArr.filter(d => d.trang_thai_hien_tai === 'Đang xử lý').length;
        const canBS = listArr.filter(d => d.trang_thai_hien_tai === 'Yêu cầu bổ sung hồ sơ').length;
        const choTN = listArr.filter(d => d.trang_thai_hien_tai === 'Chờ tiếp nhận').length;
        setT('cn_donSummaryText', `${listArr.length} đơn • ${choTN} chờ • ${dangXL} đang xử lý${canBS > 0 ? ` • ${canBS} cần bổ sung` : ''}`);

        const recentEl = document.getElementById('cn_recentDonList');
        if (recentEl) {
            recentEl.innerHTML = listArr.slice(0, 4).map(d => {
                const nhomInfo = timNhomQuyenLoiTheoTen(d.loai_thu);
                const loaiShow = nhomInfo?.tenHienThi || d.loai_thu;
                const stBadge = layNhanVaMauTrangThaiDon(d);
                const rawLbl = String(stBadge.label || '').replace(/^[✓✕]\s*/, '').trim();
                let stitchPillCls = 'bg-[#ECEEF5] text-[#414751]';
                let stitchIcon = 'schedule';
                if (/không được chấp thuận|từ chối/i.test(rawLbl)) {
                    stitchPillCls = 'bg-[#FFDAD6] text-[#93000A]';
                    stitchIcon = 'cancel';
                } else if (/được chấp thuận|hoàn thành/i.test(rawLbl)) {
                    stitchPillCls = 'bg-[#86F2E4] text-[#006F66]';
                    stitchIcon = 'check_circle';
                } else if (/bổ sung/i.test(rawLbl)) {
                    stitchPillCls = 'bg-[#FFDAC6] text-[#7C3900]';
                    stitchIcon = 'warning';
                } else if (/đang xử lý/i.test(rawLbl)) {
                    stitchPillCls = 'bg-[#DDE3EF] text-[#004E8B]';
                    stitchIcon = 'pending';
                }
                return `
                    <div role="button" tabindex="0" onclick="moPopupChiTietDon('${escapeHTML(d.ma_don_thu)}')"
                        class="py-3.5 px-2.5 rounded-xl hover:bg-[#F2F3FA] transition-colors flex flex-wrap items-center justify-between gap-3 cursor-pointer">
                        <div class="flex flex-col gap-1 min-w-0 flex-1">
                            <div class="flex flex-wrap items-center gap-2">
                                <span class="font-mono-stitch text-[13px] font-medium text-[#414751]">${escapeHTML(d.ma_don_thu || '---')}</span>
                                <span class="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[12px] font-semibold ${stitchPillCls}">
                                    <span class="material-symbols-outlined text-[14px]" aria-hidden="true">${stitchIcon}</span>
                                    <span>${escapeHTML(rawLbl)}</span>
                                </span>
                                <span class="inline-flex items-center gap-1 text-[12px] text-[#414751]">
                                    <span class="material-symbols-outlined text-[15px]" aria-hidden="true">calendar_today</span>
                                    <span>${d.ngay_gui ? new Date(d.ngay_gui).toLocaleDateString('vi-VN') : ''}</span>
                                </span>
                            </div>
                            <p class="font-semibold text-[14px] text-[#191C21] truncate">${escapeHTML(loaiShow)}</p>
                        </div>
                        <span class="inline-flex items-center gap-1 font-semibold text-[12.5px] text-[#004E8B] shrink-0">
                            <span>Xem lịch sử</span>
                            <span class="material-symbols-outlined text-[16px]" aria-hidden="true">arrow_forward</span>
                        </span>
                    </div>
                `;
            }).join('') || '<p class="text-[#414751] text-sm text-center py-4">Chưa có đơn thư nào. Chọn mục "Gửi Đơn Thư" để tạo đơn mới.</p>';
        }
    } catch {}

    if (apiErrorMsg && warnEl) {
        warnEl.innerText = `⚠️ Không thể nạp hồ sơ BHYT từ máy chủ (${apiErrorMsg}). Vui lòng kiểm tra dịch vụ PostgreSQL đang chạy.`;
        warnEl.classList.remove('hidden');
    }
}

let lichTuanOffset = 0;
let tkbRealtimeTimer = null;
let cbTodayRealtimeTimer = null;
let tkbDragState = null; // { source: 'PALETTE' | 'CELL', maCanBo, maLich, tenCanBo }
let tkbDropHandled = false;
let tkbToastTimer = null;
let tkbSelectedSpecialist = null; // Hỗ trợ bấm chọn nhanh rồi bấm ô lịch (phụ thêm cho kéo-thả)

async function parseJsonAnToanTKB(res) {
    const rawText = await res.text();
    try {
        return { ok: res.ok, status: res.status, data: JSON.parse(rawText), rawText };
    } catch {
        const msg = res.status === 404
            ? 'Máy chủ chưa nạp API Thời khóa biểu mới (404). Vui lòng khởi động lại "node server.js" rồi bấm Ctrl + Shift + R.'
            : `Máy chủ trả về phản hồi không hợp lệ (HTTP ${res.status}): ${rawText.replace(/<[^>]+>/g, ' ').trim().slice(0, 140)}`;
        return { ok: false, status: res.status, data: { success: false, error: msg }, rawText };
    }
}

function dungTatCaRealtimeLich() {
    if (tkbRealtimeTimer) {
        clearInterval(tkbRealtimeTimer);
        tkbRealtimeTimer = null;
    }
    if (cbTodayRealtimeTimer) {
        clearInterval(cbTodayRealtimeTimer);
        cbTodayRealtimeTimer = null;
    }
}

function hienThongBaoTKB(msg, tone = 'success') {
    const el = document.getElementById('cbScheduleToast');
    if (!el) return;
    el.innerText = msg;
    el.className = tone === 'danger'
        ? 'px-3.5 py-2 rounded-xl text-xs font-semibold bg-rose-50 border border-rose-300 text-rose-900'
        : (tone === 'error'
            ? 'px-3.5 py-2 rounded-xl text-xs font-semibold bg-amber-50 border border-amber-300 text-amber-950'
            : 'px-3.5 py-2 rounded-xl text-xs font-semibold bg-emerald-50 border border-emerald-300 text-emerald-900');
    el.classList.remove('hidden');
    if (tkbToastTimer) clearTimeout(tkbToastTimer);
    tkbToastTimer = setTimeout(() => el.classList.add('hidden'), 3800);
}

function chuyenCheDoXemCanBo(mode = 'LIST', silent = false) {
    // Chỉ Bộ phận Tiếp nhận mới được bật chế độ Thời khóa biểu thông minh
    if (mode === 'SCHEDULE' && currentUser?.vai_tro !== 'TIEP_NHAN') {
        mode = 'LIST';
    }
    const isSched = mode === 'SCHEDULE';
    document.getElementById('cbListPanel')?.classList.toggle('hidden', isSched);
    document.getElementById('cbWeeklySchedulePanel')?.classList.toggle('hidden', !isSched);

    const btnL = document.getElementById('btnViewCbList');
    const btnS = document.getElementById('btnViewCbSchedule');
    if (btnL) {
        btnL.className = !isSched
            ? 'px-3 py-1 rounded-md bg-slate-900 text-white font-bold'
            : 'px-3 py-1 rounded-md text-slate-700 hover:bg-white font-semibold';
    }
    if (btnS) {
        btnS.className = isSched
            ? 'px-3 py-1 rounded-md bg-slate-900 text-white font-bold'
            : 'px-3 py-1 rounded-md text-slate-700 hover:bg-white font-semibold';
    }

    if (tkbRealtimeTimer) {
        clearInterval(tkbRealtimeTimer);
        tkbRealtimeTimer = null;
    }

    if (!silent) {
        if (isSched) {
            taiLichXuLyTuan(lichTuanOffset, false);
            tkbRealtimeTimer = setInterval(() => {
                if (currentUser?.vai_tro !== 'TIEP_NHAN') return dungTatCaRealtimeLich();
                const panel = document.getElementById('cbWeeklySchedulePanel');
                if (!panel || panel.classList.contains('hidden') || tkbDragState) return;
                taiLichXuLyTuan(lichTuanOffset, true);
            }, 10000);
        } else {
            loadDonThu();
        }
    }
}

function renderChamTrangThaiHoatDongHTML(mucHoatDong = 'CHUA_HOAT_DONG') {
    if (mucHoatDong === 'ONLINE') {
        return '<span class="w-2.5 h-2.5 rounded-full bg-emerald-500 ring-4 ring-emerald-100 animate-pulse shrink-0"></span>';
    }
    if (mucHoatDong === 'RECENT_TODAY') {
        return '<span class="w-2.5 h-2.5 rounded-full bg-amber-400 ring-4 ring-amber-100 shrink-0"></span>';
    }
    return '<span class="w-2.5 h-2.5 rounded-full bg-slate-300 ring-2 ring-slate-100 shrink-0"></span>';
}

function batDauKeoCanBoTuKhay(event, maCanBo, tenCanBo) {
    tkbDropHandled = false;
    tkbDragState = { source: 'PALETTE', maCanBo, maLich: '', tenCanBo };
    if (event.dataTransfer) {
        event.dataTransfer.effectAllowed = 'copyMove';
        event.dataTransfer.setData('text/plain', JSON.stringify(tkbDragState));
    }
    event.currentTarget?.classList.add('opacity-60', 'ring-2', 'ring-sky-500');
}

function batDauKeoTheTrongLich(event, maLich, maCanBo, tenCanBo) {
    event.stopPropagation();
    tkbDropHandled = false;
    tkbDragState = { source: 'CELL', maCanBo, maLich, tenCanBo };
    if (event.dataTransfer) {
        event.dataTransfer.effectAllowed = 'copyMove';
        event.dataTransfer.setData('text/plain', JSON.stringify(tkbDragState));
    }
    event.currentTarget?.classList.add('opacity-50', 'scale-95');
    document.getElementById('cbScheduleRemoveDropZone')?.classList.remove('hidden');
}

function chonNhanhCanBoXepLich(maCanBo, tenCanBo) {
    if (tkbSelectedSpecialist && tkbSelectedSpecialist.maCanBo === maCanBo) {
        tkbSelectedSpecialist = null;
        hienThongBaoTKB('Đã bỏ chọn cán bộ xếp nhanh.', 'success');
    } else {
        tkbSelectedSpecialist = { maCanBo, tenCanBo };
        hienThongBaoTKB(`📌 Đang chọn ${tenCanBo} — Bạn có thể KÉO THẢ hoặc BẤM TRỰC TIẾP vào ô Ngày/Buổi bên dưới để xếp lịch.`, 'success');
    }
    document.querySelectorAll('.tkb-palette-card').forEach(el => {
        const isSel = tkbSelectedSpecialist && el.dataset.macb === tkbSelectedSpecialist.maCanBo;
        el.classList.toggle('ring-2', Boolean(isSel));
        el.classList.toggle('ring-sky-600', Boolean(isSel));
        el.classList.toggle('bg-sky-50', Boolean(isSel));
    });
}

async function xepLichCanBoVaoO(maCanBo, tenCanBo, dateKey, buoi, moveFromMaLich = '') {
    try {
        const res = await fetch('/api/don-thu/thoi-khoa-bieu/phan-cong', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                maCanBo,
                dateKey,
                buoi,
                moveFromMaLich
            })
        });
        const parsed = await parseJsonAnToanTKB(res);
        if (!parsed.ok || !parsed.data?.success) {
            return hienThongBaoTKB(parsed.data?.error || 'Không thể lưu lịch trực vào thời khóa biểu.', 'error');
        }
        const nhanBuoi = buoi === 'CHIEU' ? 'Buổi Chiều' : 'Buổi Sáng';
        const [, mm, dd] = dateKey.split('-');
        hienThongBaoTKB(`✅ Đã xếp ${parsed.data.tenCanBo || tenCanBo || maCanBo} vào ${nhanBuoi} ngày ${dd}/${mm} (đã đồng bộ Realtime sang Cán bộ chuyên môn).`, 'success');
        await taiLichXuLyTuan(lichTuanOffset, true);
    } catch (err) {
        hienThongBaoTKB(`Lỗi kết nối khi xếp thời khóa biểu: ${err.message}. Hãy kiểm tra node server.js đang chạy.`, 'error');
    }
}

async function bamChonOLichXepNhanh(dateKey, buoi) {
    if (!tkbSelectedSpecialist || !tkbSelectedSpecialist.maCanBo) return;
    await xepLichCanBoVaoO(tkbSelectedSpecialist.maCanBo, tkbSelectedSpecialist.tenCanBo, dateKey, buoi, '');
}

function ketThucKeoCanBo(event) {
    event.currentTarget?.classList.remove('opacity-60', 'ring-2', 'ring-sky-500');
    document.querySelectorAll('.tkb-slot-cell').forEach(td => td.classList.remove('ring-2', 'ring-inset', 'ring-sky-500', 'bg-sky-100/80'));
    tkbDragState = null;
}

async function ketThucKeoTheTrongLich(event, maLich, tenCanBo) {
    event.currentTarget?.classList.remove('opacity-50', 'scale-95');
    const removeZone = document.getElementById('cbScheduleRemoveDropZone');
    removeZone?.classList.add('hidden');
    removeZone?.classList.remove('bg-rose-200', 'border-rose-600', 'scale-[1.01]');
    document.querySelectorAll('.tkb-slot-cell').forEach(td => td.classList.remove('ring-2', 'ring-inset', 'ring-sky-500', 'bg-sky-100/80'));

    const wasHandled = tkbDropHandled;
    const stateBackup = tkbDragState;
    tkbDragState = null;

    // Nếu người dùng kéo thẻ từ trong bảng lịch và thả hẳn ra ngoài phạm vi bảng lịch -> tự động gỡ lịch ngay không dấu vết!
    // Bỏ qua tọa độ (0,0) khi trình duyệt hủy drag (nhấn Esc / trượt nhẹ) để tránh xóa nhầm ngoài ý muốn
    if (!wasHandled && stateBackup && stateBackup.source === 'CELL') {
        const tableEl = document.getElementById('cbWeeklyScheduleTable');
        if (tableEl) {
            const rect = tableEl.getBoundingClientRect();
            const x = Number(event.clientX);
            const y = Number(event.clientY);
            const hasValidCoords = !(x === 0 && y === 0);
            const droppedOutsideTable = hasValidCoords
                && (x < rect.left - 8 || x > rect.right + 8 || y < rect.top - 8 || y > rect.bottom + 8);
            if (droppedOutsideTable) {
                await goLichKhoiThoiKhoaBieu(maLich, tenCanBo);
            }
        }
    }
}

function xuLyDragOverOLich(event) {
    event.preventDefault();
    event.stopPropagation();
    if (event.dataTransfer) {
        event.dataTransfer.dropEffect = tkbDragState?.source === 'CELL' ? 'move' : 'copy';
    }
    event.currentTarget?.classList.add('ring-2', 'ring-inset', 'ring-sky-500', 'bg-sky-100/80');
}

function xuLyDragLeaveOLich(event) {
    event.currentTarget?.classList.remove('ring-2', 'ring-inset', 'ring-sky-500', 'bg-sky-100/80');
}

async function xuLyDropVaoOLich(event, dateKey, buoi) {
    event.preventDefault();
    event.stopPropagation();
    event.currentTarget?.classList.remove('ring-2', 'ring-inset', 'ring-sky-500', 'bg-sky-100/80');

    let payload = tkbDragState;
    if ((!payload || !payload.maCanBo) && event.dataTransfer) {
        try { payload = JSON.parse(event.dataTransfer.getData('text/plain') || '{}'); } catch {}
    }
    if (!payload || !payload.maCanBo) return;

    tkbDropHandled = true;
    document.getElementById('cbScheduleRemoveDropZone')?.classList.add('hidden');
    await xepLichCanBoVaoO(
        payload.maCanBo,
        payload.tenCanBo,
        dateKey,
        buoi,
        payload.source === 'CELL' ? (payload.maLich || '') : ''
    );
}

function xuLyDragOverVungXoaLich(event) {
    if (!tkbDragState || tkbDragState.source !== 'CELL') return;
    event.preventDefault();
    event.stopPropagation();
    if (event.dataTransfer) event.dataTransfer.dropEffect = 'move';
    event.currentTarget?.classList.add('bg-rose-200', 'border-rose-600', 'scale-[1.01]');
}

function xuLyDragLeaveVungXoaLich(event) {
    event.currentTarget?.classList.remove('bg-rose-200', 'border-rose-600', 'scale-[1.01]');
}

async function xuLyDropVungXoaLich(event) {
    event.preventDefault();
    event.stopPropagation();
    event.currentTarget?.classList.remove('bg-rose-200', 'border-rose-600', 'scale-[1.01]');
    if (!tkbDragState || tkbDragState.source !== 'CELL' || !tkbDragState.maLich) return;
    tkbDropHandled = true;
    await goLichKhoiThoiKhoaBieu(tkbDragState.maLich, tkbDragState.tenCanBo);
}

function xuLyDragOverNgoaiBangLich(event) {
    if (!tkbDragState || tkbDragState.source !== 'CELL') return;
    if (event.target?.closest?.('.tkb-slot-cell')) return;
    event.preventDefault();
    if (event.dataTransfer) event.dataTransfer.dropEffect = 'move';
}

async function xuLyDropNgoaiBangLich(event) {
    if (!tkbDragState || tkbDragState.source !== 'CELL' || !tkbDragState.maLich) return;
    if (event.target?.closest?.('.tkb-slot-cell')) return;
    event.preventDefault();
    tkbDropHandled = true;
    await goLichKhoiThoiKhoaBieu(tkbDragState.maLich, tkbDragState.tenCanBo);
}

async function goLichKhoiThoiKhoaBieu(maLich, tenCanBo = '') {
    if (!maLich) return;
    try {
        const res = await fetch(`/api/don-thu/thoi-khoa-bieu/${encodeURIComponent(maLich)}`, {
            method: 'DELETE'
        });
        const parsed = await parseJsonAnToanTKB(res);
        if (!parsed.ok || !parsed.data?.success) {
            return hienThongBaoTKB(parsed.data?.error || 'Không thể gỡ lịch trực.', 'error');
        }
        hienThongBaoTKB(`🗑️ Đã gỡ lịch trực của ${tenCanBo || 'cán bộ'} — bên Cán bộ chuyên môn tự động xóa sạch không dấu vết.`, 'danger');
        await taiLichXuLyTuan(lichTuanOffset, true);
    } catch (err) {
        hienThongBaoTKB(`Lỗi kết nối khi gỡ lịch: ${err.message}`, 'error');
    }
}

// THẺ THỐNG NHẤT (XANH DƯƠNG CHUẨN / TỰ ĐỔI MÀU VÀNG KHI ĐANG CHỜ BỔ SUNG HỒ SƠ)
// Dùng đồng bộ cho cả Thời khóa biểu Bộ phận Tiếp nhận & Lịch Realtime bên Cán bộ chuyên môn!
function renderTheCanBoThongNhatHTML(it, opts = {}) {
    const isChoBoSung = it.trangThaiHoSo === 'CHO_BO_SUNG' || Number(it.so_don_cho_bo_sung) > 0;
    const isDraggable = Boolean(opts.draggable);
    const showSlotHeader = Boolean(opts.showSlotHeader);
    const safeMaLich = escapeHTML(it.ma_lich_tiep || '');
    const safeMaCB = escapeHTML(it.ma_can_bo || '');
    const safeTen = escapeHTML(it.ten_can_bo || it.ma_can_bo || '');

    // Màu thẻ thống nhất: mặc định XANH DƯƠNG NHẠT VIỀN XANH (giống hình mẫu), tự chuyển VÀNG khi đang Chờ bổ sung hồ sơ
    const cardCls = isChoBoSung
        ? 'bg-gradient-to-br from-amber-50 to-yellow-50/90 border-2 border-amber-400 hover:border-amber-500'
        : 'bg-gradient-to-br from-sky-50 to-teal-50/75 border-2 border-sky-300 hover:border-sky-500';
    const statusTextCls = isChoBoSung
        ? 'text-amber-900'
        : (it.mucHoatDong === 'ONLINE'
            ? 'text-emerald-800'
            : (it.mucHoatDong === 'RECENT_TODAY' ? 'text-amber-800' : 'text-slate-500'));
    const roleTextCls = isChoBoSung ? 'text-amber-950' : 'text-sky-900';

    const statusBadgeHtml = isChoBoSung
        ? `<div class="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-full bg-amber-100 text-amber-950 border border-amber-300 text-[9px] font-extrabold">⏳ Chờ bổ sung hồ sơ${it.ma_don_lien_quan ? ` • ${escapeHTML(it.ma_don_lien_quan)}` : ''}</div>`
        : (Number(it.so_don_dang_xu_ly) > 0
            ? `<div class="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-full bg-sky-100 text-sky-900 border border-sky-300 text-[9px] font-bold">📋 Đang xử lý (${it.so_don_dang_xu_ly} đơn)</div>`
            : '');

    const dragAttrs = isDraggable
        ? `draggable="true"
           ondragstart="batDauKeoTheTrongLich(event, '${safeMaLich}', '${safeMaCB}', '${safeTen}')"
           ondragend="ketThucKeoTheTrongLich(event, '${safeMaLich}', '${safeTen}')"
           title="Kéo sang ô khác để đổi lịch, hoặc kéo thả ra ngoài bảng lịch để gỡ ngay"`
        : '';

    return `
        <div ${dragAttrs}
            class="relative group ${isDraggable ? 'cursor-grab active:cursor-grabbing' : ''} p-2.5 rounded-xl ${cardCls} shadow-2xs transition-all text-[11px] space-y-1 select-none">
            ${isDraggable ? `
                <button type="button" onclick="event.stopPropagation(); goLichKhoiThoiKhoaBieu('${safeMaLich}', '${safeTen}')"
                    title="Gỡ khỏi lịch biểu"
                    class="absolute top-1.5 right-1.5 w-5 h-5 rounded-full bg-white/90 hover:bg-rose-100 text-slate-400 hover:text-rose-700 border border-slate-200 flex items-center justify-center text-[10px] font-bold opacity-85 group-hover:opacity-100">
                    ✕
                </button>
            ` : ''}
            ${showSlotHeader ? `
                <div class="flex flex-wrap items-center justify-between gap-1 pb-1 border-b ${isChoBoSung ? 'border-amber-200/80' : 'border-sky-200/70'}">
                    <span class="font-extrabold text-[10px] ${isChoBoSung ? 'text-amber-950' : 'text-sky-950'}">${escapeHTML(it.nhanBuoi || '')}</span>
                    <span class="px-1.5 py-0.5 rounded-full text-[9px] font-bold ${it.laHomNay ? 'bg-sky-700 text-white' : 'bg-white text-slate-700 border border-slate-300'}">${escapeHTML(it.thuNgayLabel || '')}</span>
                </div>
            ` : ''}
            <div class="flex items-center gap-1.5 ${isDraggable ? 'pr-5' : ''}">
                <span class="text-xs leading-none">🧑‍⚕️</span>
                ${isChoBoSung
                    ? '<span class="w-2.5 h-2.5 rounded-full bg-amber-500 ring-4 ring-amber-100 animate-pulse shrink-0"></span>'
                    : renderChamTrangThaiHoatDongHTML(it.mucHoatDong)}
                <strong class="text-slate-950 truncate">${safeTen}</strong>
            </div>
            <div class="text-[10px] font-bold ${statusTextCls} leading-tight">
                ${escapeHTML(it.nhanTrangThai || 'Đang trực chuyên môn')}
            </div>
            <div class="text-[10px] text-slate-700 leading-tight line-clamp-2">
                <span class="font-semibold ${roleTextCls}">${escapeHTML(it.chuc_vu || 'Cán bộ chuyên môn BHYT')}</span> • ${escapeHTML(it.chuyen_mon_ngan || '')}
            </div>
            ${statusBadgeHtml ? `<div class="pt-0.5">${statusBadgeHtml}</div>` : ''}
        </div>
    `;
}

function renderKhayCanBoKeoTha(specialists = []) {
    const paletteEl = document.getElementById('cbSpecialistPalette');
    if (!paletteEl) return;
    if (!Array.isArray(specialists) || specialists.length === 0) {
        paletteEl.innerHTML = '<div class="text-xs text-slate-400 col-span-full py-2">Chưa có tài khoản Cán bộ chuyên môn nào.</div>';
        return;
    }

    paletteEl.innerHTML = specialists.map(cb => {
        const statusCls = cb.mucHoatDong === 'ONLINE'
            ? 'text-emerald-800 bg-emerald-50 border-emerald-200'
            : (cb.mucHoatDong === 'RECENT_TODAY'
                ? 'text-amber-900 bg-amber-50 border-amber-200'
                : 'text-slate-500 bg-slate-100 border-slate-200');
        const safeMa = escapeHTML(cb.ma_can_bo);
        const safeTen = escapeHTML(cb.ten_can_bo);
        const isSel = tkbSelectedSpecialist && tkbSelectedSpecialist.maCanBo === cb.ma_can_bo;
        return `
            <div draggable="true"
                data-macb="${safeMa}"
                onclick="chonNhanhCanBoXepLich('${safeMa}', '${safeTen}')"
                ondragstart="batDauKeoCanBoTuKhay(event, '${safeMa}', '${safeTen}')"
                ondragend="ketThucKeoCanBo(event)"
                title="Kéo thẻ này thả vào ô Buổi Sáng / Buổi Chiều bên dưới (hoặc bấm chọn rồi bấm vào ô lịch)"
                class="tkb-palette-card group cursor-grab active:cursor-grabbing ${isSel ? 'bg-sky-50 ring-2 ring-sky-600' : 'bg-white'} hover:bg-sky-50/60 border border-slate-200 hover:border-sky-400 rounded-xl p-3 shadow-2xs hover:shadow-sm transition-all space-y-1.5 select-none">
                <div class="flex items-start justify-between gap-2">
                    <div class="flex items-center gap-2 min-w-0">
                        <div class="w-8 h-8 rounded-lg bg-sky-100 text-sky-900 border border-sky-200 flex items-center justify-center text-sm shrink-0">
                            🧑‍⚕️
                        </div>
                        <div class="min-w-0">
                            <div class="font-extrabold text-xs text-slate-950 truncate">${safeTen}</div>
                            <div class="text-[10px] text-slate-500 font-semibold">${escapeHTML(cb.chuc_vu)} • <span class="font-mono text-sky-800">${safeMa}</span></div>
                        </div>
                    </div>
                    <span class="text-slate-400 group-hover:text-sky-700 font-bold text-sm leading-none shrink-0" title="Kéo thả">⋮⋮</span>
                </div>

                <div class="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full border text-[10px] font-bold ${statusCls} max-w-full">
                    ${renderChamTrangThaiHoatDongHTML(cb.mucHoatDong)}
                    <span class="truncate">${escapeHTML(cb.nhanTrangThai)}</span>
                </div>

                <div class="text-[11px] text-slate-700 leading-snug line-clamp-2">
                    <strong class="text-slate-900">Xử lý về:</strong> ${escapeHTML(cb.chuyen_mon_ngan)}
                </div>
                <div class="flex items-center justify-between text-[10px] text-slate-500 pt-1 border-t border-slate-100">
                    <span>Hôm nay: <strong class="text-slate-800">${cb.soThaoTacHomNay || 0}</strong> lượt xử lý</span>
                    <span>Đang thụ lý: <strong class="text-sky-800">${cb.so_don_dang_phu_trach || 0}</strong> đơn</span>
                </div>
            </div>
        `;
    }).join('');
}

async function taiLichXuLyTuan(offset = 0, silent = false) {
    if (currentUser?.vai_tro !== 'TIEP_NHAN') return;
    lichTuanOffset = Number(offset) || 0;
    const gridEl = document.getElementById('cbWeeklyScheduleGrid');
    const rangeEl = document.getElementById('lichTuanRangeLabel');
    const selCB = document.getElementById('lichTuanFilterCanBo');
    const maCanBo = selCB?.value || '';

    if (gridEl && !silent) {
        gridEl.innerHTML = '<div class="p-6 text-center text-xs text-slate-500 animate-pulse">⏳ Đang tải thời khóa biểu thông minh...</div>';
    }

    try {
        const params = new URLSearchParams({ weekOffset: String(lichTuanOffset) });
        if (maCanBo) params.set('maCanBo', maCanBo);
        const res = await fetch(`/api/don-thu/lich-tuan?${params.toString()}`);
        const data = await res.json();
        if (data.error) {
            if (gridEl) gridEl.innerHTML = `<p class="text-rose-600 text-xs p-3">${escapeHTML(data.error)}</p>`;
            return;
        }

        if (rangeEl) rangeEl.innerText = `Tuần: ${data.tuNgay} → ${data.denNgay}`;

        // Hiển thị Khay Cán bộ chuyên môn kéo thả (với trạng thái hoạt động tính từ lịch sử xử lý đơn trong ngày)
        renderKhayCanBoKeoTha(data.specialists || []);

        // Nạp danh sách Cán bộ chuyên môn vào bộ lọc (giữ nguyên lựa chọn hiện tại)
        if (selCB && Array.isArray(data.specialists)) {
            const curVal = selCB.value;
            selCB.innerHTML = '<option value="">-- Tất cả Cán bộ chuyên môn --</option>' +
                data.specialists.map(cb => `<option value="${escapeHTML(cb.ma_can_bo)}">${escapeHTML(cb.ten_can_bo)} (${escapeHTML(cb.ma_can_bo)})</option>`).join('');
            selCB.value = curVal;
        }

        const days = data.days || [];
        const items = data.items || [];
        const buoiList = [
            { key: 'SANG', label: '☀️ Buổi Sáng', sub: '07:30 – 11:30' },
            { key: 'CHIEU', label: '🌤️ Buổi Chiều', sub: '13:00 – 17:00' }
        ];

        const renderCellItems = (dateKey, buoiKey) => {
            const cellItems = items.filter(it => it.dateKey === dateKey && it.buoi === buoiKey);
            if (cellItems.length === 0) {
                return '<div class="text-[10px] text-slate-300 italic text-center py-5 pointer-events-none">Kéo cán bộ thả vào đây</div>';
            }
            return cellItems.map(it => {
                if (it.loaiMuc === 'PHAN_CONG_TKB') {
                    return renderTheCanBoThongNhatHTML(it, { draggable: true, showSlotHeader: false });
                }
                if (it.loaiMuc === 'LICH_TRUC') {
                    return `
                        <div class="p-2 rounded-lg bg-indigo-50 border border-indigo-200 text-[10px] space-y-0.5">
                            <div class="font-bold text-indigo-900">🗓️ ${escapeHTML(it.ten_can_bo)} (${escapeHTML(it.ma_can_bo)})</div>
                            <div class="text-indigo-700">${escapeHTML(it.hinh_thuc)} • ${escapeHTML(it.so_phieu)} phiếu</div>
                        </div>
                    `;
                }
                const isQuaHan = it.sla?.mucSLA === 'QUA_HAN';
                const cardBorder = isQuaHan
                    ? 'border-rose-300 bg-rose-50/70'
                    : (it.trang_thai_hien_tai === 'Đã hoàn thành'
                        ? 'border-emerald-200 bg-emerald-50/60'
                        : (it.trang_thai_hien_tai === 'Yêu cầu bổ sung hồ sơ'
                            ? 'border-amber-300 bg-amber-50/70'
                            : 'border-slate-200 bg-white'));
                return `
                    <div onclick="moPopupChiTietDon('${escapeHTML(it.ma_don_thu)}')"
                        class="p-2 rounded-lg border ${cardBorder} hover:shadow-sm cursor-pointer transition-all text-[10px] space-y-1">
                        <div class="flex justify-between items-center gap-1">
                            <strong class="text-teal-900">${escapeHTML(it.ma_don_thu)}</strong>
                            <span class="text-[9px] text-slate-500 font-mono">${escapeHTML(it.gioPhut)}</span>
                        </div>
                        <div class="font-semibold text-slate-900 line-clamp-2">${escapeHTML(it.tieu_de)}</div>
                        <div class="text-slate-700">👤 <strong>${escapeHTML(it.ten_can_bo)}</strong> (${escapeHTML(it.ma_can_bo)})</div>
                        <div class="flex flex-wrap items-center gap-1 pt-0.5">
                            <span class="px-1.5 py-0.5 rounded-full text-[9px] font-bold ${badgeTrangThai(it.trang_thai_hien_tai)}">
                                ${escapeHTML(nhanTrangThaiDonGian(it.trang_thai_hien_tai))}
                            </span>
                            ${it.ghimTonDong ? '<span class="px-1.5 py-0.5 rounded bg-slate-800 text-white text-[9px] font-semibold">Đơn tồn tuần trước</span>' : ''}
                            ${isQuaHan ? '<span class="px-1.5 py-0.5 rounded bg-rose-600 text-white text-[9px] font-bold">🔴 Quá hạn</span>' : ''}
                        </div>
                    </div>
                `;
            }).join('');
        };

        if (gridEl) {
            gridEl.innerHTML = `
                <table id="cbWeeklyScheduleTable" class="w-full min-w-[900px] text-xs border-collapse">
                    <thead>
                        <tr class="bg-slate-100 text-slate-700">
                            <th class="p-2 border w-28 text-center">Buổi / Ngày</th>
                            ${days.map(d => `
                                <th class="p-2 border text-center ${d.laHomNay ? 'bg-sky-100 text-sky-900' : ''}">
                                    <div class="font-bold">${escapeHTML(d.thu)}</div>
                                    <div class="text-[10px] font-normal">${escapeHTML(d.ngayHienThi)}${d.laHomNay ? ' • Hôm nay' : ''}</div>
                                </th>
                            `).join('')}
                        </tr>
                    </thead>
                    <tbody>
                        ${buoiList.map(b => `
                            <tr class="align-top">
                                <td class="p-2.5 border bg-slate-50 text-center">
                                    <div class="font-bold text-slate-900">${b.label}</div>
                                    <div class="text-[10px] text-slate-500 mt-0.5">${b.sub}</div>
                                </td>
                                ${days.map(d => `
                                    <td data-date="${escapeHTML(d.dateKey)}" data-buoi="${b.key}"
                                        onclick="bamChonOLichXepNhanh('${escapeHTML(d.dateKey)}', '${b.key}')"
                                        ondragover="xuLyDragOverOLich(event)"
                                        ondragleave="xuLyDragLeaveOLich(event)"
                                        ondrop="xuLyDropVaoOLich(event, '${escapeHTML(d.dateKey)}', '${b.key}')"
                                        class="tkb-slot-cell p-2 border ${d.laHomNay ? 'bg-sky-50/35' : 'bg-white'} min-w-[140px] transition-colors align-top">
                                        <div class="min-h-[185px] space-y-2 flex flex-col">
                                            ${renderCellItems(d.dateKey, b.key)}
                                        </div>
                                    </td>
                                `).join('')}
                            </tr>
                        `).join('')}
                    </tbody>
                </table>
            `;
        }
    } catch (err) {
        if (gridEl && !silent) gridEl.innerHTML = `<p class="text-rose-600 text-xs p-3">Không tải được thời khóa biểu: ${escapeHTML(err.message)}</p>`;
    }
}

// ==========================================================
// LỊCH HÔM NAY REALTIME CHO CÁN BỘ CHUYÊN MÔN
// ==========================================================
function batRealtimeLichCanBo() {
    if (cbTodayRealtimeTimer) {
        clearInterval(cbTodayRealtimeTimer);
        cbTodayRealtimeTimer = null;
    }
    if (currentUser?.vai_tro !== 'CAN_BO' || !currentUser?.ma_lien_ket) return;
    taiLichHomNayCanBo(false);
    cbTodayRealtimeTimer = setInterval(() => {
        if (currentUser?.vai_tro !== 'CAN_BO') return dungTatCaRealtimeLich();
        taiLichHomNayCanBo(true);
    }, 4000);
}

async function taiLichHomNayCanBo(silent = false) {
    if (currentUser?.vai_tro !== 'CAN_BO' || !currentUser?.ma_lien_ket) return;
    const slotsEl = document.getElementById('cbTodayScheduleSlots');
    const dateEl = document.getElementById('cbTodayDateLabel');
    const actEl = document.getElementById('cbTodayActivityBadge');
    const syncEl = document.getElementById('cbTodaySyncTime');
    if (!slotsEl) return;

    if (!silent) {
        slotsEl.innerHTML = '<div class="text-slate-400 text-xs py-2 col-span-full animate-pulse">⏳ Đang đồng bộ lịch hôm nay...</div>';
    }

    try {
        const res = await fetch(`/api/don-thu/lich-hom-nay-can-bo?maCanBo=${encodeURIComponent(currentUser.ma_lien_ket)}&_t=${Date.now()}`);
        const data = await res.json();
        if (data.error) return;

        if (dateEl && data.todayLabel) dateEl.innerText = data.todayLabel;
        if (syncEl && data.serverTimeVN) syncEl.innerText = `Cập nhật ${data.serverTimeVN}`;
        if (actEl && data.canBoInfo) {
            const cb = data.canBoInfo;
            actEl.innerHTML = `<span class="inline-flex items-center gap-1.5">${renderChamTrangThaiHoatDongHTML(cb.mucHoatDong)}<span>${escapeHTML(cb.nhanTrangThai)}</span></span>`;
        }

        const slots = Array.isArray(data.slots) ? data.slots : [];
        if (slots.length === 0) {
            // Khi Bộ phận Tiếp nhận kéo thả ra ngoài lịch biểu -> biến mất sạch không để lại dấu vết!
            slotsEl.innerHTML = `
                <div class="col-span-full rounded-xl border border-dashed border-slate-300 bg-white/80 px-4 py-3 text-xs text-slate-500 text-center">
                    Hiện chưa có lịch phân công trực. Khi Bộ phận Tiếp nhận kéo thả bạn vào Thời khóa biểu hoặc chuyển đơn xử lý, thẻ lịch sẽ tự động xuất hiện ngay tại đây.
                </div>
            `;
            return;
        }

        // Thống nhất 100% cùng mẫu thẻ màu xanh dương (và tự chuyển sang màu vàng khi đang Chờ bổ sung hồ sơ) như bên Thời khóa biểu Tiếp nhận!
        slotsEl.innerHTML = slots.map(s => renderTheCanBoThongNhatHTML(s, { draggable: false, showSlotHeader: true })).join('');
    } catch {
        // Bỏ qua lỗi mạng tạm thời trong quá trình polling nền
    }
}

function renderCbSlaSummaryBar(list, role) {
    const bar = document.getElementById('cbSlaSummaryBar');
    if (!bar) return;
    if (role !== 'TIEP_NHAN' && role !== 'CAN_BO') {
        bar.innerHTML = '';
        return;
    }
    const total = list.length;
    const choTN = list.filter(d => d.trang_thai_hien_tai === 'Chờ tiếp nhận').length;
    const dangXL = list.filter(d => d.trang_thai_hien_tai === 'Đang xử lý').length;
    const choBS = list.filter(d => d.trang_thai_hien_tai === 'Yêu cầu bổ sung hồ sơ').length;
    const quaHan = list.filter(d => d.sla?.mucSLA === 'QUA_HAN').length;

    const cards = role === 'CAN_BO'
        ? [
            { label: 'Tổng hồ sơ được giao', val: total, cls: 'bg-slate-50 border-slate-200 text-slate-900' },
            { label: 'Đang cần bạn xử lý', val: dangXL, cls: 'bg-sky-50 border-sky-200 text-sky-900' },
            { label: 'Đang chờ dân bổ sung', val: choBS, cls: 'bg-amber-50 border-amber-200 text-amber-900' },
            { label: '🔴 Quá hạn ≥ 3 ngày (Ưu tiên)', val: quaHan, cls: quaHan > 0 ? 'bg-rose-50 border-rose-300 text-rose-800' : 'bg-emerald-50 border-emerald-200 text-emerald-800' }
        ]
        : [
            { label: 'Đơn mới chờ tiếp nhận', val: choTN, cls: 'bg-sky-50 border-sky-200 text-sky-900' },
            { label: 'Đã chuyển chuyên môn xử lý', val: dangXL, cls: 'bg-teal-50 border-teal-200 text-teal-900' },
            { label: 'Đang chờ dân bổ sung', val: choBS, cls: 'bg-amber-50 border-amber-200 text-amber-900' },
            { label: '🔴 Hồ sơ quá hạn ≥ 3 ngày', val: quaHan, cls: quaHan > 0 ? 'bg-rose-50 border-rose-300 text-rose-800' : 'bg-emerald-50 border-emerald-200 text-emerald-800' }
        ];

    bar.innerHTML = cards.map(c => `
        <div class="p-3 rounded-xl border ${c.cls}">
            <div class="text-[11px] opacity-80">${c.label}</div>
            <div class="text-lg font-bold mt-0.5">${c.val}</div>
        </div>
    `).join('');
}

async function loadDonThu() {
    const cbRes = await fetch('/api/can-bo');
    danhSachCanBo = await cbRes.json();

    const q = document.getElementById('cbSearch')?.value || '';
    const loai = document.getElementById('cbFilterLoai')?.value || '';
    const trangThai = document.getElementById('cbFilterTrangThai')?.value || '';
    const role = currentUser?.vai_tro;
    const isDan = role === 'NGUOI_DAN';
    const isChuyenMon = role === 'CAN_BO';
    const isTiepNhan = role === 'TIEP_NHAN';

    if (isDan) {
        capNhatHanMucDonNgay();
    }

    const params = new URLSearchParams();
    if (q) params.set('q', q);
    if (loai) params.set('loai', loai);
    if (trangThai) params.set('trangThai', trangThai);
    if (isDan && currentUser?.ma_lien_ket) params.set('maDinhDanh', currentUser.ma_lien_ket);
    // Cán bộ chuyên môn chỉ xem đúng các đơn đã được Bộ phận Tiếp nhận chuyển cho mình
    if (isChuyenMon && currentUser?.ma_lien_ket) params.set('maCanBo', currentUser.ma_lien_ket);

    const res = await fetch(`/api/don-thu?${params.toString()}`);
    const rawList = await res.json();

    // Sắp xếp ưu tiên cho Cán bộ: Hồ sơ Quá hạn >= 3 ngày & Hồ sơ cần hành động (Chờ tiếp nhận / Đang xử lý) lên đầu!
    const list = (isTiepNhan || isChuyenMon)
        ? [...rawList].sort((a, b) => {
            const slaWeight = (x) => x.sla?.mucSLA === 'QUA_HAN' ? 3 : (x.sla?.mucSLA === 'SAP_HAN' ? 2 : 1);
            const activeWeight = (x) => {
                if (isTiepNhan && x.trang_thai_hien_tai === 'Chờ tiếp nhận') return 4;
                if (isChuyenMon && x.trang_thai_hien_tai === 'Đang xử lý') return 4;
                if (x.trang_thai_hien_tai === 'Yêu cầu bổ sung hồ sơ') return 2;
                if (x.trang_thai_hien_tai === 'Đang xử lý') return 3;
                return 0;
            };
            return (activeWeight(b) - activeWeight(a)) || (slaWeight(b) - slaWeight(a));
        })
        : rawList;

    donThuCacheList = list;
    userDonHistoryCache = list;
    renderCbSlaSummaryBar(list, role);
    renderLichSuDonNguoiDan();

    // Danh sách Cán bộ chuyên môn (lọc riêng vai trò CAN_BO để Bộ phận Tiếp nhận chuyển đúng người)
    const specialistOfficers = danhSachCanBo.filter(c => c.vai_tro_tk === 'CAN_BO' || String(c.ma_can_bo || '').startsWith('CB_CM'));
    const officersForTransfer = specialistOfficers.length > 0 ? specialistOfficers : danhSachCanBo;

    // Bảng quản lý phía Cán bộ (Mục 3 — tách quyền rõ ràng giữa Bộ phận Tiếp nhận & Cán bộ Chuyên môn)
    const cbTableBody = document.getElementById('cbTableBody');
    if (cbTableBody) {
        cbTableBody.innerHTML = list.map(d => {
            const suggestedCM = timChuyenMonPhuHop(d.loai_thu, officersForTransfer);
            const cmOptionsHtml = officersForTransfer.map(c => {
                const isSuggested = suggestedCM && c.ma_can_bo === suggestedCM.ma_can_bo;
                const shortTask = (c.nhiem_vu || '').replace(/^Chuyên môn:\s*/i, '').slice(0, 48);
                return `<option value="${escapeHTML(c.ma_can_bo)}" ${isSuggested ? 'selected' : ''}>${isSuggested ? '★ ' : ''}${escapeHTML(c.ten_can_bo)} (${escapeHTML(c.ma_can_bo)})${shortTask ? ' — ' + escapeHTML(shortTask) : ''}</option>`;
            }).join('');

            let actionHtml = '';
            if (isTiepNhan) {
                if (d.trang_thai_hien_tai === 'Chờ tiếp nhận') {
                    actionHtml = `
                        <label class="block text-[10px] font-semibold text-slate-600">Chuyển Cán bộ chuyên môn:</label>
                        <select id="sel-${escapeHTML(d.ma_don_thu)}" class="w-full border border-teal-300 rounded px-1.5 py-1 text-[11px] bg-white">${cmOptionsHtml}</select>
                        <button type="button" onclick="tiepNhanDon('${escapeHTML(d.ma_don_thu)}')"
                            class="w-full bg-teal-700 hover:bg-teal-800 text-white px-2.5 py-1.5 rounded text-[11px] font-semibold">
                            ✓ Tiếp nhận & Chuyển chuyên môn
                        </button>
                        <button type="button" onclick="tuChoiDon('${escapeHTML(d.ma_don_thu)}')"
                            class="w-full bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200 px-2.5 py-1 rounded text-[11px] font-semibold">
                            ✕ Từ chối (Không phù hợp)
                        </button>
                    `;
                } else if (d.trang_thai_hien_tai === 'Đã hoàn thành') {
                    actionHtml = `<span class="text-xs text-emerald-700 font-bold block">✓ Đã giải quyết xong</span>`;
                } else if (d.trang_thai_hien_tai === 'Từ chối tiếp nhận') {
                    actionHtml = `<span class="text-xs text-rose-700 font-semibold block">✕ Đã từ chối tiếp nhận</span>`;
                } else {
                    const isChoBS = d.trang_thai_hien_tai === 'Yêu cầu bổ sung hồ sơ';
                    const boxCls = isChoBS
                        ? 'bg-gradient-to-br from-amber-50 to-yellow-50/90 border-2 border-amber-400 text-amber-950'
                        : 'bg-gradient-to-br from-sky-50 to-teal-50/75 border-2 border-sky-300 text-slate-900';
                    const dotCls = isChoBS
                        ? 'bg-amber-500 ring-amber-100'
                        : 'bg-emerald-500 ring-emerald-100';
                    const shortSpec = (d.nhiem_vu_can_bo || '').replace(/^Chuyên môn:\s*/i, '').slice(0, 58);
                    actionHtml = `
                        <div class="p-2 rounded-xl ${boxCls} text-[10px] space-y-1 shadow-2xs">
                            <div class="flex items-center gap-1.5">
                                <span class="text-xs leading-none">🧑‍⚕️</span>
                                <span class="w-2 h-2 rounded-full ${dotCls} ring-2 shrink-0"></span>
                                <strong class="text-slate-950 truncate">${escapeHTML(d.ten_can_bo || d.ma_can_bo || 'Cán bộ chuyên môn')}</strong>
                            </div>
                            <div class="font-bold ${isChoBS ? 'text-amber-900' : 'text-sky-900'}">
                                ${isChoBS ? '⏳ Đang chờ bổ sung hồ sơ' : '✓ Đang xử lý chuyên môn'}
                            </div>
                            ${shortSpec ? `<div class="text-[9px] text-slate-700 line-clamp-2">${escapeHTML(d.chuc_vu_can_bo || 'Cán bộ chuyên môn BHYT')} • ${escapeHTML(shortSpec)}</div>` : ''}
                        </div>
                    `;
                }
            } else if (isChuyenMon) {
                if (d.trang_thai_hien_tai === 'Đang xử lý') {
                    actionHtml = `
                        <button type="button" onclick="moPopupBoSung('${escapeHTML(d.ma_don_thu)}')"
                            class="w-full bg-amber-500 hover:bg-amber-600 text-white px-2.5 py-1.5 rounded text-[11px] font-semibold">
                            📎 Yêu cầu bổ sung giấy tờ
                        </button>
                        <button type="button" onclick="moPopupPhanHoi('${escapeHTML(d.ma_don_thu)}', '${escapeHTML(currentUser?.ma_lien_ket || d.ma_can_bo || '')}')"
                            class="w-full bg-emerald-700 hover:bg-emerald-800 text-white px-2.5 py-1.5 rounded text-[11px] font-semibold">
                            ✓ Trả kết quả giải quyết
                        </button>
                    `;
                } else if (d.trang_thai_hien_tai === 'Yêu cầu bổ sung hồ sơ') {
                    actionHtml = `
                        <div class="text-[11px] text-amber-900 bg-amber-50 border border-amber-200 rounded p-1.5 font-medium">
                            ⏳ Đang chờ người dân bổ sung giấy tờ
                        </div>
                        <button type="button" onclick="moPopupBoSung('${escapeHTML(d.ma_don_thu)}')"
                            class="w-full bg-white hover:bg-amber-50 text-amber-800 border border-amber-300 px-2.5 py-1 rounded text-[11px] font-semibold">
                            📎 Bổ sung thêm ghi chú thiếu
                        </button>
                    `;
                } else if (d.trang_thai_hien_tai === 'Đã hoàn thành') {
                    actionHtml = `<span class="text-xs text-emerald-700 font-bold block">✓ Đã hoàn thành</span>`;
                }
            }

            return `
                <tr class="border-b hover:bg-slate-50 align-top ${d.sla?.mucSLA === 'QUA_HAN' ? 'bg-rose-50/40' : ''}">
                    <td class="p-2.5 border font-bold text-teal-800 whitespace-nowrap space-y-1">
                        <div>${escapeHTML(d.ma_don_thu)}</div>
                        <div class="text-[10px] font-normal text-slate-400">${d.ngay_gui ? new Date(d.ngay_gui).toLocaleDateString('vi-VN') : ''}</div>
                        ${renderBadgeSLA(d.sla) ? `<div>${renderBadgeSLA(d.sla)}</div>` : ''}
                        <button type="button" onclick="moPopupChiTietDon('${escapeHTML(d.ma_don_thu)}')"
                            class="mt-1 text-[10px] font-semibold text-indigo-700 hover:underline block">🔍 Xem chi tiết & mốc</button>
                    </td>
                    <td class="p-2.5 border max-w-[230px]">
                        <span class="px-2 py-0.5 rounded text-[11px] bg-teal-50 text-teal-900 border border-teal-200 font-semibold block mb-1">${escapeHTML(d.loai_thu)}</span>
                        <div class="flex flex-wrap items-center gap-1.5">
                            <span class="text-[10px] font-bold px-1.5 py-0.5 rounded ${d.trang_thai_hien_tai !== 'Chờ tiếp nhận' ? 'bg-emerald-100 text-emerald-800' : 'bg-amber-100 text-amber-800'}">
                                ${d.trang_thai_hien_tai !== 'Chờ tiếp nhận' ? '✓ Đã kiểm duyệt loại' : '⏳ Chờ kiểm tra loại'}
                            </span>
                            ${isTiepNhan && d.trang_thai_hien_tai === 'Chờ tiếp nhận' ? `
                                <button type="button" onclick='moPopupKiemDuyetAI(${JSON.stringify({ ma_don_thu: d.ma_don_thu, loai_thu: d.loai_thu, nhan_ai_goi_y: d.loai_thu })})'
                                    class="text-[10px] bg-slate-200 hover:bg-slate-300 text-slate-800 font-semibold px-2 py-0.5 rounded">
                                    Sửa loại đơn
                                </button>
                            ` : ''}
                        </div>
                    </td>
                    <td class="p-2.5 border whitespace-nowrap">
                        <div class="font-semibold">${escapeHTML(d.ten_nguoi_dan || d.ma_dinh_danh)}</div>
                        <div class="text-[10px] text-slate-500">CCCD: ${escapeHTML(d.ma_dinh_danh)}</div>
                    </td>
                    <td class="p-2.5 border max-w-[260px]">
                        <div class="font-semibold text-slate-900">${escapeHTML(d.tieu_de)}</div>
                        <div class="text-[11px] text-slate-500 line-clamp-2 mt-0.5">${escapeHTML(d.noi_dung)}</div>
                        ${renderDanhSachTepCompact(d)}
                    </td>
                    <td class="p-2.5 border whitespace-nowrap">
                        ${(() => {
                            const stB = layNhanVaMauTrangThaiDon(d);
                            return `<span class="px-2 py-1 rounded-full text-[10px] font-bold ${stB.cls}">${escapeHTML(stB.label)}</span>`;
                        })()}
                        ${d.ten_can_bo ? `<div class="text-[10px] text-slate-600 mt-1">Chuyên môn: <strong>${escapeHTML(d.ten_can_bo)}</strong> (${escapeHTML(d.ma_can_bo || '')})</div>` : '<div class="text-[10px] text-slate-400 mt-1">Chưa chuyển chuyên môn</div>'}
                    </td>
                    <td class="p-2.5 border space-y-1.5 min-w-[195px]">
                        ${actionHtml}
                    </td>
                </tr>
            `;
        }).join('') || `<tr><td colspan="6" class="p-5 text-center text-slate-400">${isChuyenMon ? 'Hiện chưa có hồ sơ nào được Bộ phận Tiếp nhận chuyển cho bạn.' : 'Không có đơn thư nào phù hợp bộ lọc.'}</td></tr>`;
    }
}

async function tiepNhanDon(maDon) {
    const selEl = document.getElementById(`sel-${maDon}`);
    const maCanBo = selEl?.value;
    if (!maCanBo) return alert('Vui lòng chọn Cán bộ chuyên môn phụ trách xử lý!');
    const tenCMText = selEl?.options?.[selEl.selectedIndex]?.text || maCanBo;
    if (!confirm(`Xác nhận tiếp nhận đơn ${maDon} và chuyển sang Cán bộ chuyên môn:\n${tenCMText}?`)) return;

    const res = await fetch(`/api/don-thu/${encodeURIComponent(maDon)}/tiep-nhan`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
            maCanBo,
            maCanBoTiepNhan: currentUser?.ma_lien_ket || ''
        })
    });
    const data = await res.json();
    if (!data.success) return alert(data.error || 'Không thể tiếp nhận và luân chuyển đơn.');
    loadDonThu();
}

async function tuChoiDon(maDon) {
    const lyDo = prompt(`Nhập lý do từ chối tiếp nhận đơn ${maDon} (để hiển thị rõ cho người dân):`);
    if (lyDo === null) return;
    if (lyDo.trim().length < 6) return alert('Vui lòng ghi rõ lý do ít nhất 6 ký tự.');

    const res = await fetch(`/api/don-thu/${encodeURIComponent(maDon)}/tu-choi`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
            lyDo: lyDo.trim(),
            maCanBoTiepNhan: currentUser?.ma_lien_ket || ''
        })
    });
    const data = await res.json();
    if (!data.success) return alert(data.error || 'Không thể từ chối đơn.');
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
    const maCanBo = currentUser?.ma_lien_ket || '';

    const res = await fetch(`/api/don-thu/${encodeURIComponent(maDon)}/kiem-duyet-ai`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ loaiThuMoi, maCanBo, ghiChu })
    });
    const data = await res.json();
    if (!data.success) return alert(data.error || 'Không thể cập nhật phân loại.');
    closeModal('modalKiemDuyetAI');
    loadDonThu();
}

let donThuCacheList = [];
let userDonHistoryCache = [];
let userDonStatusFilter = 'ALL';

function locLichSuDonNguoiDan(statusKey = 'ALL') {
    userDonStatusFilter = statusKey;
    renderLichSuDonNguoiDan();
}

function renderLichSuDonNguoiDan() {
    const filterBar = document.getElementById('userDonFilterBar');
    const userDonList = document.getElementById('userDonList');
    const list = Array.isArray(userDonHistoryCache) ? userDonHistoryCache : [];

    const filters = [
        { key: 'ALL', label: 'Tất cả', match: () => true },
        { key: 'Chờ tiếp nhận', label: 'Chờ tiếp nhận', match: d => d.trang_thai_hien_tai === 'Chờ tiếp nhận' },
        { key: 'Đang xử lý', label: 'Đang xử lý', match: d => d.trang_thai_hien_tai === 'Đang xử lý' },
        { key: 'Yêu cầu bổ sung hồ sơ', label: 'Yêu cầu bổ sung', match: d => d.trang_thai_hien_tai === 'Yêu cầu bổ sung hồ sơ' },
        { key: 'Đã hoàn thành', label: 'Hoàn thành', match: d => d.trang_thai_hien_tai === 'Đã hoàn thành' }
    ];

    if (filterBar) {
        filterBar.innerHTML = filters.map(f => {
            const count = list.filter(f.match).length;
            const active = userDonStatusFilter === f.key;
            return `
                <button type="button" onclick="locLichSuDonNguoiDan('${escapeHTML(f.key)}')"
                    class="px-2 py-1 rounded-full font-semibold border transition-colors ${active
                        ? 'bg-teal-800 text-white border-teal-800 shadow-2xs'
                        : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'}">
                    ${escapeHTML(f.label)} <span class="opacity-80">(${count})</span>
                </button>
            `;
        }).join('');
    }

    if (!userDonList) return;
    const activeFilter = filters.find(f => f.key === userDonStatusFilter) || filters[0];
    const filtered = list.filter(activeFilter.match);

    if (filtered.length === 0) {
        userDonList.innerHTML = list.length === 0
            ? '<p class="text-slate-400 text-center py-6">Bạn chưa gửi đơn nào.</p>'
            : `<p class="text-slate-400 text-center py-6">Không có đơn nào ở trạng thái "${escapeHTML(activeFilter.label)}".</p>`;
        return;
    }

    userDonList.innerHTML = filtered.map(d => {
        const ngayGuiStr = d.ngay_gui ? new Date(d.ngay_gui).toLocaleString('vi-VN', { hour: '2-digit', minute: '2-digit', day: '2-digit', month: '2-digit', year: 'numeric' }) : '---';
        const nhomInfo = timNhomQuyenLoiTheoTen(d.loai_thu);
        const loaiShow = nhomInfo?.tenHienThi || d.loai_thu;
        const canRutDon = d.trang_thai_hien_tai === 'Chờ tiếp nhận';
        const canBoSung = d.trang_thai_hien_tai === 'Yêu cầu bổ sung hồ sơ';
        const stBadge = layNhanVaMauTrangThaiDon(d);

        return `
            <div onclick="moPopupChiTietDon('${escapeHTML(d.ma_don_thu)}')"
                class="p-3 border border-slate-200 hover:border-teal-500 rounded-xl bg-white hover:bg-slate-50/70 transition-all cursor-pointer space-y-1.5 shadow-2xs">
                <div class="flex justify-between items-center gap-2">
                    <span class="font-mono font-bold text-teal-900 text-xs">📄 ${escapeHTML(d.ma_don_thu || '---')}</span>
                    <span class="px-2 py-0.5 rounded-full text-[10px] font-bold shrink-0 ${stBadge.cls}">
                        ${escapeHTML(stBadge.label)}
                    </span>
                </div>
                <div class="font-semibold text-slate-900 text-xs leading-snug">${escapeHTML(loaiShow)}</div>
                ${d.tieu_de ? `<div class="text-[11px] text-slate-600 line-clamp-1">${escapeHTML(d.tieu_de)}</div>` : ''}
                <div class="flex flex-wrap justify-between items-center gap-1.5 text-[11px] text-slate-500 pt-1 border-t border-slate-100">
                    <span>📅 ${escapeHTML(ngayGuiStr)}</span>
                    <div class="flex items-center gap-1.5">
                        ${canRutDon ? `
                            <button type="button" onclick="event.stopPropagation(); rutDonThu('${escapeHTML(d.ma_don_thu)}')"
                                class="px-2 py-0.5 rounded-lg bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200 font-bold text-[10px]">
                                🗑️ Rút đơn
                            </button>
                        ` : ''}
                        ${canBoSung ? `
                            <button type="button" onclick="event.stopPropagation(); moPopupChiTietDon('${escapeHTML(d.ma_don_thu)}', true)"
                                class="px-2 py-0.5 rounded-lg bg-amber-500 hover:bg-amber-600 text-white font-bold text-[10px]">
                                📎 Bổ sung hồ sơ
                            </button>
                        ` : ''}
                        <span class="font-semibold text-teal-700">Chi tiết &rarr;</span>
                    </div>
                </div>
            </div>
        `;
    }).join('');
}

async function rutDonThu(maDon) {
    if (!maDon) return;
    if (!confirm(`Bạn có chắc chắn muốn rút và hủy đơn ${maDon} không?\n(Chỉ rút được khi Bộ phận Tiếp nhận chưa tiếp nhận hồ sơ.)`)) return;
    const cccd = currentUser?.ma_lien_ket || document.getElementById('formCCCD')?.value || '';
    try {
        const res = await fetch(`/api/don-thu/${encodeURIComponent(maDon)}/rut-don`, {
            method: 'DELETE',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ maDinhDanh: cccd })
        });
        const data = await res.json();
        if (!res.ok || !data.success) {
            return alert(data.error || 'Không thể rút đơn lúc này.');
        }
        if (data.hanMuc) hanMucDonHomNay = data.hanMuc;
        alert(data.message || `Đã rút đơn ${maDon} thành công.`);
        await capNhatHanMucDonNgay();
        await loadDonThu();
        if (!document.getElementById('view-CA_NHAN')?.classList.contains('hidden')) {
            khoiTaoTrangCaNhan();
        }
    } catch (err) {
        alert('Lỗi kết nối máy chủ khi rút đơn: ' + err.message);
    }
}

function moPopupBoSung(maDon, loaiThuParam = '') {
    const found = donThuCacheList.find(x => x.ma_don_thu === maDon);
    const loaiThu = loaiThuParam || found?.loai_thu || '';
    const nhom = timNhomQuyenLoiTheoTen(loaiThu);
    const tenShow = nhom.tenHienThi || nhom.ten;

    document.getElementById('bs_maDon').value = maDon;
    document.getElementById('bs_labelDon').innerText = `Hồ sơ ${maDon} — Nhóm: ${tenShow}`;
    const pvEl = document.getElementById('bs_phamViXuLy');
    if (pvEl) {
        pvEl.innerHTML = `<strong>🔎 Phạm vi đối chiếu:</strong> ${escapeHTML(nhom.canBoXuLy || '')} <span class="text-slate-500">(Chỉ yêu cầu giấy tờ do công dân tự cung cấp, không truy cập bệnh án riêng tư)</span>`;
    }

    const box = document.getElementById('bs_checklistContainer');
    if (box) {
        const items = nhom.giayToCanNop || [];
        box.innerHTML = items.map(txt => `
            <label class="flex items-start gap-2 p-2 border border-slate-200 rounded-lg hover:bg-amber-50/50 cursor-pointer">
                <input type="checkbox" class="bs-check mt-0.5 accent-amber-600" value="${escapeHTML(txt)}">
                <span>${escapeHTML(txt)}</span>
            </label>
        `).join('');
    }
    document.getElementById('bs_ghiChu').value = '';
    openModal('modalBoSungHoSo');
}

async function submitBoSungHoSo(e) {
    e.preventDefault();
    const maDon = document.getElementById('bs_maDon').value;
    const danhSachThieu = Array.from(document.querySelectorAll('.bs-check:checked')).map(cb => cb.value);
    const ghiChu = document.getElementById('bs_ghiChu').value.trim();
    if (danhSachThieu.length === 0 && !ghiChu) {
        return alert('Vui lòng chọn ít nhất 1 giấy tờ còn thiếu hoặc nhập hướng dẫn bổ sung!');
    }

    const res = await fetch(`/api/don-thu/${encodeURIComponent(maDon)}/bo-sung-ho-so`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
            maCanBo: currentUser?.ma_lien_ket || '',
            vaiTro: currentUser?.vai_tro || '',
            danhSachThieu,
            ghiChu
        })
    });
    const data = await res.json();
    if (!data.success) return alert(data.error || 'Không thể gửi yêu cầu bổ sung hồ sơ.');
    closeModal('modalBoSungHoSo');
    loadDonThu();
    taiLichHomNayCanBo(true);
}

function moPopupPhanHoi(maDon, maCanBo) {
    document.getElementById('ph_maDon').value = maDon;
    document.getElementById('ph_maCanBo').value = maCanBo;
    const kqEl = document.getElementById('ph_ketQuaDuyet');
    if (kqEl) kqEl.value = 'CHAP_THUAN';
    document.getElementById('ph_labelDon').innerText = `Trả kết quả giải quyết cho hồ sơ: ${maDon}`;
    document.getElementById('ph_noiDung').value = '';
    openModal('modalPhanHoi');
}

function submitPhanHoiQuyetDinh(ketQuaDuyet = 'CHAP_THUAN') {
    const form = document.getElementById('formPhanHoiKetQua');
    if (form && !form.reportValidity()) return;
    const kqEl = document.getElementById('ph_ketQuaDuyet');
    if (kqEl) kqEl.value = ketQuaDuyet;
    submitPhanHoi({ preventDefault: () => {} }, ketQuaDuyet);
}

async function submitPhanHoi(e, ketQuaOverride = '') {
    if (e && typeof e.preventDefault === 'function') e.preventDefault();
    const maDon = document.getElementById('ph_maDon').value;
    const maCanBo = document.getElementById('ph_maCanBo').value || currentUser?.ma_lien_ket || '';
    const tieuDe = document.getElementById('ph_tieuDe').value.trim();
    const noiDung = document.getElementById('ph_noiDung').value.trim();
    const ketQuaDuyet = ketQuaOverride || document.getElementById('ph_ketQuaDuyet')?.value || 'CHAP_THUAN';

    if (noiDung.length < 10) {
        return alert('Vui lòng nhập nội dung kết luận giải quyết (ít nhất 10 ký tự).');
    }

    const res = await fetch(`/api/don-thu/${encodeURIComponent(maDon)}/phan-hoi`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ maCanBo, vaiTro: currentUser?.vai_tro || '', tieuDe, noiDung, ketQuaDuyet })
    });
    const data = await res.json();
    if (!data.success) return alert(data.error || 'Không thể trả kết quả giải quyết.');
    closeModal('modalPhanHoi');
    loadDonThu();
    taiLichHomNayCanBo(true);
}

async function guiBoSungTuNguoiDan(e, maDon) {
    e.preventDefault();
    const form = e.target;
    const fd = new FormData();
    fd.set('maDinhDanh', currentUser?.ma_lien_ket || '');
    fd.set('ghiChuBoSung', (form.querySelector('textarea[name="ghiChuBoSung"]')?.value || '').trim());

    const slotInputs = form.querySelectorAll('.bs-doc-file');
    slotInputs.forEach(inp => {
        if (inp.files && inp.files[0]) {
            fd.append('fileBoSung', inp.files[0]);
            fd.append('fileLabels', inp.dataset.docLabel || 'Giấy tờ bổ sung');
        }
    });

    const res = await fetch(`/api/don-thu/${encodeURIComponent(maDon)}/nop-bo-sung`, {
        method: 'POST',
        body: fd
    });
    const data = await res.json();
    if (!data.success) return alert(data.error || 'Không thể gửi bổ sung hồ sơ.');
    alert('Đã gửi bổ sung giấy tờ thành công! Hồ sơ đã được chuyển lại cho Cán bộ chuyên môn xử lý tiếp.');
    await moPopupChiTietDon(maDon);
    loadDonThu();
    if (!document.getElementById('view-CA_NHAN')?.classList.contains('hidden')) {
        khoiTaoTrangCaNhan();
    }
}

let chiTietDonStepperState = null;

function phanNhomCotMocVao4Buoc(lsList = []) {
    const grouped = { 1: [], 2: [], 3: [], 4: [] };
    lsList.forEach((ls, idx) => {
        const st = normalizeClient(ls.trang_thai || '');
        const entry = { ...ls, _mocSo: idx + 1 };
        if (idx === 0 || st.includes('da gui')) {
            grouped[1].push(entry);
        } else if (st.includes('hoan thanh') || st.includes('phan hoi') || st.includes('chap thuan')) {
            grouped[4].push(entry);
        } else if (st.includes('bo sung') || st.includes('chuyen can bo') || st.includes('dang xu ly')) {
            grouped[3].push(entry);
        } else if (st.includes('tiep nhan') || st.includes('tu choi') || st.includes('kiem duyet')) {
            grouped[2].push(entry);
        } else {
            grouped[3].push(entry);
        }
    });
    return grouped;
}

function chonBuocCotMocHoSo(stepKey) {
    if (!chiTietDonStepperState) return;
    chiTietDonStepperState.selected = stepKey; // 1 | 2 | 3 | 4 | 'ALL'
    renderKhungStepperTichHopHoSo();
}

let chiTietDonPrintCache = null;

function dinhDangNoiDungCotMocDeDoc(ls) {
    const raw = String(ls?.noi_dung_xu_ly || '').trim();
    if (!raw) return '';
    const st = normalizeClient(ls?.trang_thai || '');
    const gonNhom = (s) => {
        const cleaned = String(s || '')
            .replace(/^Đề nghị\s+/i, '')
            .replace(/^Yêu cầu\s+/i, '')
            .trim();
        return cleaned ? cleaned.charAt(0).toUpperCase() + cleaned.slice(1) : '';
    };

    // 1. Mốc Đã gửi đơn
    if (st.includes('da gui')) {
        const mNhom = raw.match(/nhóm\s+"([^"]+)"/i);
        const mTep = raw.match(/\(Đã nộp\s+(\d+)\s+tệp(?:\s+riêng)?:\s*([^)]+)\)/i);
        const lines = [];
        if (mNhom) lines.push(`Nhóm hồ sơ: ${gonNhom(mNhom[1])}`);
        if (mTep) lines.push(`Chứng từ đính kèm: ${mTep[1]} tệp — ${mTep[2].trim()}`);
        if (lines.length > 0) return lines.join('\n');
    }

    // 2. Mốc Bộ phận Tiếp nhận đã nhận đơn (tên cán bộ đã có trên thẻ nên bỏ lặp)
    if (st.includes('da nhan don') || (st.includes('tiep nhan') && !st.includes('tu choi'))) {
        if (/đã kiểm tra nội dung đơn phù hợp và tiếp nhận hồ sơ/i.test(raw)) {
            return 'Đã kiểm tra nội dung hồ sơ phù hợp và tiếp nhận xử lý.';
        }
    }

    // 3. Mốc Đã chuyển Cán bộ chuyên môn
    if (st.includes('chuyen can bo')) {
        const mChuyen = raw.match(/^(.+?)\s+đã chuyển hồ sơ đến\s+.+?(?:theo nhóm\s+"([^"]+)")?\.?$/i);
        if (mChuyen) {
            const nguoiChuyen = mChuyen[1]
                .replace(/^Cán bộ(?:\s+tiếp nhận)?\s+/i, '')
                .replace(/\(Mã:\s*([^)]+)\)/i, '($1)')
                .trim();
            const lines = [];
            if (nguoiChuyen) lines.push(`Người chuyển: ${nguoiChuyen}`);
            if (mChuyen[2]) lines.push(`Nhóm xử lý: ${gonNhom(mChuyen[2])}`);
            if (lines.length > 0) return lines.join('\n');
        }
    }

    // 4. Mốc Đã kiểm tra loại đơn
    if (st.includes('kiem tra loai don')) {
        const mLoai = raw.match(/xác nhận loại đơn:\s*"([^"]+)"\.?(?:\s*Ghi chú:\s*(.+))?$/i);
        if (mLoai) {
            const lines = [`Loại đơn xác nhận: ${gonNhom(mLoai[1])}`];
            if (mLoai[2]?.trim()) lines.push(`Ghi chú: ${mLoai[2].trim()}`);
            return lines.join('\n');
        }
    }

    // 5. Mốc Từ chối tiếp nhận
    if (st.includes('tu choi')) {
        const mLyDo = raw.match(/Lý do:\s*(.+)$/i);
        if (mLyDo) return `Lý do từ chối: ${mLyDo[1].trim()}`;
    }

    // 6. Mốc Yêu cầu bổ sung hồ sơ
    if (st.includes('yeu cau bo sung')) {
        let cleaned = raw
            .replace(/^Cán bộ(?:\s+chuyên môn)?\s+.+?\s+đã yêu cầu bổ sung(?:\s+hồ sơ)?:\s*/i, '')
            .replace(/^Yêu cầu bổ sung(?:\s+hồ sơ)?:\s*/i, '')
            .trim();
        cleaned = cleaned
            .replace(/\s*\|\s*/g, '\n')
            .replace(/\.\s*(Giấy tờ cần bổ sung:|Giấy tờ còn thiếu:|Ghi chú:|Lưu ý:)/gi, '\n$1');
        return cleaned || raw;
    }

    // 7. Mốc Người dân đã bổ sung hồ sơ
    if (st.includes('da bo sung')) {
        const lines = [];
        const mND = raw.match(/Nội dung bổ sung:\s*([^.(]+?)(?=\s*\(|$)/i);
        const mTep = raw.match(/\((?:Đã nộp thêm|Kèm thêm|Đính kèm)[^:]*:\s*([^)]+)\)/i);
        if (mND && mND[1].trim()) lines.push(`Nội dung bổ sung: ${mND[1].trim()}`);
        if (mTep && mTep[1].trim()) lines.push(`Chứng từ nộp thêm: ${mTep[1].trim()}`);
        if (lines.length > 0) return lines.join('\n');
        return 'Đã nộp bổ sung hồ sơ để cán bộ chuyên môn tiếp tục xử lý.';
    }

    // 8. Mốc Kết luận (Được chấp thuận / Không được chấp thuận / Đã hoàn thành)
    if (st.includes('chap thuan') || st.includes('hoan thanh') || st.includes('phan hoi')) {
        const mKL = raw.match(/đã (?:kết luận\s+(?:KHÔNG ĐƯỢC CHẤP THUẬN|ĐƯỢC CHẤP THUẬN)|hoàn tất xử lý và gửi Phiếu phản hồi)\s*\(?([A-Z0-9_-]+)\)?\s*:\s*([\s\S]+)$/i);
        if (mKL) {
            const isKhong = st.includes('khong duoc chap thuan') || /KHÔNG ĐƯỢC CHẤP THUẬN/i.test(raw);
            return `Mã phiếu: ${mKL[1]}\n${isKhong ? 'Lý do kết luận' : 'Nội dung kết luận'}: ${mKL[2].trim()}`;
        }
    }

    return raw;
}

function renderKhungStepperTichHopHoSo() {
    const host = document.getElementById('ct_stepperIntegratedHost');
    if (!host || !chiTietDonStepperState) return;
    const { steps, grouped, lsList, selected, activeStep, outcome, citizenName, defaultStep } = chiTietDonStepperState;

    const circleStyle = (st, isSelected) => {
        if (st === 'done' || st === 'pass') {
            const ring = isSelected ? ' ring-4 ring-[#006A61]/25' : (st === 'pass' ? ' ring-4 ring-[#006A61]/20' : '');
            return `bg-[#006A61] text-white shadow-sm${ring}`;
        }
        if (st === 'current') {
            return `bg-[#004E8B] text-white ring-4 ring-[#004E8B]/20 shadow-sm`;
        }
        if (st === 'warn') {
            return `bg-[#F59E0B] text-white ring-4 ring-[#F59E0B]/25 shadow-sm`;
        }
        if (st === 'error') {
            return `bg-[#BA1A1A] text-white ring-4 ring-[#BA1A1A]/20 shadow-sm`;
        }
        const waitRing = isSelected ? ' ring-4 ring-[#004E8B]/15' : '';
        return `bg-[#ECEEF5] text-[#414751] border border-[#C1C7D3]${waitRing}`;
    };

    const circleGlyph = (st, num) => {
        if (st === 'done' || st === 'pass') return `<span class="material-symbols-outlined text-[18px]" aria-hidden="true">check</span>`;
        if (st === 'warn') return `<span class="font-headline-stitch text-[16px] font-bold leading-none" aria-hidden="true">!</span>`;
        if (st === 'error') return `<span class="material-symbols-outlined text-[18px]" aria-hidden="true">close</span>`;
        return `<span class="font-semibold text-[12.5px]">${num}</span>`;
    };

    const labelColor = (st) => {
        if (st === 'done' || st === 'pass') return 'text-[#006A61] font-semibold';
        if (st === 'current') return 'text-[#004E8B] font-semibold';
        if (st === 'warn') return 'text-[#B45309] font-semibold';
        if (st === 'error') return 'text-[#BA1A1A] font-semibold';
        return 'text-[#414751] font-normal';
    };

    const connectorCls = (leftStep, rightStep) => {
        if (rightStep.state === 'error') return 'bg-[#BA1A1A]';
        if (rightStep.state === 'warn') return 'bg-[#F59E0B]';
        if (leftStep.state === 'done' && (rightStep.state === 'done' || rightStep.state === 'pass')) return 'bg-[#006A61]';
        if (leftStep.state === 'done' && rightStep.state === 'current') return 'bg-[#004E8B]';
        return 'bg-[#C1C7D3]/50';
    };

    // 1. Dải tròn 4 bước o───o───o───o chuẩn Stitch
    const stepperHtml = `
        <div class="flex items-start justify-between gap-1 pb-5 border-b border-[#ECEEF5]">
            ${steps.map((s, idx) => {
                const isSel = selected === s.num;
                const countMoc = (grouped[s.num] || []).length;
                const clickable = s.state !== 'wait' || countMoc > 0;
                const nodeBtn = `
                    <button type="button"
                        ${clickable ? `onclick="chonBuocCotMocHoSo(${s.num})"` : 'disabled'}
                        class="flex flex-col items-center text-center focus:outline-none ${clickable ? 'cursor-pointer' : 'cursor-default'} min-w-[70px] sm:min-w-[84px]">
                        <span class="w-9 h-9 rounded-full flex items-center justify-center transition-all ${circleStyle(s.state, isSel)}">
                            ${circleGlyph(s.state, s.num)}
                        </span>
                        <span class="mt-1.5 text-[12px] leading-tight ${labelColor(s.state)}">
                            ${escapeHTML(s.shortLabel)}
                        </span>
                        ${s.subLabel ? `<span class="text-[11px] font-semibold leading-tight mt-0.5 ${labelColor(s.state)}">${escapeHTML(s.subLabel)}</span>` : ''}
                    </button>
                `;
                const lineHtml = idx < steps.length - 1
                    ? `<div class="flex-1 h-[3px] mt-[17px] mx-1 rounded-full transition-colors ${connectorCls(s, steps[idx + 1])}"></div>`
                    : '';
                return nodeBtn + lineHtml;
            }).join('')}
        </div>
    `;

    // 2. Chi tiết cột mốc tích hợp ngay dưới dải tròn (CHỈ DÙNG SỐ 1, 2, 3, 4 — KHÔNG CÓ CHỮ M)
    const activeItems = selected === 'ALL'
        ? lsList.map((ls, i) => ({ ...ls, _mocSo: i + 1 }))
        : (grouped[selected] || []);

    const activeStepObj = steps.find(s => s.num === selected);
    let pinIconColor = 'text-[#004E8B]';
    let detailHeaderTitle = '';
    if (selected === 'ALL') {
        detailHeaderTitle = `TOÀN BỘ TIẾN TRÌNH (${lsList.length} MỐC)`;
    } else if (selected === 4 && outcome === 'pass') {
        pinIconColor = 'text-[#006A61]';
        detailHeaderTitle = 'KẾT QUẢ GIẢI QUYẾT — ĐƯỢC CHẤP THUẬN';
    } else if (selected === 4 && outcome === 'fail') {
        pinIconColor = 'text-[#BA1A1A]';
        detailHeaderTitle = 'KẾT QUẢ GIẢI QUYẾT — KHÔNG ĐƯỢC CHẤP THUẬN';
    } else if (selected === 3 && outcome === 'supplement') {
        pinIconColor = 'text-[#D97706]';
        detailHeaderTitle = `MỐC HIỆN TẠI: ĐỢI BỔ SUNG HỒ SƠ (${selected}/4)`;
    } else if (selected === activeStep) {
        detailHeaderTitle = `MỐC HIỆN TẠI: ${(activeStepObj?.shortLabel || `BƯỚC ${selected}`).toUpperCase()} (${selected}/4)`;
    } else {
        pinIconColor = activeStepObj?.state === 'done' ? 'text-[#006A61]' : 'text-[#004E8B]';
        detailHeaderTitle = `BƯỚC ${selected}/4: ${(activeStepObj?.shortLabel || '').toUpperCase()} (${activeItems.length} MỐC)`;
    }

    const renderStitchLogRow = (ls) => {
        const timeText = ls.ngay_va_gio
            ? new Date(ls.ngay_va_gio).toLocaleString('vi-VN', { hour: '2-digit', minute: '2-digit', day: '2-digit', month: '2-digit' })
            : '--:--';
        const stNorm = normalizeClient(ls.trang_thai || '');
        const isRowFail = stNorm.includes('khong duoc chap thuan') || stNorm.includes('tu choi');
        const isRowWarn = stNorm.includes('bo sung');
        const isRowPass = stNorm.includes('duoc chap thuan') || stNorm.includes('hoan thanh');
        const isRowLatest = ls._mocSo === lsList.length;

        let cardCls = 'border-[#006A61]/30 bg-white';
        let numCls = 'bg-[#006A61] text-white';
        let actorCls = 'bg-[#F2F3FA] text-[#004E8B] border-[#C1C7D3]';

        if (isRowFail) {
            cardCls = 'border-[#BA1A1A]/40 bg-[#FFDAD6]/30';
            numCls = 'bg-[#BA1A1A] text-white';
            actorCls = 'bg-white text-[#93000A] border-[#BA1A1A]/35';
        } else if (isRowWarn) {
            cardCls = 'border-[#F59E0B]/50 bg-[#FFFBEB]';
            numCls = 'bg-[#D97706] text-white';
            actorCls = 'bg-white text-[#B45309] border-[#F59E0B]/40';
        } else if (isRowPass) {
            cardCls = 'border-[#006A61]/35 bg-[#86F2E4]/20';
            numCls = 'bg-[#006A61] text-white';
            actorCls = 'bg-white text-[#006F66] border-[#006A61]/30';
        } else if (isRowLatest && !isRowPass && outcome === 'progress') {
            cardCls = 'border-[#004E8B]/40 bg-[#F2F3FA]';
            numCls = 'bg-[#004E8B] text-white';
        }

        const actorLabel = ls.ma_can_bo
            ? `${ls.ten_can_bo || ls.ma_can_bo} (${ls.ma_can_bo})`
            : (ls._mocSo === 1 ? `${citizenName || 'Công dân'} (Công dân)` : 'Hệ thống BHYT');

        return `
            <div class="rounded-xl border p-3.5 transition-colors min-w-0 overflow-hidden ${cardCls}">
                <div class="flex flex-wrap items-center justify-between gap-2 mb-1.5 min-w-0">
                    <div class="flex flex-wrap items-center gap-2 min-w-0">
                        <span class="min-w-[24px] h-6 px-2 rounded-md font-mono-stitch text-[12.5px] font-semibold inline-flex items-center justify-center shrink-0 ${numCls}">${ls._mocSo}</span>
                        <strong class="text-[#191C21] text-[13.5px] font-semibold break-words [overflow-wrap:anywhere]">${escapeHTML(ls.trang_thai || '')}</strong>
                        <span class="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full border text-[11.5px] font-semibold ${actorCls}">
                            <span class="material-symbols-outlined text-[14px]" aria-hidden="true">person</span>
                            <span>${escapeHTML(actorLabel)}</span>
                        </span>
                    </div>
                    <span class="font-mono-stitch text-[12px] text-[#414751] shrink-0">${escapeHTML(timeText)}</span>
                </div>
                ${ls.noi_dung_xu_ly ? `<p class="text-[12.5px] text-[#414751] leading-relaxed whitespace-pre-wrap break-words [overflow-wrap:anywhere]">${escapeHTML(dinhDangNoiDungCotMocDeDoc(ls))}</p>` : ''}
            </div>
        `;
    };

    const isShowingAll = selected === 'ALL';
    host.innerHTML = `
        <section aria-label="Tiến độ và lịch sử cột mốc hồ sơ"
            class="bg-white border border-[#C1C7D3] rounded-[20px] p-4 sm:p-5 shadow-sm min-w-0 overflow-hidden">
            ${stepperHtml}
            <div class="flex flex-wrap items-center justify-between gap-2 pt-4 mb-3">
                <div class="flex items-center gap-1.5 min-w-0">
                    <span class="material-symbols-outlined text-[18px] ${pinIconColor} shrink-0" aria-hidden="true">push_pin</span>
                    <h4 class="font-semibold text-[13px] text-[#191C21] uppercase tracking-wide break-words">${escapeHTML(detailHeaderTitle)}</h4>
                </div>
                <button type="button" onclick="chonBuocCotMocHoSo(${isShowingAll ? (defaultStep || 1) : `'ALL'`})"
                    class="inline-flex items-center gap-1 px-3 py-1 rounded-full bg-[#F2F3FA] hover:bg-[#E6E8EF] border border-[#C1C7D3] font-semibold text-[12px] text-[#004E8B] shrink-0 transition-colors">
                    <span>${isShowingAll ? 'Thu gọn' : `Xem tất cả (${lsList.length} mốc)`}</span>
                    <span class="material-symbols-outlined text-[16px]" aria-hidden="true">${isShowingAll ? 'expand_less' : 'expand_more'}</span>
                </button>
            </div>
            <div class="flex flex-col gap-2.5">
                ${activeItems.length > 0
                    ? activeItems.map(renderStitchLogRow).join('')
                    : '<div class="text-[12px] text-[#414751] italic py-2 px-1">Chưa có cập nhật xử lý ở bước này.</div>'}
            </div>
        </section>
    `;
}

function inPhieuKetQuaHoSo() {
    if (!chiTietDonPrintCache) return;
    const { d, hsBHYT, phieu, isNo, loaiDonGon, ngayHoanTat } = chiTietDonPrintCache;
    const win = window.open('', '_blank', 'width=820,height=900');
    if (!win) return alert('Trình duyệt đang chặn cửa sổ in. Vui lòng cho phép pop-up để xuất phiếu PDF.');
    const kqLabel = isNo ? 'KHÔNG ĐƯỢC CHẤP THUẬN' : 'ĐƯỢC CHẤP THUẬN';
    const tieuDeSach = String(phieu?.tieu_de || 'Kết luận giải quyết hồ sơ quyền lợi BHYT')
        .replace(/^\[(Được chấp thuận|Không được chấp thuận)\]\s*/i, '');
    win.document.write(`<!DOCTYPE html><html lang="vi"><head><meta charset="UTF-8"><title>Phiếu kết quả ${escapeHTML(d.ma_don_thu)}</title>
        <style>
            body { font-family: "Times New Roman", Times, serif; color: #111; margin: 36px 44px; line-height: 1.6; }
            .top { text-align: center; margin-bottom: 20px; border-bottom: 1.5px solid #004E8B; padding-bottom: 12px; }
            .top h2 { margin: 0; font-size: 18px; color: #004E8B; text-transform: uppercase; }
            .meta { width: 100%; border-collapse: collapse; margin: 14px 0; font-size: 14.5px; }
            .meta td { padding: 6px 8px; border: 1px solid #cbd5e1; vertical-align: top; }
            .meta td.k { width: 32%; font-weight: bold; background: #f8fafc; }
            .box { border: 1.5px solid ${isNo ? '#BA1A1A' : '#006A61'}; border-radius: 8px; padding: 14px 16px; margin-top: 16px; background: ${isNo ? '#fff5f5' : '#f0fdfa'}; }
            .box h3 { margin: 0 0 8px 0; font-size: 16px; color: ${isNo ? '#BA1A1A' : '#006A61'}; }
            .content { white-space: pre-wrap; word-break: break-word; font-size: 15px; }
            .sign { margin-top: 32px; text-align: right; font-size: 14px; }
            @media print { .no-print { display: none; } }
        </style></head><body>
        <div class="top">
            <div style="font-size:13px;font-weight:bold;">CỔNG THÔNG TIN &amp; GIẢI QUYẾT QUYỀN LỢI BHYT TP.HCM</div>
            <h2>PHIẾU KẾT QUẢ GIẢI QUYẾT HỒ SƠ ĐƠN THƯ BHYT</h2>
            <div style="font-size:13px;">Mã hồ sơ: <strong>${escapeHTML(d.ma_don_thu)}</strong> • Mã phiếu: <strong>${escapeHTML(phieu?.ma_phieu || '---')}</strong></div>
        </div>
        <table class="meta">
            <tr><td class="k">Người gửi / CCCD</td><td>${escapeHTML(d.ten_nguoi_dan || d.ma_dinh_danh)} (${escapeHTML(d.ma_dinh_danh)})</td></tr>
            <tr><td class="k">Mã số thẻ BHYT</td><td>${escapeHTML(hsBHYT?.ma_the_bhyt || 'Chưa liên kết')}</td></tr>
            <tr><td class="k">Loại đơn thư</td><td>${escapeHTML(loaiDonGon)}</td></tr>
            <tr><td class="k">Tiêu đề hồ sơ</td><td>${escapeHTML(d.tieu_de)}</td></tr>
            <tr><td class="k">Cán bộ giải quyết</td><td>${escapeHTML(phieu?.ten_can_bo || d.ten_can_bo || 'Cán bộ chuyên môn')}${phieu?.ma_can_bo || d.ma_can_bo ? ` (${escapeHTML(phieu?.ma_can_bo || d.ma_can_bo)})` : ''}</td></tr>
            <tr><td class="k">Thời gian hoàn tất</td><td>${escapeHTML(ngayHoanTat)}</td></tr>
        </table>
        <div class="box">
            <h3>KẾT LUẬN: ${kqLabel}</h3>
            <div style="font-weight:bold;margin-bottom:6px;">${escapeHTML(tieuDeSach)}</div>
            <div class="content">${escapeHTML(phieu?.noi_dung || '')}</div>
        </div>
        <div class="sign">
            <div><em>TP. Hồ Chí Minh, ngày ${escapeHTML(ngayHoanTat)}</em></div>
            <div style="font-weight:bold;margin-top:6px;">Cán bộ chuyên môn giải quyết</div>
            <div style="margin-top:42px;font-weight:bold;">${escapeHTML(phieu?.ten_can_bo || d.ten_can_bo || '')}</div>
        </div>
        <div class="no-print" style="margin-top:24px;text-align:center;">
            <button onclick="window.print()" style="padding:8px 18px;background:#004E8B;color:#fff;border:none;border-radius:8px;font-weight:bold;cursor:pointer;">In / Lưu thành PDF</button>
        </div>
    </body></html>`);
    win.document.close();
    setTimeout(() => { try { win.focus(); win.print(); } catch {} }, 250);
}

async function moPopupChiTietDon(maDon, focusBoSung = false) {
    const qParams = new URLSearchParams();
    if (currentUser?.vai_tro) qParams.set('vaiTro', currentUser.vai_tro);
    if (currentUser?.ma_lien_ket) qParams.set('maCanBo', currentUser.ma_lien_ket);
    const res = await fetch(`/api/don-thu/${encodeURIComponent(maDon)}/chi-tiet?${qParams.toString()}`);
    const data = await res.json();
    if (data.error) return alert(data.error);

    const d = data.donThu;
    const lsList = Array.isArray(data.lichSuXuLy) ? data.lichSuXuLy : [];
    const phList = Array.isArray(data.phieuPhanHoi) ? data.phieuPhanHoi : [];
    const tt = d.trang_thai_hien_tai || 'Chờ tiếp nhận';
    const isRejected = tt === 'Từ chối tiếp nhận';
    const isNeedMore = tt === 'Yêu cầu bổ sung hồ sơ';
    const isDone = tt === 'Đã hoàn thành';
    const isResultRejected = isDone && phList.some(p => /không được chấp thuận/i.test(p.tieu_de || ''));
    const hasAccepted = Boolean(d.ma_can_bo) || tt === 'Đang xử lý' || isNeedMore || isDone;

    // Xác định bước đang hoạt động & sắc thái tiến trình theo đúng dữ liệu thật
    let activeStep = 1;
    let outcome = 'progress';
    if (isRejected) {
        activeStep = 2;
        outcome = 'fail';
    } else if (isDone) {
        activeStep = 4;
        outcome = isResultRejected ? 'fail' : 'pass';
    } else if (isNeedMore) {
        activeStep = 3;
        outcome = 'supplement';
    } else if (hasAccepted) {
        activeStep = 3;
        outcome = 'progress';
    }

    const stepsOverview = [
        { num: 1, shortLabel: 'Đã gửi', subLabel: '', state: activeStep === 1 ? 'current' : 'done' },
        {
            num: 2,
            shortLabel: 'Tiếp nhận',
            subLabel: isRejected ? '(Từ chối)' : '',
            state: isRejected ? 'error' : (activeStep > 2 ? 'done' : (activeStep === 2 ? 'current' : 'wait'))
        },
        {
            num: 3,
            shortLabel: 'Xử lý hồ sơ',
            subLabel: isNeedMore ? '(Đợi bổ sung)' : '',
            state: isDone ? 'done' : (isNeedMore ? 'warn' : (activeStep === 3 ? 'current' : 'wait'))
        },
        {
            num: 4,
            shortLabel: 'Kết quả',
            subLabel: isDone ? (isResultRejected ? '(Không chấp thuận)' : '(Hoàn thành)') : '',
            state: isDone ? (isResultRejected ? 'error' : 'pass') : 'wait'
        }
    ];

    const grouped = phanNhomCotMocVao4Buoc(lsList);
    let defaultStep = activeStep;
    if ((grouped[defaultStep] || []).length === 0 && lsList.length > 0) {
        for (let k = defaultStep; k >= 1; k--) {
            if ((grouped[k] || []).length > 0) { defaultStep = k; break; }
        }
    }

    chiTietDonStepperState = {
        steps: stepsOverview,
        grouped,
        lsList,
        activeStep,
        outcome,
        citizenName: d.ten_nguoi_dan || d.ma_dinh_danh,
        defaultStep,
        selected: defaultStep
    };

    const isOwnerCitizen = currentUser?.vai_tro === 'NGUOI_DAN' && (!currentUser?.ma_lien_ket || currentUser.ma_lien_ket === d.ma_dinh_danh);
    const isStaffViewer = currentUser?.vai_tro === 'CAN_BO' || currentUser?.vai_tro === 'TIEP_NHAN' || currentUser?.vai_tro === 'ADMIN';
    const nhomInfo = timNhomQuyenLoiTheoTen(d.loai_thu);
    const hsBHYT = data.hoSoBHYT || null;
    const fmtDateTime = (v) => v
        ? new Date(v).toLocaleString('vi-VN', { hour: '2-digit', minute: '2-digit', day: '2-digit', month: '2-digit', year: 'numeric' })
        : '---';
    const ngayGuiGon = fmtDateTime(d.ngay_gui);
    const latestLog = lsList.length > 0 ? lsList[lsList.length - 1] : null;
    const latestPhieu = phList.length > 0 ? phList[0] : null;
    const ngayHoanTat = fmtDateTime(latestPhieu?.ngay_phan_hoi || latestLog?.ngay_va_gio || d.ngay_gui);
    const loaiDonGon = (nhomInfo.tenHienThi || d.loai_thu || '')
        .replace(/^Đề nghị\s+/i, '')
        .replace(/^Yêu cầu\s+/i, '');

    chiTietDonPrintCache = latestPhieu ? {
        d, hsBHYT, phieu: latestPhieu, isNo: isResultRejected, loaiDonGon, ngayHoanTat
    } : null;

    // Cập nhật Header Modal chuẩn Stitch (icon + mã hồ sơ monospace + pill trạng thái)
    const headerIconEl = document.getElementById('ct_headerIcon');
    const titleEl = document.getElementById('ct_title');
    const headerPillEl = document.getElementById('ct_headerStatusPill');
    if (headerIconEl) {
        headerIconEl.innerText = isDone ? (isResultRejected ? 'cancel' : 'verified') : 'folder_shared';
    }
    if (titleEl) {
        titleEl.innerHTML = isDone
            ? `HỒ SƠ <span class="font-mono-stitch">${escapeHTML(d.ma_don_thu)}</span> — ĐÃ HOÀN THÀNH`
            : `HỒ SƠ <span class="font-mono-stitch">${escapeHTML(d.ma_don_thu)}</span>`;
    }
    if (headerPillEl) {
        headerPillEl.classList.remove('hidden');
        if (isNeedMore) {
            headerPillEl.innerText = 'Đợi bổ sung hồ sơ';
            headerPillEl.className = 'inline-flex items-center px-2.5 py-0.5 rounded-full bg-[#FEF3C7] border border-[#F59E0B]/40 text-[#92400E] text-[12px] font-semibold';
        } else if (isDone && !isResultRejected) {
            headerPillEl.innerText = 'Được chấp thuận';
            headerPillEl.className = 'inline-flex items-center px-2.5 py-0.5 rounded-full bg-[#86F2E4] text-[#006F66] text-[12px] font-semibold';
        } else if (isDone && isResultRejected) {
            headerPillEl.innerText = 'Không chấp thuận';
            headerPillEl.className = 'inline-flex items-center px-2.5 py-0.5 rounded-full bg-[#FFDAD6] text-[#93000A] text-[12px] font-semibold';
        } else if (isRejected) {
            headerPillEl.innerText = 'Từ chối tiếp nhận';
            headerPillEl.className = 'inline-flex items-center px-2.5 py-0.5 rounded-full bg-[#FFDAD6] text-[#93000A] text-[12px] font-semibold';
        } else {
            headerPillEl.innerText = nhanTrangThaiDonGian(tt);
            headerPillEl.className = 'inline-flex items-center px-2.5 py-0.5 rounded-full bg-white/15 border border-white/25 text-white text-[12px] font-semibold';
        }
    }

    // Pill trạng thái trong thẻ Thông tin chi tiết hồ sơ
    let dossierPillText = nhanTrangThaiDonGian(tt);
    let dossierPillCls = 'bg-[#DDE3EF] text-[#004E8B]';
    if (isNeedMore) {
        dossierPillText = 'Đợi bổ sung';
        dossierPillCls = 'bg-[#FEF3C7] text-[#92400E]';
    } else if (isDone && !isResultRejected) {
        dossierPillText = 'Đã hoàn thành';
        dossierPillCls = 'bg-[#86F2E4] text-[#006F66]';
    } else if ((isDone && isResultRejected) || isRejected) {
        dossierPillText = isRejected ? 'Từ chối' : 'Không chấp thuận';
        dossierPillCls = 'bg-[#FFDAD6] text-[#93000A]';
    }

    // Ghi chú bổ sung gần nhất (nếu đang đợi bổ sung)
    const latestSupplementLog = [...lsList].reverse().find(x => normalizeClient(x.trang_thai || '').includes('bo sung')) || latestLog;

    // Banner kết quả / trạng thái cuối khung chuẩn Stitch (đồng bộ 100% dữ liệu thật)
    let bottomBannerHtml = '';
    if (phList.length > 0) {
        const isNo = isResultRejected;
        bottomBannerHtml = `
            <section aria-label="Kết quả giải quyết hồ sơ"
                class="rounded-[20px] p-4 sm:p-5 border ${isNo ? 'bg-[#FFDAD6]/35 border-[#BA1A1A]/35' : 'bg-[#86F2E4]/30 border-[#006A61]/35'} space-y-3 min-w-0 overflow-hidden">
                <div class="flex flex-wrap items-center justify-between gap-2">
                    <div class="flex items-center gap-1.5 font-semibold text-[14px] ${isNo ? 'text-[#93000A]' : 'text-[#006A61]'}">
                        <span class="material-symbols-outlined text-[19px]" aria-hidden="true">${isNo ? 'cancel' : 'check_circle'}</span>
                        <span>${isNo ? 'Kết Quả Giải Quyết — Không Được Chấp Thuận' : 'Kết Quả Giải Quyết — Được Chấp Thuận'}</span>
                    </div>
                    <span class="inline-flex items-center px-3 py-1 rounded-full text-[12px] font-semibold ${isNo ? 'bg-[#BA1A1A] text-white' : 'bg-[#006A61] text-white'}">
                        ${isNo ? 'Không chấp thuận' : 'Được chấp thuận'}
                    </span>
                </div>
                ${phList.map((p, idx) => {
                    const cleanTitle = String(p.tieu_de || '').replace(/^\[(Được chấp thuận|Không được chấp thuận)\]\s*/i, '');
                    return `
                        <div class="bg-white rounded-2xl p-4 border ${isNo ? 'border-[#BA1A1A]/25' : 'border-[#006A61]/25'} space-y-2 min-w-0 overflow-hidden">
                            <div class="font-semibold text-[14px] text-[#191C21] break-words [overflow-wrap:anywhere]">
                                <span class="font-mono-stitch text-[#004E8B]">${escapeHTML(p.ma_phieu)}</span> — ${escapeHTML(cleanTitle || p.tieu_de)}
                            </div>
                            <div class="flex items-center gap-1.5 text-[12px] font-medium text-[#414751]">
                                <span class="material-symbols-outlined text-[15px]" aria-hidden="true">badge</span>
                                <span>Cán bộ kết luận: ${escapeHTML(p.ten_can_bo || d.ten_can_bo || 'Cán bộ chuyên môn')}${p.ma_can_bo ? ` (${escapeHTML(p.ma_can_bo)})` : ''}</span>
                            </div>
                            <p class="text-[13.5px] text-[#191C21] leading-relaxed whitespace-pre-wrap break-words [overflow-wrap:anywhere]">${escapeHTML(p.noi_dung)}</p>
                            ${idx === 0 ? `
                                <div class="pt-3 mt-1 border-t border-[#ECEEF5] flex flex-wrap justify-end gap-2">
                                    <button type="button" onclick="closeModal('modalChiTietDon')"
                                        class="px-4 py-1.5 rounded-xl bg-[#F2F3FA] hover:bg-[#E6E8EF] border border-[#C1C7D3] text-[#191C21] font-semibold text-[12.5px] transition-colors">
                                        Đóng
                                    </button>
                                    <button type="button" onclick="inPhieuKetQuaHoSo()"
                                        class="inline-flex items-center gap-1.5 px-4 py-1.5 rounded-xl ${isNo ? 'bg-[#BA1A1A] hover:opacity-90' : 'bg-[#006A61] hover:opacity-90'} text-white font-semibold text-[12.5px] shadow-sm transition-opacity">
                                        <span class="material-symbols-outlined text-[16px]" aria-hidden="true">download</span>
                                        <span>Tải phiếu kết quả (PDF)</span>
                                    </button>
                                </div>
                            ` : ''}
                        </div>
                    `;
                }).join('')}
            </section>
        `;
    } else if (isNeedMore) {
        const actorBS = latestSupplementLog?.ma_can_bo
            ? `${latestSupplementLog.ten_can_bo || latestSupplementLog.ma_can_bo} (${latestSupplementLog.ma_can_bo})`
            : (d.ten_can_bo ? `${d.ten_can_bo} (${d.ma_can_bo || ''})` : 'Cán bộ chuyên môn BHYT');
        bottomBannerHtml = `
            <section aria-label="Yêu cầu bổ sung hồ sơ"
                class="rounded-[20px] p-4 sm:p-5 border bg-[#FFFBEB] border-[#F59E0B]/45 space-y-3 min-w-0 overflow-hidden">
                <div class="flex flex-wrap items-center justify-between gap-2">
                    <div class="flex items-center gap-1.5 font-semibold text-[14px] text-[#B45309]">
                        <span class="material-symbols-outlined text-[19px]" aria-hidden="true">error</span>
                        <span>Yêu cầu bổ sung hồ sơ — Đợi người dân cập nhật</span>
                    </div>
                    <span class="inline-flex items-center px-3 py-1 rounded-full text-[12px] font-semibold bg-[#D97706] text-white">
                        Đợi bổ sung
                    </span>
                </div>
                <div class="bg-white rounded-2xl p-4 border border-[#F59E0B]/30 space-y-1.5 min-w-0 overflow-hidden">
                    <div class="flex items-center gap-1.5 text-[12px] font-semibold text-[#414751]">
                        <span class="material-symbols-outlined text-[15px]" aria-hidden="true">badge</span>
                        <span>${escapeHTML(actorBS)}</span>
                    </div>
                    <p class="text-[13.5px] text-[#191C21] leading-relaxed whitespace-pre-wrap break-words [overflow-wrap:anywhere]">${escapeHTML(dinhDangNoiDungCotMocDeDoc(latestSupplementLog) || 'Vui lòng nộp bổ sung chứng từ còn thiếu để tiếp tục xử lý hồ sơ.')}</p>
                </div>
                ${isOwnerCitizen ? `
                    <form id="formNguoiDanBoSung" onsubmit="guiBoSungTuNguoiDan(event, '${escapeHTML(d.ma_don_thu)}')"
                        class="bg-white border border-[#F59E0B]/40 rounded-2xl p-3.5 space-y-2.5">
                        <div class="flex flex-wrap items-center justify-between gap-1">
                            <div class="font-bold text-[#92400E] text-xs inline-flex items-center gap-1">
                                <span class="material-symbols-outlined text-[16px]" aria-hidden="true">upload_file</span>
                                <span>Nộp bổ sung giấy tờ còn thiếu</span>
                            </div>
                            <span class="text-[11px] text-[#92400E] bg-[#FEF3C7] border border-[#F59E0B]/35 px-2.5 py-0.5 rounded-full font-semibold">Ảnh / .PDF ≤10MB</span>
                        </div>
                        <textarea name="ghiChuBoSung" rows="2" placeholder="Ghi ngắn gọn giấy tờ bạn vừa bổ sung..."
                            class="w-full border border-[#C1C7D3] focus:border-[#D97706] rounded-xl px-3 py-2 text-xs bg-[#F8F9FF] focus:bg-white outline-none"></textarea>
                        <div class="space-y-1.5">
                            ${[...(nhomInfo.giayToCanNop || []).map(x => x.replace(/^Thiếu\s+/i, '')), 'Giấy tờ bổ sung khác'].map((lbl, idx) => {
                                const iId = `bsSlotFile_${idx}`;
                                const nId = `bsSlotName_${idx}`;
                                const cId = `bsSlotClear_${idx}`;
                                const pId = `bsSlotPrev_${idx}`;
                                return `
                                    <div class="p-2.5 rounded-xl border border-[#ECEEF5] bg-[#F8F9FF] space-y-1.5">
                                        <div class="flex flex-wrap sm:flex-nowrap items-center justify-between gap-2">
                                            <div class="min-w-0 flex-1">
                                                <div class="text-[12px] font-semibold text-[#191C21]">${idx + 1}. ${escapeHTML(lbl)}</div>
                                                <div id="${nId}" class="text-[11px] text-[#414751] truncate">Chưa chọn tệp</div>
                                            </div>
                                            <div class="flex items-center gap-1.5 shrink-0">
                                                <input type="file" id="${iId}" class="hidden bs-doc-file" data-doc-label="${escapeHTML(lbl)}"
                                                    accept="${ALLOWED_UPLOAD_ACCEPT}"
                                                    onchange="kiemTraTepHopLeClient(this, '${nId}', '${cId}', '${pId}')">
                                                <label for="${iId}"
                                                    class="cursor-pointer inline-flex items-center gap-1 bg-white hover:bg-[#FEF3C7] text-[#92400E] border border-[#F59E0B]/45 font-semibold px-2.5 py-1 rounded-lg text-[11px]">
                                                    <span class="material-symbols-outlined text-[14px]" aria-hidden="true">attach_file</span>
                                                    <span>Chọn tệp</span>
                                                </label>
                                                <button type="button" id="${cId}" onclick="xoaTepSlot('${iId}', '${nId}', '${cId}', '${pId}')"
                                                    class="hidden text-[12px] font-bold text-[#BA1A1A] px-1.5 py-0.5 rounded">&times;</button>
                                            </div>
                                        </div>
                                        <div id="${pId}" class="hidden pt-1 border-t border-[#ECEEF5]"></div>
                                    </div>
                                `;
                            }).join('')}
                        </div>
                        <div class="flex justify-end pt-1">
                            <button type="submit" class="inline-flex items-center gap-1.5 bg-[#D97706] hover:bg-[#B45309] text-white font-semibold px-4 py-2 rounded-xl text-xs shadow-sm transition-colors">
                                <span class="material-symbols-outlined text-[16px]" aria-hidden="true">send</span>
                                <span>Gửi bổ sung hồ sơ</span>
                            </button>
                        </div>
                    </form>
                ` : ''}
            </section>
        `;
    } else if (isRejected) {
        bottomBannerHtml = `
            <section aria-label="Từ chối tiếp nhận"
                class="rounded-[20px] p-4 sm:p-5 border bg-[#FFDAD6]/35 border-[#BA1A1A]/35 space-y-2.5 min-w-0 overflow-hidden">
                <div class="flex flex-wrap items-center justify-between gap-2">
                    <div class="flex items-center gap-1.5 font-semibold text-[14px] text-[#93000A]">
                        <span class="material-symbols-outlined text-[19px]" aria-hidden="true">cancel</span>
                        <span>Hồ sơ bị từ chối tiếp nhận</span>
                    </div>
                    <span class="inline-flex items-center px-3 py-1 rounded-full text-[12px] font-semibold bg-[#BA1A1A] text-white">Từ chối</span>
                </div>
                <div class="bg-white rounded-2xl p-4 border border-[#BA1A1A]/25 space-y-1 min-w-0 overflow-hidden">
                    <div class="flex items-center gap-1.5 text-[12px] font-semibold text-[#414751]">
                        <span class="material-symbols-outlined text-[15px]" aria-hidden="true">badge</span>
                        <span>${escapeHTML(latestLog?.ten_can_bo ? `${latestLog.ten_can_bo} (${latestLog.ma_can_bo || ''})` : 'Bộ phận Tiếp nhận BHYT')}</span>
                    </div>
                    <p class="text-[13.5px] text-[#191C21] leading-relaxed whitespace-pre-wrap break-words [overflow-wrap:anywhere]">${escapeHTML(dinhDangNoiDungCotMocDeDoc(latestLog) || 'Hồ sơ chưa phù hợp điều kiện tiếp nhận.')}</p>
                </div>
            </section>
        `;
    } else {
        const isWaiting = activeStep === 1;
        bottomBannerHtml = `
            <section aria-label="Trạng thái hiện tại"
                class="rounded-[20px] p-4 sm:p-5 border bg-[#F2F3FA] border-[#004E8B]/25 space-y-2.5 min-w-0 overflow-hidden">
                <div class="flex flex-wrap items-center justify-between gap-2">
                    <div class="flex items-center gap-1.5 font-semibold text-[14px] text-[#004E8B]">
                        <span class="material-symbols-outlined text-[19px]" aria-hidden="true">${isWaiting ? 'send' : 'pending_actions'}</span>
                        <span>${isWaiting ? 'Hồ sơ đã gửi thành công — Chờ Bộ phận Tiếp nhận' : 'Cán bộ chuyên môn đang kiểm tra & xử lý hồ sơ'}</span>
                    </div>
                    <span class="inline-flex items-center px-3 py-1 rounded-full text-[12px] font-semibold bg-[#004E8B] text-white">
                        ${escapeHTML(nhanTrangThaiDonGian(tt))}
                    </span>
                </div>
                <div class="bg-white rounded-2xl p-4 border border-[#C1C7D3]/60 space-y-1 min-w-0 overflow-hidden">
                    <div class="flex items-center gap-1.5 text-[12px] font-semibold text-[#414751]">
                        <span class="material-symbols-outlined text-[15px]" aria-hidden="true">badge</span>
                        <span>${escapeHTML(d.ten_can_bo ? `${d.ten_can_bo} (${d.ma_can_bo || ''})` : 'Bộ phận Tiếp nhận BHYT')}</span>
                    </div>
                    <p class="text-[13px] text-[#191C21] leading-relaxed whitespace-pre-wrap break-words [overflow-wrap:anywhere]">${escapeHTML(dinhDangNoiDungCotMocDeDoc(latestLog) || (isWaiting ? `Hồ sơ ${d.ma_don_thu} đang chờ bộ phận tiếp nhận kiểm tra và phân công cán bộ chuyên môn.` : 'Hồ sơ đang được cán bộ chuyên môn đối chiếu quyền lợi BHYT.'))}</p>
                </div>
            </section>
        `;
    }

    document.getElementById('ct_body').innerHTML = `
        <!-- 1. CỘT MỐC TRÒN 4 BƯỚC TÍCH HỢP LỊCH SỬ XỬ LÝ -->
        <div id="ct_stepperIntegratedHost"></div>

        <!-- 2. THÔNG TIN CHI TIẾT HỒ SƠ (ĐỒNG BỘ DỮ LIỆU THẬT TỪ CSDL) -->
        <section aria-label="Thông tin chi tiết hồ sơ"
            class="bg-white border border-[#C1C7D3] rounded-[20px] p-4 sm:p-5 shadow-sm space-y-3.5 min-w-0 overflow-hidden">
            <div class="flex flex-wrap items-start justify-between gap-2 pb-3 border-b border-[#ECEEF5] min-w-0">
                <div class="min-w-0 flex-1">
                    <h4 class="font-headline-stitch font-bold text-[15.5px] text-[#191C21] leading-snug break-words [overflow-wrap:anywhere]">${escapeHTML(d.tieu_de)}</h4>
                    ${isDone ? `<p class="text-[12.5px] text-[#414751] mt-0.5">${escapeHTML(loaiDonGon)}</p>` : ''}
                </div>
                <div class="flex flex-wrap items-center gap-1.5 shrink-0">
                    ${renderBadgeSLA(d.sla)}
                    <span class="inline-flex items-center px-3 py-1 rounded-full text-[12px] font-semibold ${dossierPillCls}">${escapeHTML(dossierPillText)}</span>
                </div>
            </div>

            <div class="grid grid-cols-1 sm:grid-cols-2 gap-x-6 gap-y-2 text-[12.5px] text-[#414751] min-w-0">
                <div class="min-w-0 break-words">
                    <span>Người gửi:</span>
                    <strong class="text-[#191C21] ml-1">${escapeHTML(d.ten_nguoi_dan || d.ma_dinh_danh)}</strong>
                    <span class="font-mono-stitch text-[#414751] ml-1">(${escapeHTML(d.ma_dinh_danh)})</span>
                </div>
                <div class="min-w-0">
                    <span>${isDone ? 'Ngày hoàn tất:' : 'Ngày gửi:'}</span>
                    <strong class="text-[#191C21] ml-1">${escapeHTML(isDone ? ngayHoanTat : ngayGuiGon)}</strong>
                </div>
                <div class="min-w-0 break-words">
                    ${hsBHYT?.ma_the_bhyt ? `
                        <span>Mã số thẻ BHYT:</span>
                        <strong class="font-mono-stitch text-[#004E8B] ml-1">${escapeHTML(hsBHYT.ma_the_bhyt)}</strong>
                    ` : `
                        <span>Loại đơn:</span>
                        <strong class="text-[#006A61] ml-1">${escapeHTML(loaiDonGon)}</strong>
                    `}
                </div>
                <div class="min-w-0 break-words">
                    <span>${isDone ? 'Cán bộ giải quyết:' : 'Phụ trách:'}</span>
                    ${d.ten_can_bo
                        ? `<strong class="text-[#191C21] ml-1">${escapeHTML(d.ten_can_bo)}</strong> <span class="font-mono-stitch text-[#414751]">(${escapeHTML(d.ma_can_bo || '')})</span>`
                        : '<span class="text-[#717782] ml-1">Chờ phân công</span>'}
                </div>
                ${hsBHYT?.ma_the_bhyt && !isDone ? `
                    <div class="sm:col-span-2 min-w-0 break-words">
                        <span>Loại đơn:</span>
                        <strong class="text-[#006A61] ml-1">${escapeHTML(loaiDonGon)}</strong>
                    </div>
                ` : ''}
            </div>

            <div class="bg-[#F2F3FA] border border-[#C1C7D3]/60 rounded-xl p-3.5 min-w-0 overflow-hidden">
                <span class="block text-[11px] font-semibold uppercase tracking-wider text-[#414751] mb-1">Nội dung</span>
                <div class="text-[13.5px] text-[#191C21] leading-relaxed whitespace-pre-wrap break-words [overflow-wrap:anywhere]">${escapeHTML(d.noi_dung)}</div>
            </div>

            ${(() => {
                const tepList = layDanhSachTepDon(d);
                if (tepList.length === 0) {
                    return '<div class="text-[12px] text-[#B45309] flex items-center gap-1"><span class="material-symbols-outlined text-[16px]" aria-hidden="true">info</span><span>Chưa đính kèm chứng từ.</span></div>';
                }
                return `
                    <div class="space-y-2">
                        <span class="block text-[12px] font-semibold text-[#414751]">Chứng từ đính kèm (${tepList.length})</span>
                        <div class="flex flex-col gap-2">
                            ${tepList.map((f, idx) => {
                                const isPdf = String(f.kieu || '').toUpperCase() === 'PDF' || String(f.url || '').toLowerCase().endsWith('.pdf');
                                return `
                                    <div class="flex flex-wrap items-center justify-between gap-3 p-2.5 rounded-xl border border-[#C1C7D3] bg-white min-w-0">
                                        <div class="flex items-center gap-2.5 min-w-0 flex-1">
                                            <div class="w-9 h-9 rounded-lg bg-[#DDE3EF] text-[#004E8B] flex items-center justify-center shrink-0">
                                                <span class="material-symbols-outlined text-[20px]" aria-hidden="true">${isPdf ? 'picture_as_pdf' : 'description'}</span>
                                            </div>
                                            <div class="min-w-0 flex-1">
                                                <p class="font-semibold text-[12.5px] text-[#191C21] truncate">${idx + 1}. ${escapeHTML(f.loaiGiayTo)}</p>
                                                <p class="text-[11.5px] text-[#414751] truncate">${escapeHTML(f.tenTep || 'Hồ sơ đính kèm đã được hệ thống lưu trữ')}</p>
                                            </div>
                                        </div>
                                        ${!isPdf ? `
                                            <button type="button" onclick='moXemTruocAnh(${JSON.stringify(f.url)}, ${JSON.stringify(f.loaiGiayTo)})'
                                                class="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[#F2F3FA] hover:bg-[#E6E8EF] text-[#004E8B] border border-[#C1C7D3] font-semibold text-[12px] shrink-0 transition-colors">
                                                <span class="material-symbols-outlined text-[16px]" aria-hidden="true">visibility</span>
                                                <span>Xem chứng từ</span>
                                            </button>
                                        ` : `
                                            <a href="${escapeHTML(f.url)}" target="_blank"
                                                class="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[#F2F3FA] hover:bg-[#E6E8EF] text-[#004E8B] border border-[#C1C7D3] font-semibold text-[12px] shrink-0 transition-colors">
                                                <span class="material-symbols-outlined text-[16px]" aria-hidden="true">open_in_new</span>
                                                <span>Mở PDF</span>
                                            </a>
                                        `}
                                    </div>
                                `;
                            }).join('')}
                        </div>
                    </div>
                `;
            })()}
        </section>

        <!-- 3. THẺ BHYT ĐỐI CHIẾU GỌN (CHỈ CÁN BỘ — BẤM ĐỂ MỞ RỘNG) -->
        ${isStaffViewer && hsBHYT ? `
            <details class="bg-white border border-[#C1C7D3] rounded-2xl overflow-hidden text-xs shadow-2xs">
                <summary class="px-4 py-2.5 font-semibold text-[#004E8B] cursor-pointer select-none flex flex-wrap justify-between items-center gap-2 text-[12px] bg-[#F2F3FA]">
                    <span class="inline-flex items-center gap-1.5">
                        <span class="material-symbols-outlined text-[16px]" aria-hidden="true">badge</span>
                        <span>Thẻ BHYT: <strong class="font-mono-stitch">${escapeHTML(hsBHYT.ma_the_bhyt || '---')}</strong> • Mức ${escapeHTML(hsBHYT.muc_huong_co_ban || 80)}% • ${escapeHTML(hsBHYT.noi_dang_ky_kcb || '---')}</span>
                    </span>
                    <span class="text-[11px] font-semibold text-[#004E8B]">Chi tiết thẻ ▾</span>
                </summary>
                <div class="px-4 py-3 border-t border-[#ECEEF5] grid grid-cols-1 sm:grid-cols-2 gap-2 text-[12px] text-[#414751]">
                    <div>Mã quyền lợi: <strong class="text-[#191C21]">Mã ${escapeHTML(hsBHYT.ma_quyen_loi || 4)} (${escapeHTML(hsBHYT.muc_huong_co_ban || 80)}%)</strong></div>
                    <div>5 năm liên tục: <strong class="text-[#191C21]">${hsBHYT.du_5_nam_lien_tuc ? 'Đã đủ' : 'Chưa đủ'}</strong></div>
                    <div class="sm:col-span-2">Khu vực: <strong class="text-[#191C21]">${escapeHTML(hsBHYT.khu_vuc_sinh_song || 'TP. Hồ Chí Minh')}</strong></div>
                </div>
            </details>
        ` : ''}

        <!-- 4. BANNER TRẠNG THÁI / BỔ SUNG / KẾT QUẢ GIẢI QUYẾT -->
        ${bottomBannerHtml}
    `;

    renderKhungStepperTichHopHoSo();
    openModal('modalChiTietDon');
    if (focusBoSung) {
        setTimeout(() => {
            const formBS = document.getElementById('formNguoiDanBoSung');
            if (formBS) {
                formBS.scrollIntoView({ behavior: 'smooth', block: 'center' });
                formBS.querySelector('textarea[name="ghiChuBoSung"]')?.focus();
            }
        }, 80);
    }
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

