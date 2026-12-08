import { analyze, makeChart } from './analyze.js';
self.onmessage = ({ data }) => {
  try {
    const analysis = analyze(data.samples, data.sampleRate);
    self.postMessage({ bpm: analysis.bpm, version: analysis.version, charts: { beginner: makeChart(analysis, 'beginner'), advanced: makeChart(analysis, 'advanced') } });
  } catch (error) { self.postMessage({ error: error.message }); }
};
