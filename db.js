const { Pool } = require('pg');

const pool = new Pool({
    user: process.env.DB_USER,
    host: process.env.DB_HOST,
    database: process.env.DB_NAME,
    password: process.env.DB_PASSWORD,
    port: process.env.DB_PORT,
});

// 5 nhóm chuẩn phân loại đơn thư quyền lợi BHYT
const NHOM_QUYEN_LOI_CHUAN = [
    'Đề nghị thanh toán trực tiếp chi phí BHYT (Hoàn tiền)',
    'Yêu cầu thẩm định quyền lợi Phẫu thuật & Vật tư y tế',
    'Đề nghị xác nhận quyền lợi Bệnh hiểm nghèo / 5 năm liên tục',
    'Đề nghị gia hạn / Chuyển đổi thông tin thẻ BHYT',
    'Khiếu nại mức hưởng / Từ chối thanh toán BHYT'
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

// Danh mục nhận diện nhóm 62 bệnh hiếm / bệnh hiểm nghèo theo Phụ lục Thông tư 01/2025/TT-BYT (hiệu lực từ 01/7/2025)
const TU_KHOA_62_BENH_HIEM_2025 = [
    'ung thu', 'u ac tinh', 'bach cau', 'u lympho', 'u nao', 'hiem ngheo', 'benh hiem',
    'suy than man', 'chay than', 'ghep tang', 'ghep tuy', 'ghep than', 'ghep gan',
    'tim bam sinh', 'thay van tim', 'phinh dong mach chu', 'suy tim nang',
    'lupus', 'xo cung bi', 'nhuoc co', 'thalassemia', 'tan mau bam sinh',
    'hemophilia', 'ua chay mau', 'teo co tuy', 'pompe', 'gaucher', 'xo nang',
    'da xo cung', 'dong kinh khang thuoc', 'parkinson', 'lao khang thuoc', 'viem gan tu mien',
    'roi loan chuyen hoa bam sinh', 'suy giam mien dich bam sinh'
];

function kiemTraNhom62BenhHiem(benh = {}) {
    if (Boolean(benh.la_benh_hiem_ngheo)) return true;
    const norm = normalizeText(`${benh.ten_benh || ''} ${benh.ly_do_quy_dinh || ''}`);
    return TU_KHOA_62_BENH_HIEM_2025.some(kw => norm.includes(kw));
}

// Ánh xạ song song phân cấp mới (Luật 51/2024/QH15 từ 01/7/2025) và tuyến cũ để người dân dễ đối chiếu
function xacDinhCapChuyenMon2025(benhVien = {}) {
    const nTen = normalizeText(benhVien.ten_benh_vien || '');
    const nTuyen = normalizeText(benhVien.tuyen_kham || '');
    const nLoai = normalizeText(benhVien.hinh_thuc_to_chuc || '');

    if (nTuyen.includes('ban dau') || nTuyen.includes('xa') || nTen.includes('tram y te') || (nLoai.includes('phong kham') && !nTen.includes('benh vien'))) {
        return {
            maCap: 'CAP_BAN_DAU',
            nhanCap2025: 'Cấp Ban đầu',
            laCapBanDau: true,
            laCapCoBan: false,
            laCapChuyenSau: false,
            laTuyenTrungUongCu: false
        };
    }

    const laTuyenTW = nTuyen.includes('trung uong')
        || /\b(cho ray|dai hoc y duoc|thong nhat|quan y 175|bach mai|viet duc|benh vien k|benh vien 108|benh vien 103)\b/.test(nTen);
    const laTuyenTinh = nTuyen.includes('tinh') || nTuyen.includes('thanh pho') || nTuyen.includes('chuyen sau');

    if (laTuyenTW || laTuyenTinh) {
        return {
            maCap: 'CAP_CHUYEN_SAU',
            nhanCap2025: 'Cấp Chuyên sâu (Tuyến Tỉnh/Trung ương cũ)',
            laCapBanDau: false,
            laCapCoBan: false,
            laCapChuyenSau: true,
            laTuyenTrungUongCu: laTuyenTW
        };
    }

    return {
        maCap: 'CAP_CO_BAN',
        nhanCap2025: 'Cấp Cơ bản (Tuyến Quận/Huyện cũ)',
        laCapBanDau: false,
        laCapCoBan: true,
        laCapChuyenSau: false,
        laTuyenTrungUongCu: false
    };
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
            { nhom: 'Cấp Ban đầu & Cấp Cơ bản (Tuyến Quận/Huyện cũ)', tyLe: `${mucHuong}%`, chiTiet: `Hưởng đủ ${mucHuong}% tại nơi ĐK ban đầu (${noiDK}) và toàn bộ cơ sở Cấp Ban đầu / Cấp Cơ bản toàn quốc — kể cả khi khám khác nơi ở (tạm trú, công tác, sinh viên) theo Luật 51/2024/QH15.` },
            { nhom: 'Cấp Chuyên sâu (Tuyến Tỉnh cũ) — Không giấy chuyển viện', tyLe: `Nội trú ${mucHuong}% • Ngoại trú 0%`, chiTiet: `Nội trú hưởng 100% mức hưởng thẻ (${mucHuong}%); khám ngoại trú cần giấy chuyển tuyến từ ${noiDK} (trừ 62 bệnh hiếm/hiểm nghèo).` },
            { nhom: 'Cấp Chuyên sâu (Tuyến Trung ương cũ) — Không giấy chuyển viện', tyLe: `Nội trú ${Math.round(mucHuong * 0.4)}% • Ngoại trú 0%`, chiTiet: `Nội trú trái tuyến hưởng 40% mức hưởng thẻ (${Math.round(mucHuong * 0.4)}%); khám ngoại trú hưởng 0% nếu không có giấy chuyển tuyến.` },
            { nhom: '62 Bệnh hiếm / Bệnh hiểm nghèo (Thông tư 01/2025/TT-BYT)', tyLe: `${mucHuong}% (Lên thẳng Cấp Chuyên sâu)`, chiTiet: 'Được lên thẳng Cấp Chuyên sâu (Chợ Rẫy, Ung Bướu, ĐH Y Dược...) hưởng 100% mức hưởng thẻ không cần giấy chuyển viện.' },
            { nhom: 'Trường hợp Cấp cứu (Điều 28)', tyLe: `${mucHuong}%`, chiTiet: `Tiếp nhận tại mọi cơ sở y tế 24/7 và hưởng trọn ${mucHuong}% như đúng tuyến khi xuất trình CCCD gắn chip hoặc VNeID mức 2 trước khi ra viện.` },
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

    // 1. Bệnh viện Quốc tế cao cấp (tự chủ giá dịch vụ cao; BHYT chỉ trả trên phần khung công lập tương đương theo NĐ 188/2025/NĐ-CP)
    if (/\b(fv|vinmec|tam anh|quoc te city|cih|aih|quoc te my|hanh phuc|phuong nam|my duc|quoc te sai gon|sih)\b/.test(normTen)) {
        return {
            maHang: 'QUOC_TE_CAO_CAP',
            nhanHang: 'BV Quốc tế (Tư nhân)',
            laTuNhan: true,
            nhomSoHuu: 'Tư nhân / Quốc tế',
            heSoKhungBHYT: 1.0,
            tyLeChenhLechDichVu: 1.35,
            moTaGia: 'Bệnh viện Quốc tế/Tư nhân có ký HĐ BHYT: Quỹ BHYT trả đúng % trên khung giá công lập (NĐ 188/2025/NĐ-CP); phần chênh lệch dịch vụ quốc tế người bệnh tự trả.'
        };
    }

    // 2. Bệnh viện Tư nhân / Ngoài công lập (Hoàn Mỹ, Gia An 115, Quốc tế Gia Định, Xuyên Á, Vạn Hạnh, An Sinh...)
    if (/\b(hoan my|gia an 115|quoc te gia dinh|quoc te|international|xuyen a|van hanh|an sinh|trieu an|nam sai gon|minh anh|hong duc|sai gon ito|mat sai gon|mat viet nga|viet phap|tri duc|tam duc|thao dien|tnhh|co phan|tu nhan)\b/.test(normTen)) {
        return {
            maHang: 'TU_NHAN_DA_KHOA',
            nhanHang: 'BV Tư nhân',
            laTuNhan: true,
            nhomSoHuu: 'Tư nhân / Quốc tế',
            heSoKhungBHYT: 1.0,
            tyLeChenhLechDichVu: 0.6,
            moTaGia: 'Bệnh viện Tư nhân có ký HĐ BHYT: Quỹ BHYT trả đúng % trên khung giá công lập Hạng II (NĐ 188/2025/NĐ-CP); phần chênh lệch dịch vụ ngoài công lập người bệnh tự trả.'
        };
    }

    // 3. Trung tâm Y tế / Trạm Y tế / Hạng III-IV (khung giá BHYT thấp nhất)
    if (normTen.includes('trung tam y te') || normTen.includes('tram y te') || normHinhThuc.includes('trung tam y te') || normTuyen.includes('xa')) {
        return {
            maHang: 'CONG_LAP_HANG_3_TTYT',
            nhanHang: 'Nhà nước • TT Y tế / Hạng III',
            laTuNhan: false,
            nhomSoHuu: 'Nhà nước (Công lập)',
            heSoKhungBHYT: 0.85,
            tyLeChenhLechDichVu: 0,
            moTaGia: 'Cơ sở Nhà nước (Công lập) Hạng III/IV: áp dụng khung giá BHYT thấp nhất, không phát sinh chênh lệch dịch vụ tư nhân.'
        };
    }

    // 4. Bệnh viện Công lập Hạng Đặc biệt / Hạng I (Tuyến Trung ương, Tuyến Tỉnh/TP)
    if (normTuyen.includes('trung uong') || normTuyen.includes('tinh') || normTuyen.includes('thanh pho')
        || /\b(cho ray|dai hoc y duoc|nhan dan 115|nhan dan gia dinh|tu du|hung vuong|nhi dong|ung buou|binh dan|chan thuong chinh hinh|mat tp|tai mui hong|thong nhat|quan y 175|trung vuong|nguyen tri phuong|pham ngoc thach|nhiet doi|vien tim|da lieu)\b/.test(normTen)) {
        return {
            maHang: 'CONG_LAP_HANG_DB_1',
            nhanHang: 'Nhà nước • Công lập Hạng I / ĐB',
            laTuNhan: false,
            nhomSoHuu: 'Nhà nước (Công lập)',
            heSoKhungBHYT: 1.15,
            tyLeChenhLechDichVu: 0,
            moTaGia: 'Bệnh viện Nhà nước (Công lập) Hạng I / Đặc biệt: áp dụng khung giá BHYT công lập theo TT 21/2024/TT-BYT, không phụ thu chênh lệch tư nhân.'
        };
    }

    // 5. Bệnh viện Công lập Hạng II (Bệnh viện Quận/Huyện, Khu vực Thủ Đức, Lê Văn Thịnh...)
    return {
        maHang: 'CONG_LAP_HANG_2',
        nhanHang: 'Nhà nước • Công lập Hạng II',
        laTuNhan: false,
        nhomSoHuu: 'Nhà nước (Công lập)',
        heSoKhungBHYT: 1.0,
        tyLeChenhLechDichVu: 0,
        moTaGia: 'Bệnh viện Nhà nước (Công lập) Hạng II: áp dụng khung giá BHYT công lập theo TT 21/2024/TT-BYT, không phụ thu chênh lệch tư nhân.'
    };
}

function lamTron10k(n) {
    const val = Number(n) || 0;
    if (val <= 0) return 0;
    return Math.max(10000, Math.round(val / 10000) * 10000);
}

function tinhQuyenLoiBHYT({ hoSo, benh, benhVien, hinhThuc = 'NOI_TRU', laCapCuu = false, khamKhacDiaGioi = false, laws = [] }) {
    const rawMuc = hoSo?.muc_huong_co_ban;
    const mucHuongThe = (rawMuc !== undefined && rawMuc !== null && rawMuc !== '' && Number.isFinite(Number(rawMuc)))
        ? Number(rawMuc)
        : 80;
    const laHoSoNguCanh = Boolean(hoSo?.laHoSoNguCanh || hoSo?.khongDungHoSoTaiKhoan);
    const noiDkBanDau = laHoSoNguCanh
        ? (hoSo?.noi_dang_ky_kcb || 'nơi ĐK BHYT ban đầu trên thẻ của người đó')
        : (hoSo?.noi_dang_ky_kcb || hoSo?.noi_dk_ban_dau || 'Nơi đăng ký KCB ban đầu trên thẻ');
    const capNoiDkBanDau = laHoSoNguCanh
        ? 'Theo thẻ BHYT của người được hỏi'
        : xacDinhCapChuyenMon2025({ ten_benh_vien: noiDkBanDau }).nhanCap2025;

    const normBV = normalizeText(benhVien.ten_benh_vien);
    const normDK = laHoSoNguCanh ? '' : normalizeText(hoSo?.noi_dang_ky_kcb || '');
    const laNoiDangKyBanDau = Boolean(!laHoSoNguCanh && normDK && (normBV.includes(normDK) || normDK.includes(normBV)));

    const capInfo = xacDinhCapChuyenMon2025(benhVien);
    const laTuyenHuyen = capInfo.laCapBanDau || capInfo.laCapCoBan;
    const laTuyenTinh = capInfo.laCapChuyenSau && !capInfo.laTuyenTrungUongCu;
    const laTuyenTW = capInfo.laCapChuyenSau && capInfo.laTuyenTrungUongCu;
    const isKhacDiaGioi = Boolean(khamKhacDiaGioi);

    const laPhauThuat = Boolean(benh.la_phau_thuat) || /\b(phau thuat|mo|thay khop|gay xuong|day chang|nep oc|ket hop xuong|phaco)\b/i.test(normalizeText(benh.ten_benh));
    const laBenhHiemNgheo = kiemTraNhom62BenhHiem(benh);
    const isNgoaiTru = hinhThuc === 'NGOAI_TRU';

    let nhanTuyen = 'Trái tuyến';
    let chiTietTuyen = '';
    let tyLeTuyen = 0;
    let maLuatChon = 'LUAT_22';
    let contextBoiVang = '';
    let aiGoiYTheoBenhVien = '';
    let canGiayChuyenVien = false;
    let trangThaiChuyenVien = 'KHONG_CAN';
    let nhanGiayChuyenVien = 'Không cần giấy chuyển viện';
    let lyDoGiayChuyenVien = '';

    if (laCapCuu) {
        nhanTuyen = 'Đúng tuyến';
        tyLeTuyen = 100;
        chiTietTuyen = `Trường hợp Cấp cứu — hưởng 100% mức thẻ tại mọi cơ sở (${capInfo.nhanCap2025}) theo Điều 28 Luật BHYT`;
        maLuatChon = 'LUAT_28';
        contextBoiVang = 'cap cuu';
        canGiayChuyenVien = false;
        trangThaiChuyenVien = 'KHONG_CAN';
        nhanGiayChuyenVien = 'Không cần giấy chuyển viện (Cấp cứu 24/7 — Điều 28)';
        lyDoGiayChuyenVien = `Diện cấp cứu được tiếp nhận tại mọi cơ sở y tế (dù nơi ĐK ban đầu của bạn là ${noiDkBanDau}) và hưởng đủ ${mucHuongThe}%.`;
        aiGoiYTheoBenhVien = `Tại ${benhVien.ten_benh_vien} (${capInfo.nhanCap2025}): Trường hợp cấp cứu được hưởng trọn ${mucHuongThe}% như đúng tuyến. Chỉ cần xuất trình CCCD gắn chip hoặc VNeID mức 2 trước khi ra viện.`;
    } else if (laNoiDangKyBanDau) {
        nhanTuyen = 'Đúng tuyến';
        tyLeTuyen = 100;
        chiTietTuyen = `Khám đúng nơi đăng ký KCB ban đầu (${noiDkBanDau}) — ${capInfo.nhanCap2025}`;
        maLuatChon = laPhauThuat ? 'LUAT_21' : 'LUAT_22';
        contextBoiVang = 'dung tuyen';
        canGiayChuyenVien = false;
        trangThaiChuyenVien = 'KHONG_CAN';
        nhanGiayChuyenVien = `Không cần giấy chuyển viện (Đúng nơi ĐK: ${noiDkBanDau})`;
        lyDoGiayChuyenVien = `Cơ sở này trùng đúng nơi đăng ký KCB ban đầu trên thẻ BHYT cá nhân của bạn (${noiDkBanDau}).`;
        aiGoiYTheoBenhVien = `Tại ${benhVien.ten_benh_vien} (${capInfo.nhanCap2025}): Đây là nơi đăng ký KCB ban đầu của bạn nên hưởng đủ ${mucHuongThe}% cho cả ngoại trú và nội trú (Điều 22 Luật BHYT).`;
    } else if (laTuyenHuyen) {
        nhanTuyen = 'Đúng tuyến';
        tyLeTuyen = 100;
        chiTietTuyen = isKhacDiaGioi
            ? `Khám khác nơi ở (tạm trú/công tác/sinh viên) tại ${capInfo.nhanCap2025} — hưởng 100% mức thẻ toàn quốc (Luật 51/2024/QH15)`
            : `Thông tuyến toàn quốc tại ${capInfo.nhanCap2025} — hưởng 100% mức hưởng thẻ cả nội trú & ngoại trú`;
        maLuatChon = 'LUAT_22_TRAI_TUYEN';
        contextBoiVang = 'thong tuyen quan huyen';
        canGiayChuyenVien = false;
        trangThaiChuyenVien = 'KHONG_CAN';
        nhanGiayChuyenVien = 'Không cần giấy chuyển viện (Thông tuyến Cấp Cơ bản toàn quốc)';
        lyDoGiayChuyenVien = `Dù thẻ của bạn ĐK ban đầu tại ${noiDkBanDau}, cơ sở này thuộc ${capInfo.nhanCap2025} nên được thông tuyến toàn quốc theo Luật 51/2024 & NĐ 188/2025.`;
        aiGoiYTheoBenhVien = isKhacDiaGioi
            ? `Tại ${benhVien.ten_benh_vien} (${capInfo.nhanCap2025}): Theo Luật BHYT sửa đổi 51/2024/QH15 (từ 01/7/2025), người khám khác nơi ở (tạm trú, công tác, sinh viên) tại Cấp Ban đầu & Cấp Cơ bản toàn quốc được hưởng đủ ${mucHuongThe}% mà không cần giấy chuyển viện.`
            : `Tại ${benhVien.ten_benh_vien} (${capInfo.nhanCap2025}): Cơ sở thuộc nhóm thông tuyến toàn quốc — bạn được hưởng đủ ${mucHuongThe}% cả nội trú và ngoại trú mà không cần giấy chuyển viện.`;
    } else if (laBenhHiemNgheo) {
        nhanTuyen = 'Đúng tuyến';
        tyLeTuyen = 100;
        chiTietTuyen = `Nhóm 62 bệnh hiếm / bệnh hiểm nghèo (Thông tư 01/2025/TT-BYT) — lên thẳng ${capInfo.nhanCap2025} hưởng 100% mức thẻ không cần giấy chuyển viện`;
        maLuatChon = 'LUAT_22_TRAI_TUYEN';
        contextBoiVang = 'hiem ngheo benh hiem len thang';
        canGiayChuyenVien = false;
        trangThaiChuyenVien = 'KHONG_CAN';
        nhanGiayChuyenVien = 'Không cần giấy chuyển viện (62 bệnh hiếm lên thẳng Cấp Chuyên sâu)';
        lyDoGiayChuyenVien = `Thuộc nhóm 62 bệnh hiếm/hiểm nghèo (Thông tư 01/2025/TT-BYT), không phải xin giấy chuyển tuyến từ ${noiDkBanDau}.`;
        aiGoiYTheoBenhVien = `Tại ${benhVien.ten_benh_vien} (${capInfo.nhanCap2025}): "${benh.ten_benh}" thuộc danh mục 62 bệnh hiếm / bệnh hiểm nghèo (Thông tư 01/2025/TT-BYT & Luật 51/2024/QH15) nên bạn được lên thẳng Cấp Chuyên sâu, hưởng trọn ${mucHuongThe}% không cần giấy chuyển viện.`;
    } else if (laTuyenTinh) {
        nhanTuyen = 'Trái tuyến';
        maLuatChon = 'LUAT_22_TRAI_TUYEN';
        contextBoiVang = 'tinh ngoai tru';
        if (isNgoaiTru) {
            tyLeTuyen = Number(benhVien.ty_le_chi_tra_ngoai_tru) || 0;
            chiTietTuyen = `${capInfo.nhanCap2025} — Khám ngoại trú không có giấy chuyển viện không được BHYT chi trả (0%)`;
            canGiayChuyenVien = true;
            trangThaiChuyenVien = 'CAN_GIAY';
            nhanGiayChuyenVien = `Cần giấy chuyển tuyến từ ${noiDkBanDau}`;
            lyDoGiayChuyenVien = `Nơi ĐK ban đầu trên thẻ cá nhân là ${noiDkBanDau}. Tự đi khám ngoại trú tại ${benhVien.ten_benh_vien} (Cấp Chuyên sâu) không có giấy chuyển tuyến sẽ hưởng 0%.`;
            aiGoiYTheoBenhVien = `Lưu ý tại ${benhVien.ten_benh_vien} (${capInfo.nhanCap2025}): Khám ngoại trú trái tuyến không được BHYT chi trả (0%). Bạn cần giấy chuyển tuyến từ ${noiDkBanDau} (trừ 62 bệnh hiếm/hiểm nghèo) hoặc chỉ hưởng ${mucHuongThe}% khi nhập viện nội trú.`;
        } else {
            tyLeTuyen = Number(benhVien.ty_le_chi_tra_noi_tru) || 100;
            chiTietTuyen = `${capInfo.nhanCap2025} — Điều trị nội trú hưởng ${tyLeTuyen}% mức hưởng thẻ (${mucHuongThe}%)`;
            canGiayChuyenVien = false;
            trangThaiChuyenVien = 'KHONG_CAN';
            nhanGiayChuyenVien = `Không cần giấy chuyển viện (Nội trú Tuyến Tỉnh hưởng ${mucHuongThe}%)`;
            lyDoGiayChuyenVien = `Nơi ĐK ban đầu trên thẻ là ${noiDkBanDau}. Nhập viện nội trú tại Tuyến Tỉnh cũ vẫn hưởng ${mucHuongThe}% (nếu chỉ khám ngoại trú thì cần giấy chuyển tuyến từ ${noiDkBanDau}).`;
            aiGoiYTheoBenhVien = `Tại ${benhVien.ten_benh_vien} (${capInfo.nhanCap2025}): Điều trị nội trú trái tuyến vẫn được Quỹ BHYT chi trả ${Math.round(mucHuongThe * tyLeTuyen / 100)}% chi phí theo mức thẻ (khám ngoại trú cần giấy chuyển tuyến).`;
        }
    } else if (laTuyenTW) {
        nhanTuyen = 'Trái tuyến';
        maLuatChon = 'LUAT_22_TRAI_TUYEN';
        contextBoiVang = 'trung uong';
        canGiayChuyenVien = true;
        trangThaiChuyenVien = 'CAN_GIAY';
        nhanGiayChuyenVien = `Cần giấy chuyển tuyến từ ${noiDkBanDau}`;
        if (isNgoaiTru) {
            tyLeTuyen = Number(benhVien.ty_le_chi_tra_ngoai_tru) || 0;
            chiTietTuyen = `${capInfo.nhanCap2025} — Khám ngoại trú không có giấy chuyển viện không được chi trả (0%)`;
            lyDoGiayChuyenVien = `Nơi ĐK ban đầu trên thẻ là ${noiDkBanDau}. Khám ngoại trú tại tuyến Trung ương không có giấy chuyển tuyến hưởng 0% (trừ cấp cứu và 62 bệnh hiếm).`;
            aiGoiYTheoBenhVien = `Lưu ý tại ${benhVien.ten_benh_vien} (${capInfo.nhanCap2025}): Khám ngoại trú không có giấy chuyển tuyến hưởng 0%. Hãy xin giấy chuyển tuyến từ ${noiDkBanDau} (trừ nhóm 62 bệnh hiếm/hiểm nghèo được lên thẳng).`;
        } else {
            tyLeTuyen = Number(benhVien.ty_le_chi_tra_noi_tru) || 40;
            chiTietTuyen = `${capInfo.nhanCap2025} — Tự đến điều trị nội trú hưởng ${tyLeTuyen}% mức thẻ (có giấy chuyển tuyến hưởng 100% mức thẻ)`;
            lyDoGiayChuyenVien = `Nơi ĐK ban đầu trên thẻ là ${noiDkBanDau}. Tự nhập viện nội trú tại tuyến Trung ương không có giấy chuyển tuyến chỉ hưởng ${Math.round(mucHuongThe * tyLeTuyen / 100)}%; có giấy chuyển tuyến từ ${noiDkBanDau} sẽ hưởng đủ ${mucHuongThe}%.`;
            aiGoiYTheoBenhVien = `Lưu ý tại ${benhVien.ten_benh_vien} (${capInfo.nhanCap2025}): Tự đến điều trị nội trú không có giấy chuyển tuyến chỉ hưởng ${tyLeTuyen}% × ${mucHuongThe}% = ${Math.round(mucHuongThe * tyLeTuyen / 100)}%. Cần giấy chuyển tuyến từ ${noiDkBanDau} để hưởng đủ ${mucHuongThe}%.`;
        }
    } else {
        nhanTuyen = 'Trái tuyến';
        tyLeTuyen = isNgoaiTru ? (Number(benhVien.ty_le_chi_tra_ngoai_tru) || 0) : (Number(benhVien.ty_le_chi_tra_noi_tru) || 0);
        chiTietTuyen = `Đối chiếu theo ${capInfo.nhanCap2025}`;
        maLuatChon = 'LUAT_22_TRAI_TUYEN';
        canGiayChuyenVien = tyLeTuyen < 100;
        trangThaiChuyenVien = canGiayChuyenVien ? 'CAN_GIAY' : 'KHONG_CAN';
        nhanGiayChuyenVien = canGiayChuyenVien ? `Cần giấy chuyển tuyến từ ${noiDkBanDau}` : 'Không cần giấy chuyển viện';
        lyDoGiayChuyenVien = `Đối chiếu từ nơi đăng ký KCB ban đầu trên thẻ cá nhân (${noiDkBanDau}).`;
        aiGoiYTheoBenhVien = `Tại ${benhVien.ten_benh_vien} (${capInfo.nhanCap2025}): Mang theo CCCD gắn chip hoặc VNeID mức 2 để được đối chiếu quyền lợi BHYT.`;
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
        canGiayChuyenVien = false;
        trangThaiChuyenVien = 'KHONG_AP_DUNG';
        nhanGiayChuyenVien = 'Không áp dụng giấy chuyển viện (Ngoài phạm vi BHYT — Điều 23)';
        lyDoGiayChuyenVien = `Dịch vụ này không nằm trong danh mục thanh toán của Quỹ BHYT (dù khám tại nơi ĐK ban đầu ${noiDkBanDau} hay nơi khác).`;
        aiGoiYTheoBenhVien = `Lưu ý tại ${benhVien.ten_benh_vien}: "${benh.ten_benh}" không thuộc phạm vi thanh toán của Quỹ BHYT (Điều 23 Luật BHYT) nên người bệnh tự chi trả 100%.`;
    } else if (tyLeBHYT <= 0) {
        trangThai = 'KHÔNG CHI TRẢ';
        congThucTyLe = `0% (Khám ngoại trú không giấy chuyển viện tại ${capInfo.nhanCap2025})`;
    }

    const giayToCanMang = [
        'CCCD gắn chip hoặc ứng dụng VNeID mức độ 2 (thay thế hoàn toàn thẻ BHYT giấy)'
    ];
    if (canGiayChuyenVien) {
        giayToCanMang.push(`Giấy chuyển cơ sở khám chữa bệnh (Giấy chuyển tuyến) từ ${noiDkBanDau}`);
    }
    if (laBenhHiemNgheo) {
        giayToCanMang.push('Hồ sơ bệnh án / Kết quả chẩn đoán xác định bệnh thuộc nhóm 62 bệnh hiếm/hiểm nghèo (nếu đã khám trước đó)');
    }
    if (isKhacDiaGioi && (capInfo.laCapBanDau || capInfo.laCapCoBan)) {
        giayToCanMang.push('Thông tin cư trú trên VNeID (tạm trú) hoặc giấy công tác / thẻ sinh viên (nếu cơ sở yêu cầu đối chiếu khác nơi ở)');
    }
    const checklistGiayTo = {
        canGiayChuyenVien,
        trangThaiChuyenVien,
        nhanGiayChuyenVien,
        lyDoGiayChuyenVien,
        noiChuyenTuyen: noiDkBanDau,
        capNoiDkBanDau,
        laHoSoNguCanh,
        nhanDoiTuong: hoSo?.nhanDoiTuong || '',
        giayToCanMang
    };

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

    // So sánh với mức hưởng NẾU CÓ Giấy chuyển tuyến từ nơi ĐK BHYT cá nhân (để gợi ý phương án tiết kiệm cho người bệnh trái tuyến)
    const tienBHYTNeuCoGiayChuyen = benh.duoc_chi_tra
        ? Math.round((chiPhiKhungBHYT * mucHuongThe) / 100)
        : 0;
    const tietKiemNeuXinGiayChuyen = Math.max(0, tienBHYTNeuCoGiayChuyen - tienBHYTTra);

    // Phát hiện khám khác tỉnh dựa trên tài khoản ĐK BHYT cá nhân (noi_dang_ky_kcb / khu_vuc_sinh_song) so với cơ sở đang khám
    const normHoSoArea = normalizeText(`${noiDkBanDau} ${hoSo?.khu_vuc_sinh_song || ''} ${hoSo?.dia_chi || ''}`);
    const normBVArea = normalizeText(`${benhVien.ten_benh_vien || ''} ${benhVien.khu_vuc || ''} ${benhVien.dia_chi || ''}`);
    const hoSoLaTPHCM = /\b(ho chi minh|tphcm|tp hcm|sai gon|binh thanh|go vap|thu duc|tan binh|tan phu|phu nhuan|binh tan|binh chanh|cu chi|hoc mon|nha be|can gio|quan [1-9]|quan 1[0-2])\b/.test(normHoSoArea);
    const bvLaTPHCM = /\b(ho chi minh|tphcm|tp hcm|sai gon|binh thanh|go vap|thu duc|tan binh|tan phu|phu nhuan|binh tan|binh chanh|cu chi|hoc mon|nha be|can gio|quan [1-9]|quan 1[0-2])\b/.test(normBVArea);
    const laKhacTinh = Boolean(hoSo?.laKhacTinhNguCanh) || Boolean(!laHoSoNguCanh && normHoSoArea && normBVArea && hoSoLaTPHCM !== bvLaTPHCM);

    // Đề xuất phương án tối ưu riêng cho trường hợp TRÁI TUYẾN không có giấy chuyển viện (liệt kê kết quả trái tuyến trước, sau đó gợi ý xin giấy chuyển tuyến từ nơi ĐK BHYT cá nhân)
    let goiYPhuongAnTraiTuyen = null;
    if (benh.duoc_chi_tra && nhanTuyen === 'Trái tuyến' && tyLeBHYT < mucHuongThe) {
        const fmtVndShort = (v) => new Intl.NumberFormat('vi-VN').format(Number(v) || 0) + ' đ';
        const dongHienTai = tyLeBHYT > 0
            ? `Khám trái tuyến không có giấy chuyển viện tại ${benhVien.ten_benh_vien} vẫn được BHYT thanh toán nhưng chỉ hưởng ${tyLeBHYT}% (${fmtVndShort(tienBHYTTra)}, bạn tự trả ${fmtVndShort(tienDanTuTra)}).`
            : `Khám ngoại trú trái tuyến không có giấy chuyển viện tại ${benhVien.ten_benh_vien} (${capInfo.nhanCap2025}) hiện hưởng 0% (bạn tự trả ${fmtVndShort(tienDanTuTra)}).`;
        const dongXinGiay = `Hoặc xin Giấy chuyển tuyến từ ${noiDkBanDau} để nâng mức hưởng lên đủ ${mucHuongThe}% (${fmtVndShort(tienBHYTNeuCoGiayChuyen)} — tiết kiệm thêm ~${fmtVndShort(tietKiemNeuXinGiayChuyen)}).`;
        const dongThongTuyen = laKhacTinh
            ? `Hoặc đi khám tại Bệnh viện Cấp Cơ bản (Quận/Huyện) gần nơi bạn đang ở — dù thẻ ĐK ở tỉnh khác (${noiDkBanDau}) vẫn thông tuyến toàn quốc hưởng đủ ${mucHuongThe}% không cần giấy chuyển viện (hoặc đổi nơi ĐK ban đầu vào 15 ngày đầu mỗi quý).`
            : `Hoặc chọn Bệnh viện Cấp Cơ bản (Tuyến Quận/Huyện cũ) gần bạn nhất để hưởng ngay ${mucHuongThe}% thông tuyến toàn quốc mà không cần giấy chuyển viện.`;
        goiYPhuongAnTraiTuyen = {
            laHoSoNguCanh,
            laKhacTinh,
            noiDkBanDau,
            tyLeHienTai: tyLeBHYT,
            tyLeNeuCoGiay: mucHuongThe,
            tienBHYTNeuCoGiayChuyen,
            tietKiemNeuXinGiayChuyen,
            dongHienTai,
            dongXinGiay,
            dongThongTuyen
        };
    }

    const canhBaoPhauThuat = (laPhauThuat && benh.duoc_chi_tra)
        ? 'Cảnh báo ca mổ / phẫu thuật: Dự toán chi phí trên CHƯA BAO GỒM thiết bị y tế tiêu hao ngoài danh mục BHYT, thuốc đặc trị ngoài danh mục hoặc dịch vụ kỹ thuật cao theo yêu cầu.'
        : null;

    const luatDanChung = timLuatTheoMa(laws, benh.duoc_chi_tra ? maLuatChon : 'LUAT_23');
    const doanBoiVang = trichDoanBoiVang(luatDanChung, contextBoiVang);

    return {
        benh, benhVien,
        suDungHoSoCaNhan: !laHoSoNguCanh,
        nhanDoiTuongTraCuu: hoSo?.nhanDoiTuong || '',
        hinhThuc: isNgoaiTru ? 'NGOAI_TRU' : 'NOI_TRU',
        laCapCuu: Boolean(laCapCuu),
        khamKhacDiaGioi: isKhacDiaGioi,
        laKhacTinh,
        capChuyenMon2025: capInfo.nhanCap2025,
        maCapChuyenMon: capInfo.maCap,
        trangThai, nhanTuyen, chiTietTuyen,
        mucHuongThe, tyLeTuyen, tyLeBHYT, congThucTyLe,
        hangCoSoYTe: hangCoSo.maHang,
        nhanHangCoSo: hangCoSo.nhanHang,
        laTuNhan: Boolean(hangCoSo.laTuNhan),
        nhomSoHuu: hangCoSo.nhomSoHuu || (hangCoSo.laTuNhan ? 'Tư nhân / Quốc tế' : 'Nhà nước (Công lập)'),
        moTaGiaHangCoSo: hangCoSo.moTaGia,
        chiPhiKhungBHYT, chenhLechDichVu,
        chiPhiDuKien, tienBHYTTra, tienCungChiTraBHYT, tienDanTuTra,
        tienBHYTNeuCoGiayChuyen, tietKiemNeuXinGiayChuyen,
        goiYPhuongAnTraiTuyen,
        laPhauThuat, laBenhHiemNgheo, canhBaoPhauThuat,
        checklistGiayTo,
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
    const laHoSoNguCanh = Boolean(hoSo?.laHoSoNguCanh || hoSo?.khongDungHoSoTaiKhoan);
    const noiDK = laHoSoNguCanh
        ? (hoSo?.noi_dang_ky_kcb || 'nơi ĐK BHYT ban đầu trên thẻ của người đó')
        : (hoSo?.noi_dang_ky_kcb || 'Nơi ĐK KCB ban đầu');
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
    const isDungNoiDK = !laHoSoNguCanh && (normalizeText(bv.ten_benh_vien).includes(normalizeText(noiDK)) || (noiDK && normalizeText(noiDK).includes(normalizeText(bv.ten_benh_vien))));
    const isMat = normalizeText(benh.ten_benh).includes('mat') || normalizeText(benh.ten_benh).includes('thuy tinh');

    const cap2025 = item.capChuyenMon2025 || xacDinhCapChuyenMon2025(bv).nhanCap2025;
    // Xác định chính xác câu cần bôi vàng cho bệnh viện này
    let dongQuyenLoiBV = '';
    if (!benh.duoc_chi_tra) {
        dongQuyenLoiBV = `Dịch vụ "${benh.ten_benh}" KHÔNG thuộc phạm vi chi trả của Quỹ BHYT theo Điều 23 Luật BHYT (Quỹ trả 0%, người bệnh tự thanh toán 100%).`;
    } else if (item.laCapCuu) {
        dongQuyenLoiBV = `Tại ${bv.ten_benh_vien} (${cap2025}), trường hợp Cấp cứu được hưởng đúng tuyến ${item.tyLeBHYT}% (${fmt(item.tienBHYTTra)}) theo Điều 28 Luật BHYT khi xuất trình CCCD gắn chip hoặc VNeID mức 2 trước khi ra viện.`;
    } else if (isDungNoiDK) {
        dongQuyenLoiBV = `Tại ${bv.ten_benh_vien} (${cap2025} — trùng Nơi ĐK KCB ban đầu "${noiDK}"), bạn được hưởng ĐÚNG TUYẾN ${item.tyLeBHYT}% (Quỹ trả ${fmt(item.tienBHYTTra)}, bạn tự trả ${fmt(item.tienDanTuTra)}) cho cả nội trú và ngoại trú.`;
    } else if (isTuyenHuyen) {
        dongQuyenLoiBV = item.khamKhacDiaGioi
            ? `Tại ${bv.ten_benh_vien} (${cap2025}), áp dụng quy định Khám khác nơi ở (tạm trú/công tác/sinh viên) theo Luật BHYT sửa đổi 51/2024/QH15 (từ 01/7/2025): hưởng đủ ${item.tyLeBHYT}% (Quỹ trả ${fmt(item.tienBHYTTra)}) toàn quốc không cần giấy chuyển viện.`
            : `Tại ${bv.ten_benh_vien} (${cap2025}), áp dụng thông tuyến toàn quốc theo Điều 22 Luật BHYT & Luật 51/2024/QH15: hưởng trọn ${item.tyLeBHYT}% (Quỹ trả ${fmt(item.tienBHYTTra)}) cả nội trú lẫn ngoại trú không cần giấy chuyển viện.`;
    } else if (item.laBenhHiemNgheo) {
        dongQuyenLoiBV = `Tại ${bv.ten_benh_vien} (${cap2025}), "${benh.ten_benh}" thuộc nhóm 62 bệnh hiếm / bệnh hiểm nghèo (Thông tư 01/2025/TT-BYT & Luật 51/2024/QH15) được LÊN THẲNG Cấp Chuyên sâu không cần giấy chuyển viện, hưởng trọn ${item.tyLeBHYT}% (Quỹ trả ${fmt(item.tienBHYTTra)}).`;
    } else if (isTuyenTinh) {
        dongQuyenLoiBV = item.hinhThuc === 'NGOAI_TRU'
            ? `Tại ${bv.ten_benh_vien} (${cap2025}), khám NGOẠI TRÚ không có giấy chuyển viện không được Quỹ BHYT chi trả (0%). Cần Giấy chuyển tuyến từ ${noiDK} hoặc chỉ định nhập viện NỘI TRÚ để hưởng ${mucThe}%.`
            : `Tại ${bv.ten_benh_vien} (${cap2025}), điều trị NỘI TRÚ được hưởng 100% mức hưởng thẻ = ${item.tyLeBHYT}% chi phí (Quỹ trả ${fmt(item.tienBHYTTra)}, tự trả ${fmt(item.tienDanTuTra)}); khám ngoại trú hưởng 0% nếu không có giấy chuyển viện.`;
    } else if (isTuyenTW) {
        dongQuyenLoiBV = item.hinhThuc === 'NGOAI_TRU'
            ? `Tại ${bv.ten_benh_vien} (${cap2025}), khám NGOẠI TRÚ không có giấy chuyển viện hưởng 0%. Cần xin Giấy chuyển tuyến hợp lệ từ ${noiDK} để hưởng đúng tuyến ${mucThe}% (trừ 62 bệnh hiếm/hiểm nghèo).`
            : `Tại ${bv.ten_benh_vien} (${cap2025}), điều trị NỘI TRÚ không có giấy chuyển viện hưởng 40% mức hưởng thẻ = ${item.tyLeBHYT}% chi phí (Quỹ trả ${fmt(item.tienBHYTTra)}, tự trả ${fmt(item.tienDanTuTra)}); nếu có Giấy chuyển tuyến từ ${noiDK} sẽ tăng lên ${mucThe}%.`;
    } else {
        dongQuyenLoiBV = `Tại ${bv.ten_benh_vien} (${cap2025}), mức hưởng BHYT ước tính là ${item.tyLeBHYT}% (Quỹ trả ${fmt(item.tienBHYTTra)}).`;
    }

    // CHỈ XUẤT ĐÚNG 1 ĐIỀU / KHOẢN LUẬT TRỌNG TÂM áp dụng cho tình huống hiện tại và bôi vàng đúng câu quyết định quyền lợi!
    const normBenh = normalizeText(benh.ten_benh || '');
    const isThaiSan = /\b(kham thai|sinh con|thai san|sinh mo|de thuong)\b/.test(normBenh);
    let luatTrongTamObj = null;
    let doanBoiVangLuat = '';

    if (!benh.duoc_chi_tra) {
        luatTrongTamObj = luat23 || {
            ma_dieu_luat: 'LUAT_23',
            dieu_khoan: 'Điều 23 Luật BHYT - Các trường hợp không được BHYT chi trả',
            so_trang: 18,
            noi_dung_quyen_loi: 'Không chi trả BHYT đối với: khám sức khỏe định kỳ không nhằm mục đích điều trị bệnh lý; sử dụng dịch vụ thẩm mỹ; điều trị lác, cận thị và tật khúc xạ của mắt cho người từ đủ 18 tuổi trở lên.'
        };
        doanBoiVangLuat = normBenh.includes('tham my') || normBenh.includes('lam dep')
            ? 'sử dụng dịch vụ thẩm mỹ'
            : (normBenh.includes('suc khoe') || normBenh.includes('tong quat')
                ? 'khám sức khỏe định kỳ không nhằm mục đích điều trị bệnh lý'
                : (isMat ? 'điều trị lác, cận thị và tật khúc xạ của mắt cho người từ đủ 18 tuổi trở lên' : trichDoanBoiVang(luatTrongTamObj, benh.ten_benh)));
    } else if (item.laCapCuu) {
        luatTrongTamObj = luat28 || {
            ma_dieu_luat: 'LUAT_28',
            dieu_khoan: 'Điều 28 Luật BHYT - Thủ tục khám chữa bệnh và xử lý trường hợp cấp cứu',
            so_trang: 21,
            noi_dung_quyen_loi: 'Trường hợp cấp cứu, người tham gia BHYT được đến khám bệnh, chữa bệnh tại bất kỳ cơ sở khám chữa bệnh nào và phải xuất trình CCCD gắn chip/VNeID hoặc thẻ BHYT trước khi ra viện để được hưởng đầy đủ quyền lợi như đúng tuyến.'
        };
        doanBoiVangLuat = trichDoanBoiVang(luatTrongTamObj, 'cap cuu');
    } else if (item.laBenhHiemNgheo) {
        luatTrongTamObj = luat22TT || {
            ma_dieu_luat: 'LUAT_22_TRAI_TUYEN',
            dieu_khoan: 'Khoản 3, 4 Điều 22 Luật BHYT (sửa đổi Luật 51/2024/QH15 & Thông tư 01/2025/TT-BYT)',
            so_trang: 16,
            noi_dung_quyen_loi: 'Người mắc bệnh thuộc danh mục 62 bệnh hiếm, bệnh hiểm nghèo được lên thẳng Cấp Chuyên sâu (Tuyến Tỉnh/Trung ương cũ) không cần giấy chuyển viện và hưởng 100% mức hưởng thẻ.'
        };
        doanBoiVangLuat = trichDoanBoiVang(luatTrongTamObj, 'hiem ngheo');
    } else if (!isDungNoiDK && !isTuyenHuyen) {
        luatTrongTamObj = luat22TT || {
            ma_dieu_luat: 'LUAT_22_TRAI_TUYEN',
            dieu_khoan: 'Khoản 3, 4 Điều 22 Luật BHYT (sửa đổi Luật 51/2024/QH15)',
            so_trang: 16,
            noi_dung_quyen_loi: 'Thông tuyến toàn quốc tại Cấp Ban đầu & Cấp Cơ bản (Tuyến Quận/Huyện cũ) hưởng 100% mức thẻ; Tuyến Tỉnh cũ hưởng 100% nội trú, 0% ngoại trú; Tuyến Trung ương cũ hưởng 40% nội trú, 0% ngoại trú khi không có giấy chuyển viện.'
        };
        doanBoiVangLuat = trichDoanBoiVang(
            luatTrongTamObj,
            isTuyenTW ? 'trung uong' : 'tinh'
        );
    } else if (item.laPhauThuat || isThaiSan || isTuyenHuyen) {
        luatTrongTamObj = luat21 || {
            ma_dieu_luat: 'LUAT_21',
            dieu_khoan: 'Điều 21 Luật BHYT (40/VBHN-VPQH) - Phạm vi được hưởng của người tham gia BHYT',
            so_trang: 13,
            noi_dung_quyen_loi: 'Người tham gia BHYT được quỹ BHYT chi trả chi phí khám bệnh, chữa bệnh, phục hồi chức năng, khám thai định kỳ, sinh con; chi phí thuốc, hóa chất, thiết bị y tế, dịch vụ kỹ thuật và phẫu thuật nằm trong danh mục do Bộ Y tế ban hành (không bao gồm thiết bị y tế tiêu hao ngoài danh mục).'
        };
        doanBoiVangLuat = isThaiSan
            ? 'khám thai định kỳ, sinh con'
            : (item.laPhauThuat
                ? 'chi phí thuốc, hóa chất, thiết bị y tế, dịch vụ kỹ thuật và phẫu thuật nằm trong danh mục do Bộ Y tế ban hành (không bao gồm thiết bị y tế tiêu hao ngoài danh mục).'
                : 'khám bệnh, chữa bệnh, phục hồi chức năng, khám thai định kỳ, sinh con');
    } else {
        luatTrongTamObj = luat22 || {
            ma_dieu_luat: 'LUAT_22',
            dieu_khoan: 'Điều 22 Luật BHYT (40/VBHN-VPQH) - Mức hưởng % theo đối tượng (80%, 95%, 100%) & 5 năm liên tục',
            so_trang: 14,
            noi_dung_quyen_loi: 'Mức hưởng BHYT đúng tuyến là 80%, 95%, 100% tùy đối tượng. Người tham gia BHYT đủ 5 năm liên tục trở lên và có số tiền cùng chi trả trong năm lớn hơn 6 lần mức tham chiếu được hưởng 100% chi phí trong phạm vi quy định.'
        };
        doanBoiVangLuat = hoSo?.du_5_nam_lien_tuc
            ? trichDoanBoiVang(luatTrongTamObj, '5 nam')
            : trichDoanBoiVang(luatTrongTamObj, 'dung tuyen');
    }

    const dieuLuatTrongTam = {
        maDieuLuat: luatTrongTamObj.ma_dieu_luat || 'LUAT_22',
        dieuKhoan: luatTrongTamObj.dieu_khoan || 'Điều 22 Luật BHYT',
        soTrang: luatTrongTamObj.so_trang || 14,
        noiDung: luatTrongTamObj.noi_dung_quyen_loi || '',
        doanBoiVang: doanBoiVangLuat || luatTrongTamObj.noi_dung_quyen_loi || ''
    };

    const cacMucChinhSach = [
        {
            muc: 'Mục 1. Kết luận quyền lợi áp dụng trực tiếp tại cơ sở y tế đang chọn',
            noiDung: dongQuyenLoiBV,
            doanBoiVang: dongQuyenLoiBV,
            laTrongTam: true
        },
        {
            muc: `Mục 2. Căn cứ pháp lý áp dụng — ${dieuLuatTrongTam.dieuKhoan}`,
            noiDung: dieuLuatTrongTam.noiDung,
            doanBoiVang: dieuLuatTrongTam.doanBoiVang,
            laTrongTam: true
        }
    ];

    return {
        tieuDeVanBan: `CHÍNH SÁCH Y TẾ & QUYỀN LỢI BHYT — ${bv.ten_benh_vien.toUpperCase()}`,
        tomTatApDung: `${benh.ten_benh} • ${bv.ten_benh_vien} (${bv.tuyen_kham}) • ${item.nhanTuyen} • BHYT trả ${item.tyLeBHYT}% (${fmt(item.tienBHYTTra)})`,
        soTrangThamChieu: `Trang ${dieuLuatTrongTam.soTrang} • Công báo Luật BHYT`,
        maDieuLuatChinh: dieuLuatTrongTam.maDieuLuat,
        dieuKhoanChinh: dieuLuatTrongTam.dieuKhoan,
        dieuLuatTrongTam,
        ghiChuPhauThuat: item.canhBaoPhauThuat,
        soMucHienThi: 1,
        soMucAn: Math.max(0, (laws?.length || 5) - 1),
        tomTatLocChinhSach: `Chỉ trích xuất đúng 1 điều luật áp dụng trực tiếp: ${dieuLuatTrongTam.dieuKhoan}.`,
        cacMucChinhSach
    };
}

let _lichSuTraCuuReadyPromise = null;
async function damBaoBangLichSuTraCuu() {
    if (_lichSuTraCuuReadyPromise) return _lichSuTraCuuReadyPromise;
    _lichSuTraCuuReadyPromise = (async () => {
        await pool.query(`
            CREATE TABLE IF NOT EXISTS LICH_SU_TRA_CUU_BHYT (
                MA_TRA_CUU SERIAL PRIMARY KEY,
                MA_DINH_DANH VARCHAR(30),
                HO_TEN_NGUOI_TRA_CUU VARCHAR(120),
                CAU_HOI_TRA_CUU TEXT NOT NULL,
                LOAI_Y_DINH VARCHAR(40) NOT NULL DEFAULT 'DISEASE_DB',
                DO_CHINH_XAC_NGU_CANH INT NOT NULL DEFAULT 80,
                MUC_DO_TIN_CAY VARCHAR(30) NOT NULL DEFAULT 'TRUNG_BINH',
                NGUON_DANH_GIA VARCHAR(30) NOT NULL DEFAULT 'HE_THONG_PHAN_TICH',
                LY_DO_PHAN_TICH_AI TEXT,
                THIEU_DU_LIEU BOOLEAN NOT NULL DEFAULT FALSE,
                LOAI_DU_LIEU_THIEU VARCHAR(30) NOT NULL DEFAULT 'KHONG',
                GOI_Y_BO_SUNG TEXT,
                DA_BO_SUNG BOOLEAN NOT NULL DEFAULT FALSE,
                KET_QUA_TOM_TAT TEXT,
                DOI_TUONG_TRA_CUU VARCHAR(120),
                DIEU_LUAT_AP_DUNG VARCHAR(180),
                BENH_VIEN_DOI_CHIEU VARCHAR(220),
                KHU_VUC_AP_DUNG VARCHAR(140),
                THOI_GIAN_TRA_CUU TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
            )
        `);
        await pool.query(`CREATE INDEX IF NOT EXISTS idx_lstc_cccd_time ON LICH_SU_TRA_CUU_BHYT (MA_DINH_DANH, THOI_GIAN_TRA_CUU DESC)`);
        await pool.query(`CREATE INDEX IF NOT EXISTS idx_lstc_thieu_dl ON LICH_SU_TRA_CUU_BHYT (THIEU_DU_LIEU, DA_BO_SUNG, THOI_GIAN_TRA_CUU DESC)`);
        return true;
    })().catch(err => {
        _lichSuTraCuuReadyPromise = null;
        throw err;
    });
    return _lichSuTraCuuReadyPromise;
}

module.exports = {
    pool,
    damBaoBangLichSuTraCuu,
    NHOM_QUYEN_LOI_CHUAN,
    normalizeText,
    timLuatTheoMa,
    trichDoanBoiVang,
    mapMaQuyenLoiSangMucHuong,
    xayDungQuyenLoiVssID,
    xacDinhCapChuyenMon2025,
    kiemTraNhom62BenhHiem,
    suyLuanTuyenBenhVien,
    tinhQuyenLoiBHYT,
    tinhDiemChuyenKhoa,
    taoVanBanPreviewChinhSach
};
