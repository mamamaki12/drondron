// スマホとパソコンの接続。PC のページと、スマホの phone.html の両方で使う。
//
// つなぎ方：相手を見つける最初のやり取りだけ、PeerJS の無料の中継（登録なし）を通す。
// 見つかったあとは WebRTC で端末どうしが直接つながり、スティックの動きは中継を通らない。
// 鍵は QR コードの # の後ろに入れる。# の後ろは、どのサーバーにも送られない。
// 中継での名前は鍵から作るので、QR を見ていない人は相手を探せない。
// つながったあと、鍵を持っていることを互いに確かめてから、操作を受け取る。
(function (g) {
  const DS = (g.DS = g.DS || {});
  const RELAY = 'wss://0.peerjs.com/peerjs',
    ICE = [{ urls: 'stun:stun.l.google.com:19302' }],
    AXES = ['lx', 'ly', 'rx', 'ry'],
    ZERO = { lx: 0, ly: 0, rx: 0, ry: 0 };
  const clamp = (v, a, b) => Math.min(b, Math.max(a, v)),
    wait = (ms) => new Promise((r) => setTimeout(r, ms));
  const hex = (b) => [...new Uint8Array(b)].map((v) => v.toString(16).padStart(2, '0')).join('');
  const random = (n) => hex(crypto.getRandomValues(new Uint8Array(n)));
  async function sign(key, text) {
    const e = new TextEncoder(),
      k = await crypto.subtle.importKey(
        'raw',
        e.encode(key),
        { name: 'HMAC', hash: 'SHA-256' },
        false,
        ['sign'],
      );
    return hex(await crypto.subtle.sign('HMAC', k, e.encode(text)));
  }

  // ---- スティックの1通 ----
  // 種類1：スマホ→PC の操作。番号と、送った時刻（返してもらって往復の時間を測る）と、4つの軸
  // 種類2：PC→スマホ の返事。受け取った時刻をそのまま返す
  function pack({ seq, time, rtt, touch, axes }) {
    const v = new DataView(new ArrayBuffer(20));
    v.setUint8(0, 1);
    v.setUint8(1, touch ? 1 : 0);
    v.setUint16(2, Math.min(65535, Math.round(rtt * 10)));
    v.setUint32(4, seq >>> 0);
    v.setUint32(8, time >>> 0);
    AXES.forEach((k, i) => v.setInt16(12 + i * 2, Math.round(clamp(axes[k] || 0, -1, 1) * 32767)));
    return v.buffer;
  }
  function unpack(data) {
    if (!(data instanceof ArrayBuffer) || data.byteLength !== 20) return null;
    const v = new DataView(data);
    if (v.getUint8(0) !== 1) return null;
    return {
      touch: v.getUint8(1) === 1,
      rtt: v.getUint16(2) / 10,
      seq: v.getUint32(4),
      time: v.getUint32(8),
      axes: Object.fromEntries(
        AXES.map((k, i) => [k, clamp(v.getInt16(12 + i * 2) / 32767, -1, 1)]),
      ),
    };
  }

  // PC が受け取った操作。順番が入れ替わって遅れて届いたものは捨て、途切れたら真ん中に戻す
  const WEAK = 300, // これだけ届かなければ、スティックを真ん中に戻す
    LOST = 1500; // これだけ届かなければ、切れたとみなす
  class Inbox {
    constructor(now) {
      this.at = now;
      this.seq = null;
      this.last = null;
      this.away = false; // スマホの画面が閉じている
    }
    push(p, now) {
      if (this.seq !== null && ((p.seq - this.seq) | 0) <= 0) return false;
      this.seq = p.seq;
      this.at = now;
      this.last = p;
      return true;
    }
    state(now) {
      const gap = now - this.at;
      return this.away || gap > LOST ? 'lost' : gap > WEAK ? 'weak' : 'ok';
    }
    axes(now) {
      return this.last && this.state(now) === 'ok' ? this.last.axes : ZERO;
    }
  }

  // 回転のボタン。短く押すと少しだけ、押し続けると速く回る（キーボードと同じ効き方）
  class Turn {
    constructor() {
      this.v = 0;
      this.held = 0;
      this.dir = 0;
    }
    tick(dt, dir) {
      this.held = dir && dir === this.dir ? this.held + dt : 0;
      this.dir = dir;
      const to = dir * (0.34 + 0.46 * clamp((this.held - 0.25) / 1.1, 0, 1)),
        most = (!dir ? 5 : dir * this.v < 0 ? 7 : 2.4) * dt;
      this.v += clamp(to - this.v, -most, most);
      return this.v;
    }
  }

  // スマホでは、指を離しても pointerup が届かないことがある。
  // 画面に触れている指の一覧に、el に置いた指が無ければ off() を呼んで離したことにする
  DS.letGo = (el, off) => {
    const check = (e) => {
      if (![...e.touches].some((t) => el.contains(t.target))) off();
    };
    for (const k of ['touchstart', 'touchmove', 'touchend', 'touchcancel'])
      document.addEventListener(k, check, { capture: true, passive: true });
  };

  // ---- 中継 ----
  // PeerJS のサーバーと同じ形の伝言で、相手を見つけるための情報（SDP）だけを渡す
  class Relay {
    constructor(id, token, { message, open, close }) {
      Object.assign(this, { id, token, message, onopen: open, onclose: close, tries: 0 });
      this.connect();
    }
    connect() {
      const ws = (this.ws = new WebSocket(
        `${RELAY}?key=peerjs&id=${this.id}&token=${this.token}&version=1.5.5`,
      ));
      this.open = false;
      const slow = setTimeout(() => ws.close(), 10000);
      ws.onmessage = (e) => {
        let m;
        try {
          m = JSON.parse(e.data);
        } catch (_) {
          return;
        }
        if (m.type === 'OPEN') {
          clearTimeout(slow);
          this.open = true;
          this.tries = 0;
          this.beat = setInterval(() => this.put({ type: 'HEARTBEAT' }), 5000);
          this.onopen?.();
        } else this.message(m);
      };
      ws.onclose = () => {
        clearTimeout(slow);
        clearInterval(this.beat);
        this.open = false;
        if (this.done) return;
        this.onclose?.();
        // 中継が止まっているときに、続けて呼びすぎない
        this.again = setTimeout(() => this.connect(), Math.min(15000, 1000 * 2 ** this.tries++));
      };
    }
    put(m) {
      if (this.ws.readyState === 1) this.ws.send(JSON.stringify(m));
    }
    send(type, dst, connectionId, desc) {
      this.put({
        type,
        dst,
        payload: {
          sdp: { type: desc.type, sdp: desc.sdp },
          type: 'data',
          connectionId,
          label: connectionId,
          reliable: false,
          serialization: 'raw',
          metadata: null,
          browser: 'chrome',
        },
      });
    }
    close() {
      this.done = true;
      clearTimeout(this.again);
      this.ws.close();
    }
  }
  const names = async (key) => ({
    pc: (await sign(key, 'name')).slice(0, 32),
    token: (await sign(key, 'token')).slice(0, 16), // PC のページを開き直しても、同じ名前で戻れる
  });

  // ---- 直接の接続（両方で共通） ----
  // stick は、速さを優先して送り直さない。ctl は、ボタンなど必ず届けたいもの
  class Line {
    constructor(key, side) {
      this.key = key;
      this.side = side; // 'pc' か 'phone'
      this.ok = false; // 相手が同じ鍵を持っていると確かめたか
      this.rtc = new RTCPeerConnection({ iceServers: ICE });
      this.stick = this.rtc.createDataChannel('stick', {
        negotiated: true,
        id: 1,
        ordered: false,
        maxRetransmits: 0,
      });
      this.ctl = this.rtc.createDataChannel('ctl', { negotiated: true, id: 2 });
      this.stick.binaryType = 'arraybuffer';
      this.ctl.onopen = async () => this.ctl.send(await this.proof(this.side));
      // 鍵の確認を待つ間に次が届いても、順番に読む
      let turn = Promise.resolve();
      this.ctl.onmessage = (e) =>
        (turn = turn.then(() => this.hear(e.data)).catch(() => this.fail()));
      this.stick.onmessage = (e) => this.ok && this.onstick?.(e.data);
      this.rtc.onconnectionstatechange = () => {
        if (this.rtc.connectionState === 'failed') this.fail();
      };
    }
    // 鍵と、両方の証明書の指紋から作る。中継が途中で相手をすり替えると、合わなくなる
    proof(side) {
      const mark = (d) => /a=fingerprint:(\S+ \S+)/.exec(d.sdp)[1].toUpperCase(),
        mine = mark(this.rtc.localDescription),
        yours = mark(this.rtc.remoteDescription),
        both = this.side === 'pc' ? [mine, yours] : [yours, mine];
      return sign(this.key, [side, ...both].join('|'));
    }
    async hear(data) {
      if (!this.ok) {
        const want = await this.proof(this.side === 'pc' ? 'phone' : 'pc');
        if (this.shut) return;
        if (data !== want) return this.fail();
        this.ok = true;
        return this.onready?.();
      }
      let m;
      try {
        m = JSON.parse(data);
      } catch (_) {
        return;
      }
      this.onsay?.(m);
    }
    say(m) {
      if (this.ok && this.ctl.readyState === 'open') this.ctl.send(JSON.stringify(m));
    }
    beam(b) {
      // たまっているときは送らない。古い操作があとから届くのを防ぐ
      if (this.ok && this.stick.readyState === 'open' && this.stick.bufferedAmount < 100)
        this.stick.send(b);
    }
    // 経路の候補が出そろうのを待って、1通にまとめる
    async settle() {
      const { rtc } = this;
      if (rtc.iceGatheringState === 'complete') return rtc.localDescription;
      await Promise.race([
        new Promise((r) =>
          rtc.addEventListener(
            'icegatheringstatechange',
            () => rtc.iceGatheringState === 'complete' && r(),
          ),
        ),
        wait(1500),
      ]);
      return rtc.localDescription;
    }
    fail() {
      if (this.shut) return;
      this.close();
      this.onfail?.();
    }
    close() {
      this.shut = true;
      this.ok = false;
      this.rtc.close();
    }
  }

  // ---- PC ----
  // on … { relay(つながったか), line('try'|'blocked'), join(), say(m), stick(axes, 触れているか), state(s) }
  class Host {
    constructor(key, on) {
      this.key = key;
      this.on = on;
      this.last = '';
      names(key).then(({ pc, token }) => {
        if (this.done) return;
        this.relay = new Relay(pc, token, {
          message: (m) => m.type === 'OFFER' && this.offer(m),
          open: () => on.relay?.(true),
          close: () => on.relay?.(false),
        });
      });
      this.timer = setInterval(() => this.tick(), 50);
    }
    get state() {
      return this.line ? this.inbox.state(performance.now()) : 'none';
    }
    async offer({ src, payload }) {
      if (typeof src !== 'string' || payload?.sdp?.type !== 'offer') return;
      const line = new Line(this.key, 'pc');
      let limit;
      // 鍵を確かめるまでは、今の接続を切らない
      line.onready = () => {
        clearTimeout(limit);
        line.onsay = (m) => this.hear(line, m);
        line.onstick = (d) => this.stick(line, d);
      };
      line.onfail = () => {
        clearTimeout(limit);
        if (line === this.line) this.drop();
        else if (!this.line) this.on.line?.('blocked');
      };
      limit = setTimeout(() => line.fail(), 12000);
      if (!this.line) this.on.line?.('try');
      try {
        await line.rtc.setRemoteDescription(payload.sdp);
        await line.rtc.setLocalDescription();
        this.relay.send('ANSWER', src, payload.connectionId, await line.settle());
      } catch (e) {
        line.fail();
      }
    }
    hear(line, m) {
      if (m.hello) {
        // 別のスマホが使っている間は断る。同じスマホのつなぎ直しは、新しいほうに替える
        if (this.line && this.line !== line && this.state === 'ok' && this.who !== m.hello) {
          line.say({ busy: 1 });
          return setTimeout(() => line.close(), 500);
        }
        if (this.line && this.line !== line) this.line.close();
        this.line = line;
        this.who = m.hello;
        this.inbox = new Inbox(performance.now());
        line.say({ welcome: 1 });
        this.on.join?.();
        return;
      }
      if (line !== this.line) return;
      if ('away' in m) {
        this.inbox.away = !!m.away;
        this.inbox.at = performance.now();
        this.tick();
      } else this.on.say?.(m);
    }
    stick(line, data) {
      if (line !== this.line) return;
      const p = unpack(data),
        now = performance.now();
      if (!p || !this.inbox.push(p, now)) return;
      this.rtt = p.rtt;
      this.on.stick?.(this.inbox.axes(now), p.touch);
      if (now - (this.echoed || 0) > 90) {
        this.echoed = now;
        const v = new DataView(new ArrayBuffer(5));
        v.setUint8(0, 2);
        v.setUint32(1, p.time);
        line.beam(v.buffer);
      }
      this.tick();
    }
    tick() {
      const s = this.state;
      if (s === this.last) return;
      this.last = s;
      if (s !== 'ok') this.on.stick?.(ZERO, false);
      this.on.state?.(s);
    }
    say(m) {
      this.line?.say(m);
    }
    drop() {
      this.line = null;
      this.tick();
    }
    close() {
      this.done = true;
      clearInterval(this.timer);
      this.say({ bye: 1 });
      const { line } = this;
      setTimeout(() => line?.close(), 200);
      this.relay?.close();
      this.drop();
    }
  }

  // ---- スマホ ----
  // つなげたら Line を返す。つなげないときは、理由を投げる：
  // relay（中継に届かない）、nopc（PC の画面が見つからない）、blocked（見つかったが直接つなげない）、busy
  async function join(key, me) {
    const { pc } = await names(key),
      line = new Line(key, 'phone'),
      cid = 'dc_' + random(8);
    let relay,
      no,
      answered = false;
    try {
      return await new Promise((yes, fail) => {
        no = (why) => fail(new Error(why));
        const late = setTimeout(() => no('relay'), 10000);
        relay = new Relay(random(16), random(8), {
          close: () => !answered && no('relay'),
          open: async () => {
            clearTimeout(late);
            try {
              await line.rtc.setLocalDescription(await line.rtc.createOffer());
              relay.send('OFFER', pc, cid, await line.settle());
              setTimeout(() => !answered && no('nopc'), 8000);
            } catch (e) {
              no('blocked');
            }
          },
          message: async (m) => {
            if (m.type === 'EXPIRE') return !answered && no('nopc');
            if (m.type !== 'ANSWER' || answered || m.payload?.connectionId !== cid) return;
            answered = true;
            setTimeout(() => !line.ok && no('blocked'), 12000);
            try {
              await line.rtc.setRemoteDescription(m.payload.sdp);
            } catch (e) {
              no('blocked');
            }
          },
        });
        line.onfail = () => no('blocked');
        line.onready = () => {
          line.onsay = (m) => (m.busy ? no('busy') : m.welcome && yes(line));
          line.say({ hello: me });
        };
      });
    } catch (e) {
      line.close();
      throw e;
    } finally {
      line.onfail = line.onsay = null;
      relay?.close();
    }
  }

  // 読んだQRコードがコントローラーの画面の住所なら、鍵を返す。ほかの住所は null
  const keyFrom = (text) =>
    /^https?:\/\/[^\s#]+\/phone\.html#([0-9a-f]{32})$/.exec(text)?.[1] ?? null;
  DS.phone = {
    keyFrom,
    ZERO,
    WEAK,
    LOST,
    random,
    names,
    pack,
    unpack,
    Inbox,
    Turn,
    Relay,
    Line,
    Host,
    join,
  };
})(typeof globalThis !== 'undefined' ? globalThis : window);
