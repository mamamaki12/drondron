// 景色の中の決まった場所：ゲートと火の見やぐら。景色・地図・コース・プログラムの見本で使う。
// 看板と建物の名前は、アプリごとに DS.SITE で替える。
(function (g) {
  const DS = g.DS;
  DS.GATES = [
    [26, -8, 0, 1.6],
    [33, -27, 55, 1.6],
    [51, -33, 105, 3.0],
    [65, -19, 170, 1.6],
    [61, 1, 215, 1.6],
    [46, 9, 272, 2.6],
    [31, 6, 300, 1.6],
  ].map(([x, z, d, y], i) => ({ x, z, y, yaw: DS.wrap(d * DS.D2R), w: 2.4, h: 2.4, n: i + 1 }));
  DS.TOWER = { x: -34, z: -16, R: 10 };
  // 火の見やぐらの棒（柱・横材・斜材・手すり・はしご・鐘）。見た目と当たり判定の両方がこれを使うので、すき間はくぐれる
  DS.towerBars = () => {
    const t = DS.TOWER,
      L = 1.35,
      U = 0.7,
      H = 10,
      bars = [],
      bar = (a, b, r, seg, m = 'red') => bars.push({ a, b, r, seg, m, name: '火の見やぐら' }),
      cs = [
        [1, 1],
        [1, -1],
        [-1, -1],
        [-1, 1],
      ],
      at = ([sx, sz], w, y) => [t.x + sx * w, y, t.z + sz * w],
      leg = (c, y) => at(c, L + ((U - L) * y) / H, y);
    for (const c of cs) bar(leg(c, 0), leg(c, H), 0.055, 8);
    for (let k = 0; k < 6; k++) {
      const y0 = (k * H) / 6,
        y1 = ((k + 1) * H) / 6;
      for (let i = 0; i < 4; i++) {
        const p = cs[i],
          q = cs[(i + 1) % 4];
        bar(leg(p, y1), leg(q, y1), 0.028, 6);
        bar(leg(p, y0), leg(q, y1), 0.016, 5);
        bar(leg(q, y0), leg(p, y1), 0.016, 5);
      }
    }
    for (const y of [0.5, 1])
      for (let i = 0; i < 4; i++)
        bar(at(cs[i], 1.1, H + y), at(cs[(i + 1) % 4], 1.1, H + y), 0.022, 6);
    for (const c of cs) bar(at(c, 1.1, H), at(c, 1.05, H + 2.1), 0.035, 6);
    for (let y = 0.4; y < H; y += 0.4) {
      const z = t.z + 1.3 - 0.062 * y;
      bar([t.x - 0.2, y, z], [t.x + 0.2, y, z], 0.012, 5, 'steel');
    }
    bar([t.x, H + 1.3, t.z], [t.x, H + 1.8, t.z], 0.2, 0, 'bell'); // 鐘（見た目は world.js）
    return bars;
  };
  DS.SITE = { sign: '', house: '管理棟' };
})(typeof globalThis !== 'undefined' ? globalThis : window);
