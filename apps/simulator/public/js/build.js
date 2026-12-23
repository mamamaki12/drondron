// 部品を選ぶ画面：一覧の「機体」で「部品で組む」を選ぶと出る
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
  // 画面に並べる順番と見出し
  const GROUPS = [
    ['body', 'ボディ', ['frame', 'guard', 'leg', 'cover']],
    ['power', 'プロペラとモーター', ['prop', 'motor']],
    ['elec', '電池と電子部品', ['battery', 'esc', 'fc', 'cam', 'rx']],
  ];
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

  DS.buildPanel = (b) => {
    const r = DS.assemble(b),
      s = r.stat,
      B = r.parts.battery;
    const label = (k, id, q) => {
      if (id === b[k]) return '';
      if (k === 'frame') return '';
      const n = DS.fitPart(b, k, id);
      if (!n) return `（合わない：${DS.assemble({ ...b, [k]: id }).why[0]}）`;
      const also = DS.PART_KEYS.filter((v) => v !== k && n[v] !== b[v]).map((v) => P[v].short);
      return also.length ? `（${also.join('と')}も替わる）` : '';
    };
    const row = (k, i) => {
      const p = r.parts[k],
        [need, ok] = NEED[k](r.parts, s);
      // そのまま付くもの、ほかも替わるもの、合わないものの順に並べる
      const opts = Object.entries(P[k].items)
        .map(([id, q]) => {
          const t = label(k, id, q),
            off = t.startsWith('（合わない');
          return {
            rank: off ? 2 : t ? 1 : 0,
            html: `<option value="${id}" ${id === b[k] ? 'selected' : ''} ${off ? 'disabled' : ''}>${q.name}${t}</option>`,
          };
        })
        .sort((x, y) => x.rank - y.rank);
      const links = [p.src, p.src2].filter(Boolean).map((u) => link(u, '出典'));
      if (p.src) links.push(shop(p));
      return `<div class="part"><label for="part-${k}"><i>${i + 1}</i>${P[k].name}${OPTION.includes(k) ? '（なくてもよい）' : ` × ${count(k, p)}`}</label>
        <p class="note" id="role-${k}">${ROLE[k]}</p>
        ${need ? `<p class="need ${ok ? '' : 'ng'}" id="need-${k}"><b>${ok ? '✓' : '！'} 条件</b> ${need}</p>` : ''}
        <select id="part-${k}" data-part="${k}" aria-describedby="role-${k} need-${k}">${opts.map((o) => o.html).join('')}</select>
        <p class="note">${SPEC[k](p)} ${links.join(' ')}</p>${p.mhz900 ? '<p class="care">900MHz帯の海外向けの製品は、日本では使えないものがあります。買う前に技適の有無を確かめてください。</p>' : ''}</div>`;
    };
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
    const also =
      moved.b && DS.PART_KEYS.every((k) => moved.b[k] === b[k])
        ? moved.keys.map((k) => `${P[k].short}を ${r.parts[k].name}`)
        : [];
    const msg = [
      ...(also.length
        ? [`<p class="fixed">合うように、${also.join('、')} に替えました。</p>`]
        : []),
      ...r.err.map((t) => `<p class="bad">${t}</p>`),
      ...r.warn.map((t) => `<p class="care">${t}</p>`),
      ...(r.ok && !r.warn.length
        ? ['<p class="fine">✓ 必要な部品がそろい、飛べる組み合わせです。</p>']
        : []),
    ];
    const samples = DS.BUILDS.map((q) => {
      const t = DS.assemble(q.parts).stat,
        on = DS.PART_KEYS.every((k) => q.parts[k] === b[k]);
      return `<button type="button" id="build-${q.id}" data-build="${q.id}" aria-pressed="${on}"><b>${q.name}</b><span>${q.note}</span><i>${num(t.mass * 1000)}g・推力${num(t.twr, 1)}倍・約${num(t.minutes)}分</i></button>`;
    });
    const buy = DS.PART_KEYS.filter((k) => r.parts[k].m).map(
      (k) =>
        `<tr><th scope="row">${P[k].short}</th><td>${r.parts[k].name.replace(/（.*?）| × 4/g, '')}</td><td>${k === 'prop' ? '右回り2 左回り2' : count(k, r.parts[k])}</td></tr>`,
    );
    // 見出しへ飛ぶボタン。今選んでいる主な部品も見せる
    const jump = GROUPS.map(
      ([id, name, ks]) =>
        `<button type="button" data-jump="pg-${id}"><b>${name}</b><span>${ks
          .slice(0, 2)
          .filter((k) => r.parts[k].m)
          .map((k) => r.parts[k].name.replace(/（.*?）/g, ''))
          .join('、')}</span></button>`,
    );
    let n = 0;
    const groups = GROUPS.map(
      ([id, name, ks]) =>
        `<section aria-labelledby="pg-${id}"><h3 id="pg-${id}" tabindex="-1">${name}</h3>${ks.map((k) => row(k, n++)).join('')}</section>`,
    );
    return `<div id="parts" role="group" aria-label="部品"><div role="group" aria-labelledby="jump-t"><b class="lb" id="jump-t">部品を選ぶ</b><div id="jump">${jump.join('')}</div></div>
      <div role="group" aria-labelledby="builds-t"><b class="lb" id="builds-t">組み方のサンプル（横に動かせます）</b><div id="builds">${samples.join('')}</div><p class="note">まずサンプルを選び、下で1つずつ替えるのが簡単です。分は、残り20%までのホバリング時間です。</p></div>
      <div role="status">${msg.join('')}</div>
      <p class="note">「なくてもよい」と書いた部品のほかは、全部要ります。フレームを替えると、ほかの部品もそのフレームに合うものに替わります。</p>${groups.join('')}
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
