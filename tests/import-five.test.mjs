// Explicit local-fixture test: this private MP3 is not shipped or committed.
// FFmpeg decoding covers the analysis/playing model, not browser file selection.
import test, { before } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { analyze, makeChart } from '../src/game/analyze.js';
import { GameSession } from '../src/game/rules.js';

let analysis, chart;
before(() => {
  const fixture = process.env.PIANOJAM_TEST_MP3 || fileURLToPath(new URL('./fixtures/audio/心之火DJ.mp3', import.meta.url));
  assert.ok(existsSync(fixture), '需要本地测试 MP3；可用 PIANOJAM_TEST_MP3 指定文件。');
  const pcm = execFileSync('ffmpeg', ['-v', 'error', '-i', fixture, '-f', 'f32le', '-ac', '1', '-ar', '11025', '-'], { timeout: 30000, maxBuffer: 32 * 1024 * 1024 });
  const samples = new Float32Array(pcm.buffer.slice(pcm.byteOffset, pcm.byteOffset + pcm.byteLength));
  analysis = analyze(samples, 11025);
  chart = makeChart(analysis, 'beginner');
});

test('local MP3 fixture produces a deterministic five-lane chart with playable spacing', () => {
  assert.ok(analysis.duration > 1 && analysis.duration <= 360);
  assert.ok(chart.length > 10);
  assert.deepEqual(new Set(chart.map(n => n.lane)), new Set([0, 1, 2, 3, 4]));
  assert.deepEqual(makeChart(analysis, 'beginner'), chart);
  const occupiedUntil = Array(5).fill(-1);
  let previous = -1;
  for (const note of chart) {
    assert.ok(Number.isInteger(note.lane) && note.lane >= 0 && note.lane < 5);
    assert.ok(Number.isFinite(note.time) && note.time >= 0 && note.time >= previous);
    assert.ok(note.time > occupiedUntil[note.lane] + .2, '同轨保留释放与下一次按下的间隔');
    if (note.end !== undefined) assert.ok(note.end > note.time && note.end <= analysis.duration);
    assert.ok(note.time < analysis.duration);
    occupiedUntil[note.lane] = note.end ?? note.time;
    previous = note.time;
  }
});

test('every generated five-lane note can be hit, held and settled exactly once', () => {
  assert.ok(chart.some(note => note.end !== undefined), '测试曲需实际生成长按，才能覆盖长按流程');
  const session = new GameSession(chart), pressed = new Set();
  const events = chart.flatMap(n => [
    { time: n.time, lane: n.lane, action: 'press' },
    { time: n.end !== undefined ? n.end + .001 : n.time + .02, lane: n.lane, action: 'release' },
  ]).sort((a, b) => a.time - b.time);
  for (const event of events) session[event.action](event.lane, event.time, pressed);
  session.tick(analysis.duration + 1, pressed);
  session.close(analysis.duration + 1);
  const result = session.stats();
  assert.equal(result.settled, chart.length);
  assert.equal(result.counts.PERFECT, chart.length);
  assert.equal(result.counts.MISS, 0);
  assert.equal(result.accuracy, 100);
  assert.equal(result.score, 1000000);
  assert.equal(result.maxCombo, chart.length);
  assert.equal(pressed.size, 0);
});

test('letting the imported chart finish without input settles all misses; retry starts clean', () => {
  const session = new GameSession(chart);
  session.tick(analysis.duration + 1, new Set());
  assert.equal(session.stats().settled, chart.length, '自动到期检查应自行结算全部音符');
  assert.equal(session.stats().counts.MISS, chart.length);
  session.close(analysis.duration + 1);
  assert.equal(session.stats().counts.MISS, chart.length);
  assert.equal(session.stats().settled, chart.length);
  assert.equal(session.stats().score, 0);
  const retry = new GameSession(chart);
  assert.equal(retry.stats().settled, 0);
  assert.equal(retry.stats().combo, 0);
  assert.equal(retry.stats().score, 0);
  assert.ok(retry.notes.every(note => note.state === 'pending'));
  assert.ok(chart.every(note => !('state' in note)), '游玩不得污染复用谱面');
});
