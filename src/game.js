import { evaluate, evaluateTarget, targetRaw, damageOf, EFFECTS, isFree, overlayMode, activeEffect, round2, fmtNum, opLabel, cellValue, cardValue } from './engine.js';
import { renderGuide, renderCalc, newCalc, calcActions } from './extras.js';

const app = document.getElementById('app');
const rand = n => Math.floor(Math.random() * n);
const pick = a => a[rand(a.length)];
const shuffle = a => { const b = [...a]; for (let i = b.length - 1; i > 0; i--) { const j = rand(i + 1); [b[i], b[j]] = [b[j], b[i]]; } return b; };
const range = (a, b) => Array.from({ length: b - a + 1 }, (_, i) => a + i);
const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
let uid = 0;
const mkCard = (value, effect = null) => ({ id: ++uid, value, effect });
const EFFECT_KEYS = Object.keys(EFFECTS);
const OP_ORDER = ['+', '-', '×', '÷', '^', '√'];

const THEMES = {
  addsub: { name: '덧셈·뺄셈', ops: ['+', '-'] },
  muldiv: { name: '곱셈·나눗셈', ops: ['×', '÷'] },
  powroot: { name: '제곱·루트', ops: ['^', '√'] },
  all: { name: '모든 연산', ops: OP_ORDER },
};

const BOSSES = {
  thief: { name: '도둑', desc: '후공 플레이어가 카드를 2장 놓을 때까지 당신은 기호를 쓸 수 없다.' },
  negHater: { name: '음수혐오자', desc: '보스의 최종 숫자에 절댓값을 씌운다.' },
  taxman: { name: '세금징수인', desc: '당신 숫자의 일의 자리를 떼어 가 자기 숫자에 더한다.' },
  punisher: { name: '징벌자', desc: '패배 시, 당신 수식에 0이 강제로 들어간 횟수만큼 2배 데미지를 여러 번 입는다(0이 2번이면 2배 데미지를 2번).' },
  heron: { name: '헤론', desc: '패배 시, 당신 수식에서 루트 안에 음수가 든(허수를 만드는) 루트 개수만큼 2배 데미지를 여러 번 입는다(그런 루트가 2개면 2배 데미지를 2번).' },
  fortress: { name: '성채지기', desc: '보스 수식칸 중 3칸이 고정 칸이 되어 어떤 자유배치 효과도 받지 않는다.' },
  reverser: { name: '역행자', desc: '계산 직전에 양쪽 수식을 좌우로 뒤집는다.' },
  inflation: { name: '인플레이션', desc: '후공이 카드를 놓을 때마다 목표 숫자가 1씩 커진다.' },
  fog: { name: '안개', desc: '보스의 수식칸이 계산 전까지 보이지 않는다.' },
  prime: { name: '소수 수집가', desc: '당신은 절댓값이 2·3·5·7인 숫자 카드만 낼 수 있다(그런 카드가 없으면 해제).' },
  teacher: { name: '수학 선생', desc: '당신의 최종 숫자가 정수가 아니면 무조건 패배한다.' },
  timekeeper: { name: '시간관리인', desc: '세 번째 턴이 끝나면 양쪽 수식칸에 놓인 모든 숫자 카드에 고정 효과가 붙는다.' },
  downfall: { name: '몰락', desc: '계산 때 양쪽 수식에서 절댓값이 가장 큰 숫자 카드 한 장(같으면 가장 왼쪽)이 0이 된다.' },
  equalizer: { name: '평등주의자', desc: '계산 직전, 양쪽 수식의 숫자 카드 값이 각자의 평균값으로 바뀐다.' },
  alchemist: { name: '연금술사', desc: '계산 직전, 양쪽 수식에서 가장 큰 숫자와 가장 작은 숫자의 자리를 바꾼다(각각 하나뿐일 때만).' },
  creditor: { name: '채권자', desc: '당신이 직전에 놓은 것과 같은 기호를 연달아 놓을 때마다 즉시 체력 1을 잃는다.' },
  ruler: { name: '규칙 준수', desc: '각자 세 번째 카드를 놓은 뒤, 그 사람의 수식칸 사이나 양끝 중 임의의 두 곳에 괄호가 생긴다. 괄호 안부터 계산한다.' },
  jester: { name: '광대', desc: '전투 시작 시 당신의 숫자 카드 3장에 무작위 효과를 이번 전투 동안 덮어씌운다.' },
};
const DECK_MAX = 25;
const MODES = {
  classic: { name: '클래식', desc: '한 번에 받는 피해 상한: 그리드 1에서 10, 그리드마다 +5. 단, 발산(0으로 나누기)은 즉사.' },
  infinity: { name: '인피니티', desc: '피해 상한 없음. 말도 안 되는 데미지로 한 방에 끝날 수 있다.' },
};
const dmgCap = () => (S.mode === 'classic' ? 10 + 5 * (S.grid - 1) : Infinity);
const ENEMY_NAMES = ['떠돌이 계산원', '숫자 도굴꾼', '부호 상인', '나머지 수집가', '소수점 유령', '자릿수 기사', '등호 파수꾼', '분모 거인'];

let S; // 런 전체 상태
let B; // 현재 전투 상태
let toast = '';
let overlay = null; // 'guide' | 'calc'
let guideTab = 'flow';
const calc = newCalc();

function newRun(mode = 'classic') {
  S = {
    mode, hp: 200, maxHp: 200, grid: 1,
    deck: shuffle(range(0, 9)).slice(0, 3).map(v => mkCard(v)),
    symbols: sortOps(shuffle(['+', '-', '×', '÷']).slice(0, 2)),
    enemyCellBonus: 0,
    bossOrder: shuffle(Object.keys(BOSSES)).slice(0, 5),
    enemies: null, enemyIdx: 0, terminal: null, screen: 'title', reward: null, pendingGrid: null,
  };
  S.enemies = makeGrid(1);
}
const sortOps = a => OP_ORDER.filter(o => a.includes(o));

function makeGrid(g) {
  const hands = [[], [], []];
  const deal = (vals, sizes) => { const s = shuffle(vals); let k = 0; sizes.forEach((n, j) => { for (let t = 0; t < n; t++) hands[j].push(s[k++]); }); };
  if (g === 1) deal(range(0, 9), [3, 3, 4]);
  else {
    deal([...range(0, 9), ...range(0, 9)], [6, 6, 8]);
    if (g >= 3) deal(range(-5, 5), [3, 3, 5]);
    if (g >= 4) deal(range(-5, 5), [3, 3, 5]);
  }
  const fxChance = 0.07 * (g - 1);
  const extras = g === 5 ? shuffle(range(-10, 10)).slice(0, 6) : [];
  const names = shuffle(ENEMY_NAMES);
  return hands.map((vals, j) => {
    const cards = vals.map(v => mkCard(v, Math.random() < fxChance ? pick(EFFECT_KEYS) : null));
    const hidden = extras.slice(j * 2, j * 2 + 2).map(v => mkCard(v));
    const boss = j === 2 ? S.bossOrder[g - 1] : null;
    return {
      name: boss ? BOSSES[boss].name : names[j], boss,
      theme: g === 5 ? 'all' : g <= 2 ? pick(['addsub', 'muldiv']) : pick(['addsub', 'muldiv', 'powroot']),
      cards: [...cards, ...hidden], hiddenIds: new Set(hidden.map(c => c.id)),
      terminal: pick(cards).value,
    };
  });
}

/* ───────── 전투 ───────── */
const emptyCells = n => Array.from({ length: n }, () => ({ kind: 'empty' }));
const bossIs = k => B && B.enemy.boss === k;
const other = a => (a === 'user' ? 'enemy' : 'user');
const second = () => other(B.first);
const cellsOf = a => (a === 'user' ? B.userCells : B.enemyCells);
const handOf = a => (a === 'user' ? B.hand.filter(c => !B.userUsed.has(c.id)) : B.enemy.cards.filter(c => !B.enemyUsed.has(c.id)));

function startBattle() {
  const enemy = S.enemies[S.enemyIdx];
  const n = S.grid + 3;
  B = {
    enemy, phase: 'coin', first: null, turn: null, target: null, targetExpr: '',
    userCells: emptyCells(n), enemyCells: emptyCells(n + S.enemyCellBonus),
    fortress: new Set(), userUsed: new Set(), enemyUsed: new Set(),
    hand: S.deck.map(c => ({ ...c })), // 전투용 사본 (광대 효과 등은 이번 전투에만)
    seals: [], lastUser: null, creditorPaid: 0, brackets: { user: null, enemy: null },
    placements: { user: 0, enemy: 0 }, acts: { user: 0, enemy: 0 }, passStreak: 0, sel: null, log: [], result: null, thinking: false,
  };
  if (enemy.boss === 'fortress') shuffle(range(0, B.enemyCells.length - 1)).slice(0, 3).forEach(i => B.fortress.add(i));
  if (enemy.boss === 'jester') {
    for (const c of shuffle(B.hand).slice(0, 3)) { c.effect = pick(EFFECT_KEYS); addLog(`광대: 숫자 ${fmtNum(c.value)}에 ${EFFECTS[c.effect].name} 효과!`); }
  }
  S.screen = 'battle';
}

function opsOf(actor) {
  if (actor === 'enemy') return THEMES[B.enemy.theme].ops;
  if (bossIs('thief') && B.placements[second()] < 2) return [];
  return S.symbols;
}

// 고정 칸: 어떤 자유배치 카드의 효과도 받지 않는다(덮어쓰기·숫자 변경·반전·거울 이동 모두 불가)
function fixedCell(side, i, arr = cellsOf(side)) {
  const cell = arr[i];
  if (!cell) return false;
  if (cell.locked || activeEffect(cell) === 'fixed') return true;
  return side === 'enemy' && B.fortress.has(i);
}

// 봉인: 봉인한 사람의 상대는 자기 다음 차례 동안 그 칸 양옆에 카드를 놓을 수 없다
const sealed = (actor, side, i) => B.seals.some(z => z.against === actor && B.acts[actor] < z.until && z.side === side && z.idxs.includes(i));

function legalMoves(actor, dedupe = false) {
  const mine = cellsOf(actor), theirs = cellsOf(other(actor));
  let cards = handOf(actor);
  if (actor === 'user' && bossIs('prime')) {
    const pr = cards.filter(c => [2, 3, 5, 7].includes(Math.abs(c.value)));
    if (pr.length) cards = pr;
  }
  if (dedupe) { const seen = new Set(); cards = cards.filter(c => { const k = c.value + '|' + c.effect; if (seen.has(k)) return false; seen.add(k); return true; }); }
  const moves = [];
  for (const c of cards) {
    if (!isFree(c)) { mine.forEach((cell, i) => { if (cell.kind === 'empty') moves.push({ type: 'num', card: c, side: actor, idx: i }); }); continue; }
    // 자유배치: 양쪽의 기호 없는 칸 어디든, 고정 칸만 빼고
    for (const side of [actor, other(actor)]) cellsOf(side).forEach((cell, i) => { if (cell.kind !== 'op' && !fixedCell(side, i)) moves.push({ type: 'num', card: c, side, idx: i }); });
  }
  for (const op of opsOf(actor)) mine.forEach((cell, i) => { if (cell.kind === 'empty') moves.push({ type: 'op', op, side: actor, idx: i }); });
  return moves.filter(m => !sealed(actor, m.side, m.idx));
}

function applyMove(u, e, m, actor) {
  const arr = m.side === 'user' ? u : e;
  const cell = arr[m.idx];
  let nc;
  if (m.type === 'op') nc = { kind: 'op', op: m.op, by: actor };
  else if (cell.kind === 'empty') nc = { kind: 'num', cards: [{ card: m.card, mode: 'base', by: actor }] };
  else nc = { ...cell, cards: [...cell.cards, { card: m.card, mode: overlayMode(m.card), by: actor }] };
  const copy = [...arr];
  copy[m.idx] = nc;
  // 거울: 숫자 위에 놓이면 양옆 칸의 카드를 맞바꾼다
  if (m.type === 'num' && cell.kind === 'num' && m.card.effect === 'mirror' && m.idx > 0 && m.idx < copy.length - 1
      && !fixedCell(m.side, m.idx - 1, arr) && !fixedCell(m.side, m.idx + 1, arr)) { // 옆에 고정 카드가 있으면 아무 일도 없다
    [copy[m.idx - 1], copy[m.idx + 1]] = [copy[m.idx + 1], copy[m.idx - 1]];
  }
  return m.side === 'user' ? { u: copy, e } : { u, e: copy };
}

function doMove(actor, m) {
  const before = m.type === 'num' ? cellsOf(m.side)[m.idx] : null;
  const r = applyMove(B.userCells, B.enemyCells, m, actor);
  B.userCells = r.u; B.enemyCells = r.e;
  if (m.type === 'num') (actor === 'user' ? B.userUsed : B.enemyUsed).add(m.card.id);
  B.placements[actor]++;
  B.acts[actor]++;
  B.passStreak = 0;
  B.sel = null;
  const who = actor === 'user' ? '나' : B.enemy.name;
  const what = m.type === 'op' ? `기호 ${opLabel(m.op)}` : `숫자 ${fmtNum(m.card.value)}`;
  const where = m.side === actor ? '' : ' (상대 칸에 자유배치)';
  const placed = cellsOf(m.side)[m.idx];
  const overlay = m.type === 'num' && placed.cards.length > 1;
  if (m.type === 'num' && isFree(m.card)) {
    const fx = EFFECTS[m.card.effect].name;
    const owner = m.side === 'user' ? '내' : '적';
    let detail = '빈칸이라 평범한 숫자로 놓임';
    if (overlay && m.card.effect === 'freeSum') detail = `${fmtNum(cellValue(before))} + ${fmtNum(m.card.value)} = ${fmtNum(cellValue(placed))}`;
    else if (overlay && m.card.effect === 'freeDiff') detail = `${fmtNum(cellValue(before))} − ${fmtNum(m.card.value)} = ${fmtNum(cellValue(placed))}`;
    else if (overlay) detail = '효과 발동';
    const msg = `${who}: ${fx} 카드 ${fmtNum(m.card.value)} → ${owner} ${m.idx + 1}번 칸 (${detail})`;
    addLog(msg);
    if (actor === 'enemy' && m.side === 'user') B.alert = msg;
  } else addLog(`${who}: ${what}${where}`);
  if (actor === 'user') B.alert = null;
  if (overlay && m.card.effect === 'mirror' && (m.idx === 0 || m.idx === cellsOf(m.side).length - 1 || fixedCell(m.side, m.idx - 1) || fixedCell(m.side, m.idx + 1))) {
    addLog('거울: 옆 칸이 고정이거나 끝 칸이라 아무 일도 일어나지 않았습니다.');
  }
  // 규칙 준수: 각자 세 번째 카드를 놓은 직후 자기 수식칸 사이·양끝 두 곳에 괄호
  if (bossIs('ruler') && B.placements[actor] === 3 && !B.brackets[actor]) {
    const n = cellsOf(actor).length;
    const [open, close] = shuffle(range(0, n)).slice(0, 2).sort((x, y) => x - y);
    B.brackets[actor] = { open, close };
    addLog(`규칙 준수: ${actor === 'user' ? '내' : '적'} 수식에 괄호가 생겼습니다.`);
  }
  if (overlay && m.card.effect === 'seal') {
    B.seals.push({ side: m.side, idxs: [m.idx - 1, m.idx + 1], against: other(actor), until: B.acts[other(actor)] + 1 });
  }
  // 침식: 침식을 놓은 사람의 상대가 카드를 놓을 때마다 그 칸 숫자 −1
  if (m.type === 'num') for (const side of ['user', 'enemy']) {
    const arr = cellsOf(side);
    arr.forEach((c, i) => {
      if (activeEffect(c) === 'erode' && c.cards[c.cards.length - 1].by !== actor && !(side === m.side && i === m.idx)) {
        arr[i] = { ...c, adj: (c.adj || 0) - 1 };
        addLog(`침식: ${side === 'user' ? '내' : '적'} ${i + 1}번 칸 −1`);
      }
    });
  }
  // 채권자: 직전에 놓은 기호와 같은 기호를 또 놓으면 즉시 체력 −1
  if (actor === 'user') {
    if (bossIs('creditor') && m.type === 'op' && B.lastUser?.type === 'op' && B.lastUser.op === m.op) {
      S.hp = Math.max(0, S.hp - 1);
      B.creditorPaid++;
      addLog(`채권자: 같은 기호 ${opLabel(m.op)}를 연달아 놓아 체력 −1`);
    }
    B.lastUser = m.type === 'op' ? { type: 'op', op: m.op } : { type: 'num' };
    if (S.hp <= 0) return endPlacement();
  }
  if (bossIs('inflation') && actor === second()) { B.target = round2(B.target + 1); addLog(`인플레이션! 목표 숫자 → ${fmtNum(B.target)}`); }
  afterAction(actor);
}

// 패스는 자기 4번째 차례부터(앞서 3번 행동한 뒤). 둘 곳이 없으면 언제든 가능
const canPass = actor => B.acts[actor] >= 3 || legalMoves(actor).length === 0;

function pass(actor) {
  if (actor === 'user') B.alert = null;
  B.acts[actor]++;
  B.passStreak++;
  B.sel = null;
  addLog(`${actor === 'user' ? '나' : B.enemy.name}: 패스`);
  if (B.passStreak >= 2) return endPlacement();
  afterAction(actor);
}

function afterAction(actor) {
  if (bossIs('timekeeper') && actor === second() && B.acts[actor] === 3) {
    for (const arr of [B.userCells, B.enemyCells]) arr.forEach((c, i) => { if (c.kind === 'num') arr[i] = { ...c, locked: true }; });
    addLog('시간관리인: 놓인 숫자 카드가 모두 고정되었습니다.');
  }
  const secondFull = cellsOf(second()).every(c => c.kind !== 'empty');
  if (secondFull || handOf('user').length === 0 || handOf('enemy').length === 0) return endPlacement();
  B.turn = other(actor);
  if (B.turn === 'enemy') scheduleEnemy();
}

const addLog = s => { B.log.unshift(s); B.log.length = Math.min(B.log.length, 8); };

function scheduleEnemy() {
  B.thinking = true;
  setTimeout(() => {
    if (!B || B.phase !== 'place' || B.turn !== 'enemy') return;
    const m = aiChoose();
    B.thinking = false;
    if (m) doMove('enemy', m); else pass('enemy');
    render();
  }, 550);
}

// 적 AI: 자기 수식이 목표에 가까워지는 수(두 수 앞까지)를 고르고, 내 수식은 멀어지게 방해한다
function aiChoose() {
  const T = B.target;
  const dist = (cells, side = 'enemy') => Math.min(1e12, Math.abs(evaluate(cells, B.brackets[side]).value - T));
  const curE = dist(B.enemyCells), curU = dist(B.userCells, 'user');
  const passScore = curE - 0.4 * curU;
  const moves = legalMoves('enemy', true);
  const hand = handOf('enemy');
  let best = null, bestScore = Infinity;
  for (const m of moves) {
    const { u, e } = applyMove(B.userCells, B.enemyCells, m, 'enemy');
    const eD = m.side === 'enemy' ? dist(e) : curE;
    const uD = m.side === 'user' ? dist(u, 'user') : curU;
    let la = eD;
    const empties = e.map((c, i) => (c.kind === 'empty' ? i : -1)).filter(i => i >= 0);
    if (empties.length) {
      const seen = new Set();
      for (const c of hand) {
        if (m.card && c.id === m.card.id) continue;
        const k = c.value + '|' + c.effect; if (seen.has(k)) continue; seen.add(k);
        for (const i of empties) la = Math.min(la, dist(applyMove(u, e, { type: 'num', card: c, side: 'enemy', idx: i }, 'enemy').e));
      }
      for (const op of THEMES[B.enemy.theme].ops) for (const i of empties) la = Math.min(la, dist(applyMove(u, e, { type: 'op', op, side: 'enemy', idx: i }, 'enemy').e));
    }
    const score = 0.35 * eD + 0.65 * la - 0.4 * uD + Math.random() * 0.05;
    if (score < bestScore) { bestScore = score; best = m; }
  }
  if (!best) return null;
  return bestScore < passScore - 1e-6 || !canPass('enemy') ? best : null;
}

// 계산 직전 보스 효과용: 칸과 카드를 복사해 원본을 건드리지 않는다
const copyCells = cells => cells.map(c => (c.kind === 'num' ? { ...c, cards: c.cards.map(x => ({ ...x, card: { ...x.card } })) } : { ...c }));
const cardsIn = cells => cells.flatMap(c => (c.kind === 'num' ? c.cards.filter(x => x.mode !== 'effect').map(x => x.card) : [])); // 효과만 주는 카드는 숫자가 아님

function bossTransform(cells, notes, who) {
  cells = copyCells(cells);
  if (bossIs('reverser')) cells.reverse();
  if (bossIs('downfall')) {
    let best = null;
    for (const c of cardsIn(cells)) if (!best || Math.abs(cardValue(c)) > Math.abs(cardValue(best))) best = c;
    if (best && cardValue(best) !== 0) { notes.push(`몰락: ${who}의 ${fmtNum(cardValue(best))} 카드가 0이 되었습니다.`); best.value = 0; best.effect = null; }
  }
  if (bossIs('equalizer')) {
    const cs = cardsIn(cells);
    if (cs.length) {
      const avg = round2(cs.reduce((t, c) => t + cardValue(c), 0) / cs.length);
      cs.forEach(c => { c.value = avg; if (c.effect === 'pos' || c.effect === 'neg') c.effect = null; });
      notes.push(`평등주의자: ${who}의 숫자 카드가 모두 ${fmtNum(avg)}(으)로 바뀌었습니다.`);
    }
  }
  if (bossIs('alchemist')) {
    const nums = cells.map((c, i) => (c.kind === 'num' ? { i, v: cellValue(c) } : null)).filter(Boolean);
    const vs = nums.map(n => n.v), hi = Math.max(...vs), lo = Math.min(...vs);
    const his = nums.filter(n => n.v === hi), los = nums.filter(n => n.v === lo);
    if (nums.length >= 2 && hi !== lo && his.length === 1 && los.length === 1) {
      [cells[his[0].i], cells[los[0].i]] = [cells[los[0].i], cells[his[0].i]];
      notes.push(`연금술사: ${who}의 ${fmtNum(hi)}와(과) ${fmtNum(lo)}의 자리가 바뀌었습니다.`);
    }
  }
  return cells;
}

function endPlacement() {
  B.phase = 'result';
  B.turn = null;
  const notes = [];
  const u = evaluate(bossTransform(B.userCells, notes, '나'), B.brackets.user);
  const e = evaluate(bossTransform(B.enemyCells, notes, B.enemy.name), B.brackets.enemy);
  let uv = u.value, ev = e.value;
  if (bossIs('taxman') && Number.isFinite(uv)) {
    const d = Math.floor(Math.abs(uv)) % 10;
    if (d) { uv = round2(uv - Math.sign(uv) * d); ev = round2(ev + d); notes.push(`세금징수인이 일의 자리 ${d}를 가져갔습니다.`); }
  }
  if (bossIs('negHater') && ev < 0) { ev = -ev; notes.push('음수혐오자가 자기 숫자에 절댓값을 씌웠습니다.'); }
  const T = B.target;
  const ud = Number.isFinite(uv) ? round2(Math.abs(uv - T)) : Infinity;
  const ed = Number.isFinite(ev) ? round2(Math.abs(ev - T)) : Infinity;
  let outcome;
  if (ud === Infinity && ed === Infinity) { outcome = 'rematch'; notes.push('양쪽 모두 발산했습니다 → 재경기.'); }
  else outcome = ud < ed ? 'win' : ud > ed ? 'lose' : 'tie';
  if (outcome !== 'rematch' && bossIs('teacher') && !Number.isInteger(uv)) { outcome = 'lose'; notes.push('수학 선생: 정수가 아니므로 패배!'); }
  let dmg = 0;
  if (outcome === 'lose') {
    let hit = damageOf(uv, T), hits = 1;
    if (bossIs('heron') && u.imagRoots) { hit *= 2; hits = u.imagRoots; notes.push(`헤론: 허수를 만드는 루트 ${u.imagRoots}개 → 2배 데미지(${hit})를 ${hits}번.`); }
    if (bossIs('punisher') && u.zeroCount) { hit *= 2; hits = u.zeroCount; notes.push(`징벌자: 0 삽입 ${u.zeroCount}번 → 2배 데미지(${hit})를 ${hits}번.`); }
    if (u.diverged) notes.push('내 수식이 발산했습니다(0으로 나누기). 즉사!');
    else if (hit > dmgCap()) { notes.push(`클래식 모드: 1회 피해 ${hit} → 상한 ${dmgCap()}`); hit = dmgCap(); }
    dmg = hit * hits;
  }
  if (B.creditorPaid) notes.push(`채권자에게 이번 전투에서 체력 ${B.creditorPaid}을(를) 빼앗겼습니다.`);
  if (u.zeroCount) { S.enemyCellBonus += u.zeroCount; notes.push(`내 수식에 0이 ${u.zeroCount}번 강제로 들어갔습니다 → 이후 모든 적의 수식칸 +${u.zeroCount}.`); }
  // 목표 숫자를 정확히 맞혔을 때만(이기든 비기든) 보상 네 가지. 그냥 동점이면 재경기 1회, 또 동점이면 보상 두 가지
  const exact = (outcome === 'win' || outcome === 'tie') && ud === 0;
  if (exact) notes.push('목표 숫자를 정확히 맞혔습니다! 보상 네 가지를 모두 받습니다.');
  else if (outcome === 'tie') {
    if (!S.tieRematches) { S.tieRematches = 1; outcome = 'tieRematch'; notes.push('같은 차이로 비겼습니다 → 재경기 1회.'); }
    else notes.push('재경기에서도 비겼습니다 → 무승부로 보상 두 가지를 고르고 넘어갑니다.');
  }
  S.hp = Math.max(0, S.hp - dmg);
  B.result = { u, e, uv, ev, ud, ed, outcome, dmg, notes, allRewards: exact };
}

/* ───────── 보상 ───────── */
const REWARD_KEYS = ['cards', 'rest', 'symbol', 'think', 'remove'];
const REWARD_INFO = {
  cards: { name: '카드 선택', desc: R => `상대 덱의 카드 중 ${R.isBoss ? 3 : 2}장을 덱에 추가` },
  rest: { name: '휴식', desc: () => `체력 ${Math.round(S.maxHp * 0.1)} 회복` },
  symbol: { name: '기호 선택', desc: () => '다음 그리드 테마의 기호 하나 획득' },
  think: { name: '강화', desc: R => `카드 ${R.isBoss ? 2 : 1}장에 원하는 효과 부여` },
  remove: { name: '제거', desc: R => `카드 ${R.isBoss ? 2 : 1}장 제거` },
};

function startReward() {
  const isBoss = S.enemyIdx === 2;
  // 상대 덱 전체에서 고른다(그리드 5의 숨은 카드는 실제로 낸 것만)
  const used = B.enemy.cards.filter(c => !B.enemy.hiddenIds.has(c.id) || B.enemyUsed.has(c.id)).sort((a, b) => a.value - b.value);
  const R = { isBoss, used, chosen: new Set(), queue: [], stage: 'menu', picked: new Set(), count: 0, sel: null, symbolOpts: [], all: B.result.allRewards };
  if (isBoss && S.grid < 5) {
    S.pendingGrid = makeGrid(S.grid + 1);
    const ops = new Set(S.pendingGrid.flatMap(en => THEMES[en.theme].ops));
    R.symbolOpts = OP_ORDER.filter(o => ops.has(o) && !S.symbols.includes(o));
  }
  // 일반 적: 카드·휴식·강화·제거 / 보스: 카드·기호·강화·제거
  R.offer = isBoss ? ['cards', 'symbol', 'think', 'remove'] : ['cards', 'rest', 'think', 'remove'];
  S.reward = R;
  S.screen = 'reward';
  if (R.all) { R.queue = R.offer.filter(rewardAvailable); nextReward(); }
}

function rewardAvailable(k) {
  const R = S.reward;
  if (k === 'cards') return R.used.length > 0 && S.deck.length < DECK_MAX;
  if (k === 'symbol') return R.symbolOpts.length > 0;
  if (k === 'remove') return S.deck.length > 1;
  return true;
}

function nextReward() {
  const R = S.reward;
  const k = R.queue.shift();
  if (!k) return advance();
  R.count = 0; R.sel = null; R.picked = new Set();
  if (k === 'rest') { S.hp = Math.min(S.maxHp, S.hp + Math.round(S.maxHp * 0.1)); return nextReward(); }
  if (k === 'cards') R.need = Math.min(R.isBoss ? 3 : 2, R.used.length, DECK_MAX - S.deck.length);
  if (k === 'cards' && R.need <= 0) return nextReward();
  if (k === 'symbol' && !R.symbolOpts.length) return nextReward();
  if (k === 'think') R.fxOpts = shuffle(EFFECT_KEYS).slice(0, 3);
  R.stage = k;
}

function advance() {
  S.reward = null;
  S.tieRematches = 0; // 동점 재경기 횟수는 적마다 새로
  if (S.enemyIdx < 2) { S.enemyIdx++; startBattle(); return; }
  if (S.grid === 5) { S.screen = 'victory'; return; }
  S.grid++;
  S.enemies = S.pendingGrid || makeGrid(S.grid);
  S.pendingGrid = null;
  S.enemyIdx = 0;
  S.terminal = null;
  S.hp = Math.min(S.maxHp, S.hp + Math.round(S.maxHp * 0.6));
  S.screen = 'grid';
}

/* ───────── 화면 ───────── */
function cardChip(c, opts = {}) {
  const fx = c.effect ? EFFECTS[c.effect].short : ''; // 짧은 이름: 카드 크기가 바뀌지 않게
  const cls = ['card', c.value < 0 ? 'neg' : '', c.effect ? 'fx' : '', opts.sel ? 'sel' : '', opts.dim ? 'dim' : ''].join(' ');
  const attrs = opts.act ? `data-act="${opts.act}" data-id="${c.id}"` : '';
  return `<button class="${cls}" ${attrs} ${opts.act ? '' : 'tabindex="-1"'} title="${esc(fx ? EFFECTS[c.effect].desc : '')}"><b>${fmtNum(c.value).replace(/^\((.*)\)$/, '$1')}</b>${fx ? `<small>${fx}</small>` : ''}</button>`;
}

function hpBar() {
  const pct = Math.round((S.hp / S.maxHp) * 100);
  return `<div class="hp"><span>체력 ${S.hp}/${S.maxHp} · ${MODES[S.mode].name}${S.mode === 'classic' ? ` (1회 피해 최대 ${dmgCap()})` : ''}</span><i style="width:${pct}%"></i></div>`;
}

function mapStrip() {
  const stops = ['시작', 1, 2, 3, 4, 5, '보물'];
  return `<ol class="map">${stops.map(s => {
    const done = typeof s === 'number' ? s < S.grid : s === '시작';
    const now = s === S.grid && S.screen !== 'victory';
    return `<li class="${done ? 'done' : ''} ${now ? 'now' : ''}">${typeof s === 'number' ? '그리드 ' + s : s}</li>`;
  }).join('')}</ol>`;
}

function renderGrid() {
  const ens = S.enemies;
  return `${mapStrip()}
  <section class="panel">
    <h2>그리드 ${S.grid}</h2>
    <p class="muted">적 세 명이 단말 숫자를 공개했습니다. 이번 그리드에서 쓸 내 단말 숫자를 고르세요. 수식칸은 ${S.grid + 3}칸${S.enemyCellBonus ? `, 적은 패널티로 +${S.enemyCellBonus}칸` : ''}.</p>
    <div class="foes">${ens.map((en, j) => `
      <article class="foe ${en.boss ? 'boss' : ''}">
        <div class="term">${fmtNum(en.terminal)}</div>
        <div><b>${j + 1}. ${esc(en.name)}</b>${en.boss ? ' <span class="tag">보스</span>' : ''}
        <div class="muted">${THEMES[en.theme].name} · 카드 ${en.cards.length - en.hiddenIds.size}장${en.hiddenIds.size ? ` + 숨은 카드 ${en.hiddenIds.size}장` : ''}</div>
        ${en.boss ? `<div class="bossdesc">${esc(BOSSES[en.boss].desc)}</div>` : ''}</div>
      </article>`).join('')}</div>
    <h3>내 단말 숫자</h3>
    <div class="keypad">${range(0, 9).map(n => `<button class="key ${S.terminal === n ? 'sel' : ''}" data-act="terminal" data-n="${n}">${n}</button>`).join('')}</div>
    <button class="go" data-act="enterGrid" ${S.terminal === null ? 'disabled' : ''}>탐험 시작</button>
  </section>
  ${deckPanel()}`;
}

function deckPanel() {
  return `<section class="panel"><h3>내 덱 (${S.deck.length}/${DECK_MAX}장)</h3><div class="hand">${[...S.deck].sort((a, b) => a.value - b.value).map(c => cardChip(c)).join('')}</div>
  <h3>기호</h3><div class="hand">${S.symbols.map(o => `<span class="sym static">${opLabel(o)}</span>`).join('')}</div></section>`;
}

function cellHtml(cell, side, i) {
  const fogged = side === 'enemy' && bossIs('fog') && B.phase !== 'result' && cell.kind !== 'empty';
  const fortress = side === 'enemy' && B.fortress.has(i);
  let inner = '·', cls = 'cell';
  if (fogged) { inner = '?'; cls += ' fog'; }
  else if (cell.kind === 'op') { inner = opLabel(cell.op); cls += ' op'; }
  else if (cell.kind === 'num') {
    inner = fmtNum(cellValue(cell)).replace(/^\((.*)\)$/, '$1');
    cls += ' num';
    const fx = activeEffect(cell);
    if (fx) inner += `<small>${EFFECTS[fx].short}</small>`;
    if (cell.cards.some(x => x.by !== side)) cls += ' sab';
    if (fx === 'fixed' || cell.locked) cls += ' fixed';
  }
  if (fortress) cls += ' fixed';
  if (B.phase === 'place' && (sealed('user', side, i) || sealed('enemy', side, i))) cls += ' sealed';
  let ok = false;
  if (B.phase === 'place' && B.turn === 'user' && B.sel) {
    ok = legalMoves('user').some(m => m.side === side && m.idx === i && (B.sel.type === 'op' ? m.type === 'op' && m.op === B.sel.op : m.type === 'num' && m.card.id === B.sel.id));
  }
  return `<button class="${cls} ${ok ? 'ok' : ''}" data-act="cell" data-side="${side}" data-i="${i}" aria-label="${side === 'user' ? '내' : '적'} ${i + 1}번 칸">${inner}</button>`;
}

// 괄호는 칸이 아니라 칸 사이 틈에 그린다
function cellsRow(side) {
  const br = B.brackets[side];
  const cells = cellsOf(side);
  const gap = k => (br && br.close === k ? '<span class="paren" aria-label="닫는 괄호">)</span>' : '') + (br && br.open === k ? '<span class="paren" aria-label="여는 괄호">(</span>' : '');
  return cells.map((c, i) => gap(i) + cellHtml(c, side, i)).join('') + gap(cells.length);
}

function exprLine(tokens) {
  if (!tokens.length) return '<span class="muted">(빈 수식 = 0)</span>';
  return tokens.map(t => (t.t === 'paren' ? `<span class="p">${t.p}</span>` : t.sign ? '<span class="o">−</span>' : t.t === 'op' ? `<span class="o">${opLabel(t.op)}</span>` : t.inserted ? '<span class="z">0</span>' : `<span>${fmtNum(t.v)}</span>`)).join(' ');
}

function renderBattle() {
  const en = B.enemy;
  const theme = THEMES[en.theme];
  let top = '';
  if (B.phase === 'coin') {
    top = `<p>목표 숫자를 정하기 전에 선공과 후공을 정합니다.</p><button class="go" data-act="coin">동전 던지기</button>`;
  } else if (B.phase === 'target') {
    const a = S.terminal, b = en.terminal;
    top = B.first === 'user'
      ? `<p><b>내가 선공</b>입니다. 단말 숫자의 순서를 정하세요. 적은 동시에 부호(${theme.ops.map(opLabel).join(' ')})를 고릅니다.</p>
         <div class="row"><button class="go" data-act="order" data-o="ab">${fmtNum(a)} → ${fmtNum(b)}</button><button class="go" data-act="order" data-o="ba">${fmtNum(b)} → ${fmtNum(a)}</button></div>`
      : B.termError
        ? `<div class="target err"><span>단말 오류</span><strong>ERR</strong><em>${fmtNum(B.termError.order[0])} ${opLabel(B.termError.op)} ${fmtNum(B.termError.order[1])}는 계산할 수 없습니다</em></div>
           <p>적이 정한 순서는 <b>${fmtNum(B.termError.order[0])} → ${fmtNum(B.termError.order[1])}</b>입니다. 다른 부호를 고르세요.</p>
           <div class="row">${theme.ops.map(o => `<button class="go sm" data-act="tOp" data-op="${o}" ${termOk(B.termError.order, o) ? '' : 'disabled'}>${opLabel(o)}</button>`).join('')}</div>`
        : `<p><b>적이 선공</b>입니다. 두 단말 숫자(${fmtNum(a)}, ${fmtNum(b)}) 사이에 들어갈 부호를 고르세요. 적은 동시에 순서를 정합니다.</p>
         <div class="row">${theme.ops.map(o => `<button class="go sm" data-act="tOp" data-op="${o}">${opLabel(o)}</button>`).join('')}</div>`;
  } else {
    top = `<div class="target"><span>목표 숫자</span><strong>${fmtNum(B.target).replace(/^\((.*)\)$/, '$1')}</strong><em>${B.targetExpr}</em></div>`;
  }

  const uPrev = evaluate(B.userCells, B.brackets.user), ePrev = evaluate(B.enemyCells, B.brackets.enemy);
  const showE = !(bossIs('fog') && B.phase !== 'result');
  const yourTurn = B.phase === 'place' && B.turn === 'user';
  const thiefLock = bossIs('thief') && B.phase === 'place' && opsOf('user').length === 0;
  const status = B.phase !== 'place' || B.turn === null ? '' : yourTurn ? '내 차례 — 카드를 고른 뒤 칸을 누르세요' : `${esc(en.name)} 생각 중…`;

  let bottom = '';
  if (B.phase === 'place' || B.phase === 'target' || B.phase === 'coin') {
    const hand = handOf('user').sort((a, b) => a.value - b.value);
    const playable = new Set(legalMoves('user').filter(m => m.type === 'num').map(m => m.card.id));
    bottom = `<section class="panel tray">
      <div class="trayhead"><h3>손패</h3><span class="muted">${status}</span></div>
      <div class="hand">${hand.map(c => cardChip(c, { act: yourTurn && playable.has(c.id) ? 'selCard' : null, sel: B.sel?.id === c.id, dim: !playable.has(c.id) })).join('') || '<span class="muted">남은 숫자 없음</span>'}</div>
      <div class="hand">${S.symbols.map(o => `<button class="sym ${B.sel?.op === o ? 'sel' : ''}" data-act="selOp" data-op="${o}" ${yourTurn && !thiefLock ? '' : 'disabled'}>${opLabel(o)}</button>`).join('')}
      ${thiefLock ? '<span class="muted">도둑에게 기호를 빼앗김</span>' : ''}
      <button class="pass" data-act="pass" ${yourTurn && canPass('user') ? '' : 'disabled'} title="패스는 4번째 차례부터">패스${canPass('user') ? '' : ' (4번째 차례부터)'}</button></div>
      ${B.sel && B.sel.type === 'card' && isFree(B.hand.find(c => c.id === B.sel.id)) ? '<p class="muted">자유배치 카드: 적의 칸에도 놓을 수 있습니다.</p>' : ''}
    </section>`;
  } else {
    const r = B.result;
    const verdict = { win: r.ud === 0 ? '완벽한 승리!' : '승리!', lose: `패배 — 체력 −${r.dmg === Infinity ? '∞' : r.dmg}`, tie: r.ud === 0 ? '완벽한 무승부!' : '무승부', tieRematch: '동점 — 재경기', rematch: '둘 다 발산 — 재경기' }[r.outcome];
    const extra = '';
    const next = S.hp <= 0 ? '<button class="go" data-act="restart">처음부터 다시</button>'
      : r.outcome === 'rematch' || r.outcome === 'tieRematch' ? '<button class="go" data-act="rematch">재경기</button>'
      : S.grid === 5 && S.enemyIdx === 2 ? '<button class="go" data-act="treasure">보물방으로</button>'
      : '<button class="go" data-act="reward">보상 받기</button>';
    bottom = `<section class="panel result ${r.outcome}">
      <h2>${verdict}${extra}</h2>
      <div class="cmp"><div><span>나</span><strong>${fmtNum(r.uv).replace(/^\((.*)\)$/, '$1')}</strong><em>차이 ${fmtNum(r.ud)}</em><p class="expr">${exprLine(r.u.tokens)}</p></div>
      <div><span>${esc(en.name)}</span><strong>${fmtNum(r.ev).replace(/^\((.*)\)$/, '$1')}</strong><em>차이 ${fmtNum(r.ed)}</em><p class="expr">${exprLine(r.e.tokens)}</p></div></div>
      ${r.notes.map(n => `<p class="note">${esc(n)}</p>`).join('')}
      ${S.hp <= 0 ? '<p class="note bad">체력이 0이 되었습니다. 던전 공략 실패.</p>' : ''}
      ${next}
    </section>`;
  }

  return `${mapStrip()}${hpBar()}
  <section class="panel board">
    <div class="foeline"><div class="term sm">${fmtNum(en.terminal)}</div><div><b>${esc(en.name)}</b>${en.boss ? ' <span class="tag">보스</span>' : ''} <span class="muted">· ${theme.name} · 적 ${S.enemyIdx + 1}/3</span>
      ${en.boss ? `<div class="bossdesc">${esc(BOSSES[en.boss].desc)}</div>` : ''}</div></div>
    ${top}
    <div class="rowlabel"><span>적 수식</span>${showE && B.phase === 'place' ? `<span class="muted">현재 ${fmtNum(ePrev.value)}</span>` : ''}</div>
    <div class="cells enemy">${cellsRow('enemy')}</div>
    ${B.alert && B.phase === 'place' ? `<p class="alert" role="status">${esc(B.alert)}</p>` : ''}
    <div class="rowlabel"><span>내 수식</span>${B.phase === 'place' ? `<span class="muted">현재 ${fmtNum(uPrev.value)}${uPrev.zeroCount ? ` · 0 삽입 ${uPrev.zeroCount}번 주의` : ''}</span>` : ''}</div>
    <div class="cells mine">${cellsRow('user')}</div>
    ${B.log.length ? `<ul class="log">${B.log.map(l => `<li>${esc(l)}</li>`).join('')}</ul>` : ''}
  </section>
  ${bottom}`;
}

function renderReward() {
  const R = S.reward;
  const n = R.isBoss ? 2 : 1;
  let body = '';
  if (R.stage === 'menu') {
    const avail = R.offer.filter(rewardAvailable);
    const need = Math.min(2, avail.length);
    body = `<h2>보상 선택</h2><p class="muted">아래 네 가지 중 ${need}개를 고르세요. (${R.chosen.size}/${need})</p>
      <div class="choices">${R.offer.map(k => `<button class="choice ${R.chosen.has(k) ? 'on' : ''}" data-act="toggleReward" data-k="${k}" ${rewardAvailable(k) && (R.chosen.has(k) || R.chosen.size < need) ? '' : 'disabled'}><b>${REWARD_INFO[k].name}</b><p class="muted">${REWARD_INFO[k].desc(R)}</p></button>`).join('')}</div>
      <button class="go" data-act="confirmReward" ${R.chosen.size === need ? '' : 'disabled'}>확인</button>
      ${R.isBoss ? `<p class="muted">다음 그리드로 넘어가면 체력이 ${Math.round(S.maxHp * 0.6)} 회복됩니다.</p>` : ''}`;
  } else if (R.stage === 'cards') {
    body = `<h2>카드 선택</h2><p class="muted">상대 덱의 카드 중 ${R.need}장을 골라 덱에 넣으세요. (${R.picked.size}/${R.need}) · 덱 최대 ${DECK_MAX}장</p>
      <div class="hand">${R.used.map(c => cardChip(c, { act: 'pickCard', sel: R.picked.has(c.id) })).join('')}</div>
      <button class="go" data-act="confirmPick" ${R.picked.size === R.need ? '' : 'disabled'}>확인</button>`;
  } else if (R.stage === 'symbol') {
    body = `<h2>기호 선택</h2><p class="muted">다음 그리드 테마의 기호 하나를 얻습니다.</p><div class="row">${R.symbolOpts.map(o => `<button class="sym" data-act="takeSym" data-op="${o}">${opLabel(o)}</button>`).join('')}</div>`;
  } else if (R.stage === 'think') {
    const c = S.deck.find(x => x.id === R.sel);
    body = `<h2>강화 (${R.count + 1}/${n})</h2><p class="muted">효과를 줄 카드를 고르세요. 이미 효과가 있으면 바뀝니다. 효과는 무작위 3가지 중에서 고릅니다.</p>
      <div class="hand">${[...S.deck].sort((a, b) => a.value - b.value).map(x => cardChip(x, { act: 'thinkSel', sel: x.id === R.sel })).join('')}</div>
      ${c ? `<p class="muted">이번에 고를 수 있는 효과 3가지</p><div class="fxlist">${R.fxOpts.map(k => [k, EFFECTS[k]]).map(([k, v]) => `<button class="fxbtn" data-act="giveFx" data-fx="${k}"><b>${v.name}</b><span>${esc(v.desc)}</span></button>`).join('')}</div>` : ''}`;
  } else if (R.stage === 'remove') {
    body = `<h2>제거 (${R.count + 1}/${n})</h2><p class="muted">덱에서 뺄 카드를 누르세요. 빼고 싶은 카드가 없으면 건너뛰어도 됩니다.</p>
      <div class="hand">${[...S.deck].sort((a, b) => a.value - b.value).map(x => cardChip(x, { act: 'removeCard' })).join('')}</div>
      <button class="pass" data-act="skipStage">제거하지 않고 넘어가기</button>`;
  }
  return `${mapStrip()}${hpBar()}<section class="panel">${R.all && R.stage !== 'menu' ? '<p class="note">완벽한 계산! 네 가지 보상을 모두 받습니다.</p>' : ''}${body}</section>${deckPanel()}`;
}

function renderTitle() {
  return `<section class="panel"><h2>모드 선택</h2><p class="muted">시작 체력 200. 숫자 카드 3장과 기호 2개를 받고 출발합니다.</p>
    <div class="choices">${Object.entries(MODES).map(([k, m]) => `<button class="choice" data-act="start" data-mode="${k}"><b>${m.name}</b><p class="muted">${m.desc}</p></button>`).join('')}</div></section>`;
}

function render() {
  const tools = `<nav class="tools"><button class="${overlay === 'guide' ? 'on' : ''}" data-act="openGuide">튜토리얼</button><button class="${overlay === 'calc' ? 'on' : ''}" data-act="openCalc">계산기</button></nav>`;
  if (overlay) {
    app.innerHTML = tools + (overlay === 'guide' ? renderGuide(guideTab, BOSSES) : renderCalc(calc));
    return;
  }
  let html = tools;
  if (S.screen === 'title') html += renderTitle();
  else if (S.screen === 'grid') html += hpBar() + renderGrid();
  else if (S.screen === 'battle') html += renderBattle();
  else if (S.screen === 'reward') html += renderReward();
  else if (S.screen === 'victory') html += `${mapStrip()}<section class="panel end"><div class="chest" aria-hidden="true"></div><h2>보물방 도착!</h2><p>남은 체력 ${S.hp}/${S.maxHp}, 덱 ${S.deck.length}장으로 던전을 돌파했습니다.</p><button class="go" data-act="restart">새 탐험</button></section>`;
  app.innerHTML = html + (toast ? `<div class="toast" role="status">${esc(toast)}</div>` : '');
}

const A = {
  terminal: d => { S.terminal = +d.n; },
  enterGrid: () => { S.enemyIdx = 0; S.tieRematches = 0; startBattle(); },
  coin: () => { B.first = Math.random() < 0.5 ? 'user' : 'enemy'; B.phase = 'target'; addLog(`동전 던지기: ${B.first === 'user' ? '내가' : '적이'} 선공`); },
  order: d => {
    const ab = d.o === 'ab' ? [S.terminal, B.enemy.terminal] : [B.enemy.terminal, S.terminal];
    let op = pick(THEMES[B.enemy.theme].ops);
    if (!termOk(ab, op)) {
      addLog(`단말 오류! ${fmtNum(ab[0])} ${opLabel(op)} ${fmtNum(ab[1])}는 계산할 수 없어 적이 부호를 다시 고릅니다.`);
      op = pick(THEMES[B.enemy.theme].ops.filter(o => termOk(ab, o)));
    }
    setTarget(ab, op);
  },
  tOp: d => {
    const ab = B.termError ? B.termError.order : shuffle([S.terminal, B.enemy.terminal]);
    if (!termOk(ab, d.op)) { B.termError = { order: ab, op: d.op }; return; }
    B.termError = null;
    setTarget(ab, d.op);
  },
  selCard: d => { const id = +d.id; B.sel = B.sel?.id === id ? null : { type: 'card', id }; },
  selOp: d => { B.sel = B.sel?.op === d.op ? null : { type: 'op', op: d.op }; },
  cell: d => {
    if (B.phase !== 'place' || B.turn !== 'user' || !B.sel) return;
    const m = legalMoves('user').find(x => x.side === d.side && x.idx === +d.i && (B.sel.type === 'op' ? x.type === 'op' && x.op === B.sel.op : x.type === 'num' && x.card.id === B.sel.id));
    if (!m) { toast = '그 칸에는 놓을 수 없어요'; return; }
    doMove('user', m);
  },
  pass: () => { if (B.turn === 'user' && canPass('user')) pass('user'); },
  rematch: () => startBattle(),
  reward: () => startReward(),
  treasure: () => { S.screen = 'victory'; },
  restart: () => newRun(S.mode),
  start: d => { newRun(d.mode); S.screen = 'grid'; },
  toggleReward: d => { const R = S.reward; if (R.chosen.has(d.k)) R.chosen.delete(d.k); else if (R.chosen.size < 2) R.chosen.add(d.k); },
  confirmReward: () => { const R = S.reward; R.queue = R.offer.filter(k => R.chosen.has(k)); nextReward(); },
  pickCard: d => { const R = S.reward, id = +d.id; if (R.picked.has(id)) R.picked.delete(id); else if (R.picked.size < R.need) R.picked.add(id); },
  confirmPick: () => { const R = S.reward; R.used.filter(c => R.picked.has(c.id)).forEach(c => S.deck.push(mkCard(c.value, c.effect))); nextReward(); },
  takeSym: d => { S.symbols = sortOps([...S.symbols, d.op]); nextReward(); },
  thinkSel: d => { S.reward.sel = +d.id; },
  giveFx: d => {
    const R = S.reward;
    if (!R.fxOpts.includes(d.fx)) return;
    S.deck.find(c => c.id === R.sel).effect = d.fx;
    R.sel = null;
    if (++R.count >= (R.isBoss ? 2 : 1)) nextReward(); else R.fxOpts = shuffle(EFFECT_KEYS).slice(0, 3); // 다음 강화는 새로 3가지
  },
  skipStage: () => nextReward(),
  removeCard: d => { const R = S.reward; S.deck = S.deck.filter(c => c.id !== +d.id); if (++R.count >= (R.isBoss ? 2 : 1) || S.deck.length <= 1) nextReward(); },
};

// 두 번째 숫자가 0인데 ÷를 고르는 것처럼 목표 숫자가 발산하면 단말 오류
const termOk = ([a, b], op) => Number.isFinite(targetRaw(a, op, b));

function setTarget([a, b], op) {
  B.target = evaluateTarget(a, op, b);
  B.targetExpr = op === '√' ? `${fmtNum(a)}√${fmtNum(b)}` : `${fmtNum(a)} ${opLabel(op)} ${fmtNum(b)}`;
  addLog(`목표 숫자: ${B.targetExpr} = ${fmtNum(B.target)}`);
  B.phase = 'place';
  B.turn = B.first;
  if (B.turn === 'enemy') scheduleEnemy();
}

A.openGuide = () => { overlay = overlay === 'guide' ? null : 'guide'; };
A.openCalc = () => { overlay = overlay === 'calc' ? null : 'calc'; };
A.closeOverlay = () => { overlay = null; };
A.guideTab = d => { guideTab = d.tab; };
for (const [k, fn] of Object.entries(calcActions)) A[k] = (d, el) => fn(calc, d, el);

app.addEventListener('change', e => {
  const el = e.target.closest('select[data-act], input[data-act]');
  if (!el) return;
  A[el.dataset.act]?.(el.dataset, el);
  render();
});

app.addEventListener('click', e => {
  const el = e.target.closest('[data-act]');
  if (!el || el.disabled || el.tagName === 'SELECT' || el.tagName === 'INPUT') return;
  toast = '';
  A[el.dataset.act]?.(el.dataset, el);
  render();
});

newRun();
render();
