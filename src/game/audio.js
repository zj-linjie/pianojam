export class AudioPlayer {
  constructor() { this.context = null; this.source = null; this.offset = 0; this.origin = 0; this.running = false; this.buffer = null; this.volume = 0.75; }
  async unlock() {
    if (!this.context) { this.context = new AudioContext(); this.gain = this.context.createGain(); this.gain.gain.value = this.volume; this.gain.connect(this.context.destination); }
    await this.context.resume();
  }
  async decode(bytes) { await this.unlock(); return this.context.decodeAudioData(bytes); }
  async play(buffer, offset = -2.5, allowed = () => true) {
    await this.unlock(); if (!allowed()) return false; this.stopSource(); this.buffer = buffer; this.offset = offset;
    this.origin = this.context.currentTime - offset;
    this.source = this.context.createBufferSource(); this.source.buffer = buffer; this.source.connect(this.gain);
    this.source.start(this.context.currentTime + Math.max(0, -offset), Math.max(0, Math.min(offset, buffer.duration)));
    this.running = true; return true;
  }
  time() { return this.running ? this.context.currentTime - this.origin : this.offset; }
  pause() { this.offset = this.time(); this.running = false; this.stopSource(); }
  async resume(allowed) { return this.play(this.buffer, this.offset, allowed); }
  prepare(buffer, offset) { this.stop(); this.buffer = buffer; this.offset = offset; }
  stopSource() { if (this.source) { try { this.source.stop(); } catch {} this.source.disconnect(); this.source = null; } }
  stop() { this.running = false; this.offset = 0; this.stopSource(); }
  setVolume(value) { this.volume = value; if (this.gain) this.gain.gain.setTargetAtTime(value, this.context.currentTime, 0.02); }
  click(volume = 0.15, strong = false) {
    if (!this.context || !volume) return;
    const osc = this.context.createOscillator(), gain = this.context.createGain(), now = this.context.currentTime;
    osc.frequency.setValueAtTime(strong ? 900 : 1500, now); osc.frequency.exponentialRampToValueAtTime(300, now + 0.035);
    gain.gain.setValueAtTime(volume * 0.25, now); gain.gain.exponentialRampToValueAtTime(0.001, now + 0.05);
    osc.connect(gain); gain.connect(this.context.destination); osc.start(); osc.stop(now + 0.06);
    osc.onended = () => { osc.disconnect(); gain.disconnect(); };
  }
}
export async function analyzeBuffer(buffer) {
  const targetRate = 11025;
  const offline = new OfflineAudioContext(1, Math.ceil(buffer.duration * targetRate), targetRate);
  const source = offline.createBufferSource(); source.buffer = buffer; source.connect(offline.destination); source.start();
  const mono = await offline.startRendering(); const samples = mono.getChannelData(0).slice();
  return new Promise((resolve, reject) => {
    const worker = new Worker(new URL('./analysis.worker.js', import.meta.url), { type: 'module' });
    const timer = setTimeout(() => { worker.terminate(); reject(new Error('分析超时，请尝试更短的歌曲。')); }, 90000);
    worker.onmessage = ({ data }) => { clearTimeout(timer); worker.terminate(); data.error ? reject(new Error(data.error)) : resolve(data); };
    worker.onerror = () => { clearTimeout(timer); worker.terminate(); reject(new Error('节奏分析失败，请重新导入。')); };
    worker.postMessage({ samples, sampleRate: targetRate }, [samples.buffer]);
  });
}
