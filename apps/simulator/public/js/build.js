// 部品を選ぶ画面：一覧の「機体」で「部品で組む」を選ぶと出る
(function () {
  const DS = window.DS;
  const P = DS.PARTS,
    G = 9.81;
  const num = (v, d = 0) => v.toFixed(d);
  // 選んだ部品の公表値を1行で
  const SPEC = {
    frame: (p) => `対角${p.wb}mm・${p.m}g`,
    motor: (p) => `${p.m}g・最大${p.imax}A`,
    prop: (p) => `直径${num(p.d, 1)}×ピッチ${p.p}インチ・${p.n}枚羽根・${p.m}g`,
    battery: (p) => `${num(p.s * 3.7, 1)}V・${p.mah}mAh・${p.c}C・${p.m}g`,
    esc: (p) => `連続${p.a}A・${p.s[0]}〜${p.s[1]}S用・4モーター分${p.m}g`,
    fc: (p) => `${num(p.m, 1)}g・${p.gps ? 'GPSあり' : 'GPSなし'}`,
    cam: (p) => (p.m ? `${p.m}g` : ''),
    rx: (p) => `${p.m}g・出力 ${p.out.join('、')}`,
  };
  // 今の組み合わせのまま、その部品に替えると飛べるか
  const fits = (b, k, id) => DS.assemble({ ...b, [k]: id }).ok;

  DS.buildPanel = (b) => {
    const r = DS.assemble(b),
      s = r.stat,
      B = r.parts.battery;
    const rows = DS.PART_KEYS.map((k) => {
      const p = r.parts[k],
        links = [p.src, p.src2].filter(Boolean);
      const opts = Object.entries(P[k].items).map(([id, q]) => {
        const off = k !== 'frame' && id !== b[k] && !fits(b, k, id);
        return `<option value="${id}" ${id === b[k] ? 'selected' : ''} ${off ? 'disabled' : ''}>${q.name}${off ? '（合わない）' : ''}</option>`;
      });
      return `<div class="part"><label for="part-${k}">${P[k].name}</label><select id="part-${k}" data-part="${k}">${opts.join('')}</select><p class="note">${SPEC[k](p)}${links.map((u) => ` <a href="${u}" target="_blank" rel="noopener">出典</a>`).join('')}</p></div>`;
    });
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
    const msg = [
      ...r.err.map((t) => `<p class="bad">${t}</p>`),
      ...r.warn.map((t) => `<p class="care">${t}</p>`),
    ];
    const samples = DS.BUILDS.map((q) => {
      const t = DS.assemble(q.parts).stat,
        on = DS.PART_KEYS.every((k) => q.parts[k] === b[k]);
      return `<button type="button" id="build-${q.id}" data-build="${q.id}" aria-pressed="${on}"><b>${q.name}</b><span>${q.note}</span><i>${num(t.mass * 1000)}g・推力${num(t.twr, 1)}倍・約${num(t.minutes)}分</i></button>`;
    });
    return `<div id="parts" role="group" aria-label="部品"><div role="group" aria-labelledby="builds-t"><b class="lb" id="builds-t">組み方のサンプル</b><div id="builds">${samples.join('')}</div><p class="note">選ぶと下の部品が全部入れ替わります。そのあと1つずつ替えられます。分は、残り20%までのホバリング時間です。</p></div>${rows.join('')}
      <div role="status">${msg.join('')}</div>
      <table>${stat.map(([a, v]) => `<tr><th scope="row">${a}</th><td>${v}</td></tr>`).join('')}</table>
      ${r.parts.fc.gps ? '' : '<p class="note">GPSなしの構成でも、ここではGPSモードで飛べます。実機のGPSモードには、GPSが必要です。</p>'}
      <p class="note">フレームを替えると、ほかの部品もそのフレームに合うものに替わります。</p>
      <details><summary>計算のしかたと推定値</summary><p class="note">モーターとプロペラは、メーカーが公表した推力試験の表から係数を求め、回転数・電流・電池の電圧を1秒に500回計算しています。推力試験の電力とは、全開で8%以内、途中の出力で25%以内で合います。</p><p class="note">${DS.PART_NOTE}実機の飛行時間や速さを保証するものではありません。</p></details></div>`;
  };
  // 部品を1つ替えた、新しい組み合わせを返す
  DS.changePart = (b, k, id) => (k === 'frame' ? DS.startSet(id) : { ...b, [k]: id });
})();
