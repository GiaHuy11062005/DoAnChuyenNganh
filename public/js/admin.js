let adminBVList = [];
let adminBenhList = [];
let adminLuatList = [];
let adminTaiKhoanTNList = [];
let adminDonRollbackList = [];
let adminAIStatsData = null;
let adminAIFilter = 'ALL';
let adminAIChartInstance = null;
let adminPendingEnrichTraCuuId = null;

function badgeTrangThaiAdmin(st) {
    const t = st || 'Chờ tiếp nhận';
    if (t === 'Đã hoàn thành' || t === 'Đã giải quyết') return `<span class="px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-100 text-emerald-800">${escapeHTML(t)}</span>`;
    if (t === 'Từ chối tiếp nhận') return `<span class="px-2 py-0.5 rounded-full text-[10px] font-bold bg-rose-100 text-rose-800">${escapeHTML(t)}</span>`;
    if (t === 'Yêu cầu bổ sung hồ sơ') return `<span class="px-2 py-0.5 rounded-full text-[10px] font-bold bg-amber-100 text-amber-900">${escapeHTML(t)}</span>`;
    if (t === 'Đang xử lý') return `<span class="px-2 py-0.5 rounded-full text-[10px] font-bold bg-sky-100 text-sky-800">${escapeHTML(t)}</span>`;
    return `<span class="px-2 py-0.5 rounded-full text-[10px] font-bold bg-slate-100 text-slate-700">${escapeHTML(t)}</span>`;
}

function nhanLoaiYDinhAdmin(code) {
    const map = {
        GIAI_PHAP_3_AI: '🚨 Giải pháp 3 — Thiếu dữ liệu nặng (<65%)',
        DISEASE_DB: 'Bệnh trong CSDL',
        DISEASE_AI_NGAM: 'Bệnh ngoài CSDL (AI suy luận)',
        POLICY_QA_LUAT_CUNG: 'Hỏi quy định (Luật chuẩn)',
        POLICY_QA_AI: 'Hỏi quy định mở (Gemini AI)',
        TRA_CUU_BENH_VIEN: 'Tra cứu theo Bệnh viện',
        TRA_CUU_KHU_VUC: 'Tra cứu theo Quận/Huyện',
        FILTERED: 'Lọc ngoài phạm vi / Chưa khớp'
    };
    return map[code] || code || 'Khác';
}

function badgeChinhXacAIAdmin(pct, thieu, daBoSung, nguon) {
    const score = Number(pct) || 0;
    let cls = 'bg-emerald-100 text-emerald-900 border-emerald-300';
    if (score < 65) cls = 'bg-rose-100 text-rose-900 border-rose-300';
    else if (score < 85 || (thieu && !daBoSung)) cls = 'bg-amber-100 text-amber-950 border-amber-300';
    const srcTag = nguon === 'GEMINI_AI'
        ? '<span class="px-1.5 py-0.5 rounded bg-indigo-50 text-indigo-800 border border-indigo-200 text-[10px] font-semibold">✨ Gemini AI</span>'
        : '<span class="px-1.5 py-0.5 rounded bg-slate-100 text-slate-700 border border-slate-200 text-[10px] font-medium">Hệ thống</span>';
    return `<div class="flex flex-wrap items-center gap-1"><span class="px-2 py-0.5 rounded-full text-[11px] font-extrabold border ${cls}">🎯 ${score}%</span>${srcTag}</div>`;
}

function locBangLichSuAIAdmin(filterKey) {
    adminAIFilter = filterKey || 'ALL';
    document.querySelectorAll('.admin-ai-filter-btn').forEach(btn => {
        const active = btn.dataset.filter === adminAIFilter;
        btn.className = `admin-ai-filter-btn px-3 py-1 rounded-full text-[11px] font-bold border transition-colors ${
            active ? 'bg-slate-900 text-white border-slate-900' : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-100'
        }`;
    });
    renderBangLichSuAIAdmin();
}

function renderAdminThongKeAINguCanh() {
    const tq = adminAIStatsData?.tongQuan || {};
    const setTxt = (id, v) => { const el = document.getElementById(id); if (el) el.innerText = v; };
    setTxt('adminAI_tongLuot', `${tq.tongLuotTraCuu || 0}`);
    setTxt('adminAI_tyLeTB', `${tq.tyLeChinhXacTrungBinh || 0}%`);
    setTxt('adminAI_datChuan', `${tq.tyLeDatChuan80 || 0}% (${tq.soChinhXacCao || 0} lượt ≥85%)`);
    setTxt('adminAI_thieuDL', `${tq.soThieuDuLieuNang || 0} thiếu nặng (<65%) • ${tq.soThieuChuaBoSung || 0} tổng thiếu`);
    setTxt('adminAI_daBoSungSub', `Đã bổ sung: ${tq.soDaBoSung || 0} • Gemini AI chấm: ${tq.soChamBoiGemini || 0}`);

    // Vẽ biểu đồ Chart.js phân bổ tỷ lệ % chính xác AI theo nhóm ngữ cảnh
    const canvas = document.getElementById('chartAdminAINguCanh');
    if (canvas && typeof Chart !== 'undefined') {
        const groups = Array.isArray(adminAIStatsData?.theoLoaiYDinh) ? adminAIStatsData.theoLoaiYDinh : [];
        if (adminAIChartInstance) {
            adminAIChartInstance.destroy();
            adminAIChartInstance = null;
        }
        const labels = groups.length > 0
            ? groups.map(g => nhanLoaiYDinhAdmin(g.loai_y_dinh))
            : ['Chưa có dữ liệu tra cứu'];
        const avgData = groups.length > 0 ? groups.map(g => Number(g.ty_le_tb) || 0) : [0];
        const countData = groups.length > 0 ? groups.map(g => Number(g.so_luot) || 0) : [0];
        adminAIChartInstance = new Chart(canvas.getContext('2d'), {
            type: 'bar',
            data: {
                labels,
                datasets: [
                    {
                        label: 'Tỷ lệ chính xác ngữ cảnh TB (%)',
                        data: avgData,
                        backgroundColor: avgData.map(v => v >= 85 ? 'rgba(16, 185, 129, 0.78)' : (v >= 65 ? 'rgba(245, 158, 11, 0.78)' : 'rgba(244, 63, 94, 0.78)')),
                        borderRadius: 6,
                        yAxisID: 'y'
                    },
                    {
                        label: 'Số lượt tra cứu',
                        data: countData,
                        type: 'line',
                        borderColor: '#0284c7',
                        backgroundColor: 'rgba(2, 132, 199, 0.15)',
                        tension: 0.25,
                        yAxisID: 'y1'
                    }
                ]
            },
            options: {
                responsive: true,
                maintainAspectRatio: false,
                scales: {
                    y: { beginAtZero: true, max: 100, title: { display: true, text: '% Chính xác' } },
                    y1: { beginAtZero: true, position: 'right', grid: { drawOnChartArea: false }, ticks: { precision: 0 }, title: { display: true, text: 'Lượt' } }
                },
                plugins: { legend: { position: 'bottom', labels: { boxWidth: 12, font: { size: 11 } } } }
            }
        });
    }

    renderBangLichSuAIAdmin();
}

function renderBangLichSuAIAdmin() {
    const tbody = document.getElementById('adminTableLichSuAI');
    if (!tbody) return;
    const allRows = Array.isArray(adminAIStatsData?.lichSuChiTiet) ? adminAIStatsData.lichSuChiTiet : [];
    const filtered = allRows.filter(r => {
        if (adminAIFilter === 'THIEU_NANG') return (Number(r.do_chinh_xac_ngu_canh) < 65 || r.loai_y_dinh === 'GIAI_PHAP_3_AI') && !Boolean(r.da_bo_sung);
        if (adminAIFilter === 'THIEU') return Boolean(r.thieu_du_lieu) && !Boolean(r.da_bo_sung);
        if (adminAIFilter === 'CAO') return Number(r.do_chinh_xac_ngu_canh) >= 85;
        if (adminAIFilter === 'DA_BO_SUNG') return Boolean(r.da_bo_sung);
        return true;
    });

    tbody.innerHTML = filtered.map(r => {
        const tg = r.thoi_gian_tra_cuu
            ? new Date(r.thoi_gian_tra_cuu).toLocaleString('vi-VN', { hour: '2-digit', minute: '2-digit', day: '2-digit', month: '2-digit' })
            : '';
        const isThieuNang = (Number(r.do_chinh_xac_ngu_canh) < 65 || r.loai_y_dinh === 'GIAI_PHAP_3_AI') && !Boolean(r.da_bo_sung);
        const statusHtml = r.da_bo_sung
            ? '<span class="px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-100 text-emerald-900 border border-emerald-300">✓ Đã bổ sung CSDL</span>'
            : (isThieuNang
                ? `<div class="space-y-1">
                        <span class="px-2 py-0.5 rounded-full text-[10px] font-bold bg-rose-100 text-rose-900 border border-rose-300">🚨 Thiếu dữ liệu nặng (&lt;65% • Giải pháp 3 AI)</span>
                        ${r.goi_y_bo_sung ? `<div class="text-[10px] text-rose-900 leading-snug">${escapeHTML(r.goi_y_bo_sung)}</div>` : ''}
                   </div>`
                : (r.thieu_du_lieu
                    ? `<div class="space-y-1">
                            <span class="px-2 py-0.5 rounded-full text-[10px] font-bold bg-amber-100 text-amber-950 border border-amber-300">⚠️ Thiếu: ${r.loai_du_lieu_thieu === 'VAN_BAN_LUAT' ? 'Văn bản Luật' : 'Danh mục Bệnh'}</span>
                            ${r.goi_y_bo_sung ? `<div class="text-[10px] text-amber-900 leading-snug">${escapeHTML(r.goi_y_bo_sung)}</div>` : ''}
                       </div>`
                    : '<span class="px-2 py-0.5 rounded-full text-[10px] font-bold bg-slate-100 text-slate-700 border border-slate-200">✓ Dữ liệu đầy đủ</span>'));
        return `
            <tr class="border-b hover:bg-indigo-50/30 align-top">
                <td class="p-2.5 border whitespace-nowrap text-[11px]">
                    <div class="font-bold text-indigo-900">#TC${r.ma_tra_cuu}</div>
                    <div class="text-slate-500">${escapeHTML(tg)}</div>
                </td>
                <td class="p-2.5 border max-w-[230px]">
                    <div class="font-bold text-slate-950">${escapeHTML(r.cau_hoi_tra_cuu)}</div>
                    <div class="text-[10px] text-slate-500 mt-0.5">
                        ${escapeHTML(r.ho_ten_nguoi_tra_cuu || 'Khách')} ${r.ma_dinh_danh ? `(${escapeHTML(r.ma_dinh_danh)})` : ''}
                    </div>
                </td>
                <td class="p-2.5 border max-w-[230px]">
                    <div class="font-semibold text-sky-900 text-[11px]">${escapeHTML(nhanLoaiYDinhAdmin(r.loai_y_dinh))}</div>
                    <div class="text-[11px] text-slate-800 mt-0.5">${escapeHTML(r.ket_qua_tom_tat || '')}</div>
                    <div class="text-[10px] text-slate-500 mt-0.5">${escapeHTML(r.doi_tuong_tra_cuu || '')}</div>
                </td>
                <td class="p-2.5 border max-w-[230px] space-y-1">
                    ${badgeChinhXacAIAdmin(r.do_chinh_xac_ngu_canh, r.thieu_du_lieu, r.da_bo_sung, r.nguon_danh_gia)}
                    <div class="text-[10px] text-slate-600 leading-snug">${escapeHTML(r.ly_do_phan_tich_ai || '')}</div>
                </td>
                <td class="p-2.5 border max-w-[200px]">
                    ${statusHtml}
                </td>
                <td class="p-2.5 border whitespace-nowrap space-y-1">
                    <div class="flex flex-wrap gap-1">
                        <button type="button" onclick="moBoSungBenhTuLichSu(${r.ma_tra_cuu})"
                            class="bg-emerald-600 hover:bg-emerald-700 text-white font-bold px-2 py-1 rounded-lg text-[10px]">
                            + Bổ sung Bệnh
                        </button>
                        <button type="button" onclick="moBoSungLuatTuLichSu(${r.ma_tra_cuu})"
                            class="bg-sky-600 hover:bg-sky-700 text-white font-bold px-2 py-1 rounded-lg text-[10px]">
                            + Bổ sung Luật
                        </button>
                    </div>
                    <div class="flex flex-wrap gap-1">
                        <button type="button" onclick="phanTichLaiAILichSu(${r.ma_tra_cuu}, this)"
                            class="bg-indigo-100 hover:bg-indigo-200 text-indigo-900 border border-indigo-300 font-bold px-2 py-1 rounded-lg text-[10px]">
                            ✨ AI chấm lại
                        </button>
                        ${(r.thieu_du_lieu && !r.da_bo_sung) ? `
                            <button type="button" onclick="danhDauDaBoSungLichSu(${r.ma_tra_cuu})"
                                class="bg-slate-100 hover:bg-slate-200 text-slate-800 border border-slate-300 font-semibold px-2 py-1 rounded-lg text-[10px]">
                                ✓ Xong
                            </button>
                        ` : ''}
                    </div>
                </td>
            </tr>
        `;
    }).join('') || '<tr><td colspan="6" class="p-4 text-center text-slate-400">Chưa có bản ghi lịch sử tra cứu nào khớp bộ lọc.</td></tr>';
}

function moBoSungBenhTuLichSu(maTraCuu) {
    const row = (adminAIStatsData?.lichSuChiTiet || []).find(x => Number(x.ma_tra_cuu) === Number(maTraCuu));
    if (!row) return;
    adminPendingEnrichTraCuuId = maTraCuu;
    document.getElementById('formAdminBenh').reset();
    document.getElementById('titleModalBenh').innerText = `➕ Bổ Sung Danh Mục Bệnh Từ Tra Cứu #TC${maTraCuu}`;
    const nextNum = (adminBenhList.length || 10) + 1;
    document.getElementById('b_ma').value = `B${String(nextNum).padStart(2, '0')}`;
    document.getElementById('b_ten').value = (row.cau_hoi_tra_cuu || '').slice(0, 120);
    document.getElementById('b_chitra').value = 'true';
    document.getElementById('b_chiphi').value = 3500000;
    document.getElementById('b_luat').value = row.dieu_luat_ap_dung || 'Điều 21 & 22 Luật BHYT';
    document.getElementById('b_lydo').value = row.goi_y_bo_sung || row.ket_qua_tom_tat || 'Bổ sung từ phân tích AI ngữ cảnh để chuẩn hóa tra cứu BHYT.';
    document.getElementById('b_phauthuat').checked = /mổ|phẫu thuật|phau thuat/i.test(row.cau_hoi_tra_cuu || '');
    document.getElementById('b_hiemngheo').checked = /ung thư|chạy thận|hiếm|hiểm nghèo/i.test(row.cau_hoi_tra_cuu || '');
    openModal('modalAdminBenh');
}

function moBoSungLuatTuLichSu(maTraCuu) {
    const row = (adminAIStatsData?.lichSuChiTiet || []).find(x => Number(x.ma_tra_cuu) === Number(maTraCuu));
    if (!row) return;
    adminPendingEnrichTraCuuId = maTraCuu;
    document.getElementById('formAdminLuat').reset();
    document.getElementById('titleModalLuat').innerText = `➕ Bổ Sung Văn Bản Luật Từ Tra Cứu #TC${maTraCuu}`;
    document.getElementById('l_ma').value = `LUAT_BS_${maTraCuu}`;
    document.getElementById('l_dieu').value = row.dieu_luat_ap_dung || `Quy định bổ sung về: ${(row.cau_hoi_tra_cuu || '').slice(0, 80)}`;
    document.getElementById('l_trang').value = 25;
    document.getElementById('l_tukhoa').value = (row.cau_hoi_tra_cuu || '').slice(0, 120);
    document.getElementById('l_noidung').value = row.ket_qua_tom_tat || row.goi_y_bo_sung || '';
    openModal('modalAdminLuat');
}

async function danhDauDaBoSungLichSu(maTraCuu) {
    const res = await fetch(`/api/admin/lich-su-tra-cuu/${encodeURIComponent(maTraCuu)}/danh-dau-bo-sung`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ daBoSung: true })
    });
    const data = await res.json();
    if (!data.success) return alert('Lỗi cập nhật: ' + (data.error || ''));
    loadAdminData();
}

async function phanTichLaiAILichSu(maTraCuu, btnEl) {
    if (btnEl) {
        btnEl.disabled = true;
        btnEl.innerText = '⏳ Đang chấm...';
    }
    try {
        const res = await fetch(`/api/admin/lich-su-tra-cuu/${encodeURIComponent(maTraCuu)}/phan-tich-lai-ai`, { method: 'POST' });
        const data = await res.json();
        if (!data.success) alert('Không thể phân tích lại: ' + (data.error || ''));
        await loadAdminData();
    } catch (err) {
        alert('Lỗi kết nối AI: ' + err.message);
    } finally {
        if (btnEl) {
            btnEl.disabled = false;
            btnEl.innerText = '✨ AI chấm lại';
        }
    }
}

async function loadAdminData() {
    const [resBV, resB, resL, resTK, resRB, resAI] = await Promise.all([
        fetch('/api/admin/benh-vien'),
        fetch('/api/admin/benh'),
        fetch('/api/admin/luat'),
        fetch('/api/admin/tai-khoan-tiep-nhan'),
        fetch('/api/admin/don-thu-rollback'),
        fetch('/api/admin/thong-ke-ai-ngu-canh')
    ]);
    adminBVList = await resBV.json();
    adminBenhList = await resB.json();
    adminLuatList = await resL.json();
    adminTaiKhoanTNList = await resTK.json();
    adminDonRollbackList = await resRB.json();
    adminAIStatsData = await resAI.json();

    renderAdminThongKeAINguCanh();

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
    adminPendingEnrichTraCuuId = null;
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
    if (adminPendingEnrichTraCuuId) {
        const idMark = adminPendingEnrichTraCuuId;
        adminPendingEnrichTraCuuId = null;
        await fetch(`/api/admin/lich-su-tra-cuu/${encodeURIComponent(idMark)}/danh-dau-bo-sung`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ daBoSung: true })
        }).catch(() => {});
    }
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
    adminPendingEnrichTraCuuId = null;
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
    if (adminPendingEnrichTraCuuId) {
        const idMark = adminPendingEnrichTraCuuId;
        adminPendingEnrichTraCuuId = null;
        await fetch(`/api/admin/lich-su-tra-cuu/${encodeURIComponent(idMark)}/danh-dau-bo-sung`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ daBoSung: true })
        }).catch(() => {});
    }
    closeModal('modalAdminLuat');
    loadAdminData();
}

async function xoaLuat(id) {
    if (!confirm(`Xóa văn bản luật ${id}?`)) return;
    await fetch(`/api/admin/luat/${encodeURIComponent(id)}`, { method: 'DELETE' });
    loadAdminData();
}
