import test from 'node:test';
import assert from 'node:assert/strict';
import { GameSession, grade, MODES } from '../src/game/rules.js';
import { analyze, makeChart } from '../src/game/analyze.js';
import { readFileSync } from 'node:fs';

test('five and nine lanes map to unique physical keys with central space', () => {
 for (const m of Object.values(MODES)) { assert.equal(m.keys.length, m.lanes); assert.equal(new Set(m.keys).size, m.lanes); assert.equal(m.keys[Math.floor(m.lanes / 2)], 'Space'); }
});
test('judgement windows are symmetric and respect inclusive boundary', () => {
 for (const sign of [-1, 1]) { assert.equal(grade(sign * .055), 'PERFECT'); assert.equal(grade(sign * .056), 'GREAT'); assert.equal(grade(sign * .111), 'GOOD'); assert.equal(grade(sign * .161), 'MISS'); }
});
test('wrong lane or early input cannot score, same note cannot be scored twice', () => {
 const s = new GameSession([{ time: 1, lane: 0 }]); assert.equal(s.down(1, 1), null); assert.equal(s.down(0, .7), null);
 assert.equal(s.down(0, 1), 'PERFECT'); assert.equal(s.down(0, 1.01), null); assert.equal(s.stats().score, 1000000);
});
test('miss resets combo and final accuracy includes unhit notes', () => {
 const s = new GameSession([{ time: 1, lane: 0 }, { time: 2, lane: 0 }]); s.down(0, 1); s.tick(2.2, new Set());
 assert.equal(s.combo, 0); assert.equal(s.maxCombo, 1); assert.equal(s.stats().accuracy, 50); assert.equal(s.stats().score, 500000);
});
test('hold scores once on completion, early release misses', () => {
 const s = new GameSession([{ time: 1, lane: 0, end: 2 }]); s.down(0, 1); assert.equal(s.settled, 0); s.tick(2, new Set([0])); s.up(0, 2.01); assert.equal(s.settled, 1); assert.equal(s.counts.PERFECT, 1);
 const early = new GameSession([{ time: 1, lane: 0, end: 2 }]); early.down(0, 1); early.up(0, 1.4); assert.equal(early.counts.MISS, 1);
});
test('hold release tolerance does not duplicate completion', () => {
 const s = new GameSession([{ time: 1, lane: 0, end: 2 }]); s.down(0, 1.08); s.up(0, 1.9); s.tick(3, new Set()); assert.equal(s.counts.GREAT, 1); assert.equal(s.stats().accuracy, 75);
});
test('simultaneous hits keep both lanes for visual feedback and empty presses emit nothing', () => {
 const session = new GameSession([{ time: 1, lane: 0 }, { time: 1, lane: 4 }]);
 const pressed = new Set();
 session.press(2, 1, pressed);
 session.press(0, 1, pressed);
 session.press(4, 1, pressed);
 session.press(4, 1, pressed);
 assert.deepEqual(session.takeHits(), [{ lane: 0, tail: false }, { lane: 4, tail: false }]);
 assert.deepEqual(session.takeHits(), []);
});
test('hold visuals get one head burst and a tail burst only for successful completion', () => {
 const session = new GameSession([
  { time: 1, lane: 0, end: 2 },
  { time: 1, lane: 1, end: 2 },
  { time: 1, lane: 2, end: 2 },
 ]);
 const pressed = new Set();
 for (const lane of [0, 1, 2]) session.press(lane, 1, pressed);
 assert.deepEqual(session.takeHits(), [0, 1, 2].map(lane => ({ lane, tail: false })));
 session.release(0, 1.5, pressed);
 assert.deepEqual(session.takeHits(), []);
 session.release(1, 1.9, pressed);
 session.tick(2, pressed);
 session.release(2, 2.01, pressed);
 assert.deepEqual(session.takeHits(), [{ lane: 1, tail: true }, { lane: 2, tail: true }]);
});
test('silent audio is rejected rather than generating random notes', () => assert.throws(() => analyze(new Float32Array(11025 * 10), 11025), /安静/));
test('synthetic regular impulses produce audio-aligned deterministic charts', () => {
 const rate = 11025, samples = new Float32Array(rate * 20);
 for (let t = .5; t < 19.5; t += .5) for (let i = 0; i < 500; i++) samples[Math.floor(t * rate) + i] = Math.sin(i * .8) * Math.exp(-i / 100);
 const a = analyze(samples, rate); const b = makeChart(a, 'beginner'), adv = makeChart(a, 'advanced');
 assert.ok(b.length >= 20); assert.deepEqual(b, makeChart(a, 'beginner')); assert.ok(adv.length >= b.length);
 for (const n of b) assert.ok(Math.abs(n.time * 2 - Math.round(n.time * 2)) < .1);
});
for (const id of ['voxel-revolution', 'local-forecast', 'cipher']) test(`${id} fixed charts have valid times, no lane overlap, both modes`, () => {
 const data = JSON.parse(readFileSync(`public/charts/${id}.json`));
 for (const [mode, notes] of Object.entries(data.charts)) {
  assert.ok(notes.length >= 50); const last = Array(MODES[mode].lanes).fill(-1); let previous = 0;
  for (const n of notes) { assert.ok(n.time >= previous && n.time < data.duration); assert.ok(n.lane >= 0 && n.lane < last.length); assert.ok(n.time - last[n.lane] >= .2 - 1e-6); if (n.end) assert.ok(n.end > n.time && n.end < data.duration); last[n.lane] = n.end ?? n.time; previous = n.time; }
 }
 assert.ok(data.charts.advanced.length > data.charts.beginner.length);
});
test('paused hold permits re-grip briefly and still requires continued holding', () => {
 const s = new GameSession([{time:1,lane:0,end:3}]); s.down(0,1); s.resumeHolds(1.5); s.tick(1.6,new Set()); assert.equal(s.settled,0); s.tick(2,new Set([0])); s.tick(3,new Set([0])); assert.equal(s.counts.PERFECT,1);
 const dropped = new GameSession([{time:1,lane:0,end:3}]); dropped.down(0,1); dropped.resumeHolds(1.5); dropped.tick(2.1,new Set()); assert.equal(dropped.counts.MISS,1);
});
test('keyboard input settles elapsed misses before scoring the next note', () => {
 const s = new GameSession([{time:.5,lane:0},{time:1,lane:1},{time:1.21,lane:2}]), keys = new Set();
 s.press(0,.5,keys); s.release(0,.6,keys); s.tick(1.155,keys); s.press(2,1.164,keys); s.tick(1.172,keys);
 assert.equal(s.combo,1); assert.equal(s.maxCombo,1); assert.equal(s.counts.MISS,1); assert.equal(s.counts.PERFECT,2);
});
test('repeat presses cannot consume an additional note while held', () => {
 const s = new GameSession([{time:1,lane:0},{time:1.25,lane:0}]), keys = new Set(); s.press(0,1,keys); s.press(0,1.25,keys); assert.equal(s.settled,1);
 s.release(0,1.27,keys); s.press(0,1.28,keys); assert.equal(s.settled,2);
});
test('resume grace expires at hold tail; a later tap cannot recover expired hold', () => {
 const s = new GameSession([{time:1,lane:0,end:2},{time:2.22,lane:0}]), keys = new Set();
 s.press(0,1,keys); keys.clear(); s.resumeHolds(1.95); s.press(0,2.22,keys); s.tick(2.23,keys);
 assert.equal(s.counts.MISS,1); assert.equal(s.counts.PERFECT,1); assert.equal(s.stats().score,500000);
});
test('untracked keyup after resume cannot complete a hold', () => {
 const s = new GameSession([{time:1,lane:0,end:2}]), keys = new Set(); s.press(0,1,keys); keys.clear(); s.resumeHolds(1.8);
 s.release(0,1.93,keys); assert.equal(s.settled,0); s.release(0,2.03,keys); assert.equal(s.counts.MISS,1);
});
test('irregular transients retain charts without inventing a confident tempo', () => {
 let seed=7; const random=()=>{seed=(seed*1664525+1013904223)>>>0;return seed/2**32}; const sr=11025, audio=new Float32Array(sr*60);
 for(let t=.3;t<59;t+=.15+random()*.8) for(let i=0;i<600;i++) audio[Math.floor(t*sr)+i]=Math.sin(i*.8)*Math.exp(-i/100);
 const a=analyze(audio,sr); assert.equal(a.bpm,null); assert.ok(makeChart(a,'beginner').length>10);
});
test('same-frame hold completion and missed tap resolve by deadline, not head order', () => {
 const s = new GameSession([{time:25.519,lane:0,end:26.319},{time:26.146,lane:1}]), keys=new Set();
 s.press(0,25.519,keys); s.tick(26.305,keys); s.tick(26.321,keys);
 assert.equal(s.counts.MISS,1); assert.equal(s.counts.PERFECT,1); assert.equal(s.combo,1); assert.equal(s.maxCombo,1);
});
