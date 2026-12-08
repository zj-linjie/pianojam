import { readFileSync, writeFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { analyze, makeChart } from '../src/game/analyze.js';
const manifest = [];
for (const id of ['voxel-revolution', 'local-forecast', 'cipher']) {
  const pcm = execFileSync('ffmpeg', ['-v', 'error', '-i', `public/music/${id}.mp3`, '-f', 'f32le', '-ac', '1', '-ar', '11025', '-'], { maxBuffer: 50 * 1024 * 1024 });
  const samples = new Float32Array(pcm.buffer.slice(pcm.byteOffset, pcm.byteOffset + pcm.byteLength));
  const analysis = analyze(samples, 11025);
  const charts = { beginner: makeChart(analysis, 'beginner'), advanced: makeChart(analysis, 'advanced') };
  const result = { version: 1, duration: analysis.duration, bpmEstimate: analysis.bpm, charts };
  writeFileSync(`public/charts/${id}.json`, JSON.stringify(result));
  manifest.push({ id, duration: analysis.duration, bpmEstimate: analysis.bpm, onsets: analysis.onsets.length, beginner: charts.beginner.length, advanced: charts.advanced.length });
}
console.log(JSON.stringify(manifest, null, 2));
writeFileSync('docs/chart-analysis.json', JSON.stringify(manifest, null, 2));
