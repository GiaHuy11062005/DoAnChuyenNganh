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

function moXemTruocAnh(src, title = 'Xem trước hình ảnh') {
    const imgEl = document.getElementById('previewAnhImg');
    const titleEl = document.getElementById('previewAnhTitle');
    if (imgEl) imgEl.src = src || '';
    if (titleEl) titleEl.innerText = title || 'Xem trước hình ảnh';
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

        const tenShow = nhom.tenHienThi || nhom.ten;
        moPopupLuatTheoObj(luat, '', `Quyền lợi & chính sách áp dụng: ${tenShow}`);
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
                setT('cn_badgeMuc', `Mã ${hs.ma_quyen_loi || 4} • ${hs.muc_huong_co_ban || 80}%`);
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
                return `
                    <div onclick="moPopupChiTietDon('${escapeHTML(d.ma_don_thu)}')"
                        class="py-2.5 hover:bg-slate-50 cursor-pointer transition-colors flex flex-wrap items-center justify-between gap-2">
                        <div class="min-w-0 flex-1 space-y-0.5">
                            <div class="flex flex-wrap items-center gap-2">
                                <span class="font-mono font-bold text-teal-900">📄 ${escapeHTML(d.ma_don_thu || '---')}</span>
                                <span class="px-2 py-0.5 rounded-full text-[10px] font-bold ${badgeTrangThai(d.trang_thai_hien_tai)}">
                                    ${escapeHTML(nhanTrangThaiDonGian(d.trang_thai_hien_tai))}
                                </span>
                                <span class="text-[11px] text-slate-400">📅 ${d.ngay_gui ? new Date(d.ngay_gui).toLocaleDateString('vi-VN') : ''}</span>
                            </div>
                            <div class="font-medium text-slate-900 truncate">${escapeHTML(loaiShow)}</div>
                        </div>
                        <span class="text-[11px] font-semibold text-teal-700 shrink-0">Xem lịch sử &rarr;</span>
                    </div>
                `;
            }).join('') || '<p class="text-slate-400 text-center py-3">Chưa có đơn thư nào. Chọn mục "Gửi Đơn Thư" để tạo đơn mới.</p>';
        }
    } catch {}

    if (apiErrorMsg && warnEl) {
        warnEl.innerText = `⚠️ Không thể nạp hồ sơ BHYT từ máy chủ (${apiErrorMsg}). Vui lòng kiểm tra dịch vụ PostgreSQL đang chạy.`;
        warnEl.classList.remove('hidden');
    }
}

let lichTuanOffset = 0;

function chuyenCheDoXemCanBo(mode = 'LIST', silent = false) {
    // Chỉ Bộ phận Tiếp nhận mới được bật chế độ Lịch xử lý tuần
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

    if (!silent) {
        if (isSched) taiLichXuLyTuan(lichTuanOffset);
        else loadDonThu();
    }
}

async function taiLichXuLyTuan(offset = 0) {
    if (currentUser?.vai_tro !== 'TIEP_NHAN') return;
    lichTuanOffset = Number(offset) || 0;
    const gridEl = document.getElementById('cbWeeklyScheduleGrid');
    const rangeEl = document.getElementById('lichTuanRangeLabel');
    const selCB = document.getElementById('lichTuanFilterCanBo');
    const maCanBo = selCB?.value || '';

    if (gridEl) {
        gridEl.innerHTML = '<div class="p-6 text-center text-xs text-slate-500 animate-pulse">⏳ Đang tải lịch xử lý đơn thư trong tuần...</div>';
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
                return '<div class="text-[10px] text-slate-300 italic text-center py-3">— Trống —</div>';
            }
            return cellItems.map(it => {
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
                            : 'border-sky-200 bg-white'));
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
                <table class="w-full min-w-[880px] text-xs border-collapse">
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
                                    <td class="p-1.5 border ${d.laHomNay ? 'bg-sky-50/30' : 'bg-white'} space-y-1.5 min-w-[125px]">
                                        ${renderCellItems(d.dateKey, b.key)}
                                    </td>
                                `).join('')}
                            </tr>
                        `).join('')}
                    </tbody>
                </table>
            `;
        }
    } catch (err) {
        if (gridEl) gridEl.innerHTML = `<p class="text-rose-600 text-xs p-3">Không tải được lịch tuần: ${escapeHTML(err.message)}</p>`;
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
                    actionHtml = `
                        <div class="text-[11px] text-slate-600 bg-slate-50 border border-slate-200 rounded p-2">
                            Đã chuyển sang chuyên môn:<br/>
                            <strong class="text-slate-900">${escapeHTML(d.ten_can_bo || d.ma_can_bo || 'Cán bộ chuyên môn')}</strong>
                            ${d.ma_can_bo ? `<span class="text-slate-500"> (${escapeHTML(d.ma_can_bo)})</span>` : ''}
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
                        <span class="px-2 py-1 rounded-full text-[10px] font-bold ${badgeTrangThai(d.trang_thai_hien_tai)}">${escapeHTML(nhanTrangThaiDonGian(d.trang_thai_hien_tai))}</span>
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

        return `
            <div onclick="moPopupChiTietDon('${escapeHTML(d.ma_don_thu)}')"
                class="p-3 border border-slate-200 hover:border-teal-500 rounded-xl bg-white hover:bg-slate-50/70 transition-all cursor-pointer space-y-1.5 shadow-2xs">
                <div class="flex justify-between items-center gap-2">
                    <span class="font-mono font-bold text-teal-900 text-xs">📄 ${escapeHTML(d.ma_don_thu || '---')}</span>
                    <span class="px-2 py-0.5 rounded-full text-[10px] font-bold shrink-0 ${badgeTrangThai(d.trang_thai_hien_tai)}">
                        ${escapeHTML(nhanTrangThaiDonGian(d.trang_thai_hien_tai))}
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
}

function moPopupPhanHoi(maDon, maCanBo) {
    document.getElementById('ph_maDon').value = maDon;
    document.getElementById('ph_maCanBo').value = maCanBo;
    document.getElementById('ph_labelDon').innerText = `Trả kết quả giải quyết cho hồ sơ: ${maDon}`;
    document.getElementById('ph_noiDung').value = '';
    openModal('modalPhanHoi');
}

async function submitPhanHoi(e) {
    e.preventDefault();
    const maDon = document.getElementById('ph_maDon').value;
    const maCanBo = document.getElementById('ph_maCanBo').value || currentUser?.ma_lien_ket || '';
    const tieuDe = document.getElementById('ph_tieuDe').value;
    const noiDung = document.getElementById('ph_noiDung').value;

    const res = await fetch(`/api/don-thu/${encodeURIComponent(maDon)}/phan-hoi`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ maCanBo, vaiTro: currentUser?.vai_tro || '', tieuDe, noiDung })
    });
    const data = await res.json();
    if (!data.success) return alert(data.error || 'Không thể trả kết quả giải quyết.');
    closeModal('modalPhanHoi');
    loadDonThu();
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

async function moPopupChiTietDon(maDon, focusBoSung = false) {
    const qParams = new URLSearchParams();
    if (currentUser?.vai_tro) qParams.set('vaiTro', currentUser.vai_tro);
    if (currentUser?.ma_lien_ket) qParams.set('maCanBo', currentUser.ma_lien_ket);
    const res = await fetch(`/api/don-thu/${encodeURIComponent(maDon)}/chi-tiet?${qParams.toString()}`);
    const data = await res.json();
    if (data.error) return alert(data.error);

    const d = data.donThu;
    const lsList = Array.isArray(data.lichSuXuLy) ? data.lichSuXuLy : [];
    const tt = d.trang_thai_hien_tai || 'Chờ tiếp nhận';
    const isRejected = tt === 'Từ chối tiếp nhận';
    const isNeedMore = tt === 'Yêu cầu bổ sung hồ sơ';
    const isDone = tt === 'Đã hoàn thành';
    const hasAccepted = Boolean(d.ma_can_bo) || tt === 'Đang xử lý' || isNeedMore || isDone;

    // 4 cột mốc tổng quan đơn giản cho người dân nhìn 1 giây hiểu ngay
    const stepsOverview = [
        { label: '1. Đã gửi đơn', active: true, state: 'done' },
        {
            label: isRejected ? '2. Từ chối tiếp nhận' : '2. Tiếp nhận & chuyển',
            active: hasAccepted || isRejected,
            state: isRejected ? 'error' : (hasAccepted ? 'done' : 'wait')
        },
        {
            label: isNeedMore ? '3. Chờ bổ sung hồ sơ' : '3. Chuyên môn xử lý',
            active: hasAccepted && !isRejected,
            state: isDone ? 'done' : (isNeedMore ? 'warn' : (hasAccepted ? 'current' : 'wait'))
        },
        {
            label: '4. Có kết quả',
            active: isDone,
            state: isDone ? 'done' : 'wait'
        }
    ];

    const stepColor = (st) => {
        if (st === 'done') return 'bg-emerald-600 text-white border-emerald-600';
        if (st === 'current') return 'bg-sky-600 text-white border-sky-600';
        if (st === 'warn') return 'bg-amber-500 text-slate-950 border-amber-500';
        if (st === 'error') return 'bg-rose-600 text-white border-rose-600';
        return 'bg-slate-100 text-slate-400 border-slate-200';
    };

    const isOwnerCitizen = currentUser?.vai_tro === 'NGUOI_DAN' && (!currentUser?.ma_lien_ket || currentUser.ma_lien_ket === d.ma_dinh_danh);
    const isStaffViewer = currentUser?.vai_tro === 'CAN_BO' || currentUser?.vai_tro === 'TIEP_NHAN' || currentUser?.vai_tro === 'ADMIN';
    const nhomInfo = timNhomQuyenLoiTheoTen(d.loai_thu);
    const hsBHYT = data.hoSoBHYT || null;

    document.getElementById('ct_title').innerText = `Hồ Sơ ${d.ma_don_thu} — ${nhanTrangThaiDonGian(tt)}`;
    document.getElementById('ct_body').innerHTML = `
        <!-- Thanh tiến trình 4 bước tổng quan -->
        <div class="grid grid-cols-2 sm:grid-cols-4 gap-2">
            ${stepsOverview.map(st => `
                <div class="px-2.5 py-2 rounded-xl border text-center text-[11px] font-bold ${stepColor(st.state)}">
                    ${escapeHTML(st.label)}
                </div>
            `).join('')}
        </div>

        <!-- Thông tin tóm tắt đơn -->
        <div class="bg-slate-50 p-3.5 rounded-xl border border-slate-200 space-y-1.5">
            <div class="flex flex-wrap justify-between items-center gap-2">
                <strong class="text-sm text-slate-950">${escapeHTML(d.tieu_de)}</strong>
                <div class="flex flex-wrap items-center gap-1.5">
                    ${renderBadgeSLA(d.sla)}
                    <span class="px-2.5 py-0.5 rounded-full text-[10px] font-bold ${badgeTrangThai(tt)}">${escapeHTML(nhanTrangThaiDonGian(tt))}</span>
                </div>
            </div>
            <div class="text-slate-700"><strong>Người gửi:</strong> ${escapeHTML(d.ten_nguoi_dan || d.ma_dinh_danh)} (CCCD: ${escapeHTML(d.ma_dinh_danh)}) • <strong>Ngày gửi:</strong> ${d.ngay_gui ? new Date(d.ngay_gui).toLocaleString('vi-VN') : '---'}</div>
            <div class="text-slate-700"><strong>Loại đơn:</strong> <span class="font-semibold text-teal-800">${escapeHTML(nhomInfo.tenHienThi || d.loai_thu)}</span></div>
            <div class="text-[11px] text-teal-900 bg-teal-50/70 border border-teal-200 rounded-lg px-2.5 py-1.5">
                <strong>🔎 Phạm vi đối chiếu chuyên môn:</strong> ${escapeHTML(nhomInfo.canBoXuLy || '')}
            </div>
            ${d.ten_can_bo ? `<div class="text-slate-700"><strong>Cán bộ chuyên môn xử lý:</strong> <span class="font-bold text-slate-950">${escapeHTML(d.ten_can_bo)}</span> <span class="text-slate-500">(Mã: ${escapeHTML(d.ma_can_bo || '')})</span></div>` : ''}
            <div><strong>Nội dung đơn:</strong><pre class="whitespace-pre-wrap font-sans bg-white p-2.5 rounded-lg border border-slate-200 mt-1 text-slate-700">${escapeHTML(d.noi_dung)}</pre></div>
            ${(() => {
                const tepList = layDanhSachTepDon(d);
                if (tepList.length === 0) {
                    return '<div class="text-[11px] text-amber-800">⚠️ Công dân chưa đính kèm tệp chứng từ nào cho đơn này.</div>';
                }
                return `
                    <div class="space-y-1.5 pt-1">
                        <div class="text-[11px] font-bold text-slate-800">📎 Giấy tờ công dân đã nộp (${tepList.length} tệp riêng):</div>
                        <div class="divide-y divide-slate-200 border border-slate-200 rounded-lg bg-white overflow-hidden">
                            ${tepList.map((f, idx) => {
                                const isPdf = String(f.kieu || '').toUpperCase() === 'PDF' || String(f.url || '').toLowerCase().endsWith('.pdf');
                                return `
                                    <div class="px-3 py-2 flex flex-wrap items-center justify-between gap-2 text-[11px]">
                                        <div class="flex items-center gap-2.5 min-w-0 flex-1">
                                            ${!isPdf ? `<img src="${escapeHTML(f.url)}" alt="${escapeHTML(f.loaiGiayTo)}" onclick='moXemTruocAnh(${JSON.stringify(f.url)}, ${JSON.stringify(f.loaiGiayTo)})' class="w-11 h-11 object-cover rounded-lg border border-slate-300 cursor-zoom-in shrink-0">` : '<span class="w-11 h-11 rounded-lg bg-rose-50 border border-rose-200 flex items-center justify-center text-lg shrink-0">📄</span>'}
                                            <div class="min-w-0">
                                                <div class="font-semibold text-slate-900">${idx + 1}. ${escapeHTML(f.loaiGiayTo)}</div>
                                                <div class="text-[10px] text-slate-500 truncate">${isPdf ? 'PDF' : 'Hình ảnh'} • ${escapeHTML(f.tenTep || '')}</div>
                                            </div>
                                        </div>
                                        ${!isPdf ? `
                                            <button type="button" onclick='moXemTruocAnh(${JSON.stringify(f.url)}, ${JSON.stringify(f.loaiGiayTo)})'
                                                class="px-2.5 py-1 rounded-lg bg-sky-50 hover:bg-sky-100 text-sky-900 border border-sky-200 font-semibold shrink-0">
                                                👁️ Xem ảnh
                                            </button>
                                        ` : `
                                            <a href="${escapeHTML(f.url)}" target="_blank"
                                                class="px-2.5 py-1 rounded-lg bg-sky-50 hover:bg-sky-100 text-sky-900 border border-sky-200 font-semibold shrink-0">
                                                Mở PDF &nearr;
                                            </a>
                                        `}
                                    </div>
                                `;
                            }).join('')}
                        </div>
                    </div>
                `;
            })()}
        </div>

        <!-- Khung đối chiếu Thẻ BHYT cơ bản dành cho Cán bộ (BẢO MẬT: KHÔNG hiển thị bệnh án riêng tư) -->
        ${isStaffViewer && hsBHYT ? `
            <details open class="bg-sky-50/70 border border-sky-200 rounded-xl overflow-hidden text-xs">
                <summary class="px-3.5 py-2.5 font-bold text-sky-950 cursor-pointer select-none flex justify-between items-center gap-2">
                    <span>🪪 Đối chiếu Thẻ BHYT cơ bản của công dân</span>
                    <span class="text-[10px] font-medium text-sky-700">🔒 Bảo mật: Không tự đọc bệnh án</span>
                </summary>
                <div class="px-3.5 pb-3 pt-2 border-t border-sky-200/70 grid grid-cols-1 sm:grid-cols-2 gap-1.5 text-[11px] text-slate-700">
                    <div>Mã thẻ BHYT: <strong class="font-mono text-slate-950">${escapeHTML(hsBHYT.ma_the_bhyt || '---')}</strong></div>
                    <div>Mức hưởng cơ bản: <strong class="text-slate-950">Mã ${escapeHTML(hsBHYT.ma_quyen_loi || 4)} (${escapeHTML(hsBHYT.muc_huong_co_ban || 80)}%)</strong></div>
                    <div class="sm:col-span-2">Nơi ĐK KCB ban đầu: <strong class="text-slate-950">${escapeHTML(hsBHYT.noi_dang_ky_kcb || '---')}</strong></div>
                    <div>Mốc 5 năm liên tục: <strong class="text-slate-950">${hsBHYT.du_5_nam_lien_tuc ? 'Đã đủ 5 năm liên tục' : 'Chưa đủ 5 năm'}</strong></div>
                    <div>Khu vực: <strong class="text-slate-950">${escapeHTML(hsBHYT.khu_vuc_sinh_song || 'TP. Hồ Chí Minh')}</strong></div>
                    <div class="sm:col-span-2 text-[10px] text-slate-500 pt-1 border-t border-sky-200/60">
                        * Chi tiết ca khám/phẫu thuật/vật tư chỉ đối chiếu trên file chứng từ công dân tự đính kèm. Nếu thiếu, bấm <strong>Yêu cầu bổ sung giấy tờ</strong>.
                    </div>
                </div>
            </details>
        ` : ''}

        <!-- Khung người dân bổ sung giấy tờ trực tiếp khi đang Chờ bổ sung hồ sơ -->
        ${isNeedMore && isOwnerCitizen ? `
            <form id="formNguoiDanBoSung" onsubmit="guiBoSungTuNguoiDan(event, '${escapeHTML(d.ma_don_thu)}')"
                class="bg-amber-50 border-2 border-amber-300 rounded-xl p-3.5 space-y-2.5">
                <div class="flex flex-wrap items-center justify-between gap-1">
                    <div class="font-bold text-amber-950 text-xs">📎 Nộp bổ sung từng giấy tờ còn thiếu</div>
                    <span class="text-[10px] text-amber-900 bg-white border border-amber-300 px-2 py-0.5 rounded-full font-medium">
                        Ảnh (.JPG, .PNG, .WEBP) &amp; .PDF • Tối đa 10MB/tệp
                    </span>
                </div>
                <textarea name="ghiChuBoSung" rows="2" placeholder="Ghi ngắn gọn giấy tờ bạn vừa bổ sung..."
                    class="w-full border border-amber-300 rounded-lg px-3 py-2 text-xs bg-white"></textarea>
                <div class="space-y-1.5">
                    ${[...(nhomInfo.giayToCanNop || []).map(x => x.replace(/^Thiếu\s+/i, '')), 'Giấy tờ bổ sung khác'].map((lbl, idx) => {
                        const iId = `bsSlotFile_${idx}`;
                        const nId = `bsSlotName_${idx}`;
                        const cId = `bsSlotClear_${idx}`;
                        const pId = `bsSlotPrev_${idx}`;
                        return `
                            <div class="p-2 rounded-lg border border-amber-200 bg-white space-y-2">
                                <div class="flex flex-wrap sm:flex-nowrap items-center justify-between gap-2">
                                    <div class="min-w-0 flex-1">
                                        <div class="text-[11px] font-semibold text-slate-800">${idx + 1}. ${escapeHTML(lbl)}</div>
                                        <div id="${nId}" class="text-[10px] text-slate-400 truncate">Chưa chọn tệp (.JPG, .PNG, .WEBP, .PDF)</div>
                                    </div>
                                    <div class="flex items-center gap-1.5 shrink-0">
                                        <input type="file" id="${iId}" class="hidden bs-doc-file" data-doc-label="${escapeHTML(lbl)}"
                                            accept="${ALLOWED_UPLOAD_ACCEPT}"
                                            onchange="kiemTraTepHopLeClient(this, '${nId}', '${cId}', '${pId}')">
                                        <label for="${iId}"
                                            class="cursor-pointer bg-amber-50 hover:bg-amber-100 text-amber-950 border border-amber-300 font-semibold px-2.5 py-1 rounded-lg text-[11px]">
                                            📎 Chọn tệp
                                        </label>
                                        <button type="button" id="${cId}" onclick="xoaTepSlot('${iId}', '${nId}', '${cId}', '${pId}')"
                                            class="hidden text-[11px] font-bold text-rose-600 px-1.5 py-0.5 rounded">&times;</button>
                                    </div>
                                </div>
                                <div id="${pId}" class="hidden pt-1 border-t border-amber-100"></div>
                            </div>
                        `;
                    }).join('')}
                </div>
                <div class="flex justify-end pt-1">
                    <button type="submit" class="bg-amber-600 hover:bg-amber-700 text-white font-bold px-4 py-1.5 rounded-lg text-xs">
                        Gửi bổ sung để xử lý tiếp
                    </button>
                </div>
            </form>
        ` : ''}

        <!-- Phiếu phản hồi kết quả cuối cùng -->
        ${data.phieuPhanHoi.length > 0 ? `
            <div class="bg-emerald-50 p-3.5 rounded-xl border border-emerald-300 space-y-1.5">
                <div class="font-bold text-emerald-900">✓ Kết Quả Giải Quyết Đơn</div>
                ${data.phieuPhanHoi.map(p => `
                    <div class="bg-white p-3 rounded-lg border border-emerald-200 space-y-1">
                        <div class="font-bold text-slate-950">${escapeHTML(p.ma_phieu)} — ${escapeHTML(p.tieu_de)}</div>
                        <p class="text-slate-700 leading-relaxed">${escapeHTML(p.noi_dung)}</p>
                        <div class="text-[11px] text-slate-500">Cán bộ trả kết quả: <strong>${escapeHTML(p.ten_can_bo || 'Cán bộ chuyên môn')}</strong>${p.ma_can_bo ? ` (Mã: ${escapeHTML(p.ma_can_bo)})` : ''}</div>
                    </div>
                `).join('')}
            </div>
        ` : ''}

        <!-- DẢI CỘT MỐC XỬ LÝ DỌC CHI TIẾT THEO THỜI GIAN -->
        <div class="space-y-2.5">
            <div class="flex justify-between items-center">
                <span class="font-bold text-slate-900 uppercase text-[11px]">📍 Các Cột Mốc Xử Lý Hồ Sơ (${lsList.length} mốc)</span>
                <span class="text-[10px] text-slate-500">Tự động cập nhật thêm mỗi khi có bước mới</span>
            </div>
            <div class="relative pl-6 space-y-3 before:content-[''] before:absolute before:left-[11px] before:top-2 before:bottom-2 before:w-0.5 before:bg-slate-200">
                ${lsList.map((ls, idx) => {
                    const st = ls.trang_thai || '';
                    const isWarn = st.includes('bổ sung');
                    const isErr = st.includes('Từ chối') || st.includes('ROLLBACK');
                    const isOk = st.includes('hoàn thành');
                    const dotClass = isOk
                        ? 'bg-emerald-600 text-white'
                        : (isWarn ? 'bg-amber-500 text-slate-950' : (isErr ? 'bg-rose-600 text-white' : 'bg-sky-600 text-white'));
                    const timeText = ls.ngay_va_gio ? new Date(ls.ngay_va_gio).toLocaleString('vi-VN', { hour: '2-digit', minute: '2-digit', day: '2-digit', month: '2-digit', year: 'numeric' }) : '';
                    return `
                        <div class="relative bg-white border border-slate-200 rounded-xl p-3 shadow-2xs space-y-1">
                            <span class="absolute -left-6 top-3 w-5 h-5 rounded-full text-[10px] font-bold flex items-center justify-center ring-2 ring-white ${dotClass}">
                                ${idx + 1}
                            </span>
                            <div class="flex flex-wrap justify-between items-start gap-2">
                                <div class="font-bold text-slate-950">Mốc ${idx + 1}: ${escapeHTML(st)}</div>
                                <span class="text-[10px] font-medium text-slate-500 bg-slate-100 px-2 py-0.5 rounded shrink-0">🕐 ${escapeHTML(timeText)}</span>
                            </div>
                            ${ls.ma_can_bo ? `
                                <div class="text-[11px] text-sky-900 bg-sky-50 border border-sky-200 rounded px-2 py-1 inline-block">
                                    👤 Cán bộ: <strong>${escapeHTML(ls.ten_can_bo || ls.ma_can_bo)}</strong> • Mã: <strong class="font-mono">${escapeHTML(ls.ma_can_bo)}</strong>${ls.chuc_vu ? ` (${escapeHTML(ls.chuc_vu)})` : ''}
                                </div>
                            ` : ''}
                            <p class="text-slate-700 leading-relaxed">${escapeHTML(ls.noi_dung_xu_ly || '')}</p>
                        </div>
                    `;
                }).join('') || '<p class="text-slate-400">Chưa có cột mốc nào được ghi nhận.</p>'}
            </div>
        </div>
    `;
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

