export const MODES = {
  beginner: { label: '初级', lanes: 5, keys: ['KeyD', 'KeyF', 'Space', 'KeyJ', 'KeyK'], labels: ['D', 'F', 'SPACE', 'J', 'K'] },
  advanced: { label: '进阶', lanes: 9, keys: ['KeyA', 'KeyS', 'KeyD', 'KeyF', 'Space', 'KeyJ', 'KeyK', 'KeyL', 'Semicolon'], labels: ['A', 'S', 'D', 'F', 'SPACE', 'J', 'K', 'L', ';'] },
};
export const WINDOWS = { perfect: 0.055, great: 0.110, good: 0.160, release: 0.12 };
export const WEIGHTS = { PERFECT: 1, GREAT: 0.75, GOOD: 0.4, MISS: 0 };
export function grade(error) {
  const e = Math.abs(error);
  return e <= WINDOWS.perfect ? 'PERFECT' : e <= WINDOWS.great ? 'GREAT' : e <= WINDOWS.good ? 'GOOD' : 'MISS';
}
export class GameSession {
  constructor(chart) {
    this.notes = chart.map(n => ({ ...n, state: 'pending' }));
    this.combo = 0; this.maxCombo = 0; this.earned = 0; this.settled = 0;
    this.counts = { PERFECT: 0, GREAT: 0, GOOD: 0, MISS: 0 };
    this.feedback = null;
    this.hits = [];
  }
  takeHits() { return this.hits.splice(0); }
  finish(note, result, now) {
    if (note.state === 'done') return;
    if (result !== 'MISS') this.hits.push({ lane: note.lane, tail: note.state === 'holding' });
    note.state = 'done'; note.result = result;
    this.counts[result]++; this.settled++; this.earned += WEIGHTS[result];
    this.combo = result === 'MISS' ? 0 : this.combo + 1;
    this.maxCombo = Math.max(this.combo, this.maxCombo);
    this.feedback = { result, time: now, lane: note.lane };
  }
  tick(now, pressed) {
    const due = [];
    for (const n of this.notes) {
      if (n.state === 'pending' && now > n.time + WINDOWS.good) due.push({ note: n, result: 'MISS', at: n.time + WINDOWS.good });
      if (n.state === 'holding') {
        if (!pressed.has(n.lane)) {
          const deadline = Math.min(n.end, n.resumeUntil ?? now);
          if (now >= n.end || now >= deadline) due.push({ note: n, result: 'MISS', at: deadline });
        } else if (now >= n.end) due.push({ note: n, result: n.headGrade, at: n.end });
      }
    }
    // A long-note tail can occur after a later note's miss deadline in the same frame.
    due.sort((a, b) => a.at - b.at || a.note.lane - b.note.lane);
    for (const event of due) this.finish(event.note, event.result, now);
  }
  resumeHolds(now) { for (const n of this.notes) if (n.state === 'holding') n.resumeUntil = Math.min(now + 0.5, n.end); }
  press(lane, now, pressed) {
    this.tick(now, pressed);
    if (pressed.has(lane)) return null;
    pressed.add(lane);
    return this.down(lane, now);
  }
  release(lane, now, pressed) {
    this.tick(now, pressed);
    const wasPressed = pressed.delete(lane);
    if (wasPressed) this.up(lane, now);
  }
  down(lane, now) {
    const n = this.notes.find(n => n.lane === lane && n.state === 'pending' && Math.abs(n.time - now) <= WINDOWS.good);
    if (!n) return null;
    const result = grade(now - n.time);
    if (n.end) {
      n.state = 'holding'; n.headGrade = result; this.feedback = { result: 'HOLD', time: now, lane };
      this.hits.push({ lane, tail: false });
    } else this.finish(n, result, now);
    return result;
  }
  up(lane, now) {
    for (const n of this.notes) if (n.lane === lane && n.state === 'holding') this.finish(n, now >= n.end - WINDOWS.release ? n.headGrade : 'MISS', now);
  }
  close(now) { for (const n of this.notes) if (n.state !== 'done') this.finish(n, 'MISS', now); }
  stats() {
    return { combo: this.combo, maxCombo: this.maxCombo, accuracy: this.settled ? 100 * this.earned / this.settled : 100, score: this.notes.length ? Math.round(1e6 * this.earned / this.notes.length) : 0, counts: { ...this.counts }, settled: this.settled, total: this.notes.length };
  }
}
