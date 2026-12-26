let adminBVList = [];
let adminBenhList = [];
let adminLuatList = [];
let adminTaiKhoanTNList = [];
let adminAllTaiKhoanList = [];
let adminDonRollbackList = [];
let adminAIStatsData = null;
let adminAIFilter = 'ALL';
let adminAIChartMode = 'PHAN_TRAM'; // 'PHAN_TRAM' | 'Y_DINH'
let adminAIChartInstance = null;
let adminPendingEnrichTraCuuId = null;
let adminAIRealtimeEnabled = true;
let adminAIRealtimeTimer = null;

function adminAuthHeaders(extra = {}) {
    return {
        ...extra,
        'X-User-Role': currentUser?.vai_tro || '',
        'X-User-Name': currentUser?.ten_dang_nhap || ''
    };
}

function capNhatNutRealtimeAdmin() {
    const btn = document.getElementById('btnAdminAIRealtime');
    if (!btn) return;
    btn.innerText = adminAIRealtimeEnabled ? '🟢 Realtime: BẬT (15s)' : '⏸️ Realtime: TẠM DỪNG';
    btn.className = adminAIRealtimeEnabled
        ? 'text-[10px] bg-emerald-100 hover:bg-emerald-200 text-emerald-900 border border-emerald-300 font-bold px-2.5 py-0.5 rounded-full transition-colors'
        : 'text-[10px] bg-slate-100 hover:bg-slate-200 text-slate-700 border border-slate-300 font-bold px-2.5 py-0.5 rounded-full transition-colors';
}

function toggleAdminAIRealtime() {
    adminAIRealtimeEnabled = !adminAIRealtimeEnabled;
    capNhatNutRealtimeAdmin();
    if (adminAIRealtimeEnabled) {
        batDauRealtimeAdminAI();
        taiNhanhThongKeAIRealtime();
    } else {
        dungRealtimeAdminAI();
    }
}

function dungRealtimeAdminAI() {
    if (adminAIRealtimeTimer) {
        clearInterval(adminAIRealtimeTimer);
        adminAIRealtimeTimer = null;
    }
}

function batDauRealtimeAdminAI() {
    dungRealtimeAdminAI();
    if (!adminAIRealtimeEnabled || currentUser?.vai_tro !== 'ADMIN') return;
    adminAIRealtimeTimer = setInterval(() => {
        const adminView = document.getElementById('view-ADMIN');
        if (currentUser?.vai_tro !== 'ADMIN' || !adminView || adminView.classList.contains('hidden')) {
            dungRealtimeAdminAI();
            return;
        }
        taiNhanhThongKeAIRealtime();
    }, 15000);
}

async function taiNhanhThongKeAIRealtime(btnEl = null) {
    if (currentUser?.vai_tro !== 'ADMIN') return;
    if (btnEl) {
        btnEl.disabled = true;
        btnEl.classList.add('animate-spin');
    }
    try {
        const resAI = await fetch('/api/admin/thong-ke-ai-ngu-canh', { headers: adminAuthHeaders() });
        if (!resAI.ok) return;
        adminAIStatsData = await resAI.json();
        renderAdminThongKeAINguCanh();
    } catch {} finally {
        if (btnEl) {
            setTimeout(() => {
                btnEl.classList.remove('animate-spin');
                btnEl.disabled = false;
            }, 350);
        }
    }
}

function moZoomBangLogAI() {
    const mainSearch = document.getElementById('adminAISearchInput')?.value || '';
    const zoomSearch = document.getElementById('adminAISearchInputZoom');
    if (zoomSearch) zoomSearch.value = mainSearch;
    renderBangLichSuAIAdmin();
    openModal('modalZoomBangLogAI');
}

function dongBoTimKiemZoomAI(val) {
    const mainSearch = document.getElementById('adminAISearchInput');
    if (mainSearch) mainSearch.value = val;
    renderBangLichSuAIAdmin();
}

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
        FILTERED: 'Không hợp lệ (Ngoài ngữ liệu)'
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

function doiCheDoBieuDoAI(mode) {
    adminAIChartMode = mode === 'Y_DINH' ? 'Y_DINH' : 'PHAN_TRAM';
    const bPct = document.getElementById('btnChartModePct');
    const bInt = document.getElementById('btnChartModeIntent');
    if (bPct) {
        bPct.className = adminAIChartMode === 'PHAN_TRAM'
            ? 'px-2 py-1 rounded-md font-bold bg-indigo-700 text-white transition-colors'
            : 'px-2 py-1 rounded-md font-semibold text-slate-700 hover:bg-slate-100 transition-colors';
    }
    if (bInt) {
        bInt.className = adminAIChartMode === 'Y_DINH'
            ? 'px-2 py-1 rounded-md font-bold bg-indigo-700 text-white transition-colors'
            : 'px-2 py-1 rounded-md font-semibold text-slate-700 hover:bg-slate-100 transition-colors';
    }
    renderAdminThongKeAINguCanh();
}

function renderAdminThongKeAINguCanh() {
    const tq = adminAIStatsData?.tongQuan || {};
    const setTxt = (id, v) => { const el = document.getElementById(id); if (el) el.innerText = v; };
    setTxt('adminAI_tongLuot', `${tq.tongLuotTraCuu || 0}`);
    setTxt('adminAI_tyLeTB', `${tq.tyLeChinhXacTrungBinh || 0}%`);
    setTxt('adminAI_datChuan', `Đạt chuẩn ≥80%: ${tq.tyLeDatChuan80 || 0}% (${tq.soChinhXacCao || 0} lượt ≥85%)`);
    setTxt('adminAI_khoCoSan', `${tq.soCauHoiCoSanKho || 0}`);
    setTxt('adminAI_khoSub', `${tq.soLuatKho || 0} Luật • ${tq.soBenhKho || 0} Bệnh • ${tq.soCoSoYTeKho || 0} CSYT • ${tq.soBieuMauKho || 0} Biểu mẫu`);
    document.querySelectorAll('.kho-cnt-luat').forEach(el => { el.innerText = `(${tq.soLuatKho || 0})`; });
    document.querySelectorAll('.kho-cnt-benh').forEach(el => { el.innerText = `(${tq.soBenhKho || 0})`; });
    document.querySelectorAll('.kho-cnt-bv').forEach(el => { el.innerText = `(${tq.soCoSoYTeKho || 0})`; });
    document.querySelectorAll('.kho-cnt-bm').forEach(el => { el.innerText = `(${tq.soBieuMauKho || 0})`; });
    setTxt('adminAI_thieuDL', `${tq.soChuaCoTrongCSDL ?? tq.soThieuDuLieuNang ?? 0} câu chưa có CSDL • ${tq.soThieuDuLieuNang || 0} thiếu nặng`);
    setTxt('adminAI_daBoSungSub', `${tq.soCauHoiDuyNhat || 0} câu duy nhất (${tq.soDaCoTrongCSDL || 0} đã có DB) • ${tq.soLogTrungLap || 0} log trùng`);
    const syncTime = adminAIStatsData?.capNhatLuc
        ? new Date(adminAIStatsData.capNhatLuc).toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit', second: '2-digit' })
        : '';
    if (syncTime) setTxt('adminAI_lastSync', `• Cập nhật lúc ${syncTime}`);
    capNhatNutRealtimeAdmin();

    // Cập nhật thanh sức khỏe lưu trữ chống tràn dữ liệu
    const capMax = Number(tq.gioiHanLuuTruLog) || 2000;
    const curTotal = Number(tq.tongLuotTraCuu) || 0;
    const pctUsed = Math.min(100, Math.max(1, Math.round((curTotal / capMax) * 100)));
    setTxt('adminAI_storageBadge', `${curTotal.toLocaleString('vi-VN')} / ${capMax.toLocaleString('vi-VN')} dòng (${tq.dungLuongLogKB || 0} KB)`);
    const barEl = document.getElementById('adminAI_storageBar');
    if (barEl) {
        barEl.style.width = `${pctUsed}%`;
        barEl.className = pctUsed >= 80
            ? 'h-full bg-amber-500 rounded-full transition-all'
            : 'h-full bg-emerald-600 rounded-full transition-all';
    }
    setTxt(
        'adminAI_storageNote',
        `Đang dùng ${pctUsed}% ngưỡng an toàn (${tq.soLogTrungLap || 0} dòng hỏi lặp có thể gộp). Tự động gộp câu trùng trong 10 phút & tỉa log cũ đã xử lý khi vượt ${capMax.toLocaleString('vi-VN')} dòng.`
    );

    // Tóm tắt 4 phân nhóm % chính xác ngay dưới biểu đồ
    const buckets = Array.isArray(adminAIStatsData?.phanBoTheoMucPhanTram) ? adminAIStatsData.phanBoTheoMucPhanTram : [];
    const summaryBox = document.getElementById('adminAIBucketSummary');
    if (summaryBox && buckets.length > 0) {
        const clsMap = {
            '90_100': 'bg-emerald-50 border-emerald-200 text-emerald-950',
            '75_89': 'bg-sky-50 border-sky-200 text-sky-950',
            '65_74': 'bg-amber-50 border-amber-200 text-amber-950',
            'DUOI_65': 'bg-rose-50 border-rose-200 text-rose-950'
        };
        summaryBox.innerHTML = buckets.map(b => `
            <div class="px-2.5 py-1.5 rounded-lg border ${clsMap[b.ma] || 'bg-white border-slate-200'} flex items-center justify-between gap-2">
                <span class="font-semibold truncate">${escapeHTML(b.nhan.split('(')[0].trim())}</span>
                <span class="font-extrabold shrink-0">${b.soLuot} lượt (${b.soCauHoiDuyNhat} câu)</span>
            </div>
        `).join('');
    }

    // Vẽ biểu đồ Chart.js (mặc định: Phân loại lượng câu hỏi theo 4 mức % chính xác AI)
    const canvas = document.getElementById('chartAdminAINguCanh');
    if (canvas && typeof Chart !== 'undefined') {
        if (adminAIChartInstance) {
            adminAIChartInstance.destroy();
            adminAIChartInstance = null;
        }
        if (adminAIChartMode === 'PHAN_TRAM') {
            const labels = buckets.length > 0
                ? buckets.map(b => b.nhan.split('(')[0].trim())
                : ['90–100%', '75–89%', '65–74%', '< 65%'];
            const luotData = buckets.length > 0 ? buckets.map(b => Number(b.soLuot) || 0) : [0, 0, 0, 0];
            const uniqueData = buckets.length > 0 ? buckets.map(b => Number(b.soCauHoiDuyNhat) || 0) : [0, 0, 0, 0];
            const colors = buckets.length > 0
                ? buckets.map(b => b.mau)
                : ['rgba(16,185,129,0.85)', 'rgba(14,165,233,0.85)', 'rgba(245,158,11,0.85)', 'rgba(244,63,94,0.85)'];

            adminAIChartInstance = new Chart(canvas.getContext('2d'), {
                type: 'bar',
                data: {
                    labels,
                    datasets: [
                        {
                            label: 'Tổng lượt hỏi',
                            data: luotData,
                            backgroundColor: colors,
                            borderRadius: 6
                        },
                        {
                            label: 'Câu hỏi duy nhất',
                            data: uniqueData,
                            backgroundColor: 'rgba(30, 41, 59, 0.72)',
                            borderRadius: 6
                        }
                    ]
                },
                options: {
                    responsive: true,
                    maintainAspectRatio: false,
                    scales: {
                        y: { beginAtZero: true, ticks: { precision: 0 }, title: { display: true, text: 'Số lượng câu hỏi / lượt' } }
                    },
                    plugins: { legend: { position: 'bottom', labels: { boxWidth: 12, font: { size: 11 } } } }
                }
            });
        } else {
            const groups = Array.isArray(adminAIStatsData?.theoLoaiYDinh) ? adminAIStatsData.theoLoaiYDinh : [];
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
                            label: 'Tỷ lệ chính xác TB (%)',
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
    }

    renderBangLichSuAIAdmin();
}

function renderBangLichSuAIAdmin() {
    const tbody = document.getElementById('adminTableLichSuAI');
    if (!tbody) return;
    const isGrouped = document.getElementById('adminAIGroupToggle')?.checked !== false;
    const searchVal = normalizeClient(document.getElementById('adminAISearchInput')?.value || '');
    const userRows = Array.isArray(isGrouped ? adminAIStatsData?.lichSuGomNhom : adminAIStatsData?.lichSuChiTiet)
        ? (isGrouped ? adminAIStatsData.lichSuGomNhom : adminAIStatsData.lichSuChiTiet)
        : [];
    const kbRows = Array.isArray(adminAIStatsData?.khoCauHoiCoSan) ? adminAIStatsData.khoCauHoiCoSan : [];

    const htmlRows = [];

    const isKhoFilter = ['KHO_LUAT', 'KHO_BENH', 'KHO_BV', 'KHO_BIEU_MAU', 'KHO_CO_SAN'].includes(adminAIFilter);

    // 1. Các câu hỏi từ LOG người dùng hỏi — phân rõ: ĐÃ CÓ TRONG CSDL (chỉ đối chiếu, không cần add) vs CHƯA CÓ TRONG CSDL (chọn Thêm hoặc Không thêm)
    if (!isKhoFilter) {
        const filteredUsers = userRows.filter(r => {
            const daCoDB = Boolean(r.da_co_trong_csdl);
            const boQua = Boolean(r.admin_bo_qua);
            if (adminAIFilter === 'CHUA_CO_DB' && (daCoDB || boQua)) return false;
            if (adminAIFilter === 'DA_CO_DB' && !daCoDB) return false;
            if (adminAIFilter === 'BO_QUA' && !boQua) return false;
            if (searchVal) {
                const hay = normalizeClient(`${r.cau_hoi_tra_cuu || ''} ${r.dieu_luat_ap_dung || ''} ${r.ket_qua_tom_tat || ''} ${r.tieu_de_khop_csdl || ''}`);
                if (!hay.includes(searchVal)) return false;
            }
            return true;
        });

        filteredUsers.forEach(r => {
            const tg = r.thoi_gian_tra_cuu
                ? new Date(r.thoi_gian_tra_cuu).toLocaleString('vi-VN', { hour: '2-digit', minute: '2-digit', day: '2-digit', month: '2-digit' })
                : '';
            const repeatCount = Number(r.so_luot_hoi) || 1;
            const daCoDB = Boolean(r.da_co_trong_csdl);
            const boQua = Boolean(r.admin_bo_qua);
            const isKhongHopLe = r.loai_y_dinh === 'FILTERED'
                || /lọc ngoài phạm vi|không phù hợp|không liên quan đến bệnh lý|ngoài phạm vi y tế/i.test(`${r.dieu_luat_ap_dung || ''} ${r.ket_qua_tom_tat || ''}`);
            const isThieuNang = !isKhongHopLe && (Number(r.do_chinh_xac_ngu_canh) < 65 || r.loai_y_dinh === 'GIAI_PHAP_3_AI');

            const statusHtml = isKhongHopLe
                ? `<div class="space-y-0.5">
                        <span class="px-2 py-0.5 rounded-full text-[10px] font-bold bg-rose-100 text-rose-900 border border-rose-300">🚫 Không hợp lệ</span>
                        <div class="text-[10px] text-slate-600 line-clamp-1">Ngoài ngữ liệu Y tế / BHYT</div>
                   </div>`
                : (daCoDB
                    ? `<div class="space-y-0.5">
                            <span class="px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-100 text-emerald-900 border border-emerald-300">✓ Đã có trong CSDL</span>
                            <div class="text-[10px] text-emerald-900 line-clamp-1">${escapeHTML(r.ma_khop_csdl || '')}${r.tieu_de_khop_csdl ? ` • ${escapeHTML(r.tieu_de_khop_csdl)}` : ''}</div>
                       </div>`
                    : (boQua
                        ? `<span class="px-2 py-0.5 rounded-full text-[10px] font-bold bg-slate-200 text-slate-700 border border-slate-300">⊘ Không thêm (Đã bỏ qua)</span>`
                        : `<div class="space-y-0.5">
                                <span class="px-2 py-0.5 rounded-full text-[10px] font-bold ${isThieuNang ? 'bg-rose-100 text-rose-900 border border-rose-300' : 'bg-amber-100 text-amber-950 border border-amber-300'}">
                                    ${isThieuNang ? '🚨 Chưa có CSDL (<65%)' : '⚠️ Chưa có trong CSDL'}
                                </span>
                                <div class="text-[10px] text-slate-600 line-clamp-1">Chọn thêm vào CSDL hoặc bỏ qua</div>
                           </div>`));

            const actionHtml = daCoDB
                ? `
                    <div class="flex flex-wrap justify-end gap-1">
                        <button type="button" onclick="moDoiChieuLogVoiCSDL(${r.ma_tra_cuu})"
                            class="bg-emerald-700 hover:bg-emerald-800 text-white font-bold px-2.5 py-1 rounded-lg text-[10px]">
                            🔍 Đối chiếu CSDL
                        </button>
                        <button type="button" onclick="phanTichLaiAILichSu(${r.ma_tra_cuu}, this)"
                            class="bg-indigo-50 hover:bg-indigo-100 text-indigo-900 border border-indigo-200 font-bold px-2 py-1 rounded-lg text-[10px]">
                            ✨ Chấm lại
                        </button>
                    </div>
                `
                : (boQua
                    ? `
                        <div class="flex flex-wrap justify-end gap-1">
                            <button type="button" onclick="boQuaCauHoiLogAdmin(${r.ma_tra_cuu}, false)"
                                class="bg-slate-100 hover:bg-slate-200 text-slate-800 border border-slate-300 font-bold px-2.5 py-1 rounded-lg text-[10px]">
                                ↩️ Xét lại
                            </button>
                        </div>
                    `
                    : `
                        <div class="flex flex-wrap justify-end gap-1">
                            <button type="button" onclick="moPopupThemCauHoiAI(${r.ma_tra_cuu})"
                                class="bg-indigo-700 hover:bg-indigo-800 text-white font-bold px-2.5 py-1 rounded-lg text-[10px]">
                                ➕ Thêm vào CSDL
                            </button>
                            <button type="button" onclick="moBoSungBenhTuLichSu(${r.ma_tra_cuu})"
                                class="bg-emerald-600 hover:bg-emerald-700 text-white font-bold px-2 py-1 rounded-lg text-[10px]">
                                + Bệnh
                            </button>
                        </div>
                        <div class="flex flex-wrap justify-end gap-1">
                            <button type="button" onclick="boQuaCauHoiLogAdmin(${r.ma_tra_cuu}, true)"
                                class="bg-white hover:bg-rose-50 text-rose-700 border border-rose-300 font-bold px-2 py-1 rounded-lg text-[10px]">
                                ✕ Không thêm
                            </button>
                            <button type="button" onclick="phanTichLaiAILichSu(${r.ma_tra_cuu}, this)"
                                class="bg-indigo-50 hover:bg-indigo-100 text-indigo-900 border border-indigo-200 font-bold px-2 py-1 rounded-lg text-[10px]">
                                ✨ Chấm lại
                            </button>
                        </div>
                    `);

            htmlRows.push(`
                <tr class="border-b hover:bg-indigo-50/35 align-top">
                    <td class="p-2.5 max-w-[270px]">
                        <div class="flex flex-wrap items-center gap-1 mb-0.5">
                            <span class="px-1.5 py-0.5 rounded bg-sky-100 text-sky-900 font-bold text-[10px]">💬 Log người dùng</span>
                            ${repeatCount > 1 ? `<span class="px-1.5 py-0.5 rounded bg-amber-100 text-amber-950 border border-amber-300 font-extrabold text-[10px]">×${repeatCount} lượt</span>` : ''}
                            <span class="text-[10px] text-slate-400">#TC${r.ma_tra_cuu} • ${escapeHTML(tg)}</span>
                        </div>
                        <div class="font-bold text-slate-950 leading-snug">${escapeHTML(r.cau_hoi_tra_cuu)}</div>
                        <div class="text-[10px] text-slate-600 mt-0.5 line-clamp-2">${escapeHTML(r.ket_qua_tom_tat || r.dieu_luat_ap_dung || '')}</div>
                    </td>
                    <td class="p-2.5 whitespace-nowrap">
                        ${badgeChinhXacAIAdmin(r.do_chinh_xac_ngu_canh, r.thieu_du_lieu, r.da_bo_sung, r.nguon_danh_gia)}
                        <div class="text-[10px] text-slate-500 mt-1 max-w-[140px] truncate" title="${escapeHTML(r.dieu_luat_ap_dung || '')}">${escapeHTML(r.dieu_luat_ap_dung || '')}</div>
                    </td>
                    <td class="p-2.5 max-w-[175px]">
                        ${statusHtml}
                    </td>
                    <td class="p-2.5 text-right whitespace-nowrap space-y-1">
                        ${actionHtml}
                    </td>
                </tr>
            `);
        });
    }

    // 2. Các Kho Dữ Liệu PostgreSQL đã phân tách rõ từng bảng thật (VAN_BAN_LUAT_BHYT / DANH_MUC_BENH_BHYT / CO_SO_Y_TE / BIEU_MAU_THU_TUC)
    if (isKhoFilter) {
        const khoTypeMap = {
            KHO_LUAT: 'VAN_BAN_LUAT',
            KHO_BENH: 'DANH_MUC_BENH',
            KHO_BV: 'CO_SO_Y_TE',
            KHO_BIEU_MAU: 'BIEU_MAU'
        };
        const targetLoai = khoTypeMap[adminAIFilter] || null;
        const filteredKB = kbRows.filter(k => {
            if (targetLoai && k.loaiKho !== targetLoai) return false;
            if (!searchVal) return true;
            const hay = normalizeClient(`${k.tieuDe || ''} ${k.tuKhoa || ''} ${k.tomTat || ''} ${k.ma || ''} ${k.bangPG || ''}`);
            return hay.includes(searchVal);
        });

        filteredKB.forEach(k => {
            const isLaw = k.loaiKho === 'VAN_BAN_LUAT';
            const isBenh = k.loaiKho === 'DANH_MUC_BENH';
            const isBV = k.loaiKho === 'CO_SO_Y_TE';
            const idxLaw = isLaw ? adminLuatList.findIndex(l => l.ma_dieu_luat === k.ma) : -1;
            const idxBenh = isBenh ? adminBenhList.findIndex(b => b.ma_benh === k.ma) : -1;
            const idxBV = isBV ? adminBVList.findIndex(v => v.ma_bv === k.ma) : -1;

            let badgeLabel = `📄 PostgreSQL: ${k.bangPG || 'BIEU_MAU_THU_TUC'}`;
            let badgeCls = 'bg-slate-100 text-slate-900';
            if (isLaw) {
                badgeLabel = k.adminThem ? '⚖️ PG: VAN_BAN_LUAT_BHYT (Admin thêm)' : '⚖️ PG: VAN_BAN_LUAT_BHYT';
                badgeCls = 'bg-emerald-100 text-emerald-900';
            } else if (isBenh) {
                badgeLabel = '🩺 PG: DANH_MUC_BENH_BHYT';
                badgeCls = 'bg-sky-100 text-sky-900';
            } else if (isBV) {
                badgeLabel = '🏥 PG: CO_SO_Y_TE';
                badgeCls = 'bg-indigo-100 text-indigo-900';
            }

            let editBtn = '<span class="text-[10px] text-slate-400">Chỉ xem</span>';
            if (isLaw && idxLaw >= 0) {
                editBtn = `<button type="button" onclick="closeModal('modalZoomBangLogAI'); suaLuat(${idxLaw})" class="bg-amber-500 hover:bg-amber-600 text-white font-bold px-2.5 py-1 rounded-lg text-[10px]">✏️ Sửa luật</button>`;
            } else if (isBenh && idxBenh >= 0) {
                editBtn = `<button type="button" onclick="closeModal('modalZoomBangLogAI'); suaBenh(${idxBenh})" class="bg-amber-500 hover:bg-amber-600 text-white font-bold px-2.5 py-1 rounded-lg text-[10px]">✏️ Sửa bệnh</button>`;
            } else if (isBV && idxBV >= 0) {
                editBtn = `<button type="button" onclick="closeModal('modalZoomBangLogAI'); suaBV(${idxBV})" class="bg-amber-500 hover:bg-amber-600 text-white font-bold px-2.5 py-1 rounded-lg text-[10px]">✏️ Sửa CSYT</button>`;
            }

            htmlRows.push(`
                <tr class="border-b bg-emerald-50/20 hover:bg-emerald-50/50 align-top">
                    <td class="p-2.5 max-w-[280px]">
                        <div class="flex flex-wrap items-center gap-1 mb-0.5">
                            <span class="px-1.5 py-0.5 rounded font-bold text-[10px] ${badgeCls}">${escapeHTML(badgeLabel)}</span>
                            <span class="text-[10px] text-slate-500 font-mono">${escapeHTML(k.ma)}</span>
                        </div>
                        <div class="font-bold text-slate-950 leading-snug">${escapeHTML(k.tieuDe)}</div>
                        ${k.tuKhoa ? `<div class="text-[10px] text-slate-600 mt-0.5 line-clamp-1">${escapeHTML(k.tuKhoa)}</div>` : ''}
                        ${k.tomTat ? `<div class="text-[10px] text-slate-500 mt-0.5 line-clamp-2">${escapeHTML(k.tomTat)}</div>` : ''}
                    </td>
                    <td class="p-2.5 whitespace-nowrap">
                        <span class="px-2 py-0.5 rounded-full text-[11px] font-extrabold border bg-emerald-100 text-emerald-900 border-emerald-300">🎯 Khớp PG Tầng 1</span>
                    </td>
                    <td class="p-2.5 max-w-[175px]">
                        <span class="px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-100 text-emerald-900 border border-emerald-300">✓ Lưu trong PostgreSQL</span>
                    </td>
                    <td class="p-2.5 text-right whitespace-nowrap">
                        ${editBtn}
                    </td>
                </tr>
            `);
        });
    }

    const finalRowsHtml = htmlRows.join('') || '<tr><td colspan="4" class="p-4 text-center text-slate-400">Không có câu hỏi / chính sách nào khớp bộ lọc hiện tại.</td></tr>';
    tbody.innerHTML = finalRowsHtml;
    const zoomBody = document.getElementById('adminTableLichSuAIZoom');
    if (zoomBody) zoomBody.innerHTML = finalRowsHtml;
}

let adminLastAIBienTheData = null;

function moPopupThemCauHoiAI(maTraCuu = null) {
    document.getElementById('formAdminThemCauHoiAI')?.reset();
    adminLastAIBienTheData = null;
    const box = document.getElementById('qaAISuggestionsBox');
    if (box) {
        box.classList.add('hidden');
        box.innerHTML = '';
    }
    const qaIdEl = document.getElementById('qa_ma_tra_cuu');
    const qaQEl = document.getElementById('qa_cau_hoi');
    const qaKwEl = document.getElementById('qa_tu_khoa');
    const qaDkEl = document.getElementById('qa_dieu_khoan');
    const qaTrEl = document.getElementById('qa_so_trang');
    const qaNdEl = document.getElementById('qa_noi_dung');
    const titleEl = document.getElementById('titleModalThemCauHoiAI');

    if (maTraCuu) {
        const allUser = [...(adminAIStatsData?.lichSuGomNhom || []), ...(adminAIStatsData?.lichSuChiTiet || [])];
        const row = allUser.find(x => Number(x.ma_tra_cuu) === Number(maTraCuu));
        if (titleEl) titleEl.innerText = `➕ Bổ Sung Câu Hỏi #TC${maTraCuu} Vào Kho AI`;
        if (qaIdEl) qaIdEl.value = maTraCuu;
        if (qaQEl) qaQEl.value = row?.cau_hoi_tra_cuu || '';
        if (qaKwEl) qaKwEl.value = row?.cau_hoi_tra_cuu || '';
        if (qaDkEl) qaDkEl.value = (row?.dieu_luat_ap_dung || 'Luật BHYT (40/VBHN-VPQH)').slice(0, 100);
        if (qaTrEl) qaTrEl.value = 14;
        if (qaNdEl) qaNdEl.value = row?.ket_qua_tom_tat || '';
        openModal('modalAdminThemCauHoiAI');
        // Tự động gọi AI phân tích biến thể đa khu vực & câu hỏi rẽ nhánh ngay khi Admin chọn vào 1 log!
        if (row?.cau_hoi_tra_cuu) {
            goiYBienTheVaReNhanhAI();
        }
        return;
    } else {
        if (titleEl) titleEl.innerText = '➕ Thêm Câu Hỏi & Chính Sách Chuẩn Cho AI';
        if (qaIdEl) qaIdEl.value = '';
        if (qaTrEl) qaTrEl.value = 14;
    }
    openModal('modalAdminThemCauHoiAI');
}

async function goiYBienTheVaReNhanhAI() {
    const cauHoi = document.getElementById('qa_cau_hoi')?.value.trim() || '';
    const dieuLuat = document.getElementById('qa_dieu_khoan')?.value.trim() || '';
    const ketQua = document.getElementById('qa_noi_dung')?.value.trim() || '';
    const box = document.getElementById('qaAISuggestionsBox');
    const btn = document.getElementById('btnAdminAIGoiYBienThe');
    if (!cauHoi) {
        return alert('Vui lòng nhập câu hỏi gốc trước để AI đề xuất biến thể đa khu vực & câu hỏi rẽ nhánh.');
    }

    if (btn) {
        btn.disabled = true;
        btn.innerText = '⏳ AI đang phân tích biến thể & nhánh...';
    }
    if (box) {
        box.classList.remove('hidden');
        box.innerHTML = '<div class="text-indigo-900 font-semibold animate-pulse">✨ AI đang mở rộng ngữ cảnh sang các khu vực khác và đề xuất các câu hỏi rẽ nhánh liên quan...</div>';
    }

    try {
        const res = await fetch('/api/admin/goi-y-bien-the-cau-hoi-ai', {
            method: 'POST',
            headers: adminAuthHeaders({ 'Content-Type': 'application/json' }),
            body: JSON.stringify({ cauHoi, dieuLuat, ketQua })
        });
        const data = await res.json();
        if (!res.ok || !data.success || !data.deXuat) {
            if (box) box.innerHTML = `<div class="text-rose-700 font-semibold">⚠️ ${escapeHTML(data.error || 'Không thể tạo đề xuất AI lúc này.')}</div>`;
            return;
        }
        adminLastAIBienTheData = data.deXuat;
        renderKhungDeXuatBienTheAI(data.deXuat);
    } catch (err) {
        if (box) box.innerHTML = `<div class="text-rose-700 font-semibold">⚠️ Lỗi kết nối AI: ${escapeHTML(err.message)}</div>`;
    } finally {
        if (btn) {
            btn.disabled = false;
            btn.innerText = '✨ AI Đề xuất biến thể đa khu vực & câu hỏi rẽ nhánh';
        }
    }
}

function renderKhungDeXuatBienTheAI(dx) {
    const box = document.getElementById('qaAISuggestionsBox');
    if (!box || !dx) return;
    const kws = Array.isArray(dx.tuKhoaMoRong) ? dx.tuKhoaMoRong : [];
    const variants = Array.isArray(dx.bienTheKhuVucVaCachHoi) ? dx.bienTheKhuVucVaCachHoi : [];
    const branches = Array.isArray(dx.cauHoiReNhanh) ? dx.cauHoiReNhanh : [];

    box.classList.remove('hidden');
    box.innerHTML = `
        <div class="flex flex-wrap items-center justify-between gap-2 border-b border-indigo-200 pb-2">
            <div class="font-extrabold text-indigo-950 text-xs">
                ✨ AI Đề Xuất Mở Rộng Đa Khu Vực &amp; Câu Hỏi Rẽ Nhánh
                <span class="ml-1 px-1.5 py-0.5 rounded bg-white border border-indigo-200 text-[10px] font-semibold text-indigo-800">${dx.nguon === 'GEMINI_AI' ? 'Gemini AI' : 'Chuẩn hóa BHYT'}</span>
            </div>
            <button type="button" onclick="apDungDeXuatChuanHoaAI()"
                class="bg-indigo-700 hover:bg-indigo-800 text-white font-bold px-2.5 py-1 rounded-lg text-[10px] shadow-2xs">
                ✓ Áp dụng bản chuẩn hóa đa khu vực vào form
            </button>
        </div>

        <div class="p-2.5 rounded-lg bg-white border border-indigo-200 space-y-1">
            <div class="text-[10px] font-bold uppercase text-indigo-900">1. Câu hỏi chuẩn hóa (áp dụng cho mọi quận/tỉnh, không bó hẹp 1 quận):</div>
            <div class="font-bold text-slate-950">${escapeHTML(dx.cauHoiChuanHoa || '')}</div>
            ${kws.length > 0 ? `
                <div class="flex flex-wrap items-center gap-1 pt-1">
                    <span class="text-[10px] text-slate-500">Bấm thêm từ khóa:</span>
                    ${kws.map(kw => `
                        <button type="button" onclick='themTuKhoaTuDeXuatAI(${JSON.stringify(kw)})'
                            class="px-2 py-0.5 rounded-full bg-indigo-50 hover:bg-indigo-200 text-indigo-900 border border-indigo-200 text-[10px] font-semibold transition-colors">
                            + ${escapeHTML(kw)}
                        </button>
                    `).join('')}
                </div>
            ` : ''}
        </div>

        ${variants.length > 0 ? `
            <div class="p-2.5 rounded-lg bg-white border border-sky-200 space-y-1">
                <div class="text-[10px] font-bold uppercase text-sky-900">2. Biến thể câu hỏi ở các khu vực khác (Q1, Q7, Gò Vấp, Bình Tân, tỉnh khác...):</div>
                <ul class="list-disc ml-4 space-y-0.5 text-[11px] text-slate-800">
                    ${variants.map(v => `<li>${escapeHTML(v)}</li>`).join('')}
                </ul>
            </div>
        ` : ''}

        ${branches.length > 0 ? `
            <div class="space-y-1.5">
                <div class="text-[10px] font-bold uppercase text-emerald-900">3. Câu hỏi rẽ nhánh thông minh (Admin có thể lưu thêm từng nhánh vào PostgreSQL):</div>
                <div class="space-y-1.5">
                    ${branches.map((br, idx) => `
                        <div class="p-2.5 rounded-lg bg-white border border-emerald-200 space-y-1">
                            <div class="flex flex-wrap items-start justify-between gap-2">
                                <div class="min-w-0 flex-1">
                                    <div class="text-[10px] font-extrabold text-emerald-900">${escapeHTML(br.tieuDeNhanh || `Nhánh ${idx + 1}`)}</div>
                                    <div class="font-bold text-slate-950 text-[11px] leading-snug">${escapeHTML(br.cauHoi)}</div>
                                    <div class="text-[10px] text-slate-600 mt-0.5">${escapeHTML(br.dieuKhoan || '')} • ${escapeHTML(String(br.noiDungChinhSach || '').split('\n')[0] || '')}</div>
                                </div>
                                <div class="flex flex-wrap gap-1 shrink-0">
                                    <button type="button" onclick="napNhanhVaoFormAI(${idx})"
                                        class="bg-slate-100 hover:bg-slate-200 text-slate-800 border border-slate-300 font-bold px-2 py-1 rounded-lg text-[10px]">
                                        📥 Nạp form
                                    </button>
                                    <button type="button" onclick="luuNhanhReNhanhVaoPG(${idx}, this)"
                                        class="bg-emerald-700 hover:bg-emerald-800 text-white font-bold px-2 py-1 rounded-lg text-[10px]">
                                        + Lưu nhánh vào PG
                                    </button>
                                </div>
                            </div>
                        </div>
                    `).join('')}
                </div>
            </div>
        ` : ''}
    `;
}

function apDungDeXuatChuanHoaAI() {
    const dx = adminLastAIBienTheData;
    if (!dx) return;
    const qaQEl = document.getElementById('qa_cau_hoi');
    const qaKwEl = document.getElementById('qa_tu_khoa');
    const qaDkEl = document.getElementById('qa_dieu_khoan');
    const qaTrEl = document.getElementById('qa_so_trang');
    const qaNdEl = document.getElementById('qa_noi_dung');

    if (qaQEl && dx.cauHoiChuanHoa) qaQEl.value = dx.cauHoiChuanHoa;
    if (qaKwEl && Array.isArray(dx.tuKhoaMoRong) && dx.tuKhoaMoRong.length > 0) {
        qaKwEl.value = dx.tuKhoaMoRong.join(', ').slice(0, 250);
    }
    if (qaDkEl && dx.dieuKhoanDeXuat) qaDkEl.value = dx.dieuKhoanDeXuat.slice(0, 100);
    if (qaTrEl && dx.soTrangDeXuat) qaTrEl.value = Number(dx.soTrangDeXuat) || 14;
    if (qaNdEl && dx.noiDungChinhSachChuan) qaNdEl.value = dx.noiDungChinhSachChuan;
}

function themTuKhoaTuDeXuatAI(kw) {
    const qaKwEl = document.getElementById('qa_tu_khoa');
    if (!qaKwEl || !kw) return;
    const cur = qaKwEl.value.trim();
    if (cur.toLowerCase().includes(kw.toLowerCase())) return;
    qaKwEl.value = (cur ? `${cur}, ${kw}` : kw).slice(0, 250);
}

function napNhanhVaoFormAI(idx) {
    const br = adminLastAIBienTheData?.cauHoiReNhanh?.[idx];
    if (!br) return;
    document.getElementById('qa_ma_tra_cuu').value = '';
    document.getElementById('qa_cau_hoi').value = br.cauHoi || '';
    document.getElementById('qa_tu_khoa').value = (br.tuKhoa || br.cauHoi || '').slice(0, 250);
    document.getElementById('qa_dieu_khoan').value = (br.dieuKhoan || 'Điều 22 Luật BHYT (40/VBHN-VPQH)').slice(0, 100);
    document.getElementById('qa_so_trang').value = Number(br.soTrang) || 14;
    document.getElementById('qa_noi_dung').value = br.noiDungChinhSach || '';
}

async function luuNhanhReNhanhVaoPG(idx, btnEl) {
    const br = adminLastAIBienTheData?.cauHoiReNhanh?.[idx];
    if (!br) return;
    if (btnEl) {
        btnEl.disabled = true;
        btnEl.innerText = '⏳ Đang lưu...';
    }
    try {
        const res = await fetch('/api/admin/them-cau-hoi-chinh-sach', {
            method: 'POST',
            headers: adminAuthHeaders({ 'Content-Type': 'application/json' }),
            body: JSON.stringify({
                cauHoiMau: br.cauHoi,
                tuKhoa: br.tuKhoa || br.cauHoi,
                dieuKhoan: (br.dieuKhoan || 'Điều 22 Luật BHYT (40/VBHN-VPQH)').slice(0, 100),
                soTrang: Number(br.soTrang) || 14,
                noiDungChinhSach: br.noiDungChinhSach
            })
        });
        const data = await res.json();
        if (!res.ok || !data.success) {
            alert('Lỗi lưu nhánh vào PostgreSQL: ' + (data.error || ''));
            if (btnEl) {
                btnEl.disabled = false;
                btnEl.innerText = '+ Lưu nhánh vào PG';
            }
            return;
        }
        if (btnEl) {
            btnEl.innerText = `✓ Đã lưu (${data.maDieuLuat})`;
            btnEl.className = 'bg-emerald-100 text-emerald-900 border border-emerald-300 font-bold px-2 py-1 rounded-lg text-[10px] cursor-default';
        }
        taiNhanhThongKeAIRealtime();
    } catch (err) {
        alert('Lỗi kết nối khi lưu nhánh: ' + err.message);
        if (btnEl) {
            btnEl.disabled = false;
            btnEl.innerText = '+ Lưu nhánh vào PG';
        }
    }
}

async function luuCauHoiChinhSachAI(e) {
    e.preventDefault();
    const res = await fetch('/api/admin/them-cau-hoi-chinh-sach', {
        method: 'POST',
        headers: adminAuthHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify({
            maTraCuuLienKet: document.getElementById('qa_ma_tra_cuu')?.value || null,
            cauHoiMau: document.getElementById('qa_cau_hoi')?.value.trim() || '',
            tuKhoa: document.getElementById('qa_tu_khoa')?.value.trim() || '',
            dieuKhoan: document.getElementById('qa_dieu_khoan')?.value.trim() || '',
            soTrang: Number(document.getElementById('qa_so_trang')?.value) || 12,
            noiDungChinhSach: document.getElementById('qa_noi_dung')?.value.trim() || ''
        })
    });
    const data = await res.json();
    if (!data.success) return alert('Lỗi lưu câu hỏi vào kho AI: ' + (data.error || ''));
    closeModal('modalAdminThemCauHoiAI');
    alert(`✅ ${data.thongBao}`);
    loadAdminData();
}

async function boQuaCauHoiLogAdmin(maTraCuu, boQua = true) {
    const res = await fetch(`/api/admin/lich-su-tra-cuu/${encodeURIComponent(maTraCuu)}/bo-qua`, {
        method: 'POST',
        headers: adminAuthHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify({ boQua })
    });
    const data = await res.json();
    if (!data.success) return alert('Lỗi cập nhật: ' + (data.error || ''));
    loadAdminData();
}

function moDoiChieuLogVoiCSDL(maTraCuu) {
    const allUser = [...(adminAIStatsData?.lichSuGomNhom || []), ...(adminAIStatsData?.lichSuChiTiet || [])];
    const row = allUser.find(x => Number(x.ma_tra_cuu) === Number(maTraCuu));
    const bodyEl = document.getElementById('adminDoiChieuBody');
    if (!row || !bodyEl) return;

    const idxLaw = row.loai_khop_csdl === 'VAN_BAN_LUAT'
        ? adminLuatList.findIndex(l => l.ma_dieu_luat === row.ma_khop_csdl)
        : -1;
    const idxBenh = row.loai_khop_csdl === 'DANH_MUC_BENH'
        ? adminBenhList.findIndex(b => b.ma_benh === row.ma_khop_csdl)
        : -1;

    bodyEl.innerHTML = `
        <div class="p-3 rounded-xl bg-sky-50 border border-sky-200 space-y-1">
            <div class="text-[10px] font-bold uppercase text-sky-900">1. Câu hỏi người dân đã tra cứu (#TC${row.ma_tra_cuu})</div>
            <div class="font-bold text-slate-950 text-sm">${escapeHTML(row.cau_hoi_tra_cuu)}</div>
            <div class="text-[11px] text-slate-700">Kết quả đã trả: ${escapeHTML(row.ket_qua_tom_tat || '')} • Độ chính xác AI: <strong>${row.do_chinh_xac_ngu_canh}%</strong></div>
        </div>
        <div class="p-3 rounded-xl bg-emerald-50 border border-emerald-300 space-y-1.5">
            <div class="flex flex-wrap items-center justify-between gap-2">
                <span class="text-[10px] font-bold uppercase text-emerald-900">2. Bản ghi tương ứng đang có sẵn trong CSDL</span>
                <span class="px-2 py-0.5 rounded-full bg-white border border-emerald-300 text-emerald-900 font-mono font-bold text-[10px]">${escapeHTML(row.ma_khop_csdl || 'LUAT_CHUAN')}</span>
            </div>
            <div class="font-bold text-slate-950">${escapeHTML(row.tieu_de_khop_csdl || row.dieu_luat_ap_dung || 'Quy định chuẩn trong CSDL')}</div>
            <div class="text-[11px] text-slate-800 whitespace-pre-line leading-relaxed max-h-48 overflow-y-auto bg-white/80 p-2.5 rounded-lg border border-emerald-200">${escapeHTML(row.noi_dung_khop_csdl || row.ket_qua_tom_tat || '')}</div>
        </div>
        <div class="flex flex-wrap justify-end gap-2 pt-2 border-t border-slate-100">
            ${idxLaw >= 0 ? `<button type="button" onclick="closeModal('modalAdminDoiChieuCSDL'); suaLuat(${idxLaw})" class="bg-amber-500 hover:bg-amber-600 text-white font-bold px-3.5 py-2 rounded-xl text-xs">✏️ Chỉnh sửa văn bản CSDL này</button>` : ''}
            ${idxBenh >= 0 ? `<button type="button" onclick="closeModal('modalAdminDoiChieuCSDL'); suaBenh(${idxBenh})" class="bg-amber-500 hover:bg-amber-600 text-white font-bold px-3.5 py-2 rounded-xl text-xs">✏️ Chỉnh sửa danh mục bệnh này</button>` : ''}
            <button type="button" onclick="closeModal('modalAdminDoiChieuCSDL')" class="bg-slate-100 hover:bg-slate-200 text-slate-800 font-semibold px-4 py-2 rounded-xl text-xs">Đóng</button>
        </div>
    `;
    openModal('modalAdminDoiChieuCSDL');
}

async function donDepLogTrungAdmin() {
    if (!confirm('Gộp và dọn sạch các dòng log bị hỏi trùng lặp giống hệt nhau (luôn giữ lại bản ghi mới nhất)?')) return;
    const res = await fetch('/api/admin/don-dep-log-tra-cuu', {
        method: 'POST',
        headers: adminAuthHeaders({ 'Content-Type': 'application/json' })
    });
    const data = await res.json();
    if (!data.success) return alert('Lỗi dọn log: ' + (data.error || ''));
    alert(`🧹 ${data.thongBao}`);
    loadAdminData();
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
        headers: adminAuthHeaders({ 'Content-Type': 'application/json' }),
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
        const res = await fetch(`/api/admin/lich-su-tra-cuu/${encodeURIComponent(maTraCuu)}/phan-tich-lai-ai`, {
            method: 'POST',
            headers: adminAuthHeaders()
        });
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
    if (currentUser?.vai_tro !== 'ADMIN') return;
    const [resBV, resB, resL, resTK, resAllTK, resRB, resAI] = await Promise.all([
        fetch('/api/admin/benh-vien'),
        fetch('/api/admin/benh'),
        fetch('/api/admin/luat'),
        fetch('/api/admin/tai-khoan-tiep-nhan'),
        fetch('/api/admin/tai-khoan'),
        fetch('/api/admin/don-thu-rollback'),
        fetch('/api/admin/thong-ke-ai-ngu-canh', { headers: adminAuthHeaders() })
    ]);
    adminBVList = await resBV.json();
    adminBenhList = await resB.json();
    adminLuatList = await resL.json();
    adminTaiKhoanTNList = await resTK.json();
    adminAllTaiKhoanList = await resAllTK.json();
    adminDonRollbackList = await resRB.json();
    adminAIStatsData = resAI.ok ? await resAI.json() : null;

    // Cập nhật các bảng trước khi vẽ danh sách hợp nhất (để nút Sửa luật/bệnh trỏ đúng index)
    renderAdminThongKeAINguCanh();
    batDauRealtimeAdminAI();

    // 1. Bảng Quản lý, Khôi phục (Rollback) & Xóa hồ sơ đơn thư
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
                <td class="p-2.5 border text-center whitespace-nowrap space-x-1">
                    <button type="button" onclick="moPopupRollbackDon(${idx})"
                        class="bg-amber-600 hover:bg-amber-700 text-white font-bold px-2.5 py-1.5 rounded-lg text-[11px] shadow-2xs">
                        ⏪ Rollback
                    </button>
                    <button type="button" onclick="xoaDonThuAdmin('${escapeHTML(d.ma_don_thu)}')"
                        class="bg-rose-600 hover:bg-rose-700 text-white font-bold px-2.5 py-1.5 rounded-lg text-[11px] shadow-2xs">
                        🗑️ Xóa
                    </button>
                </td>
            </tr>
        `).join('') || '<tr><td colspan="6" class="p-4 text-center text-slate-400">Chưa có hồ sơ đơn thư nào trong hệ thống.</td></tr>';
    }

    // 2. Bảng Quản trị Danh sách Cán bộ (Tiếp nhận & Chuyên môn — gộp gọn)
    const tkBody = document.getElementById('adminTableTaiKhoanTN');
    if (tkBody) {
        tkBody.innerHTML = adminTaiKhoanTNList.map((tk, idx) => `
            <tr class="border-b hover:bg-sky-50/40">
                <td class="p-2.5 border font-bold text-sky-800 whitespace-nowrap">
                    ${escapeHTML(tk.ma_lien_ket || tk.ma_can_bo || '---')}
                    <div class="text-[10px] text-slate-400 font-normal">TK#${tk.ma_tk}</div>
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
        `).join('') || '<tr><td colspan="6" class="p-4 text-center text-slate-400">Chưa có cán bộ nào trong hệ thống.</td></tr>';
    }

    // 3. Bảng Quản lý Toàn bộ Tài khoản Hệ thống (có lọc theo vai trò)
    renderBangTaiKhoanHeThong();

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
    if (!confirm(`Xóa tài khoản cán bộ "${username}"?`)) return;
    const res = await fetch(`/api/admin/tai-khoan-tiep-nhan/${maTk}`, { method: 'DELETE' });
    const data = await res.json();
    if (!data.success) return alert('Lỗi xóa tài khoản: ' + (data.error || ''));
    loadAdminData();
}

function renderBangTaiKhoanHeThong() {
    const tbody = document.getElementById('adminTableTaiKhoanAll');
    if (!tbody) return;
    const filterRole = document.getElementById('adminFilterRoleTK')?.value || 'ALL';
    const roleBadge = (r) => {
        if (r === 'ADMIN') return '<span class="px-2 py-0.5 rounded-full text-[10px] font-bold bg-indigo-100 text-indigo-900">Quản trị (ADMIN)</span>';
        if (r === 'TIEP_NHAN') return '<span class="px-2 py-0.5 rounded-full text-[10px] font-bold bg-sky-100 text-sky-900">Tiếp nhận (TIEP_NHAN)</span>';
        if (r === 'CAN_BO') return '<span class="px-2 py-0.5 rounded-full text-[10px] font-bold bg-teal-100 text-teal-900">Chuyên môn (CAN_BO)</span>';
        return '<span class="px-2 py-0.5 rounded-full text-[10px] font-bold bg-slate-100 text-slate-800">Người dân (NGUOI_DAN)</span>';
    };
    const rows = (adminAllTaiKhoanList || []).filter(t => filterRole === 'ALL' || t.vai_tro === filterRole);
    tbody.innerHTML = rows.map(t => {
        const isRootAdmin = String(t.ten_dang_nhap || '').toLowerCase() === 'admin';
        return `
            <tr class="border-b hover:bg-teal-50/40">
                <td class="p-2.5 border font-bold text-slate-700 whitespace-nowrap">TK#${t.ma_tk}</td>
                <td class="p-2.5 border font-mono font-semibold text-slate-950">${escapeHTML(t.ten_dang_nhap)}</td>
                <td class="p-2.5 border font-semibold text-slate-900">${escapeHTML(t.ho_ten || '---')}</td>
                <td class="p-2.5 border whitespace-nowrap">${roleBadge(t.vai_tro)}</td>
                <td class="p-2.5 border font-mono text-slate-700">${escapeHTML(t.ma_lien_ket || '---')}</td>
                <td class="p-2.5 border text-center whitespace-nowrap">
                    ${isRootAdmin
                        ? '<span class="text-[11px] font-semibold text-slate-400">Tài khoản gốc</span>'
                        : `<button type="button" onclick="xoaTaiKhoanHeThong(${t.ma_tk}, '${escapeHTML(t.ten_dang_nhap)}')" class="bg-rose-600 hover:bg-rose-700 text-white font-bold px-2.5 py-1 rounded-lg text-[11px]">Xóa</button>`}
                </td>
            </tr>
        `;
    }).join('') || '<tr><td colspan="6" class="p-4 text-center text-slate-400">Không có tài khoản nào khớp bộ lọc.</td></tr>';
}

async function xoaTaiKhoanHeThong(maTk, username) {
    if (!confirm(`Xác nhận xóa tài khoản "${username}" khỏi hệ thống?`)) return;
    const res = await fetch(`/api/admin/tai-khoan/${encodeURIComponent(maTk)}`, { method: 'DELETE' });
    const data = await res.json();
    if (!data.success) return alert('Lỗi xóa tài khoản: ' + (data.error || ''));
    loadAdminData();
}

async function xoaDonThuAdmin(maDon) {
    if (!confirm(`Xóa vĩnh viễn hồ sơ đơn thư ${maDon}? (Thao tác này không thể hoàn tác — nếu chỉ muốn khôi phục trạng thái, hãy bấm Rollback)`)) return;
    const res = await fetch(`/api/admin/don-thu/${encodeURIComponent(maDon)}`, { method: 'DELETE' });
    const data = await res.json();
    if (!data.success) return alert('Lỗi xóa đơn thư: ' + (data.error || ''));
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
            headers: adminAuthHeaders({ 'Content-Type': 'application/json' }),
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
            headers: adminAuthHeaders({ 'Content-Type': 'application/json' }),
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
