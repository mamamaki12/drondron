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
  DS.SITE = { sign: '', house: '管理棟' };
})(typeof globalThis !== 'undefined' ? globalThis : window);
