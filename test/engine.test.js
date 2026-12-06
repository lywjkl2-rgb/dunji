import test from 'node:test';
import assert from 'node:assert/strict';
import { evaluate, evaluateTarget, damageOf, concat, activeEffect, targetRaw, tokensToString } from '../src/engine.js';

let id = 0;
const card = (value, effect = null) => ({ id: ++id, value, effect });
const N = (value, effect) => ({ kind: 'num', cards: [{ card: card(value, effect), mode: 'base' }] });
const O = op => ({ kind: 'op', op });
const E = () => ({ kind: 'empty' });
const val = (...cells) => evaluate(cells).value;

test('기본 사칙연산과 우선순위', () => {
  assert.equal(val(N(3), O('+'), N(4)), 7);
  assert.equal(val(N(2), O('+'), N(3), O('×'), N(4)), 14);
  assert.equal(val(N(7), O('÷'), N(2)), 3.5);
  assert.equal(val(N(1), O('÷'), N(3)), 0.33);
});

test('빈칸은 지우고 계산', () => {
  assert.equal(val(N(3), E(), O('+'), N(4)), 7);
  assert.equal(val(E(), E()), 0);
});

test('숫자 이어붙이기', () => {
  assert.equal(val(N(3), N(4)), 34);
  assert.equal(val(N(3), N(-4)), -1);
  assert.equal(val(N(-4), N(3)), -43);
  assert.equal(concat(5, 13), 513);
  assert.equal(val(N(1), E(), N(2), N(3)), 123);
});

test('제곱: 오른쪽부터, 바로 뒤 숫자(병합 포함)만 지수', () => {
  assert.equal(val(N(2), O('^'), N(3), O('^'), N(2)), 512);
  assert.equal(val(N(2), O('^'), N(3), N(-4)), 4); // 음수 카드는 빼기처럼: 2^3 − 4
  assert.equal(val(N(2), O('^'), N(3), O('+'), N(1)), 9);
  assert.equal(val(N(2), O('^'), N(1), N(-2)), 0); // 2^1 − 2 (지수는 카드 하나)
  const r = evaluate([N(-2), O('^'), N(2)]);
  assert.equal(r.value, 4);
  assert.equal(r.negPower, true);
});

test('루트: 앞 숫자는 지수, 음수는 허수→0', () => {
  assert.equal(val(N(3), O('√'), N(8)), 2);
  assert.equal(val(N(3), O('√'), N(4)), 1.59);
  assert.equal(val(O('√'), N(9)), 3);
  assert.equal(val(N(2), O('+'), O('√'), N(-4)), 2);
  assert.equal(val(N(3), O('×'), O('√'), N(-4)), 0);
  assert.equal(val(N(3), O('√'), N(-8)), -2);
  assert.equal(val(O('√'), O('√'), N(16)), 2);
  assert.equal(val(O('√'), N(4), N(-2)), 0); // √4 − 2: 음수 카드는 루트 안에 안 들어감
  assert.equal(val(N(3), O('√'), N(8), N(-1)), 1); // ³√8 − 1
  assert.equal(evaluate([N(2), O('+'), O('√'), N(4)]).zeroInserted, false);
});

test('연속 기호·끝 기호에는 0 삽입', () => {
  let r = evaluate([N(3), O('+'), O('×'), N(4)]);
  assert.equal(r.value, 3);
  assert.equal(r.zeroInserted, true);
  r = evaluate([N(5), O('+')]);
  assert.equal(r.value, 5);
  assert.equal(r.zeroInserted, true);
  r = evaluate([O('-'), N(3)]);
  assert.equal(r.value, -3);
  assert.equal(r.zeroInserted, true);
  assert.equal(val(N(4), O('√'), O('+'), N(1)), 1);
});

test('0으로 나누면 발산, 부정형은 0', () => {
  let r = evaluate([N(4), O('÷'), N(0)]);
  assert.equal(r.value, Infinity);
  assert.equal(r.diverged, true);
  assert.equal(val(N(-4), O('÷'), N(0)), -Infinity);
  assert.equal(val(N(4), O('÷'), N(0), O('×'), N(0)), 0); // ∞ × 0
  assert.equal(val(N(4), O('÷'), N(0), O('-'), N(4), O('÷'), N(0)), 0); // ∞ − ∞
  assert.equal(val(N(0), O('^'), N(-1)), Infinity);
  assert.equal(damageOf(Infinity, 3), Infinity);
  assert.equal(evaluateTarget(7, '÷', 0), 0);
});

test('양수지향·음수지향', () => {
  assert.equal(val(N(-4, 'pos')), 4);
  assert.equal(val(N(4, 'neg')), -4);
  assert.equal(val(N(3), N(-4, 'pos')), 34);
});

test('자유배치 합/차', () => {
  const sum = { kind: 'num', cards: [{ card: card(3), mode: 'base' }, { card: card(5, 'freeSum'), mode: 'sum' }] };
  const diff = { kind: 'num', cards: [{ card: card(3), mode: 'base' }, { card: card(5, 'freeDiff'), mode: 'diff' }] };
  assert.equal(val(sum), 8);
  assert.equal(val(diff), -2); // 기존 3 − 차 5
  // 차: (기존 숫자) − (자유배치 카드). 기존 9 위에 차 4 → 9 − 4 = 5
  assert.equal(val({ kind: 'num', cards: [{ card: card(9), mode: 'base' }, { card: card(4, 'freeDiff'), mode: 'diff' }] }), 5);
  // 빈칸에 놓인 합/차 카드는 평범한 숫자
  assert.equal(val(N(5), N(4, 'freeSum')), 54);
  const big = { kind: 'num', cards: [{ card: card(9), mode: 'base' }, { card: card(4, 'freeSum'), mode: 'sum' }] };
  assert.equal(val(N(5), big), 513);
});

test('목표 숫자', () => {
  assert.equal(evaluateTarget(3, '√', 8), 2);
  assert.equal(evaluateTarget(2, '√', -5), 0);
  assert.equal(evaluateTarget(4, '-', 9), -5);
  assert.equal(evaluateTarget(2, '^', 3), 8);
});

test('데미지', () => {
  assert.equal(damageOf(10.7, 3), 7);
  assert.equal(damageOf(-2.5, 3), 5);
  assert.equal(damageOf(3.4, 3), 0);
});

const stack = (...entries) => ({ kind: 'num', cards: entries.map(([v, effect, mode]) => ({ card: card(v, effect), mode })) });

test('특수효과 겹치기: 맨 위 카드 효과만 발동', () => {
  // 양수지향 −4 위에 자유배치(합) 2 → 밑의 양수지향 꺼짐: −4 + 2
  assert.equal(val(stack([-4, 'pos', 'base'], [2, 'freeSum', 'sum'])), -2);
  // 음수지향 2 위에 반전 → 음수지향 꺼지고 2의 부호만 뒤집혀 −2
  assert.equal(val(N(7), O('÷'), stack([2, 'neg', 'base'], [9, 'invert', 'effect'])), -3.5);
  // 고정 위에 침식 → 고정 꺼짐
  assert.equal(activeEffect(stack([5, 'fixed', 'base'], [1, 'erode', 'effect'])), 'erode');
});

test('자유배치 카드를 빈칸에 놓으면 평범한 숫자', () => {
  assert.equal(val(N(6, 'invert')), 6);
  assert.equal(activeEffect(N(6, 'invert')), null);
  assert.equal(activeEffect(N(6, 'pos')), 'pos');
});

test('효과만 주는 자유배치는 숫자를 바꾸지 않고, 침식 누적값 반영', () => {
  assert.equal(val(stack([8, null, 'base'], [3, 'mirror', 'effect'])), 8);
  const eroded = stack([8, null, 'base'], [3, 'erode', 'effect']);
  eroded.adj = -2;
  assert.equal(val(eroded), 6);
  assert.equal(val(N(3), stack([4, null, 'base'], [1, 'invert', 'effect'])), -1); // 3, −4 → −1
});

test('단말 오류 판정용 원래 목표값', () => {
  assert.equal(targetRaw(7, '÷', 0), Infinity);
  assert.equal(targetRaw(0, '÷', 7), 0);
  assert.equal(targetRaw(0, '^', -2), Infinity);
});

test('괄호(규칙 준수): 칸 사이에 놓이고 안쪽부터 계산', () => {
  // 2 + 3 × 4 에서 (2 + 3) → 틈 0 과 틈 3
  assert.equal(evaluate([N(2), O('+'), N(3), O('×'), N(4)], { open: 0, close: 3 }).value, 20);
  assert.equal(evaluate([N(2), O('+'), N(3), O('×'), N(4)], { open: 2, close: 5 }).value, 14);
  // 괄호 결과는 숫자 하나: 3 (4 + 5) → 3과 9를 이어붙여 39
  assert.equal(evaluate([N(3), N(4), O('+'), N(5)], { open: 1, close: 4 }).value, 39);
  // 괄호 안이 기호로 시작하면 0 삽입
  const r = evaluate([N(3), O('+'), O('×'), N(4)], { open: 2, close: 4 });
  assert.equal(r.value, 3); // 3 + (0 × 4)
  assert.equal(r.zeroInserted, true);
  // 빈칸만 든 괄호는 없는 것으로
  assert.equal(evaluate([N(1), E(), N(2)], { open: 1, close: 2 }).value, 12);
  // 루트·제곱 뒤 괄호는 숫자 하나로
  assert.equal(evaluate([O('√'), N(4), O('+'), N(5)], { open: 1, close: 4 }).value, 3);
  assert.equal(evaluate([N(2), O('^'), N(1), O('+'), N(2)], { open: 2, close: 5 }).value, 8);
  assert.equal(tokensToString(evaluate([N(2), O('+'), N(3)], { open: 0, close: 3 }).tokens), '( 2 + 3 )');
});

test('^ 뒤 − 와 숫자는 음의 지수', () => {
  let r = evaluate([N(2), O('^'), O('-'), N(3)]);
  assert.equal(r.value, 0.13); // 2^(−3) = 0.125
  assert.equal(r.zeroInserted, false);
  assert.equal(r.negPower, true);
  assert.equal(val(N(2), O('^'), O('-'), N(1), N(2), O('+'), N(1)), 1); // 2^(−12) + 1
  assert.equal(val(N(3), O('-'), O('-'), N(2)), 1); // ^가 아니면 기존대로 3 − 0 − 2
  r = evaluate([N(2), O('^'), O('-')]);
  assert.equal(r.zeroCount, 2); // 2 ^ 0 − 0
});

test('0 삽입 횟수: (+) 는 2번', () => {
  const r = evaluate([N(3), O('+'), N(4), O('+')], { open: 3, close: 4 }); // 3 + 4 (+)
  assert.equal(r.zeroCount, 2);
  assert.equal(evaluate([N(5), O('+')]).zeroCount, 1);
});

test('허수 루트 개수(헤론)와 ^+ 는 0 삽입', () => {
  assert.equal(evaluate([O('√'), N(-4), O('+'), O('√'), N(-9)]).imagRoots, 2);
  assert.equal(evaluate([N(3), O('√'), N(-8)]).imagRoots, 0); // 세제곱근은 실수
  assert.equal(evaluate([O('√'), N(4)]).imagRoots, 0);
  const r = evaluate([N(2), O('^'), O('+'), N(3)]); // 2 ^ 0 + 3
  assert.equal(r.value, 4);
  assert.equal(r.zeroCount, 1);
});

test('숫자 뒤 음수 카드는 빼기 기호처럼(우선순위도 빼기)', () => {
  assert.equal(val(N(6), O('×'), N(2), N(-2, 'neg'), N(0)), -8); // 6 × 2 − 20
  assert.equal(val(N(6), O('×'), N(2), N(2, 'neg'), N(0)), -8); // 음수지향으로 음수가 된 카드도 같음
  assert.equal(val(N(3), N(-4)), -1);
  assert.equal(val(N(-4), N(3)), -43); // 맨 앞 음수는 그냥 음수, 뒤 숫자는 이어붙음
  assert.equal(val(N(8), O('÷'), N(2), N(-1), N(0)), -6); // 8 ÷ 2 − 10
  assert.equal(val(N(1), N(-2), N(-3)), -4); // 1 − 2 − 3
  assert.equal(tokensToString(evaluate([N(6), O('×'), N(2), N(-2), N(0)]).tokens), '6 × 2 − 2 0');
});
