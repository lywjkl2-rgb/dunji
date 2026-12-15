import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
import {execFileSync} from 'node:child_process';

execFileSync(process.execPath, ['build.mjs']);
const code = readFileSync('dunji.html','utf8').split('<script type="module">')[1].split('</script>')[0];
function setup() {
  const app = {addEventListener(k, f) { this[k] = f; }};
  const timers = [];
  let seed = 5400605;
  const math = Object.create(Math);
  math.random = () => ((seed = (Math.imul(1664525,seed)+1013904223) >>> 0) / 4294967296);
  const ctx = {Math:math,document:{getElementById:()=>app}, setTimeout:fn=>timers.push(fn), assert};
  runInNewContext('"use strict";\n'+code,ctx);
  const run = s => runInNewContext(s,ctx);
  function click(act,data={}) {
    app.click({target:{closest:()=>({dataset:{act,...data}})}});
    let count=0;
    while(timers.length) {
      assert.ok(++count<=8);
      timers.shift()();
    }
    assert.ok(app.innerHTML.length>50);
  }
  click('start',{mode:'classic'});
  click('enterGrid');
  return {app,click,run};
}
test('단말기 6가지 선택, 에너지 한도, 재경기 목표 유지',()=>{
  for (const [i,expected] of [11,16,6,-11,5.5,null].entries()) {
    const {run,click}=setup();
    run('B.enemy.target=11');
    click('adjust',{i});
    const t=run('B.target');
    if(expected===null) assert.notEqual(t,11); else assert.equal(t,expected);
    const left=3-[0,1,1,1,2,3][i];
    assert.equal(run('S.energy'),left);
    click('rematch');
    assert.equal(run('B.target'),t);
    assert.equal(run('S.energy'),left);
    run('S.enemyIdx++; startBattle(); S.energy=0; adjust(1)');
    assert.equal(run('B.phase'),'target');
  }
});
test('공용 카드 선점과 상대방 칸 차단',()=>{
  const {run,click,app}=setup();
  click('adjust',{i:0});
  const id=run('B.pool[0].id');
  click('selCard',{id});
  click('cell',{side:'enemy',i:0});
  assert.equal(run('B.placements.user'),0);
  click('cell',{side:'user',i:0});
  assert.equal(run('handOf("enemy").some(c=>c.id==='+id+')'),false);
  assert.equal(run('B.userCells[0].cards[0].card.id'),id);
  assert.match(app.innerHTML,/수식 확정/);
  click('finish');
  assert.equal(run('B.phase'),'result');
});
test('모든 강화 효과는 내 칸에만 적용',()=>{
  setup().run(`
    for (const fx of EFFECT_KEYS) {
      B.hand=[mkCard(8,fx)]; B.pool=[];
      assert.ok(legalMoves('user').every(m=>m.side==='user'));
      assert.ok(legalMoves('enemy').every(m=>m.side==='enemy'));
      assert.throws(()=>applyMove(B.userCells,B.enemyCells,{...legalMoves('user')[0],side:'enemy'},'user'));
    }
  `);
});
test('양측 조기 확정 후에도 증감, 고정, 봉인, 침식 처리',()=>{
  setup().run(`
    for (const [effect,expected] of [[null,6],['fixed',8],['seal',8],['erode',2]]) {
      startBattle(); B.enemy.intent='minus'; B.done.enemy=true;
      const cards=[{card:mkCard(8,effect==='fixed'?effect:null),mode:'base'}];
      if (effect==='seal'||effect==='erode') cards.push({card:mkCard(1,effect),mode:'effect'});
      B.userCells[0]={kind:'num',cards};
      finish('user');
      assert.equal(B.result.uv,expected);
    }
  `);
});
test('모든 보스에서 조기 확정 및 최종 계산',()=>{
  const {run,click}=setup();
  for(const boss of run('Object.keys(BOSSES)')){
    run(`B.enemy.boss='${boss}'; B.enemy.chosen=null; startBattle()`);
    click('adjust',{i:0});
    const start=run('B.target');
    click('selCard',{id:run("legalMoves('user').find(m=>m.card).card.id")});
    click('cell',{i:0,side:'user'});
    click('finish');
    assert.equal(run('B.phase'),'result',boss);
    assert.equal(run('B.target'),start+(boss==='inflation'?4:0));
  }
});
test('그리드별 행동 횟수와 적 확정 후 남은 기회 보장',()=>{
  setup().run(`
    for(let g=1;g<=5;g++){
      S.grid=g; S.enemies=makeGrid(g); startBattle(); adjust(0);
      B.done.enemy=true; B.enemy.intent='plus';
      for(let i=0;i<g+3;i++){
        assert.equal(B.turn,'user');
        doMove('user',legalMoves('user').find(m=>m.type==='num'));
      }
      assert.equal(B.phase,'result');
      assert.equal(B.placements.user,g+3);
    }
  `);
});
test('15전 보상 선택과 보물방 도착, 그리드마다 에너지 충전',()=>{
  const {run,click,app}=setup();
  for(let n=0;n<15;n++){
    if(n%3===0) assert.equal(run('S.energy'),3);
    click('adjust',{i:1});
    for(let retry=0;retry<2;retry++){
      click('selCard',{id:run("legalMoves('user').find(m=>m.card).card.id")});
      click('cell',{i:0,side:'user'});
      click('finish');
      if(run("B.result.outcome!=='tieRematch'")) break;
      click('rematch');
    }
    assert.equal(run('B.phase'),'result');
    if(n===14){click('treasure');break;}
    click('reward');
    for(let step=0;run("S.screen==='reward'") && step<12;step++){
      const stage=run('S.reward.stage');
      if(stage==='menu'){
        for(const k of run('S.reward.offer.filter(rewardAvailable).slice(0,2)')) click('toggleReward',{k});
        click('confirmReward');
      } else if(stage==='cards'){
        for(const id of run('S.reward.used.slice(0,S.reward.need).map(c=>c.id)')) click('pickCard',{id});
        click('confirmPick');
      } else if(stage==='symbol') click('takeSym',{op:run('S.reward.symbolOpts[0]')});
      else if(stage==='remove') click('skipStage');
      else {
        click('thinkSel',{id:run('S.deck[0].id')});
        click('giveFx',{fx:run('S.reward.fxOpts[0]')});
      }
    }
    if(n%3===2) click('enterGrid');
    assert.equal(run('B.phase'),'target');
  }
  assert.match(app.innerHTML,/보물방 도착/);
});
test('덧셈 수식으로 정확히 일치하면 전체 보상, 계산기와 도움말 열기',()=>{
  const {run,click,app}=setup();
  run("S.symbols=['+']; B.hand=[mkCard(3),mkCard(5)]; B.enemy.target=8; B.enemy.intent='collect'; B.done.enemy=true");
  click('adjust',{i:0});
  click('openGuide'); click('guideTab',{tab:'effects'}); click('closeOverlay');
  click('openCalc'); click('closeOverlay');
  click('selCard',{id:run('B.hand[0].id')}); click('cell',{i:0,side:'user'});
  click('selOp',{op:'+'}); click('cell',{i:1,side:'user'});
  click('selCard',{id:run('B.hand[1].id')}); click('cell',{i:2,side:'user'});
  click('finish');
  assert.match(app.innerHTML,/완벽한 승리/);
  assert.equal(run('B.result.allRewards'),true);
});
