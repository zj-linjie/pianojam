import { useEffect, useRef } from 'react';
import { MODES } from './game/rules.js';

export function GameCanvas({ sessionRef, player, mode, statusRef, pressed, releasedAt, settingsRef, onFrame, onEnd }) {
  const canvasRef = useRef(null);
  useEffect(() => {
    const canvas = canvasRef.current, ctx = canvas.getContext('2d');
    let frame, lastReport = 0;
    const count = MODES[mode].lanes, center = Math.floor(count / 2);
    const weights = Array.from({ length: count }, (_, i) => i === center ? 1.65 : 1);
    const total = weights.reduce((a, b) => a + b, 0), boundaries = [0];
    for (const v of weights) boundaries.push(boundaries.at(-1) + v / total);
    const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
    const bursts = [];
    let previousSession;
    function draw(stamp) {
      const box = canvas.getBoundingClientRect(), w = box.width, h = box.height, dpr = Math.min(devicePixelRatio, 2);
      if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) { canvas.width = Math.round(w * dpr); canvas.height = Math.round(h * dpr); }
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0); ctx.clearRect(0, 0, w, h);
      const session = sessionRef.current, settings = settingsRef.current;
      const clock = player.time(), now = clock - settings.offset / 1000;
      if (statusRef.current === 'playing' && session) {
        session.tick(now, pressed.current);
        if (clock >= player.buffer.duration + 0.3 + Math.max(0, settings.offset / 1000)) { session.close(now); onEnd(); }
      }
      const playing = statusRef.current === 'playing';
      if (!playing || session !== previousSession) bursts.length = 0;
      previousSession = session;
      for (const { lane, tail } of session?.takeHits() ?? []) {
        if (!playing) continue;
        const particles = reducedMotion.matches ? [] : Array.from({ length: tail ? 10 : 17 }, () => ({
          spread: Math.random() * .82 - .41,
          rise: .36 + Math.random() * .64,
          life: .60 + Math.random() * .40,
          width: 1 + Math.random() * 1.4,
        }));
        bursts.push({ lane, tail, start: stamp, particles });
      }
      const topY = h * .16, hitY = h * .79, baseY = h * .95;
      const xAt = (fraction, y) => {
        const width = w * (y <= hitY ? .30 + .64 * (y - topY) / (hitY - topY) : .94 + .02 * (y - hitY) / (baseY - hitY));
        return w / 2 + (fraction - .5) * width;
      };
      function polygon(lane, y1, y2, inset = 0, radius = 0) {
        const a = boundaries[lane], b = boundaries[lane + 1];
        const points = [[xAt(a,y1)+inset,y1],[xAt(b,y1)-inset,y1],[xAt(b,y2)-inset,y2],[xAt(a,y2)+inset,y2]];
        ctx.beginPath();
        for (let i = 0; i < 4; i++) {
          const p = points[i], prev = points[(i+3)%4], next = points[(i+1)%4];
          const before = Math.min(.4, radius / (Math.hypot(prev[0]-p[0],prev[1]-p[1]) || 1));
          const after = Math.min(.4, radius / (Math.hypot(next[0]-p[0],next[1]-p[1]) || 1));
          const start = [p[0]+(prev[0]-p[0])*before,p[1]+(prev[1]-p[1])*before];
          if (i === 0) ctx.moveTo(...start); else ctx.lineTo(...start);
          ctx.quadraticCurveTo(p[0],p[1],p[0]+(next[0]-p[0])*after,p[1]+(next[1]-p[1])*after);
        }
        ctx.closePath();
      }
      const color = i => i < center ? '#79eeff' : i > center ? '#ff9aa9' : '#d8fcff';
      ctx.save(); ctx.beginPath(); ctx.moveTo(xAt(0, topY), topY); ctx.lineTo(xAt(1, topY), topY); ctx.lineTo(xAt(1, hitY), hitY); ctx.lineTo(xAt(1, baseY), baseY); ctx.lineTo(xAt(0, baseY), baseY); ctx.lineTo(xAt(0, hitY), hitY); ctx.closePath();
      ctx.fillStyle = 'rgba(4, 15, 28, .89)'; ctx.fill();
      for (let i = 0; i <= count; i++) {
        ctx.beginPath(); ctx.moveTo(xAt(boundaries[i], topY), topY); ctx.lineTo(xAt(boundaries[i], hitY), hitY); ctx.lineTo(xAt(boundaries[i], baseY), baseY);
        ctx.strokeStyle = i <= center ? 'rgba(121,238,255,.58)' : 'rgba(255,154,169,.58)'; ctx.lineWidth = i === 0 || i === count ? 1.5 : .8; if (i === 0 || i === count) { ctx.shadowColor = i === 0 ? '#79eeff' : '#ff9aa9'; ctx.shadowBlur = 10; } ctx.stroke(); ctx.shadowBlur = 0;
      }
      for (let i = bursts.length - 1; i >= 0; i--) {
        const { lane, tail, start, particles } = bursts[i];
        const progress = (stamp - start) / (tail ? 180 : 260);
        if (progress >= 1) { bursts.splice(i, 1); continue; }
        const burstHeight = Math.min(hitY - topY, h * (tail ? .067 : .13));
        const left = boundaries[lane], right = boundaries[lane + 1];
        const x = xAt((left + right) / 2, hitY);
        const width = xAt(right, hitY) - xAt(left, hitY);
        ctx.save();
        polygon(lane, hitY - burstHeight, hitY + 3, 2);
        ctx.clip();
        ctx.shadowColor = color(lane); ctx.shadowBlur = 12;
        ctx.fillStyle = color(lane);
        ctx.globalAlpha = Math.max(0, 1 - progress * 3);
        ctx.fillRect(x - width * .26, hitY - 3, width * .52, 6);
        ctx.strokeStyle = color(lane); ctx.lineCap = 'round';
        for (const particle of particles) {
          const age = progress / particle.life;
          if (age >= 1) continue;
          const distance = 1 - (1 - age) ** 2;
          const dx = particle.spread * width, dy = -particle.rise * burstHeight;
          ctx.globalAlpha = (1 - age) ** 1.4;
          ctx.lineWidth = particle.width;
          ctx.beginPath();
          ctx.moveTo(x + dx * distance, hitY + dy * distance);
          const trail = Math.max(0, distance - .16 * (1 - age));
          ctx.lineTo(x + dx * trail, hitY + dy * trail);
          ctx.stroke();
        }
        ctx.restore();
      }
      if (session) for (const n of session.notes) {
        if (n.state === 'done') continue;
        const holding = n.state === 'holding';
        const lit = holding && playing && pressed.current.has(n.lane);
        const travel = settings.travel, headTime = holding ? now : n.time;
        const progress = 1 - (headTime - now) / travel;
        if (progress < 0 || progress > 1.12) continue;
        const y = topY + progress * (hitY - topY), width = xAt(boundaries[n.lane + 1], y) - xAt(boundaries[n.lane], y);
        const inset = Math.max(4, width * .21), thickness = 4 + progress * 7;
        if (n.end) {
          const endY = Math.max(topY, topY + (1 - (n.end - now) / travel) * (hitY - topY));
          polygon(n.lane, endY, y, inset);
          ctx.fillStyle = `${color(n.lane)}28`;
          if (lit) {
            const glow = ctx.createLinearGradient(0, endY, 0, y);
            glow.addColorStop(0, `${color(n.lane)}28`);
            glow.addColorStop(1, `${color(n.lane)}78`);
            ctx.fillStyle = glow;
          }
          ctx.fill();
          ctx.strokeStyle = lit ? color(n.lane) : `${color(n.lane)}a0`; ctx.lineWidth = lit ? 1.7 : 1; ctx.stroke();
        }
        ctx.shadowBlur = lit ? 22 + (reducedMotion.matches ? 0 : 5 * Math.sin(clock * 14)) : 16;
        ctx.shadowColor = color(n.lane); polygon(n.lane, y - thickness / 2, y + thickness / 2, inset, 2);
        ctx.fillStyle = color(n.lane); ctx.fill(); ctx.strokeStyle = '#efffff'; ctx.lineWidth = 1.2; ctx.stroke(); ctx.shadowBlur = 0;
      }
      ctx.shadowColor = '#79eeff'; ctx.shadowBlur = 14; ctx.strokeStyle = '#d8fcff'; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.moveTo(xAt(0, hitY), hitY); ctx.lineTo(xAt(1, hitY), hitY); ctx.stroke(); ctx.shadowBlur = 0;
      for (let i = 0; i < count; i++) {
        const active = playing && pressed.current.has(i);
        const fade = playing ? Math.min(1, Math.max(0, 1 - (stamp - (releasedAt.current.get(i) ?? -Infinity)) / 120)) : 0;
        const intensity = active ? 1 : fade;
        const padTop = h * .84, padBottom = h * .89, inset = 7;
        polygon(i, padTop, padBottom, inset, 9);
        ctx.fillStyle = 'rgba(17, 40, 57, .76)'; ctx.fill();
        ctx.strokeStyle = `${color(i)}80`; ctx.lineWidth = 1; ctx.stroke();
        if (intensity) {
          ctx.save();
          ctx.globalAlpha = intensity;
          ctx.fillStyle = `${color(i)}68`; ctx.fill();
          ctx.strokeStyle = color(i); ctx.lineWidth = 2.4;
          ctx.shadowColor = color(i); ctx.shadowBlur = 10; ctx.stroke(); ctx.shadowBlur = 0;
          if (active) {
            polygon(i, padTop + 2, padTop + 7, inset + 2, 2);
            ctx.fillStyle = '#07121f90'; ctx.fill();
          }
          ctx.restore();
        }
        ctx.fillStyle = '#edfaff'; ctx.font = `italic ${Math.max(15, Math.min(25, w / 58))}px Arial`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
        ctx.fillText(MODES[mode].labels[i], xAt((boundaries[i] + boundaries[i + 1]) / 2, h * .865), h * .865);
      }
      ctx.restore();
      if (stamp - lastReport > 80) { onFrame({ ...session?.stats(), time: clock, feedback: session?.feedback, now }); lastReport = stamp; }
      frame = requestAnimationFrame(draw);
    }
    frame = requestAnimationFrame(draw); return () => cancelAnimationFrame(frame);
  }, [mode, onEnd, onFrame, player, pressed, releasedAt, sessionRef, settingsRef, statusRef]);
  return <canvas ref={canvasRef} className="game-canvas" tabIndex={0} aria-label={`${MODES[mode].label} ${MODES[mode].lanes} 轨音符航道`} />;
}
