import { evaluate, evaluateTarget, damageOf, EFFECTS, isFree, round2, fmtNum, opLabel, cellValue } from './engine.js';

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
  punisher: { name: '징벌자', desc: '당신 수식에 0이 강제로 들어가면 받는 데미지가 2배.' },
  heron: { name: '헤론', desc: '당신 수식의 제곱에 음수가 들어 있으면 받는 데미지가 2배.' },
  fortress: { name: '성채지기', desc: '보스 수식칸 중 3칸이 고정 칸이라 자유배치 카드를 놓을 수 없다.' },
  reverser: { name: '역행자', desc: '계산 직전에 양쪽 수식을 좌우로 뒤집는다.' },
  inflation: { name: '인플레이션', desc: '후공이 카드를 놓을 때마다 목표 숫자가 1씩 커진다.' },
  fog: { name: '안개', desc: '보스의 수식칸이 계산 전까지 보이지 않는다.' },
  prime: { name: '소수 수집가', desc: '당신은 절댓값이 2·3·5·7인 숫자 카드만 낼 수 있다(그런 카드가 없으면 해제).' },
  teacher: { name: '수학 선생', desc: '당신의 최종 숫자가 정수가 아니면 무조건 패배한다.' },
};
const ENEMY_NAMES = ['떠돌이 계산원', '숫자 도굴꾼', '부호 상인', '나머지 수집가', '소수점 유령', '자릿수 기사', '등호 파수꾼', '분모 거인'];

let S; // 런 전체 상태
let B; // 현재 전투 상태
let toast = '';

function newRun() {
  S = {
    hp: 30, maxHp: 30, grid: 1,
    deck: shuffle(range(0, 9)).slice(0, 3).map(v => mkCard(v)),
    symbols: sortOps(shuffle(['+', '-', '×', '÷']).slice(0, 2)),
    enemyCellBonus: 0,
    bossOrder: shuffle(Object.keys(BOSSES)).slice(0, 5),
    enemies: null, enemyIdx: 0, terminal: null, screen: 'grid', reward: null, pendingGrid: null,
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
const handOf = a => (a === 'user' ? S.deck.filter(c => !B.userUsed.has(c.id)) : B.enemy.cards.filter(c => !B.enemyUsed.has(c.id)));

function startBattle() {
  const enemy = S.enemies[S.enemyIdx];
  const n = S.grid + 3;
  B = {
    enemy, phase: 'coin', first: null, turn: null, target: null, targetExpr: '',
    userCells: emptyCells(n), enemyCells: emptyCells(n + S.enemyCellBonus),
    fortress: new Set(), userUsed: new Set(), enemyUsed: new Set(),
    placements: { user: 0, enemy: 0 }, passStreak: 0, sel: null, log: [], result: null, thinking: false,
  };
  if (enemy.boss === 'fortress') shuffle(range(0, B.enemyCells.length - 1)).slice(0, 3).forEach(i => B.fortress.add(i));
  S.screen = 'battle';
}

function opsOf(actor) {
  if (actor === 'enemy') return THEMES[B.enemy.theme].ops;
  if (bossIs('thief') && B.placements[second()] < 2) return [];
  return S.symbols;
}

function blockedFor(actor, side, i) {
  if (side === actor) return false;
  const cell = cellsOf(side)[i];
  if (cell.kind === 'num' && cell.cards.some(x => x.card.effect === 'fixed')) return true;
  return side === 'enemy' && B.fortress.has(i);
}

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
    mine.forEach((cell, i) => { if (cell.kind === 'empty' || (isFree(c) && cell.kind === 'num')) moves.push({ type: 'num', card: c, side: actor, idx: i }); });
    if (isFree(c)) theirs.forEach((cell, i) => { if (cell.kind !== 'op' && !blockedFor(actor, other(actor), i)) moves.push({ type: 'num', card: c, side: other(actor), idx: i }); });
  }
  for (const op of opsOf(actor)) mine.forEach((cell, i) => { if (cell.kind === 'empty') moves.push({ type: 'op', op, side: actor, idx: i }); });
  return moves;
}

function applyMove(u, e, m, actor) {
  const arr = m.side === 'user' ? u : e;
  const cell = arr[m.idx];
  let nc;
  if (m.type === 'op') nc = { kind: 'op', op: m.op, by: actor };
  else if (cell.kind === 'empty') nc = { kind: 'num', cards: [{ card: m.card, mode: 'base', by: actor }] };
  else nc = { kind: 'num', cards: [...cell.cards, { card: m.card, mode: m.card.effect === 'freeSum' ? 'sum' : 'diff', by: actor }] };
  const copy = [...arr];
  copy[m.idx] = nc;
  return m.side === 'user' ? { u: copy, e } : { u, e: copy };
}

function doMove(actor, m) {
  const r = applyMove(B.userCells, B.enemyCells, m, actor);
  B.userCells = r.u; B.enemyCells = r.e;
  if (m.type === 'num') (actor === 'user' ? B.userUsed : B.enemyUsed).add(m.card.id);
  B.placements[actor]++;
  B.passStreak = 0;
  B.sel = null;
  const who = actor === 'user' ? '나' : B.enemy.name;
  const what = m.type === 'op' ? `기호 ${opLabel(m.op)}` : `숫자 ${fmtNum(m.card.value)}`;
  const where = m.side === actor ? '' : ' (상대 칸에 자유배치)';
  addLog(`${who}: ${what}${where}`);
  if (bossIs('inflation') && actor === second()) { B.target = round2(B.target + 1); addLog(`인플레이션! 목표 숫자 → ${fmtNum(B.target)}`); }
  afterAction(actor);
}

function pass(actor) {
  B.passStreak++;
  B.sel = null;
  addLog(`${actor === 'user' ? '나' : B.enemy.name}: 패스`);
  if (B.passStreak >= 2) return endPlacement();
  afterAction(actor);
}

function afterAction(actor) {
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
  const dist = cells => Math.abs(evaluate(cells).value - T);
  const curE = dist(B.enemyCells), curU = dist(B.userCells);
  const passScore = curE - 0.4 * curU;
  const moves = legalMoves('enemy', true);
  const hand = handOf('enemy');
  let best = null, bestScore = Infinity;
  for (const m of moves) {
    const { u, e } = applyMove(B.userCells, B.enemyCells, m, 'enemy');
    const eD = m.side === 'enemy' ? dist(e) : curE;
    const uD = m.side === 'user' ? dist(u) : curU;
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
  return best && bestScore < passScore - 1e-6 ? best : null;
}

function endPlacement() {
  B.phase = 'result';
  B.turn = null;
  let uc = B.userCells, ec = B.enemyCells;
  if (bossIs('reverser')) { uc = [...uc].reverse(); ec = [...ec].reverse(); }
  const u = evaluate(uc), e = evaluate(ec);
  let uv = u.value, ev = e.value;
  const notes = [];
  if (bossIs('taxman')) {
    const d = Math.floor(Math.abs(uv)) % 10;
    if (d) { uv = round2(uv - Math.sign(uv) * d); ev = round2(ev + d); notes.push(`세금징수인이 일의 자리 ${d}를 가져갔습니다.`); }
  }
  if (bossIs('negHater') && ev < 0) { ev = -ev; notes.push('음수혐오자가 자기 숫자에 절댓값을 씌웠습니다.'); }
  const T = B.target;
  const ud = round2(Math.abs(uv - T)), ed = round2(Math.abs(ev - T));
  let outcome = ud < ed ? 'win' : ud > ed ? 'lose' : 'tie';
  if (bossIs('teacher') && !Number.isInteger(uv)) { outcome = 'lose'; notes.push('수학 선생: 정수가 아니므로 패배!'); }
  let dmg = 0;
  if (outcome === 'lose') {
    dmg = damageOf(uv, T);
    if (bossIs('punisher') && u.zeroInserted) { dmg *= 2; notes.push('징벌자: 0이 강제로 들어가 데미지 2배.'); }
    if (bossIs('heron') && u.negPower) { dmg *= 2; notes.push('헤론: 음수가 든 제곱이 있어 데미지 2배.'); }
  }
  if (u.zeroInserted) { S.enemyCellBonus++; notes.push('내 수식에 0이 강제로 들어갔습니다 → 이후 모든 적의 수식칸 +1.'); }
  for (const r of u.remainders) notes.push(`내 나눗셈 나머지 ${fmtNum(r.rem)} → ${r.thrifty ? '+' : '−'}${Math.abs(r.ri)} (${r.thrifty ? '알뜰살뜰' : '흥청망청'})`);
  S.hp = Math.max(0, S.hp - dmg);
  B.result = { u, e, uv, ev, ud, ed, outcome, dmg, notes };
}

/* ───────── 보상 ───────── */
function startReward() {
  const isBoss = S.enemyIdx === 2;
  const used = B.enemy.cards.filter(c => B.enemyUsed.has(c.id));
  S.reward = { stage: 'pick', isBoss, options: used, need: Math.min(isBoss ? 3 : 2, used.length), picked: new Set(), count: 0, sel: null, symbolOpts: [] };
  if (isBoss && S.grid < 5) {
    S.pendingGrid = makeGrid(S.grid + 1);
    const ops = new Set(S.pendingGrid.flatMap(en => THEMES[en.theme].ops));
    S.reward.symbolOpts = OP_ORDER.filter(o => ops.has(o) && !S.symbols.includes(o));
  }
  if (S.reward.need === 0) S.reward.stage = 'choice';
  S.screen = 'reward';
}

function advance() {
  S.reward = null;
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
  const fx = c.effect ? EFFECTS[c.effect].name : '';
  const cls = ['card', c.value < 0 ? 'neg' : '', c.effect ? 'fx' : '', opts.sel ? 'sel' : '', opts.dim ? 'dim' : ''].join(' ');
  const attrs = opts.act ? `data-act="${opts.act}" data-id="${c.id}"` : '';
  return `<button class="${cls}" ${attrs} ${opts.act ? '' : 'tabindex="-1"'} title="${esc(fx ? EFFECTS[c.effect].desc : '')}"><b>${fmtNum(c.value)}</b>${fx ? `<small>${fx}</small>` : ''}</button>`;
}

function hpBar() {
  const pct = Math.round((S.hp / S.maxHp) * 100);
  return `<div class="hp"><span>체력 ${S.hp}/${S.maxHp}</span><i style="width:${pct}%"></i></div>`;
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
  return `<section class="panel"><h3>내 덱 (${S.deck.length}장)</h3><div class="hand">${[...S.deck].sort((a, b) => a.value - b.value).map(c => cardChip(c)).join('')}</div>
  <h3>기호</h3><div class="hand">${S.symbols.map(o => `<span class="sym static">${opLabel(o)}</span>`).join('')}</div></section>`;
}

function cellHtml(cell, side, i) {
  const fogged = side === 'enemy' && bossIs('fog') && B.phase !== 'result' && cell.kind !== 'empty';
  const fortress = side === 'enemy' && B.fortress.has(i);
  let inner = '·', cls = 'cell';
  if (fogged) { inner = '?'; cls += ' fog'; }
  else if (cell.kind === 'op') { inner = opLabel(cell.op); cls += ' op'; }
  else if (cell.kind === 'num') {
    inner = fmtNum(cellValue(cell));
    cls += ' num';
    if (cell.cards.length > 1) inner += `<small>${cell.cards.map(x => fmtNum(x.card.value)).join(' ')}</small>`;
    if (cell.cards.some(x => x.by !== side)) cls += ' sab';
    if (cell.cards.some(x => x.card.effect === 'fixed')) cls += ' fixed';
  }
  if (fortress) cls += ' fixed';
  let ok = false;
  if (B.phase === 'place' && B.turn === 'user' && B.sel) {
    ok = legalMoves('user').some(m => m.side === side && m.idx === i && (B.sel.type === 'op' ? m.type === 'op' && m.op === B.sel.op : m.type === 'num' && m.card.id === B.sel.id));
  }
  return `<button class="${cls} ${ok ? 'ok' : ''}" data-act="cell" data-side="${side}" data-i="${i}" aria-label="${side === 'user' ? '내' : '적'} ${i + 1}번 칸">${inner}</button>`;
}

function exprLine(tokens) {
  if (!tokens.length) return '<span class="muted">(빈 수식 = 0)</span>';
  return tokens.map(t => (t.t === 'op' ? `<span class="o">${opLabel(t.op)}</span>` : t.inserted ? '<span class="z">0</span>' : `<span>${fmtNum(t.v)}</span>`)).join(' ');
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
      : `<p><b>적이 선공</b>입니다. 두 단말 숫자(${fmtNum(a)}, ${fmtNum(b)}) 사이에 들어갈 부호를 고르세요. 적은 동시에 순서를 정합니다.</p>
         <div class="row">${theme.ops.map(o => `<button class="go sm" data-act="tOp" data-op="${o}">${opLabel(o)}</button>`).join('')}</div>`;
  } else {
    top = `<div class="target"><span>목표 숫자</span><strong>${fmtNum(B.target)}</strong><em>${B.targetExpr}</em></div>`;
  }

  const uPrev = evaluate(B.userCells), ePrev = evaluate(B.enemyCells);
  const showE = !(bossIs('fog') && B.phase !== 'result');
  const yourTurn = B.phase === 'place' && B.turn === 'user';
  const thiefLock = bossIs('thief') && B.phase === 'place' && opsOf('user').length === 0;
  const status = B.phase !== 'place' ? '' : yourTurn ? '내 차례 — 카드를 고른 뒤 칸을 누르세요' : `${esc(en.name)} 생각 중…`;

  let bottom = '';
  if (B.phase === 'place' || B.phase === 'target' || B.phase === 'coin') {
    const hand = handOf('user').sort((a, b) => a.value - b.value);
    const playable = new Set(legalMoves('user').filter(m => m.type === 'num').map(m => m.card.id));
    bottom = `<section class="panel tray">
      <div class="trayhead"><h3>손패</h3><span class="muted">${status}</span></div>
      <div class="hand">${hand.map(c => cardChip(c, { act: yourTurn && playable.has(c.id) ? 'selCard' : null, sel: B.sel?.id === c.id, dim: !playable.has(c.id) })).join('') || '<span class="muted">남은 숫자 없음</span>'}</div>
      <div class="hand">${S.symbols.map(o => `<button class="sym ${B.sel?.op === o ? 'sel' : ''}" data-act="selOp" data-op="${o}" ${yourTurn && !thiefLock ? '' : 'disabled'}>${opLabel(o)}</button>`).join('')}
      ${thiefLock ? '<span class="muted">도둑에게 기호를 빼앗김</span>' : ''}
      <button class="pass" data-act="pass" ${yourTurn ? '' : 'disabled'}>패스</button></div>
      ${B.sel && B.sel.type === 'card' && isFree(S.deck.find(c => c.id === B.sel.id)) ? '<p class="muted">자유배치 카드: 적의 칸에도 놓을 수 있습니다.</p>' : ''}
    </section>`;
  } else {
    const r = B.result;
    const verdict = { win: '승리!', lose: `패배 — 체력 −${r.dmg}`, tie: '무승부 — 재경기' }[r.outcome];
    const next = S.hp <= 0 ? '<button class="go" data-act="restart">처음부터 다시</button>'
      : r.outcome === 'tie' ? '<button class="go" data-act="rematch">재경기</button>'
      : S.grid === 5 && S.enemyIdx === 2 ? '<button class="go" data-act="treasure">보물방으로</button>'
      : '<button class="go" data-act="reward">보상 받기</button>';
    bottom = `<section class="panel result ${r.outcome}">
      <h2>${verdict}</h2>
      <div class="cmp"><div><span>나</span><strong>${fmtNum(r.uv)}</strong><em>차이 ${fmtNum(r.ud)}</em><p class="expr">${exprLine(r.u.tokens)}</p></div>
      <div><span>${esc(en.name)}</span><strong>${fmtNum(r.ev)}</strong><em>차이 ${fmtNum(r.ed)}</em><p class="expr">${exprLine(r.e.tokens)}</p></div></div>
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
    <div class="cells enemy">${B.enemyCells.map((c, i) => cellHtml(c, 'enemy', i)).join('')}</div>
    <div class="rowlabel"><span>내 수식</span>${B.phase === 'place' ? `<span class="muted">현재 ${fmtNum(uPrev.value)}${uPrev.zeroInserted ? ' · 0 삽입 주의' : ''}</span>` : ''}</div>
    <div class="cells mine">${B.userCells.map((c, i) => cellHtml(c, 'user', i)).join('')}</div>
    ${B.log.length ? `<ul class="log">${B.log.map(l => `<li>${esc(l)}</li>`).join('')}</ul>` : ''}
  </section>
  ${bottom}`;
}

function renderReward() {
  const R = S.reward;
  let body = '';
  if (R.stage === 'pick') {
    body = `<h2>카드 획득</h2><p class="muted">상대가 사용한 카드 중 ${R.need}장을 골라 덱에 넣으세요. (${R.picked.size}/${R.need})</p>
      <div class="hand">${R.options.map(c => cardChip(c, { act: 'pickCard', sel: R.picked.has(c.id) })).join('')}</div>
      <button class="go" data-act="confirmPick" ${R.picked.size === R.need ? '' : 'disabled'}>확인</button>`;
  } else if (R.stage === 'choice') {
    const n = R.isBoss ? 2 : 1;
    body = `<h2>보상 선택</h2><div class="choices">
      ${R.isBoss ? (R.symbolOpts.length ? `<div class="choice"><b>기호 선택</b><p class="muted">다음 그리드 테마의 기호 하나를 얻습니다.</p><div class="row">${R.symbolOpts.map(o => `<button class="sym" data-act="takeSym" data-op="${o}">${opLabel(o)}</button>`).join('')}</div></div>` : '')
        : `<button class="choice" data-act="rest"><b>휴식</b><p class="muted">체력 ${Math.round(S.maxHp * 0.1)} 회복</p></button>`}
      <button class="choice" data-act="think"><b>사고</b><p class="muted">카드 ${n}장에 원하는 효과 부여</p></button>
      <button class="choice" data-act="remove" ${S.deck.length > n ? '' : 'disabled'}><b>제거</b><p class="muted">카드 ${n}장 제거</p></button>
    </div>${R.isBoss ? `<p class="muted">다음 그리드로 넘어가면 체력이 ${Math.round(S.maxHp * 0.6)} 회복됩니다.</p>` : ''}`;
  } else if (R.stage === 'think') {
    const c = S.deck.find(x => x.id === R.sel);
    body = `<h2>사고 (${R.count + 1}/${R.isBoss ? 2 : 1})</h2><p class="muted">효과를 줄 카드를 고르세요. 이미 효과가 있으면 바뀝니다.</p>
      <div class="hand">${[...S.deck].sort((a, b) => a.value - b.value).map(x => cardChip(x, { act: 'thinkSel', sel: x.id === R.sel })).join('')}</div>
      ${c ? `<div class="fxlist">${Object.entries(EFFECTS).map(([k, v]) => `<button class="fxbtn" data-act="giveFx" data-fx="${k}"><b>${v.name}</b><span>${esc(v.desc)}</span></button>`).join('')}</div>` : ''}`;
  } else if (R.stage === 'remove') {
    body = `<h2>제거 (${R.count + 1}/${R.isBoss ? 2 : 1})</h2><p class="muted">덱에서 뺄 카드를 누르세요.</p>
      <div class="hand">${[...S.deck].sort((a, b) => a.value - b.value).map(x => cardChip(x, { act: 'removeCard' })).join('')}</div>`;
  }
  return `${mapStrip()}${hpBar()}<section class="panel">${body}</section>${deckPanel()}`;
}

function render() {
  let html = '';
  if (S.screen === 'grid') html = hpBar() + renderGrid();
  else if (S.screen === 'battle') html = renderBattle();
  else if (S.screen === 'reward') html = renderReward();
  else if (S.screen === 'victory') html = `${mapStrip()}<section class="panel end"><div class="chest" aria-hidden="true"></div><h2>보물방 도착!</h2><p>남은 체력 ${S.hp}/${S.maxHp}, 덱 ${S.deck.length}장으로 던전을 돌파했습니다.</p><button class="go" data-act="restart">새 탐험</button></section>`;
  app.innerHTML = html + (toast ? `<div class="toast" role="status">${esc(toast)}</div>` : '');
}

const A = {
  terminal: d => { S.terminal = +d.n; },
  enterGrid: () => { S.enemyIdx = 0; startBattle(); },
  coin: () => { B.first = Math.random() < 0.5 ? 'user' : 'enemy'; B.phase = 'target'; addLog(`동전 던지기: ${B.first === 'user' ? '내가' : '적이'} 선공`); },
  order: d => setTarget(d.o === 'ab' ? [S.terminal, B.enemy.terminal] : [B.enemy.terminal, S.terminal], pick(THEMES[B.enemy.theme].ops)),
  tOp: d => setTarget(shuffle([S.terminal, B.enemy.terminal]), d.op),
  selCard: d => { const id = +d.id; B.sel = B.sel?.id === id ? null : { type: 'card', id }; },
  selOp: d => { B.sel = B.sel?.op === d.op ? null : { type: 'op', op: d.op }; },
  cell: d => {
    if (B.phase !== 'place' || B.turn !== 'user' || !B.sel) return;
    const m = legalMoves('user').find(x => x.side === d.side && x.idx === +d.i && (B.sel.type === 'op' ? x.type === 'op' && x.op === B.sel.op : x.type === 'num' && x.card.id === B.sel.id));
    if (!m) { toast = '그 칸에는 놓을 수 없어요'; return; }
    doMove('user', m);
  },
  pass: () => { if (B.turn === 'user') pass('user'); },
  rematch: () => startBattle(),
  reward: () => startReward(),
  treasure: () => { S.screen = 'victory'; },
  restart: () => newRun(),
  pickCard: d => { const R = S.reward, id = +d.id; if (R.picked.has(id)) R.picked.delete(id); else if (R.picked.size < R.need) R.picked.add(id); },
  confirmPick: () => { const R = S.reward; R.options.filter(c => R.picked.has(c.id)).forEach(c => S.deck.push(mkCard(c.value, c.effect))); R.stage = 'choice'; },
  rest: () => { S.hp = Math.min(S.maxHp, S.hp + Math.round(S.maxHp * 0.1)); advance(); },
  takeSym: d => { S.symbols = sortOps([...S.symbols, d.op]); advance(); },
  think: () => { S.reward.stage = 'think'; S.reward.count = 0; S.reward.sel = null; },
  thinkSel: d => { S.reward.sel = +d.id; },
  giveFx: d => { const R = S.reward; S.deck.find(c => c.id === R.sel).effect = d.fx; R.sel = null; if (++R.count >= (R.isBoss ? 2 : 1)) advance(); },
  remove: () => { S.reward.stage = 'remove'; S.reward.count = 0; },
  removeCard: d => { const R = S.reward; S.deck = S.deck.filter(c => c.id !== +d.id); if (++R.count >= (R.isBoss ? 2 : 1) || S.deck.length <= 1) advance(); },
};

function setTarget([a, b], op) {
  B.target = evaluateTarget(a, op, b);
  B.targetExpr = op === '√' ? `${fmtNum(a)}√${fmtNum(b)}` : `${fmtNum(a)} ${opLabel(op)} ${fmtNum(b)}`;
  addLog(`목표 숫자: ${B.targetExpr} = ${fmtNum(B.target)}`);
  B.phase = 'place';
  B.turn = B.first;
  if (B.turn === 'enemy') scheduleEnemy();
}

app.addEventListener('click', e => {
  const el = e.target.closest('[data-act]');
  if (!el || el.disabled) return;
  toast = '';
  A[el.dataset.act]?.(el.dataset);
  render();
});

newRun();
render();
