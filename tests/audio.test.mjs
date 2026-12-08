import test from 'node:test';
import assert from 'node:assert/strict';
import { AudioPlayer } from '../src/game/audio.js';
class MockContext {
 constructor() { this.currentTime = 20; this.destination = {}; this.sources = []; }
 async resume() {}
 createGain() { return { gain: { value: 1, setTargetAtTime() {} }, connect() {} }; }
 createBufferSource() { const node = { connect() {}, disconnect() {}, start(...args) { this.started = args; }, stop() { this.stopped = true; } }; this.sources.push(node); return node; }
}
globalThis.AudioContext = MockContext;
test('audio clock preserves countdown and elapsed position across pause/resume', async () => {
 const p = new AudioPlayer(); const b = { duration: 100 }; await p.play(b, -2.5);
 assert.equal(p.time(), -2.5); assert.deepEqual(p.source.started, [22.5, 0]);
 p.context.currentTime = 21; p.pause(); assert.equal(p.time(), -1.5);
 p.context.currentTime = 40; await p.resume(); assert.equal(p.time(), -1.5); assert.deepEqual(p.source.started, [41.5, 0]);
 p.context.currentTime = 50; assert.equal(p.time(), 8.5); p.pause(); p.context.currentTime = 70; assert.equal(p.time(), 8.5);
 await p.resume(); assert.deepEqual(p.source.started, [70, 8.5]);
 p.stop(); assert.equal(p.time(), 0);
});
test('restart stops old source and resets playback position', async () => {
 const p = new AudioPlayer(); await p.play({ duration: 100 }); const old = p.source; p.context.currentTime += 15;
 await p.play(p.buffer, -2.5); assert.equal(old.stopped, true); assert.equal(p.time(), -2.5);
});
test('cancelled async start does not create or play a source', async () => {
 const p = new AudioPlayer(); await p.unlock(); let release; p.context.resume = () => new Promise(resolve => { release = resolve; });
 let allowed = true; const pending = p.play({ duration: 100 }, -2.5, () => allowed); allowed = false; release();
 assert.equal(await pending, false); assert.equal(p.source, null); assert.equal(p.running, false);
});
