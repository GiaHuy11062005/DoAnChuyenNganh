const express = require('express');
const {
    pool,
    NHOM_QUYEN_LOI_CHUAN,
    normalizeText,
    timLuatTheoMa,
    trichDoanBoiVang,
    tinhQuyenLoiBHYT
} = require('./db');

const router = express.Router();

// ==========================================
// 1. CẤU HÌNH GEMINI RESILIENT (CHỐNG LỖI 503 HIGH DEMAND & HỖ TRỢ NHIỀU KEY)
// ==========================================
function getGeminiKeys() {
    const multi = (process.env.GEMINI_API_KEYS || '')
        .split(',')
        .map(k => k.trim())
        .filter(Boolean);
    const single = (process.env.GEMINI_API_KEY || '').trim();
    const all = [...multi, ...(single && !multi.includes(single) ? [single] : [])];
    return all.filter(k => k !== 'dan_key_cua_ban_vao_day');
}

function getGeminiModelChain() {
    const primary = (process.env.GEMINI_MODEL || 'gemini-3.5-flash-lite').trim();
    const backups = [
        'gemini-3.5-flash',
        'gemini-3.1-flash-lite',
        'gemini-flash-lite-latest',
        'gemini-3.6-flash'
    ];
    return [primary, ...backups.filter(m => m !== primary)];
}

const sleep = (ms) => new Promise(r => setTimeout(r, ms));

async function callGeminiJSON({ systemInstruction, contents, temperature = 0.2 }) {
    const keys = getGeminiKeys();
    if (keys.length === 0) return null;

    const models = getGeminiModelChain();

    for (const apiKey of keys) {
        let keyExhausted = false;

        for (const model of models) {
            const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(apiKey)}`;
            const controller = new AbortController();
            const timer = setTimeout(() => controller.abort(), 14000);

            try {
                const body = {
                    contents,
                    generationConfig: {
                        temperature,
                        responseMimeType: 'application/json'
                    }
                };
                if (systemInstruction) {
                    body.system_instruction = { parts: [{ text: systemInstruction }] };
                }

                const resp = await fetch(url, {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify(body),
                    signal: controller.signal
                });

                if (resp.ok) {
                    const data = await resp.json();
                    const rawText = data?.candidates?.[0]?.content?.parts?.[0]?.text || '';
                    const cleaned = rawText.replace(/^```json\s*/i, '').replace(/```$/i, '').trim();
                    const parsed = JSON.parse(cleaned);
                    return { parsed, model };
                }

                const errTxt = await resp.text().catch(() => '');
                console.warn(`Gemini [${model}] HTTP ${resp.status}: ${errTxt.slice(0, 160)}`);

                // 429: Hết quota key hiện tại -> xoay sang key tiếp theo (nếu có)
                if (resp.status === 429) {
                    keyExhausted = true;
                    break;
                }
                // 400/401/403: Key không hợp lệ -> chuyển key khác
                if (resp.status === 400 || resp.status === 401 || resp.status === 403) {
                    keyExhausted = true;
                    break;
                }
                // 503/500/404: Model quá tải (high demand) hoặc không tồn tại -> nghỉ ngắn rồi chuyển model dự phòng
                await sleep(500);
            } catch (err) {
                console.warn(`Gemini [${model}] error:`, err.message);
                await sleep(300);
            } finally {
                clearTimeout(timer);
            }
        }

        if (!keyExhausted) break;
    }

    return null;
}

// ==========================================
// 2. PHÂN LOẠI 6 NHÓM QUYỀN LỢI BHYT (MỤC 2)
// ==========================================
function phanLoai6NhomAI(prompt) {
    const t = normalizeText(prompt);
    let index = 0;
    let maLuat = 'LUAT_22';
    let lyDo = '';
    let giayTo = [];
    let canhBaoHoanTien = null;

    if (
        (t.includes('tu y') || t.includes('kham dich vu') || t.includes('theo yeu cau') || t.includes('quen mang') || t.includes('khong xuat trinh')) &&
        !t.includes('cap cuu') && !t.includes('mat y thuc') && !t.includes('het thuoc') && !t.includes('loi the')
    ) {
        canhBaoHoanTien = 'Lưu ý quan trọng: Không áp dụng thanh toán trực tiếp (hoàn tiền BHYT) đối với trường hợp tự ý khám dịch vụ hoặc tự ý không xuất trình CCCD/VNeID dù có đầy đủ hóa đơn mộc đỏ.';
    }

    if (
        t.includes('hoan tien') || t.includes('thanh toan truc tiep') || t.includes('moc do') ||
        t.includes('tu mua thuoc') || t.includes('mua ngoai') || t.includes('het thuoc') ||
        t.includes('thong tu 22') || t.includes('mat y thuc') || t.includes('chua kip xuat trinh') ||
        t.includes('chua ky hop dong') || t.includes('loi the') || t.includes('tam khoa') || t.includes('hoa don')
    ) {
        index = 1;
        maLuat = 'LUAT_28';
        lyDo = 'Phát hiện nhu cầu thanh toán trực tiếp / hoàn tiền chi phí KCB hoặc tự mua thuốc/vật tư ngoài có hóa đơn mộc đỏ (4 điều kiện luật định & Thông tư 22/2024/TT-BYT).';
        giayTo = ['Giấy ra viện đóng mộc đỏ', 'Hóa đơn tài chính gốc', 'Xác nhận hết thuốc của bệnh viện (nếu mua ngoài theo TT 22/2024)', 'Bản sao CCCD / Thẻ BHYT'];
    } else if (
        t.includes('phau thuat') || t.includes('mo ') || t.startsWith('mo ') || t.includes('ca mo') ||
        t.includes('vat tu') || t.includes('tieu hao') || t.includes('ky thuat cao') ||
        t.includes('stent') || t.includes('thay khop') || t.includes('tham dinh')
    ) {
        index = 2;
        maLuat = 'LUAT_21';
        lyDo = 'Phát hiện vướng mắc về phạm vi chi trả Phẫu thuật, dịch vụ kỹ thuật cao hoặc vật tư y tế tiêu hao theo Điều 21 Luật BHYT.';
        giayTo = ['Bảng kê chi phí KCB (mẫu 01/BV hoặc 02/BV)', 'Tóm tắt hồ sơ bệnh án / Phiếu phẫu thuật', 'Bản sao thẻ BHYT & CCCD'];
    } else if (
        t.includes('5 nam') || t.includes('nam nam') || t.includes('lien tuc') ||
        t.includes('hiem ngheo') || t.includes('ung thu') || t.includes('benh hiem') ||
        t.includes('chay than') || t.includes('6 thang luong') || t.includes('mien cung chi tra') || t.includes('len thang')
    ) {
        index = 3;
        maLuat = 'LUAT_22_TRAI_TUYEN';
        lyDo = 'Phát hiện yêu cầu xác nhận miễn cùng chi trả 5 năm liên tục hoặc quyền lợi bệnh hiếm/hiểm nghèo lên thẳng tuyến trên theo Điều 22.';
        giayTo = ['Biên lai cùng chi trả trong năm (>6 tháng lương cơ sở)', 'Hồ sơ chẩn đoán bệnh hiếm/hiểm nghèo', 'Ảnh thẻ BHYT / VssID đủ 5 năm liên tục'];
    } else if (
        t.includes('gia han') || t.includes('het han') || t.includes('chuyen doi') ||
        t.includes('doi noi') || t.includes('noi dang ky') || t.includes('sai thong tin') ||
        t.includes('cap lai the') || t.includes('tich hop') || t.includes('vneid') || t.includes('the bhyt')
    ) {
        index = 5;
        maLuat = 'LUAT_28';
        lyDo = 'Phát hiện yêu cầu gia hạn thẻ, đổi nơi đăng ký KCB ban đầu hoặc điều chỉnh thông tin thẻ BHYT.';
        giayTo = ['Tờ khai Mẫu TK1-TS', 'Bản sao CCCD gắn chip / Giấy tờ chứng minh thay đổi'];
    } else if (
        t.includes('chat luong') || t.includes('thai do') || t.includes('phuc vu') ||
        t.includes('cho lau') || t.includes('kien nghi') || t.includes('phan anh') ||
        t.includes('bac si') || t.includes('co so vat chat') || t.includes('quy trinh')
    ) {
        index = 4;
        maLuat = 'LUAT_21';
        lyDo = 'Phát hiện nội dung kiến nghị, phản ánh về chất lượng dịch vụ, quy trình tiếp đón hoặc thái độ phục vụ KCB BHYT.';
        giayTo = ['Thông tin cơ sở y tế, thời gian khám', 'Ảnh chụp phiếu khám / bằng chứng liên quan (nếu có)'];
    } else {
        index = 0;
        maLuat = t.includes('cap cuu') || t.includes('tu choi') ? 'LUAT_28' : (t.includes('trai tuyen') ? 'LUAT_22_TRAI_TUYEN' : 'LUAT_22');
        lyDo = 'Phát hiện vướng mắc về tỷ lệ mức hưởng %, tính sai đúng/trái tuyến hoặc bị từ chối thanh toán BHYT.';
        giayTo = ['Giấy chuyển tuyến (nếu có)', 'Giấy ra viện / Bảng kê chi phí có mộc đỏ', 'Bản sao CCCD / Thẻ BHYT'];
    }

    return { nhomIndex: index, nhomQuyenLoi: NHOM_QUYEN_LOI_CHUAN[index], maLuat, lyDo, giayTo, canhBaoHoanTien };
}

// ==========================================
// 3. GUARDRAIL + RAG SYSTEM PROMPT + LOCAL FALLBACK ENGINE
// ==========================================
function kiemTraNgoaiPhamVi(textNorm) {
    const tuKhoaHopLe = [
        'don thu', 'tiep dan', 'tiep cong dan', 'lich tiep', 'khieu nai', 'to cao',
        'kien nghi', 'phan anh', 'gop y', 'dat dai', 'so do', 'giay phep', 'xay dung',
        'hanh chinh', 'can bo', 'thu tuc', 'bieu mau', 'bo sung', 'ho so', 'phieu phan hoi',
        'xu ly', 'gia han', 'chuyen doi', 'het han', 'cccd', 'vneid', 'dang ky',
        'bhyt', 'bao hiem', 'y te', 'benh', 'vien', 'kham', 'chua', 'thuoc', 'vat tu',
        'phau thuat', 'cap cuu', 'noi tru', 'ngoai tru', 'tuyen', 'hoan tien',
        'thanh toan', 'chi tra', 'muc huong', 'the bhyt', 'chuyen tuyen', '5 nam',
        'hiem ngheo', 'ung thu', 'chay than', 'ruot thua', 'sot xuat huyet', 'tham my',
        'moc do', 'hoa don', 'thong tu 22', 'vssid', 'dieu 21', 'dieu 22', 'dieu 23', 'dieu 28',
        'luat', 'quyen loi', 'bac si', 'cho ray', 'gia dinh', 'binh thanh', 'thu duc', 'go vap',
        'suc khoe', 'xet nghiem', 'giuong', 'ra vien', 'nhap vien', 'cung chi tra', 'tu choi',
        'boi thuong', 'tham dinh', 'duoc tra', 'cap the', 'loi the', 'mang the', 'ca mo', 'phieu'
    ];
    if (tuKhoaHopLe.some(k => textNorm.includes(k))) return false;
    if (/\bmo\b/.test(textNorm)) return false;
    if (/^(xin chao|chao|hello|hi|hey|cam on|thank|ban la ai|giup gi)/.test(textNorm)) return false;
    return textNorm.length > 2;
}

function buildGeminiSystemInstruction({ hoSo, allLuat, allBenh, allBV, allLich = [], allBieuMau = [] }) {
    const hoSoText = hoSo
        ? `- Họ tên: ${hoSo.ho_va_ten || 'Công dân'} | Thẻ: ${hoSo.ma_the_bhyt} (Mã ${hoSo.ma_quyen_loi || '4'} -> ${hoSo.muc_huong_co_ban}%)\n- Nơi ĐK KCB ban đầu: ${hoSo.noi_dang_ky_kcb} | Đủ 5 năm liên tục: ${hoSo.du_5_nam_lien_tuc ? 'Có' : 'Chưa'}`
        : '- Chưa gắn thẻ BHYT (mặc định tham chiếu 80%).';

    const lichText = allLich.length
        ? allLich.map(l => `• ${new Date(l.ngay_tiep).toLocaleDateString('vi-VN')} (${l.hinh_thuc}) - CB: ${l.ten_can_bo || l.ma_can_bo} (${l.so_phieu_da_nhan}/${l.gioi_han_so_phieu} phiếu)`).join('\n')
        : '• Chưa có lịch tiếp dân.';

    const bmText = allBieuMau.map(m => `• ${m.ten_bieu_mau} [${m.linh_vuc}] -> ${m.bo_phan_tiep_nhan}`).join('\n');
    const luatText = allLuat.map(l => `• [${l.ma_dieu_luat}] ${l.dieu_khoan} (Tr.${l.so_trang}): ${l.noi_dung_quyen_loi}`).join('\n');
    const benhText = allBenh.map(b => `• ${b.ma_benh}: ${b.ten_benh} | Chi trả: ${b.duoc_chi_tra ? 'Có' : 'Không'} | ${Number(b.chi_phi_du_kien).toLocaleString('vi-VN')}đ`).join('\n');
    const bvText = allBV.map(bv => `• ${bv.ma_bv}: ${bv.ten_benh_vien} (${bv.tuyen_kham}) | Nội ${bv.ty_le_chi_tra_noi_tru}%, Ngoại ${bv.ty_le_chi_tra_ngoai_tru}%`).join('\n');
    const nhomText = NHOM_QUYEN_LOI_CHUAN.map((n, i) => `${i + 1}. ${n}`).join('\n');

    return `Bạn là Trợ lý AI chính thức của Hệ thống Quản lý Tiếp công dân & Đơn thư nhiều cấp (IS027) tích hợp Trợ lý Quyền lợi BHYT.

PHẠM VI BẮT BUỘC (GUARDRAIL):
1. Tiếp công dân & Đơn thư: Khiếu nại, Tố cáo, Kiến nghị/Phản ánh, Góp ý (Đất đai, Giấy phép, Hành chính tổng hợp), Lịch tiếp dân, Biểu mẫu.
2. Quyền lợi BHYT: Điều 21, 22, 23, 28 Luật BHYT, đúng/trái tuyến, 4 điều kiện hoàn tiền mộc đỏ (Thông tư 22/2024/TT-BYT, KHÔNG hoàn tiền nếu tự ý khám dịch vụ hoặc tự ý không xuất trình CCCD/VNeID), và 6 loại phiếu quyền lợi BHYT.
3. Nếu hỏi ngoài lề (thời tiết, bóng đá, giải trí, lập trình...), đặt "laNgoaiPhamVi": true và từ chối lịch sự bằng 1 câu ngắn gọn.

DỮ LIỆU POSTGRESQL HIỆN TẠI:
[Hồ sơ người hỏi]
${hoSoText}
[Lịch tiếp dân]
${lichText}
[Biểu mẫu]
${bmText}
[Luật BHYT]
${luatText}
[Bệnh & Bệnh viện]
${benhText}
${bvText}
[6 Loại phiếu BHYT chuẩn]
${nhomText}

Trả lời tiếng Việt tự nhiên, súc tích (tối đa ~180 từ), dùng **in đậm** và gạch đầu dòng. Trả về DUY NHẤT 1 JSON hợp lệ:
{
  "traLoi": "string",
  "laNgoaiPhamVi": false,
  "loaiPhieuGoiY": "1 trong 6 nhóm BHYT hoặc Khiếu nại / Tố cáo / Kiến nghị, phản ánh, hoặc null",
  "maDieuLuat": "LUAT_21 | LUAT_22 | LUAT_22_TRAI_TUYEN | LUAT_23 | LUAT_28",
  "hanhDongGoiY": "TRA_CUU_MUC_1 | NOP_PHIEU_MUC_2 | NONE",
  "cauHoiGoiY": ["3 câu hỏi nối tiếp đúng ngữ cảnh"],
  "tieuDePhieuDeXuat": "tiêu đề ngắn",
  "noiDungPhieuDeXuat": "nội dung gợi ý"
}`;
}

function taoTraLoiNoiBo({ message, hoSo, allLuat, allBenh, allBV }) {
    const text = normalizeText(message || '');
    const mucThe = hoSo?.muc_huong_co_ban || 80;
    const noiDK = hoSo?.noi_dang_ky_kcb || 'Bệnh viện Quận Bình Thạnh';
    const hoTen = hoSo?.ho_va_ten || 'bạn';

    if (kiemTraNgoaiPhamVi(text)) {
        return {
            traLoi: `Xin chào **${hoTen}**, mình là **Trợ lý AI chuyên trách về Quyền lợi BHYT & Đơn thư hành chính** nên chỉ hỗ trợ:\n• Tra cứu mức hưởng %, Đúng tuyến / Trái tuyến và dự toán chi phí theo thẻ BHYT.\n• Giải đáp 4 điều kiện hoàn tiền mộc đỏ (Thông tư 22/2024/TT-BYT) và chọn đúng **6 loại phiếu quyền lợi**.\n• Thủ tục gửi đơn thư, lịch tiếp công dân và biểu mẫu hành chính.`,
            laNgoaiPhamVi: true,
            loaiPhieuGoiY: null,
            maDieuLuat: 'LUAT_22',
            hanhDongGoiY: 'NONE',
            cauHoiGoiY: [
                'Phẫu thuật ruột thừa tại Bệnh viện Chợ Rẫy được BHYT trả bao nhiêu?',
                'Bệnh viện hết thuốc, tôi tự mua ngoài theo Thông tư 22/2024 có được hoàn tiền không?',
                'Lịch tiếp công dân sắp tới là ngày nào?'
            ],
            tieuDePhieuDeXuat: '',
            noiDungPhieuDeXuat: ''
        };
    }

    if (/^(xin chao|chao|hello|hi|ban la ai|giup gi)/.test(text) && text.length < 32) {
        return {
            traLoi: `Chào **${hoTen}**! Mình đã đồng bộ thẻ BHYT của bạn (**Mức hưởng ${mucThe}%**, Nơi ĐK ban đầu: **${noiDK}**${hoSo?.du_5_nam_lien_tuc ? ', **đủ 5 năm liên tục**' : ''}).\nBạn muốn tính quyền lợi chi trả tại bệnh viện nào hay nhờ chọn sẵn loại phiếu quyền lợi?`,
            laNgoaiPhamVi: false,
            loaiPhieuGoiY: null,
            maDieuLuat: 'LUAT_22',
            hanhDongGoiY: 'TRA_CUU_MUC_1',
            cauHoiGoiY: [
                `Khám tại Bệnh viện Chợ Rẫy thì thẻ ${mucThe}% của tôi được trả bao nhiêu?`,
                '4 điều kiện được hoàn tiền BHYT có mộc đỏ là gì?',
                'Nộp phiếu thẩm định vật tư phẫu thuật thì chọn loại nào?'
            ],
            tieuDePhieuDeXuat: '',
            noiDungPhieuDeXuat: ''
        };
    }

    const matchedBenh = allBenh.find(b => {
        const nb = normalizeText(b.ten_benh);
        return (text.includes('ruot thua') && nb.includes('ruot thua')) ||
            (text.includes('sot xuat huyet') && nb.includes('sot xuat huyet')) ||
            (text.includes('chay than') && nb.includes('chay than')) ||
            ((text.includes('ung thu') || text.includes('hiem ngheo')) && nb.includes('ung thu')) ||
            ((text.includes('tham my') || text.includes('lam dep')) && nb.includes('tham my')) ||
            (text.includes('kham suc khoe') && nb.includes('suc khoe')) ||
            (text.includes('thay khop') && nb.includes('thay khop'));
    });

    let matchedBV = allBV.find(bv => {
        const nbv = normalizeText(bv.ten_benh_vien);
        const shortName = nbv.replace(/^benh vien\s+/, '');
        return text.includes(nbv) || (shortName.length >= 4 && text.includes(shortName));
    });
    if (!matchedBV) {
        if (text.includes('trung uong')) matchedBV = allBV.find(b => normalizeText(b.tuyen_kham).includes('trung uong'));
        else if (text.includes('tinh')) matchedBV = allBV.find(b => normalizeText(b.tuyen_kham).includes('tinh'));
        else if (text.includes('huyen') || text.includes('quan')) matchedBV = allBV.find(b => normalizeText(b.tuyen_kham).includes('huyen'));
    }

    const kq = phanLoai6NhomAI(message || '');

    if (matchedBenh && (matchedBV || text.includes('bao nhieu') || text.includes('duoc tra') || text.includes('chi tra'))) {
        const bvChon = matchedBV || allBV[0];
        const hinhThuc = (text.includes('ngoai tru') || text.includes('kham thuong')) ? 'NGOAI_TRU' : 'NOI_TRU';
        const tinh = tinhQuyenLoiBHYT({ hoSo, benh: matchedBenh, benhVien: bvChon, hinhThuc, laCapCuu: text.includes('cap cuu'), laws: allLuat });
        const fmt = (n) => new Intl.NumberFormat('vi-VN').format(n) + 'đ';

        let reply = `Đối chiếu theo thẻ BHYT cá nhân của bạn (**${mucThe}%**, ĐK ban đầu: **${noiDK}**):\n`;
        reply += `• **Bệnh / Dịch vụ:** ${matchedBenh.ten_benh}\n`;
        reply += `• **Bệnh viện:** ${bvChon.ten_benh_vien} (${bvChon.tuyen_kham}) → **${tinh.nhanTuyen}**\n`;
        reply += `• **Kết quả:** **${tinh.trangThai}** — Quỹ BHYT trả **${tinh.tyLeBHYT}%** (${tinh.congThucTyLe})\n`;
        reply += `• **Dự toán:** Tổng ${fmt(tinh.chiPhiDuKien)} | Quỹ trả **${fmt(tinh.tienBHYTTra)}** | Bạn tự trả **${fmt(tinh.tienDanTuTra)}**`;
        if (tinh.canhBaoPhauThuat) reply += `\n• ⚠️ **Lưu ý ca mổ:** Chưa bao gồm vật tư y tế tiêu hao ngoài danh mục.`;
        reply += `\n\nNếu cần giải quyết vướng mắc, loại phiếu phù hợp: **${kq.nhomQuyenLoi}**.`;

        return {
            traLoi: reply,
            laNgoaiPhamVi: false,
            loaiPhieuGoiY: kq.nhomQuyenLoi,
            maDieuLuat: tinh.luatDanChung?.ma_dieu_luat || kq.maLuat,
            hanhDongGoiY: 'TRA_CUU_MUC_1',
            cauHoiGoiY: [
                `Khám ${hinhThuc === 'NOI_TRU' ? 'ngoại trú' : 'nội trú'} tại ${bvChon.ten_benh_vien} hưởng bao nhiêu %?`,
                'Nếu có giấy chuyển tuyến thì mức hưởng thay đổi thế nào?',
                'Bệnh viện hết thuốc tự mua ngoài có được hoàn tiền không?'
            ],
            tieuDePhieuDeXuat: `${kq.nhomQuyenLoi} - ${matchedBenh.ten_benh}`,
            noiDungPhieuDeXuat: `Hồ sơ "${matchedBenh.ten_benh}" tại ${bvChon.ten_benh_vien} (${tinh.nhanTuyen}, thẻ ${mucThe}%).\nTrình bày: "${message}".`
        };
    }

    let reply = '';
    if (kq.canhBaoHoanTien) {
        reply = `⚠️ **Lưu ý loại trừ hoàn tiền BHYT:**\n**KHÔNG áp dụng thanh toán trực tiếp (hoàn tiền)** khi **tự ý khám dịch vụ** hoặc **tự ý không xuất trình CCCD/VNeID** dù có hóa đơn đóng mộc đỏ.\nChỉ hoàn tiền trong 4 trường hợp: (1) Cấp cứu mất ý thức, (2) Bệnh viện hết thuốc/vật tư phải mua ngoài theo **Thông tư 22/2024/TT-BYT**, (3) Lỗi thẻ không do người dân, (4) Cơ sở chưa ký hợp đồng BHYT.`;
    } else if (kq.nhomIndex === 1) {
        reply = `Trường hợp thuộc nhóm **${kq.nhomQuyenLoi}**.\nCần thuộc 1 trong 4 điều kiện luật định (cấp cứu mất ý thức, tự mua thuốc ngoài theo **Thông tư 22/2024/TT-BYT**, lỗi thẻ, cơ sở chưa ký hợp đồng) kèm **Giấy ra viện mộc đỏ** & **Hóa đơn gốc**.`;
    } else if (kq.nhomIndex === 2) {
        reply = `Thuộc nhóm **${kq.nhomQuyenLoi}** (Điều 21 Luật BHYT).\nPhẫu thuật trong danh mục hưởng theo tuyến (**${mucThe}%** đúng tuyến tại **${noiDK}**); lưu ý chưa bao gồm vật tư y tế tiêu hao ngoài danh mục.`;
    } else if (kq.nhomIndex === 3) {
        reply = `Thuộc nhóm **${kq.nhomQuyenLoi}** (Điều 22 Luật BHYT).\n• Trạng thái thẻ: ${hoSo?.du_5_nam_lien_tuc ? '**Đã đủ 5 năm liên tục**' : '**Chưa đủ 5 năm liên tục**'} (**${mucThe}%**).\n• Đủ 5 năm liên tục & cùng chi trả vượt 6 tháng lương cơ sở được hưởng **100%**; bệnh hiếm/hiểm nghèo được **lên thẳng tuyến trên** không cần giấy chuyển tuyến.`;
    } else if (kq.nhomIndex === 5) {
        reply = `Thuộc nhóm **${kq.nhomQuyenLoi}**.\nThẻ hiện tại ĐK ban đầu tại **${noiDK}** (**${mucThe}%**). Bạn có thể bấm nút bên dưới để nộp phiếu gia hạn thẻ hoặc đổi nơi ĐK KCB ban đầu.`;
    } else if (kq.nhomIndex === 4) {
        reply = `Thuộc nhóm **${kq.nhomQuyenLoi}**.\nPhản ánh về thái độ, quy trình tiếp đón hay chất lượng KCB BHYT sẽ được chuyển Bộ phận Tiếp nhận giải quyết và trả lời bằng Phiếu phản hồi.`;
    } else {
        reply = `Thuộc nhóm **${kq.nhomQuyenLoi}** (Điều 22 & 28 Luật BHYT).\nThẻ của bạn hưởng **${mucThe}%**, ĐK ban đầu tại **${noiDK}**. Nếu bị từ chối khi cấp cứu hoặc tính sai tuyến, hãy nộp phiếu kèm Giấy ra viện mộc đỏ & Bảng kê chi phí.`;
    }

    return {
        traLoi: reply,
        laNgoaiPhamVi: false,
        loaiPhieuGoiY: kq.nhomQuyenLoi,
        maDieuLuat: kq.maLuat,
        hanhDongGoiY: 'NOP_PHIEU_MUC_2',
        cauHoiGoiY: [
            'Phẫu thuật ruột thừa tại Bệnh viện Chợ Rẫy được trả bao nhiêu?',
            '4 điều kiện hoàn tiền BHYT có mộc đỏ là gì?',
            'Điều kiện hưởng 100% khi tham gia BHYT 5 năm liên tục?'
        ],
        tieuDePhieuDeXuat: kq.nhomQuyenLoi,
        noiDungPhieuDeXuat: `Công dân trình bày: "${message}".\nĐề nghị xem xét giải quyết theo nhóm "${kq.nhomQuyenLoi}".`
    };
}

// ==========================================
// 4. ROUTES AI CHATBOX & PHÂN LOẠI THÔNG MINH
// ==========================================
router.get('/api/chat-tro-ly/status', (req, res) => {
    const keys = getGeminiKeys();
    const models = getGeminiModelChain();
    res.json({
        geminiConfigured: keys.length > 0,
        keyCount: keys.length,
        model: models[0],
        fallbackModels: models.slice(1)
    });
});

router.post('/api/chat-tro-ly', async (req, res) => {
    try {
        const { message, maDinhDanh, history = [] } = req.body;
        if (!message || !String(message).trim()) {
            return res.status(400).json({ error: 'Vui lòng nhập câu hỏi!' });
        }

        const [hoSoRes, luatRes, benhRes, bvRes, bmRes, lichRes] = await Promise.all([
            maDinhDanh
                ? pool.query(`SELECT h.*, n.HO_VA_TEN, n.DIA_CHI FROM HO_SO_BHYT h JOIN NGUOI_DAN n ON h.MA_DINH_DANH = n.MA_DINH_DANH WHERE h.MA_DINH_DANH = $1`, [maDinhDanh])
                : Promise.resolve({ rows: [] }),
            pool.query(`SELECT * FROM VAN_BAN_LUAT_BHYT ORDER BY SO_TRANG ASC`),
            pool.query(`SELECT * FROM DANH_MUC_BENH_BHYT ORDER BY MA_BENH ASC`),
            pool.query(`SELECT * FROM CO_SO_Y_TE ORDER BY KHOANG_CACH_KM ASC`),
            pool.query(`SELECT * FROM BIEU_MAU_THU_TUC ORDER BY MA_BIEU_MAU ASC`),
            pool.query(`SELECT l.*, c.TEN_CAN_BO FROM LICH_TIEP_DAN l LEFT JOIN CAN_BO c ON l.MA_CAN_BO = c.MA_CAN_BO ORDER BY l.NGAY_TIEP ASC`)
        ]);

        const hoSo = hoSoRes.rows[0] || null;
        const allLuat = luatRes.rows;
        const allBenh = benhRes.rows;
        const allBV = bvRes.rows;

        const systemInstruction = buildGeminiSystemInstruction({
            hoSo, allLuat, allBenh, allBV, allLich: lichRes.rows, allBieuMau: bmRes.rows
        });

        const contents = [];
        for (const h of (Array.isArray(history) ? history.slice(-10) : [])) {
            if (!h || !h.text) continue;
            contents.push({ role: h.role === 'model' ? 'model' : 'user', parts: [{ text: String(h.text).slice(0, 1500) }] });
        }
        contents.push({ role: 'user', parts: [{ text: String(message) }] });

        const geminiResult = await callGeminiJSON({ systemInstruction, contents, temperature: 0.2 });

        let aiOut = null;
        let engine = 'BHYT_LOCAL_RAG';
        let modelUsed = 'BHYT Smart Engine';

        if (geminiResult?.parsed?.traLoi) {
            aiOut = geminiResult.parsed;
            engine = 'GEMINI_LIVE';
            modelUsed = geminiResult.model;
            if (aiOut.loaiPhieuGoiY && !NHOM_QUYEN_LOI_CHUAN.includes(aiOut.loaiPhieuGoiY)) {
                const matched = NHOM_QUYEN_LOI_CHUAN.find(n =>
                    normalizeText(n).includes(normalizeText(aiOut.loaiPhieuGoiY)) ||
                    normalizeText(aiOut.loaiPhieuGoiY).includes(normalizeText(n))
                );
                if (matched) aiOut.loaiPhieuGoiY = matched;
            }
        } else {
            aiOut = taoTraLoiNoiBo({ message, hoSo, allLuat, allBenh, allBV });
        }

        const luatKhop = timLuatTheoMa(allLuat, aiOut.maDieuLuat || 'LUAT_22');
        const doanBoiVang = trichDoanBoiVang(luatKhop, message);
        const loaiDonFinal = aiOut.loaiPhieuGoiY || null;

        res.json({
            engine,
            model: modelUsed,
            traLoi: aiOut.traLoi,
            laNgoaiPhamVi: Boolean(aiOut.laNgoaiPhamVi),
            hanhDongGoiY: aiOut.hanhDongGoiY || (loaiDonFinal ? 'NOP_PHIEU_MUC_2' : 'NONE'),
            cauHoiGoiY: Array.isArray(aiOut.cauHoiGoiY) && aiOut.cauHoiGoiY.length > 0
                ? aiOut.cauHoiGoiY.slice(0, 3)
                : ['Lịch tiếp công dân sắp tới là ngày nào?', 'Phẫu thuật ruột thừa tại Chợ Rẫy trả bao nhiêu?', '4 điều kiện hoàn tiền mộc đỏ là gì?'],
            phanLoai: { linhVuc: 'Bảo hiểm Y tế (BHYT)', loaiDon: loaiDonFinal, boPhanTroDen: 'Phòng Chế độ BHXH (CB02)' },
            phieuDeXuat: loaiDonFinal ? {
                loaiThu: loaiDonFinal,
                tieuDe: aiOut.tieuDePhieuDeXuat || loaiDonFinal,
                noiDung: aiOut.noiDungPhieuDeXuat || `Vấn đề cần giải quyết: "${message}".`
            } : null,
            luatKhop: aiOut.laNgoaiPhamVi ? null : luatKhop,
            doanBoiVang: aiOut.laNgoaiPhamVi ? '' : doanBoiVang,
            bieuMauLienQuan: bmRes.rows
        });
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

router.post('/api/ai-phan-loai-quyen-loi', async (req, res) => {
    try {
        const { prompt, maDinhDanh } = req.body;
        const [hoSoRes, luatRes] = await Promise.all([
            pool.query(`SELECT h.*, n.HO_VA_TEN, n.DIA_CHI FROM HO_SO_BHYT h JOIN NGUOI_DAN n ON h.MA_DINH_DANH = n.MA_DINH_DANH WHERE h.MA_DINH_DANH = $1`, [maDinhDanh || '079203001234']),
            pool.query(`SELECT * FROM VAN_BAN_LUAT_BHYT ORDER BY SO_TRANG ASC`)
        ]);
        const hoSo = hoSoRes.rows[0] || null;
        const kq = phanLoai6NhomAI(prompt || '');
        const luatKhop = timLuatTheoMa(luatRes.rows, kq.maLuat);
        const doanBoiVang = trichDoanBoiVang(luatKhop, prompt);

        res.json({
            hoSo,
            nhomIndex: kq.nhomIndex,
            nhomQuyenLoi: kq.nhomQuyenLoi,
            danhSach6Nhom: NHOM_QUYEN_LOI_CHUAN,
            lyDoPhanLoai: kq.lyDo,
            giayToCanChuanBi: kq.giayTo,
            canhBaoHoanTien: kq.canhBaoHoanTien,
            luatKhop,
            doanBoiVang,
            tieuDeDeXuat: `${kq.nhomQuyenLoi} (${luatKhop ? luatKhop.dieu_khoan.split('-')[0].trim() : 'Luật BHYT'})`,
            noiDungDeXuat: `Trình bày vướng mắc thực tế: "${prompt || ''}".\nCăn cứ pháp lý đối chiếu: ${luatKhop ? `${luatKhop.dieu_khoan} (Trang ${luatKhop.so_trang}): ${luatKhop.noi_dung_quyen_loi}` : ''}\nĐề nghị cơ quan BHXH / Cơ sở y tế xem xét giải quyết quyền lợi BHYT theo đúng quy định.`
        });
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

router.post('/api/ai-tu-van-bhyt', async (req, res) => {
    try {
        const { prompt, maDinhDanh } = req.body;
        const [hoSoRes, luatRes, bvRes] = await Promise.all([
            pool.query(`SELECT h.*, n.HO_VA_TEN, n.DIA_CHI FROM HO_SO_BHYT h JOIN NGUOI_DAN n ON h.MA_DINH_DANH = n.MA_DINH_DANH WHERE h.MA_DINH_DANH = $1`, [maDinhDanh]),
            pool.query(`SELECT * FROM VAN_BAN_LUAT_BHYT ORDER BY SO_TRANG ASC`),
            pool.query(`SELECT * FROM CO_SO_Y_TE ORDER BY KHOANG_CACH_KM ASC`)
        ]);
        const kq = phanLoai6NhomAI(prompt || '');
        const luatKhop = timLuatTheoMa(luatRes.rows, kq.maLuat);

        res.json({
            hoSo: hoSoRes.rows[0] || null,
            luatKhop,
            benhVienGanNhat: bvRes.rows,
            phanLoaiTuDong: {
                loaiThu: kq.nhomQuyenLoi,
                linhVuc: 'Bảo hiểm Y tế (BHYT)',
                tieuDeDeXuat: kq.nhomQuyenLoi,
                noiDungDeXuat: `Vấn đề gặp phải: "${prompt}".\nCăn cứ pháp lý: ${luatKhop?.dieu_khoan || ''} (Trang ${luatKhop?.so_trang || ''}): ${luatKhop?.noi_dung_quyen_loi || ''}`
            }
        });
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

const TU_KHOA_Y_TE_HOP_LE = [
    'benh', 'dau', 'sot', 'ho', 'viem', 'nhiem', 'mo', 'phau thuat', 'kham', 'dieu tri',
    'xuong', 'khop', 'day chang', 'chan thuong', 'gay', 'bong gan', 'thoat vi', 'cot song',
    'mat', 'can thi', 'vien thi', 'loan thi', 'thuy tinh the', 'cuom', 'phaco', 'lasik', 'nha khoa', 'rang',
    'tim', 'mach', 'huyet ap', 'dot quy', 'tieu duong', 'gan', 'than', 'chay than', 'soi than', 'phoi', 'hen', 'suyen',
    'da day', 'ruot', 'ruot thua', 'tri', 'dai trang', 'tieu hoa', 'noi soi',
    'ung thu', 'khoi u', 'buou', 'xa tri', 'hoa tri', 'hiem ngheo',
    'thai', 'sinh', 'de', 'san', 'phu khoa', 'nhi', 'tre em', 'tiem chung', 'vac xin',
    'tai', 'mui', 'hong', 'xoang', 'amidan', 'da lieu', 'di ung', 'nam da', 'man ngua', 'bo',
    'cap cuu', 'noi tru', 'ngoai tru', 'xet nghiem', 'chup x quang', 'mri', 'ct', 'sieu am',
    'thuoc', 'vat tu', 'bhyt', 'bao hiem', 'tham my', 'lam dep', 'suc khoe', 'dinh ky', 'tong quat',
    'nhuc', 'chong mat', 'mat ngu', 'tam than', 'tram cam', 'covid', 'cum', 'sot xuat huyet', 'tay chan mieng',
    'suy tim', 'suy than', 'suy ho hap', 'bong', 'vet thuong', 'khau', 'nep oc', 'thay khop', 'dat stent'
];

function kiemTraYTeHopLeLocal(tuKhoa) {
    const t = normalizeText(tuKhoa);
    if (!t || t.length < 2) return false;
    return TU_KHOA_Y_TE_HOP_LE.some(kw => {
        const re = new RegExp(`(?:^|\\s)${kw.replace(/\s+/g, '\\s+')}(?:$|\\s)`);
        return re.test(t) || (kw.length >= 4 && t.includes(kw));
    });
}

async function phanTichBenhBangAI(tuKhoa) {
    const prompt = `Bạn là chuyên gia Luật BHYT Việt Nam (Điều 21, 22, 23, 28).
Người dùng vừa nhập nội dung: "${tuKhoa}".

NHIỆM VỤ QUAN TRỌNG NHẤT:
Bước 1: Kiểm tra xem "${tuKhoa}" có thực sự là tên bệnh lý, triệu chứng sức khỏe, thủ thuật/phẫu thuật y tế, dịch vụ khám chữa bệnh (kể cả thẩm mỹ, khám tổng quát, cận thị) hay câu hỏi về quyền lợi BHYT không.
- Nếu là tên người nổi tiếng/streamer/ca sĩ (VD: Độ Mixi, Sơn Tùng...), đồ ăn, giải trí, game, bóng đá, thời tiết, từ tục tĩu, chuỗi vô nghĩa hoặc chủ đề KHÔNG liên quan đến y tế & BHYT -> BẮT BUỘC đặt "la_y_te_hop_le": false!
- Nếu là bệnh, triệu chứng, khám chữa bệnh hoặc dịch vụ y tế -> đặt "la_y_te_hop_le": true.

Trả về DUY NHẤT 1 JSON hợp lệ:
{
  "la_y_te_hop_le": true hoặc false,
  "ly_do_khong_phu_hop": "Giải thích ngắn gọn nếu la_y_te_hop_le là false, ngược lại để chuỗi rỗng",
  "ten_benh": "Tên bệnh/phẫu thuật chuẩn hóa tiếng Việt",
  "duoc_chi_tra": true hoặc false,
  "la_phau_thuat": true hoặc false,
  "la_benh_hiem_ngheo": true hoặc false,
  "chuyen_khoa": "mat | chan_thuong | ung_buou | san | tim | nhi | da_khoa",
  "chi_phi_du_kien": số nguyên VNĐ ước tính thực tế (VD: 14000000),
  "ly_do_quy_dinh": "Giải thích súc tích 1-2 câu theo Luật BHYT (kèm lưu ý vật tư ngoài danh mục hoặc loại trừ Điều 23 nếu có)",
  "dieu_luat_tham_chieu": "Điều 21 và Điều 22 Luật BHYT (hoặc Điều 23 nếu không chi trả)"
}`;

    const gem = await callGeminiJSON({
        contents: [{ role: 'user', parts: [{ text: prompt }] }],
        temperature: 0.1
    });

    if (gem?.parsed) {
        if (gem.parsed.la_y_te_hop_le === false) {
            return {
                khong_phu_hop_y_te: true,
                thong_bao_khong_phu_hop: `Từ ngữ "${tuKhoa}" không phù hợp hoặc không liên quan đến bệnh lý và chính sách Y tế / BHYT. ${gem.parsed.ly_do_khong_phu_hop ? `(${gem.parsed.ly_do_khong_phu_hop}) ` : ''}Vui lòng nhập tên bệnh, triệu chứng hoặc dịch vụ khám chữa bệnh cụ thể.`
            };
        }
        if (gem.parsed.ten_benh) {
            const normAll = normalizeText(`${tuKhoa} ${gem.parsed.ten_benh}`);
            const autoPhauThuat = Boolean(gem.parsed.la_phau_thuat) || /\b(mo|phau thuat|gay xuong|day chang|nep oc|thay khop|phaco)\b/.test(normAll);
            return {
                ma_benh: 'AI_' + Date.now(),
                ten_benh: gem.parsed.ten_benh,
                duoc_chi_tra: Boolean(gem.parsed.duoc_chi_tra),
                la_phau_thuat: autoPhauThuat,
                la_benh_hiem_ngheo: Boolean(gem.parsed.la_benh_hiem_ngheo),
                chuyen_khoa: gem.parsed.chuyen_khoa || 'da_khoa',
                chi_phi_du_kien: Number(gem.parsed.chi_phi_du_kien) || 6000000,
                ly_do_quy_dinh: gem.parsed.ly_do_quy_dinh || 'Được BHYT chi trả theo phạm vi quy định.',
                dieu_luat_tham_chieu: gem.parsed.dieu_luat_tham_chieu || 'Điều 21 & 22 Luật BHYT'
            };
        }
    }

    // Bộ lọc dự phòng cục bộ nếu Gemini tạm gián đoạn
    if (!kiemTraYTeHopLeLocal(tuKhoa)) {
        return {
            khong_phu_hop_y_te: true,
            thong_bao_khong_phu_hop: `Từ ngữ "${tuKhoa}" không phù hợp với chính sách Y tế & Bảo hiểm Y tế. Vui lòng nhập tên bệnh, triệu chứng hoặc dịch vụ khám chữa bệnh (VD: mổ mắt, gãy xương chân, viêm ruột thừa, khám thai...).`
        };
    }

    const t = normalizeText(tuKhoa);
    if (t.includes('can thi') || t.includes('lasik') || t.includes('khuc xa')) {
        return {
            ma_benh: 'AI_MAT_LOAITRU',
            ten_benh: `Phẫu thuật tật khúc xạ / Cận thị (${tuKhoa})`,
            duoc_chi_tra: false, la_phau_thuat: true, la_benh_hiem_ngheo: false, chuyen_khoa: 'mat',
            chi_phi_du_kien: 22000000,
            ly_do_quy_dinh: 'Điều trị cận thị, lác và tật khúc xạ của mắt cho người từ đủ 18 tuổi trở lên thuộc trường hợp KHÔNG được Quỹ BHYT chi trả.',
            dieu_luat_tham_chieu: 'Điều 23 Luật BHYT'
        };
    }
    if (t.includes('mo mat') || t.includes('thuy tinh the') || t.includes('phaco') || t.includes('cuom')) {
        return {
            ma_benh: 'AI_MAT',
            ten_benh: 'Phẫu thuật mắt bệnh lý (Đục thủy tinh thể / Phaco)',
            duoc_chi_tra: true, la_phau_thuat: true, la_benh_hiem_ngheo: false, chuyen_khoa: 'mat',
            chi_phi_du_kien: 14000000,
            ly_do_quy_dinh: 'Phẫu thuật mắt do bệnh lý (đục thủy tinh thể, tăng nhãn áp...) được Quỹ BHYT chi trả theo Điều 21 & 22. Lưu ý: Thủy tinh thể nhân tạo cao cấp ngoài danh mục phải tự đồng chi trả; mổ cận thị từ 18 tuổi không thuộc phạm vi chi trả (Điều 23).',
            dieu_luat_tham_chieu: 'Điều 21 và Điều 22 Luật BHYT'
        };
    }
    if (t.includes('gay xuong') || t.includes('xuong chan') || t.includes('xuong tay') || t.includes('nep oc') || t.includes('day chang')) {
        return {
            ma_benh: 'AI_XUONG',
            ten_benh: `Phẫu thuật chấn thương chỉnh hình (${tuKhoa})`,
            duoc_chi_tra: true, la_phau_thuat: true, la_benh_hiem_ngheo: false, chuyen_khoa: 'chan_thuong',
            chi_phi_du_kien: 18000000,
            ly_do_quy_dinh: 'Phẫu thuật kết hợp xương / tái tạo dây chằng là kỹ thuật ngoại khoa nằm trong danh mục được BHYT chi trả. Lưu ý: Nẹp vít đặc biệt, đinh nội tủy hoặc vật tư thay thế ngoài danh mục có thể phải đồng chi trả theo quy định Bộ Y tế.',
            dieu_luat_tham_chieu: 'Điều 21 và Điều 22 Luật BHYT'
        };
    }
    if (t.includes('da day') || t.includes('noi soi')) {
        return {
            ma_benh: 'AI_DADAY',
            ten_benh: `Khám & điều trị bệnh lý dạ dày (${tuKhoa})`,
            duoc_chi_tra: true, la_phau_thuat: false, la_benh_hiem_ngheo: false, chuyen_khoa: 'da_khoa',
            chi_phi_du_kien: 2500000,
            ly_do_quy_dinh: 'Khám, nội soi chẩn đoán bệnh lý dạ dày và thuốc điều trị trong danh mục được BHYT chi trả theo đúng tỷ lệ tuyến.',
            dieu_luat_tham_chieu: 'Điều 21 và Điều 22 Luật BHYT'
        };
    }
    const khongChiTra = t.includes('tham my') || t.includes('lam dep') || t.includes('tay trang') || t.includes('dinh ky');
    const laPhauThuat = t.includes('mo ') || t.startsWith('mo') || t.includes('phau thuat') || t.includes('day chang') || t.includes('gay');

    return {
        ma_benh: 'AI_GEN',
        ten_benh: `Khám & điều trị: ${tuKhoa}`,
        duoc_chi_tra: !khongChiTra,
        la_phau_thuat: laPhauThuat,
        la_benh_hiem_ngheo: t.includes('ung thu') || t.includes('hiem ngheo'),
        chuyen_khoa: 'da_khoa',
        chi_phi_du_kien: khongChiTra ? 15000000 : (laPhauThuat ? 15000000 : 3500000),
        ly_do_quy_dinh: khongChiTra
            ? 'Thuộc nhóm dịch vụ theo yêu cầu/thẩm mỹ, không nằm trong phạm vi thanh toán của quỹ BHYT.'
            : (laPhauThuat
                ? 'Thuộc danh mục điều trị/phẫu thuật được BHYT chi trả theo tuyến. Lưu ý: Chưa gồm vật tư kỹ thuật cao ngoài danh mục.'
                : 'Thuộc phạm vi khám chữa bệnh thông thường được quỹ BHYT chi trả tiền khám, giường bệnh và thuốc thiết yếu.'),
        dieu_luat_tham_chieu: khongChiTra ? 'Điều 23 Luật BHYT' : 'Điều 21 & 22 Luật BHYT'
    };
}

router.phanTichBenhBangAI = phanTichBenhBangAI;
module.exports = router;
