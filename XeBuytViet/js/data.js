// Dữ liệu game: bản đồ (tỉnh thành) và danh sách xe buýt
// Mỗi map là một "cấu hình". Thêm map mới = thêm một mục vào MAPS.

export const MAPS = [
  {
    id: 'hanoi', name: 'Hà Nội', sub: 'Phố cổ – Hồ Gươm', price: 0, mult: 1,
    route: '01', speedLimit: 40,
    mood: 'afternoon',
    sky: { top: '#5fb4f0', bottom: '#ffe3b8', sun: '#fff2c4' },
    sunDir: [-0.6, 0.55, 0.4], sunColor: '#ffe0b0', sunI: 2.4, hemi: ['#cfe8ff', '#b39b78', 1.15],
    fog: ['#f3dcc0', 120, 520],
    ground: '#8ec46a', ground2: '#76ad55',
    shape: { type: 'ellipse', rx: 230, rz: 165, wobble: 18, n: 14, seed: 11 },
    hills: 0,
    buildings: { kind: 'tube', floors: [2, 5], palette: ['#f6d77a', '#f2b47e', '#9fd3c7', '#f7a8a8', '#c9b6e4', '#f4e1c1', '#a8c8f0', '#ffd0a0'], roof: 'flat' },
    signs: ['PHỞ BÒ', 'BÚN CHẢ', 'CÀ PHÊ', 'BÁNH MÌ', 'TẠP HÓA', 'TRÀ ĐÁ', 'NEM CHUA', 'CHÈ', 'BÁNH CUỐN', 'KEM TRÀNG TIỀN', 'MAY ĐO', 'HIỆU SÁCH', 'XÔI XÉO', 'BÚN ĐẬU'],
    trees: ['bang', 'willow', 'phuong'], treeDensity: 1,
    features: ['lakeCenter', 'turtleTower', 'redBridge', 'sideStreets', 'park'],
    lakeColor: '#5aa9a0',
    stops: ['Hàng Đào', 'Hàng Ngang', 'Hàng Buồm', 'Đinh Tiên Hoàng', 'Tràng Tiền', 'Hàng Bài', 'Lê Thái Tổ', 'Hàng Gai'],
    traffic: { moto: 26, car: 8 }, night: false,
  },
  {
    id: 'hoian', name: 'Hội An', sub: 'Phố đèn lồng lúc hoàng hôn', price: 1200000, mult: 1.4,
    route: '05', speedLimit: 30,
    mood: 'dusk',
    sky: { top: '#3b3f8f', bottom: '#ff9c6b', sun: '#ffc27a' },
    sunDir: [0.8, 0.18, -0.3], sunColor: '#ffb27a', sunI: 1.5, hemi: ['#9a8fd6', '#6b4a3a', 0.95],
    fog: ['#d98b78', 90, 420],
    ground: '#7fb35c', ground2: '#6a9a4a',
    shape: { type: 'rect', rx: 250, rz: 150, corner: 60, wobble: 10, n: 16, seed: 22 },
    hills: 0,
    buildings: { kind: 'oldhouse', floors: [1, 2], palette: ['#f3c64a', '#f0b93a', '#f5d36a', '#e9a93a', '#f2c95c'], roof: 'tile' },
    signs: ['CAO LẦU', 'MÌ QUẢNG', 'BÁNH MÌ', 'ĐÈN LỒNG', 'MAY ÁO DÀI', 'CHÈ', 'CƠM GÀ', 'TRÀ', 'GỐM', 'HOÀNH THÁNH'],
    trees: ['bang', 'palm', 'bougain'], treeDensity: 0.8,
    features: ['riverSouth', 'lanternStrings', 'coveredBridge', 'boats', 'sideStreets'],
    lakeColor: '#4a6f8f',
    stops: ['Chùa Cầu', 'Trần Phú', 'Nguyễn Thái Học', 'Bạch Đằng', 'Chợ Hội An', 'Phan Châu Trinh', 'Lê Lợi', 'An Hội', 'Cẩm Phô'],
    traffic: { moto: 18, car: 4 }, night: true,
  },
  {
    id: 'dalat', name: 'Đà Lạt', sub: 'Đồi thông sương sớm', price: 3500000, mult: 1.9,
    route: '12', speedLimit: 40,
    mood: 'morning',
    sky: { top: '#8fc4e8', bottom: '#eef4f2', sun: '#ffffff' },
    sunDir: [0.4, 0.5, 0.7], sunColor: '#fff4e0', sunI: 1.9, hemi: ['#e4f2ff', '#6f8a5a', 1.25],
    fog: ['#dfe9ea', 50, 300],
    ground: '#7cb86a', ground2: '#5e9c55',
    shape: { type: 'blob', rx: 260, rz: 200, wobble: 55, n: 18, seed: 33 },
    hills: 22,
    buildings: { kind: 'villa', floors: [1, 3], palette: ['#f7f1e6', '#f9d9c9', '#e8eef7', '#fbe8a8', '#d9eedc', '#f3c8d8'], roof: 'pointy' },
    signs: ['CÀ PHÊ', 'DÂU TÂY', 'BÁNH CĂN', 'SỮA ĐẬU NÀNH', 'HOMESTAY', 'MỨT', 'ATISO', 'BÁNH TRÁNG NƯỚNG', 'LẨU GÀ LÁ É'],
    trees: ['pine', 'pine', 'pine', 'daquy', 'cherry'], treeDensity: 1.6,
    features: ['lakeCenter', 'flowerFields', 'station', 'sideStreets'],
    lakeColor: '#6fa7b8',
    stops: ['Hồ Xuân Hương', 'Chợ Đà Lạt', 'Ga Đà Lạt', 'Trần Hưng Đạo', 'Đồi Cù', 'Thung Lũng Hoa', 'Phan Đình Phùng', 'Yersin'],
    traffic: { moto: 14, car: 8 }, night: false,
  },
  {
    id: 'danang', name: 'Đà Nẵng', sub: 'Đường biển & Cầu Rồng', price: 7000000, mult: 2.5,
    route: '08', speedLimit: 50,
    mood: 'noon',
    sky: { top: '#2f9be8', bottom: '#cdeeff', sun: '#ffffff' },
    sunDir: [0.3, 0.85, 0.35], sunColor: '#fff6e8', sunI: 2.7, hemi: ['#d8f0ff', '#c2b48a', 1.2],
    fog: ['#cfe9f7', 160, 650],
    ground: '#9bcf6e', ground2: '#83b85c',
    shape: { type: 'rect', rx: 300, rz: 190, corner: 70, wobble: 12, n: 16, seed: 44 },
    hills: 0,
    buildings: { kind: 'hotel', floors: [3, 14], palette: ['#ffffff', '#e8f4ff', '#fff1d6', '#d8f1ea', '#ffe0e0', '#e2e2f8'], roof: 'flat' },
    signs: ['HẢI SẢN', 'MÌ QUẢNG', 'BÁNH XÈO', 'KHÁCH SẠN', 'BÚN CHẢ CÁ', 'NƯỚC MÍA', 'CÀ PHÊ', 'BÁNH TRÁNG CUỐN THỊT HEO', 'BIA'],
    trees: ['palm', 'palm', 'bang'], treeDensity: 0.9,
    features: ['seaEast', 'beach', 'dragonBridge', 'mountainsNorth', 'sideStreets'],
    lakeColor: '#3f9fd0',
    stops: ['Mỹ Khê', 'Võ Nguyên Giáp', 'Phạm Văn Đồng', 'Cầu Rồng Đông', 'Cầu Rồng Tây', 'Bạch Đằng', 'Chợ Hàn', 'Sơn Trà', 'Hoàng Sa'],
    traffic: { moto: 22, car: 12 }, night: false,
  },
  {
    id: 'saigon', name: 'TP. Hồ Chí Minh', sub: 'Sài Gòn phố đêm', price: 14000000, mult: 3.2,
    route: '36', speedLimit: 50,
    mood: 'night',
    sky: { top: '#090d2a', bottom: '#3a2a5e', sun: '#b8c8ff' },
    sunDir: [-0.4, 0.6, -0.5], sunColor: '#8fa2e0', sunI: 0.55, hemi: ['#5b6bc0', '#3a3040', 1.0],
    fog: ['#2c2448', 110, 520],
    ground: '#3f6b46', ground2: '#355c3c',
    shape: { type: 'rect', rx: 290, rz: 210, corner: 45, wobble: 6, n: 16, seed: 55 },
    hills: 0,
    buildings: { kind: 'tower', floors: [4, 30], palette: ['#4a5a8a', '#6a5a8a', '#3a6a7a', '#7a6a6a', '#55607a', '#8a7a9a'], roof: 'flat' },
    signs: ['CƠM TẤM', 'HỦ TIẾU', 'BÁNH MÌ', 'CÀ PHÊ SỮA ĐÁ', 'TRÀ SỮA', 'BÁNH XÈO', 'ỐC', 'KARAOKE', 'SINH TỐ', 'LẨU', 'BÚN BÒ'],
    trees: ['dau', 'bang', 'palm'], treeDensity: 0.7,
    features: ['riverEast', 'landmarkTower', 'market', 'neon', 'sideStreets', 'boats'],
    lakeColor: '#2a4a6a',
    stops: ['Bến Thành', 'Nguyễn Huệ', 'Đồng Khởi', 'Bến Bạch Đằng', 'Tôn Đức Thắng', 'Lê Lợi', 'Hàm Nghi', 'Phạm Ngũ Lão', 'Bùi Viện'],
    traffic: { moto: 40, car: 12 }, night: true,
  },
];

// Các map sắp có (hiện trong danh sách để người chơi biết)
export const COMING = ['Huế', 'Hải Phòng', 'Hạ Long', 'Sa Pa', 'Ninh Bình', 'Nha Trang', 'Cần Thơ', 'Vũng Tàu', 'Quy Nhơn', 'Phú Quốc', 'Hà Giang', 'Vinh', 'Buôn Ma Thuột'];

// ===== XE BUÝT =====
// 5 dòng xe, mỗi dòng 20 phiên bản => 100 xe
export const LINES = [
  { id: 'mini', name: 'Buýt mini', desc: 'Nhỏ gọn, luồn phố cổ dễ dàng', L: 7.6, W: 2.2, H: 2.75, deck: 1, cap: [16, 29], vmax: [62, 82], acc: [2.6, 3.4], price: [0, 4500000], fare: 1, front: 'round', electric: false },
  { id: 'city', name: 'Buýt đô thị', desc: 'Xe buýt thành phố quen thuộc', L: 11, W: 2.5, H: 3.15, deck: 1, cap: [40, 62], vmax: [65, 85], acc: [1.9, 2.6], price: [1500000, 16000000], fare: 1, front: 'flat', electric: false },
  { id: 'ev', name: 'Buýt điện', desc: 'Êm ru, tăng tốc mượt, không khói', L: 11.6, W: 2.5, H: 3.25, deck: 1, cap: [40, 58], vmax: [70, 92], acc: [2.6, 3.6], price: [5000000, 40000000], fare: 1.25, front: 'smooth', electric: true },
  { id: 'double', name: 'Buýt 2 tầng', desc: 'Chở khách du lịch ngắm phố', L: 11.2, W: 2.55, H: 4.35, deck: 2, cap: [60, 88], vmax: [60, 80], acc: [1.6, 2.3], price: [10000000, 75000000], fare: 1.6, front: 'flat', electric: false },
  { id: 'limo', name: 'Xe khách cao cấp', desc: 'Ghế da, nhanh, khách VIP trả nhiều', L: 12.2, W: 2.5, H: 3.55, deck: 1, cap: [22, 44], vmax: [90, 120], acc: [2.2, 3.0], price: [22000000, 180000000], fare: 2.6, front: 'slant', electric: false },
];

const NAMES = {
  mini: ['Bé Cam', 'Chuối Vàng', 'Bạc Hà', 'Kẹo Dâu', 'Me Chua', 'Cốm Xanh', 'Hạt Dẻ', 'Mây Hồng', 'Bánh Bò', 'Sữa Dừa', 'Chè Khúc Bạch', 'Bông Gòn', 'Ớt Hiểm', 'Mận Hậu', 'Xoài Cát', 'Na Dai', 'Cóc Non', 'Tắc Kè', 'Sóc Nâu', 'Bé Rồng'],
  city: ['Phố Cũ', 'Hoa Sữa', 'Ngõ Nhỏ', 'Tàu Điện', 'Phượng Đỏ', 'Sen Hồ', 'Gió Mùa', 'Cửa Ô', 'Chợ Sớm', 'Bến Xưa', 'Đèn Đường', 'Mưa Ngâu', 'Cầu Gỗ', 'Thu Hà Nội', 'Trống Đồng', 'Cờ Hoa', 'Thăng Long', 'Phố Hội', 'Đô Thành', 'Kinh Kỳ'],
  ev: ['Lá Non', 'Ngọc Bích', 'Tia Chớp', 'Đom Đóm', 'Sương Mai', 'Pin Xanh', 'Gió Biển', 'Mặt Trời', 'Sao Băng', 'Cực Quang', 'Ánh Trăng', 'Thủy Tinh', 'Hải Âu', 'Tơ Trời', 'Lưu Ly', 'Sấm Sét', 'Tinh Tú', 'Phù Sa', 'Vân Mây', 'Thiên Hà'],
  double: ['Hai Tầng Đỏ', 'Tháp Rùa', 'Ngắm Phố', 'Hoàng Hôn', 'Đèn Lồng', 'Ban Công', 'Vọng Lâu', 'Gác Mái', 'Cầu Vồng', 'Lễ Hội', 'Pháo Hoa', 'Nhà Hát', 'Ô Quan Chưởng', 'Hồ Tây', 'Lầu Vọng Nguyệt', 'Thành Cổ', 'Hoàng Thành', 'Kỳ Lân', 'Phượng Hoàng', 'Rồng Vàng'],
  limo: ['Đường Dài', 'Xuyên Việt', 'Bắc Nam', 'Hải Vân', 'Trường Sơn', 'Cao Tốc', 'Mây Đèo', 'Đại Bàng', 'Ngựa Sắt', 'Tốc Hành', 'Kim Cương', 'Bạch Kim', 'Hổ Mang', 'Sư Tử', 'Báo Đen', 'Thần Tốc', 'Hoàng Gia', 'Đế Vương', 'Ngôi Sao', 'Huyền Thoại'],
};

const LIVERIES = [
  // base, stripe, accent
  ['#ff8a3d', '#ffffff', '#ffd23f'], ['#ffd23f', '#e8452c', '#2a2a2a'], ['#3fbf9f', '#ffffff', '#1f6f8f'],
  ['#ff6f91', '#ffffff', '#ffd6e0'], ['#4a9df0', '#ffffff', '#ffd23f'], ['#e8452c', '#ffd23f', '#ffffff'],
  ['#ffffff', '#2fa8e0', '#ff8a3d'], ['#7b5cd6', '#ffd23f', '#ffffff'], ['#2fbf5f', '#ffffff', '#ffd23f'],
  ['#1f2f4f', '#ffd23f', '#ff8a3d'], ['#f2f2f2', '#e8452c', '#2a2a2a'], ['#ffb3c7', '#7b5cd6', '#ffffff'],
  ['#00a6a6', '#ffe066', '#ffffff'], ['#c0392b', '#f1c40f', '#ffffff'], ['#2c3e50', '#1abc9c', '#ecf0f1'],
  ['#f39c12', '#2c3e50', '#ffffff'], ['#8e44ad', '#f1c40f', '#ffffff'], ['#16a085', '#f39c12', '#ffffff'],
  ['#111111', '#d4af37', '#ffffff'], ['#d4af37', '#111111', '#ffffff'],
];
const PATTERNS = ['stripe', 'wave', 'dual', 'lotus', 'gradient', 'dots', 'zigzag', 'clouds', 'stripe', 'wave'];

function lerp(a, b, t) { return a + (b - a) * t; }
function roundPrice(p) {
  if (p <= 0) return 0;
  const step = p < 5e6 ? 50000 : p < 3e7 ? 250000 : 1000000;
  return Math.round(p / step) * step;
}

export const BUSES = [];
LINES.forEach((line, li) => {
  for (let i = 0; i < 20; i++) {
    const t = i / 19;
    const tt = Math.pow(t, 1.6); // giá tăng dần mạnh về cuối
    const lv = LIVERIES[(i * 7 + li * 3) % LIVERIES.length];
    const tier = i < 5 ? 'Thường' : i < 10 ? 'Tốt' : i < 15 ? 'Cao cấp' : i < 19 ? 'Sang trọng' : 'Huyền thoại';
    BUSES.push({
      id: `${line.id}-${i + 1}`,
      line: line.id, lineIdx: li, idx: i,
      name: `${NAMES[line.id][i]}`,
      fullName: `${line.name} ${NAMES[line.id][i]}`,
      tier,
      price: i === 0 && li === 0 ? 0 : roundPrice(lerp(line.price[0], line.price[1], tt)),
      cap: Math.round(lerp(line.cap[0], line.cap[1], t)),
      vmax: Math.round(lerp(line.vmax[0], line.vmax[1], t)),
      acc: +lerp(line.acc[0], line.acc[1], t).toFixed(2),
      grip: +lerp(0.85, 1.15, t).toFixed(2),
      comfort: Math.round(lerp(40, 100, t)),
      color: lv[0], stripe: lv[1], accent: lv[2],
      pattern: PATTERNS[(i + li) % PATTERNS.length],
      extras: {
        roofAC: i % 3 !== 1,
        chrome: i >= 10,
        lightbar: i >= 14 || (li === 4 && i >= 6),
        skirt: i >= 6,
        spoiler: li === 4 && i >= 8,
        openTop: li === 3 && (i % 5 === 2),
        gold: i === 19,
        rims: i >= 12 ? 'star' : i >= 6 ? 'spoke' : 'basic',
        lanterns: li === 1 && i % 6 === 5,
      },
      L: line.L * (i >= 15 ? 1.04 : 1),
      W: line.W, H: line.H, deck: line.deck, front: line.front, electric: line.electric,
      fare: line.fare,
    });
  }
});

export function fmtMoney(v) {
  const s = Math.round(v).toLocaleString('vi-VN');
  return s + 'đ';
}
export function fmtShort(v) {
  if (v >= 1e9) return (v / 1e9).toFixed(1).replace('.0', '') + ' tỷ';
  if (v >= 1e6) return (v / 1e6).toFixed(v >= 1e7 ? 0 : 1).replace('.0', '') + ' tr';
  if (v >= 1e3) return Math.round(v / 1e3) + 'k';
  return Math.round(v) + 'đ';
}

// Bộ sinh số ngẫu nhiên có hạt giống (để map luôn giống nhau mỗi lần)
export function rng(seed) {
  let s = seed >>> 0 || 1;
  return () => {
    s ^= s << 13; s >>>= 0; s ^= s >> 17; s ^= s << 5; s >>>= 0;
    return s / 4294967296;
  };
}
