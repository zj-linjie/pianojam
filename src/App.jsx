import { useState, useRef, useEffect, useCallback } from 'react';
import { ArrowLeft, ArrowRight, Play, Pause, UploadSimple, SlidersHorizontal, MusicNotes, Headphones, X, ArrowCounterClockwise, Check, SpeakerHigh, Info, Planet, Waveform, Keyboard } from '@phosphor-icons/react';
import { GameCanvas } from './GameCanvas.jsx';
import { AudioPlayer, analyzeBuffer } from './game/audio.js';
import { MODES, GameSession } from './game/rules.js';
import { SONGS, formatTime } from './library.js';

const defaults = { volume: .75, hitVolume: .25, offset: 0, travel: 2.5 };
function readSettings() { try { return { ...defaults, ...JSON.parse(localStorage.getItem('pianojam.settings') || '{}') }; } catch { return defaults; } }
function safeSettings() { const s = readSettings(); return Object.fromEntries(Object.entries(defaults).map(([k, v]) => [k, Number.isFinite(s[k]) ? Math.max({ volume: 0, hitVolume: 0, offset: -200, travel: 1.5 }[k], Math.min({ volume: 1, hitVolume: 1, offset: 200, travel: 4 }[k], s[k])) : v])); }

export function App() {
  const [player] = useState(() => new AudioPlayer());
  const [songs, setSongs] = useState(SONGS), [selected, setSelected] = useState(SONGS[0]);
  const [mode, setMode] = useState('beginner'), [status, setStatus] = useState('library');
  const [modal, setModal] = useState(null), [settings, setSettings] = useState(safeSettings);
  const [busy, setBusy] = useState(''), [error, setError] = useState(''), [stats, setStats] = useState({ time: 0 });
  const [best, setBest] = useState({}), [calibrating, setCalibrating] = useState(false), [calibration, setCalibration] = useState('');
  const sessionRef = useRef(null), pressed = useRef(new Set()), statusRef = useRef(status), settingsRef = useRef(settings);
  const releasedAt = useRef(new Map());
  const ready = useRef(new Map()), job = useRef(0), fileRef = useRef(null), busyRef = useRef(false), calibrationRef = useRef(null);
  statusRef.current = status; settingsRef.current = settings;
  const changeStatus = useCallback(value => { statusRef.current = value; setStatus(value); }, []);
  useEffect(() => { player.setVolume(settings.volume); try { localStorage.setItem('pianojam.settings', JSON.stringify(settings)); } catch {} }, [player, settings]);
  useEffect(() => { try { setBest(JSON.parse(localStorage.getItem('pianojam.best') || '{}')); } catch {} }, []);
  useEffect(() => () => { player.stop(); }, [player]);

  const endGame = useCallback(() => {
    if (statusRef.current !== 'playing') return;
    player.pause(); pressed.current.clear(); changeStatus('results');
    const result = sessionRef.current.stats(); setStats(s => ({ ...s, ...result }));
    const key = `${selected.id}:${mode}`;
    setBest(old => { const next = { ...old, [key]: Math.max(old[key] || 0, result.score) }; try { localStorage.setItem('pianojam.best', JSON.stringify(next)); } catch {} return next; });
  }, [changeStatus, mode, player, selected.id]);
  const report = useCallback(data => setStats(data), []);
  const pauseGame = useCallback((event) => {
    if (event?.type === 'blur') pressed.current.clear();
    if (statusRef.current !== 'playing') return;
    releasedAt.current.clear();
    sessionRef.current.takeHits();
    player.pause();
    changeStatus('paused');
  }, [changeStatus, player]);
  async function resumeGame() {
    if (busyRef.current || modal) return;
    const token = ++job.current; busyRef.current = true; setBusy('恢复播放…');
    try {
      const played = await player.resume(() => token === job.current && !document.hidden && document.hasFocus());
      if (token !== job.current) return;
      if (played) { sessionRef.current.resumeHolds(player.time() - settingsRef.current.offset / 1000); changeStatus('playing'); }
    } catch { if (token === job.current) setError('无法恢复音频，请重试。'); }
    finally { if (token === job.current) { busyRef.current = false; setBusy(''); } }
  }
  function leaveGame() { job.current++; busyRef.current = false; setBusy(''); player.stop(); pressed.current.clear(); sessionRef.current = null; changeStatus('library'); setError(''); }

  useEffect(() => {
    function keydown(event) {
      if (calibrationRef.current && event.code === 'Space') {
        event.preventDefault(); if (event.repeat) return;
        const c = calibrationRef.current, elapsed = player.context.currentTime - c.start;
        const beat = Math.round(elapsed / .6);
        if (beat < 1 || beat > 12 || c.beats.has(beat)) return;
        const delta = elapsed - beat * .6;
        if (Math.abs(delta) > .25) return;
        c.beats.add(beat); c.samples.push(delta * 1000); setCalibration(`已记录 ${c.samples.length} 次轻点`); return;
      }
      if (event.code === 'Escape') { if (statusRef.current === 'playing') pauseGame(); return; }
      if (modal || !['playing', 'paused'].includes(statusRef.current) || event.target instanceof HTMLInputElement) return;
      const lane = MODES[mode].keys.indexOf(event.code); if (lane < 0) return;
      event.preventDefault(); if (event.repeat || pressed.current.has(lane)) return;
      if (statusRef.current === 'playing') {
        const result = sessionRef.current.press(lane, player.time() - settingsRef.current.offset / 1000, pressed.current);
        if (result) player.click(settingsRef.current.hitVolume, lane === Math.floor(MODES[mode].lanes / 2));
      } else pressed.current.add(lane);
    }
    function keyup(event) {
      const lane = MODES[mode].keys.indexOf(event.code); if (lane < 0) return;
      if (statusRef.current === 'playing') {
        if (pressed.current.has(lane)) releasedAt.current.set(lane, performance.now());
        sessionRef.current?.release(lane, player.time() - settingsRef.current.offset / 1000, pressed.current);
      } else pressed.current.delete(lane);
    }
    const hidden = () => { if (document.hidden) pauseGame({ type: 'blur' }); };
    window.addEventListener('keydown', keydown); window.addEventListener('keyup', keyup); window.addEventListener('blur', pauseGame); document.addEventListener('visibilitychange', hidden);
    return () => { window.removeEventListener('keydown', keydown); window.removeEventListener('keyup', keyup); window.removeEventListener('blur', pauseGame); document.removeEventListener('visibilitychange', hidden); };
  }, [mode, modal, pauseGame, player]);

  async function startGame() {
    if (busyRef.current || modal) return;
    busyRef.current = true; setError(''); const token = ++job.current; setBusy('准备音频与谱面…');
    try {
      await player.unlock();
      let data = ready.current.get(selected.id);
      if (!data) {
        const [audioResponse, chartResponse] = await Promise.all([fetch(selected.url), fetch(selected.chartUrl)]);
        if (!audioResponse.ok || !chartResponse.ok) throw new Error('曲目读取失败，请稍后重试。');
        const [buffer, chart] = await Promise.all([audioResponse.arrayBuffer().then(bytes => player.decode(bytes)), chartResponse.json()]);
        data = { buffer, charts: chart.charts }; if (ready.current.size > 2) { for (const id of ready.current.keys()) if (SONGS.some(s => s.id === id)) ready.current.delete(id); }
        ready.current.set(selected.id, data);
      }
      if (token !== job.current) return;
      sessionRef.current = new GameSession(data.charts[mode]); pressed.current.clear(); releasedAt.current.clear();
      setStats({ ...sessionRef.current.stats(), time: -2.5 });
      const played = await player.play(data.buffer, -2.5, () => token === job.current && !document.hidden && document.hasFocus());
      if (token !== job.current) return;
      if (played) changeStatus('playing');
      else { player.prepare(data.buffer, -2.5); changeStatus('paused'); }
    } catch (e) { setError(e.message || '无法开始，请重新选择歌曲。'); }
    finally { if (token === job.current) { busyRef.current = false; setBusy(''); } }
  }
  async function importFile(file) {
    if (!file || busyRef.current) return;
    if (!/\.mp3$/i.test(file.name)) { setError('请选择 MP3 音频文件。'); return; }
    if (!file.size || file.size > 50 * 1024 * 1024) { setError('请选择非空、50 MB 以内的 MP3 文件。'); return; }
    const token = ++job.current; busyRef.current = true; setError(''); setBusy('正在读取 MP3…');
    const started = performance.now();
    try {
      const bytes = await file.arrayBuffer(); const hash = await crypto.subtle.digest('SHA-256', bytes);
      const id = 'local-' + Array.from(new Uint8Array(hash)).map(b => b.toString(16).padStart(2, '0')).join('');
      let data = ready.current.get(id);
      if (!data) {
        const buffer = await player.decode(bytes);
        if (buffer.duration > 360) throw new Error('首版支持 6 分钟以内的歌曲，请选择较短的 MP3。');
        setBusy('正在分析节奏，生成两种难度…');
        const analysis = await analyzeBuffer(buffer); data = { buffer, ...analysis };
      }
      if (token !== job.current) return;
      for (const key of ready.current.keys()) if (key.startsWith('local-') && key !== id) ready.current.delete(key);
      ready.current.set(id, data);
      const song = { id, title: file.name.replace(/\.mp3$/i, ''), artist: '你的音乐', tag: '自动谱面', source: '本地导入', duration: data.buffer.duration, bpm: data.bpm, color: 'cyan', analysisMs: Math.round(performance.now() - started) };
      setSongs([...SONGS, song]); setSelected(song);
    } catch (e) { setError(e.message?.includes('decode') || e.name === 'EncodingError' ? '无法解码这个 MP3，文件可能已损坏。请换一个文件。' : e.message || '导入失败，请重新选择。'); }
    finally { if (token === job.current) { busyRef.current = false; setBusy(''); } if (fileRef.current) fileRef.current.value = ''; }
  }
  function update(key, value) { setSettings(old => ({ ...old, [key]: value })); }
  async function calibrate() {
    if (calibrating) return;
    await player.unlock(); setCalibrating(true); setCalibration('跟随声音按空格，记录 12 拍');
    const start = player.context.currentTime + .6;
    const c = { start, samples: [], beats: new Set(), nodes: [], timeout: null }; calibrationRef.current = c;
    for (let i = 1; i <= 12; i++) {
      const osc = player.context.createOscillator(), gain = player.context.createGain(), at = start + i * .6;
      osc.frequency.value = 1100; gain.gain.setValueAtTime(.15, at); gain.gain.exponentialRampToValueAtTime(.001, at + .06);
      osc.connect(gain); gain.connect(player.context.destination); osc.start(at); osc.stop(at + .07); c.nodes.push(osc);
      osc.onended = () => { osc.disconnect(); gain.disconnect(); };
    }
    c.timeout = setTimeout(() => {
      if (calibrationRef.current !== c) return;
      if (c.samples.length >= 5) { c.samples.sort((a, b) => a - b); const offset = Math.max(-200, Math.min(200, Math.round(c.samples[Math.floor(c.samples.length / 2)]))); update('offset', offset); setCalibration(`已应用 ${offset > 0 ? '+' : ''}${offset} ms · 可继续微调`); }
      else setCalibration('有效轻点不足 5 次，请再试一次。');
      calibrationRef.current = null; setCalibrating(false);
    }, (start + 12 * .6 + .4 - player.context.currentTime) * 1000);
  }
  function closeModal() { const c = calibrationRef.current; if (c) { clearTimeout(c.timeout); for (const n of c.nodes) try { n.stop(); } catch {} calibrationRef.current = null; setCalibrating(false); } setModal(null); }
  const isGame = status !== 'library'; const m = MODES[mode];
  const count = ready.current.get(selected.id)?.charts[mode]?.length;
  const progress = Math.max(0, Math.min(100, (stats.time || 0) / (player.buffer?.duration || selected.duration) * 100));
  return <main className={`app ${isGame ? 'in-game' : 'in-library'}`}>
    <div className="space-background" />
    <header className="topbar">
      <button className="brand" aria-label="返回曲库" onClick={leaveGame} disabled={!!busy}><strong>PIANOJAM</strong><span>/</span><em>ORBIT RUN</em></button>
      {isGame ? <div className="track-heading"><span>{selected.title}</span><small>{selected.source}</small></div> : <span className="header-caption">让每一首歌，成为你的航道。</span>}
      <div className="top-actions">{isGame ? <><span className="accuracy">{(stats.accuracy ?? 100).toFixed(1)}<small>%</small></span><button className="icon-button" aria-label={status === 'playing' ? '暂停' : '继续'} onClick={status === 'playing' ? pauseGame : status === 'paused' ? resumeGame : undefined} disabled={status === 'results' || !!busy}>{status === 'playing' ? <Pause size={23} /> : <Play size={23} />}</button></> : <><span className="local-label">本地音乐 · 随心演奏</span><button className="icon-button" aria-label="设置" disabled={!!busy} onClick={() => setModal('settings')}><SlidersHorizontal size={22} /></button></>}</div>
    </header>
    {isGame ? <>
      <button className="back-button" onClick={leaveGame}><ArrowLeft size={17} /> 曲库</button>
      <div className="game-modes">{Object.entries(MODES).map(([key, x]) => <span className={key === mode ? 'active' : ''} key={key}>{x.label} · {x.lanes}轨</span>)}</div>
      <GameCanvas sessionRef={sessionRef} player={player} mode={mode} statusRef={statusRef} pressed={pressed} releasedAt={releasedAt} settingsRef={settingsRef} onFrame={report} onEnd={endGame} />
      <aside className="combo"><div>{String(stats.combo || 0).padStart(3, '0')}</div><span className={stats.feedback?.result === 'MISS' ? 'miss' : ''}>{stats.feedback && stats.now - stats.feedback.time < 1 ? stats.feedback.result : 'COMBO'}</span><i /></aside>
      {status === 'playing' && stats.time < 0 && <div className="countdown"><strong>{Math.ceil(-stats.time)}</strong><span>准备进入节奏</span></div>}
      <div className="game-hint">{status === 'playing' && stats.time > 0 && stats.time < 8 ? '音符到线时按键 · 长条按住至结束' : 'ESC 暂停'}</div>
      <footer className="progress"><span>{formatTime(Math.min(stats.time || 0, player.buffer?.duration || selected.duration))}</span><div role="progressbar" aria-label="歌曲进度" aria-valuenow={Math.round(progress)} aria-valuemin={0} aria-valuemax={100}><i style={{ width: `${progress}%` }} /></div><span>{formatTime(player.buffer?.duration || selected.duration)}</span></footer>
      {status === 'paused' && <div className="veil"><section className="dialog pause-dialog"><span className="eyebrow">TAKE A BREATH</span><h1>暂停一下，节奏还在。</h1><p>恢复前请重新按住未结束长条的对应键。</p><button className="primary" onClick={resumeGame} disabled={!!busy}><Play weight="fill" /> 继续演奏</button><div className="dialog-actions"><button onClick={startGame} disabled={!!busy}><ArrowCounterClockwise /> 重新开始</button><button disabled={!!busy} onClick={() => setModal('settings')}><SlidersHorizontal /> 设置</button><button onClick={leaveGame}>返回曲库</button></div>{error && <p role="alert" className="error">{error}</p>}</section></div>}
      {status === 'results' && <div className="veil"><section className="dialog results"><span className="eyebrow">FLIGHT COMPLETE</span><h1>这一程，漂亮收尾。</h1><p>{selected.title} · {m.label} {m.lanes}轨</p><div className="result-score">{String(stats.score || 0).padStart(7, '0')}</div><span className="muted">总分 / 1,000,000</span><div className="result-summary"><div><strong>{(stats.accuracy || 0).toFixed(1)}%</strong><span>准确率</span></div><div><strong>{stats.maxCombo || 0}</strong><span>最高连击</span></div><div><strong>{best[`${selected.id}:${mode}`]?.toLocaleString() || '—'}</strong><span>个人最佳</span></div></div><div className="judgements">{Object.entries(stats.counts || {}).map(([k, v]) => <div key={k}><span>{k}</span><strong>{v}</strong></div>)}</div><button className="primary" onClick={startGame} disabled={!!busy}><ArrowCounterClockwise /> 再来一次</button><button className="text-button" onClick={leaveGame}>返回曲库 <ArrowRight /></button></section></div>}
    </> : <section className="library">
      <div className="library-intro"><div className="eyebrow"><Planet size={18} /> YOUR NEXT ORBIT</div><h1>把喜欢的歌，<br />打成自己的节奏。</h1><p>从一段旋律出发。跟随音符，穿过星海。</p></div>
      <div className="library-layout"><section className="song-list"><div className="section-heading"><h2>我的曲库 <span>{songs.length.toString().padStart(2, '0')}</span></h2><button className="upload-button" onClick={() => fileRef.current.click()} disabled={!!busy}><UploadSimple size={18} /> 导入 MP3</button></div>
        <input type="file" ref={fileRef} accept=".mp3,audio/mpeg" aria-label="导入 MP3 文件" className="file-input" onChange={e => importFile(e.target.files[0])} />
        <div className="songs">{songs.map((song, i) => <button key={song.id} className={`song-row ${song.color} ${selected.id === song.id ? 'selected' : ''}`} onClick={() => { setSelected(song); setError(''); }} disabled={!!busy}><span className="track-number">{String(i + 1).padStart(2, '0')}</span><span className="track-art"><Waveform size={29} weight="light" /></span><span className="song-name"><strong>{song.title}</strong><small>{song.artist} <span>·</span> {song.tag}</small></span><span className="song-duration">{formatTime(song.duration)}</span><span className="song-indicator">{selected.id === song.id ? <Check size={20} /> : <Play size={17} />}</span></button>)}</div>
        <p className="import-note"><Headphones size={16} /> 本地分析，无需上传 · MP3 / 50 MB / 6 分钟以内</p><p className="session-note">导入曲保留在当前会话，刷新后需重新选择文件。</p>
        {busy && <div className="notice" role="status"><span className="spinner" />{busy}</div>}{error && <div className="notice error" role="alert">{error}</div>}
      </section><aside className="launch-panel"><span className="eyebrow">READY TO PLAY</span><h2>{selected.title}</h2><p className="track-meta">{selected.tag} <span>·</span> {selected.bpm ? `${selected.bpm} BPM${selected.source === '本地导入' ? '（估算）' : ''}` : '自由节奏'} <span>·</span> {formatTime(selected.duration)}</p>
        <div className="mode-picker" aria-label="玩法难度">{Object.entries(MODES).map(([key, x]) => <button key={key} onClick={() => setMode(key)} className={key === mode ? 'selected' : ''} disabled={!!busy}><strong>{x.label}<span>{x.lanes}轨</span></strong><small>{key === 'beginner' ? '从容入拍，找到节奏' : '双手协奏，挑战更多'}</small></button>)}</div>
        <div className="key-preview" aria-label="键位">{m.labels.map(label => <kbd className={label === 'SPACE' ? 'space-key' : ''} key={label}>{label === 'SPACE' ? '空格' : label}</kbd>)}</div>
        <div className="play-details"><span><Keyboard size={16} /> 左右各 {mode === 'beginner' ? '2' : '4'} 键 + 空格</span><span>{count ? `${count} 个音符` : '固定谱面'}</span></div>
        <button className="primary start-button" onClick={startGame} disabled={!!busy}><Play size={19} weight="fill" /> 开始演奏 <ArrowRight size={19} /></button><p className="launch-note">短条轻点 · 长条按住 · 漏拍也能继续</p>
        {selected.source === '本地导入' && <p className="analysis-detail">已分析 · {(selected.analysisMs / 1000).toFixed(1)} 秒 · 自动谱面</p>}
      </aside></div>
      <footer className="library-footer"><span>戴上耳机，听见自己的节奏。</span><button disabled={!!busy} onClick={() => setModal('help')}><Info size={16} /> 玩法说明</button><button disabled={!!busy} onClick={() => setModal('credits')}><MusicNotes size={16} /> 音乐鸣谢</button></footer>
    </section>}
    {modal && <div className="veil modal-veil" onMouseDown={e => { if (e.target === e.currentTarget) closeModal(); }}><section className="dialog settings-dialog" role="dialog" aria-modal="true" aria-labelledby="dialog-title" onKeyDown={event => {
      if (event.key === 'Escape') { event.stopPropagation(); closeModal(); }
      if (event.key === 'Tab') {
        const controls = [...event.currentTarget.querySelectorAll('button:not(:disabled),a[href],input:not(:disabled)')];
        const first = controls[0], last = controls.at(-1);
        if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last?.focus(); }
        else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first?.focus(); }
      }
    }}><button className="close-button icon-button" autoFocus aria-label="关闭" onClick={closeModal}><X size={20} /></button>
      {modal === 'settings' ? <><span className="eyebrow">FIND YOUR RHYTHM</span><h2 id="dialog-title">让手感刚刚好</h2><label className="setting-label"><span><SpeakerHigh /> 音乐音量</span><b>{Math.round(settings.volume * 100)}%</b><input aria-label="音乐音量" type="range" min="0" max="1" step=".01" value={settings.volume} onChange={e => update('volume', +e.target.value)} /></label><label className="setting-label"><span>打击音效</span><b>{Math.round(settings.hitVolume * 100)}%</b><input aria-label="打击音效" type="range" min="0" max="1" step=".01" value={settings.hitVolume} onChange={e => update('hitVolume', +e.target.value)} /></label><label className="setting-label"><span>音符可见时间</span><b>{settings.travel.toFixed(1)} 秒</b><input aria-label="音符可见时间" type="range" min="1.5" max="4" step=".1" value={settings.travel} onChange={e => update('travel', +e.target.value)} /></label><label className="setting-label"><span>判定偏移</span><b>{settings.offset > 0 ? '+' : ''}{settings.offset} ms</b><input aria-label="判定偏移" type="range" min="-200" max="200" step="5" value={settings.offset} onChange={e => update('offset', +e.target.value)} /></label><p className="muted small">正值让判定时刻延后。声音听到得晚，可尝试增加偏移。</p><button className="secondary calibration-button" onClick={calibrate} disabled={calibrating}>跟随节拍，按空格校准</button><p className="calibration-status" role="status">{calibration || '建议佩戴游玩时使用的耳机进行校准。'}</p><button className="text-button" onClick={() => { setSettings(defaults); setCalibration(''); }} disabled={calibrating}>恢复默认设置</button></> : modal === 'credits' ? <><span className="eyebrow">MUSIC MAKES THE JOURNEY</span><h2 id="dialog-title">音乐鸣谢</h2><p>三首内置作品均由 Kevin MacLeod 创作。</p>{SONGS.map(song => <div className="credit-row" key={song.id}><strong>{song.title}</strong><a href={`https://incompetech.com/music/royalty-free/index.html?isrc=${song.isrc}`} target="_blank" rel="noreferrer">incompetech.com <ArrowRight /></a><small>Kevin MacLeod · CC BY 4.0 · 原音频未修改</small></div>)}<p className="muted small">游戏谱面由本项目编排，与原作者无关联。</p><a className="license-link" href="https://creativecommons.org/licenses/by/4.0/" target="_blank" rel="noreferrer">Creative Commons Attribution 4.0</a></> : <><span className="eyebrow">HOW TO PLAY</span><h2 id="dialog-title">跟着音乐，落在这一拍。</h2><ol className="help-list"><li>音符到达亮线时，按下对应键。长条需按住至尾部到线。</li><li>初级：D、F、空格、J、K。进阶：A、S、D、F、空格、J、K、L、分号。</li><li>Perfect ±55 ms，Great ±110 ms，Good ±160 ms；超过窗口为 Miss。</li><li>准确率按已判定音符的加权命中率计算：100%、75%、40%、0%。每枚长条结算一次。</li><li>Miss 会断连击，但不会中断歌曲。空按不加分。总分最高 1,000,000。</li><li>ESC 暂停，切出窗口自动暂停；重新开始会清空本轮成绩。</li></ol><p className="muted small">导入歌曲自动生成谱面，复杂变速或弱鼓点歌曲的贴合度可能降低。可在设置中调整偏移。</p></>}
    </section></div>}
    <div className="small-screen-note">请使用桌面横屏与实体键盘游玩。</div>
  </main>;
}
