import { useEffect, useRef } from 'react';

const MAX_RIPPLES = 11;
const MAX_DROPS = 24;
const TRAIL_MS = 340;

/**
 * Ambient flood cursor — a calm water wake.
 *
 * Moving the pointer drags a soft bead through the page and leaves a short
 * wet trail. Every so often it releases one low, slow wavefront that drifts
 * out and fades, the way a ripple spreads across a still surface. Nothing is
 * bright or fast: the whole layer should read as water underfoot, not an
 * effect competing with the page. Idles out completely when the pointer rests.
 */
export default function WaterCursor() {
  const canvasRef = useRef(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return undefined;

    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)');
    const coarse = window.matchMedia('(pointer: coarse)');
    if (reduce.matches || coarse.matches) return undefined;

    const ctx = canvas.getContext('2d');
    if (!ctx) return undefined;

    let w = 0;
    let h = 0;
    let raf = 0;

    const ripples = [];
    const drops = [];
    const trail = [];

    const pointer = { x: -1e4, y: -1e4, moved: 0 };
    const bead = { x: 0, y: 0, level: 0 };
    let lastX = 0;
    let lastY = 0;
    let lastSpawn = 0;
    let lastFrame = 0;

    const resize = () => {
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      w = window.innerWidth;
      h = window.innerHeight;
      canvas.width = Math.round(w * dpr);
      canvas.height = Math.round(h * dpr);
      canvas.style.width = `${w}px`;
      canvas.style.height = `${h}px`;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };

    /** Low, gently wobbling ring — a surface ripple seen at a shallow angle. */
    const ringPath = (cx, cy, radius, tilt, seed, phase) => {
      ctx.beginPath();
      for (let i = 0; i <= 36; i += 1) {
        const a = (i / 36) * Math.PI * 2;
        const wob = 1 + Math.sin(a * 2 + seed + phase) * 0.03;
        const x = cx + Math.cos(a) * radius * wob;
        const y = cy + Math.sin(a) * radius * tilt * wob;
        if (i === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.closePath();
    };

    /** Upper arc only: the soft light that sits on a crest. */
    const crestPath = (cx, cy, radius, tilt, seed, phase) => {
      ctx.beginPath();
      for (let i = 0; i <= 18; i += 1) {
        const a = Math.PI * 1.06 + (i / 18) * Math.PI * 0.88;
        const wob = 1 + Math.sin(a * 2 + seed + phase) * 0.03;
        const x = cx + Math.cos(a) * radius * wob;
        const y = cy + Math.sin(a) * radius * tilt * wob;
        if (i === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
    };

    const spawnRipple = (x, y, boost = 1) => {
      ripples.push({
        x,
        y,
        born: performance.now(),
        life: 1700 + Math.random() * 900,
        from: 5 + Math.random() * 5,
        to: (34 + Math.random() * 28) * boost,
        tilt: 0.24 + Math.random() * 0.12,
        seed: Math.random() * Math.PI * 2,
      });
      if (ripples.length > MAX_RIPPLES) ripples.splice(0, ripples.length - MAX_RIPPLES);
    };

    const spawnDrop = (x, y) => {
      const angle = Math.random() * Math.PI * 2;
      const speed = 50 + Math.random() * 90;
      drops.push({
        x,
        y,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed * 0.4 - (30 + Math.random() * 50),
        born: performance.now(),
        life: 620 + Math.random() * 320,
        r: 1 + Math.random() * 1.5,
      });
      if (drops.length > MAX_DROPS) drops.splice(0, drops.length - MAX_DROPS);
    };

    const draw = (now) => {
      raf = 0;
      ctx.clearRect(0, 0, w, h);

      // Soft wet trail behind the pointer.
      while (trail.length && now - trail[0].t > TRAIL_MS) trail.shift();
      for (let i = 0; i < trail.length; i += 1) {
        const p = trail[i];
        const age = (now - p.t) / TRAIL_MS;
        const radius = p.r * (1 - age * 0.7);
        if (radius <= 0.2) continue;
        ctx.beginPath();
        ctx.arc(p.x, p.y, radius, 0, Math.PI * 2);
        ctx.fillStyle = `rgba(72, 202, 196, ${0.05 * (1 - age)})`;
        ctx.fill();
      }

      // The bead of water following the pointer and the faint light it throws.
      const active = now - pointer.moved < 1100 && pointer.x > -1000;
      bead.level += ((active ? 1 : 0) - bead.level) * 0.08;
      bead.x += (pointer.x - bead.x) * 0.12;
      bead.y += (pointer.y - bead.y) * 0.12;

      if (bead.level > 0.02) {
        const halo = ctx.createRadialGradient(bead.x, bead.y, 0, bead.x, bead.y, 170);
        halo.addColorStop(0, `rgba(150, 240, 234, ${0.05 * bead.level})`);
        halo.addColorStop(0.35, `rgba(64, 200, 198, ${0.03 * bead.level})`);
        halo.addColorStop(1, 'rgba(38, 168, 172, 0)');
        ctx.fillStyle = halo;
        ctx.beginPath();
        ctx.arc(bead.x, bead.y, 170, 0, Math.PI * 2);
        ctx.fill();

        ctx.beginPath();
        ctx.ellipse(bead.x, bead.y, 5.6, 4.4, 0, 0, Math.PI * 2);
        ctx.fillStyle = `rgba(30, 150, 158, ${0.08 * bead.level})`;
        ctx.fill();
        ctx.beginPath();
        ctx.ellipse(bead.x, bead.y, 3, 2.4, 0, 0, Math.PI * 2);
        ctx.fillStyle = `rgba(228, 252, 250, ${0.14 * bead.level})`;
        ctx.fill();
        ctx.beginPath();
        ctx.arc(bead.x - 1, bead.y - 1.1, 1, 0, Math.PI * 2);
        ctx.fillStyle = `rgba(255, 255, 255, ${0.4 * bead.level})`;
        ctx.fill();
      }

      // Slow, low wavefronts.
      for (let i = ripples.length - 1; i >= 0; i -= 1) {
        const r = ripples[i];
        const age = (now - r.born) / r.life;
        if (age >= 1) {
          ripples.splice(i, 1);
          continue;
        }
        const eased = 1 - (1 - age) ** 2.4;
        const radius = r.from + (r.to - r.from) * eased;
        // fade in softly, then ease out — no sudden ring at the cursor
        const fade = Math.min(age * 6, 1) * (1 - age) ** 1.6;
        const phase = age * 2.4;

        ringPath(r.x, r.y, radius, r.tilt, r.seed, phase);
        ctx.strokeStyle = `rgba(46, 186, 184, ${0.24 * fade})`;
        ctx.lineWidth = 1.1 * (1 - age * 0.7) + 0.25;
        ctx.stroke();

        crestPath(r.x, r.y, radius, r.tilt, r.seed, phase);
        ctx.strokeStyle = `rgba(255, 255, 255, ${0.2 * fade})`;
        ctx.lineWidth = 0.9 * (1 - age * 0.7) + 0.2;
        ctx.stroke();
      }

      // A few quiet droplets after a click.
      for (let i = drops.length - 1; i >= 0; i -= 1) {
        const d = drops[i];
        const age = (now - d.born) / d.life;
        if (age >= 1) {
          drops.splice(i, 1);
          continue;
        }
        const dt = lastFrame ? Math.min((now - lastFrame) / 1000, 1 / 20) : 1 / 60;
        d.vy += 620 * dt;
        d.x += d.vx * dt;
        d.y += d.vy * dt;
        d.vx *= 0.99;

        ctx.beginPath();
        ctx.ellipse(d.x, d.y, d.r, d.r * 1.1, 0, 0, Math.PI * 2);
        ctx.fillStyle = `rgba(78, 198, 194, ${0.3 * (1 - age)})`;
        ctx.fill();
      }

      lastFrame = now;
      if (ripples.length || drops.length || trail.length || bead.level > 0.02) {
        raf = requestAnimationFrame(draw);
      }
    };

    const ensureLoop = () => {
      if (!raf) raf = requestAnimationFrame(draw);
    };

    const onMove = (event) => {
      const { clientX: x, clientY: y } = event;
      const now = performance.now();
      const dist = Math.hypot(x - lastX, y - lastY);

      pointer.x = x;
      pointer.y = y;
      pointer.moved = now;

      trail.push({ x, y, t: now, r: 3.6 + Math.min(dist / 30, 2.6) });
      if (trail.length > 14) trail.shift();

      // One ripple at a time, only every so often: the wake stays sparse.
      if (dist > 14 && now - lastSpawn > 185) {
        spawnRipple(x, y, 0.85 + Math.min(dist / 60, 0.5));
        lastX = x;
        lastY = y;
        lastSpawn = now;
      }
      ensureLoop();
    };

    const onDown = (event) => {
      pointer.moved = performance.now();
      ensureLoop();
      const { clientX: x, clientY: y } = event;
      spawnRipple(x, y, 1.7);
      spawnRipple(x, y, 1.1);
      for (let i = 0; i < 4; i += 1) spawnDrop(x, y);
    };

    const onLeave = () => {
      pointer.x = -1e4;
      pointer.y = -1e4;
    };

    resize();
    window.addEventListener('resize', resize);
    window.addEventListener('pointermove', onMove, { passive: true });
    window.addEventListener('pointerdown', onDown, { passive: true });
    window.addEventListener('blur', onLeave);

    return () => {
      if (raf) cancelAnimationFrame(raf);
      window.removeEventListener('resize', resize);
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerdown', onDown);
      window.removeEventListener('blur', onLeave);
    };
  }, []);

  return <canvas ref={canvasRef} className="water-cursor" aria-hidden="true" />;
}
