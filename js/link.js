// 機体とプロポの接続：プロポの公表値、配線と設定の正解、バインドの手順、電波が切れたときの動き。
// 画面は linkui.js。ここは DOM を使わず、テストからそのまま動かせる。
(function (g) {
  const DS = (g.DS = g.DS || {});

  const PROTO = {
    ELRS24: 'ExpressLRS 2.4GHz',
    CRSF: 'TBS Crossfire',
    FRSKY: 'FrSky ACCST D16 / ACCESS',
    AFHDS2A: 'FlySky AFHDS 2A',
    TFHSS: 'Futaba T-FHSS Air',
  };
  // 公表値。m：重さ g（電池なしの値かは注記）、ch：最大チャンネル数。載っていない値は null にして、画面にもそう出す
  const TX = {
    pocket: {
      name: 'RadioMaster Pocket（ELRS版）',
      proto: 'ELRS24',
      band: '2.400〜2.480GHz',
      ch: 16,
      m: 288,
      power: '18650電池 2本（別売り）',
      usb: true,
      src: 'https://radiomasterrc.com/collections/radio-controller/products/pocket-radio-controller-m2',
    },
    tango2: {
      name: 'TBS Tango 2',
      proto: 'CRSF',
      band: '868 / 915MHz',
      ch: 12,
      m: 345,
      power: '内蔵 3.7V 5000mAh',
      usb: true,
      care: '868MHz帯と915MHz帯の電波を使います。日本でそのまま使える製品とは確かめられていません。',
      src: 'https://www.team-blacksheep.com/media/files/tbs-tango2-manual.pdf',
    },
    x9dp: {
      name: 'FrSky Taranis X9D Plus 2019',
      proto: 'FRSKY',
      band: '2.4GHz',
      ch: 24,
      m: 670,
      mNote: '電池なし',
      power: '2S（6.5〜8.4V、別売り）',
      src: 'https://www.getfpv.com/frsky-taranis-x9d-plus-2019-access-2-4g-24ch-radio-transmitter-pre-order.html',
    },
    i6x: {
      name: 'FlySky FS-i6X',
      proto: 'AFHDS2A',
      band: '2.408〜2.475GHz',
      ch: 10,
      chNote: '初期設定は6',
      m: 392,
      power: '単3電池 4本',
      src: 'https://shop.robitronic.com/en/flysky-i6x-fs046',
    },
    t10j: {
      name: 'Futaba 10J（T10J）',
      proto: 'TFHSS',
      band: '2.4GHz',
      ch: 10,
      m: null,
      power: '単3電池 4本',
      src: 'https://www.manualslib.com/manual/1389309/Futaba-10j.html?page=13',
    },
  };

  // ---- 組み合わせ・配線・設定 ----
  // 受信機の端子の呼び名。Crossfire は CH1 が送信、CH2 が受信
  const RXPAD = { crossfire: { TX: 'CH1（TX）', RX: 'CH2（RX）' } };
  const VMIN = { r3006sb: 4.6 }; // 受信機の電源の下限 V（取扱説明書）
  // Betaflight のボードの配線の出典と、SBUS 専用の端子の有無。ないボードは S.BUS も R2 で読む
  const BOARD = {
    f405: { sbus: true, src: 'https://betaflight.com/docs/wiki/boards/current/SPEEDYBEEF405V4' },
    f405mini: {
      sbus: true,
      src: 'https://robu-prod-media.s3.ap-south-1.amazonaws.com/uploads/2024/02/SpeedyBee-f405-mini-stack-Manual-en.pdf',
    },
    f7v3: {
      src: 'https://aws.robu.in/wp-content/uploads/2023/07/SpeedyBee_F7V3_Stack_Manua1.2_EN.pdf',
    },
  };
  const SIG = { CRSF: 'CRSF', SBUS: 'S.BUS', IBUS: 'i-BUS' };

  function linkPlan(txId, b) {
    const tx = TX[txId],
      P = DS.PARTS,
      rx = P.rx.items[b.rx],
      sig = rx.out[0],
      bf = P.fc.items[b.fc].fw === 'Betaflight',
      board = BOARD[b.fc],
      sPad = bf && board.sbus ? 'SBUS' : 'R2';
    if (tx.proto !== rx.proto) {
      const fix = Object.keys(P.rx.items).find((k) => P.rx.items[k].proto === tx.proto);
      return {
        ok: false,
        fix,
        why: `電波の方式が違うので、つながりません。プロポは${PROTO[tx.proto]}、受信機は${PROTO[rx.proto]}です。`,
      };
    }
    if (!bf && sig === 'IBUS')
      return {
        ok: false,
        why: 'Pixhawk 6C の受信機用の端子は PPM と S.BUS 用です。この受信機が出す i-BUS は読めません。別のプロポと受信機を選んでください。',
      };
    const two = sig === 'CRSF', // 送信と受信の2本を使う
      name = RXPAD[b.rx] || {};
    const pads = two
      ? { V: '電源（5V）', G: 'GND', TX: name.TX || 'TX', RX: name.RX || 'RX' }
      : { V: '電源（＋）', G: 'GND', TX: SIG[sig] };
    const low = VMIN[b.rx] > 4.5;
    const fc = bf
      ? { '5V': 'V', '4V5': 'V', G: 'G', T2: 'T', R2: 'R', ...(board.sbus && { SBUS: 'S' }) }
      : two
        ? { 'TELEM1 VCC': 'V', 'TELEM1 TX': 'T', 'TELEM1 RX': 'R', 'TELEM1 GND': 'G' }
        : { 'PPM/SBUS 電源': 'V', 'PPM/SBUS 信号': 'S', 'PPM/SBUS GND': 'G', 'TELEM1 TX': 'T' };
    // 受信機の端子 → つなぐ先の種類
    const goal = { V: 'V', G: 'G', TX: sig === 'SBUS' && (!bf || board.sbus) ? 'S' : 'R', RX: 'T' };
    const wire = (r, f) => {
      const k = fc[f],
        want = goal[r];
      if (r === 'V' && f === '4V5' && low)
        return `この受信機の電源は${VMIN[b.rx]}V以上です。4.5Vの端子では足りません。`;
      if (k === want) return '';
      if (r === 'V' || k === 'V')
        return '電源を電源以外の端子につなぐと、部品が壊れます。電源は電源どうしをつなぎます。';
      if (r === 'G' || k === 'G') return 'GNDはGNDどうしをつなぎます。';
      if (two)
        return 'TXは「送る側」、RXは「受ける側」です。受信機のTXはフライトコントローラーのRXへ、交差させてつなぎます。';
      return bf
        ? `${SIG[sig]}は、信号を読める${sig === 'SBUS' ? sPad : 'R2'}の端子につなぎます。`
        : '信号は、PPM/SBUSの信号の端子につなぎます。';
    };
    const conf = bf
      ? [
          {
            id: 'port',
            name: '受信機を読む端子（Ports の Serial RX）',
            opts: ['UART1', 'UART2', 'UART3', 'UART6'],
            ans: 'UART2',
            why: `${sig === 'SBUS' && board.sbus ? 'SBUSの端子は、中でUART2' : 'R2・T2の端子は、UART2'}につながっています。`,
          },
          {
            id: 'prov',
            name: '信号の種類（Receiver の Serial Receiver Provider）',
            opts: ['SPEKTRUM2048', 'SBUS', 'IBUS', 'CRSF'],
            ans: sig,
            why: `この受信機が出す信号は${SIG[sig]}です。`,
          },
        ]
      : two
        ? [
            {
              id: 'fw',
              name: 'PX4のファームウェア',
              opts: ['標準のまま', 'crsf_rc を入れてビルドしたもの'],
              ans: 'crsf_rc を入れてビルドしたもの',
              why: '標準のPX4には、CRSFを読む機能が入っていません。',
            },
            {
              id: 'mav',
              name: 'MAV_0_CONFIG（TELEM1を地上局に使う設定）',
              opts: ['TELEM1', 'Disabled'],
              ans: 'Disabled',
              why: 'TELEM1を受信機に使うので、先に地上局の割り当てを外します。',
            },
            {
              id: 'crsf',
              name: 'RC_CRSF_PRT_CFG（受信機をつないだ端子）',
              opts: ['Disabled', 'TELEM1', 'TELEM2'],
              ans: 'TELEM1',
              why: '受信機はTELEM1につなぎました。',
            },
          ]
        : [];
    const src = bf
      ? board.src
      : two
        ? 'https://docs.px4.io/main/en/telemetry/crsf_telemetry.html'
        : 'https://docs.px4.io/main/en/assembly/quick_start_pixhawk6c.html';
    return { ok: true, sig, pads, fc: Object.keys(fc), wire, conf, bf, src };
  }

  // ---- バインド ----
  // 手順は、各社の説明書のもの。next() は、今やることの番号（steps の添字）
  const STEPS = {
    ELRS24: [
      '機体の電源を入れて、2秒以内に切る。これを3回くり返す',
      'もう一度、機体の電源を入れる（LEDが2回ずつ速く光ると、バインド待ち）',
      'プロポの電源を入れる',
      'プロポの SYS → ExpressLRS で［Bind］を押す',
    ],
    CRSF: [
      'プロポの電源を入れる',
      'メニューの長押し → TBS Agent Lite → TANGO II XF → Bind を選ぶ',
      '機体の電源を入れる（初めてつなぐ受信機は、自動でバインド待ちになる）',
    ],
    FRSKY: [
      'プロポの電源を入れる',
      'プロポの MODEL SETUP で［Reg］を開く',
      '受信機の F/S ボタンを押したまま、機体の電源を入れる',
      'プロポの ENTER で登録する',
      '機体の電源を切る',
      'プロポで［Bind］を選ぶ',
      '機体の電源を入れる（緑が点滅する）',
      'プロポの画面で受信機を選ぶ',
    ],
    AFHDS2A: [
      '機体の電源を切ったまま、受信機の B/VCC にバインドプラグを挿す',
      '機体の電源を入れる（LEDが速く点滅する）',
      'BIND KEY を押したまま、プロポの電源を入れる',
      'LEDがつきっぱなしになったら、両方の電源を切ってプラグを抜く',
      'プロポ、機体の順に電源を入れる',
    ],
    TFHSS: [
      'プロポと機体を50cm以内に置き、プロポの電源を入れる',
      'プロポの LINK を開いて実行する',
      '機体の電源を入れる（最初の約3秒だけ、相手を探す）',
    ],
  };
  const HOLD = {
    ELRS24: '受信機のボタン',
    FRSKY: '受信機の F/S ボタン',
    AFHDS2A: 'バインドプラグ',
  };
  const BIND_SRC = {
    ELRS24: 'https://www.expresslrs.org/quick-start/binding/',
    CRSF: 'https://www.team-blacksheep.com/media/files/tbs-tango2-manual.pdf',
    FRSKY: 'https://stg.robu.in/wp-content/uploads/2023/07/R-XSR-ACCESS-Manual.pdf',
    AFHDS2A:
      'https://robocraze.com/blogs/post/how-to-bind-flysky-fs-i6-to-a-receiver-step-by-step-guide',
    TFHSS: 'https://cdn.shopify.com/s/files/1/1052/4162/files/r3008sb-manual.pdf',
  };
  const PAIR = 1.4; // 相手を見つけるまでの時間 s（このアプリで決めた長さ）

  class Bind {
    constructor(proto) {
      this.p = proto;
      this.steps = STEPS[proto];
      this.holdName = HOLD[proto]; // Crossfire と T-FHSS は、受信機のボタンを使わない
      this.tx = 'off'; // off / on / reg / bind
      this.rx = 'off'; // off / wait / reg / regok / bind / ok / link
      this.hold = false;
      this.bound = this.registered = false;
      this.offs = 0;
      this.rxT = this.holdT = this.pair = 0;
      this.say = '';
    }
    get done() {
      return this.rx === 'link';
    }
    rxPower() {
      this.say = '';
      if (this.rx !== 'off') {
        if (this.p === 'ELRS24') {
          if (this.rxT < 2 && !this.bound) this.offs++;
          else {
            if (this.offs && !this.bound)
              this.say = '2秒より長く入れていたので、数え直しです。早めに切ります。';
            this.offs = 0;
          }
        }
        this.rx = 'off';
        this.pair = 0;
        return;
      }
      this.rxT = this.holdT = this.pair = 0;
      this.rx = 'wait';
      if (this.p === 'ELRS24' && this.offs >= 3) {
        this.rx = 'bind';
        this.offs = 0;
      }
      if (this.p === 'CRSF' && !this.bound) this.rx = 'bind';
      if (this.p === 'FRSKY') {
        if (this.hold) this.rx = 'reg';
        else if (this.registered && this.tx === 'bind') this.rx = 'bind';
      }
      if (this.p === 'AFHDS2A' && this.hold) this.rx = 'bind';
      if (this.p === 'TFHSS' && this.tx === 'bind') this.rx = 'bind';
      if (this.rx === 'wait' && !this.bound && this.next() < this.steps.length)
        this.say = {
          FRSKY: 'まだ登録していない受信機です。F/S ボタンを押したまま、電源を入れ直します。',
          AFHDS2A:
            'バインドプラグがないので、ふつうに起動しました。電源を切って、プラグを挿します。',
          TFHSS: 'プロポがリンク待ちではありません。機体の電源を切って、先にプロポを準備します。',
        }[this.p];
    }
    rxHold() {
      this.hold = !this.hold;
      this.holdT = 0;
      this.say =
        this.p === 'AFHDS2A' && this.hold && this.rx !== 'off'
          ? 'プラグは、機体の電源を入れる前に挿します。電源を入れ直してください。'
          : '';
    }
    txPower() {
      this.say = '';
      this.tx = this.tx === 'off' ? 'on' : 'off';
      this.pair = 0;
    }
    get txLabel() {
      if (this.p === 'FRSKY')
        return this.registered
          ? this.tx === 'bind'
            ? '受信機を選ぶ'
            : '［Bind］を選ぶ'
          : this.tx === 'reg'
            ? 'ENTER（登録する）'
            : '［Reg］を開く';
      return {
        ELRS24: '［Bind］を押す',
        CRSF: 'Bind を選ぶ',
        AFHDS2A: 'BIND KEY を押したまま電源を入れる',
        TFHSS: 'LINK を実行する',
      }[this.p];
    }
    txBtn() {
      this.say = '';
      if (this.p === 'AFHDS2A') {
        if (this.tx === 'off') this.tx = 'bind';
        else
          this.say =
            'BIND KEY は、電源を入れる前から押しておきます。一度、プロポの電源を切ります。';
        return;
      }
      if (this.tx === 'off') {
        this.say = '先に、プロポの電源を入れます。';
        return;
      }
      if (this.bound) return;
      if (this.p === 'FRSKY') {
        if (!this.registered) {
          if (this.tx !== 'reg') this.tx = 'reg';
          else if (this.rx === 'reg') {
            this.registered = true;
            this.rx = 'regok';
            this.tx = 'on';
          } else
            this.say = '受信機が登録待ちではありません。F/S ボタンを押したまま、電源を入れます。';
        } else if (this.tx !== 'bind') {
          this.tx = 'bind';
          if (this.rx !== 'off') this.say = '登録のあとは、機体の電源を一度切って入れ直します。';
        } else if (this.rx === 'bind') this.go = true;
        else this.say = '受信機が見つかりません。機体の電源を入れ直します。';
        return;
      }
      if (this.p === 'ELRS24' && this.rx !== 'bind') {
        this.say = '受信機がバインド待ちではありません。LEDが2回ずつ速く光る状態にします。';
        return;
      }
      if (this.p === 'TFHSS' && this.rx !== 'off')
        this.say = '受信機が相手を探すのは、電源を入れた直後だけです。機体の電源を入れ直します。';
      this.tx = 'bind';
    }
    tick(dt) {
      if (this.rx === 'off') return;
      this.rxT += dt;
      this.holdT += dt;
      // ExpressLRS は、電源が入ったままボタンを1.5秒押してもバインド待ちになる
      if (this.hold && !this.bound && this.rx === 'wait' && this.p === 'ELRS24' && this.holdT > 1.5)
        this.rx = 'bind';
      if (this.p === 'TFHSS' && this.rx === 'bind' && this.tx !== 'bind') this.rx = 'wait';
      const meet = this.rx === 'bind' && this.tx === 'bind' && (this.p !== 'FRSKY' || this.go);
      if (meet && (this.pair += dt) > PAIR) {
        this.bound = true;
        this.go = false;
        this.tx = 'on';
        this.rx = 'ok';
      }
      if (this.bound && this.rx !== 'off') {
        // FlySky は、プラグを抜いて電源を入れ直すまで、ふつうの受信に戻らない
        const stuck = this.p === 'AFHDS2A' && (this.hold || this.rx === 'ok');
        if (this.rx === 'ok' && stuck) return;
        this.rx = this.tx !== 'off' && !stuck ? 'link' : 'wait';
      }
    }
    next() {
      const { rx, hold } = this,
        tx = this.tx !== 'off',
        n = this.steps.length;
      if (this.done) return n;
      switch (this.p) {
        case 'ELRS24':
          if (this.bound) return rx === 'off' ? 1 : 2;
          return rx === 'bind' ? (tx ? 3 : 2) : this.offs >= 3 ? 1 : 0;
        case 'CRSF':
          return !tx ? 0 : this.tx !== 'bind' && !this.bound ? 1 : 2;
        case 'FRSKY':
          if (!tx) return 0;
          if (!this.registered) return this.tx !== 'reg' ? 1 : rx === 'reg' ? 3 : 2;
          if (this.bound) return 6;
          if (rx === 'regok' || (rx !== 'off' && rx !== 'bind')) return 4;
          return this.tx !== 'bind' ? 5 : rx === 'bind' ? 7 : 6;
        case 'AFHDS2A':
          if (this.bound) return rx === 'ok' || hold ? 3 : 4;
          return !hold ? 0 : rx !== 'bind' ? 1 : 2;
        default:
          return !tx ? 0 : this.tx !== 'bind' && !this.bound ? 1 : 2;
      }
    }
    // LED：[色, 光り方, 説明]
    get led() {
      const { p, rx } = this;
      if (rx === 'off') return ['off', '', '消えている'];
      if (rx === 'link' || rx === 'ok')
        return [p === 'ELRS24' ? 'orange' : p === 'AFHDS2A' ? 'red' : 'green', '', 'つきっぱなし'];
      if (rx === 'reg') return ['both', '', '赤と緑がつきっぱなし（登録待ち）'];
      if (rx === 'regok') return ['both', 'fast', '赤と緑が点滅（登録できた）'];
      if (rx === 'bind')
        return {
          ELRS24: ['orange', 'double', '2回ずつ速く点滅（バインド待ち）'],
          CRSF: ['green', 'slow', '緑がゆっくり点滅（バインド待ち）'],
          FRSKY: ['green', 'fast', '緑が点滅（バインド待ち）'],
          AFHDS2A: ['red', 'fast', '速く点滅（バインド待ち）'],
          TFHSS: ['red', 'fast', '赤が点滅（リンク待ち）'],
        }[p];
      return p === 'ELRS24'
        ? ['orange', 'slow', 'ゆっくり点滅（電波を待っている）']
        : [
            'red',
            '',
            p === 'AFHDS2A' ? '電波を受けていない' : '赤がつきっぱなし（電波を受けていない）',
          ];
    }
  }

  // ---- 動作の確認 ----
  // フライトコントローラーが読む値。並びは AETR（エルロン・エレベーター・スロットル・ラダー）、5番はアーム
  const CH = ['rol', 'pit', 'thr', 'yaw'];
  const channels = (f, arm) => [...CH.map((k) => Math.round(1500 + 500 * f[k])), arm ? 2000 : 1000];
  const CHECKS = [
    { fn: 'rol', to: '右', t: '右いっぱい' },
    { fn: 'pit', to: '前', t: '上（前）いっぱい' },
    { fn: 'yaw', to: '右', t: '右いっぱい' },
    { fn: 'thr', to: '上', t: '上いっぱい' },
    { fn: 'thr', to: '下', t: '下いっぱい', low: true },
  ];
  // i 番目の確認を、今の値で判定する。ok のときに次へ進む
  function checkStick(i, ch) {
    const c = CHECKS[i],
      n = CH.indexOf(c.fn),
      v = ch[n];
    if (c.low ? v <= 1050 : v >= 1850) return { ok: true };
    if (!c.low && v <= 1200 && c.fn !== 'thr')
      return {
        ok: false,
        why: '向きが逆です。反対に倒しても直らないときは、プロポの出力の向きを変えます。',
      };
    const other = CH.findIndex((k, j) => k !== c.fn && k !== 'thr' && Math.abs(ch[j] - 1500) > 350);
    return {
      ok: false,
      why:
        other < 0
          ? ''
          : `動いているのは${DS.FN ? DS.FN.JP[CH[other]] : CH[other]}（CH${other + 1}）です。`,
    };
  }

  // アームと、電波が切れたときの動き。Betaflight 4.5 の初期設定（0.3秒は直前の値を保持、最後の受信から1.5秒で停止）
  class Arm {
    constructor() {
      this.sw = this.armed = this.lock = false;
      this.lost = 0;
      this.motor = 0;
      this.say = '';
      this.spun = this.dropped = this.back = false;
    }
    flip(thr, link) {
      this.sw = !this.sw;
      this.say = '';
      if (!this.sw) {
        this.armed = this.lock = false;
        return;
      }
      if (!link) this.say = '電波が届いていないので、アームできません。スイッチを戻します。';
      else if (thr > 1050)
        this.say =
          'スロットルが上がっているので、アームできません。スイッチを戻して、いちばん下まで下げます。';
      else this.armed = true;
      this.lock = !this.armed;
    }
    step(dt, thr, link) {
      this.lost = link ? 0 : this.lost + dt;
      if (this.lost === 0) this.keep = thr;
      if (this.armed && this.lost >= 1.5) {
        this.armed = false;
        this.lock = true;
        this.dropped = true;
      }
      const t = this.lost < 0.3 ? this.keep : 1000;
      this.motor = this.armed ? 0.06 + (0.94 * Math.max(0, t - 1000)) / 1000 : 0;
      if (this.armed && link) this.spun = true;
      if (this.dropped && link && !this.sw) this.back = true;
    }
    get stage() {
      return !this.lost ? 'ok' : this.lost < 0.3 ? 'hold' : this.lost < 1.5 ? 'guard' : 'drop';
    }
  }

  const linkKey = (tx, b) => [tx, b.rx, b.fc].join('+');
  const fixLink = (l) => ({
    tx: l && Object.hasOwn(TX, l.tx) ? l.tx : 'pocket',
    ok: (l && l.ok) || {},
  });
  Object.assign(DS, {
    TX,
    PROTO,
    SIG,
    BIND_SRC,
    linkPlan,
    Bind,
    Arm,
    CHECKS,
    channels,
    checkStick,
    linkKey,
    fixLink,
  });
})(typeof globalThis !== 'undefined' ? globalThis : window);
