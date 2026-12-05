// 숫자카드 로그라이크 — 수식 계산 엔진 (UI와 무관한 순수 함수만 둔다)

export const OPS = ['+', '-', '×', '÷', '^', '√'];

export const EFFECTS = {
  fixed:    { name: '고정',        desc: '이 카드가 있는 칸에는 상대가 자유배치 카드를 놓을 수 없다.' },
  freeSum:  { name: '자유배치(합)', desc: '양쪽의 기호 없는 칸에 놓을 수 있다. 숫자 위에 놓으면 두 값을 더하고 그 칸의 효과를 덮어쓴다.' },
  freeDiff: { name: '자유배치(차)', desc: '양쪽의 기호 없는 칸에 놓을 수 있다. 숫자 위에 놓으면 (이 카드 − 기존 값)이 되고 그 칸의 효과를 덮어쓴다.' },
  erode:    { name: '자유배치(침식)', desc: '숫자 위에 놓으면 그 칸의 효과를 덮어쓴다. 이후 놓은 사람의 상대가 카드를 놓을 때마다 그 칸 숫자가 1 줄어든다.' },
  invert:   { name: '자유배치(반전)', desc: '숫자 위에 놓으면 그 칸의 효과를 덮어쓰고, 그 칸 숫자의 부호를 뒤집는다.' },
  mirror:   { name: '자유배치(거울)', desc: '숫자 위에 놓으면 그 칸의 효과를 덮어쓰고, 그 칸 양옆 칸의 카드를 서로 맞바꾼다.' },
  seal:     { name: '자유배치(봉인)', desc: '숫자 위에 놓으면 그 칸의 효과를 덮어쓴다. 상대의 다음 차례 동안 그 칸 양옆 칸에는 카드를 놓을 수 없다.' },
  pos:      { name: '양수지향',    desc: '계산할 때 이 카드에 절댓값을 씌운다.' },
  neg:      { name: '음수지향',    desc: '계산할 때 이 카드를 −|값|으로 바꾼다.' },
  thrifty:  { name: '알뜰살뜰',    desc: '이 카드가 낀 나눗셈에 나머지가 생기면, 나머지의 정수 부분을 최종값에 더한다.' },
  spendy:   { name: '흥청망청',    desc: '이 카드가 낀 나눗셈에 나머지가 생기면, 나머지의 정수 부분을 최종값에서 뺀다.' },
};

// 자유배치 카드: 빈칸에 놓으면 평범한 숫자, 숫자 위에 놓아야 효과가 발동한다
export const FREE = new Set(['freeSum', 'freeDiff', 'erode', 'invert', 'mirror', 'seal']);
export const EFFECT_ONLY = new Set(['erode', 'invert', 'mirror', 'seal']); // 숫자는 그대로, 효과만 덮어씀
export const isFree = c => FREE.has(c.effect);
export const overlayMode = c => (c.effect === 'freeSum' ? 'sum' : c.effect === 'freeDiff' ? 'diff' : 'effect');

// 칸에서 실제로 발동 중인 효과: 맨 위 카드의 효과만. 빈칸에 놓인 자유배치 카드는 효과 없음
export function activeEffect(cell) {
  if (!cell || cell.kind !== 'num' || !cell.cards.length) return null;
  const top = cell.cards[cell.cards.length - 1];
  if (top.mode === 'base' && isFree(top.card)) return null;
  return top.card.effect || null;
}

export function round2(x) {
  const s = Math.sign(x);
  return (s * Math.round(Math.abs(x) * 100 + 1e-7)) / 100 || 0;
}

// 무한대×0, 무한대−무한대 같은 부정형(NaN)은 0으로 본다. 무한대(발산)는 그대로 둔다
const clamp = x => (Number.isNaN(x) ? 0 : x);

export function opLabel(op) {
  return op === '-' ? '−' : op;
}

export function fmtNum(v) {
  if (!Number.isFinite(v)) return v > 0 ? '∞' : '(−∞)';
  const r = round2(v);
  let s = Number.isInteger(r) ? String(Math.abs(r)) : Math.abs(r).toFixed(2).replace(/0+$/, '');
  return r < 0 ? `(−${s})` : s;
}

// 카드 한 장의 계산용 값 (양수지향/음수지향 적용)
export function cardValue(card) {
  if (card.effect === 'pos') return Math.abs(card.value);
  if (card.effect === 'neg') return -Math.abs(card.value);
  return card.value;
}

// 숫자 칸의 값: 처음 놓인 카드 + 자유배치(합/차)로 덧놓인 카드들
export function cellValue(cell) {
  const n = cell.cards.length;
  let v = 0;
  cell.cards.forEach(({ card, mode }, k) => {
    const top = k === n - 1;
    if (mode === 'base') v = top ? cardValue(card) : card.value; // 깔린 카드의 효과는 꺼진다
    else if (mode === 'sum') v = v + card.value;
    else if (mode === 'diff') v = card.value - v; // 자유배치(차) 카드 − 기존 값
    // mode 'effect': 숫자는 그대로
  });
  v += cell.adj || 0; // 침식으로 줄어든 값
  if (activeEffect(cell) === 'invert') v = -v;
  return v;
}

// 숫자 이어붙이기: 뒤 숫자가 음수면 빼고, 아니면 자릿수를 붙인다
export function concat(a, b) {
  if (b < 0) return a + b;
  const d = String(Math.trunc(Math.abs(b))).length; // 소수(평등주의자)는 정수부 자릿수만큼 민다
  return a < 0 || Object.is(a, -0) ? a * 10 ** d - b : a * 10 ** d + b;
}

// 칸 배열(+괄호 위치) → 계산 재료. 괄호는 칸이 아니라 칸 사이(틈)에 놓인다.
// brackets = { open, close }: 틈 번호(0 = 첫 칸 앞, n = 마지막 칸 뒤), open < close
function rawItems(cells, brackets) {
  const raw = [];
  const gap = k => {
    if (!brackets) return;
    if (brackets.close === k) raw.push({ t: 'paren', p: ')' });
    if (brackets.open === k) raw.push({ t: 'paren', p: '(' });
  };
  cells.forEach((cell, k) => {
    gap(k);
    if (!cell || cell.kind === 'empty') return; // 빈칸은 지운다
    if (cell.kind === 'op') raw.push({ t: 'op', op: cell.op });
    else {
      const e = activeEffect(cell);
      raw.push({ t: 'num', v: cellValue(cell), fx: e === 'thrifty' || e === 'spendy' ? [e] : [] });
    }
  });
  gap(cells.length);
  return raw;
}

// 한 단계(괄호 한 겹) 안에서: 숫자 이어붙이기 → 0 강제 삽입. disp는 화면 표시용 조각
function normalize(level) {
  const merged = [];
  for (const tk of level) {
    const last = merged[merged.length - 1];
    if (tk.t === 'num' && last && last.t === 'num') {
      last.v = concat(last.v, tk.v);
      last.fx = [...last.fx, ...tk.fx];
      last.disp = [...last.disp, ...tk.disp];
    } else merged.push({ ...tk });
  }
  // ^ 바로 뒤에 − 와 숫자가 오면 0을 넣지 않고 음의 지수로 본다: 2 ^ − 3 = 2^(−3)
  for (let k = 0; k + 2 < merged.length; k++) {
    const [a, b, c] = [merged[k], merged[k + 1], merged[k + 2]];
    if (a.t === 'op' && a.op === '^' && b.t === 'op' && b.op === '-' && c.t === 'num') {
      merged.splice(k + 1, 2, { ...c, v: -c.v, disp: [{ t: 'op', op: '-', sign: true }, ...c.disp] });
    }
  }
  const tokens = [];
  let zeroInserted = 0; // 0을 넣은 횟수
  const zero = () => ({ t: 'num', v: 0, fx: [], disp: [{ t: 'num', v: 0, inserted: true }] });
  for (const tk of merged) {
    const prev = tokens[tokens.length - 1];
    // 루트는 앞에 기호가 있어도(또는 맨 앞이어도) 0을 넣지 않는다
    if (tk.t === 'op' && tk.op !== '√' && (!prev || prev.t === 'op')) { tokens.push(zero()); zeroInserted++; }
    tokens.push(tk);
  }
  if (tokens.length && tokens[tokens.length - 1].t === 'op') { tokens.push(zero()); zeroInserted++; }
  return { tokens, zeroInserted };
}

// 괄호 안부터 계산한다. 괄호 묶음의 결과는 숫자 하나처럼 취급(옆 숫자와 붙으면 이어붙이기)
function evalSeq(raw, meta) {
  const level = [];
  for (let i = 0; i < raw.length; i++) {
    const it = raw[i];
    if (it.t === 'paren' && it.p === '(') {
      let depth = 1, j = i + 1;
      for (; j < raw.length && depth; j++) depth += raw[j].t === 'paren' ? (raw[j].p === '(' ? 1 : -1) : 0;
      const sub = evalSeq(raw.slice(i + 1, j - 1), meta);
      i = j - 1;
      if (sub.empty) continue; // 빈 괄호는 없는 것으로
      level.push({ t: 'num', v: sub.v, fx: [], disp: [{ t: 'paren', p: '(' }, ...sub.disp, { t: 'paren', p: ')' }] });
    } else if (it.t !== 'paren') {
      level.push({ ...it, fx: it.fx || [], disp: [it.t === 'op' ? { t: 'op', op: it.op } : { t: 'num', v: it.v }] });
    }
  }
  const { tokens, zeroInserted } = normalize(level);
  meta.zeroCount += zeroInserted;
  if (!tokens.length) return { empty: true, v: 0, disp: [] };
  return { v: parse(tokens, meta).v, disp: tokens.flatMap(t => t.disp) };
}

// n제곱근. 짝수 제곱근 안의 음수는 허수 → 실수부 0으로 본다
export function root(n, x) {
  if (n === 0) return 0;
  if (x < 0) {
    if (Number.isInteger(n) && Math.abs(n) % 2 === 1) return -Math.pow(-x, 1 / n);
    return 0;
  }
  if (x === 0 && n < 0) return 0;
  return Math.pow(x, 1 / n);
}

export function power(a, b) {
  const r = Math.pow(a, b);
  return Number.isNaN(r) ? 0 : clamp(r);
}

const orFx = (a, b) => [...a, ...b]; // 효과는 왼쪽→오른쪽 순서로 쌓는다

// 우선순위: √ > ^ (오른쪽부터) > ×÷ (왼쪽부터) > +− (왼쪽부터)
const newMeta = () => ({ negPower: false, imagRoots: 0, adj: 0, remainders: [], divByZero: false, zeroCount: 0 });

function parse(tokens, meta = newMeta()) {
  let i = 0;
  const peek = () => tokens[i];
  // 허수를 만드는 루트(짝수 제곱근 안의 음수)를 센다 — 헤론 보스용
  const countImag = (n, x) => {
    if (x < 0 && n !== 0 && !(Number.isInteger(n) && Math.abs(n) % 2 === 1)) meta.imagRoots++;
    return root(n, x);
  };
  const isOp = (o) => peek() && peek().t === 'op' && peek().op === o;

  function unary() {
    const tk = tokens[i++];
    if (tk.t === 'op' && tk.op === '√') {
      const r = unary();
      return { v: countImag(2, r.v), fx: r.fx };
    }
    let node = { v: tk.v, fx: tk.fx || [] };
    if (isOp('√')) { // 숫자 뒤 루트: 그 숫자를 지수로 하는 거듭제곱근
      i++;
      const r = unary();
      node = { v: countImag(node.v, r.v), fx: orFx(node.fx, r.fx) };
    }
    return node;
  }

  function pow() {
    const base = unary();
    if (isOp('^')) {
      i++;
      const e = pow();
      if (base.v < 0 || e.v < 0) meta.negPower = true;
      return { v: power(base.v, e.v), fx: orFx(base.fx, e.fx) };
    }
    return base;
  }

  function term() {
    const first = pow();
    let acc = first.v;
    let lastFx = first.fx;
    while (isOp('×') || isOp('÷')) {
      const op = tokens[i++].op;
      if (op === '×') {
        const r = pow();
        acc = clamp(acc * r.v);
        lastFx = r.fx;
        continue;
      }
      // 연속 나눗셈 묶음: 다 나눈 뒤 마지막 나머지에만 알뜰살뜰/흥청망청 적용
      let fx = [...lastFx];
      let prev, divisor, zero = false, cur = acc;
      for (;;) {
        const r = pow();
        fx = orFx(fx, r.fx);
        prev = cur;
        divisor = r.v;
        if (divisor === 0) { zero = true; cur = cur < 0 ? -Infinity : Infinity; } else cur = clamp(cur / divisor);
        lastFx = r.fx;
        if (!isOp('÷')) break;
        i++;
      }
      if (zero) meta.divByZero = true;
      // 나눗셈은 소수까지 그대로 하고, 나머지 확인용 나눗셈을 한 번 더 한다
      if (!zero && Number.isFinite(prev) && fx.length) {
        const ratio = prev / divisor;
        const q = Math.trunc(ratio + Math.sign(ratio) * 1e-9);
        const rem = prev - divisor * q;
        if (Math.abs(rem) > 1e-9) {
          const ri = Math.trunc(rem + Math.sign(rem) * 1e-9);
          const fired = [];
          for (const e of fx) { meta.adj += e === 'thrifty' ? ri : -ri; fired.push(e); }
          meta.remainders.push({ dividend: prev, divisor, rem, ri, fired });
        }
      }
      acc = clamp(cur);
    }
    return acc;
  }

  function expr() {
    let acc = term();
    while (isOp('+') || isOp('-')) {
      const op = tokens[i++].op;
      const r = term();
      acc = clamp(op === '+' ? acc + r : acc - r);
    }
    return acc;
  }

  const v = expr();
  return { v, meta };
}

export function evaluate(cells, brackets = null) {
  const meta = newMeta();
  const res = evalSeq(rawItems(cells, brackets), meta);
  const total = clamp(res.v + meta.adj);
  const value = Number.isFinite(total) ? round2(total) : total;
  return { value, diverged: !Number.isFinite(value), tokens: res.disp, zeroInserted: meta.zeroCount > 0, zeroCount: meta.zeroCount, negPower: meta.negPower, imagRoots: meta.imagRoots, adj: meta.adj, remainders: meta.remainders, divByZero: meta.divByZero };
}

export function evaluateTarget(a, op, b) {
  const tokens = [{ t: 'num', v: a }, { t: 'op', op }, { t: 'num', v: b }];
  const v = clamp(parse(tokens).v);
  return Number.isFinite(v) ? round2(v) : 0; // 목표 숫자는 발산하지 않는다(0으로 처리)
}

// 목표 숫자의 원래 값(발산하면 ∞). 단말 오류 판정용
export function targetRaw(a, op, b) {
  return clamp(parse([{ t: 'num', v: a }, { t: 'op', op }, { t: 'num', v: b }]).v);
}

// 데미지 = |내 숫자 − 목표 숫자|의 소수점 버림
export function damageOf(mine, target) {
  if (!Number.isFinite(mine)) return Infinity;
  return Math.abs(Math.trunc(round2(mine - target)));
}

export function tokensToString(tokens) {
  return tokens.map(t => (t.t === 'paren' ? t.p : t.t === 'op' ? opLabel(t.op) : t.inserted ? '[0]' : fmtNum(t.v))).join(' ');
}
