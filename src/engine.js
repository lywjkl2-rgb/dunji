// 숫자카드 로그라이크 — 수식 계산 엔진 (UI와 무관한 순수 함수만 둔다)

export const OPS = ['+', '-', '×', '÷', '^', '√'];
export const LIMIT = 1e9; // 너무 큰 수는 ±10억에서 자른다

export const EFFECTS = {
  fixed:    { name: '고정',        desc: '이 카드가 있는 칸에는 상대가 자유배치 카드를 놓을 수 없다.' },
  freeSum:  { name: '자유배치(합)', desc: '양쪽 수식칸 어디든 놓을 수 있다. 숫자가 있는 칸이면 두 값을 더한다.' },
  freeDiff: { name: '자유배치(차)', desc: '양쪽 수식칸 어디든 놓을 수 있다. 숫자가 있는 칸이면 (이 카드 − 기존 값)이 된다.' },
  pos:      { name: '양수지향',    desc: '계산할 때 이 카드에 절댓값을 씌운다.' },
  neg:      { name: '음수지향',    desc: '계산할 때 이 카드를 −|값|으로 바꾼다.' },
  thrifty:  { name: '알뜰살뜰',    desc: '이 카드가 낀 나눗셈에 나머지가 생기면 몫만 남기고, 나머지의 정수 부분을 최종값에 더한다.' },
  spendy:   { name: '흥청망청',    desc: '이 카드가 낀 나눗셈에 나머지가 생기면 몫만 남기고, 나머지의 정수 부분을 최종값에서 뺀다.' },
};

export const isFree = c => c.effect === 'freeSum' || c.effect === 'freeDiff';

export function round2(x) {
  const s = Math.sign(x);
  return (s * Math.round(Math.abs(x) * 100 + 1e-7)) / 100 || 0;
}

const clamp = x => (Number.isFinite(x) ? Math.max(-LIMIT, Math.min(LIMIT, x)) : Number.isNaN(x) ? 0 : Math.sign(x) * LIMIT);

export function opLabel(op) {
  return op === '-' ? '−' : op;
}

export function fmtNum(v) {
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
  let v = null;
  for (const { card, mode } of cell.cards) {
    const c = cardValue(card);
    if (v === null) v = c;
    else if (mode === 'sum') v = v + c;
    else v = c - v; // diff: 자유배치(차) 카드 − 기존 값
  }
  return v ?? 0;
}

// 숫자 이어붙이기: 뒤 숫자가 음수면 빼고, 아니면 자릿수를 붙인다
export function concat(a, b) {
  if (b < 0) return a + b;
  const d = String(Math.abs(b)).length;
  return a < 0 || Object.is(a, -0) ? a * 10 ** d - b : a * 10 ** d + b;
}

// 칸 배열 → 계산용 토큰 (빈칸 제거, 숫자 병합, 0 강제 삽입)
export function buildTokens(cells) {
  const raw = [];
  for (const cell of cells) {
    if (!cell || cell.kind === 'empty') continue;
    if (cell.kind === 'op') raw.push({ t: 'op', op: cell.op });
    else {
      const fx = new Set(cell.cards.map(x => x.card.effect));
      raw.push({ t: 'num', v: cellValue(cell), thrifty: fx.has('thrifty'), spendy: fx.has('spendy') });
    }
  }
  const merged = [];
  for (const tk of raw) {
    const last = merged[merged.length - 1];
    if (tk.t === 'num' && last && last.t === 'num') {
      last.v = concat(last.v, tk.v);
      last.thrifty ||= tk.thrifty;
      last.spendy ||= tk.spendy;
    } else merged.push({ ...tk });
  }
  const tokens = [];
  let zeroInserted = false;
  for (const tk of merged) {
    const prev = tokens[tokens.length - 1];
    // 루트는 앞에 기호가 있어도(또는 맨 앞이어도) 0을 넣지 않는다
    if (tk.t === 'op' && tk.op !== '√' && (!prev || prev.t === 'op')) {
      tokens.push({ t: 'num', v: 0, inserted: true });
      zeroInserted = true;
    }
    tokens.push(tk);
  }
  if (tokens.length && tokens[tokens.length - 1].t === 'op') {
    tokens.push({ t: 'num', v: 0, inserted: true });
    zeroInserted = true;
  }
  return { tokens, zeroInserted };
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
  if (a === 0 && b < 0) return 0; // 0으로 나누기와 같은 경우
  const r = Math.pow(a, b);
  return Number.isNaN(r) ? 0 : clamp(r);
}

const orFx = (a, b) => ({ thrifty: a.thrifty || b.thrifty, spendy: a.spendy || b.spendy });

// 우선순위: √ > ^ (오른쪽부터) > ×÷ (왼쪽부터) > +− (왼쪽부터)
function parse(tokens) {
  let i = 0;
  const meta = { negPower: false, adj: 0, remainders: [], divByZero: false };
  const peek = () => tokens[i];
  const isOp = (o) => peek() && peek().t === 'op' && peek().op === o;

  function unary() {
    const tk = tokens[i++];
    if (tk.t === 'op' && tk.op === '√') {
      const r = unary();
      return { v: root(2, r.v), fx: r.fx };
    }
    let node = { v: tk.v, fx: { thrifty: !!tk.thrifty, spendy: !!tk.spendy } };
    if (isOp('√')) { // 숫자 뒤 루트: 그 숫자를 지수로 하는 거듭제곱근
      i++;
      const r = unary();
      node = { v: root(node.v, r.v), fx: orFx(node.fx, r.fx) };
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
      let fx = { ...lastFx };
      let prev, divisor, zero = false, cur = acc;
      for (;;) {
        const r = pow();
        fx = orFx(fx, r.fx);
        prev = cur;
        divisor = r.v;
        if (divisor === 0) { zero = true; cur = 0; } else cur = cur / divisor;
        lastFx = r.fx;
        if (!isOp('÷')) break;
        i++;
      }
      if (zero) meta.divByZero = true;
      if (!zero && (fx.thrifty || fx.spendy)) {
        const ratio = prev / divisor;
        const q = Math.trunc(ratio + Math.sign(ratio) * 1e-9);
        const rem = prev - divisor * q;
        if (Math.abs(rem) > 1e-9) {
          const ri = Math.trunc(rem + Math.sign(rem) * 1e-9);
          cur = q;
          if (fx.thrifty) meta.adj += ri;
          if (fx.spendy) meta.adj -= ri;
          meta.remainders.push({ dividend: prev, divisor, q, rem, ri, thrifty: fx.thrifty, spendy: fx.spendy });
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

export function evaluate(cells) {
  const { tokens, zeroInserted } = buildTokens(cells);
  if (!tokens.length) return { value: 0, tokens, zeroInserted: false, negPower: false, adj: 0, remainders: [], divByZero: false };
  const { v, meta } = parse(tokens);
  const value = round2(clamp(v + meta.adj));
  return { value, tokens, zeroInserted, negPower: meta.negPower, adj: meta.adj, remainders: meta.remainders, divByZero: meta.divByZero };
}

// 목표 숫자: 단말 숫자 두 개와 부호 하나
export function evaluateTarget(a, op, b) {
  const tokens = [{ t: 'num', v: a }, { t: 'op', op }, { t: 'num', v: b }];
  return round2(clamp(parse(tokens).v));
}

// 데미지 = |내 숫자 − 목표 숫자|의 소수점 버림
export function damageOf(mine, target) {
  return Math.abs(Math.trunc(round2(mine - target)));
}

export function tokensToString(tokens) {
  return tokens.map(t => (t.t === 'op' ? opLabel(t.op) : t.inserted ? '[0]' : fmtNum(t.v))).join(' ');
}
