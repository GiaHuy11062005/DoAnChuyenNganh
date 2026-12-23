const { Pool } = require('pg');

const pool = new Pool({
    user: process.env.DB_USER,
    host: process.env.DB_HOST,
    database: process.env.DB_NAME,
    password: process.env.DB_PASSWORD,
    port: process.env.DB_PORT,
});

// 4 nhóm chuẩn phân loại đơn thư quyền lợi BHYT
const NHOM_QUYEN_LOI_CHUAN = [
    'Đề nghị thanh toán trực tiếp chi phí BHYT (Hoàn tiền)',
    'Yêu cầu thẩm định quyền lợi Phẫu thuật & Vật tư y tế',
    'Đề nghị xác nhận quyền lợi Bệnh hiểm nghèo / 5 năm liên tục',
    'Đề nghị gia hạn / Chuyển đổi thông tin thẻ BHYT'
];

function normalizeText(str) {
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

function timLuatTheoMa(laws, ma) {
    return laws.find(l => l.ma_dieu_luat === ma) || laws[0] || null;
}

function trichDoanBoiVang(luat, context) {
    if (!luat || !luat.noi_dung_quyen_loi) return '';
    const content = luat.noi_dung_quyen_loi;
    const sentences = content.split(/(?<=\.)\s+/).filter(Boolean);
    if (sentences.length <= 1) return content;

    const ctx = normalizeText(context || '');
    const checks = [
        ['trung uong', s => s.includes('trung uong')],
        ['tinh', s => s.includes('tuyen tinh')],
        ['ngoai tru', s => s.includes('tuyen tinh')],
        ['hiem ngheo', s => s.includes('hiem ngheo') || s.includes('benh hiem')],
        ['benh hiem', s => s.includes('hiem ngheo') || s.includes('benh hiem')],
        ['len thang', s => s.includes('hiem ngheo') || s.includes('benh hiem')],
        ['thong tuyen', s => s.includes('thong tuyen')],
        ['quan huyen', s => s.includes('thong tuyen')],
        ['5 nam', s => s.includes('5 nam')],
        ['cap cuu', s => s.includes('cap cuu')],
        ['hoan tien', s => s.includes('cap cuu')],
        ['thong tu 22', s => s.includes('cap cuu')]
    ];
    for (const [kw, pred] of checks) {
        if (ctx.includes(kw)) {
            const match = sentences.find(s => pred(normalizeText(s)));
            if (match) return match;
        }
    }
    return content;
}

function mapMaQuyenLoiSangMucHuong(maQL, fallbackMuc) {
    const code = String(maQL || '').trim();
    if (code === '1' || code === '2' || code === '5') return 100;
    if (code === '3') return 95;
    if (code === '4') return 80;
    return Number(fallbackMuc) || 80;
}

function xayDungQuyenLoiVssID(hoSo) {
    const maQL = String(hoSo?.ma_quyen_loi || (hoSo?.muc_huong_co_ban === 100 ? '2' : hoSo?.muc_huong_co_ban === 95 ? '3' : '4'));
    const mucHuong = Number(hoSo?.muc_huong_co_ban) || mapMaQuyenLoiSangMucHuong(maQL, 80);
    const noiDK = hoSo?.noi_dang_ky_kcb || 'Chưa đăng ký nơi KCB ban đầu';
    const du5Nam = Boolean(hoSo?.du_5_nam_lien_tuc);

    const moTaMa = {
        '1': 'Mã quyền lợi 1 — Hưởng 100% chi phí KCB (không áp dụng giới hạn tỷ lệ thanh toán một số thuốc/vật tư)',
        '2': 'Mã quyền lợi 2 — Hưởng 100% chi phí KCB trong phạm vi BHYT (Người có công, hộ nghèo, trẻ dưới 6 tuổi...)',
        '3': 'Mã quyền lợi 3 — Hưởng 95% chi phí KCB trong phạm vi BHYT (Người hưởng lương hưu, hộ cận nghèo...)',
        '4': 'Mã quyền lợi 4 — Hưởng 80% chi phí KCB trong phạm vi BHYT (Người lao động, hộ gia đình, HSSV...)',
        '5': 'Mã quyền lợi 5 — Hưởng 100% chi phí KCB (Lực lượng vũ trang, quân đội, công an)'
    }[maQL] || `Mã quyền lợi ${maQL} — Mức hưởng ${mucHuong}%`;

    return {
        maQuyenLoi: maQL,
        mucHuongCoBan: mucHuong,
        moTaDoiTuong: moTaMa,
        noiDangKyKcb: noiDK,
        du5NamLienTuc: du5Nam,
        danhSachQuyenLoi: [
            { nhom: 'Khám chữa bệnh Đúng tuyến', tyLe: `${mucHuong}%`, chiTiet: `Hưởng ${mucHuong}% tại nơi ĐK ban đầu (${noiDK}) và toàn bộ bệnh viện Tuyến Quận/Huyện toàn quốc (Thông tuyến huyện).` },
            { nhom: 'Khám chữa bệnh Trái tuyến Tuyến Tỉnh', tyLe: `Nội trú ${mucHuong}% • Ngoại trú 0%`, chiTiet: `Nội trú hưởng 100% mức hưởng thẻ (${mucHuong}%); khám ngoại trú trái tuyến hưởng 0%.` },
            { nhom: 'Khám chữa bệnh Trái tuyến Tuyến Trung ương', tyLe: `Nội trú ${Math.round(mucHuong * 0.4)}% • Ngoại trú 0%`, chiTiet: `Nội trú hưởng 40% mức hưởng thẻ (${Math.round(mucHuong * 0.4)}%); khám ngoại trú hưởng 0%.` },
            { nhom: 'Trường hợp Cấp cứu (Điều 28)', tyLe: `${mucHuong}%`, chiTiet: `Tiếp nhận tại mọi cơ sở y tế và hưởng trọn ${mucHuong}% như đúng tuyến khi xuất trình CCCD/VNeID hoặc thẻ BHYT trước khi ra viện.` },
            { nhom: 'Bệnh hiếm / Bệnh hiểm nghèo (Khoản 4 Điều 22)', tyLe: `${mucHuong}% (Lên thẳng tuyến trên)`, chiTiet: 'Lên thẳng Tuyến Tỉnh / Tuyến Trung ương không cần giấy chuyển tuyến, hưởng 100% mức hưởng thẻ.' },
            {
                nhom: 'Quyền lợi 5 năm liên tục',
                tyLe: du5Nam ? '✓ ĐÃ ĐẠT MỐC 5 NĂM' : 'Chưa đủ 5 năm liên tục',
                chiTiet: du5Nam
                    ? 'Đã đủ 5 năm liên tục: cùng chi trả trong năm > 6 tháng lương cơ sở được miễn cùng chi trả (hưởng 100%).'
                    : 'Đủ 5 năm liên tục và cùng chi trả trong năm > 6 tháng lương cơ sở sẽ được hưởng 100% chi phí.'
            }
        ]
    };
}

function suyLuanTuyenBenhVien(tenBV) {
    const nTen = normalizeText(tenBV || '');
    const twKeywords = [
        'cho ray', 'bach mai', 'viet duc', 'benh vien k', 'trung uong',
        'dai hoc y duoc', 'thong nhat', 'quan y 175', 'benh vien 108', 'benh vien 103',
        'nhi trung uong', 'phu san trung uong', 'e trung uong'
    ];
    if (twKeywords.some(k => nTen.includes(k))) {
        return { tuyen_kham: 'Tuyến Trung ương', ty_le_chi_tra_noi_tru: 40, ty_le_chi_tra_ngoai_tru: 0 };
    }
    const huyenKeywords = ['quan ', 'huyen ', 'thu duc', 'khu vuc', 'trung tam y te', 'da khoa binh thanh', 'da khoa go vap', 'da khoa tan phu', 'da khoa tan binh'];
    if (huyenKeywords.some(k => nTen.includes(k))) {
        return { tuyen_kham: 'Tuyến Quận/Huyện', ty_le_chi_tra_noi_tru: 100, ty_le_chi_tra_ngoai_tru: 100 };
    }
    const tinhKeywords = [
        'nhan dan', 'gia dinh', '115', 'ung buou', 'tu du', 'hung vuong',
        'nhi dong', 'nhiet doi', 'chan thuong chinh hinh', 'da khoa tinh',
        'binh dan', 'trung vuong', 'nguyen tri phuong', 'pham ngoc thach',
        'tai mui hong', 'mat tp', 'benh vien mat', 'da lieu', 'tam than',
        'saint paul', 'xanh pon', 'thanh nhan', 'da khoa thanh pho'
    ];
    if (tinhKeywords.some(k => nTen.includes(k))) {
        return { tuyen_kham: 'Tuyến Tỉnh/Thành phố', ty_le_chi_tra_noi_tru: 100, ty_le_chi_tra_ngoai_tru: 0 };
    }
    return { tuyen_kham: 'Tuyến Quận/Huyện', ty_le_chi_tra_noi_tru: 100, ty_le_chi_tra_ngoai_tru: 100 };
}

function phanLoaiHangCoSoYTe(benhVien = {}) {
    const normTen = normalizeText(benhVien.ten_benh_vien || '');
    const normTuyen = normalizeText(benhVien.tuyen_kham || '');
    const normHinhThuc = normalizeText(benhVien.hinh_thuc_to_chuc || '');

    // 1. Bệnh viện Quốc tế cao cấp (tự chủ giá dịch vụ cao; BHYT chỉ trả trên phần khung công lập tương đương)
    if (/\b(fv|vinmec|tam anh|quoc te city|cih|aih|quoc te my|hanh phuc|phuong nam|my duc|quoc te sai gon|sih)\b/.test(normTen)) {
        return {
            maHang: 'QUOC_TE_CAO_CAP',
            nhanHang: 'BV Quốc tế cao cấp',
            heSoKhungBHYT: 1.0,
            tyLeChenhLechDichVu: 1.35,
            moTaGia: 'Quỹ BHYT trả theo khung công lập tương đương; phần chênh lệch dịch vụ quốc tế người bệnh tự trả.'
        };
    }

    // 2. Bệnh viện Tư nhân / Ngoài công lập (Hoàn Mỹ, Gia An 115, Quốc tế Gia Định, Xuyên Á, Vạn Hạnh, An Sinh...)
    if (/\b(hoan my|gia an 115|quoc te gia dinh|quoc te|international|xuyen a|van hanh|an sinh|trieu an|nam sai gon|minh anh|hong duc|sai gon ito|mat sai gon|mat viet nga|viet phap|tri duc|tam duc|thao dien|tnhh|co phan|tu nhan)\b/.test(normTen)) {
        return {
            maHang: 'TU_NHAN_DA_KHOA',
            nhanHang: 'BV Tư nhân',
            heSoKhungBHYT: 1.0,
            tyLeChenhLechDichVu: 0.6,
            moTaGia: 'Quỹ BHYT trả theo khung giá công lập Hạng II; phần chênh lệch giá dịch vụ ngoài công lập người bệnh tự trả.'
        };
    }

    // 3. Trung tâm Y tế / Trạm Y tế / Hạng III-IV (khung giá BHYT thấp nhất theo TT 22/2023/TT-BYT)
    if (normTen.includes('trung tam y te') || normTen.includes('tram y te') || normHinhThuc.includes('trung tam y te') || normTuyen.includes('xa')) {
        return {
            maHang: 'CONG_LAP_HANG_3_TTYT',
            nhanHang: 'TT Y tế / Hạng III',
            heSoKhungBHYT: 0.85,
            tyLeChenhLechDichVu: 0,
            moTaGia: 'Áp dụng khung giá BHYT công lập Hạng III/IV theo Thông tư 22/2023/TT-BYT (chi phí thấp nhất).'
        };
    }

    // 4. Bệnh viện Công lập Hạng Đặc biệt / Hạng I (Tuyến Trung ương, Tuyến Tỉnh/TP)
    if (normTuyen.includes('trung uong') || normTuyen.includes('tinh') || normTuyen.includes('thanh pho')
        || /\b(cho ray|dai hoc y duoc|nhan dan 115|nhan dan gia dinh|tu du|hung vuong|nhi dong|ung buou|binh dan|chan thuong chinh hinh|mat tp|tai mui hong|thong nhat|quan y 175|trung vuong|nguyen tri phuong|pham ngoc thach|nhiet doi|vien tim|da lieu)\b/.test(normTen)) {
        return {
            maHang: 'CONG_LAP_HANG_DB_1',
            nhanHang: 'Công lập Hạng I / Đặc biệt',
            heSoKhungBHYT: 1.15,
            tyLeChenhLechDichVu: 0,
            moTaGia: 'Áp dụng khung giá BHYT công lập Hạng I / Đặc biệt theo Thông tư 22/2023/TT-BYT & TT 21/2024/TT-BYT.'
        };
    }

    // 5. Bệnh viện Công lập Hạng II (Bệnh viện Quận/Huyện, Khu vực Thủ Đức, Lê Văn Thịnh...)
    return {
        maHang: 'CONG_LAP_HANG_2',
        nhanHang: 'Công lập Hạng II',
        heSoKhungBHYT: 1.0,
        tyLeChenhLechDichVu: 0,
        moTaGia: 'Áp dụng khung giá BHYT công lập Hạng II theo Thông tư 22/2023/TT-BYT & TT 21/2024/TT-BYT.'
    };
}

function lamTron10k(n) {
    const val = Number(n) || 0;
    if (val <= 0) return 0;
    return Math.max(10000, Math.round(val / 10000) * 10000);
}

function tinhQuyenLoiBHYT({ hoSo, benh, benhVien, hinhThuc = 'NOI_TRU', laCapCuu = false, laws = [] }) {
    const mucHuongThe = Number(hoSo?.muc_huong_co_ban) || 80;
    const noiDkBanDau = hoSo?.noi_dang_ky_kcb || 'Chưa có thông tin nơi ĐK KCB ban đầu';

    const normBV = normalizeText(benhVien.ten_benh_vien);
    const normDK = normalizeText(hoSo?.noi_dang_ky_kcb || '');
    const laNoiDangKyBanDau = Boolean(normDK && (normBV.includes(normDK) || normDK.includes(normBV)));

    const tuyenNorm = normalizeText(benhVien.tuyen_kham);
    const laTuyenHuyen = tuyenNorm.includes('huyen') || tuyenNorm.includes('quan') || tuyenNorm.includes('xa');
    const laTuyenTinh = tuyenNorm.includes('tinh') || tuyenNorm.includes('thanh pho');
    const laTuyenTW = tuyenNorm.includes('trung uong');

    const laPhauThuat = Boolean(benh.la_phau_thuat) || /\b(phau thuat|mo|thay khop|gay xuong|day chang|nep oc|ket hop xuong|phaco)\b/i.test(normalizeText(benh.ten_benh));
    const laBenhHiemNgheo = Boolean(benh.la_benh_hiem_ngheo) || /ung thu|hiem ngheo|chay than|benh hiem/i.test(normalizeText(benh.ten_benh));
    const isNgoaiTru = hinhThuc === 'NGOAI_TRU';

    let nhanTuyen = 'Trái tuyến';
    let chiTietTuyen = '';
    let tyLeTuyen = 0;
    let maLuatChon = 'LUAT_22';
    let contextBoiVang = '';
    let aiGoiYTheoBenhVien = '';

    if (laCapCuu) {
        nhanTuyen = 'Đúng tuyến';
        tyLeTuyen = 100;
        chiTietTuyen = 'Trường hợp Cấp cứu — hưởng quyền lợi đúng tuyến tại mọi cơ sở y tế (Điều 28 Luật BHYT)';
        maLuatChon = 'LUAT_28';
        contextBoiVang = 'cap cuu';
        aiGoiYTheoBenhVien = `Tại ${benhVien.ten_benh_vien}: Trường hợp nhập viện cấp cứu được hưởng trọn ${mucHuongThe}% như đúng tuyến. Bạn chỉ cần xuất trình CCCD/VNeID hoặc thẻ BHYT trước khi ra viện để được thanh toán ngay.`;
    } else if (laNoiDangKyBanDau) {
        nhanTuyen = 'Đúng tuyến';
        tyLeTuyen = 100;
        chiTietTuyen = `Khám đúng nơi đăng ký KCB ban đầu (${noiDkBanDau})`;
        maLuatChon = laPhauThuat ? 'LUAT_21' : 'LUAT_22';
        contextBoiVang = 'dung tuyen';
        aiGoiYTheoBenhVien = `Tại ${benhVien.ten_benh_vien}: Đây là nơi đăng ký khám chữa bệnh ban đầu trên thẻ BHYT của bạn nên được hưởng đủ ${mucHuongThe}% cho cả khám ngoại trú và điều trị nội trú (Điều 22 Luật BHYT).`;
    } else if (laTuyenHuyen) {
        nhanTuyen = 'Đúng tuyến';
        tyLeTuyen = 100;
        chiTietTuyen = 'Thông tuyến Quận/Huyện toàn quốc (hưởng 100% mức hưởng thẻ cho cả nội trú & ngoại trú)';
        maLuatChon = 'LUAT_22_TRAI_TUYEN';
        contextBoiVang = 'thong tuyen quan huyen';
        aiGoiYTheoBenhVien = `Tại ${benhVien.ten_benh_vien}: Dù khác nơi đăng ký ban đầu (${noiDkBanDau}), cơ sở này thuộc Tuyến Quận/Huyện nên được thông tuyến toàn quốc — hưởng đủ ${mucHuongThe}% cả nội trú và ngoại trú mà không cần giấy chuyển tuyến.`;
    } else if (laBenhHiemNgheo) {
        nhanTuyen = 'Đúng tuyến';
        tyLeTuyen = 100;
        chiTietTuyen = 'Bệnh hiếm / Bệnh hiểm nghèo được lên thẳng tuyến trên không cần giấy chuyển tuyến (Khoản 4 Điều 22)';
        maLuatChon = 'LUAT_22_TRAI_TUYEN';
        contextBoiVang = 'hiem ngheo benh hiem len thang';
        aiGoiYTheoBenhVien = `Tại ${benhVien.ten_benh_vien}: "${benh.ten_benh}" thuộc nhóm bệnh hiếm/hiểm nghèo nên bạn được đi thẳng lên ${benhVien.tuyen_kham} không cần giấy chuyển tuyến và hưởng đủ ${mucHuongThe}%.`;
    } else if (laTuyenTinh) {
        nhanTuyen = 'Trái tuyến';
        maLuatChon = 'LUAT_22_TRAI_TUYEN';
        contextBoiVang = 'tinh ngoai tru';
        if (isNgoaiTru) {
            tyLeTuyen = Number(benhVien.ty_le_chi_tra_ngoai_tru) || 0;
            chiTietTuyen = 'Trái tuyến Tuyến Tỉnh — Khám ngoại trú không được quỹ BHYT chi trả (0%)';
            aiGoiYTheoBenhVien = `Lưu ý tại ${benhVien.ten_benh_vien}: Khám ngoại trú trái tuyến tại Tuyến Tỉnh không được BHYT chi trả (0%). Bạn nên xin Giấy chuyển tuyến từ ${noiDkBanDau} hoặc chỉ hưởng khi nhập viện điều trị nội trú.`;
        } else {
            tyLeTuyen = Number(benhVien.ty_le_chi_tra_noi_tru) || 100;
            chiTietTuyen = `Trái tuyến Tuyến Tỉnh — Điều trị nội trú hưởng ${tyLeTuyen}% mức hưởng thẻ (${mucHuongThe}%)`;
            aiGoiYTheoBenhVien = `Tại ${benhVien.ten_benh_vien}: Điều trị nội trú trái tuyến Tuyến Tỉnh vẫn được Quỹ BHYT chi trả ${Math.round(mucHuongThe * tyLeTuyen / 100)}% chi phí theo mức thẻ (khám ngoại trú không được chi trả).`;
        }
    } else if (laTuyenTW) {
        nhanTuyen = 'Trái tuyến';
        maLuatChon = 'LUAT_22_TRAI_TUYEN';
        contextBoiVang = 'trung uong';
        if (isNgoaiTru) {
            tyLeTuyen = Number(benhVien.ty_le_chi_tra_ngoai_tru) || 0;
            chiTietTuyen = 'Trái tuyến Tuyến Trung ương — Khám ngoại trú không được chi trả (0%)';
            aiGoiYTheoBenhVien = `Lưu ý tại ${benhVien.ten_benh_vien}: Khám ngoại trú trái tuyến tại Tuyến Trung ương không được BHYT chi trả (0%). Bạn hãy xin Giấy chuyển tuyến từ ${noiDkBanDau} để được hưởng đủ ${mucHuongThe}%.`;
        } else {
            tyLeTuyen = Number(benhVien.ty_le_chi_tra_noi_tru) || 40;
            chiTietTuyen = `Trái tuyến Tuyến Trung ương — Điều trị nội trú hưởng ${tyLeTuyen}% mức hưởng thẻ`;
            aiGoiYTheoBenhVien = `Lưu ý tại ${benhVien.ten_benh_vien}: Tự đến điều trị nội trú trái tuyến Tuyến Trung ương chỉ được BHYT chi trả ${tyLeTuyen}% × ${mucHuongThe}% = ${Math.round(mucHuongThe * tyLeTuyen / 100)}% chi phí. Bạn nên xin Giấy chuyển tuyến để được hưởng đủ ${mucHuongThe}%.`;
        }
    } else {
        nhanTuyen = 'Trái tuyến';
        tyLeTuyen = isNgoaiTru ? (Number(benhVien.ty_le_chi_tra_ngoai_tru) || 0) : (Number(benhVien.ty_le_chi_tra_noi_tru) || 0);
        chiTietTuyen = `Đối chiếu theo tuyến ${benhVien.tuyen_kham}`;
        maLuatChon = 'LUAT_22_TRAI_TUYEN';
        aiGoiYTheoBenhVien = `Tại ${benhVien.ten_benh_vien}: Bạn nhớ mang theo CCCD/VNeID hoặc giấy chuyển tuyến (nếu có) để được hưởng đầy đủ quyền lợi BHYT.`;
    }

    let trangThai = 'ĐẠT ĐIỀU KIỆN';
    let tyLeBHYT = Math.round((mucHuongThe * tyLeTuyen) / 100);
    let congThucTyLe = `${tyLeTuyen}% tỷ lệ tuyến × ${mucHuongThe}% mức hưởng thẻ = ${tyLeBHYT}%`;

    if (!benh.duoc_chi_tra) {
        trangThai = 'KHÔNG CHI TRẢ';
        tyLeBHYT = 0;
        congThucTyLe = '0% (Không thuộc phạm vi chi trả theo Điều 23 Luật BHYT)';
        maLuatChon = 'LUAT_23';
        contextBoiVang = 'khong chi tra';
        aiGoiYTheoBenhVien = `Lưu ý tại ${benhVien.ten_benh_vien}: "${benh.ten_benh}" không thuộc phạm vi thanh toán của Quỹ BHYT (Điều 23 Luật BHYT) nên người bệnh tự chi trả 100%.`;
    } else if (tyLeBHYT <= 0) {
        trangThai = 'KHÔNG CHI TRẢ';
        congThucTyLe = '0% (Khám ngoại trú trái tuyến tại tuyến Tỉnh/Trung ương)';
    }

    const hangCoSo = phanLoaiHangCoSoYTe(benhVien);
    const chiPhiGoc = Number(benh.chi_phi_du_kien) || 0;
    const chiPhiKhungBHYT = lamTron10k(chiPhiGoc * hangCoSo.heSoKhungBHYT);
    const chenhLechDichVu = hangCoSo.tyLeChenhLechDichVu > 0
        ? lamTron10k(chiPhiGoc * hangCoSo.tyLeChenhLechDichVu)
        : 0;
    const chiPhiDuKien = chiPhiKhungBHYT + chenhLechDichVu;
    // Quỹ BHYT CHỈ chi trả trên phần khung giá BHYT (không trả phần chênh lệch dịch vụ tư nhân/quốc tế)
    const tienBHYTTra = Math.round((chiPhiKhungBHYT * tyLeBHYT) / 100);
    const tienCungChiTraBHYT = chiPhiKhungBHYT - tienBHYTTra;
    const tienDanTuTra = tienCungChiTraBHYT + chenhLechDichVu;

    const canhBaoPhauThuat = (laPhauThuat && benh.duoc_chi_tra)
        ? 'Cảnh báo ca mổ / phẫu thuật: Dự toán chi phí trên CHƯA BAO GỒM thiết bị y tế tiêu hao ngoài danh mục BHYT, thuốc đặc trị ngoài danh mục hoặc dịch vụ kỹ thuật cao theo yêu cầu.'
        : null;

    const luatDanChung = timLuatTheoMa(laws, benh.duoc_chi_tra ? maLuatChon : 'LUAT_23');
    const doanBoiVang = trichDoanBoiVang(luatDanChung, contextBoiVang);

    return {
        benh, benhVien,
        hinhThuc: isNgoaiTru ? 'NGOAI_TRU' : 'NOI_TRU',
        laCapCuu: Boolean(laCapCuu),
        trangThai, nhanTuyen, chiTietTuyen,
        mucHuongThe, tyLeTuyen, tyLeBHYT, congThucTyLe,
        hangCoSoYTe: hangCoSo.maHang,
        nhanHangCoSo: hangCoSo.nhanHang,
        moTaGiaHangCoSo: hangCoSo.moTaGia,
        chiPhiKhungBHYT, chenhLechDichVu,
        chiPhiDuKien, tienBHYTTra, tienCungChiTraBHYT, tienDanTuTra,
        laPhauThuat, laBenhHiemNgheo, canhBaoPhauThuat,
        aiGoiYTheoBenhVien, luatDanChung, doanBoiVang
    };
}

function tinhDiemChuyenKhoa(benh, benhVien) {
    // Chỉ xét tên bệnh + chuyên khoa (không quét ly_do_quy_dinh tránh khớp nhầm từ "tại" -> "tai mũi họng")
    const nb = normalizeText(`${benh.ten_benh || ''} ${benh.chuyen_khoa || ''}`);
    const nv = normalizeText(benhVien.ten_benh_vien || '');
    const ck = normalizeText(benh.chuyen_khoa || '');

    if ((ck === 'mat' || /\b(mat|thuy tinh the|phaco|cuom|khuc xa)\b/.test(nb)) && /\bmat\b/.test(nv) && !nv.includes('rang ham mat')) return 35;
    if ((ck === 'chan thuong' || /\b(xuong|khop|day chang|chan thuong|nep oc|chinh hinh)\b/.test(nb)) && (nv.includes('chan thuong chinh hinh') || nv.includes('cho ray') || nv.includes('115') || nv.includes('nguyen tri phuong') || nv.includes('an binh'))) return 35;
    if ((ck === 'ung buou' || /\b(ung thu|buou)\b/.test(nb)) && nv.includes('ung buou')) return 35;
    if ((ck === 'san' || /\b(sinh|thai|san phu|phu khoa)\b/.test(nb)) && (nv.includes('tu du') || nv.includes('hung vuong') || nv.includes('phu san'))) return 35;
    if ((ck === 'tim' || /\b(tim mach|mach vanh|nhip tim)\b/.test(nb)) && (nv.includes('tim') || nv.includes('115'))) return 35;
    if (/\b(tai mui hong|viem xoang|amidan)\b/.test(nb) && nv.includes('tai mui hong')) return 35;
    if (/\b(da lieu|ngoai da)\b/.test(nb) && nv.includes('da lieu')) return 35;
    if (/\b(rang ham mat|nho rang|rang khon)\b/.test(nb) && nv.includes('rang ham mat')) return 35;
    if ((ck === 'nhi' || /\b(tre em|nhi khoa)\b/.test(nb)) && nv.includes('nhi dong')) return 35;

    // Bệnh viện đa khoa / nhân dân phù hợp xử lý tổng quát tốt hơn bệnh viện chuyên khoa khác
    if (nv.includes('da khoa') || nv.includes('nhan dan') || nv.includes('nguyen tri phuong') || nv.includes('an binh') || nv.includes('thong nhat') || nv.includes('binh dan') || nv.includes('dai hoc y duoc') || nv.includes('cho ray')) return 15;
    if (nv.includes('benh vien quan') || nv.includes('benh vien huyen') || nv.includes('benh vien thanh pho')) return 12;
    if (nv.includes('trung tam y te')) return 5;
    return 0;
}

function taoVanBanPreviewChinhSach(item, hoSo, laws = []) {
    const bv = item.benhVien;
    const benh = item.benh;
    const mucThe = item.mucHuongThe || 80;
    const noiDK = hoSo?.noi_dang_ky_kcb || 'Nơi ĐK KCB ban đầu';
    const tuyenNorm = normalizeText(bv.tuyen_kham);
    const fmt = (n) => new Intl.NumberFormat('vi-VN').format(Number(n) || 0) + ' đ';

    const luat21 = timLuatTheoMa(laws, 'LUAT_21');
    const luat22 = timLuatTheoMa(laws, 'LUAT_22');
    const luat22TT = timLuatTheoMa(laws, 'LUAT_22_TRAI_TUYEN');
    const luat23 = timLuatTheoMa(laws, 'LUAT_23');
    const luat28 = timLuatTheoMa(laws, 'LUAT_28');

    const isTuyenHuyen = tuyenNorm.includes('huyen') || tuyenNorm.includes('quan') || tuyenNorm.includes('xa');
    const isTuyenTinh = tuyenNorm.includes('tinh') || tuyenNorm.includes('thanh pho');
    const isTuyenTW = tuyenNorm.includes('trung uong');
    const isDungNoiDK = normalizeText(bv.ten_benh_vien).includes(normalizeText(noiDK)) || (noiDK && normalizeText(noiDK).includes(normalizeText(bv.ten_benh_vien)));
    const isMat = normalizeText(benh.ten_benh).includes('mat') || normalizeText(benh.ten_benh).includes('thuy tinh');

    // Xác định chính xác câu cần bôi vàng cho bệnh viện này
    let dongQuyenLoiBV = '';
    if (!benh.duoc_chi_tra) {
        dongQuyenLoiBV = `Dịch vụ "${benh.ten_benh}" KHÔNG thuộc phạm vi chi trả của Quỹ BHYT theo Điều 23 Luật BHYT (Quỹ trả 0%, người bệnh tự thanh toán 100%).`;
    } else if (item.laCapCuu) {
        dongQuyenLoiBV = `Tại ${bv.ten_benh_vien}, trường hợp Cấp cứu được hưởng đúng tuyến ${item.tyLeBHYT}% (${fmt(item.tienBHYTTra)}) theo Điều 28 Luật BHYT khi xuất trình CCCD/VNeID hoặc thẻ BHYT trước khi ra viện.`;
    } else if (isDungNoiDK) {
        dongQuyenLoiBV = `Tại ${bv.ten_benh_vien} (trùng Nơi ĐK KCB ban đầu "${noiDK}"), bạn được hưởng ĐÚNG TUYẾN ${item.tyLeBHYT}% (Quỹ trả ${fmt(item.tienBHYTTra)}, bạn tự trả ${fmt(item.tienDanTuTra)}) cho cả nội trú và ngoại trú.`;
    } else if (isTuyenHuyen) {
        dongQuyenLoiBV = `Tại ${bv.ten_benh_vien} (${bv.tuyen_kham}), áp dụng chính sách THÔNG TUYẾN QUẬN/HUYỆN TOÀN QUỐC theo Điều 22 Luật BHYT: hưởng trọn ${item.tyLeBHYT}% (Quỹ trả ${fmt(item.tienBHYTTra)}) cả nội trú lẫn ngoại trú không cần giấy chuyển tuyến.`;
    } else if (item.laBenhHiemNgheo) {
        dongQuyenLoiBV = `Tại ${bv.ten_benh_vien} (${bv.tuyen_kham}), "${benh.ten_benh}" thuộc danh mục bệnh hiếm/hiểm nghèo được LÊN THẲNG TUYẾN TRÊN không cần giấy chuyển tuyến, hưởng trọn ${item.tyLeBHYT}% (Quỹ trả ${fmt(item.tienBHYTTra)}).`;
    } else if (isTuyenTinh) {
        dongQuyenLoiBV = item.hinhThuc === 'NGOAI_TRU'
            ? `Tại ${bv.ten_benh_vien} (Trái tuyến ${bv.tuyen_kham}), khám NGOẠI TRÚ không được Quỹ BHYT chi trả (0%). Cần Giấy chuyển tuyến từ ${noiDK} hoặc chỉ định nhập viện NỘI TRÚ để hưởng ${mucThe}%.`
            : `Tại ${bv.ten_benh_vien} (Trái tuyến ${bv.tuyen_kham}), điều trị NỘI TRÚ được hưởng 100% mức hưởng thẻ = ${item.tyLeBHYT}% chi phí (Quỹ trả ${fmt(item.tienBHYTTra)}, tự trả ${fmt(item.tienDanTuTra)}); khám ngoại trú hưởng 0%.`;
    } else if (isTuyenTW) {
        dongQuyenLoiBV = item.hinhThuc === 'NGOAI_TRU'
            ? `Tại ${bv.ten_benh_vien} (Trái tuyến ${bv.tuyen_kham}), khám NGOẠI TRÚ hưởng 0%. Cần xin Giấy chuyển tuyến hợp lệ từ ${noiDK} để hưởng đúng tuyến ${mucThe}%.`
            : `Tại ${bv.ten_benh_vien} (Trái tuyến ${bv.tuyen_kham}), điều trị NỘI TRÚ hưởng 40% mức hưởng thẻ = ${item.tyLeBHYT}% chi phí (Quỹ trả ${fmt(item.tienBHYTTra)}, tự trả ${fmt(item.tienDanTuTra)}); nếu có Giấy chuyển tuyến sẽ tăng lên ${mucThe}%.`;
    } else {
        dongQuyenLoiBV = `Tại ${bv.ten_benh_vien}, mức hưởng BHYT ước tính là ${item.tyLeBHYT}% (Quỹ trả ${fmt(item.tienBHYTTra)}).`;
    }

    // Chỉ tổng hợp CÁC CHÍNH SÁCH LIÊN QUAN TRỰC TIẾP đến bệnh lý & bệnh viện này — TỰ ĐỘNG ẨN các điều luật không liên quan!
    const allCandidates = [
        {
            apDung: true,
            muc: 'Quyền lợi áp dụng trực tiếp tại cơ sở y tế đang chọn',
            noiDung: dongQuyenLoiBV,
            doanBoiVang: dongQuyenLoiBV,
            laTrongTam: true
        },
        {
            apDung: Boolean(benh.duoc_chi_tra),
            muc: `${luat21?.dieu_khoan || 'Điều 21 Luật BHYT - Phạm vi được hưởng'}`,
            noiDung: luat21?.noi_dung_quyen_loi || 'Người tham gia BHYT được quỹ BHYT chi trả chi phí khám bệnh, chữa bệnh, phục hồi chức năng, khám thai định kỳ, sinh con; chi phí thuốc, hóa chất, vật tư y tế, dịch vụ kỹ thuật và phẫu thuật nằm trong danh mục do Bộ Y tế ban hành (không bao gồm vật tư tiêu hao ngoài danh mục).',
            doanBoiVang: item.laPhauThuat
                ? 'chi phí thuốc, hóa chất, vật tư y tế, dịch vụ kỹ thuật và phẫu thuật nằm trong danh mục do Bộ Y tế ban hành (không bao gồm vật tư tiêu hao ngoài danh mục).'
                : 'chi phí khám bệnh, chữa bệnh, phục hồi chức năng',
            laTrongTam: Boolean(item.laPhauThuat)
        },
        {
            apDung: Boolean(benh.duoc_chi_tra && (isDungNoiDK || hoSo?.du_5_nam_lien_tuc)),
            muc: `${luat22?.dieu_khoan || 'Điều 22 Luật BHYT - Mức hưởng theo đối tượng & 5 năm liên tục'}`,
            noiDung: luat22?.noi_dung_quyen_loi || 'Mức hưởng BHYT đúng tuyến là 80%, 95%, 100% tùy đối tượng; đủ 5 năm liên tục vượt 6 tháng lương cơ sở hưởng 100%.',
            doanBoiVang: hoSo?.du_5_nam_lien_tuc
                ? 'Người tham gia BHYT đủ 5 năm liên tục trở lên và có số tiền cùng chi trả trong năm lớn hơn 6 tháng lương cơ sở được hưởng 100% chi phí trong phạm vi quy định.'
                : trichDoanBoiVang(luat22, 'dung tuyen'),
            laTrongTam: Boolean(isDungNoiDK || hoSo?.du_5_nam_lien_tuc)
        },
        {
            apDung: Boolean(benh.duoc_chi_tra && !isDungNoiDK && !item.laCapCuu),
            muc: `${luat22TT?.dieu_khoan || 'Khoản 3, 4 Điều 22 Luật BHYT - Đúng tuyến / Trái tuyến'}`,
            noiDung: luat22TT?.noi_dung_quyen_loi || '',
            doanBoiVang: trichDoanBoiVang(
                luat22TT,
                isTuyenHuyen ? 'thong tuyen quan huyen' : (item.laBenhHiemNgheo ? 'hiem ngheo' : (isTuyenTW ? 'trung uong' : 'tinh'))
            ),
            laTrongTam: Boolean(!isDungNoiDK && !item.laCapCuu)
        },
        {
            apDung: Boolean(!benh.duoc_chi_tra || isMat || item.laPhauThuat),
            muc: `${luat23?.dieu_khoan || 'Điều 23 Luật BHYT - Các trường hợp không được hưởng'}`,
            noiDung: luat23?.noi_dung_quyen_loi || '',
            doanBoiVang: !benh.duoc_chi_tra
                ? (normalizeText(benh.ten_benh).includes('tham my')
                    ? 'sử dụng dịch vụ thẩm mỹ'
                    : (normalizeText(benh.ten_benh).includes('suc khoe') || normalizeText(benh.ten_benh).includes('tong quat')
                        ? 'khám sức khỏe định kỳ không nhằm mục đích điều trị bệnh lý'
                        : (isMat ? 'điều trị lác, cận thị và tật khúc xạ của mắt cho người từ đủ 18 tuổi trở lên' : (luat23?.noi_dung_quyen_loi || ''))))
                : (isMat ? 'điều trị lác, cận thị và tật khúc xạ của mắt cho người từ đủ 18 tuổi trở lên' : 'vật tư y tế thay thế ngoài danh mục'),
            laTrongTam: Boolean(!benh.duoc_chi_tra || isMat)
        },
        {
            apDung: Boolean(item.laCapCuu),
            muc: `${luat28?.dieu_khoan || 'Điều 28 Luật BHYT - Thủ tục cấp cứu'}`,
            noiDung: luat28?.noi_dung_quyen_loi || '',
            doanBoiVang: trichDoanBoiVang(luat28, 'cap cuu'),
            laTrongTam: Boolean(item.laCapCuu)
        }
    ];

    const cacMucChinhSach = allCandidates
        .filter(c => c.apDung && c.noiDung)
        .map((c, idx) => ({
            muc: `Mục ${idx + 1}. ${c.muc}`,
            noiDung: c.noiDung,
            doanBoiVang: c.doanBoiVang,
            laTrongTam: c.laTrongTam
        }));
    const soMucAn = allCandidates.length - cacMucChinhSach.length;

    return {
        tieuDeVanBan: `CHÍNH SÁCH Y TẾ & QUYỀN LỢI BHYT — ${bv.ten_benh_vien.toUpperCase()}`,
        tomTatApDung: `${benh.ten_benh} • ${bv.ten_benh_vien} (${bv.tuyen_kham}) • ${item.nhanTuyen} • BHYT trả ${item.tyLeBHYT}% (${fmt(item.tienBHYTTra)})`,
        soTrangThamChieu: `Trang ${item.luatDanChung?.so_trang || 14} • Công báo Luật BHYT`,
        maDieuLuatChinh: item.luatDanChung?.ma_dieu_luat || 'LUAT_22',
        dieuKhoanChinh: item.luatDanChung?.dieu_khoan || 'Điều 21, 22 Luật BHYT',
        ghiChuPhauThuat: item.canhBaoPhauThuat,
        soMucHienThi: cacMucChinhSach.length,
        soMucAn,
        tomTatLocChinhSach: `Đã tự động lọc ${cacMucChinhSach.length} điều khoản liên quan trực tiếp đến "${benh.ten_benh}" (ẩn ${soMucAn} chính sách không liên quan).`,
        cacMucChinhSach
    };
}

module.exports = {
    pool,
    NHOM_QUYEN_LOI_CHUAN,
    normalizeText,
    timLuatTheoMa,
    trichDoanBoiVang,
    mapMaQuyenLoiSangMucHuong,
    xayDungQuyenLoiVssID,
    suyLuanTuyenBenhVien,
    tinhQuyenLoiBHYT,
    tinhDiemChuyenKhoa,
    taoVanBanPreviewChinhSach
};
