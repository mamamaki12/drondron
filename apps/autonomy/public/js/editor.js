// プログラムを書く画面。広い画面では飛行の右に並べ、狭い画面では全体に重ねる。
(function () {
  const DS = window.DS,
    $ = (id) => document.getElementById(id),
    wide = matchMedia('(min-width:1100px) and (min-height:501px)');

  DS.Editor = class {
    // on = { run, stop, resize }
    constructor(set, save, on) {
      this.set = set;
      this.save = save;
      this.on = on;
      this.src = $('src');
      this.mark = 0;
      this.bad = 0;
      this.shown = 0;
      if (typeof set.code !== 'string') set.code = DS.PROGRAM_SAMPLES[0].src;
      this.src.value = set.code;
      $('smp').innerHTML =
        '<option value="">見本</option>' +
        [...new Set(DS.PROGRAM_SAMPLES.map((s) => s.group))]
          .map(
            (g) =>
              `<optgroup label="${g}">` +
              DS.PROGRAM_SAMPLES.map((s, i) =>
                s.group === g ? `<option value="${i}">${s.name}</option>` : '',
              ).join('') +
              '</optgroup>',
          )
          .join('');
      for (const [code, note] of DS.PROGRAM_HELP) {
        const b = document.createElement('button'),
          c = document.createElement('code'),
          s = document.createElement('span');
        c.textContent = code;
        s.textContent = note;
        b.append(c, s);
        b.className = 'ins';
        b.onclick = () => this.insert(code);
        const more = document.createElement('button'),
          row = document.createElement('div');
        more.className = 'more';
        more.textContent = '⋮';
        more.setAttribute('aria-label', `${code} の中身を見る`);
        more.onclick = () => this.explain(code, note);
        row.append(b, more);
        $('cmds').append(row);
      }
      $('how-x').onclick = () => $('how-code').close();
      // 矢印キーや Esc が、飛行の操作にならないようにする
      $('how-code').addEventListener('keydown', (e) => e.stopPropagation());
      $('run').onclick = () => (this.running ? on.stop() : on.run());
      $('cx').onclick = () => this.open(false);
      $('smp').onchange = (e) => {
        const s = DS.PROGRAM_SAMPLES[e.target.value];
        e.target.value = '';
        if (!s) return;
        this.replace(s.src);
      };
      $('undo').onclick = () => {
        const s = set.codeBefore;
        delete set.codeBefore;
        this.load(s);
      };
      this.src.addEventListener('input', () => this.edited());
      this.src.addEventListener('scroll', () => this.scroll());
      this.src.addEventListener('keydown', (e) => this.key(e));
      wide.addEventListener('change', () => this.open(this.isOpen));
      this.edited();
    }
    get docked() {
      return this.isOpen && wide.matches;
    }
    open(v) {
      this.isOpen = v;
      $('code').hidden = !v;
      if (!v && $('code').contains(document.activeElement)) document.activeElement.blur();
      const w = this.docked ? $('code').offsetWidth : 0;
      document.documentElement.style.setProperty('--dock', w + 'px');
      $('hud').classList.toggle('docked', !!w);
      $('hud').inert = v && !w;
      this.on.resize();
      this.scroll();
    }
    // 見本などに入れ替える。自分で書いたものが消えないよう、前のプログラムを残す
    replace(src) {
      const code = this.set.code;
      if (
        code.trim() &&
        !DS.PROGRAM_SAMPLES.some((q) => q.src === code) &&
        !DS.PROGRAM_HELP.some(([h]) => DS.motorPython(h) && DS.motorPython(h).code === code)
      )
        this.set.codeBefore = code;
      this.load(src);
    }
    load(s) {
      this.src.value = s;
      this.src.scrollTop = 0;
      this.edited();
      this.status('');
    }
    edited() {
      // iPhone は " を “ ” に変えて入れるので、元に戻す
      if (/[“”‘’]/.test(this.src.value)) {
        const p = this.src.selectionStart;
        this.src.value = this.src.value.replace(/[“”]/g, '"').replace(/[‘’]/g, "'");
        this.src.setSelectionRange(p, p);
      }
      this.set.code = this.src.value;
      this.save();
      this.bad = 0;
      this.lines();
      $('undo').hidden = !this.set.codeBefore;
    }
    lines() {
      const n = this.src.value.split('\n').length;
      if (n !== this.n) {
        this.n = n;
        $('nos').textContent = Array.from({ length: n }, (_, i) => i + 1).join('\n');
      }
      this.scroll();
    }
    // 実行中の行（黄）か、まちがいのある行（赤）に帯を出す
    scroll() {
      const l = this.bad || this.mark,
        h = parseFloat(getComputedStyle(this.src).lineHeight);
      $('nos').style.transform = `translateY(${-this.src.scrollTop}px)`;
      $('now').hidden = !l;
      $('now').className = this.bad ? 'bad' : '';
      $('now').style.height = h + 'px';
      $('now').style.transform = `translateY(${8 + (l - 1) * h - this.src.scrollTop}px)`;
    }
    show(line) {
      const h = parseFloat(getComputedStyle(this.src).lineHeight),
        y = (line - 1) * h,
        s = this.src;
      if (y < s.scrollTop || y > s.scrollTop + s.clientHeight - h * 2)
        s.scrollTop = Math.max(0, y - s.clientHeight / 2);
    }
    type(t, from) {
      const s = this.src;
      s.focus();
      if (from !== undefined) s.setSelectionRange(from, s.selectionEnd);
      // execCommand なら Ctrl+Z で戻せる
      if (!document.execCommand(t ? 'insertText' : 'delete', false, t)) {
        s.setRangeText(t, s.selectionStart, s.selectionEnd, 'end');
        this.edited();
      }
    }
    key(e) {
      if (e.isComposing) return;
      const s = this.src,
        v = s.value,
        p = s.selectionStart,
        head = v.slice(v.lastIndexOf('\n', p - 1) + 1, p),
        ind = head.match(/^ */)[0];
      if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) {
        e.preventDefault();
        if (!this.running) this.on.run();
      } else if (e.key === 'Enter') {
        e.preventDefault();
        this.type('\n' + ind + (/:\s*(#.*)?$/.test(head) ? '    ' : ''));
      } else if (e.key === 'Tab' && !e.shiftKey) {
        e.preventDefault();
        this.type(' '.repeat(4 - (head.length % 4)));
      } else if (
        e.key === 'Backspace' &&
        p === s.selectionEnd &&
        head &&
        head === ind &&
        head.length % 4 === 0
      ) {
        e.preventDefault();
        this.type('', p - 4);
      } else if (e.key === 'Escape') s.blur();
    }
    // 命令の一覧から選んだものを、カーソルのある行の次に入れる
    insert(code) {
      const s = this.src,
        v = s.value,
        a = v.lastIndexOf('\n', s.selectionStart - 1) + 1,
        end = v.indexOf('\n', a) < 0 ? v.length : v.indexOf('\n', a),
        line = v.slice(a, end),
        ind = line.match(/^ */)[0];
      s.setSelectionRange(end, end);
      this.type(line.trim() ? '\n' + ind + (/:\s*(#.*)?$/.test(line) ? '    ' : '') + code : code);
    }
    // 命令がどう作られているかを、呼ばれる順に並べる
    explain(code, note) {
      $('how-t').textContent = code;
      $('how-n').textContent = note;
      $('how-list').replaceChildren(
        ...DS.programCode(code).map((p, i) => {
          const d = document.createElement('details'),
            s = document.createElement('summary'),
            b = document.createElement('b'),
            t = document.createElement('span'),
            pre = document.createElement('pre');
          b.textContent = `${i + 1}. ${p.title}`;
          t.textContent = p.note;
          pre.textContent = p.code;
          s.append(b, t);
          d.append(s, pre);
          return d;
        }),
      );
      const py = DS.motorPython(code);
      $('how-py').hidden = !py;
      if (py) {
        $('py-how').textContent = py.how;
        $('py-code').textContent = py.code;
        $('py-use').onclick = () => {
          this.replace(py.code);
          $('how-code').close();
        };
      }
      $('how-code').showModal();
      $('how-code').scrollTop = 0;
    }
    status(t, line) {
      $('stat').textContent = t;
      $('stat').className = line ? 'bad' : '';
      this.bad = line || 0;
      if (line) this.show(line);
      this.scroll();
    }
    start() {
      this.running = true;
      this.mark = 0;
      this.shown = null;
      $('run').textContent = '止める';
      $('run').classList.add('s');
      $('out').textContent = '';
      this.status('実行中');
    }
    // 実行中の行と、print の出力
    update(p) {
      if (p.line !== this.mark) {
        this.mark = p.line;
        if (document.activeElement !== this.src) this.show(p.line);
        this.scroll();
      }
      const last = p.out.at(-1);
      if (last && last !== this.shown) {
        this.shown = last;
        $('out').textContent = p.out.map((o) => o.t).join('\n');
        $('out').scrollTop = 1e6;
      }
    }
    end(p, text) {
      this.update(p);
      this.running = false;
      this.mark = 0;
      $('run').textContent = '実行';
      $('run').classList.remove('s');
      this.status(text, p.over && p.over.error ? p.over.line : 0);
    }
  };
})();
