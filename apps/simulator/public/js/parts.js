// 実在する部品の公表値と、部品の組み合わせから機体の諸元を計算する処理。
// PARTS の数字は src のページに載っている値。載っていない値は「推定」とコメントし、ESTIMATED にも書く。
(function (g) {
  const DS = (g.DS = g.DS || {});
  const G = 9.81,
    RHO = 1.225,
    PI = Math.PI,
    IN = 0.0254,
    RPM = PI / 30;
  const LIG = 'https://www.ligpower.com/product/';

  const PARTS = {
    // wb：対角のモーター間隔 mm、m：重さ g、prop：付けられるプロペラの直径（インチ）。
    // foot（床から機体の中心まで m。X500 は脚の高さ215mm）と CdA は、それ以外は推定
    frame: {
      name: 'フレーム',
      short: 'フレーム',
      items: {
        martian3: {
          name: 'Martian IV 140（3インチ）',
          wb: 140,
          m: 40.1,
          prop: 3.1,
          holes: [9, 12],
          style: 'fpv',
          foot: 0.018,
          wire: 10,
          src: 'https://rcdrone.top/products/3-inch-fpv-frame-kit-martian-iv',
        },
        mark4_5: {
          name: 'Mark4 225（5インチ）',
          wb: 225,
          m: 102,
          prop: 5.2,
          holes: [16],
          style: 'fpv',
          foot: 0.024,
          wire: 25,
          ali: true,
          src: 'https://rcdrone.top/products/mark4-5inch-fpv-frame-kit',
        },
        mark4_7: {
          name: 'Mark4 295（7インチ）',
          wb: 295,
          m: 121,
          prop: 7.1,
          holes: [16],
          style: 'fpv',
          foot: 0.026,
          wire: 35,
          ali: true,
          src: 'https://rcdrone.top/products/mark4-5inch-fpv-frame-kit',
        },
        source5: {
          name: 'TBS Source One V5（5インチ）',
          wb: 226,
          holes: [16],
          ali: true,
          m: 118,
          prop: 5.2,
          style: 'fpv',
          foot: 0.024,
          wire: 25,
          src: 'https://oscarliang.com/source-one-v5',
        },
        source7: {
          name: 'TBS Source One V5（7インチ）',
          wb: 320,
          m: 143.5,
          prop: 7.1,
          holes: [16, 19],
          style: 'fpv',
          foot: 0.026,
          wire: 35,
          src: 'https://www.progressiverc.com/products/tbs-source-one-v5-7-inch-dc-quad-frame',
        },
        evoque5: {
          name: 'iFlight Nazgul Evoque F5 V3（5インチ）',
          wb: 239,
          holes: [16],
          ali: true,
          m: 256,
          prop: 5.2,
          style: 'fpv',
          foot: 0.027,
          wire: 25,
          src: 'https://shop.iflight.com/Nazgul-Evoque-F5-V3-Frame-Kit-Pro2407',
        },
        chimera7: {
          name: 'iFlight Chimera7 ECO（7インチ）',
          wb: 327,
          holes: [16, 19],
          ali: true,
          m: 357,
          prop: 7.1,
          style: 'fpv',
          foot: 0.03,
          wire: 35,
          src: 'https://shop.iflight.com/Chimera7-ECO-Frame-kit-Pro2079',
        },
        mark4_8: {
          name: 'Mark4 V2 367（8インチ）',
          wb: 367,
          m: 214,
          prop: 8.1,
          holes: [16, 19],
          style: 'fpv',
          foot: 0.03,
          wire: 40,
          ali: true,
          src: 'https://captainrc.com/products/3k-carbon-fiber-frame-mark4-v2-8inch-367mm-9inch-387mm-10inch-427mm-wheelbase-rc-fpv-freestyle-racing-drone-frame-kit',
        },
        mark4_10: {
          name: 'Mark4 V2 427（10インチ）',
          wb: 427,
          m: 227,
          prop: 10.1,
          holes: [16, 19],
          style: 'fpv',
          foot: 0.03,
          wire: 45,
          ali: true,
          src: 'https://captainrc.com/products/3k-carbon-fiber-frame-mark4-v2-8inch-367mm-9inch-387mm-10inch-427mm-wheelbase-rc-fpv-freestyle-racing-drone-frame-kit',
        },
        f450: {
          name: 'DJI Flame Wheel F450（10インチ）',
          wb: 450,
          holes: [16, 19],
          ali: true,
          m: 282,
          prop: 10,
          style: 'f450',
          foot: 0.07,
          wire: 60,
          src: 'https://www.manualsdir.com/manuals/585910/dji-f450-v20-f450-v21.html?page=7',
        },
        s500: {
          name: 'S500（10インチ）',
          wb: 480,
          m: 405,
          prop: 10.1,
          holes: [16, 19, 25],
          style: 'x500',
          foot: 0.17,
          wire: 60,
          ali: true,
          src: 'https://hobbyking.com/en_us/s500-glass-fiber-quadcopter-frame-480mm-integrated-pcb-version.html',
        },
        x500: {
          name: 'Holybro X500 V2（10インチ）',
          wb: 500,
          holes: [16, 19],
          ali: true,
          m: 610,
          prop: 10,
          style: 'x500',
          foot: 0.215,
          wire: 60,
          src: 'https://docs.holybro.com/drone-development-kit/px4-development-kit-x500v2',
        },
      },
    },
    // kv：回転数/V、i0：無負荷電流 A、imax：最大電流 A、st：固定子の [直径, 高さ] mm。
    // test：メーカーの推力試験 [プロペラ, 出力%, 電圧 V, 電流 A, 回転数 rpm, 推力 g, トルク N·m（載っているものだけ）]
    motor: {
      name: 'モーター',
      short: 'モーター',
      items: {
        f1404_3800: {
          name: 'T-Motor F1404 3800KV',
          kv: 3800,
          m: 9.34,
          i0: 0.5,
          imax: 19,
          st: [14, 4],
          shaft: 'm2',
          ali: true,
          src: LIG + 'f1404-kv3800-fpv-motor.html',
          test: [
            ['gf3016', 60, 15.94, 6.54, 26555, 206.52],
            ['gf3016', 80, 15.87, 11.2, 32843, 275.66],
            ['gf3016', 100, 15.76, 16.19, 37705, 324.52],
          ],
        },
        f1404_4600: {
          name: 'T-Motor F1404 4600KV',
          kv: 4600,
          m: 9.34,
          i0: 0.6,
          imax: 20,
          st: [14, 4],
          shaft: 'm2',
          ali: true,
          src: LIG + 'f1404-kv3800-fpv-motor.html',
          test: [
            ['gf3016', 60, 15.88, 7.64, 30006, 233.36],
            ['gf3016', 80, 15.78, 12.5, 35813, 300.59],
            ['gf3016', 100, 15.64, 17.54, 40053, 344.73],
          ],
        },
        // 回転数の公表がないモーターは rm（巻線の抵抗 Ω）を使う。XING-E Pro の i0 は推定
        xinge_1800: {
          name: 'iFlight XING-E Pro 2207 1800KV',
          kv: 1800,
          m: 33.8,
          i0: 1.2,
          imax: 35.22,
          rm: 0.0815,
          st: [22, 7],
          shaft: 'm5',
          ali: true,
          src: 'https://www.rotorama.com/assets/docs/4ab75ddabbe2478dd6efc465bf2c7064/46333-1/xing-e-pro-2207-1800kv-manual-en.pdf',
          test: [
            ['5043', 100, 24, 29.95, 0, 1567],
            ['5045', 100, 24, 27.48, 0, 1598],
          ],
        },
        eco2207_1700: {
          name: 'EMAX ECO II 2207 1700KV',
          kv: 1700,
          m: 33.4,
          i0: 1.2,
          imax: 38,
          rm: 0.072,
          st: [22, 7],
          shaft: 'm5',
          ali: true,
          src: 'https://shop.emax-usa.com/collections/power-systems/products/eco-ii-2207-brushless-motor-1700kv-1900kv-2400kv',
          test: [['hq5540', 100, 25.2, 35.8, 0, 1980]],
        },
        eco2207_1900: {
          name: 'EMAX ECO II 2207 1900KV',
          kv: 1900,
          m: 33.6,
          i0: 1.4,
          imax: 45,
          rm: 0.059,
          st: [22, 7],
          shaft: 'm5',
          ali: true,
          src: 'https://shop.emax-usa.com/collections/power-systems/products/eco-ii-2207-brushless-motor-1700kv-1900kv-2400kv',
          test: [['dal5046', 100, 25.2, 40.6, 0, 2020]],
        },
        ex2306_1800: {
          name: 'RCINPOWER EX2306 Plus 1800KV',
          kv: 1800,
          m: 34,
          i0: 1.15,
          imax: 40,
          rm: 0.078,
          st: [23, 6],
          shaft: 'm5',
          src: 'https://www.rotorama.com/assets/docs/46288acc249a75fa14be8147717e170f/50472-1/manual-ex2306plus-1800kv-en.pdf',
          test: [
            ['gf5040', 100, 22.2, 26.7, 0, 1488],
            ['gf5045', 100, 22.2, 29.4, 0, 1519],
          ],
        },
        p2306_1750: {
          name: 'T-Motor P2306 V3 1750KV',
          kv: 1750,
          m: 32,
          i0: 0.85,
          imax: 34.8,
          st: [23, 6],
          shaft: 'm5',
          src: LIG + 'p2306-v3-fpv-motor.html',
          test: [
            ['p49436', 60, 25.1, 11.4, 22133, 777.8],
            ['p49436', 80, 25, 20.2, 27144, 1185.3],
            ['p49436', 100, 24.9, 33.9, 31822, 1614.3],
            ['t5143s', 60, 25.1, 11.7, 21868, 771.4],
            ['t5143s', 80, 25, 20.7, 26946, 1207.8],
            ['t5143s', 100, 24.8, 34.8, 31277, 1612.1],
          ],
        },
        p2306_1950: {
          name: 'T-Motor P2306 V3 1950KV',
          kv: 1950,
          m: 32,
          i0: 1.2,
          imax: 40.4,
          st: [23, 6],
          shaft: 'm5',
          src: LIG + 'p2306-v3-fpv-motor.html',
          test: [
            ['p49436', 60, 25.1, 14.1, 23135, 849.2],
            ['p49436', 80, 25, 24.3, 28476, 1314.2],
            ['p49436', 100, 24.8, 40, 32673, 1708.6],
            ['t5143s', 60, 25.1, 14.5, 22715, 846.1],
            ['t5143s', 80, 25, 24.8, 28077, 1313.9],
            ['t5143s', 100, 24.8, 40.4, 32061, 1687.9],
          ],
        },
        f60_1750: {
          name: 'T-Motor F60 PRO V 1750KV',
          kv: 1750,
          m: 34.3,
          i0: 1.0,
          imax: 40.5,
          st: [22, 7.5],
          shaft: 'm5',
          src: LIG + 'f60prov-fpv-motor.html',
          test: [
            ['t5147', 60, 25.1, 13.7, 21409, 910.7],
            ['t5147', 80, 25.0, 24.3, 26122, 1403.4],
            ['t5147', 100, 24.8, 40.5, 30527, 1882.5],
            ['gf51466', 60, 25.1, 13.2, 22349, 877.6],
            ['gf51466', 80, 25.0, 22.1, 27050, 1340.0],
            ['gf51466', 100, 24.8, 37.7, 31867, 1829.2],
          ],
        },
        f60_1950: {
          name: 'T-Motor F60 PRO V 1950KV',
          kv: 1950,
          m: 33.9,
          i0: 1.1,
          imax: 49.3,
          st: [22, 7.5],
          shaft: 'm5',
          src: LIG + 'f60prov-fpv-motor.html',
          test: [
            ['t5147', 60, 25.1, 17.6, 22540, 996.7],
            ['t5147', 80, 24.9, 30.5, 27582, 1559.5],
            ['t5147', 100, 24.7, 49.3, 31401, 1990.4],
            ['gf51466', 60, 25.1, 16.1, 23495, 981.0],
            ['gf51466', 80, 24.9, 28.2, 28763, 1530.8],
            ['gf51466', 100, 24.7, 46.9, 33163, 1958.3],
          ],
        },
        v2207_1950: {
          name: 'T-Motor VELOX V2207 V3 1950KV',
          ali: true,
          kv: 1950,
          m: 37.1,
          i0: 1.32,
          imax: 45,
          st: [22, 7],
          shaft: 'm5',
          src: LIG + 'v2207-v3-kv1950-fpv-motor.html',
          test: [
            ['t5147', 60, 23.8, 16.4, 22518.4, 913.8],
            ['t5147', 80, 23.6, 27.6, 27149.5, 1349.3],
            ['t5147', 100, 23.4, 45.0, 31612.6, 1788.2],
          ],
        },
        f90_1300: {
          name: 'T-Motor F90 1300KV',
          kv: 1300,
          m: 46.6,
          i0: 0.95,
          imax: 45.1,
          st: [28, 6.5],
          shaft: 'm5',
          src: LIG + 'f90-kv1950-fpv-motor.html',
          test: [
            ['hq7043', 60, 24.01, 14.27, 14807, 1290.19],
            ['hq7043', 80, 23.78, 27.73, 17739, 1865.32],
            ['hq7043', 100, 23.48, 45.11, 19617, 2360.61],
            ['gf7042', 60, 24.04, 12.15, 15407, 1196.6],
            ['gf7042', 80, 23.83, 24.52, 18809, 1783.25],
            ['gf7042', 100, 23.54, 41.26, 21357, 2116.55],
          ],
        },
        f90_1500: {
          name: 'T-Motor F90 1500KV',
          kv: 1500,
          m: 46.7,
          i0: 1.2,
          imax: 47.4,
          st: [28, 6.5],
          shaft: 'm5',
          src: LIG + 'f90-kv1950-fpv-motor.html',
          // GF 7042 の行は、回転数が 1300KV の行と全部同じで写し間違いと思われるため使わない
          test: [
            ['hq7043', 60, 23.61, 18.65, 15178, 1361.51],
            ['hq7043', 80, 23.3, 34.52, 17025, 1793.87],
            ['hq7043', 100, 23.01, 47.37, 18501, 2102.78],
          ],
        },
        // 途中の行は出力%の公表がないため0にしている。全開の行は回転数の公表がない
        eco2807_1300: {
          name: 'EMAX ECO II 2807 1300KV',
          kv: 1300,
          m: 47.6,
          i0: 1.3,
          imax: 52,
          rm: 0.058,
          st: [28, 7],
          shaft: 'm5',
          ali: true,
          src: 'https://www.rotorama.com/assets/docs/af1a6b7b7aa519058f4be979a30a3bcb/46221-1/emax-eco-ii-2807-1300kv-manual-en.pdf',
          test: [
            ['gf7040', 0, 25.2, 4.1, 11000, 500],
            ['gf7040', 0, 25.2, 6.4, 12800, 700],
            ['gf7040', 0, 25.2, 9.3, 14400, 900],
            ['gf7040', 0, 25.2, 12.5, 15700, 1100],
            ['hq7035', 0, 25.2, 4, 10100, 500],
            ['hq7035', 0, 25.2, 6.4, 11700, 700],
            ['hq7035', 0, 25.2, 9.2, 13200, 900],
            ['hq7035', 0, 25.2, 12.4, 14600, 1100],
            ['gf7040', 100, 25.2, 45.2, 0, 2490],
            ['hq7035', 100, 25.2, 47.1, 0, 2580],
            ['gf7042', 100, 25.2, 47.9, 0, 2190],
            ['hq7043', 100, 25.2, 51.2, 0, 2640],
          ],
        },
        bh2810_1180: {
          name: 'BrotherHobby Avenger 2810 1180KV',
          kv: 1180,
          m: 65,
          i0: 1.0,
          imax: 43.5,
          rm: 0.06356,
          st: [28, 10],
          shaft: 'm5',
          src: 'https://www.rotorama.cz/assets/docs/2b4d3995004bfc12eea084e0cd3ae29e/51399-1/brotherhobby-avenger-2810-1180kv-manual-en.pdf',
          test: [
            ['hq7043', 60, 24, 11.2, 13322, 961],
            ['hq7043', 80, 23.8, 26.7, 17706, 1807],
            ['hq7043', 100, 23.7, 43.5, 19769, 2339],
          ],
        },
        v2812_925: {
          name: 'T-Motor VELOX V2812 925KV',
          kv: 925,
          m: 78.6,
          i0: 1.16,
          imax: 41.4,
          st: [28, 12],
          shaft: 'm5',
          ali: true,
          src: LIG + 'v2812-kv1155-fpv-motor.html',
          test: [
            ['gf8040', 60, 25.1, 9.8, 11764.9, 1028.3],
            ['gf8040', 80, 24.9, 19.6, 15013, 1728.9],
            ['gf8040', 100, 24.7, 34.7, 17843.1, 2556.5],
            ['hq8045', 60, 25, 12, 9961.83, 1099.2],
            ['hq8045', 80, 24.8, 24.2, 12473.19, 1787.1],
            ['hq8045', 100, 24.5, 41.4, 14533.92, 2476.8],
          ],
        },
        v2812_1155: {
          name: 'T-Motor VELOX V2812 1155KV',
          kv: 1155,
          m: 78,
          i0: 1.52,
          imax: 63.1,
          st: [28, 12],
          shaft: 'm5',
          ali: true,
          src: LIG + 'v2812-kv1155-fpv-motor.html',
          test: [
            ['gf8040', 60, 25, 16.2, 14016, 1402.6],
            ['gf8040', 80, 24.7, 34.1, 17549.3, 2375],
            ['gf8040', 100, 24.3, 57.5, 20334.9, 3352.8],
            ['hq8045', 60, 24.9, 19.9, 11564.01, 1511.5],
            ['hq8045', 80, 24.5, 40.5, 14091.12, 2356.6],
            ['hq8045', 100, 24.1, 63.1, 15759.63, 3014.2],
          ],
        },
        v3115_640: {
          name: 'T-Motor VELOX V3115 640KV',
          kv: 640,
          m: 113.3,
          i0: 1.1,
          imax: 62,
          st: [31, 15],
          shaft: 'm5',
          ali: true,
          src: LIG + 'V3115-kv640-fpv-motor.html',
          test: [
            ['hq1050', 60, 32, 16.1, 9540, 2107],
            ['hq1050', 80, 32, 35.22, 12023, 3450],
            ['hq1050', 100, 31, 60.77, 13871, 4693],
          ],
        },
        air2216: {
          name: 'T-Motor AIR2216II 920KV',
          kv: 920,
          m: 64,
          i0: 0.8,
          imax: 17,
          st: [22, 16],
          shaft: 'air',
          src: LIG + 'air-gear-450II-combo-set.html',
          test: [
            ['t1045', 50, 16, 3.6, 5780, 447, 0.06],
            ['t1045', 75, 16, 9.2, 8096, 906, 0.12],
            ['t1045', 100, 16, 16.37, 9857, 1332, 0.18],
          ],
        },
        x2212_980: {
          name: 'SunnySky X2212 980KV',
          kv: 980,
          m: 57,
          i0: 0.6,
          imax: 26,
          rm: 0.092,
          st: [22, 12],
          shaft: 'air',
          ali: true,
          src: 'https://buddyrc.com/products/sunnsky-x2212',
          test: [
            ['apc1047', 100, 11.1, 19.9, 7748, 1100],
            ['apc1047', 100, 14.8, 29, 9409, 1650],
          ],
        },
        mn2212: {
          name: 'T-Motor MN2212 920KV V2.0',
          kv: 920,
          m: 65,
          i0: 0.5,
          imax: 15,
          st: [22, 12],
          shaft: 'air',
          src: LIG + 'mn2212-v2-motor-navigator-type.html',
          test: [
            ['t9545', 75, 11.1, 4.3, 6400, 385],
            ['t9545', 100, 11.1, 8.1, 7800, 617],
          ],
        },
      },
    },
    // d：直径、p：ピッチ（インチ）、n：羽根の枚数、m：1枚の重さ g
    prop: {
      name: 'プロペラ',
      short: 'プロペラ',
      items: {
        gf3016: {
          name: 'Gemfan Hurricane 3016-3',
          d: 76.49 / 25.4,
          p: 1.6,
          n: 3,
          m: 1.18,
          shaft: 'm2',
          src: 'https://www.gemfanhobby.com/3016-hurricane-pc-3-blade.html',
        },
        p49436: {
          name: 'T-Motor P49436-3',
          d: 4.9,
          p: 4.3,
          n: 3,
          m: 3.5,
          shaft: 'm5',
          src: 'https://www.getfpv.com/distribution/tiger-motors/propellers/t-motor-pacer-series-p49436-propeller-set-of-4.html',
        },
        t5143s: {
          name: 'T-Motor T5143S-3',
          d: 5.1,
          p: 4.3,
          n: 3,
          m: 4.1,
          shaft: 'm5',
          src: 'https://www.getfpv.com/t-motor-t5143s-propeller-set-of-4.html',
        },
        t5147: {
          name: 'T-Motor T5147-3',
          d: 5.1,
          p: 4.7,
          n: 3,
          m: 4.4,
          shaft: 'm5',
          src: 'https://www.getfpv.com/t-motor-t5147-propeller-set-of-10.html',
        },
        gf51466: {
          name: 'Gemfan Hurricane 51466-3 V2',
          d: 5.1,
          p: 3.6,
          n: 3,
          m: 4.2,
          shaft: 'm5',
          src: 'https://www.racedayquads.com/collections/5-props/products/gemfan-hurricane-mck-51466-3-v2-tri-blade-5-1-prop-4-pack-choose-color',
        },
        hq7043: {
          name: 'HQProp 7x4x3',
          d: 7,
          p: 4,
          n: 3,
          m: 9.27,
          shaft: 'm5',
          src: 'https://www.getfpv.com/propellers/mini-quad-propellers/hqprop-dp-7x4x3-propeller-set-of-4-light-grey.html',
        },
        gf7042: {
          name: 'Gemfan Flash 7042-2',
          d: 178.39 / 25.4,
          p: 3.6,
          n: 2,
          m: 5.52,
          shaft: 'm5',
          src: 'https://racedayquads.com/products/gemfan-flash-7042-bi-blade-7-prop-4-pack-choose-your-color',
        },
        gf7040: {
          name: 'Gemfan Flash 7040-3',
          d: 178.43 / 25.4,
          p: 4,
          n: 3,
          m: 7.9,
          shaft: 'm5',
          src: 'https://www.getfpv.com/gemfan-flash-7040-durable-3-blade-propeller-set-of-4-clear.html',
        },
        hq7035: {
          name: 'HQProp 7x3.5x3',
          d: 7,
          p: 3.5,
          n: 3,
          m: 7.8,
          shaft: 'm5',
          src: 'https://www.getfpv.com/hqprop-dp-7x3-5x3-v1s-pc-propeller-set-of-4-smoke-grey.html',
        },
        gf8040: {
          name: 'Gemfan 8040-3',
          d: 204 / 25.4,
          p: 4,
          n: 3,
          m: 10.5,
          shaft: 'm5',
          ali: true,
          src: 'https://www.racedayquads.com/products/gemfan-cinelifter-8040-tri-blade-8-1-prop-2-pack-black',
        },
        hq8045: {
          name: 'HQProp MacroQuad 8x4.5x3',
          d: 8,
          p: 4.5,
          n: 3,
          m: 15.5,
          shaft: 'm5',
          src: 'https://www.getfpv.com/hqprop-macroquad-8x4-5x3-propeller-ccw-black-glass-fiber-reinforced-nylon.html',
        },
        hq1050: {
          name: 'HQProp MacroQuad 10x5x3',
          d: 10,
          p: 5,
          n: 3,
          m: 23.3,
          shaft: 'm5',
          ali: true,
          src: 'https://www.getfpv.com/hqprop-macroquad-10x5x3-3-blade-propeller-set-of-4.html',
        },
        apc1047: {
          name: 'APC 10x4.7 SlowFly',
          d: 10,
          p: 4.7,
          n: 2,
          m: 11.9,
          shaft: 'air',
          src: 'https://www.motionrc.com/products/apc-10x4-7-slow-flyer-electric-propeller-black-lpb10047sf',
        },
        t1045: {
          name: 'T-Motor T1045',
          d: 10,
          p: 4.5,
          n: 2,
          m: 13,
          shaft: 'air',
          src: LIG + 'air-gear-450II-combo-set.html',
        },
      },
    },
    // s：直列の数、mah：容量、c：連続放電の倍率、box：長さ・幅・高さ mm
    battery: {
      name: 'バッテリー',
      short: '電池',
      items: {
        gnb4s850: {
          name: 'GNB 4S 850mAh 80C',
          s: 4,
          mah: 850,
          c: 80,
          m: 112,
          box: [58, 33, 31],
          src: 'https://pyrodrone.com/products/gnb-850mah-4s-14-8v-80c-160c-xt30',
        },
        ovo4s1300: {
          name: 'OVONIC 4S 1300mAh 100C',
          s: 4,
          mah: 1300,
          c: 100,
          m: 156,
          box: [73, 34, 29],
          ali: true,
          src: 'https://rcdrone.top/products/ovonic-1300mah-4s-battery',
        },
        cnhl4s1500: {
          name: 'CNHL Black 4S 1500mAh 100C',
          s: 4,
          mah: 1500,
          c: 100,
          m: 183,
          box: [75, 37, 34],
          src: 'https://slrcstore.com/product/cnhl-black-series-1500mah-4s-100c-lipo-battery/',
        },
        cnhl4s2200: {
          name: 'CNHL Black 4S 2200mAh 40C',
          s: 4,
          mah: 2200,
          c: 40,
          m: 183,
          box: [78, 35, 34],
          src: 'https://chinahobbyline.com/products/cnhl-black-2200mah-4s-shorty-lipo-battery-xt60',
        },
        cnhl4s5000: {
          name: 'CNHL G+Plus 4S 5000mAh 100C',
          s: 4,
          mah: 5000,
          c: 100,
          m: 563.5,
          box: [146, 48, 36],
          src: 'https://chinahobbyline.com/products/cnhl-g-plus-5000mah-14-8v-4s-100c-lipo-battery-with-xt90-plug',
        },
        b4s1400: {
          name: 'Tattu R-Line V4 4S 1400mAh 130C',
          s: 4,
          mah: 1400,
          c: 130,
          m: 158,
          box: [75, 38, 28],
          src: 'https://www.progressiverc.com/products/tattu-r-line-v4-4s-1400mah-130c',
        },
        b4s3700: {
          name: 'Tattu 4S 3700mAh 45C',
          s: 4,
          mah: 3700,
          c: 45,
          m: 361,
          box: [136, 44, 29],
          src: 'https://www.readymaderc.com/products/details/tattu-3700mah-45c-4s1p-lipo-xt60',
        },
        b4s5200: {
          name: 'Tattu 4S 5200mAh 35C',
          s: 4,
          mah: 5200,
          c: 35,
          m: 429.8,
          box: [139, 47, 37],
          src: 'https://www.readymaderc.com/products/details/tattu-5200mah-4s1p-35c-xt60',
        },
        cnhl6s1300: {
          name: 'CNHL Black 6S 1300mAh 100C',
          s: 6,
          mah: 1300,
          c: 100,
          m: 230,
          box: [76, 47, 35],
          ali: true,
          src: 'https://www.getfpv.com/cnhl-black-series-100c-6s-lipo-battery-1300mah.html',
        },
        gnb6s1300: {
          name: 'GNB 6S 1300mAh 120C',
          s: 6,
          mah: 1300,
          c: 120,
          m: 226,
          box: [76, 46, 35],
          src: 'https://pyrodrone.com/products/gaoneng-gnb-1300mah-22-2v-6s-120c-lipo-battery-xt60',
        },
        cnhl6s5000: {
          name: 'CNHL Black 6S 5000mAh 65C',
          s: 6,
          mah: 5000,
          c: 65,
          m: 790,
          box: [146, 56, 51],
          src: 'https://chinahobbyline.com/products/cnhl-black-series-5000mah-22-2v-6s-65c-lipo-battery-with-xt90-plug',
        },
        b6s1300: {
          name: 'Tattu R-Line V3 6S 1300mAh 120C',
          s: 6,
          mah: 1300,
          c: 120,
          m: 208,
          box: [75, 38, 38],
          src: 'https://www.progressiverc.com/tattu-r-line-v3-6s-1300mah-120c.html',
        },
        b6s1800: {
          name: 'Tattu R-Line V5 6S 1800mAh 150C',
          s: 6,
          mah: 1800,
          c: 150,
          m: 287,
          box: [77, 38, 46],
          src: 'https://genstattu.com/tattu-r-line-version-5-0-1800mah-6s-150c-22-2v-lipo-battery-pack-with-xt60-plug/',
        },
        b6s2200: {
          name: 'Tattu R-Line V5 6S 2200mAh 150C',
          s: 6,
          mah: 2200,
          c: 150,
          m: 346,
          box: [106.3, 34.17, 48.96],
          src: 'https://www.readymaderc.com/products/details/86770-tattu-r-line-version-5-0-2200mah-6s-150c-22-2v-lipo-battery-pack-with-xt60-plug',
        },
        b6s3300: {
          name: 'Tattu 6S 3300mAh 35C',
          s: 6,
          mah: 3300,
          c: 35,
          m: 540,
          box: [138, 44, 44],
          src: 'https://lumenier.com/products/tattu-3300mah-6s-35c-lipo-battery',
        },
      },
    },
    // a：1モーターあたりの連続電流 A、s：使える電池の直列数、m：4モーター分の重さ g
    esc: {
      name: 'ESC（モーターの駆動回路）',
      short: 'ESC',
      items: {
        mini35: {
          name: 'SpeedyBee F405 Mini用 BLS 35A 4-in-1',
          q: 'speedybee f405 mini stack',
          a: 35,
          s: [3, 6],
          m: 7.2,
          hole: 20,
          src: 'https://oscarliang.com/speedybee-f405-mini-fc-stack',
        },
        bl50: {
          name: 'SpeedyBee BL32 50A 4-in-1',
          a: 50,
          s: [3, 6],
          m: 19.2,
          hole: 30.5,
          src: 'https://www.fpvfaster.com.au/products/speedybee-stack-f7-v3-flight-controller-50a-bl32-4in1-heatsink-esc-bluetooth-wifi-30-5x30-5mm',
        },
        bls60: {
          name: 'SpeedyBee BLS 60A 4-in-1',
          a: 60,
          s: [3, 6],
          m: 23.5,
          hole: 30.5,
          ali: true,
          src: 'https://www.flyingtech.co.uk/product/speedybee-f405-v4-bls-flight-controller-stack',
        },
        bls55: {
          name: 'SpeedyBee BLS 55A 4-in-1',
          hole: 30.5,
          ali: true,
          a: 55,
          s: [3, 6],
          m: 23.5,
          src: 'https://oscarliang.com/speedybee-f405-v4/',
        },
        xr40: {
          name: 'Hobbywing XRotor 40A × 4',
          q: 'hobbywing xrotor 40a',
          a: 40,
          s: [2, 6],
          m: 60,
          arm: true,
          src: 'https://www.hobbywing.com/en/products/xrotor-40a122',
        },
        air20: {
          name: 'T-Motor AIR 20A × 4',
          q: 't-motor air 20a esc',
          a: 20,
          s: [3, 4],
          m: 84,
          arm: true,
          src: LIG + 'air-gear-450II-combo-set.html',
        },
      },
    },
    // w：消費電力 W（推定）
    fc: {
      name: 'フライトコントローラー',
      short: 'フライトコントローラー',
      items: {
        f405mini: {
          name: 'SpeedyBee F405 Mini',
          m: 9.6,
          w: 2,
          hole: 20,
          fw: 'Betaflight',
          src: 'https://oscarliang.com/speedybee-f405-mini-fc-stack',
        },
        f7v3: {
          name: 'SpeedyBee F7 V3',
          m: 10.7,
          w: 2,
          hole: 30.5,
          fw: 'Betaflight',
          src: 'https://www.fpvfaster.com.au/products/speedybee-stack-f7-v3-flight-controller-50a-bl32-4in1-heatsink-esc-bluetooth-wifi-30-5x30-5mm',
        },
        f405: {
          name: 'SpeedyBee F405 V4',
          hole: 30.5,
          fw: 'Betaflight',
          ali: true,
          m: 10.5,
          w: 2,
          src: 'https://oscarliang.com/speedybee-f405-v4/',
        },
        pix6c: {
          name: 'Holybro Pixhawk 6C ＋ M10 GPS',
          fw: 'PX4',
          q: 'holybro pixhawk 6c',
          ali: true,
          m: 59.3 + 32,
          w: 3,
          gps: true,
          src: 'https://docs.px4.io/main/en/flight_controller/pixhawk6c.html',
          src2: 'https://docs.holybro.com/gps-and-rtk-system/m8n-m9n-m10-gps/standard-m10-m9n-m8n-gps/overview',
        },
      },
    },
    cam: {
      name: 'カメラ',
      short: 'カメラ',
      items: {
        none: { name: 'なし', m: 0, w: 0 },
        ratel2: {
          name: 'Caddx Ratel 2',
          m: 5.9,
          w: 1,
          analog: true,
          src: 'https://www.getfpv.com/fpv/cameras/flight-cameras/caddx-ratel-2-micro-starlight-1200tvl-low-latency-fpv-camera.html',
        },
        walksnail: {
          name: 'Walksnail Avatar HD Kit V2',
          m: 22.6,
          w: 9,
          ali: true,
          src: 'https://uavgarage.com/shop/caddx-walksnail-avatar-hd-kit-v2-dual-antennas-version',
        },
        phoenix2: {
          analog: true,
          name: 'RunCam Phoenix 2',
          m: 9,
          w: 1,
          src: 'https://runcam.com/products/runcam-phoenix-2',
        },
        o4pro: {
          name: 'DJI O4 Air Unit Pro',
          m: 32,
          w: 9,
          src: 'https://www.dji.com/o4-air-unit/specs',
        },
      },
    },
    // proto：電波の方式（同じ方式のプロポとつながる）、out：フライトコントローラーへ送る信号
    rx: {
      name: '受信機',
      short: '受信機',
      items: {
        rp1: {
          ali: true,
          name: 'RadioMaster RP1 V2（ExpressLRS）',
          m: 2.2,
          w: 0.5,
          proto: 'ELRS24',
          out: ['CRSF'],
          src: 'https://www.radiomasterrc.com/products/rp1-expresslrs-2-4ghz-nano-receiver',
        },
        ep1: {
          name: 'Happymodel EP1（ExpressLRS）',
          m: 0.41,
          w: 0.5,
          proto: 'ELRS24',
          out: ['CRSF'],
          ali: true,
          src: 'https://www.rotorama.com/assets/docs/6b30837393145aff4b100b4cd568604d/46830-1/manual-ep1-tcxo-en.pdf',
        },
        crossfire: {
          mhz900: true,
          name: 'TBS Crossfire Nano RX',
          m: 0.5,
          w: 0.5,
          proto: 'CRSF',
          out: ['CRSF', 'SBUS', 'PPM', 'PWM'],
          src: 'https://team-blacksheep.com/products/prod:crossfire_nano_rx',
        },
        rxsr: {
          name: 'FrSky R-XSR（ACCST / ACCESS）',
          m: 1.5,
          w: 0.5,
          proto: 'FRSKY',
          out: ['SBUS', 'PPM'],
          src: 'https://www.getfpv.com/radios/receivers/frsky-r-xsr-2-4ghz-16ch-accst-micro-receiver-w-s-bus-cppm.html',
        },
        ia6b: {
          ali: true,
          name: 'FlySky FS-iA6B（AFHDS 2A）',
          m: 14.9,
          w: 0.5,
          proto: 'AFHDS2A',
          out: ['IBUS'],
          src: 'https://www.getfpv.com/flysky-fs-ia6b-receiver-6ch-2-4g-afhds-2a-telemetry-receiver.html',
        },
        r3006sb: {
          name: 'Futaba R3006SB（T-FHSS）',
          m: 8.5,
          w: 0.5,
          proto: 'TFHSS',
          out: ['SBUS'],
          src: 'https://motionrc.com/products/futaba-r3006sb-6-channel-t-fhss-telemetry-receiver-01102306-3',
        },
      },
    },
    // ここからボディの部品。m は4つ分などの1組の重さ。area は前から見た面積 m²（推定）。
    // hole：合うモーターの取り付け穴、prop：合うプロペラの直径、od：外径 m、frames：合うフレーム
    guard: {
      name: 'プロペラガード',
      short: 'プロペラガード',
      items: {
        none: { name: 'なし', m: 0 },
        geprc3: {
          name: 'GEPRC 3インチ用ガード',
          m: 6.3 * 4,
          hole: [9],
          prop: [2.5, 3.1],
          od: 0.087,
          h: 0.0205,
          area: 0.004,
          src: 'https://www.unmannedtechshop.co.uk/products/geprc-3-prop-guard-4pc',
        },
        stan3: {
          name: 'Stan FPV 3インチ用ダクト',
          m: 10.2 * 4,
          hole: [9],
          prop: [2.5, 3.05],
          od: 0.084,
          h: 0.036,
          area: 0.0075,
          src: 'https://www.getfpv.com/stan-fpv-3-injected-udp-propeller-guards-full-conversion-kit.html',
        },
        hk5: {
          name: 'HobbyKing 250クラス用ガード（5インチ）',
          q: '5 inch propeller guard',
          m: 4.5 * 4,
          hole: [16, 19],
          prop: [4.5, 5.1],
          od: 0.145,
          h: 0.002,
          area: 0.0012,
          ali: true,
          src: 'https://hobbyking.com/en_us/propeller-guards-for-the-250-class-racer-5inch-set-of-4.html',
        },
        f450slim: {
          name: 'F450用ガード（軽いもの）',
          q: 'f450 propeller guard',
          m: 50,
          frames: ['f450'],
          prop: [8, 10],
          od: 0.305,
          h: 0.006,
          area: 0.005,
          ali: true,
          src: 'https://zbotic.in/product/4pcs-blades-protection-frame-guard-protective-cover-for-f450-f550-propeller/',
        },
        f450wide: {
          name: 'F450用ガード（7〜13インチ用）',
          q: 'f450 f550 propeller guard 10 inch',
          m: 135,
          frames: ['f450'],
          prop: [7, 13],
          od: 0.31,
          h: 0.012,
          area: 0.01,
          ali: true,
          src: 'https://www.flyingtech.co.uk/product/7-13-inch-propeller-guard-pack-for-f450-f550-quadcopter/',
        },
      },
    },
    // h：床から腕までの高さ m
    leg: {
      name: '脚',
      short: '脚',
      items: {
        none: { name: 'フレームのまま', m: 0 },
        tpu43: {
          name: 'JMT TPUの脚（22・23mmのモーター用）',
          q: 'fpv tpu landing skid 4pcs',
          m: 22,
          hole: [16],
          h: 0.041,
          area: 0.003,
          src: 'https://www.xt-xinte.com/JMT-3D-Print-TPU-Landing-Skid-3D-Printing-Landing-Gear-for-FPV-Racing-Drone-RC-Quadcopter-4pcs-Set-p687121.html',
        },
        dji130: {
          name: 'DJI F450用の脚（高さ130mm）',
          q: 'f450 landing gear',
          m: 15 * 4,
          frames: ['f450'],
          h: 0.13,
          area: 0.006,
          ali: true,
          src: 'https://www.getfpv.com/dji-flame-wheel-450-550-landing-gear-set-4.html',
        },
        cf200: {
          name: 'F450用カーボンの脚（高さ200mm）',
          q: 'f450 carbon fiber landing gear',
          m: 92,
          frames: ['f450'],
          h: 0.2,
          area: 0.008,
          skid: true,
          src: 'https://www.flyingtech.co.uk/product/carbon-fibre-multirotor-landing-gear-for-dji-f450-or-similar/',
        },
      },
    },
    cover: {
      name: 'カバー・上の板',
      short: 'カバー',
      items: {
        none: { name: 'なし', m: 0 },
        pad: {
          name: 'Source One V5 バッテリーパッド',
          q: 'tbs source one v5',
          m: 10,
          frames: ['source5'],
          area: 0,
          src: 'https://oscarliang.com/source-one-v5',
        },
        tl2852: {
          name: 'Tarot TL2852 カバー',
          q: 'tarot tl2852',
          m: 58,
          frames: ['f450', 's500', 'x500'],
          box: [0.155, 0.05],
          area: 0.004,
          src: 'https://www.flyingtech.co.uk/product/tarot-multirotor-canopy-protective-cover-tl2852',
        },
      },
    },
  };
  // フレームを選んだときの、組み合わせの出発点
  const SETS = {
    martian3: ['f1404_3800', 'gf3016', 'gnb4s850', 'mini35', 'f405mini', 'ratel2', 'ep1'],
    mark4_5: ['xinge_1800', 't5143s', 'cnhl6s1300', 'bls55', 'f405', 'walksnail', 'ep1'],
    mark4_7: ['eco2807_1300', 'hq7035', 'b6s2200', 'bls60', 'f405', 'walksnail', 'ep1'],
    mark4_8: ['v2812_925', 'gf8040', 'b6s3300', 'bls60', 'f405', 'walksnail', 'ep1'],
    mark4_10: ['v3115_640', 'hq1050', 'cnhl6s5000', 'bls60', 'f405', 'walksnail', 'ep1'],
    s500: ['x2212_980', 't1045', 'cnhl4s5000', 'xr40', 'pix6c', 'none', 'rp1'],
    source7: ['eco2807_1300', 'gf7040', 'b6s2200', 'bls60', 'f405', 'walksnail', 'ep1'],
    source5: ['f60_1950', 't5147', 'b6s1300', 'bls55', 'f405', 'o4pro', 'rp1'],
    evoque5: ['f60_1750', 'gf51466', 'b6s1800', 'bls55', 'f405', 'o4pro', 'rp1'],
    chimera7: ['f90_1300', 'hq7043', 'b6s2200', 'bls55', 'f405', 'o4pro', 'rp1'],
    f450: ['air2216', 't1045', 'b4s3700', 'air20', 'pix6c', 'none', 'rp1'],
    x500: ['air2216', 't1045', 'b4s5200', 'air20', 'pix6c', 'none', 'rp1'],
  };
  const BODY = ['guard', 'leg', 'cover']; // 付けなくてもよいボディの部品
  const KEYS = ['frame', 'motor', 'prop', 'battery', 'esc', 'fc', 'cam', 'rx', ...BODY];
  const startSet = (f) =>
    Object.fromEntries(KEYS.map((k, i) => [k, i ? SETS[f][i - 1] || 'none' : f]));
  // 組み方のサンプル：選ぶと、部品が全部そろう
  const build = (...ids) => Object.fromEntries(KEYS.map((k, i) => [k, ids[i] || 'none']));
  const BUILDS = [
    {
      id: 'mini',
      name: '3インチの小型機',
      note: '軽くて小さい。4Sの電池と、小さい基板を使う',
      parts: startSet('martian3'),
    },
    {
      id: 'duct',
      name: 'ガード付きの3インチ',
      note: 'プロペラをダクトで囲む。ぶつけやすい練習向け',
      parts: { ...startSet('martian3'), guard: 'stan3' },
    },
    {
      id: 'ali5',
      name: '定番の5インチ',
      note: 'AliExpressでそろえやすい、Mark4の組み合わせ',
      parts: startSet('mark4_5'),
    },
    {
      id: 'ali7',
      name: '定番の7インチ',
      note: 'Mark4の7インチで、長く飛ばす',
      parts: startSet('mark4_7'),
    },
    {
      id: 'first',
      name: '初めてのFPV',
      note: '電圧の低い4Sの電池で、5インチの推力をおさえる',
      parts: build('source5', 'f60_1750', 'gf51466', 'b4s1400', 'bls55', 'f405', 'phoenix2', 'rp1'),
    },
    {
      id: 'race',
      name: 'レース',
      note: '軽いフレームと小さい6Sの電池で、加速を優先する',
      parts: build('source5', 'f60_1950', 't5147', 'b6s1300', 'bls55', 'f405', 'phoenix2', 'rp1'),
    },
    {
      id: 'free',
      name: 'アクロ撮影',
      note: '丈夫なフレームに、デジタル映像のカメラを積む',
      parts: build('evoque5', 'v2207_1950', 'gf51466', 'b6s1800', 'bls55', 'f405', 'o4pro', 'rp1'),
    },
    {
      id: 'long',
      name: '7インチ長距離',
      note: '大きい2枚羽根で、電気を節約して飛ぶ',
      parts: build('chimera7', 'f90_1300', 'gf7042', 'b6s2200', 'bls55', 'f405', 'o4pro', 'ep1'),
    },
    {
      id: 'hover',
      name: '長時間ホバリング',
      note: '軽い10インチ機に、容量の大きい電池を積む',
      parts: build('f450', 'air2216', 't1045', 'b4s5200', 'air20', 'pix6c', 'none', 'rp1'),
    },
    {
      id: 'auto',
      name: '自律飛行の実験',
      note: 'GPSとPixhawkを載せた、開発用の10インチ機',
      parts: build('x500', 'air2216', 't1045', 'b4s5200', 'air20', 'pix6c', 'none', 'rp1'),
    },
  ];
  const ESTIMATED =
    '電池の内部抵抗、一部のモーターの抵抗と無負荷電流、モーターの取り付け穴の間隔、配線・ねじの重さ、電子部品の消費電力、部品の置き場所、X500以外の脚の高さ、空気抵抗（ガード・脚・カバーの分を含む）、ガードの強さは、公表値が見つからないため推定です。モーターの配置は正方形とみなします。ガードが推力を増減させる効果は、計算に入れていません。';
  const fixBuild = (b) => {
    const f = b && Object.hasOwn(PARTS.frame.items, b.frame) ? b.frame : 'source5',
      out = startSet(f);
    for (const k of KEYS) if (b && Object.hasOwn(PARTS[k].items, b[k])) out[k] = b[k];
    return out;
  };

  // ---- 推力試験の表から、モーターとプロペラの係数を求める ----
  // モーター：V = Kt·ω + R·I、軸トルク = Kt·(I − I0)。Kt は KV から（トルクが載っていれば、その値から）求める。
  // R は巻線だけでなく ESC での損失も含む値で、出力100%の行に合わせる
  const mean = (a) => a.reduce((s, v) => s + v, 0) / a.length;
  const MOTOR = {},
    PROP = {};
  const motors = Object.entries(PARTS.motor.items),
    newton = (r) => (r[5] / 1000) * G;
  // プロペラの推力 = kT·ω²（回転数が載っている行から）
  for (const [id, p] of Object.entries(PARTS.prop.items)) {
    const rows = motors.flatMap(([, m]) => m.test.filter((r) => r[0] === id && r[4]));
    PROP[id] = {
      kT: mean(rows.map((r) => newton(r) / (r[4] * RPM) ** 2)),
      D: p.d * IN,
      pitch: p.p * IN,
    };
  }
  // 行の回転速度。回転数の公表がなければ、推力とプロペラの kT から求める。どちらも無ければ 0
  const speed = (r) => (r[4] ? r[4] * RPM : PROP[r[0]] ? Math.sqrt(newton(r) / PROP[r[0]].kT) : 0);
  for (const [id, m] of motors) {
    const full = m.test.filter((r) => r[1] === 100 && speed(r)),
      q = full.filter((r) => r[6]);
    if (!full.length) continue;
    const kt = q.length ? mean(q.map((r) => r[6] / (r[3] - m.i0))) : 1 / (m.kv * RPM);
    MOTOR[id] = { kt, R: mean(full.map((r) => (r[2] - kt * speed(r)) / r[3])), i0: m.i0 };
  }
  // 回転速度を求められないモーターの R は、巻線の抵抗に、両方が分かるモーターでの比を掛けて推定する
  const ratio = mean(
    motors.filter(([id, m]) => MOTOR[id] && m.rm).map(([id, m]) => MOTOR[id].R / m.rm),
  );
  for (const [id, m] of motors)
    MOTOR[id] ??= { kt: 1 / (m.kv * RPM), R: m.rm * ratio, i0: m.i0, guess: true };
  // プロペラのトルク = kQ·ω²（全開の行から。無ければ途中の出力の行から）
  for (const [id, p] of Object.entries(PROP)) {
    const kQ = [],
      part = [];
    for (const [mid, m] of motors)
      for (const r of m.test) {
        if (r[0] !== id || !r[4]) continue;
        const { kt, R, i0 } = MOTOR[mid],
          w = r[4] * RPM;
        // 途中の出力：電力 V·I = kt·ω·Im + R·Im² から、モーターの電流 Im を求める
        const im = (Math.sqrt((kt * w) ** 2 + 4 * R * r[2] * r[3]) - kt * w) / (2 * R);
        if (r[1] === 100) kQ.push((kt * (r[3] - i0)) / (w * w));
        else part.push((kt * (im - i0)) / (w * w));
      }
    p.kQ = mean(kQ.length ? kQ : part);
  }

  // 電池：1セルの電圧（残量→V）と内部抵抗。
  // 抵抗は、R-Line 1300mAh の約5.5mΩ（getfpv の記事）を基準に、容量と放電倍率で換算した推定
  const cellV = (soc) =>
    soc > 0.15 ? 3.68 + (0.52 * (soc - 0.15)) / 0.85 : 3.2 + (0.48 * Math.max(0, soc)) / 0.15;
  const packR = (b) => 0.0055 * (1300 / b.mah) * Math.sqrt(120 / b.c) * b.s;

  // 出力 duty で回し続けたときの、4モーターのつり合い（回転数・電流・電圧）
  function steady(ph, soc, duty) {
    const E = cellV(soc) * ph.S;
    let lo = 0,
      hi = E / ph.kt,
      I = 0,
      V = E;
    for (let k = 0; k < 50; k++) {
      const w = (lo + hi) / 2;
      I = (ph.kQ * w * w) / ph.kt + ph.i0;
      V = E - ph.Rp * (4 * duty * I + ph.aux / E);
      duty * V > ph.kt * w + ph.R * I ? (lo = w) : (hi = w);
    }
    return { w: lo, I, V, pack: 4 * duty * I + ph.aux / E, T: ph.kT * lo * lo };
  }
  // 推力 T（1モーター）を出し続けるときの、電池の電流
  function draw(ph, soc, T) {
    const w = Math.sqrt(T / ph.kT),
      I = (ph.kQ * w * w) / ph.kt + ph.i0,
      Vm = ph.kt * w + ph.R * I,
      E = cellV(soc) * ph.S;
    let V = E;
    for (let k = 0; k < 20; k++) V = E - (ph.Rp * (4 * Vm * I + ph.aux)) / V;
    return { A: (4 * Vm * I + ph.aux) / V, V, duty: Vm / V };
  }

  const holeOf = (m) => (m.st[0] < 20 ? 9 : m.st[1] > 10 && m.shaft === 'm5' ? 19 : 16);

  // ---- 組み立て ----
  // ボディの部品が付かない理由。付くときは空
  function bodyWhy(k, b) {
    const q = PARTS[k].items[b[k]],
      M = PARTS.motor.items[b.motor],
      R = PARTS.prop.items[b.prop];
    if (q.frames && !q.frames.includes(b.frame)) return 'フレームの形';
    if (q.hole && !q.hole.includes(holeOf(M))) return '取り付け穴';
    if (q.prop && (R.d < q.prop[0] || R.d > q.prop[1])) return 'プロペラの大きさ';
    if (k === 'leg' && q.hole && PARTS.frame.items[b.frame].style !== 'fpv') return 'フレームの形';
    return '';
  }
  function assemble(b) {
    const P = Object.fromEntries(KEYS.map((k) => [k, PARTS[k].items[b[k]]]));
    const { frame: F, motor: M, prop: R, battery: B, esc: E, fc, cam, rx, guard, leg, cover } = P;
    const err = [],
      warn = [],
      why = []; // 飛べない理由を一言で
    const no = (tag, text) => (why.push(tag), err.push(text));
    const L = (F.wb / 2000) * Math.SQRT1_2,
      D = R.d * IN;
    // 取り付け穴の間隔は、固定子の直径ごとの標準
    if (!F.holes.includes(holeOf(M)))
      no(
        '取り付け穴',
        `モーターの取り付け穴（${holeOf(M)}mm）が、フレームの穴（${F.holes.join('・')}mm）と合いません。`,
      );
    if (R.d > F.prop)
      no('大きさ', `${R.d.toFixed(1)}インチのプロペラは、このフレームに入りません。`);
    if (R.shaft !== M.shaft) no('取り付け軸', 'モーターとプロペラの取り付け軸が合いません。');
    if (B.s < E.s[0] || B.s > E.s[1])
      no('電圧', `このESCは${E.s[0]}〜${E.s[1]}S用です。${B.s}Sの電池はつなげません。`);

    for (const k of BODY) {
      const t = bodyWhy(k, b);
      if (t) no(t, `「${P[k].name}」は、${t}が合わないため付きません。`);
    }
    if (E.hole && fc.hole && E.hole !== fc.hole)
      warn.push(
        `ESC（${E.hole}mm）とフライトコントローラー（${fc.hole}mm）は、取り付け穴の間隔が違います。変換の台が要ります。`,
      );

    const fpv = F.style === 'fpv',
      mass =
        (F.m +
          4 * M.m +
          4 * R.m +
          B.m +
          E.m +
          fc.m +
          cam.m +
          rx.m +
          F.wire +
          guard.m +
          leg.m +
          cover.m) /
        1000;
    // 回る部分の慣性：プロペラは先細りの板、モーターは重さの半分が外周で回るとみなす（推定）
    const rs = M.st[0] / 2000 + 0.0015,
      J = 0.6 * (R.m / 1000) * ((D * D) / 12) + 0.5 * (M.m / 1000) * rs * rs;
    const ph = {
      ...MOTOR[b.motor],
      ...PROP[b.prop],
      J,
      S: B.s,
      Ah: B.mah / 1000,
      Rp: packR(B),
      aux: fc.w + cam.w + rx.w,
      cellV,
    };
    // 推力が0になる進み方（ピッチの約1.2倍）。推定
    ph.J0 = (1.2 * ph.pitch) / ph.D;
    const full = steady(ph, 1, 1),
      Tmax = full.T;
    ph.w = full.w;

    // 慣性モーメント：部品を点・棒・箱として足し合わせる
    const I = [0, 0, 0];
    const put = (m, x, y, z, bx = 0, by = 0, bz = 0) => {
      m /= 1000;
      I[0] += m * (y * y + z * z + (by * by + bz * bz) / 12);
      I[1] += m * (x * x + z * z + (bx * bx + bz * bz) / 12);
      I[2] += m * (x * x + y * y + (bx * bx + by * by) / 12);
    };
    const corner = M.m + R.m + (E.arm ? E.m / 4 : 0);
    for (const [x, z] of [
      [1, 1],
      [1, -1],
      [-1, 1],
      [-1, -1],
    ]) {
      put(corner, x * L, 0.01, z * L);
      // ガードは輪（同じ慣性の四角い板に置き換える）、脚は腕の下の棒
      const ring = ((guard.od || 0) / 2) * Math.sqrt(6);
      put(guard.m / 4, x * L, 0.015, z * L, ring, 0, ring);
      put(leg.m / 4, x * L * 0.72, -(leg.h || 0) / 2, z * L * 0.72, 0, leg.h || 0, 0);
      // 腕（フレームの半分の重さ）は、中心から先端まで一様な棒
      const a = (F.m * 0.5) / 4000;
      I[0] += (a * L * L) / 3;
      I[2] += (a * L * L) / 3;
      I[1] += (a * 2 * L * L) / 3;
    }
    const hub = fpv ? [0.04, 0.03, 0.14] : [0.12, 0.04, 0.14];
    put(F.m * 0.5 + (E.arm ? 0 : E.m) + fc.m + cam.m + rx.m + F.wire, 0, 0, 0, ...hub);
    const box = B.box.map((v) => v / 1000);
    put(B.m, 0, fpv ? 0.046 : -0.04, 0, box[1], box[2], box[0]);

    put(cover.m, 0, 0.04, 0, 0.15, 0.05, 0.15);

    // 空気抵抗：X500 V2 の飛行試験の近似式（arXiv 2504.07802）を、大きさで換算
    const disc = (PI * D * D) / 4,
      dl = 0.5 * RHO * 0.01492 * 19.43 * Math.sqrt((mass * disc) / (1.55 * 0.05067)),
      // ボディの部品は、前から見た面積に抗力係数1を掛けて足す（推定）
      extra = BODY.reduce((a, k) => a + (P[k].area || 0), 0),
      dq = 0.5 * RHO * (0.01492 * (F.wb / 500) + extra);

    const W = mass * G,
      twr = (4 * Tmax) / W;
    if (twr < 1.5)
      no(
        '推力不足',
        `推力が重さの${twr.toFixed(1)}倍しかなく、安全に飛べません（1.5倍以上が必要）。`,
      );
    else if (twr < 2) warn.push('推力の余裕が小さめです。強い風では戻れないことがあります。');
    if (full.I > M.imax * 1.3)
      no(
        '電流が大きすぎる',
        `全開でモーターに${full.I.toFixed(0)}A流れます。公表の最大${M.imax}Aを大きく超えます。`,
      );
    else if (full.I > M.imax * 1.03)
      warn.push(
        `全開のとき、モーターの公表最大${M.imax}Aを超えます（${full.I.toFixed(0)}A）。短い時間だけにします。`,
      );
    if (full.I > E.a)
      warn.push(`全開のとき、ESCの連続${E.a}Aを超えます（${full.I.toFixed(0)}A）。`);
    const bmax = (B.mah / 1000) * B.c;
    if (full.pack > bmax)
      warn.push(
        `全開の${full.pack.toFixed(0)}Aは、電池の公表値${bmax.toFixed(0)}Aを超えます。電圧が大きく下がります。`,
      );

    let hover = null,
      minutes = 0;
    if (twr > 1.1) {
      hover = draw(ph, 0.6, W / 4);
      minutes = ((B.mah / 1000) * 0.8 * 60) / hover.A; // 残り20%まで
    }
    const rim = guard.od ? guard.od / 2 : 0,
      big = L + Math.max(D / 2, rim),
      wh = Math.sqrt(W / 4 / ph.kT),
      tau = J / ((ph.kt * ph.kt) / ph.R + 2 * ph.kQ * wh);
    // 約0.11秒を超えると、試し飛行で姿勢を保てなかった
    if (tau > 0.1)
      no(
        'モーターが小さい',
        'モーターに対してプロペラが重すぎます。回転をすばやく変えられず、姿勢を保てません。',
      );
    const craft = {
      name: '組んだ機体',
      note: `${Math.round(mass * 1000)} g。推力は重さの${twr.toFixed(1)}倍`,
      mass,
      I,
      lx: L,
      lz: L,
      Tmax,
      km: ph.kQ / ph.kT,
      tau: Math.max(0.02, tau),
      R: D / 2,
      dl,
      dq,
      guard: rim,
      foot: [fpv ? L : L * 0.72, leg.h || F.foot, fpv ? L * 0.95 : L * 0.72],
      clear: 0.03,
      wh: (B.mah / 1000) * 3.7 * B.s,
      // ガードがあると、1.5倍の速さまで当たっても壊れないとみなす（推定）
      bump: (fpv ? 3 : 1.2) * (rim ? 1.5 : 1),
      rate: fpv ? (F.prop > 6 ? { c: 180, m: 550 } : { c: 200, m: 670 }) : { c: 150, m: 420 },
      camTilt: fpv ? 25 : 0,
      gimbal: false,
      fpv,
      blades: R.n,
      // 音：全開の回転数（回/秒）から、羽根の通過音に近い高さにする
      tone: Math.min(330, (full.w / (2 * PI)) * R.n * 0.21),
      size: big,
      ph,
      parts: P,
    };
    return {
      ok: !err.length,
      err,
      why,
      warn,
      craft,
      parts: P,
      stat: { mass, twr, Tmax, full, hover, minutes, bmax },
    };
  }
  // 部品 k を id に替えたとき、ほかの部品もどれか替えないと飛べないなら、替える部品を探す。
  // 1つ替えて済む組を先に、無ければ2つ替える組を返す。どうしても合わないときは null
  function fitPart(b, k, id) {
    if (k === 'frame') return startSet(id);
    const n = { ...b, [k]: id };
    // 付かなくなるボディの部品は外す
    for (const q of BODY) if (q !== k && bodyWhy(q, n)) n[q] = 'none';
    if (assemble(n).ok) return n;
    const F = PARTS.frame.items[b.frame];
    if (k === 'motor' && !F.holes.includes(holeOf(PARTS.motor.items[id]))) return null;
    if (k === 'prop' && PARTS.prop.items[id].d > F.prop) return null;
    if (BODY.includes(k)) {
      const q = PARTS[k].items[id];
      if (q.frames && !q.frames.includes(b.frame)) return null;
      if (q.hole && !q.hole.some((h) => F.holes.includes(h))) return null;
      if (q.prop && q.prop[1] < F.prop * 0.9) return null; // 小さい機体用
      if (k === 'leg') return null;
    }
    const set = startSet(b.frame),
      // 出発点の部品を先に試す
      ids = (q) => [...new Set([set[q], ...Object.keys(PARTS[q].items)])],
      rest = ['prop', 'esc', 'battery', 'motor'].filter((q) => q !== k);
    const best = (list) => {
      const ok = list.map((v) => [v, assemble(v)]).filter((v) => v[1].ok);
      return (ok.find((v) => !v[1].warn.length) || ok[0])?.[0];
    };
    for (const q of rest) {
      const r = best(ids(q).map((v) => ({ ...n, [q]: v })));
      if (r) return r;
    }
    for (const q of rest)
      for (const t of rest.slice(rest.indexOf(q) + 1)) {
        const r = best(ids(q).flatMap((v) => ids(t).map((u) => ({ ...n, [q]: v, [t]: u }))));
        if (r) return r;
      }
    return null;
  }
  // 飛び方の目安。どれも assemble の諸元からの計算で、飛ばすときの物理と同じ式を使う
  const TILT = PI / 6;
  // 30度傾くまでの秒数：ホバリングから、左右のモーターの推力差を最大にしたとき
  function tiltTime(c) {
    const hov = (c.mass * G) / 4,
      acc = (4 * c.lx * Math.min(hov, c.Tmax - hov)) / c.I[2];
    if (acc <= 0) return Infinity;
    // 推力差は時定数 tau で遅れて立ち上がる
    const at = (t) => acc * (t * t * 0.5 - c.tau * t + c.tau ** 2 * (1 - Math.exp(-t / c.tau)));
    let lo = 0,
      hi = 5;
    for (let i = 0; i < 40; i++) {
      const t = (lo + hi) / 2;
      at(t) < TILT ? (lo = t) : (hi = t);
    }
    return hi;
  }
  // 速さ vax でプロペラに風が入るときの、全開の推力（4つの合計）
  function rush(ph, vax) {
    let w = ph.w,
      j = 0;
    for (let i = 0; i < 6; i++) {
      j = (vax * 2 * PI) / (w * ph.D) / ph.J0;
      w = steady({ ...ph, kQ: ph.kQ * Math.max(0.25, 1 - 0.75 * j * j) }, 1, 1).w;
    }
    return 4 * ph.kT * w * w * Math.max(0, 1 - j);
  }
  // 高さを保ったまま出せる、いちばん速い速さ（m/s、無風・満充電）
  function topSpeed(c) {
    const W = c.mass * G,
      can = (v) => {
        const drag = (c.dl + c.dq * v) * v,
          need = Math.hypot(W, drag); // 重さと空気抵抗につり合う推力
        return rush(c.ph, (v * drag) / need) >= need;
      };
    let lo = 0,
      hi = 120;
    for (let i = 0; i < 12; i++) {
      const v = (lo + hi) / 2;
      can(v) ? (lo = v) : (hi = v);
    }
    return lo;
  }
  // 組んだ部品の id
  const partIds = (P) =>
    Object.fromEntries(
      KEYS.map((k) => [k, Object.keys(PARTS[k].items).find((id) => PARTS[k].items[id] === P[k])]),
    );
  const feel = (r) => ({ tilt: tiltTime(r.craft), top: topSpeed(r.craft) });
  // 組んだ機体を登録する。飛べない組み合わせのときは、前の機体を残す
  function setBuild(b) {
    const r = assemble(b);
    if (r.ok) DS.CRAFTS.custom = r.craft;
    else if (!DS.CRAFTS.custom) DS.CRAFTS.custom = assemble(startSet('source5')).craft;
    return r;
  }
  Object.assign(DS, {
    PARTS,
    PART_KEYS: KEYS,
    BODY_KEYS: BODY,
    PART_NOTE: ESTIMATED,
    PART_FIT: { MOTOR, PROP },
    holeOf,
    fitPart,
    BUILDS,
    startSet,
    fixBuild,
    assemble,
    feel,
    partIds,
    setBuild,
    steady,
    draw,
  });
  if (DS.CRAFTS) setBuild(startSet('source5'));
})(typeof globalThis !== 'undefined' ? globalThis : window);
