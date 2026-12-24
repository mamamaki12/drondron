// 部品で組む機体の画面：一覧の「機体」で「部品で組む」を選ぶと出る。
// buildPanel は設定の欄のまとめ、shopTabs と shopList は部品を1種類ずつ選ぶ画面
(function () {
  const DS = window.DS;
  const P = DS.PARTS,
    G = 9.81;
  const num = (v, d = 0) => v.toFixed(d);
  const link = (u, t) => `<a href="${u}" target="_blank" rel="noopener">${t}</a>`;
  // 選んだ部品の公表値を1行で
  const SPEC = {
    frame: (p) => `対角${p.wb}mm・${p.m}g`,
    motor: (p) =>
      `${p.kv}KV・${p.m}g・最大${p.imax}A${p.test.some((r) => r[4]) ? '' : '（回転数の公表がなく、計算は推定）'}`,
    prop: (p) => `直径${num(p.d, 1)}×ピッチ${p.p}インチ・${p.n}枚羽根・${p.m}g`,
    battery: (p) => `${p.s}S（${num(p.s * 3.7, 1)}V）・${p.mah}mAh・${p.c}C・${p.m}g`,
    esc: (p) => `連続${p.a}A・${p.s[0]}〜${p.s[1]}S用・4モーター分${p.m}g`,
    fc: (p) => `${p.fw}・${num(p.m, 1)}g・${p.gps ? 'GPSあり' : 'GPSなし'}`,
    cam: (p) => (p.m ? `${p.m}g` : 'カメラを積まない'),
    rx: (p) => `${p.m}g・出力 ${p.out.join('、')}`,
    guard: (p) => (p.m ? `4つで${num(p.m, 1)}g` : 'ガードを付けない'),
    leg: (p) =>
      p.m ? `1組で${p.m}g・高さ${num(p.h * 1000)}mm` : 'フレームに付いている脚や腕で着陸する',
    cover: (p) => (p.m ? `${p.m}g` : 'カバーを付けない'),
  };
  // 選ぶ順番
  const ORDER = [
    'frame',
    'prop',
    'motor',
    'battery',
    'esc',
    'fc',
    'cam',
    'rx',
    'guard',
    'leg',
    'cover',
  ];
  const TAB = { set: 'サンプル', frame: 'ボディ', fc: 'FC' }; // ほかは部品の短い名前
  const tabName = (k) => TAB[k] || P[k].short;
  const OPTION = ['cam', ...DS.BODY_KEYS]; // なくても飛べる部品
  // 何をする部品か
  const ROLE = {
    frame: '機体の骨組みです。最初に決めます。',
    motor:
      'プロペラを回します。KVは1Vあたりの回転数です。大きいプロペラには、KVの小さいものを使います。',
    prop: '空気を押して機体を持ち上げます。',
    battery: '機体の電源です。Sは電池の直列の数で、多いほど電圧が上がります。',
    esc: '電池の電気をモーターに送り、回転を変えます。',
    fc: '傾きを測って、姿勢を保つ頭脳です。',
    cam: '飛んでいる映像を送ります。目で見て飛ばすなら、なくても飛べます。',
    rx: 'プロポの電波を受け取ります。',
    guard: 'プロペラを囲んで、人や壁に当たったときの傷を減らします。重くなり、風も受けます。',
    leg: '着陸のとき、床から機体を離します。',
    cover: '中の部品を守ります。',
  };
  const AXIS = { m2: '小型機用のT字の取り付け', m5: '5mm軸', air: '空撮機用の軸' };
  // 今の組み合わせで、その部品に必要な条件と、満たしているか
  const NEED = {
    frame: ({ frame: F }) => [
      `付けられるプロペラは${num(Math.floor(F.prop * 10) / 10, 1)}インチまで`,
      true,
    ],
    motor: ({ frame: F, motor: M }, s) => [
      `取り付け穴が${F.holes.join('・')}mm、全開の${num(s.full.I)}Aに耐える`,
      F.holes.includes(DS.holeOf(M)) && s.full.I <= M.imax * 1.03,
    ],
    prop: ({ frame: F, motor: M, prop: R }) => [
      `${num(Math.floor(F.prop * 10) / 10, 1)}インチまで、${AXIS[M.shaft]}`,
      R.d <= F.prop && R.shaft === M.shaft,
    ],
    battery: ({ esc: E, battery: B }, s) => [
      `${E.s[0]}〜${E.s[1]}S、全開の${num(s.full.pack)}Aを流せる`,
      B.s >= E.s[0] && B.s <= E.s[1] && s.full.pack <= s.bmax,
    ],
    esc: ({ esc: E, battery: B }, s) => [
      `${B.s}Sに対応、1モーター${Math.ceil(s.full.I)}A以上`,
      B.s >= E.s[0] && B.s <= E.s[1] && s.full.I <= E.a,
    ],
    fc: ({ esc: E, fc }) => [
      E.hole ? `ESCと同じ${E.hole}mmの取り付け穴。自律飛行にはGPS` : '自律飛行にはGPS',
      !E.hole || !fc.hole || E.hole === fc.hole,
    ],
    cam: () => ['', true],
    guard: ({ guard: Q, prop: R }) => [
      Q.m ? `${num(R.d, 1)}インチのプロペラと、モーターの取り付け穴に合う` : '',
      true,
    ],
    leg: () => ['', true],
    cover: () => ['', true],
    rx: ({ rx }) => [`プロポと同じ方式（これは${WAVE[rx.proto]}）`, true],
  };
  const WAVE = {
    ELRS24: 'ExpressLRS 2.4GHz',
    CRSF: 'Crossfire',
    FRSKY: 'FrSky',
    AFHDS2A: 'AFHDS 2A',
    TFHSS: 'T-FHSS',
  };
  const count = (k, p) => (k === 'motor' || k === 'prop' || k === 'guard' || p.arm ? 4 : 1);
  const shop = (p) => {
    const q = (p.q || p.name.replace(/（.*?）/g, ' ')).toLowerCase().match(/[a-z0-9.]+/g);
    return (
      link(`https://www.aliexpress.com/w/wholesale-${q.join('-')}.html`, 'AliExpressで探す') +
      (p.ali ? '' : '（出品は未確認）')
    );
  };
  // 上の8つのほかに要るもの
  const extras = ({ battery: B, cam, rx, fc, esc: E }) => [
    ['プロポ（送信機）', `受信機と同じ${WAVE[rx.proto]}のもの`],
    ['充電器', `${B.s}Sのリチウムポリマー電池に対応したもの。燃えにくい保管袋も用意する`],
    ['電池のコネクター', '電池とESCで、同じ形（XT60、XT30など）にそろえる'],
    ...(cam.analog
      ? [['映像送信機とアンテナ', 'このカメラは映像を電波で送れないため、別に要る']]
      : []),
    ...(cam.m ? [['ゴーグル', `${cam.name}の映像を受けられるもの`]] : []),
    ...(E.arm
      ? [['配電の基板', '電池の電気を4つのESCに分ける。フレームに付いていることもある']]
      : []),
    ...(fc.fw === 'PX4' ? [['電源モジュール', '電池からPixhawkに5Vを送る']] : []),
    ['工具と消耗品', 'はんだごて、六角レンチ、ねじ、電池を留めるベルト、予備のプロペラ'],
  ];
  // 部品を替えたとき、一緒に替わった部品
  let moved = { b: null, keys: [] };

  // 組み合わせについての知らせ
  const messages = (b, r) => {
    const also =
      moved.b && DS.PART_KEYS.every((k) => moved.b[k] === b[k])
        ? moved.keys.map((k) => `${P[k].short}を ${r.parts[k].name}`)
        : [];
    return [
      ...(also.length
        ? [`<p class="fixed">合うように、${also.join('、')} に替えました。</p>`]
        : []),
      ...r.err.map((t) => `<p class="bad">${t}</p>`),
      ...r.warn.map((t) => `<p class="care">${t}</p>`),
    ].join('');
  };
  const brief = (s) =>
    `${num(s.mass * 1000)}g・推力${num(s.twr, 1)}倍${s.hover ? `・約${num(s.minutes)}分` : ''}`;

  DS.SHOP = ['set', ...ORDER];
  DS.shopName = tabName;
  DS.shopTabs = (tab) =>
    DS.SHOP.map(
      (k) =>
        `<button type="button" id="tab-${k}" data-tab="${k}" ${k === tab ? 'aria-current="true"' : ''}>${tabName(k)}</button>`,
    ).join('');
  DS.shopBrief = (b) => brief(DS.assemble(b).stat);

  // 替えたときの影響。off は付けられない理由、also は一緒に替わる部品
  const effect = (b, k, id) => {
    if (id === b[k] || k === 'frame') return {};
    const n = DS.fitPart(b, k, id);
    if (!n) return { off: DS.assemble({ ...b, [k]: id }).why[0] || 'ほかの部品' };
    const also = DS.PART_KEYS.filter((v) => v !== k && n[v] !== b[v]).map((v) => P[v].short);
    return also.length ? { also: also.join('と') } : {};
  };
  let order = { tab: '', ids: [] }; // 選ぶたびに並びが動かないよう、開いたときの順番を保つ
  DS.shopList = (b, tab, fresh) => {
    const r = DS.assemble(b);
    const note = `<div role="status">${messages(b, r)}</div>`;
    if (tab === 'set')
      return `<h2 id="shop-t" tabindex="-1">組み方のサンプル</h2><p class="note">選ぶと、部品が全部そろいます。このあと1つずつ替えられます。時間は、残り20%までのホバリング時間です。</p>${note}<div class="opts">${DS.BUILDS.map(
        (q) => {
          const on = DS.PART_KEYS.every((k) => q.parts[k] === b[k]);
          return `<button type="button" class="opt" id="build-${q.id}" data-build="${q.id}" aria-pressed="${on}"><b>${q.name}</b><span>${q.note}</span><span>${brief(DS.assemble(q.parts).stat)}</span></button>`;
        },
      ).join('')}</div>`;
    const k = tab,
      p = r.parts[k],
      [need, ok] = NEED[k](r.parts, r.stat),
      fx = Object.fromEntries(Object.keys(P[k].items).map((id) => [id, effect(b, k, id)]));
    // 開いたときは、そのまま付くもの、ほかも替わるもの、合わないものの順に並べる
    if (fresh || order.tab !== k) {
      const rank = (id) => (fx[id].off ? 2 : fx[id].also ? 1 : 0);
      order = { tab: k, ids: Object.keys(fx).sort((x, y) => rank(x) - rank(y)) };
    }
    const links = [p.src, p.src2].filter(Boolean).map((u) => link(u, '出典'));
    if (p.src) links.push(shop(p));
    const more = `${links.length ? `<p class="note">${links.join(' ')}</p>` : ''}${p.mhz900 ? '<p class="care">900MHz帯の海外向けの製品は、日本では使えないものがあります。買う前に技適の有無を確かめてください。</p>' : ''}`;
    const items = order.ids.map((id) => {
      const q = P[k].items[id],
        { off, also } = fx[id],
        on = id === b[k];
      return `<div class="opt${on ? ' on' : ''}"><label><input type="radio" name="opt" id="opt-${id}" data-part="${k}" value="${id}" ${on ? 'checked' : ''} ${off ? 'disabled' : ''} /><b>${q.name}</b><span>${SPEC[k](q)}</span>${off ? `<em>付けられません（${off}が合わない）</em>` : also ? `<em>${also}も替わります</em>` : ''}</label>${on ? more : ''}</div>`;
    });
    return `<h2 id="shop-t" tabindex="-1">${P[k].name}${OPTION.includes(k) ? '（なくてもよい）' : ` × ${count(k, p)}`}</h2><p class="note">${ROLE[k]}${k === 'frame' ? '替えると、ほかの部品もそのボディに合うものに替わります。' : ''}</p>${need ? `<p class="need ${ok ? '' : 'ng'}"><b>${ok ? '✓' : '！'} 条件</b> ${need}</p>` : ''}${note}<div class="opts" role="radiogroup" aria-labelledby="shop-t">${items.join('')}</div>`;
  };

  DS.buildPanel = (b) => {
    const r = DS.assemble(b),
      s = r.stat,
      B = r.parts.battery;
    const stat = [
      ['全体の重さ', `${num(s.mass * 1000)} g`],
      ['推力と重さの比', `${num(s.twr, 1)} 倍`],
      ['最大推力（1モーター）', `${num((s.Tmax / G) * 1000)} g`],
      ['全開の電流（合計）', `${num(s.full.pack)} A`],
      ['全開の電圧', `${num(s.full.V, 1)} V（満充電 ${num(B.s * 4.2, 1)} V）`],
      ...(s.hover
        ? [
            ['ホバリングの出力', `${num(s.hover.duty * 100)} %`],
            ['ホバリングの時間', `約${num(s.minutes)} 分（残り20%まで）`],
          ]
        : []),
    ];
    const buy = DS.PART_KEYS.filter((k) => r.parts[k].m).map(
      (k) =>
        `<tr><th scope="row">${P[k].short}</th><td>${r.parts[k].name.replace(/（.*?）| × 4/g, '')}</td><td>${k === 'prop' ? '右回り2 左回り2' : count(k, r.parts[k])}</td></tr>`,
    );
    return `<div id="parts" role="group" aria-label="部品"><button type="button" class="b" id="shop-go">部品を選ぶ</button>
      <div role="status">${messages(b, r)}${r.ok && !r.warn.length ? '<p class="fine">✓ 必要な部品がそろい、飛べる組み合わせです。</p>' : ''}</div>
      <dl id="have">${ORDER.filter((k) => r.parts[k].m)
        .map(
          (k) =>
            `<div><dt>${tabName(k)}</dt><dd>${r.parts[k].name.replace(/（.*?）/g, '')}</dd></div>`,
        )
        .join('')}</dl>
      <table>${stat.map(([a, v]) => `<tr><th scope="row">${a}</th><td>${v}</td></tr>`).join('')}</table>
      ${r.parts.fc.gps ? '' : '<p class="note">GPSなしの構成でも、ここではGPSモードで飛べます。実機のGPSモードには、GPSが必要です。</p>'}
      <details><summary>買うものの一覧</summary><table class="buy">${buy.join('')}</table>
        <b class="lb">ほかに必要なもの</b><ul class="note">${extras(r.parts)
          .map(([a, v]) => `<li><b>${a}</b>：${v}</li>`)
          .join('')}</ul>
        <p class="note">「AliExpressで探す」は検索結果を開きます。値段と在庫、名前の似た別の製品でないかは、開いた先で確かめてください。日本で電波を出す部品（プロポ、受信機、映像の送信機）には、技適などの条件があります。</p></details>
      <details><summary>計算のしかたと推定値</summary><p class="note">モーターとプロペラは、メーカーなどが公表した推力試験の表から係数を求め、回転数・電流・電池の電圧を1秒に500回計算しています。推力試験の電力とは、全開で15%以内、途中の出力で28%以内で合います（3インチは全開で25%以内）。</p><p class="note">${DS.PART_NOTE}実機の飛行時間や速さを保証するものではありません。</p></details></div>`;
  };
  // 部品を1つ替えた、新しい組み合わせを返す。合わなくなる部品があれば、一緒に替える
  DS.changePart = (b, k, id) => {
    const n = DS.fitPart(b, k, id) || b;
    moved = {
      b: n,
      keys: k === 'frame' ? [] : DS.PART_KEYS.filter((v) => v !== k && n[v] !== b[v]),
    };
    return n;
  };
})();
