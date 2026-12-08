import { useEffect, useRef } from 'react';
import { MODES } from './game/rules.js';

export function GameCanvas({ sessionRef, player, mode, statusRef, pressed, settingsRef, onFrame, onEnd }) {
  const canvasRef = useRef(null);
  useEffect(() => {
    const canvas = canvasRef.current, ctx = canvas.getContext('2d');
    let frame, lastReport = 0;
    const count = MODES[mode].lanes, center = Math.floor(count / 2);
    const weights = Array.from({ length: count }, (_, i) => i === center ? 1.65 : 1);
    const total = weights.reduce((a, b) => a + b, 0), boundaries = [0];
    for (const v of weights) boundaries.push(boundaries.at(-1) + v / total);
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
      if (session) for (const n of session.notes) {
        if (n.state === 'done') continue;
        const travel = settings.travel, headTime = n.state === 'holding' ? now : n.time;
        const progress = 1 - (headTime - now) / travel;
        if (progress < 0 || progress > 1.12) continue;
        const y = topY + progress * (hitY - topY), width = xAt(boundaries[n.lane + 1], y) - xAt(boundaries[n.lane], y);
        const inset = Math.max(4, width * .21), thickness = 4 + progress * 7;
        if (n.end) {
          const endY = Math.max(topY, topY + (1 - (n.end - now) / travel) * (hitY - topY));
          polygon(n.lane, endY, y, inset); ctx.fillStyle = `${color(n.lane)}28`; ctx.fill(); ctx.strokeStyle = `${color(n.lane)}a0`; ctx.lineWidth = 1; ctx.stroke();
        }
        ctx.shadowBlur = 16; ctx.shadowColor = color(n.lane); polygon(n.lane, y - thickness / 2, y + thickness / 2, inset, 2);
        ctx.fillStyle = color(n.lane); ctx.fill(); ctx.strokeStyle = '#efffff'; ctx.lineWidth = 1.2; ctx.stroke(); ctx.shadowBlur = 0;
      }
      ctx.shadowColor = '#79eeff'; ctx.shadowBlur = 14; ctx.strokeStyle = '#d8fcff'; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.moveTo(xAt(0, hitY), hitY); ctx.lineTo(xAt(1, hitY), hitY); ctx.stroke(); ctx.shadowBlur = 0;
      for (let i = 0; i < count; i++) {
        const active = pressed.current.has(i), feedback = session?.feedback;
        const flash = feedback?.lane === i && now - feedback.time < .18 && feedback.result !== 'MISS';
        if (active || flash) {
          polygon(i, hitY - 45, hitY + 3, 6); ctx.fillStyle = `${color(i)}22`; ctx.fill();
          ctx.shadowBlur = 24; ctx.shadowColor = color(i); ctx.fillStyle = color(i); ctx.fillRect(xAt(boundaries[i], hitY) + 8, hitY - 2, xAt(boundaries[i + 1], hitY) - xAt(boundaries[i], hitY) - 16, 4); ctx.shadowBlur = 0;
        }
        polygon(i, h * .84, h * .89, 7, 9); ctx.fillStyle = active ? `${color(i)}45` : 'rgba(17, 40, 57, .76)'; ctx.fill(); ctx.strokeStyle = `${color(i)}80`; ctx.lineWidth = 1; ctx.stroke();
        ctx.fillStyle = '#edfaff'; ctx.font = `italic ${Math.max(15, Math.min(25, w / 58))}px Arial`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
        ctx.fillText(MODES[mode].labels[i], xAt((boundaries[i] + boundaries[i + 1]) / 2, h * .865), h * .865);
      }
      ctx.restore();
      if (stamp - lastReport > 80) { onFrame({ ...session?.stats(), time: clock, feedback: session?.feedback, now }); lastReport = stamp; }
      frame = requestAnimationFrame(draw);
    }
    frame = requestAnimationFrame(draw); return () => cancelAnimationFrame(frame);
  }, [mode, onEnd, onFrame, player, pressed, sessionRef, settingsRef, statusRef]);
  return <canvas ref={canvasRef} className="game-canvas" tabIndex={0} aria-label={`${MODES[mode].label} ${MODES[mode].lanes} 轨音符航道`} />;
}
