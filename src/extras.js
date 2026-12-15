// 튜토리얼(진행 방식·산수 규칙·특수효과·보스 도감)과 연습용 계산기
import { evaluate, damageOf, EFFECTS, FREE, fmtNum, opLabel } from './engine.js';

const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

/* ───────── 튜토리얼 ───────── */
const TABS = { flow: '진행 방식', math: '산수 규칙', effects: '특수효과', bosses: '보스 도감' };

const FLOW = [
  ['지도', '시작방 → 그리드 1~5 → 보물방. 그리드마다 적 세 명과 싸우고, 세 번째 적이 보스입니다. 보물방에 도착하면 승리.'],
  ['시작', '체력 200. 0~9 중 숫자 카드 3장과 + − × ÷ 중 기호 2개를 받습니다. 기호는 한 번 얻으면 전투마다 몇 번이든 쓸 수 있습니다.'],
  ['모드', '클래식은 한 번에 받는 피해에 상한이 있습니다(그리드 1에서 10, 그리드마다 +5). 인피니티는 상한이 없습니다. 0으로 나누기(발산)는 두 모드 모두 즉사.'],
  ['① 단말기', '세 적의 목표와 규칙을 먼저 확인하세요. 그리드당 에너지 3개를 공유합니다. 전투마다 유지(무료), ±5 또는 부호 반전(1), 절반(2), 무작위 재설정(3) 중 하나를 고릅니다. 재경기는 같은 목표와 공용 카드로 시작하며 추가 비용은 없습니다.'],
  ['② 수식 만들기', '항상 내가 먼저 시작합니다. 그리드 1~5에서 양쪽이 각각 4~8번 행동합니다. 손패나 공용 숫자 한 장 또는 기호 하나를 골라 내 칸에 놓으세요. 숫자는 한 번만 사용합니다. 공용 카드는 놓는 즉시 양쪽 목록에서 사라집니다.'],
  ['행동 예고', '일반 적은 3·6라운드에 행동합니다. 수식의 최댓값이나 최솟값이 여러 개면 왼쪽부터 한 칸에 적용합니다. 보스는 별도의 고유 규칙을 따릅니다.'],
  ['수식 확정', '한 번 배치한 뒤부터 남은 행동을 포기할 수 있습니다. 상대는 남은 행동을 계속합니다. 확정해도 침식, 예고 효과와 보스 규칙은 끝까지 적용됩니다.'],
  ['③ 계산', '목표 숫자에 더 가까운 쪽이 이깁니다. 지면 |내 숫자 − 목표 숫자|의 소수점을 버린 만큼 체력을 잃습니다. 둘 다 발산하면 재경기.'],
  ['④ 보상', '이기든 지든 보상을 받습니다. 카드 선택은 상대 덱의 카드 중에서 고르고, 제거는 건너뛸 수 있습니다. 일반 적은 카드 선택·휴식·강화·제거, 보스는 카드 선택·기호 선택·강화·제거 중 두 개. 목표 숫자를 정확히 맞히면(이기든 비기든) 네 개 모두. 같은 차이로 비기면 재경기 1회, 또 비기면 두 개만 고르고 넘어갑니다. 덱은 최대 25장.'],
  ['그리드 이동', '다음 그리드로 넘어가면 최대 체력의 60%를 회복합니다.'],
];

const MATH = [
  ['빈칸은 지운다', '3 · + 4 → 3 + 4 = 7'],
  ['붙은 숫자는 이어붙인다', '3 4 → 34. 자유배치로 13이 된 칸 앞에 5가 있으면 513.'],
  ['숫자 뒤 음수 카드는 빼기', '숫자 바로 뒤에 음수 카드(음수지향 포함)가 오면 그 자리에 빼기 기호가 있는 것처럼 계산합니다. 우선순위도 빼기와 같습니다: 6 × 2 (−2) 0 → 6 × 2 − 20 = −8. 맨 앞의 음수 카드는 그냥 음수: (−4) 3 → −43.'],
  ['곱하기 생략 없음', '숫자와 숫자 사이에 기호가 없으면 언제나 이어붙이기입니다.'],
  ['계산 순서', '√ → ^ → × ÷ → + −. 거듭제곱은 오른쪽부터: 2 ^ 3 ^ 2 = 2^9 = 512.'],
  ['제곱은 바로 뒤 숫자만', '2 ^ 3 + 1 = 9. 이어붙은 숫자는 통째로: 2 ^ 3 4 = 2^34. 음수 카드가 끼면 빼기: 2 ^ 3 (−4) = 2^3 − 4 = 4.'],
  ['음의 지수', '^ 바로 뒤에 − 와 숫자가 오면 음의 지수: 2 ^ − 3 = 2^(−3). 단 ^ + 는 그냥 0이 들어가서 2 ^ 0 + …'],
  ['루트', '√ 4 = 2. 숫자 뒤의 √는 그 숫자만큼의 거듭제곱근: 3 √ 8 = 2, 3 √ 4 ≈ 1.59.'],
  ['허수는 0', '짝수 제곱근 안의 음수는 실수부 0으로 계산: 2 + √(−4) = 2, 3 × √(−4) = 0. 홀수 제곱근은 실수: 3 √ (−8) = −2.'],
  ['기호가 연달아 오면 0', '3 + × 4 → 3 + 0 × 4. 기호로 시작하거나 끝나도 0이 들어갑니다. √ 앞은 예외(+ √ 4는 그대로). 내 수식에 0이 들어간 횟수만큼 이후 모든 적의 수식칸이 늘어납니다.'],
  ['0으로 나누기는 발산', '4 ÷ 0 = ∞ → 즉사. ∞ × 0, ∞ − ∞ 은 0.'],
  ['반올림', '최종값은 소수점 셋째 자리에서 반올림해서 비교합니다.'],
  ['괄호(규칙 준수)', '괄호는 칸 사이에 생기고 안쪽부터 계산합니다. 결과는 숫자 하나로 보아, 옆 숫자와 이어붙습니다: 3 (4 + 5) → 39. 괄호 안이 기호로 시작·끝나도 0이 들어갑니다.'],
];

const EFFECT_RULES = [
  '특수효과는 숫자 카드에만 붙습니다. 기호를 바꾸는 효과는 그 숫자 카드 오른쪽 칸의 기호에 작용하는 방식입니다.',
  '자유배치 카드는 자기 수식칸 중 기호가 없는 칸 어디든 놓을 수 있습니다. 숫자 위에 놓아야 효과가 발동하고, 빈칸에 놓으면 평범한 숫자입니다.',
  '카드가 겹치면 맨 위 카드의 효과만 발동합니다. 밑에 깔린 카드의 효과는 꺼집니다.',
  '고정 카드는 어떤 자유배치 효과도 받지 않습니다. 위에 덮을 수 없고 거울로 옮겨지지도 않습니다.',
  '자유배치(합)·(차)는 내 숫자 카드 위에 놓았을 때 (기존 숫자 + 이 카드), (기존 숫자 − 이 카드)로 숫자를 바꿉니다. 예: 기존 3 위에 차 5 → 3 − 5 = −2.',
  '강화 보상에서는 효과 전체가 아니라 무작위 3가지 중 하나를 고릅니다.',
];

export function renderGuide(tab, BOSSES) {
  const nav = `<div class="tabs" role="tablist">${Object.entries(TABS).map(([k, v]) => `<button role="tab" aria-selected="${k === tab}" class="tab ${k === tab ? 'on' : ''}" data-act="guideTab" data-tab="${k}">${v}</button>`).join('')}</div>`;
  let body = '';
  if (tab === 'flow') body = `<dl class="gl">${FLOW.map(([t, d]) => `<dt>${t}</dt><dd>${d}</dd>`).join('')}</dl>`;
  else if (tab === 'math') body = `<p class="muted">학교 수학과 다른 이 게임만의 규칙입니다. 계산기에서 직접 확인해 보세요.</p><dl class="gl">${MATH.map(([t, d]) => `<dt>${t}</dt><dd>${esc(d)}</dd>`).join('')}</dl>`;
  else if (tab === 'effects') body = `<ul class="rulelist">${EFFECT_RULES.map(r => `<li>${esc(r)}</li>`).join('')}</ul>
    <dl class="gl">${Object.entries(EFFECTS).map(([k, v]) => `<dt>${v.name}${FREE.has(k) ? ' <span class="tag soft">자유배치</span>' : ''}</dt><dd>${esc(v.desc)}</dd>`).join('')}</dl>`;
  else body = `<p class="muted">보스는 ${Object.keys(BOSSES).length}종이고, 한 번의 탐험에서 그중 다섯이 그리드마다 한 명씩 나옵니다.</p>
    <dl class="gl">${Object.values(BOSSES).map(b => `<dt>${esc(b.name)}</dt><dd>${esc(b.desc)}</dd>`).join('')}</dl>`;
  return `<section class="panel overlay"><div class="ovhead"><h2>튜토리얼</h2><button class="close" data-act="closeOverlay">닫기</button></div>${nav}${body}</section>`;
}

/* ───────── 계산기 ───────── */
const CALC_CELLS = 8;
const CALC_FX = { '': '효과 없음', pos: '양수지향', neg: '음수지향', invert: '반전(숫자 위에 덮기)' };
const PRESETS = [
  ['3 √ 8', [3, '√', 8]],
  ['5 ÷ 0 (발산)', [5, '÷', 0]],
  ['2 ^ − 3', [2, '^', '-', 3]],
  ['3 + × 4', [3, '+', '×', 4]],
  ['6 × 2 (−2) 0', [6, '×', 2, -2, 0]],
  ['2 + √(−4)', [2, '+', '√', -4]],
];

export const newCalc = () => ({ cells: Array.from({ length: CALC_CELLS }, () => null), sel: 0, neg: false, open: '', close: '', target: '' });

function toEngineCells(c) {
  return c.cells.map(x => {
    if (!x) return { kind: 'empty' };
    if (x.op) return { kind: 'op', op: x.op };
    const base = { card: { value: x.v, effect: x.fx === 'invert' ? null : x.fx || null }, mode: 'base' };
    return { kind: 'num', cards: x.fx === 'invert' ? [base, { card: { value: 0, effect: 'invert' }, mode: 'effect' }] : [base] };
  });
}

function exprHtml(tokens) {
  if (!tokens.length) return '<span class="muted">(빈 수식 = 0)</span>';
  return tokens.map(t => (t.t === 'paren' ? `<span class="p">${t.p}</span>` : t.sign ? '<span class="o">−</span>' : t.t === 'op' ? `<span class="o">${opLabel(t.op)}</span>` : t.inserted ? '<span class="z">0</span>' : `<span>${fmtNum(t.v)}</span>`)).join(' ');
}

export function renderCalc(c) {
  const open = c.open === '' ? null : +c.open, close = c.close === '' ? null : +c.close;
  const br = open !== null && close !== null && open < close ? { open, close } : null;
  const r = evaluate(toEngineCells(c), br);
  const gap = k => (br && br.close === k ? '<span class="paren">)</span>' : '') + (br && br.open === k ? '<span class="paren">(</span>' : '');
  const cells = c.cells.map((x, i) => {
    const label = !x ? '·' : x.op ? opLabel(x.op) : fmtNum(x.fx === 'invert' ? -x.v : x.v);
    const sub = x && !x.op && x.fx ? `<small>${CALC_FX[x.fx].replace(/\(.*\)/, '')}</small>` : '';
    return gap(i) + `<button class="cell ${!x ? '' : x.op ? 'op' : 'num'} ${c.sel === i ? 'ok' : ''}" data-act="calcSel" data-i="${i}" aria-label="${i + 1}번 칸">${label}${sub}</button>`;
  }).join('') + gap(c.cells.length);
  const gapOpts = v => `<option value="">없음</option>${Array.from({ length: CALC_CELLS + 1 }, (_, k) => `<option value="${k}" ${String(v) === String(k) ? 'selected' : ''}>${k === 0 ? '맨 앞' : k === CALC_CELLS ? '맨 뒤' : `${k}번 칸 뒤`}</option>`).join('')}`;
  const selCell = c.cells[c.sel];
  const T = c.target === '' ? null : Number(c.target);
  const lines = [];
  if (r.zeroCount) lines.push(`0이 ${r.zeroCount}번 강제로 들어갔습니다 → 실전이라면 이후 적 수식칸 +${r.zeroCount}`);
  if (r.imagRoots) lines.push(`허수를 만드는 루트 ${r.imagRoots}개 (0으로 계산) — 헤론 보스라면 2배 데미지를 ${r.imagRoots}번`);
  if (r.diverged) lines.push('0으로 나누기 → 발산! 실전이라면 즉사입니다.');
  if (open !== null && close !== null && !br) lines.push('여는 괄호는 닫는 괄호보다 앞에 있어야 합니다.');
  if (T !== null && Number.isFinite(T)) {
    const d = damageOf(r.value, T);
    lines.push(`목표 숫자 ${fmtNum(T)} 기준: 차이 ${Number.isFinite(r.value) ? fmtNum(Math.abs(r.value - T)) : '∞'} → 진다면 데미지 ${d === Infinity ? '∞' : d}`);
  }
  return `<section class="panel overlay"><div class="ovhead"><h2>계산기</h2><button class="close" data-act="closeOverlay">닫기</button></div>
    <p class="muted">칸을 고른 뒤 숫자나 기호를 누르세요. 실제 전투와 같은 규칙으로 계산합니다.</p>
    <div class="target calc"><span>결과</span><strong>${fmtNum(r.value).replace(/^\((.*)\)$/, '$1')}</strong><em class="expr">${exprHtml(r.tokens)}</em></div>
    <div class="cells">${cells}</div>
    <div class="keypad wide">${[0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map(n => `<button class="key" data-act="calcNum" data-n="${n}">${c.neg && n ? '−' : ''}${n}</button>`).join('')}
      <button class="key ${c.neg ? 'sel' : ''}" data-act="calcNeg" aria-pressed="${c.neg}">음수</button></div>
    <div class="hand">${['+', '-', '×', '÷', '^', '√'].map(o => `<button class="sym" data-act="calcOp" data-op="${o}">${opLabel(o)}</button>`).join('')}
      <button class="pass" data-act="calcClear">칸 비우기</button><button class="pass" data-act="calcReset">전부 지우기</button></div>
    <div class="form">
      <label>선택한 칸의 효과<select data-act="calcFx" ${selCell && !selCell.op ? '' : 'disabled'}>${Object.entries(CALC_FX).map(([k, v]) => `<option value="${k}" ${selCell && (selCell.fx || '') === k ? 'selected' : ''}>${v}</option>`).join('')}</select></label>
      <label>여는 괄호<select data-act="calcOpen">${gapOpts(c.open)}</select></label>
      <label>닫는 괄호<select data-act="calcClose">${gapOpts(c.close)}</select></label>
      <label>목표 숫자<input type="number" step="any" inputmode="decimal" data-act="calcTarget" value="${esc(c.target)}" placeholder="선택"></label>
    </div>
    ${lines.length ? lines.map(l => `<p class="note">${esc(l)}</p>`).join('') : ''}
    <h3>예시 불러오기</h3><div class="row">${PRESETS.map(([name], k) => `<button class="pass" data-act="calcPreset" data-k="${k}">${esc(name)}</button>`).join('')}</div>
  </section>`;
}

export const calcActions = {
  calcSel: (c, d) => { c.sel = +d.i; },
  calcNum: (c, d) => { const n = +d.n; const prev = c.cells[c.sel]; c.cells[c.sel] = { v: c.neg ? -n : n, fx: prev && !prev.op ? prev.fx : '' }; c.sel = Math.min(CALC_CELLS - 1, c.sel + 1); },
  calcNeg: c => { c.neg = !c.neg; },
  calcOp: (c, d) => { c.cells[c.sel] = { op: d.op }; c.sel = Math.min(CALC_CELLS - 1, c.sel + 1); },
  calcClear: c => { c.cells[c.sel] = null; },
  calcReset: c => { Object.assign(c, newCalc()); },
  calcFx: (c, d, el) => { const x = c.cells[c.sel]; if (x && !x.op) x.fx = el.value; },
  calcOpen: (c, d, el) => { c.open = el.value; },
  calcClose: (c, d, el) => { c.close = el.value; },
  calcTarget: (c, d, el) => { c.target = el.value; },
  calcPreset: (c, d) => {
    Object.assign(c, newCalc());
    PRESETS[+d.k][1].forEach((x, i) => { c.cells[i] = typeof x === 'string' ? { op: x } : Array.isArray(x) ? { v: x[0], fx: x[1] } : { v: x, fx: '' }; });
  },
};
