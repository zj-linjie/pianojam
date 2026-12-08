// Shared by the browser worker and the reproducible built-in chart generator.
export const CHART_VERSION = 1;
export function analyze(samples, sampleRate) {
  const hop = 256, count = Math.floor(samples.length / hop), step = hop / sampleRate;
  const envelope = new Float32Array(count), novelty = new Float32Array(count);
  let low = 0, prevLow = 0, prevHigh = 0, maximum = 0;
  for (let f = 0; f < count; f++) {
    let bass = 0, high = 0;
    for (let j = 0; j < hop; j++) {
      const s = samples[f * hop + j]; low += 0.08 * (s - low);
      bass += low * low; high += (s - low) ** 2;
    }
    bass = Math.sqrt(bass / hop); high = Math.sqrt(high / hop);
    envelope[f] = bass + high;
    novelty[f] = Math.max(0, bass - prevLow) * 1.8 + Math.max(0, high - prevHigh);
    maximum = Math.max(maximum, novelty[f]); prevLow = bass; prevHigh = high;
  }
  if (maximum < 0.0003) throw new Error('这段音频过于安静，无法识别节奏。请换一首有明显节拍的歌曲。');
  const onsets = [];
  for (let i = 3; i < count - 3; i++) {
    let avg = 0, n = 0;
    for (let j = Math.max(0, i - 20); j <= Math.min(count - 1, i + 20); j++) { avg += novelty[j]; n++; }
    const strength = novelty[i];
    if (strength < Math.max(maximum * 0.035, avg / n * 1.45) || envelope[i] < 0.006) continue;
    if (strength < novelty[i - 1] || strength <= novelty[i + 1]) continue;
    const time = i * step;
    if (onsets.length && time - onsets.at(-1).time < 0.11) {
      if (strength > onsets.at(-1).strength) onsets[onsets.length - 1] = { time, strength };
    } else onsets.push({ time, strength });
  }
  if (onsets.length < 12) throw new Error('可识别的节奏点太少，请尝试鼓点更明确的音乐。');
  let bestLag = 0, bestScore = -1;
  for (let lag = Math.ceil(60 / 180 / step); lag <= Math.floor(60 / 70 / step); lag++) {
    let sum = 0, energyA = 0, energyB = 0;
    for (let i = lag; i < count; i++) { sum += novelty[i] * novelty[i - lag]; energyA += novelty[i] ** 2; energyB += novelty[i - lag] ** 2; }
    const score = sum / Math.sqrt(energyA * energyB || 1);
    if (score > bestScore) { bestScore = score; bestLag = lag; }
  }
  return { version: CHART_VERSION, duration: samples.length / sampleRate, bpm: bestScore >= .2 ? Math.round(60 / (bestLag * step)) : null, tempoConfidence: bestScore, onsets };
}
export function makeChart(analysis, mode) {
  const advanced = mode === 'advanced', center = advanced ? 4 : 2;
  const lanes = advanced ? 9 : 5, minGap = advanced ? 0.21 : 0.42;
  const strengths = analysis.onsets.map(x => x.strength).sort((a, b) => a - b);
  const cutoff = strengths[Math.floor(strengths.length * (advanced ? 0.10 : 0.35))];
  const busy = Array(lanes).fill(-10), notes = [];
  let last = -10, turn = 0;
  for (const onset of analysis.onsets) {
    const time = Math.round(onset.time * 1000) / 1000;
    if (time < 0.6 || time > analysis.duration - 0.6 || onset.strength < cutoff || time - last < minGap) continue;
    let lane;
    if (turn % 8 === 7) lane = center;
    else { const side = turn % 2; const finger = Math.floor(turn / 2) % center; lane = side ? center + 1 + finger : center - 1 - finger; }
    if (busy[lane] > time - 0.22) { turn++; continue; }
    const note = { time, lane };
    // Sparse deliberate holds; never overlap another note on the same lane.
    if (turn % (advanced ? 17 : 23) === 12) note.end = Math.round(Math.min(time + (advanced ? 0.6 : 0.8), analysis.duration - 0.3) * 1000) / 1000;
    notes.push(note); busy[lane] = note.end ?? time;
    if (advanced && turn % 12 === 5) {
      const other = lanes - 1 - lane;
      if (other !== lane && busy[other] < time - 0.22) { notes.push({ time, lane: other }); busy[other] = time; }
    }
    last = time; turn++;
  }
  if (notes.length < 8) throw new Error('没有足够的有效节奏点生成谱面，请更换歌曲。');
  return notes.sort((a, b) => a.time - b.time || a.lane - b.lane);
}
