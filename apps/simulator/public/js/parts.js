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
      items: {
        source5: {
          name: 'TBS Source One V5（5インチ）',
          wb: 226,
          m: 118,
          prop: 5.2,
          style: 'fpv',
          foot: 0.024,
          wire: 25,
          src: 'https://oscarliang.com/source-one-v5',
        },
        evoque5: {
          name: 'iFlight Nazgul Evoque F5 V3（5インチ）',
          wb: 239,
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
          m: 357,
          prop: 7.1,
          style: 'fpv',
          foot: 0.03,
          wire: 35,
          src: 'https://shop.iflight.com/Chimera7-ECO-Frame-kit-Pro2079',
        },
        f450: {
          name: 'DJI Flame Wheel F450（10インチ）',
          wb: 450,
          m: 282,
          prop: 10,
          style: 'f450',
          foot: 0.07,
          wire: 60,
          src: 'https://www.manualsdir.com/manuals/585910/dji-f450-v20-f450-v21.html?page=7',
        },
        x500: {
          name: 'Holybro X500 V2（10インチ）',
          wb: 500,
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
      items: {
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
      items: {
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
      items: {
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
      items: {
        bls55: {
          name: 'SpeedyBee BLS 55A 4-in-1',
          a: 55,
          s: [3, 6],
          m: 23.5,
          src: 'https://oscarliang.com/speedybee-f405-v4/',
        },
        air20: {
          name: 'T-Motor AIR 20A × 4',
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
      items: {
        f405: {
          name: 'SpeedyBee F405 V4',
          m: 10.5,
          w: 2,
          src: 'https://oscarliang.com/speedybee-f405-v4/',
        },
        pix6c: {
          name: 'Holybro Pixhawk 6C ＋ M10 GPS',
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
      items: {
        none: { name: 'なし', m: 0, w: 0 },
        phoenix2: {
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
      items: {
        rp1: {
          name: 'RadioMaster RP1 V2（ExpressLRS）',
          m: 2.2,
          w: 0.5,
          proto: 'ELRS24',
          out: ['CRSF'],
          src: 'https://www.radiomasterrc.com/products/rp1-expresslrs-2-4ghz-nano-receiver',
        },
        crossfire: {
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
  };
  // フレームを選んだときの、組み合わせの出発点
  const SETS = {
    source5: ['f60_1950', 't5147', 'b6s1300', 'bls55', 'f405', 'o4pro', 'rp1'],
    evoque5: ['f60_1750', 'gf51466', 'b6s1800', 'bls55', 'f405', 'o4pro', 'rp1'],
    chimera7: ['f90_1300', 'hq7043', 'b6s2200', 'bls55', 'f405', 'o4pro', 'rp1'],
    f450: ['air2216', 't1045', 'b4s3700', 'air20', 'pix6c', 'none', 'rp1'],
    x500: ['air2216', 't1045', 'b4s5200', 'air20', 'pix6c', 'none', 'rp1'],
  };
  const KEYS = ['frame', 'motor', 'prop', 'battery', 'esc', 'fc', 'cam', 'rx'];
  // 組み方のサンプル：選ぶと、部品が全部そろう
  const build = (...ids) => Object.fromEntries(KEYS.map((k, i) => [k, ids[i]]));
  const BUILDS = [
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
      note: '大きい2枚羽根と、900MHz帯の受信機を使う',
      parts: build(
        'chimera7',
        'f90_1300',
        'gf7042',
        'b6s2200',
        'bls55',
        'f405',
        'o4pro',
        'crossfire',
      ),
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
    '電池の内部抵抗、配線・ねじの重さ、電子部品の消費電力、部品の置き場所、X500以外の脚の高さと空気抵抗は、公表値が見つからないため推定です。モーターの配置は正方形とみなします。';
  const startSet = (f) => Object.fromEntries(KEYS.map((k, i) => [k, i ? SETS[f][i - 1] : f]));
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
  for (const [id, m] of Object.entries(PARTS.motor.items)) {
    const full = m.test.filter((r) => r[1] === 100),
      q = full.filter((r) => r[6]);
    const kt = q.length ? mean(q.map((r) => r[6] / (r[3] - m.i0))) : 1 / (m.kv * RPM);
    MOTOR[id] = { kt, R: mean(full.map((r) => (r[2] - kt * r[4] * RPM) / r[3])), i0: m.i0 };
  }
  // プロペラ：推力 = kT·ω²、トルク = kQ·ω²
  for (const [id, p] of Object.entries(PARTS.prop.items)) {
    const kT = [],
      kQ = [];
    for (const [mid, m] of Object.entries(PARTS.motor.items))
      for (const r of m.test) {
        if (r[0] !== id) continue;
        const w2 = (r[4] * RPM) ** 2;
        kT.push(((r[5] / 1000) * G) / w2);
        if (r[1] === 100) kQ.push((MOTOR[mid].kt * (r[3] - m.i0)) / w2);
      }
    PROP[id] = { kT: mean(kT), kQ: mean(kQ), D: p.d * IN, pitch: p.p * IN };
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

  // ---- 組み立て ----
  function assemble(b) {
    const P = Object.fromEntries(KEYS.map((k) => [k, PARTS[k].items[b[k]]]));
    const { frame: F, motor: M, prop: R, battery: B, esc: E, fc, cam, rx } = P;
    const err = [],
      warn = [];
    const L = (F.wb / 2000) * Math.SQRT1_2,
      D = R.d * IN;
    if (R.d > F.prop) err.push(`${R.d.toFixed(1)}インチのプロペラは、このフレームに入りません。`);
    if (R.shaft !== M.shaft) err.push('モーターとプロペラの取り付け軸が合いません。');
    if (B.s < E.s[0] || B.s > E.s[1])
      err.push(`このESCは${E.s[0]}〜${E.s[1]}S用です。${B.s}Sの電池はつなげません。`);

    const fpv = F.style === 'fpv',
      mass = (F.m + 4 * M.m + 4 * R.m + B.m + E.m + fc.m + cam.m + rx.m + F.wire) / 1000;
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

    // 空気抵抗：X500 V2 の飛行試験の近似式（arXiv 2504.07802）を、大きさで換算
    const disc = (PI * D * D) / 4,
      dl = 0.5 * RHO * 0.01492 * 19.43 * Math.sqrt((mass * disc) / (1.55 * 0.05067)),
      dq = 0.5 * RHO * 0.01492 * (F.wb / 500);

    const W = mass * G,
      twr = (4 * Tmax) / W;
    if (twr < 1.5)
      err.push(`推力が重さの${twr.toFixed(1)}倍しかなく、安全に飛べません（1.5倍以上が必要）。`);
    else if (twr < 2) warn.push('推力の余裕が小さめです。強い風では戻れないことがあります。');
    if (full.I > M.imax * 1.3)
      err.push(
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
    const big = L + D / 2,
      wh = Math.sqrt(W / 4 / ph.kT),
      tau = J / ((ph.kt * ph.kt) / ph.R + 2 * ph.kQ * wh);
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
      foot: [fpv ? L : L * 0.72, F.foot, fpv ? L * 0.95 : L * 0.72],
      clear: 0.03,
      wh: (B.mah / 1000) * 3.7 * B.s,
      bump: fpv ? 3 : 1.2,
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
      warn,
      craft,
      parts: P,
      stat: { mass, twr, Tmax, full, hover, minutes, bmax },
    };
  }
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
    PART_NOTE: ESTIMATED,
    PART_FIT: { MOTOR, PROP },
    BUILDS,
    startSet,
    fixBuild,
    assemble,
    setBuild,
    steady,
    draw,
  });
  if (DS.CRAFTS) setBuild(startSet('source5'));
})(typeof globalThis !== 'undefined' ? globalThis : window);
