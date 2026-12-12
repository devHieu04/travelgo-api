import { PlaceKind, Region } from './enums.js';

/**
 * Dữ liệu mẫu cho môi trường dev/test. Giá là ước lượng tham khảo cho dev,
 * chưa được team kiểm chứng (`dataVerifiedAt` để trống). Dữ liệu phát hành
 * nạp qua quy trình riêng, không dùng bộ này.
 */

type Hours = { open: string; close: string } | 'always' | null;

export type SeedPlace = {
  key: string;
  name: string;
  kind: PlaceKind;
  address: string;
  latitude: number;
  longitude: number;
  priceMin: number | null;
  priceMax: number | null;
  durationMinutes: number | null;
  hours: Hours;
};

export type SeedDestination = {
  key: string;
  name: string;
  region: Region;
  province: string;
  description: string;
  latitude: number;
  longitude: number;
  places: SeedPlace[];
};

export type SeedTemplate = {
  key: string;
  destination: string;
  title: string;
  summary: string;
  estCostPerPerson: number;
  /** Mỗi ngày là danh sách [giờ bắt đầu, khoá địa điểm hoặc tiêu đề tự do, phút, chi phí/người]. */
  days: [string, string, number, number][][];
};

export type SeedHoliday = {
  key: string;
  name: string;
  startsOn: string;
  endsOn: string;
  surchargePercentMin: number;
  surchargePercentMax: number;
  note: string;
  sourceUrl: string;
};

const p = (
  key: string,
  name: string,
  kind: PlaceKind,
  address: string,
  [latitude, longitude]: [number, number],
  [priceMin, priceMax]: [number | null, number | null],
  durationMinutes: number | null,
  hours: Hours,
): SeedPlace => ({
  key,
  name,
  kind,
  address,
  latitude,
  longitude,
  priceMin,
  priceMax,
  durationMinutes,
  hours,
});

const { Attraction, Restaurant, Cafe, Lodging, Other } = PlaceKind;

export const DESTINATIONS: SeedDestination[] = [
  {
    key: 'da-nang',
    name: 'Đà Nẵng',
    region: Region.Central,
    province: 'Đà Nẵng',
    description:
      'Thành phố biển với bãi Mỹ Khê, bán đảo Sơn Trà và Bà Nà Hills.',
    latitude: 16.0544,
    longitude: 108.2022,
    places: [
      p(
        'my-khe',
        'Bãi biển Mỹ Khê',
        Attraction,
        'Võ Nguyên Giáp, Phước Mỹ, Sơn Trà, Đà Nẵng',
        [16.061, 108.247],
        [0, 0],
        120,
        { open: '05:00', close: '23:00' },
      ),
      p(
        'ba-na',
        'Sun World Bà Nà Hills & Cầu Vàng',
        Attraction,
        'Thôn An Sơn, Hòa Ninh, Hòa Vang, Đà Nẵng',
        [15.9977, 107.9881],
        [850_000, 950_000],
        360,
        { open: '08:00', close: '17:30' },
      ),
      p(
        'nam-danh',
        'Hải sản Năm Đảnh',
        Restaurant,
        'K139/H59/38 Trần Quang Khải, Thọ Quang, Sơn Trà, Đà Nẵng',
        [16.0884, 108.2453],
        [120_000, 250_000],
        90,
        { open: '10:00', close: '21:30' },
      ),
      p(
        'ut-tich',
        'Cà phê Út Tịch (Phố xưa)',
        Cafe,
        '102 Bạch Đằng, Hải Châu, Đà Nẵng',
        [16.0697, 108.2246],
        [35_000, 60_000],
        60,
        { open: '06:30', close: '22:30' },
      ),
      p(
        'sala',
        'Sala Danang Beach Hotel',
        Lodging,
        '36–38 Lâm Hoành, Phước Mỹ, Sơn Trà, Đà Nẵng',
        [16.0632, 108.2453],
        [850_000, 1_500_000],
        null,
        'always',
      ),
      p(
        'cho-han',
        'Chợ Hàn',
        Other,
        '119 Trần Phú, Hải Châu 1, Hải Châu, Đà Nẵng',
        [16.068, 108.224],
        [50_000, 300_000],
        60,
        { open: '06:00', close: '19:00' },
      ),
      p(
        'cau-rong',
        'Cầu Rồng',
        Attraction,
        'Nguyễn Văn Linh, Hải Châu, Đà Nẵng',
        [16.0612, 108.2272],
        [0, 0],
        45,
        'always',
      ),
    ],
  },
  {
    key: 'hoi-an',
    name: 'Hội An',
    region: Region.Central,
    province: 'Quảng Nam',
    description: 'Phố cổ ven sông Hoài, đèn lồng và ẩm thực miền Trung.',
    latitude: 15.8801,
    longitude: 108.338,
    places: [
      p(
        'pho-co',
        'Phố cổ Hội An',
        Attraction,
        'Minh An, Hội An, Quảng Nam',
        [15.877, 108.327],
        [120_000, 120_000],
        180,
        'always',
      ),
      p(
        'cho-dem',
        'Chợ đêm Nguyễn Hoàng',
        Other,
        'Nguyễn Hoàng, An Hội, Hội An, Quảng Nam',
        [15.8762, 108.3253],
        [30_000, 150_000],
        90,
        { open: '17:00', close: '23:00' },
      ),
      p(
        'pho-cu',
        'Cà phê Phố Cũ',
        Cafe,
        'Phố cổ Hội An, Quảng Nam',
        [15.8774, 108.3289],
        [45_000, 80_000],
        60,
        { open: '08:00', close: '21:00' },
      ),
      p(
        'cao-lau',
        'Cao lầu Bà Bé',
        Restaurant,
        'Chợ Hội An, Trần Phú, Hội An, Quảng Nam',
        [15.8766, 108.3306],
        [35_000, 50_000],
        45,
        { open: '07:00', close: '18:00' },
      ),
      p(
        'an-bang',
        'Biển An Bàng',
        Attraction,
        'Cẩm An, Hội An, Quảng Nam',
        [15.9123, 108.3403],
        [0, 0],
        150,
        { open: '05:00', close: '19:00' },
      ),
    ],
  },
  {
    key: 'da-lat',
    name: 'Đà Lạt',
    region: Region.Central,
    province: 'Lâm Đồng',
    description: 'Thành phố cao nguyên mát mẻ, đồi thông và chợ đêm.',
    latitude: 11.9404,
    longitude: 108.4583,
    places: [
      p(
        'ho-xuan-huong',
        'Hồ Xuân Hương',
        Attraction,
        'Trung tâm Đà Lạt, Lâm Đồng',
        [11.942, 108.44],
        [0, 0],
        60,
        'always',
      ),
      p(
        'cho-dem-da-lat',
        'Chợ đêm Đà Lạt',
        Other,
        'Nguyễn Thị Minh Khai, Phường 1, Đà Lạt',
        [11.9431, 108.437],
        [30_000, 200_000],
        90,
        { open: '17:00', close: '23:30' },
      ),
      p(
        'lang-bian',
        'Núi Langbiang',
        Attraction,
        'Lạc Dương, Lâm Đồng',
        [12.047, 108.44],
        [50_000, 150_000],
        240,
        { open: '07:00', close: '17:00' },
      ),
      p(
        'lau-ga',
        'Lẩu gà lá é Tao Ngộ',
        Restaurant,
        '5 Đường 3/4, Phường 3, Đà Lạt',
        [11.93, 108.445],
        [150_000, 300_000],
        90,
        { open: '10:00', close: '22:00' },
      ),
    ],
  },
  {
    key: 'ha-noi',
    name: 'Hà Nội',
    region: Region.North,
    province: 'Hà Nội',
    description:
      'Thủ đô ngàn năm với phố cổ, hồ Hoàn Kiếm và ẩm thực đường phố.',
    latitude: 21.0285,
    longitude: 105.8542,
    places: [
      p(
        'ho-guom',
        'Hồ Hoàn Kiếm',
        Attraction,
        'Hoàn Kiếm, Hà Nội',
        [21.0288, 105.8525],
        [0, 0],
        60,
        'always',
      ),
      p(
        'van-mieu',
        'Văn Miếu – Quốc Tử Giám',
        Attraction,
        '58 Quốc Tử Giám, Đống Đa, Hà Nội',
        [21.0277, 105.8355],
        [70_000, 70_000],
        90,
        { open: '08:00', close: '17:00' },
      ),
      p(
        'bun-cha',
        'Bún chả Hương Liên',
        Restaurant,
        '24 Lê Văn Hưu, Hai Bà Trưng, Hà Nội',
        [21.0181, 105.8536],
        [50_000, 100_000],
        45,
        { open: '08:00', close: '20:30' },
      ),
      p(
        'cafe-giang',
        'Cà phê Giảng',
        Cafe,
        '39 Nguyễn Hữu Huân, Hoàn Kiếm, Hà Nội',
        [21.0337, 105.8549],
        [30_000, 50_000],
        45,
        { open: '07:00', close: '22:00' },
      ),
    ],
  },
  {
    key: 'sa-pa',
    name: 'Sa Pa',
    region: Region.North,
    province: 'Lào Cai',
    description: 'Thị trấn vùng cao với ruộng bậc thang và đỉnh Fansipan.',
    latitude: 22.3364,
    longitude: 103.8438,
    places: [
      p(
        'fansipan',
        'Sun World Fansipan Legend',
        Attraction,
        'Nguyễn Chí Thanh, Sa Pa, Lào Cai',
        [22.333, 103.827],
        [750_000, 850_000],
        300,
        { open: '07:30', close: '17:30' },
      ),
      p(
        'cat-cat',
        'Bản Cát Cát',
        Attraction,
        'San Sả Hồ, Sa Pa, Lào Cai',
        [22.329, 103.833],
        [150_000, 150_000],
        150,
        { open: '06:00', close: '18:00' },
      ),
    ],
  },
  {
    key: 'ho-chi-minh',
    name: 'TP. Hồ Chí Minh',
    region: Region.South,
    province: 'TP. Hồ Chí Minh',
    description: 'Thành phố năng động, chợ Bến Thành và phố đi bộ về đêm.',
    latitude: 10.7769,
    longitude: 106.7009,
    places: [
      p(
        'ben-thanh',
        'Chợ Bến Thành',
        Other,
        'Lê Lợi, Bến Thành, Quận 1, TP. HCM',
        [10.7725, 106.698],
        [50_000, 500_000],
        90,
        { open: '06:00', close: '18:00' },
      ),
      p(
        'bui-vien',
        'Phố đi bộ Bùi Viện',
        Attraction,
        'Bùi Viện, Phạm Ngũ Lão, Quận 1, TP. HCM',
        [10.767, 106.693],
        [0, 300_000],
        120,
        { open: '18:00', close: '02:00' },
      ),
      p(
        'com-tam',
        'Cơm tấm Ba Ghiền',
        Restaurant,
        '84 Đặng Văn Ngữ, Phú Nhuận, TP. HCM',
        [10.793, 106.672],
        [60_000, 120_000],
        45,
        { open: '07:00', close: '21:00' },
      ),
    ],
  },
  {
    key: 'phu-quoc',
    name: 'Phú Quốc',
    region: Region.South,
    province: 'Kiên Giang',
    description: 'Đảo ngọc với bãi Sao, chợ đêm và hoàng hôn Dinh Cậu.',
    latitude: 10.2899,
    longitude: 103.984,
    places: [
      p(
        'bai-sao',
        'Bãi Sao',
        Attraction,
        'An Thới, Phú Quốc, Kiên Giang',
        [10.057, 104.037],
        [0, 0],
        180,
        'always',
      ),
      p(
        'cho-dem-pq',
        'Chợ đêm Phú Quốc',
        Other,
        'Bạch Đằng, Dương Đông, Phú Quốc',
        [10.217, 103.959],
        [50_000, 400_000],
        90,
        { open: '17:00', close: '23:30' },
      ),
    ],
  },
];

export const TEMPLATES: SeedTemplate[] = [
  {
    key: 'da-nang-3n2d',
    destination: 'da-nang',
    title: 'Khám phá Đà Nẵng 3 ngày 2 đêm',
    summary: 'Biển Mỹ Khê, Bà Nà Hills, chợ Hàn và hải sản Sơn Trà.',
    estCostPerPerson: 2_500_000,
    days: [
      [
        ['08:00', 'my-khe', 150, 0],
        ['11:30', 'nam-danh', 90, 200_000],
        ['15:00', 'ut-tich', 60, 50_000],
        ['20:00', 'cau-rong', 45, 0],
      ],
      [
        ['07:30', 'ba-na', 420, 900_000],
        ['18:30', 'Ăn tối tự chọn', 90, 200_000],
      ],
      [
        ['08:00', 'cho-han', 90, 300_000],
        ['10:30', 'Trả phòng, ra sân bay', 60, 0],
      ],
    ],
  },
  {
    key: 'hoi-an-2n1d',
    destination: 'hoi-an',
    title: 'Hội An 2 ngày 1 đêm',
    summary: 'Phố cổ, chợ đêm và biển An Bàng.',
    estCostPerPerson: 1_200_000,
    days: [
      [
        ['09:00', 'pho-co', 180, 120_000],
        ['12:30', 'cao-lau', 45, 50_000],
        ['15:00', 'pho-cu', 60, 60_000],
        ['18:30', 'cho-dem', 120, 150_000],
      ],
      [
        ['07:00', 'an-bang', 150, 0],
        ['11:00', 'Mua quà, về', 60, 200_000],
      ],
    ],
  },
  {
    key: 'da-lat-3n2d',
    destination: 'da-lat',
    title: 'Đà Lạt 3 ngày 2 đêm',
    summary: 'Hồ Xuân Hương, Langbiang, chợ đêm và lẩu gà lá é.',
    estCostPerPerson: 2_000_000,
    days: [
      [
        ['14:00', 'ho-xuan-huong', 60, 0],
        ['18:00', 'cho-dem-da-lat', 120, 150_000],
      ],
      [
        ['07:30', 'lang-bian', 240, 150_000],
        ['18:30', 'lau-ga', 90, 250_000],
      ],
      [['08:00', 'Cà phê sáng, mua đặc sản', 120, 200_000]],
    ],
  },
  {
    key: 'ha-noi-2n1d',
    destination: 'ha-noi',
    title: 'Hà Nội 2 ngày 1 đêm',
    summary: 'Hồ Gươm, Văn Miếu, bún chả và cà phê trứng.',
    estCostPerPerson: 900_000,
    days: [
      [
        ['08:00', 'ho-guom', 60, 0],
        ['09:30', 'van-mieu', 90, 70_000],
        ['12:00', 'bun-cha', 45, 80_000],
        ['15:00', 'cafe-giang', 45, 40_000],
      ],
      [['08:00', 'Dạo phố cổ', 180, 100_000]],
    ],
  },
  {
    key: 'hcm-2n1d',
    destination: 'ho-chi-minh',
    title: 'Sài Gòn 2 ngày 1 đêm',
    summary: 'Chợ Bến Thành, cơm tấm và phố đi bộ Bùi Viện.',
    estCostPerPerson: 1_000_000,
    days: [
      [
        ['09:00', 'ben-thanh', 90, 200_000],
        ['12:00', 'com-tam', 45, 80_000],
        ['20:00', 'bui-vien', 120, 200_000],
      ],
      [['09:00', 'Cà phê sáng, về', 90, 60_000]],
    ],
  },
];

const ZNEWS_304 =
  'https://lifestyle.zingnews.vn/pha-san-ke-hoach-du-lich-304-vi-gia-ve-nong-len-tung-ngay-post1638200.html';
const VNE_PEAK =
  'https://e.vnexpress.net/news/travel/why-tourist-price-gouging-rears-its-head-every-peak-season-5072906.html';
const VOV_DALAT =
  'https://vov.vn/xa-hoi/da-lat-nhieu-khach-san-gia-phong-tang-gap-3-lan';

/** Ngày nghỉ 2027 là ngày dự kiến cho dev; cập nhật theo lịch nghỉ chính thức. */
export const HOLIDAYS: SeedHoliday[] = [
  {
    key: 'tet-duong-lich-2027',
    name: 'Tết Dương lịch 2027',
    startsOn: '2027-01-01',
    endsOn: '2027-01-03',
    surchargePercentMin: 12,
    surchargePercentMax: 20,
    note: 'Phòng và dịch vụ thường phụ thu 12–20% dịp lễ.',
    sourceUrl: VNE_PEAK,
  },
  {
    key: 'tet-nguyen-dan-2027',
    name: 'Tết Nguyên đán 2027',
    startsOn: '2027-02-04',
    endsOn: '2027-02-10',
    surchargePercentMin: 100,
    surchargePercentMax: 200,
    note: 'Có nơi giá phòng tăng gấp 2–3 lần ngày thường.',
    sourceUrl: VOV_DALAT,
  },
  {
    key: '30-4-2027',
    name: 'Giải phóng miền Nam và Quốc tế Lao động 2027',
    startsOn: '2027-04-30',
    endsOn: '2027-05-02',
    surchargePercentMin: 20,
    surchargePercentMax: 25,
    note: 'Tour đường bộ 2–4 ngày phụ thu 20–25%, tuyến dài 25–30%; vé máy bay tăng mạnh.',
    sourceUrl: ZNEWS_304,
  },
  {
    key: 'quoc-khanh-2027',
    name: 'Quốc khánh 2027',
    startsOn: '2027-09-02',
    endsOn: '2027-09-05',
    surchargePercentMin: 12,
    surchargePercentMax: 20,
    note: 'Phòng và dịch vụ thường phụ thu 12–20% dịp lễ.',
    sourceUrl: VNE_PEAK,
  },
];
