// プログラム飛行。Python の一部を読んで1行ずつ動かし、命令を自動操縦（DS.coach）の目標に変える。
// 機体の位置は直接動かさない。目標 → スティック → モーター → 物理演算の順に伝わるので、風や慣性の影響を受ける。
(function (g) {
  const DS = (g.DS = g.DS || {}),
    { clamp, wrap, D2R } = DS,
    hyp = Math.hypot,
    has = (o, k) => Object.prototype.hasOwnProperty.call(o, k);

  class CodeError extends Error {
    constructor(msg, line) {
      super(msg);
      this.line = line;
    }
  }
  const fail = (msg, line) => {
    throw new CodeError(msg, line);
  };

  // ---- 字句 ----
  const WORDS = new Set(
    'and or not in is if elif else while for def return break continue pass import from as global True False None'.split(
      ' ',
    ),
  );
  const UNSUPPORTED = new Set(
    'class try except finally raise with lambda yield async await del assert nonlocal match'.split(
      ' ',
    ),
  );
  const OPS =
    /^(\*\*=|\/\/=|\*\*|\/\/|==|!=|<=|>=|\+=|-=|\*=|\/=|%=|->|[-+*/%<>=()[\]{},:.;@&|^~])/;
  const ESC = { n: '\n', t: '\t', '\\': '\\', "'": "'", '"': '"' };

  // startLine は、f文字列の中の式を読むときに元の行番号を保つため
  function tokenize(src, startLine) {
    const out = [],
      stack = [0],
      lines = src.replace(/\r\n?/g, '\n').split('\n'),
      put = (t, v, line) => out.push({ t, v, line });
    let depth = 0;
    lines.forEach((full, n) => {
      const line = (startLine || 1) + n;
      let i = 0;
      if (!depth) {
        const ind = full.match(/^[ \t]*/)[0],
          rest = full.slice(ind.length);
        if (!rest || rest[0] === '#') return;
        const w = ind.replace(/\t/g, '    ').length;
        if (!startLine) {
          if (w > stack.at(-1)) {
            stack.push(w);
            put('indent', '', line);
          }
          while (w < stack.at(-1)) {
            stack.pop();
            put('dedent', '', line);
          }
          if (w !== stack.at(-1))
            fail('行の先頭の空白（字下げ）が、上の行とそろっていません', line);
        }
        i = ind.length;
      }
      while (i < full.length) {
        const s = full.slice(i),
          c = s[0];
        let m;
        if (c === ' ' || c === '\t') {
          i++;
        } else if (c === '#') break;
        else if ((m = s.match(/^(\d+\.?\d*|\.\d+)(e[+-]?\d+)?/i))) {
          put('num', +m[0], line);
          i += m[0].length;
          if (/^[\p{L}_]/u.test(full.slice(i))) fail(`「${m[0]}」のすぐ後ろに文字があります`, line);
        } else if ((m = s.match(/^([fF]?)(["'])/))) {
          if (s.startsWith(m[2].repeat(3), m[1].length))
            fail('"""…""" の文字列は使えません。1行の "…" か、# のメモにします', line);
          let j = m[0].length,
            v = '';
          while (j < s.length && s[j] !== m[2]) {
            if (s[j] === '\\' && has(ESC, s[j + 1])) {
              v += ESC[s[j + 1]];
              j += 2;
            } else v += s[j++];
          }
          if (j >= s.length) fail(`文字列の終わりの ${m[2]} がありません`, line);
          put(m[1] ? 'fstr' : 'str', v, line);
          i += j + 1;
        } else if ((m = s.match(/^[\p{L}_][\p{L}\p{N}_]*/u))) {
          if (UNSUPPORTED.has(m[0])) fail(`${m[0]} は、このアプリでは使えません`, line);
          put(WORDS.has(m[0]) ? m[0] : 'name', m[0], line);
          i += m[0].length;
        } else if ((m = s.match(OPS))) {
          const o = m[0];
          if ('([{'.includes(o)) depth++;
          if (')]}'.includes(o)) depth = Math.max(0, depth - 1);
          put(o, o, line);
          i += o.length;
        } else {
          const h = c === '　' ? ' ' : c.normalize('NFKC');
          if (c === '　') fail('全角の空白が入っています。半角の空白にします', line);
          fail(
            h !== c && h.length === 1
              ? `全角の「${c}」が入っています。半角の ${h} にします`
              : `「${c}」は使えない文字です`,
            line,
          );
        }
      }
      if (!depth && !startLine) put('nl', '', line);
    });
    const last = (startLine || 1) + lines.length - 1;
    if (depth) fail('かっこが閉じていません', out.length ? out.at(-1).line : last);
    while (stack.length > 1) {
      stack.pop();
      put('dedent', '', last);
    }
    put('end', '', last);
    return out;
  }

  // ---- 構文 ----
  const JP_TOKEN = {
    nl: '行の終わり',
    end: 'プログラムの終わり',
    indent: '字下げ',
    dedent: '字下げの終わり',
  };
  const BIN = [
    ['+', '-'],
    ['*', '/', '//', '%'],
  ];
  const CMP = ['==', '!=', '<', '>', '<=', '>='];
  function parse(src, startLine) {
    const T = tokenize(src, startLine);
    let k = 0,
      loops = 0,
      inDef = false;
    const at = (...t) => t.includes(T[k].t),
      next = () => T[k++],
      eat = (t) => (at(t) ? next() : null),
      show = () => (has(JP_TOKEN, T[k].t) ? JP_TOKEN[T[k].t] : `「${T[k].v}」`),
      need = (t, msg) =>
        eat(t) || fail(msg || `${t} が必要なところに、${show()}があります`, T[k].line);

    function block(what) {
      const line = T[k].line;
      if (at('=')) fail('等しいか比べるときは、= ではなく == です', line);
      need(':', `${what} の行の終わりに : が必要です`);
      if (!at('nl')) return simpleLine();
      next();
      if (!eat('indent')) fail(`${what} の次の行は、先頭に空白を4つ入れて字下げします`, line);
      const b = [];
      while (!eat('dedent')) b.push(...statement());
      return b;
    }
    function simpleLine() {
      const b = [simple()];
      while (eat(';')) if (!at('nl', 'end')) b.push(simple());
      if (!at('end')) need('nl', `${show()}の前で行が終わっていません。書き方を確かめます`);
      return b;
    }
    function statement() {
      const { t, line } = T[k];
      if (t === 'indent') fail('この行の字下げは要りません。先頭の空白を消します', line);
      if (t === 'if') {
        next();
        const c = expr(),
          a = block('if'),
          s = { k: 'if', line, c, a, b: [] };
        let tail = s;
        while (at('elif')) {
          const l = next().line,
            c2 = expr(),
            n = { k: 'if', line: l, c: c2, a: block('elif'), b: [] };
          tail.b = [n];
          tail = n;
        }
        if (eat('else')) tail.b = block('else');
        return [s];
      }
      if (t === 'else' || t === 'elif')
        fail(`${t} に対応する if がありません。字下げを確かめます`, line);
      if (t === 'while') {
        next();
        const c = expr();
        loops++;
        const a = block('while');
        loops--;
        return [{ k: 'while', line, c, a }];
      }
      if (t === 'for') {
        next();
        const to = target(names());
        need('in', 'for の書き方は「for i in range(4):」です');
        const c = exprList();
        loops++;
        const a = block('for');
        loops--;
        return [{ k: 'for', line, to, c, a }];
      }
      if (t === 'def') {
        next();
        const name = need('name', 'def の後ろに、作る命令の名前を書きます').v,
          ps = [];
        need('(', `def ${name} の後ろに ( ) が必要です`);
        while (!at(')')) {
          const p = need('name', '( ) の中には、受け取る値の名前を書きます').v,
            d = eat('=') ? expr() : null;
          if (ps.some((q) => q.p === p)) fail(`${p} が2回書かれています`, line);
          ps.push({ p, d });
          if (!eat(',')) break;
        }
        need(')');
        const keep = [loops, inDef];
        loops = 0;
        inDef = true;
        const a = block('def');
        [loops, inDef] = keep;
        return [{ k: 'def', line, name, ps, a, locals: localsOf(a, ps) }];
      }
      return simpleLine();
    }
    function simple() {
      const { t, line } = T[k];
      if (t === 'pass') return (next(), { k: 'pass', line });
      if (t === 'break' || t === 'continue') {
        next();
        if (!loops) fail(`${t} は、while か for の中で使います`, line);
        return { k: t, line };
      }
      if (t === 'return') {
        next();
        if (!inDef) fail('return は、def の中で使います', line);
        return { k: 'return', line, e: at('nl', ';', 'end') ? null : exprList() };
      }
      if (t === 'global') {
        next();
        const ns = [need('name').v];
        while (eat(',')) ns.push(need('name').v);
        return { k: 'global', line, ns };
      }
      if (t === 'import') {
        next();
        const m = need('name').v;
        checkModule(m, line);
        return { k: 'import', line, m, as: eat('as') ? need('name').v : m };
      }
      if (t === 'from') {
        next();
        const m = need('name').v,
          ns = [];
        checkModule(m, line);
        need('import');
        if (eat('*')) return { k: 'from', line, m, ns: Object.keys(MODULES[m]).map((n) => [n, n]) };
        do {
          const n = need('name').v;
          if (!has(MODULES[m], n)) fail(`${m} の中に ${n} はありません`, line);
          ns.push([n, eat('as') ? need('name').v : n]);
        } while (eat(','));
        return { k: 'from', line, m, ns };
      }
      const e = exprList();
      if (at('=')) {
        next();
        const v = exprList();
        if (at('=')) fail('a = b = 1 の書き方は使えません。1行に1つずつ書きます', line);
        return { k: 'set', line, to: target(e), v };
      }
      if (/^(\*\*|\/\/|[-+*/%])=$/.test(T[k].t)) {
        const op = next().t.slice(0, -1),
          to = target(e);
        if (to.k === 'list') fail(`${op}= は、1つの変数に使います`, line);
        return { k: 'aug', line, op, to, v: expr() };
      }
      return { k: 'expr', line, e };
    }
    // for の左側。「in」を比較として読まないよう、名前だけを読む
    function names() {
      const line = T[k].line,
        paren = eat('('),
        v = [];
      do v.push({ k: 'name', line, v: need('name', 'for の後ろに、変数の名前を書きます').v });
      while (eat(','));
      if (paren) need(')');
      return v.length > 1 ? { k: 'list', line, v } : v[0];
    }
    function target(e) {
      if (e.k === 'list') e.v.forEach(target);
      else if (e.k === 'attr') fail(`${e.v} の値は、プログラムから書きかえられません`, e.line);
      else if (e.k !== 'name' && e.k !== 'index')
        fail('= の左側には、変数の名前を書きます。等しいか比べるときは == です', e.line);
      return e;
    }
    function exprList() {
      const e = expr();
      if (!at(',')) return e;
      const v = [e];
      while (eat(',')) {
        if (at('nl', '=', ')', ':', 'end')) break;
        v.push(expr());
      }
      return { k: 'list', line: e.line, v, tuple: true };
    }
    function expr() {
      const a = or();
      if (!at('if')) return a;
      const line = next().line,
        c = or();
      need('else', '「a if 条件 else b」の else がありません');
      return { k: 'cond', line, a, c, b: expr() };
    }
    function or() {
      let a = and();
      while (at('or')) a = { k: 'or', line: next().line, a, b: and() };
      return a;
    }
    function and() {
      let a = not();
      while (at('and')) a = { k: 'and', line: next().line, a, b: not() };
      return a;
    }
    function not() {
      return at('not') ? { k: 'not', line: next().line, a: not() } : compare();
    }
    function compare() {
      const a = binary(0),
        r = [];
      for (;;) {
        let op = null;
        if (at(...CMP)) op = next().t;
        else if (at('in')) op = next().t;
        else if (at('not') && T[k + 1].t === 'in') op = (next(), next(), 'not in');
        else if (at('is')) op = (next(), eat('not') ? '!=' : '==');
        if (!op) break;
        r.push([op, binary(0)]);
      }
      return r.length ? { k: 'cmp', line: a.line, a, r } : a;
    }
    function binary(lv) {
      if (lv === BIN.length) return unary();
      let a = binary(lv + 1);
      while (at(...BIN[lv])) {
        const { t, line } = next();
        a = { k: 'bin', line, op: t, a, b: binary(lv + 1) };
      }
      return a;
    }
    function unary() {
      if (at('-', '+')) {
        const { t, line } = next();
        return { k: 'neg', line, s: t === '-' ? -1 : 1, a: unary() };
      }
      const a = postfix();
      if (!at('**')) return a;
      return { k: 'bin', line: next().line, op: '**', a, b: unary() };
    }
    function postfix() {
      let e = atom();
      for (;;) {
        const line = T[k].line;
        if (eat('.'))
          e = { k: 'attr', line, a: e, v: need('name', '. の後ろに命令の名前がありません').v };
        else if (eat('[')) {
          const i = expr();
          if (at(':')) fail('a[1:3] のような切り出しは使えません', line);
          need(']');
          e = { k: 'index', line, a: e, i };
        } else if (eat('(')) {
          const args = [],
            kw = [];
          while (!at(')')) {
            if (at('name') && T[k + 1].t === '=') {
              const n = next().v;
              next();
              if (kw.some(([q]) => q === n)) fail(`${n}= が2回書かれています`, line);
              kw.push([n, expr()]);
            } else {
              if (kw.length) fail('「名前=値」の後ろに、名前のない値は書けません', line);
              args.push(expr());
            }
            if (at('for')) fail('[x for x in …] の書き方は使えません', line);
            if (!eat(',')) break;
          }
          need(')', `) が必要なところに、${show()}があります`);
          e = { k: 'call', line, f: e, args, kw };
        } else return e;
      }
    }
    function atom() {
      const { t, v, line } = T[k];
      if (t === 'num' || t === 'str') {
        next();
        let s = v;
        while (t === 'str' && at('str')) s += next().v;
        return { k: 'lit', line, v: s };
      }
      if (t === 'fstr') return (next(), fstring(v, line));
      if (t === 'name') return (next(), { k: 'name', line, v });
      if (t === 'True' || t === 'False') return (next(), { k: 'lit', line, v: t === 'True' });
      if (t === 'None') return (next(), { k: 'lit', line, v: null });
      if (t === '(') {
        next();
        if (eat(')')) return { k: 'list', line, v: [], tuple: true };
        const e = exprList();
        need(')', `) が必要なところに、${show()}があります`);
        return e.k === 'list' && !e.tuple ? e : { ...e, line };
      }
      if (t === '[') {
        next();
        const v = [];
        while (!at(']')) {
          v.push(expr());
          if (at('for')) fail('[x for x in …] の書き方は使えません', line);
          if (!eat(',')) break;
        }
        need(']');
        return { k: 'list', line, v };
      }
      if (t === '{') fail('{ } の辞書は使えません。[ ] のリストを使います', line);
      return fail(
        t === 'nl' || t === 'end' ? '行が途中で終わっています' : `${show()}の書き方が違います`,
        line,
      );
    }
    function fstring(s, line) {
      const parts = [];
      let buf = '';
      for (let i = 0; i < s.length; i++) {
        if ((s[i] === '{' || s[i] === '}') && s[i + 1] === s[i]) buf += s[i++];
        else if (s[i] === '{') {
          const j = s.indexOf('}', i);
          if (j < 0) fail('f"…" の中の { が閉じていません', line);
          const m = s.slice(i + 1, j).match(/^(.*?)(?::(?:\.(\d)f)?)?$/);
          if (!m || /:/.test(m[1])) fail('f"…" で使える形は {値} と {値:.1f} です', line);
          if (!m[1].trim()) fail('f"…" の { } の中が空です', line);
          parts.push(buf, { e: parse(m[1].trim(), line), d: m[2] === undefined ? null : +m[2] });
          buf = '';
          i = j;
        } else buf += s[i];
      }
      parts.push(buf);
      return { k: 'fstr', line, parts };
    }
    if (startLine) {
      const e = expr();
      if (!at('end')) fail('f"…" の { } の中の書き方が違います', startLine);
      return e;
    }
    const body = [];
    while (!at('end')) body.push(...statement());
    return body;
  }
  const checkModule = (m, line) =>
    has(MODULES, m) || fail(`${m} は使えません。読み込めるのは time と math です`, line);
  // 関数の中で代入する名前。Python と同じく、global と書かなければ関数の中だけの変数になる
  function localsOf(body, ps) {
    const s = new Set(ps.map((p) => p.p)),
      gl = new Set(),
      add = (t) => (t.k === 'list' ? t.v.forEach(add) : t.k === 'name' && s.add(t.v)),
      walk = (b) =>
        b.forEach((n) => {
          if (n.to) add(n.to);
          if (n.k === 'def') s.add(n.name);
          else if (n.k === 'global') n.ns.forEach((x) => gl.add(x));
          else if (n.k === 'import') s.add(n.as);
          else if (n.k === 'from') n.ns.forEach((x) => s.add(x[1]));
          else {
            if (n.a && Array.isArray(n.a)) walk(n.a);
            if (n.b && Array.isArray(n.b)) walk(n.b);
          }
        });
    walk(body);
    gl.forEach((x) => s.delete(x));
    return s;
  }

  // ---- 値 ----
  const MAX = 10000; // 文字列とリストの長さの上限
  class Range {
    constructor(a, b, s) {
      Object.assign(this, { a, s, n: Math.max(0, Math.ceil((b - a) / s)) });
    }
  }
  class Func {
    constructor(d, defs) {
      this.d = d;
      this.defs = defs;
    }
  }
  // 組み込みの命令。f(値の配列, 行, 実行中の Program)
  class Native {
    constructor(name, ps, f) {
      Object.assign(this, { name, ps, f });
    }
  }
  const type = (v) =>
      v === null
        ? 'None'
        : typeof v === 'number'
          ? '数'
          : typeof v === 'string'
            ? '文字列'
            : typeof v === 'boolean'
              ? '真偽値'
              : Array.isArray(v)
                ? 'リスト'
                : v instanceof Range
                  ? 'range'
                  : '命令',
    str = (v, q, lv = 0) =>
      v === null
        ? 'None'
        : v === true
          ? 'True'
          : v === false
            ? 'False'
            : typeof v === 'number'
              ? String(+v.toPrecision(12))
              : typeof v === 'string'
                ? q
                  ? `'${v}'`
                  : v
                : Array.isArray(v)
                  ? lv > 5
                    ? '[…]'
                    : `[${v.map((x) => str(x, true, lv + 1)).join(', ')}]`
                  : v instanceof Range
                    ? `range(${v.n})`
                    : '<命令>',
    truth = (v) =>
      Array.isArray(v) ? v.length > 0 : v instanceof Range ? v.n > 0 : v !== '' && !!v,
    num = (v, line, what) =>
      typeof v === 'number' || typeof v === 'boolean'
        ? Number.isFinite(+v)
          ? +v
          : fail(`${what} の値が大きすぎます`, line)
        : fail(
            `${what} には数が必要ですが、${type(v)}${v === null ? '（値なし）' : ''}が入っています`,
            line,
          ),
    size = (v, line) => (v.length > MAX ? fail(`${type(v)}が長すぎます`, line) : v),
    arr = (v, line) =>
      Array.isArray(v)
        ? v
        : typeof v === 'string'
          ? [...v]
          : v instanceof Range
            ? v.n > MAX
              ? fail('range が長すぎます', line)
              : Array.from({ length: v.n }, (_, i) => v.a + i * v.s)
            : fail(`${type(v)}は、順番に取り出せません`, line),
    same = (a, b, lv = 0) =>
      Array.isArray(a) && Array.isArray(b)
        ? lv < 20 && a.length === b.length && a.every((x, i) => same(x, b[i], lv + 1))
        : typeof a === 'boolean' && typeof b === 'number'
          ? +a === b
          : typeof b === 'boolean' && typeof a === 'number'
            ? +b === a
            : a === b;
  function binop(op, a, b, line) {
    if (op === '+') {
      if (typeof a === 'string' && typeof b === 'string') return size(a + b, line);
      if (Array.isArray(a) && Array.isArray(b)) return size([...a, ...b], line);
      if (typeof a === 'string' || typeof b === 'string')
        fail('文字列と数は + でつなげません。print("高さ", h) のように , で並べます', line);
    }
    if (op === '*' && (typeof a === 'string' || Array.isArray(a)) && typeof b === 'number') {
      const n = Math.max(0, Math.floor(b));
      if (a.length * n > MAX) fail(`${type(a)}が長すぎます`, line);
      return typeof a === 'string' ? a.repeat(n) : Array.from({ length: n }, () => a).flat(1);
    }
    a = num(a, line, op);
    b = num(b, line, op);
    if (!b && (op === '/' || op === '//' || op === '%')) fail('0 で割っています', line);
    const r =
      op === '+'
        ? a + b
        : op === '-'
          ? a - b
          : op === '*'
            ? a * b
            : op === '/'
              ? a / b
              : op === '//'
                ? Math.floor(a / b)
                : op === '%'
                  ? a - b * Math.floor(a / b)
                  : a ** b;
    return Number.isFinite(r) ? r : fail('計算の答えが大きすぎるか、求められません', line);
  }
  function compareOp(op, a, b, line) {
    if (op === '==') return same(a, b);
    if (op === '!=') return !same(a, b);
    if (op === 'in' || op === 'not in') {
      const r =
        typeof b === 'string'
          ? b.includes(
              typeof a === 'string' ? a : fail('文字列の中を探すには、文字列を使います', line),
            )
          : b instanceof Range
            ? b.n > 0 &&
              (a - b.a) / b.s >= 0 &&
              (a - b.a) / b.s < b.n &&
              Number.isInteger((a - b.a) / b.s)
            : arr(b, line).some((x) => same(x, a));
      return (op === 'in') === r;
    }
    if (typeof a !== 'string' || typeof b !== 'string') {
      a = num(a, line, op);
      b = num(b, line, op);
    }
    return op === '<' ? a < b : op === '>' ? a > b : op === '<=' ? a <= b : a >= b;
  }

  // ---- 組み込みの命令 ----
  // ps は [名前, 省いたときの値]。値がなければ省けない。'*' は好きな数だけ受け取る
  const N = (name, ps, f) => new Native(name, ps, f),
    math1 = (name, f) => N(`math.${name}`, [['x']], ([x], l) => f(num(x, l, name))),
    best = (name, pick) =>
      N(name, '*', (a, l) => {
        const v = (a.length === 1 ? arr(a[0], l) : a).map((x) => num(x, l, name));
        return v.length ? v.reduce(pick) : fail(`${name} に渡した値が空です`, l);
      }),
    round = (x, d) => {
      // Python と同じく、ちょうど真ん中は偶数側に丸める
      const k = 10 ** d,
        y = x * k,
        r = Math.round(y);
      return (Math.abs(y % 1) === 0.5 && r % 2 ? r - 1 : r) / k;
    };
  const BUILTIN = {
    print: N('print', '*', (a, l, p) => (p.print(a.map((v) => str(v)).join(' ')), null)),
    range: N('range', '*', (a, l) => {
      if (!a.length || a.length > 3) fail('range には、値を1〜3個入れます', l);
      const v = a.map((x) =>
        Number.isInteger(num(x, l, 'range')) ? +x : fail('range には整数を入れます', l),
      );
      if (v[2] === 0) fail('range の間隔は 0 にできません', l);
      return v.length === 1 ? new Range(0, v[0], 1) : new Range(v[0], v[1], v[2] || 1);
    }),
    len: N('len', [['x']], ([x], l) => (x instanceof Range ? x.n : arr(x, l).length)),
    abs: N('abs', [['x']], ([x], l) => Math.abs(num(x, l, 'abs'))),
    min: best('min', (a, b) => Math.min(a, b)),
    max: best('max', (a, b) => Math.max(a, b)),
    sum: N('sum', [['x']], ([x], l) => arr(x, l).reduce((s, v) => s + num(v, l, 'sum'), 0)),
    round: N('round', [['x'], ['ndigits', 0]], ([x, d], l) =>
      round(num(x, l, 'round'), clamp(num(d, l, 'round'), 0, 10)),
    ),
    int: N('int', [['x']], ([x], l) =>
      Math.trunc(typeof x === 'string' && x.trim() && !isNaN(x) ? +x : num(x, l, 'int')),
    ),
    float: N('float', [['x']], ([x], l) =>
      typeof x === 'string' && x.trim() && !isNaN(x) ? +x : num(x, l, 'float'),
    ),
    str: N('str', [['x']], ([x]) => str(x)),
    list: N('list', [['x']], ([x], l) => [...arr(x, l)]),
  };
  const sleep = N('time.sleep', [['秒']], ([s], l, p) => {
    s = num(s, l, 'sleep');
    if (s < 0) fail('待つ秒数は 0 以上にします', l);
    return p.wait(s);
  });
  const MODULES = {
    time: { sleep, time: N('time.time', [], (a, l, p) => p.t) },
    math: {
      pi: Math.PI,
      sin: math1('sin', Math.sin),
      cos: math1('cos', Math.cos),
      tan: math1('tan', Math.tan),
      atan2: N('math.atan2', [['y'], ['x']], ([y, x], l) =>
        Math.atan2(num(y, l, 'atan2'), num(x, l, 'atan2')),
      ),
      sqrt: N('math.sqrt', [['x']], ([x], l) =>
        num(x, l, 'sqrt') < 0 ? fail('sqrt に負の数は入れられません', l) : Math.sqrt(x),
      ),
      hypot: N('math.hypot', [['x'], ['y']], ([x, y], l) =>
        hyp(num(x, l, 'hypot'), num(y, l, 'hypot')),
      ),
      radians: math1('radians', (x) => x * D2R),
      degrees: math1('degrees', (x) => x / D2R),
      floor: math1('floor', Math.floor),
      ceil: math1('ceil', Math.ceil),
    },
  };

  // ---- ドローンの命令 ----
  const LOW = 0.3,
    HIGH = 100,
    FAR = 300,
    VMAX = 8;
  const move = (name, f, r) =>
    N(`drone.${name}`, [['距離'], ['speed', null]], ([d, v], l, p) => {
      p.flying(l);
      d = num(d, l, name);
      const [fx, fz] = p.dir(f, r);
      return p.go({ x: p.tg.x + fx * d, z: p.tg.z + fz * d }, v, l);
    });
  const climb = (name, s) =>
    N(`drone.${name}`, [['距離'], ['speed', null]], ([d, v], l, p) => {
      p.flying(l);
      return p.go({ y: p.tg.y + s * num(d, l, name) }, v, l);
    });
  const turn = (name, s) =>
    N(`drone.${name}`, [['角度']], ([a], l, p) => {
      p.flying(l);
      return p.turn(p.tg.yaw + s * num(a, l, name) * D2R, s * a * D2R);
    });
  const pct = (v) => clamp(v, 0, 100) / 100;
  const DRONE = {
    takeoff: N('drone.takeoff', [['高さ', 1.5]], ([h], l, p) => p.takeoff(num(h, l, 'takeoff'), l)),
    land: N('drone.land', [], (a, l, p) => (p.s.direct || p.flying(l), p.land())),
    forward: move('forward', 1, 0),
    back: move('back', -1, 0),
    right: move('right', 0, 1),
    left: move('left', 0, -1),
    up: climb('up', 1),
    down: climb('down', -1),
    turn_right: turn('turn_right', 1),
    turn_left: turn('turn_left', -1),
    goto: N(
      'drone.goto',
      [['x'], ['y'], ['height', null], ['speed', null]],
      ([x, y, h, v], l, p) => {
        p.flying(l);
        return p.go(
          {
            x: num(x, l, 'x'),
            z: -num(y, l, 'y'),
            y: h === null ? p.tg.y : num(h, l, 'height'),
          },
          v,
          l,
        );
      },
    ),
    velocity: N(
      'drone.velocity',
      [
        ['forward', 0],
        ['right', 0],
        ['up', 0],
        ['turn', 0],
      ],
      (a, l, p) => {
        p.flying(l);
        const [f, r, u, w] = a.map((v, i) => num(v, l, ['forward', 'right', 'up', 'turn'][i]));
        if (hyp(f, r) > VMAX) fail(`水平の速さは、秒速${VMAX}mまでです`, l);
        if (Math.abs(u) > 2) fail('up は、-2〜2（秒速m）の間にします', l);
        if (Math.abs(w) > 90) fail('turn は、-90〜90（1秒に回る角度）の間にします', l);
        p.s.release();
        p.vel = { f, r, u, w: w * D2R };
        return null;
      },
    ),
    motors: N('drone.motors', [['左前'], ['右前'], ['左後ろ'], ['右後ろ']], (a, l, p) =>
      p.motors(
        a.map((v, i) => pct(num(v, l, DS.MOTORS[i].name))),
        l,
      ),
    ),
    speed: N('drone.speed', [['速さ']], ([v], l, p) => ((p.speed = p.checkSpeed(v, l)), null)),
    hover: N('drone.hover', [['秒']], ([s], l, p) => {
      p.flying(l);
      s = num(s, l, 'hover');
      if (s < 0) fail('待つ秒数は 0 以上にします', l);
      p.hold();
      return p.wait(s);
    }),
  };
  const SENSOR = {
    x: (p) => p.s.p[0],
    y: (p) => -p.s.p[2],
    height: (p) => p.alt,
    heading: (p) => (((p.s.yaw / D2R) % 360) + 360) % 360,
    battery: (p) => p.s.soc * 100,
    // 傾き（度）と、その変わる速さ（度/秒）。右が下がる・機首が上がる・右に回るほうが正
    roll: (p) => Math.atan2(-DS.rot(p.s.q, 1, 0, 0)[1], p.s.up[1]) / D2R,
    pitch: (p) => Math.asin(clamp(DS.rot(p.s.q, 0, 0, -1)[1], -1, 1)) / D2R,
    roll_rate: (p) => -p.s.w[2] / D2R,
    pitch_rate: (p) => p.s.w[0] / D2R,
    turn_rate: (p) => -p.s.w[1] / D2R,
    climb: (p) => p.s.v[1],
    output: (p) => DS.MOTORS.map((m) => p.s.output[m.i] * 100),
  };

  const near = (w, list) => {
    // つづりが近い名前を探す
    let r = null,
      min = 3;
    for (const c of list) {
      let d = Array.from({ length: c.length + 1 }, (_, i) => i);
      for (let i = 1; i <= w.length; i++) {
        const e = [i];
        for (let j = 1; j <= c.length; j++)
          e[j] = Math.min(d[j] + 1, e[j - 1] + 1, d[j - 1] + (w[i - 1] === c[j - 1] ? 0 : 1));
        d = e;
      }
      if (d[c.length] < min && d[c.length] < c.length) {
        min = d[c.length];
        r = c;
      }
    }
    return r;
  };

  // ---- 実行 ----
  const DEPTH = 60, // 関数の中から関数を呼べる深さ
    STEPS = 200; // 1回の tick（0.02秒）で動かす量の上限。終わらない while があっても画面が止まらない
  class Program {
    constructor(src, sim) {
      this.s = sim;
      this.lines = src.split('\n');
      this.t = 0;
      this.line = 0;
      this.out = [];
      this.over = null;
      this.speed = 1.5;
      this.tg = null;
      this.vel = null;
      this.waiting = null;
      this.mem = {};
      this.depth = 0;
      this.home = sim.p[1] - sim.c.foot[1];
      this.gl = new Map();
      try {
        this.it = this.run(parse(src), this.gl);
      } catch (e) {
        this.stop(e);
      }
    }
    get alt() {
      return this.s.p[1] - this.s.c.foot[1] - this.home;
    }
    print(t) {
      this.out.push({ line: this.line, t });
      if (this.out.length > 200) this.out.shift();
    }
    stop(e) {
      // 終わり方。error があれば、その行と理由を画面に出す
      if (this.over) return;
      if (e instanceof RangeError)
        e = new CodeError('かっこや呼び出しの重なりが深すぎます', this.line);
      else if (e && !(e instanceof CodeError)) throw e;
      this.over = {
        error: e ? e.message : null,
        line: e ? e.line || this.line : 0,
        flying: this.s.armed && !this.s.landed,
      };
      this.s.release();
    }

    // 0.02秒ごとに呼ぶ
    tick(dt) {
      if (this.over) return;
      this.t += dt;
      const s = this.s;
      try {
        if (s.crashed) fail('墜落しました', this.line);
        if (s.soc <= 0) fail('電池が切れました', this.line);
        if (hyp(s.p[0], s.p[2]) > FAR + 20 || this.alt > HIGH + 20)
          fail('離着陸地点から離れすぎました。velocity で進む時間を短くします', this.line);
        for (let n = 0; n < STEPS; n++) {
          if (this.waiting) {
            if (!this.waiting(dt)) break;
            this.waiting = null;
          }
          if (this.it.next().done) return this.stop();
        }
      } catch (e) {
        this.stop(e);
      }
    }
    // 物理の1コマごとに呼ぶ。今の目標に向かうスティックの位置を返す
    sticks(dt) {
      const s = this.s,
        v = this.vel;
      if (!s.armed || !this.tg) return { thr: 0, yaw: 0, pit: 0, rol: 0 };
      if (s.direct) {
        this.tg = this.here();
        return { thr: 0, yaw: 0, pit: 0, rol: 0 };
      }
      if (!v) return DS.coach(s, this.tg, this.mem, dt);
      const t = this.tg,
        [fx, fz] = this.dir(v.f, v.r, s.yaw);
      t.x = s.p[0];
      t.z = s.p[2];
      t.yaw = s.yaw;
      if (v.u) t.y = this.alt + this.home;
      return DS.coach(
        s,
        {
          ...t,
          y: t.y + v.u / 1.3,
          vu: 2,
          vd: 2,
          v: VMAX,
          vx: fx,
          vz: fz,
          yf: v.w,
        },
        this.mem,
        dt,
      );
    }

    // -- 命令の中身。待つものは、終わったら true を返す関数を waiting に入れる --
    wait(sec) {
      // 待ち始めたコマも0.02秒と数えるので、実際は0.02秒短い。出力を直接決めている間は、
      // 0.02秒ごとのくり返しが1コマに何回も進まないよう、次のコマから数える
      let t = this.s.direct ? -0.02 : 0;
      this.waiting = (dt) => (t += dt) >= sec - 1e-9;
      return null;
    }
    dir(f, r, yaw = this.tg.yaw) {
      const a = Math.sin(yaw),
        b = Math.cos(yaw);
      return [a * f + b * r, -b * f + a * r];
    }
    flying(line) {
      if (!this.s.armed || this.s.landed || !this.tg)
        fail('まだ飛んでいません。先に drone.takeoff() で離陸します', line);
    }
    // velocity か motors で飛んでいたら、今の場所で止まる目標に切りかえる
    hold() {
      if (!this.vel && !this.s.direct) return;
      this.vel = null;
      this.s.release();
      this.tg = this.here();
    }
    here() {
      const s = this.s,
        k = Math.min(1.2, 0.3 + s.hspeed * 0.12);
      return this.aim({
        x: s.p[0] + s.v[0] * k,
        z: s.p[2] + s.v[2] * k,
        y: Math.max(LOW, this.alt) + this.home,
        yaw: s.yaw,
      });
    }
    aim(o) {
      return Object.assign({ x: 0, y: 0, z: 0, yaw: 0, v: this.speed, vu: 1, vd: 0.8 }, this.tg, o);
    }
    // 4つの出力を直接決める。次に motors か、ほかの飛ぶ命令を呼ぶまで続く
    motors(v, line) {
      const s = this.s;
      if (!s.armed) s.arm();
      if (!s.armed) fail('モーターを始動できません', line);
      this.vel = null;
      this.mem = {};
      s.direct = [0, 0, 0, 0];
      DS.MOTORS.forEach((m, k) => (s.direct[m.i] = v[k]));
      this.tg = this.here();
      return null;
    }
    checkSpeed(v, line) {
      v = num(v, line, 'speed');
      return v >= 0.2 && v <= VMAX ? v : fail(`speed は、0.2〜${VMAX}（秒速m）の間にします`, line);
    }
    // 目標に着いて、止まるまで待つ
    arrive(limit) {
      let still = 0,
        t = 0;
      const line = this.line;
      this.waiting = (dt) => {
        const s = this.s,
          g = this.tg;
        t += dt;
        const ok =
          hyp(s.p[0] - g.x, s.p[2] - g.z) < 0.25 &&
          Math.abs(this.alt + this.home - g.y) < 0.1 &&
          Math.abs(wrap(s.yaw - g.yaw)) < 2 * D2R &&
          s.hspeed < 0.3 &&
          Math.abs(s.v[1]) < 0.08;
        still = ok ? still + dt : 0;
        if (still >= 0.3) return true;
        if (t > limit) fail('目標に着けませんでした。風が強いか、途中で何かに当たっています', line);
        return false;
      };
      return null;
    }
    takeoff(h, line) {
      const s = this.s;
      if (s.armed && !s.landed) fail('もう飛んでいます。高さを変えるのは up と down です', line);
      if (h < 0.5 || h > HIGH) fail(`離陸の高さは、0.5〜${HIGH}m の間にします`, line);
      this.vel = null;
      this.mem = {};
      s.release();
      s.arm();
      if (!s.armed) fail('モーターを始動できません', line);
      this.tg = null;
      this.tg = this.aim({ x: s.p[0], z: s.p[2], y: h + this.home, yaw: s.yaw });
      return this.arrive(20 + h * 3);
    }
    land() {
      this.hold();
      this.tg.land = true;
      let t = 0;
      const line = this.line,
        limit = 30 + this.alt * 5;
      this.waiting = (dt) => {
        if ((t += dt) > limit) fail('着陸できませんでした', line);
        if (!this.s.landed) return false;
        this.s.disarm();
        this.tg = null;
        return true;
      };
      return null;
    }
    go(to, v, line) {
      if (v !== null) v = this.checkSpeed(v, line);
      const was = this.vel || this.s.direct;
      this.hold();
      // velocity の直後は、止まる位置から数え直す
      if (was) {
        for (const k of ['x', 'y', 'z']) if (!(k in to)) to[k] = this.tg[k];
      }
      const n = this.aim({ ...to, v: v || this.speed }),
        h = n.y - this.home;
      if (h < LOW)
        fail(`高さが ${h.toFixed(1)}m になります。着陸するときは drone.land() です`, line);
      if (h > HIGH) fail(`高さは ${HIGH}m までです`, line);
      if (hyp(n.x, n.z) > FAR) fail(`離着陸地点から ${FAR}m より遠くへは行けません`, line);
      n.vu = clamp(v || this.speed, 0.5, 2);
      n.vd = clamp(v || this.speed, 0.5, 1.2);
      const g = this.tg,
        d = hyp(n.x - g.x, n.z - g.z) / n.v + Math.abs(n.y - g.y) / n.vd;
      this.tg = n;
      return this.arrive(20 + d * 2.5);
    }
    turn(yaw, by) {
      this.hold();
      // 180度を超えても指定した向きに回るよう、少しずつ目標を回す
      const from = this.tg.yaw,
        rate = 60 * D2R,
        T = Math.abs(by) / rate;
      let t = 0;
      this.arrive(20);
      const settle = this.waiting;
      this.waiting = (dt) => {
        if (t < T) {
          t = Math.min(T, t + dt);
          this.tg.yaw = wrap(from + (by * t) / T);
          this.tg.yr = 90;
          return false;
        }
        return settle(dt);
      };
      return null;
    }

    // -- 文と式。値を求める途中で命令が時間を使えるよう、すべてジェネレーターで動かす --
    look(name, env, line) {
      const f = env !== this.gl;
      if (f && env.has(name)) return env.get(name);
      if (f && env.locals.has(name)) fail(`${name} に値を入れる前に使っています`, line);
      if (this.gl.has(name)) return this.gl.get(name);
      if (name === 'drone') return DRONE;
      if (has(BUILTIN, name)) return BUILTIN[name];
      if (has(MODULES, name)) fail(`先頭に import ${name} と書くと使えます`, line);
      if (name === 'sleep') fail('先頭に from time import sleep と書くと使えます', line);
      if (has(DRONE, name) || has(SENSOR, name))
        fail(`drone.${name} のように、drone. を付けます`, line);
      const n = near(name, [...env.keys(), ...this.gl.keys(), ...Object.keys(BUILTIN), 'drone']);
      return fail(`${name} という名前はまだありません${n ? `。${n} のことですか` : ''}`, line);
    }
    put(name, v, env) {
      (env === this.gl || env.locals.has(name) ? env : this.gl).set(name, v);
    }
    attr(o, name, line) {
      if (o === DRONE) {
        if (has(DRONE, name)) return DRONE[name];
        if (has(SENSOR, name)) {
          const v = SENSOR[name](this);
          return Array.isArray(v) ? v.map((x) => +x.toFixed(3)) : +v.toFixed(3);
        }
        const n = near(name, [...Object.keys(DRONE), ...Object.keys(SENSOR)]);
        fail(`drone.${name} という命令はありません${n ? `。drone.${n} のことですか` : ''}`, line);
      }
      for (const m in MODULES)
        if (o === MODULES[m])
          return has(o, name) ? o[name] : fail(`${m} の中に ${name} はありません`, line);
      if (Array.isArray(o)) {
        if (name === 'append')
          return N('append', [['値']], ([v], l) => (o.push(v), size(o, l), null));
        if (name === 'pop')
          return N('pop', [['番号', -1]], ([i], l) => o.splice(this.at(o, i, l), 1)[0]);
        fail(`リストで使えるのは append と pop です`, line);
      }
      if (SENSOR_NAMES.has(name)) fail(`${name} の後ろに . は付けられません`, line);
      return fail(`${type(o)}に .${name} はありません`, line);
    }
    at(a, i, line) {
      i = num(i, line, '[ ]');
      if (!Number.isInteger(i)) fail('[ ] の中の番号は整数にします', line);
      const n = i < 0 ? i + a.length : i;
      return n >= 0 && n < a.length
        ? n
        : fail(`[${i}] はありません。中身は ${a.length} 個で、番号は 0 から数えます`, line);
    }
    bind(name, ps, args, kw, line) {
      // 渡された値を、受け取る名前に割り当てる
      if (ps === '*') {
        if (kw.length) fail(`${name} では ${kw[0][0]}= は使えません`, line);
        return args;
      }
      if (args.length > ps.length)
        fail(
          ps.length
            ? `${name} に入れる値は ${ps.length} 個までです`
            : `${name}() の ( ) の中は空にします`,
          line,
        );
      const v = [...args];
      for (const [k, x] of kw) {
        const i = ps.findIndex((p) => p[0] === k);
        if (i < 0) fail(`${name} では ${k}= は使えません`, line);
        if (v[i] !== undefined) fail(`${k} の値が2回書かれています`, line);
        v[i] = x;
      }
      return ps.map((p, i) =>
        v[i] !== undefined
          ? v[i]
          : p[1] !== undefined
            ? p[1]
            : fail(`${name} の ( ) の中に、${p[0]}が必要です`, line),
      );
    }
    *call(n, env) {
      const f = yield* this.eval(n.f, env),
        args = [],
        kw = [];
      for (const a of n.args) args.push(yield* this.eval(a, env));
      for (const [k, a] of n.kw) kw.push([k, yield* this.eval(a, env)]);
      if (f instanceof Native) {
        const r = f.f(this.bind(f.name, f.ps, args, kw, n.line), n.line, this);
        yield;
        this.line = n.line;
        return r;
      }
      if (!(f instanceof Func))
        fail(
          n.f.k === 'attr' && SENSOR_NAMES.has(n.f.v)
            ? `${n.f.v} は値なので、( ) を付けません`
            : `${type(f)}は、( ) を付けて呼び出せません`,
          n.line,
        );
      if (this.depth >= DEPTH) fail(`${f.d.name} の呼び出しが深すぎます`, n.line);
      const v = this.bind(
          f.d.name,
          f.d.ps.map((p, i) => (p.d ? [p.p, f.defs[i]] : [p.p])),
          args,
          kw,
          n.line,
        ),
        e = new Map(f.d.ps.map((p, i) => [p.p, v[i]]));
      e.locals = f.d.locals;
      this.depth++;
      const r = yield* this.run(f.d.a, e);
      this.depth--;
      this.line = n.line;
      return r && r.ret !== undefined ? r.ret : null;
    }
    *eval(n, env) {
      switch (n.k) {
        case 'lit':
          return n.v;
        case 'name':
          return this.look(n.v, env, n.line);
        case 'list': {
          const r = [];
          for (const e of n.v) r.push(yield* this.eval(e, env));
          return r;
        }
        case 'fstr': {
          let r = '';
          for (const p of n.parts)
            if (typeof p === 'string') r += p;
            else {
              const v = yield* this.eval(p.e, env);
              r += p.d === null ? str(v) : num(v, n.line, `:.${p.d}f`).toFixed(p.d);
            }
          return size(r, n.line);
        }
        case 'attr':
          return this.attr(yield* this.eval(n.a, env), n.v, n.line);
        case 'index': {
          const a = yield* this.eval(n.a, env),
            i = yield* this.eval(n.i, env),
            l = arr(a, n.line);
          return l[this.at(l, i, n.line)];
        }
        case 'call':
          return yield* this.call(n, env);
        case 'neg':
          return n.s * num(yield* this.eval(n.a, env), n.line, n.s < 0 ? '-' : '+');
        case 'not':
          return !truth(yield* this.eval(n.a, env));
        case 'and': {
          const a = yield* this.eval(n.a, env);
          return truth(a) ? yield* this.eval(n.b, env) : a;
        }
        case 'or': {
          const a = yield* this.eval(n.a, env);
          return truth(a) ? a : yield* this.eval(n.b, env);
        }
        case 'cond':
          return yield* this.eval(truth(yield* this.eval(n.c, env)) ? n.a : n.b, env);
        case 'cmp': {
          let a = yield* this.eval(n.a, env);
          for (const [op, e] of n.r) {
            const b = yield* this.eval(e, env);
            if (!compareOp(op, a, b, n.line)) return false;
            a = b;
          }
          return true;
        }
        case 'bin': {
          const a = yield* this.eval(n.a, env),
            b = yield* this.eval(n.b, env);
          return binop(n.op, a, b, n.line);
        }
      }
    }
    *assign(to, v, env) {
      if (to.k === 'name') this.put(to.v, v, env);
      else if (to.k === 'index') {
        const a = yield* this.eval(to.a, env);
        if (!Array.isArray(a)) fail(`${type(a)}の中身は書きかえられません`, to.line);
        a[this.at(a, yield* this.eval(to.i, env), to.line)] = v;
      } else {
        const a = arr(v, to.line);
        if (a.length !== to.v.length)
          fail(`左の変数は ${to.v.length} 個、右の値は ${a.length} 個で、数が合いません`, to.line);
        for (let i = 0; i < a.length; i++) yield* this.assign(to.v[i], a[i], env);
      }
    }
    // 戻り値：undefined（最後まで動いた）、'break'、'continue'、{ret: 値}
    *run(body, env) {
      for (const n of body) {
        this.line = n.line;
        yield;
        switch (n.k) {
          case 'expr': {
            const v = yield* this.eval(n.e, env);
            // かっこを忘れた「drone.land」は、何も起きないので知らせる
            if (n.e.k === 'attr' && v instanceof Native)
              fail(`${v.name} の後ろに ( ) が必要です`, n.line);
            break;
          }
          case 'set':
            yield* this.assign(n.to, yield* this.eval(n.v, env), env);
            break;
          case 'aug': {
            const a = yield* this.eval(n.to, env),
              b = yield* this.eval(n.v, env);
            yield* this.assign(n.to, binop(n.op, a, b, n.line), env);
            break;
          }
          case 'if': {
            const r = yield* this.run(truth(yield* this.eval(n.c, env)) ? n.a : n.b, env);
            if (r) return r;
            break;
          }
          case 'while':
            while (truth(yield* this.eval(n.c, env))) {
              const r = yield* this.run(n.a, env);
              if (r === 'break') break;
              if (r && r.ret !== undefined) return r;
              this.line = n.line;
              yield;
            }
            break;
          case 'for': {
            const it = yield* this.eval(n.c, env),
              a = it instanceof Range ? null : arr(it, n.line);
            for (let i = 0; i < (a ? a.length : it.n); i++) {
              yield* this.assign(n.to, a ? a[i] : it.a + i * it.s, env);
              const r = yield* this.run(n.a, env);
              if (r === 'break') break;
              if (r && r.ret !== undefined) return r;
              this.line = n.line;
              yield;
            }
            break;
          }
          case 'def': {
            const defs = [];
            for (const p of n.ps) defs.push(p.d ? yield* this.eval(p.d, env) : undefined);
            this.put(n.name, new Func(n, defs), env);
            break;
          }
          case 'import':
            this.put(n.as, MODULES[n.m], env);
            break;
          case 'from':
            for (const [a, b] of n.ns) this.put(b, MODULES[n.m][a], env);
            break;
          case 'return':
            return { ret: n.e ? yield* this.eval(n.e, env) : null };
          case 'break':
          case 'continue':
            return n.k;
        }
      }
    }
  }
  const SENSOR_NAMES = new Set(Object.keys(SENSOR));
  DS.Program = Program;

  // ---- 画面に出す一覧と見本 ----
  // [入れる文, 説明]
  DS.PROGRAM_HELP = [
    ['drone.takeoff(1.5)', '離陸して、高さ1.5mで止まる'],
    ['drone.land()', '今の場所に着陸する'],
    ['drone.forward(2)', '前へ2m。back・left・right も同じ'],
    ['drone.up(1)', '1m上がる。down で下がる'],
    ['drone.turn_right(90)', '右へ90度回る。turn_left は左'],
    ['drone.goto(3, 5, 2)', '離着陸地点から右へ3m、奥へ5m、高さ2mの場所へ飛ぶ'],
    ['drone.speed(3)', 'このあとの速さを秒速3mにする（0.2〜8）'],
    ['drone.hover(2)', '2秒間、その場で止まる'],
    [
      'drone.velocity(forward=1, turn=30)',
      '秒速1mで進みながら、1秒に30度右へ回り続ける。right・up も使える。time.sleep で続ける時間を決め、hover で止まる',
    ],
    [
      'print(drone.height)',
      '今の高さを出す。x（右）・y（奥）・heading（北が0度の向き）・battery（%）も読める',
    ],
    [
      'drone.motors(45, 45, 45, 45)',
      '左前・右前・左後ろ・右後ろのモーターの出力（0〜100%）を直接決める。水平を保つ制御は止まり、次の命令まで同じ出力が続く。hover や goto で自動に戻る',
    ],
    ['print(drone.output)', '4つのモーターの今の出力（%）を、左前・右前・左後ろ・右後ろの順に出す'],
    [
      'print(drone.roll, drone.pitch)',
      '傾きの角度。右が下がると roll、機首が上がると pitch が正。傾く速さは roll_rate・pitch_rate、回る速さは turn_rate（度/秒）、上がる速さは climb（m/秒）',
    ],
  ];
  // ---- 命令の動きを、モーターの命令だけで Python に書いたもの ----
  // どれもそのまま実行できる。アプリの中の命令が、この Python を呼んでいるわけではない
  const BALANCE = `import time

def clamp(v, lo, hi):
    return max(lo, min(hi, v))

# 1回分（0.02秒）の計算。4つのモーターは全部回したまま、強さに差を付ける
def step(height, roll_goal=0, pitch_goal=0, turn_goal=0):
    global power
    up = (height - drone.height) - drone.climb
    power = power + up * 0.3
    base = power + up * 10              # 4つ全部：上がる・下がる

    roll = (roll_goal - drone.roll) * 0.05 - drone.roll_rate * 0.02
    pitch = (pitch_goal - drone.pitch) * 0.05 - drone.pitch_rate * 0.02
    turn = (turn_goal - drone.turn_rate) * 0.1

    drone.motors(
        base + roll + pitch - turn,     # 左前
        base - roll + pitch + turn,     # 右前
        base + roll - pitch + turn,     # 左後ろ
        base - roll - pitch - turn,     # 右後ろ
    )
    time.sleep(0.02)
`;
  const motorProgram = (start, body) => `${BALANCE}
drone.takeoff(${start})
# 浮いているときの4つの平均を、基準の力にする
power = sum(drone.output) / 4

${body}
# 自動の制御に戻して着陸する
drone.land()
`;
  const MOTOR_PY = {
    takeoff: {
      how: '4つを同じだけ強くすると上がります。目標の高さに近づいたら弱めて、つり合わせます。',
      code: `${BALANCE}
# 0%から始めて、少しずつ強くする
power = 0
while drone.height < 0.02:
    power = power + 1
    drone.motors(power, power, power, power)
    time.sleep(0.02)

# 浮いたら、高さ1.5mでつり合わせる
for i in range(250):
    step(1.5)

drone.land()
`,
    },
    land: {
      how: '4つを同じだけ少し弱くすると下がります。接地したら4つを0%にします。',
      code: motorProgram(
        1.5,
        `# 目標の高さを、接地するまで少しずつ下げる
height = 1.5
while drone.height > 0.03 and height > -1:
    height = height - 0.008
    step(height)

drone.motors(0, 0, 0, 0)
`,
      ),
    },
    forward: {
      how: '前へ：後ろの2つを強く、前の2つを弱くして機首を下げます。止まるときは逆にします。後ろへは前を強く、右へは左を強く、左へは右を強くします。',
      code: motorProgram(
        2,
        `goal = drone.y + 3            # 3m前（機首が北を向いているとき）
before = drone.y
for i in range(300):
    speed = (drone.y - before) / 0.02
    before = drone.y
    # 遠ければ機首を下げ、速すぎれば起こす
    pitch = clamp(-(goal - drone.y) * 4 + speed * 6, -10, 10)
    step(2, pitch_goal=pitch)
`,
      ),
    },
    up: {
      how: '上へ：4つを同じだけ強くします。下へは4つを同じだけ弱くします。',
      code: motorProgram(
        1.5,
        `# 高さ2.5mを目標にする（1m上がる）
for i in range(200):
    step(2.5)
`,
      ),
    },
    turn_right: {
      how: '右回り：右前と左後ろを強く、左前と右後ろを弱くします。左回りは逆です。プロペラの回る向きが斜めどうしで同じなので、差を付けると機体が回ります。4つの合計は同じなので、高さは変わりません。',
      code: motorProgram(
        1.5,
        `goal = (drone.heading + 90) % 360      # 右へ90度
for i in range(250):
    # 残りの角度（-180〜180度）
    rest = (goal - drone.heading + 180) % 360 - 180
    step(1.5, turn_goal=clamp(rest * 1.5, -60, 60))
`,
      ),
    },
    hover: {
      how: '4つをほぼ同じ強さにして、傾いたら下がった側を少し強くします。これを1秒に何回もくり返します。',
      code: motorProgram(
        1.5,
        `# 2秒間、同じ場所の高さで浮く
for i in range(100):
    step(1.5)
`,
      ),
    },
  };
  DS.motorPython = (help) => MOTOR_PY[(help.match(/drone\.(\w+)/) || [])[1]] || null;

  // ---- 命令の中身 ----
  // 表示するコードは、実行している関数そのものを文字にしたもの。書き写しではないので、ずれない
  const source = (f) => {
    const lines = String(f).split('\n'),
      cut = lines.length > 1 ? lines.at(-1).match(/^ */)[0].length : 0;
    return lines.map((l, i) => (i ? l.slice(cut) : l)).join('\n');
  };
  DS.programCode = (help) => {
    const P = Program.prototype,
      S = DS.Sim.prototype,
      names = [...help.matchAll(/drone\.(\w+)/g)].map((m) => m[1]),
      name = names[0],
      part = (title, note, f) => ({ title, note, code: typeof f === 'string' ? f : source(f) }),
      entry = (n = name) => part(`drone.${n}`, '命令を呼ぶと、最初にここが動きます。', DRONE[n].f),
      helper = (title, f, list) =>
        part(
          title,
          '似た命令をまとめて作る関数です。',
          `const ${title} = ${source(f).replace(/\n/g, '\n  ')};\n\n${list}`,
        ),
      go = () => part('go', '新しい目標（場所と速さ）を決めます。', P.go),
      arrive = () => part('arrive', '目標に着いて止まるまで、次の行へ進みません。', P.arrive),
      hold = () => [
        part('hold', 'velocity や motors で飛んでいたら、止まる目標に切りかえます。', P.hold),
        part('here', '今の速さから、止まれる場所を目標にします。', P.here),
      ],
      sticks = () =>
        part('sticks', '1秒に500回、今の目標に向かうスティックの位置を求めます。', P.sticks),
      coach = () =>
        part(
          'coach',
          '自動操縦。目標と今の位置の差から、スティックの倒し方を計算します。',
          DS.coach,
        ),
      control = () =>
        part('control', '機体の制御。スティックから、必要な推力と回り方を計算します。', S.control),
      step = () =>
        part('step', '物理演算。4つのモーターの出力から、機体の動きを計算します。', S.step),
      fly = () => [sticks(), coach(), control(), step()];
    if (has(SENSOR, name))
      return [
        ...names.map((n) => part(`drone.${n}`, '読んだときに、この式で計算します。', SENSOR[n])),
        ...(name === 'height'
          ? [
              part(
                'alt',
                '離陸した場所からの高さです。',
                Object.getOwnPropertyDescriptor(P, 'alt').get,
              ),
            ]
          : []),
        step(),
      ];
    const chain = {
      takeoff: () => [
        entry(),
        part('takeoff', 'モーターを始動して、真上の目標を決めます。', P.takeoff),
        arrive(),
        ...fly(),
      ],
      land: () => [
        entry(),
        part('land', '目標に着陸の印を付けて、接地したらモーターを止めます。', P.land),
        ...hold(),
        ...fly(),
      ],
      forward: () => [
        helper(
          'move',
          move,
          "forward: move('forward', 1, 0),\nback: move('back', -1, 0),\nright: move('right', 0, 1),\nleft: move('left', 0, -1),",
        ),
        part('dir', '機首の向きから、前と右が地図のどちらかを求めます。', P.dir),
        go(),
        arrive(),
        ...fly(),
      ],
      up: () => [
        helper('climb', climb, "up: climb('up', 1),\ndown: climb('down', -1),"),
        go(),
        arrive(),
        ...fly(),
      ],
      turn_right: () => [
        helper(
          'turn',
          turn,
          "turn_right: turn('turn_right', 1),\nturn_left: turn('turn_left', -1),",
        ),
        part('turn', '目標の向きを少しずつ回し、向き終わるまで待ちます。', P.turn),
        arrive(),
        ...fly(),
      ],
      goto: () => [entry(), go(), arrive(), ...fly()],
      speed: () => [
        entry(),
        part(
          'checkSpeed',
          '使える速さかを確かめます。次の移動からこの速さになります。',
          P.checkSpeed,
        ),
        go(),
      ],
      hover: () => [
        entry(),
        ...hold(),
        part('wait', '決めた秒数がたつまで、次の行へ進みません。', P.wait),
        ...fly(),
      ],
      velocity: () => [entry(), ...fly()],
      motors: () => [
        entry(),
        part('motors', '4つの出力を機体に直接渡します。自動の制御は使いません。', P.motors),
        step(),
      ],
    };
    return has(chain, name) ? chain[name]() : [];
  };

  // group は選ぶときの見出し。1つ目が、はじめて開いたときに入っている
  DS.PROGRAM_SAMPLES = [
    {
      group: 'はじめの一歩',
      name: '離陸して着陸する',
      src: `# 離陸して、3秒止まってから着陸する
drone.takeoff(1.5)
drone.hover(3)
drone.land()
`,
    },
    {
      group: 'はじめの一歩',
      name: '前へ進んで戻る',
      src: `# 前へ5m進み、向きを変えずに後ろへ戻る。数字を変えて試す
drone.takeoff(1.5)
drone.forward(5)
drone.hover(1)
drone.back(5)
drone.land()
`,
    },
    {
      group: 'はじめの一歩',
      name: '四角に飛ぶ',
      src: `# 一辺4mの四角を描いて戻る
drone.takeoff(1.5)

for i in range(4):
    drone.forward(4)
    drone.turn_right(90)

drone.land()
`,
    },
    {
      group: '形を描く',
      name: '星を描く',
      src: `# 144度ずつ回ると、5つの角がある星になる
drone.takeoff(2)
drone.speed(3)

for i in range(5):
    drone.forward(7)
    drone.turn_right(144)

drone.land()
`,
    },
    {
      group: '形を描く',
      name: '8の字を描く',
      src: `# 進みながら回ると円になる。右回りと左回りをつなげて8の字にする
import time

speed = 2      # 進む速さ（秒速m）
turn = 40      # 1秒に回る角度

drone.takeoff(2)

for way in [1, -1]:
    drone.velocity(forward=speed, turn=turn * way)
    time.sleep(360 / turn)

drone.hover(1)
drone.goto(0, 0)
drone.land()
`,
    },
    {
      group: '形を描く',
      name: 'らせんで上がる',
      src: `# 回りながら進むと円になる。上昇も足すと、らせんになる
import time

drone.takeoff(1)

while drone.height < 5:
    drone.velocity(forward=1.5, up=0.3, turn=40)
    time.sleep(0.1)

drone.hover(2)
drone.goto(0, 0)
drone.land()
`,
    },
    {
      group: 'くり返しと条件',
      name: '階段のように上がる',
      src: `# 進む・上がるを3回くり返し、来た道を下りて戻る
drone.takeoff(1)

for i in range(3):
    drone.forward(2)
    drone.up(1)
    print(i + 1, "段目 高さ", round(drone.height, 1))

for i in range(3):
    drone.down(1)
    drone.back(2)

drone.land()
`,
    },
    {
      group: 'くり返しと条件',
      name: 'だんだん大きくなる四角',
      src: `# 変数 size を増やしながら、角を曲がり続ける
drone.takeoff(2)
drone.speed(3)
size = 1

while size <= 7:
    drone.forward(size)
    drone.turn_right(90)
    size += 1

drone.goto(0, 0)
drone.land()
`,
    },
    {
      group: 'くり返しと条件',
      name: '決めた場所を順番に回る',
      src: `# (右へ何m, 奥へ何m, 高さ) を順番に回る
points = [(4, 4, 2), (-4, 8, 3), (0, 12, 1.5), (0, 0, 2)]

drone.takeoff(2)
drone.speed(3)

for x, y, h in points:
    drone.goto(x, y, h)
    print(f"着いた場所 {drone.x:.1f}, {drone.y:.1f} 高さ {drone.height:.1f}")

drone.land()
`,
    },
    {
      group: 'くり返しと条件',
      name: '自分で命令を作る',
      src: `# def で、ジグザグに進む命令を作る
def zigzag(width, count):
    for i in range(count):
        if i % 2 == 0:
            drone.right(width)
        else:
            drone.left(width)
        drone.forward(1)

drone.takeoff()
zigzag(3, 4)
print("電池の残り", round(drone.battery), "%")
drone.goto(0, 0, speed=4)
drone.land()
`,
    },
    {
      group: 'くり返しと条件',
      name: '電池を見て帰る',
      src: `# 往復しながら電池を見張り、3%使ったら帰る
start = drone.battery
count = 0

drone.takeoff(2)
drone.speed(4)

while start - drone.battery < 3 and count < 10:
    drone.goto(0, 10)
    drone.goto(0, 0)
    count += 1
    print(count, "往復 電池", round(drone.battery, 1), "%")

drone.land()
`,
    },
    {
      group: '自分で考えて飛ぶ',
      name: '地面をくまなく見て回る',
      src: `# 畑の撮影や測量のように、すき間なく往復する
width = 12     # 横の長さ
depth = 8      # 奥行き
step = 2       # 列の間隔

drone.takeoff(4)
drone.speed(4)
side = -1

for y in range(2, 2 + depth + 1, step):
    drone.goto(side * width / 2, y)
    side = -side
    drone.goto(side * width / 2, y)
    print("奥へ", y, "m の列が終わった")

drone.goto(0, 0)
drone.land()
`,
    },
    {
      group: '自分で考えて飛ぶ',
      name: 'ずれを見て自分で近づく',
      src: `# goto を使わず、目標とのずれから速さを決めて近づく（比例制御）
# 自動操縦の基本の考え方。gain を変えると動きが変わる
import time
import math

goal_x = 5
goal_y = 8
gain = 0.8

drone.takeoff(2)
distance = 99

while distance > 0.3:
    dx = goal_x - drone.x
    dy = goal_y - drone.y
    distance = math.hypot(dx, dy)
    # 遠いときに速くなりすぎないよう、3m/s までにする
    k = min(gain, 3 / max(distance, 0.01))
    # 機首が北を向いているので、前が奥(y)、右が右(x)
    drone.velocity(forward=dy * k, right=dx * k)
    time.sleep(0.1)

drone.hover(1)
print(f"目標とのずれ {distance:.2f} m")
drone.goto(0, 0)
drone.land()
`,
    },
    {
      group: '自分で考えて飛ぶ',
      name: '建物を見ながら一周する',
      src: `# 廃ビルの方を向いたまま、まわりを一周する（点検の撮り方）
import time
import math

cx = -34       # ビルの中心（右へ何m）
cy = 16        # ビルの中心（奥へ何m）
radius = 10
speed = 2

drone.takeoff(4)
drone.goto(cx, cy - radius, speed=5)
turned = 0

while turned < 360:
    dx = cx - drone.x
    dy = cy - drone.y
    distance = math.hypot(dx, dy)
    look = math.degrees(math.atan2(dx, dy))
    # 機首のずれを、-180〜180度に直す
    error = (look - drone.heading + 180) % 360 - 180
    step = math.degrees(speed / distance)
    turn = max(-60, min(60, error * 2 - step))
    drone.velocity(forward=distance - radius, right=speed, turn=turn)
    time.sleep(0.1)
    turned += step * 0.1

drone.hover(1)
drone.goto(0, 0, speed=5)
drone.land()
`,
    },
    {
      group: '自分で考えて飛ぶ',
      name: 'レースのゲートをくぐる',
      src: `# 7つのゲートを順番にくぐる。(右, 奥, 高さ, くぐる向き)
import math

gates = [
    (26, 8, 1.6, 0),
    (33, 27, 1.6, 55),
    (51, 33, 3.0, 105),
    (65, 19, 1.6, 170),
    (61, -1, 1.6, 215),
    (46, -9, 2.6, 272),
    (31, -6, 1.6, 300),
]

def face(deg):
    # 近いほうへ回って、機首を deg の向き（北が0）に合わせる
    drone.turn_right((deg - drone.heading + 180) % 360 - 180)

drone.takeoff(1.6)
drone.speed(5)

for x, y, h, deg in gates:
    # ゲートの3m手前と3m先を求めて、まっすぐ通りぬける
    dx = 3 * math.sin(math.radians(deg))
    dy = 3 * math.cos(math.radians(deg))
    drone.goto(x - dx, y - dy, h)
    face(deg)
    drone.goto(x + dx, y + dy, h, speed=3)
    print(f"くぐった {x}, {y}")

drone.goto(drone.x, drone.y, 6)
drone.goto(0, 0, speed=6)
drone.land()
`,
    },
    {
      group: 'モーターを直接動かす',
      name: '4つの出力で水平を保つ',
      src: `# 自動の制御を使わず、4つのモーターの出力を自分で決めて浮く
# 傾いたら反対側を強くする。これを1秒に50回くり返す
import time

goal = 2       # 保つ高さ（m）
tilt = 0       # 3 にすると、右に傾いて右へ動く

drone.takeoff(goal)
# 浮いているときの4つの平均を、基準の力にする
power = sum(drone.output) / 4

for i in range(300):
    # 高さ：低ければ足し、上がりすぎていれば引く
    up = (goal - drone.height) - drone.climb
    power += up * 0.3
    base = power + up * 10

    # 傾き：ずれの大きさと、傾く速さの両方を打ち消す
    roll = (tilt - drone.roll) * 0.05 - drone.roll_rate * 0.02
    pitch = -drone.pitch * 0.05 - drone.pitch_rate * 0.02
    turn = -drone.turn_rate * 0.1

    left_front = base + roll + pitch - turn
    right_front = base - roll + pitch + turn
    left_back = base + roll - pitch + turn
    right_back = base - roll - pitch - turn
    drone.motors(left_front, right_front, left_back, right_back)
    time.sleep(0.02)

print("4つの出力", drone.output)
print(f"傾き {drone.roll:.1f}度 高さ {drone.height:.1f}m")

# hover を呼ぶと、自動の制御に戻る
drone.hover(1)
drone.goto(0, 0)
drone.land()
`,
    },
  ];
})(typeof globalThis !== 'undefined' ? globalThis : window);
