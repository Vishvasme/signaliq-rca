import { useEffect, useRef } from 'react';

/**
 * Decorative 3D background: a rotating neural sphere with travelling signal pulses,
 * floating AI glyphs and a star-dust depth field. Reads theme / accent / motion
 * from <html> data attributes, so it needs no props and touches no app state.
 */

// 24x24 stroke icons
const GLYPHS: string[] = [
  // chip
  'M7 5h10a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2zM9 9h6v6H9zM9 2v3M15 2v3M9 19v3M15 19v3M2 9h3M2 15h3M19 9h3M19 15h3',
  // robot
  'M6 8h12a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2v-8a2 2 0 0 1 2-2zM12 8V4H8M2 14h2M20 14h2M9 13v2M15 13v2',
  // brain
  'M12 5a3 3 0 0 0-6 .5A3.5 3.5 0 0 0 4 11a3.5 3.5 0 0 0 2 6.5A3 3 0 0 0 12 18zM12 5a3 3 0 0 1 6 .5A3.5 3.5 0 0 1 20 11a3.5 3.5 0 0 1-2 6.5A3 3 0 0 1 12 18M9 10c2 0 3 1 3 3M15 10c-2 0-3 1-3 3',
  // sparkles
  'M10 3l1.8 5.2L17 10l-5.2 1.8L10 17l-1.8-5.2L3 10l5.2-1.8zM18 15v6M15 18h6',
  // neural net
  'M5 4a2 2 0 1 0 .01 0M5 16a2 2 0 1 0 .01 0M12 10a2 2 0 1 0 .01 0M19 4a2 2 0 1 0 .01 0M19 16a2 2 0 1 0 .01 0M6.500 7.300L10.500 10.700M6.500 16.700L10.500 13.300M13.500 10.700L17.500 7.300M13.500 13.300L17.500 16.700',
  // database
  'M4 6c0-4 16-4 16 0s-16 4-16 0v12c0 4 16 4 16 0V6M4 12c0 4 16 4 16 0',
  // chat
  'M4 4h16v12H9l-5 4zM8 10h.01M12 10h.01M16 10h.01',
  // signal
  'M2 12h4l3-8 6 16 3-8h4'
];

type V = { x: number; y: number; z: number };
type Float = V & { g: number; phase: number; speed: number; size: number };

const TAU = Math.PI * 2;
const FOCAL = 900;

function buildScene(small: boolean) {
  // Fibonacci sphere with links to the nearest neighbours
  const n = small ? 60 : 130;
  const nodes: V[] = Array.from({ length: n }, (_, i) => {
    const y = 1 - (i / (n - 1)) * 2;
    const r = Math.sqrt(1 - y * y);
    const a = i * 2.399963;
    return { x: Math.cos(a) * r, y, z: Math.sin(a) * r };
  });
  const seen = new Set<string>();
  const edges: Array<[number, number]> = [];
  nodes.forEach((p, i) => {
    nodes
      .map((q, j) => ({ j, d: (p.x - q.x) ** 2 + (p.y - q.y) ** 2 + (p.z - q.z) ** 2 }))
      .sort((a, b) => a.d - b.d)
      .slice(1, 4)
      .forEach(({ j }) => {
        const key = i < j ? `${i}-${j}` : `${j}-${i}`;
        if (!seen.has(key)) {
          seen.add(key);
          edges.push([i, j]);
        }
      });
  });
  const count = small ? 9 : 18;
  const floats: Float[] = Array.from({ length: count }, (_, i) => ({
    // spread across columns so glyphs never clump
    x: ((i + 0.5) / count) * 2 - 1,
    y: (((i * 0.618034) % 1) * 2 - 1) * 0.92,
    z: ((i * 0.381966) % 1) * 2 - 1,
    g: i % GLYPHS.length,
    phase: i * 1.7,
    speed: 0.25 + (i % 5) * 0.06,
    size: 46 + (i % 4) * 9
  }));
  const dust: V[] = Array.from({ length: small ? 60 : 160 }, () => ({
    x: Math.random() * 2 - 1,
    y: Math.random() * 2 - 1,
    z: Math.random() * 2 - 1
  }));
  return { nodes, edges, floats, dust };
}

export function AIBackground() {
  const ref = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = ref.current;
    const ctx = canvas?.getContext('2d');
    if (!canvas || !ctx) return;

    const root = document.documentElement;
    const darkQuery = window.matchMedia('(prefers-color-scheme: dark)');
    const calmQuery = window.matchMedia('(prefers-reduced-motion: reduce)');
    const paths = GLYPHS.map((d) => new Path2D(d));

    let W = 0;
    let H = 0;
    let scene = buildScene(window.innerWidth < 860);
    let dark = false;
    let ac = '#2563eb';
    let alt = '#8b5cf6';
    let raf = 0;
    let t = 0;
    let last = 0;
    const mouse = { x: 0, y: 0, tx: 0, ty: 0 };

    const calm = () => calmQuery.matches || root.dataset.motion === 'reduced';

    const readTheme = () => {
      dark = root.dataset.theme ? root.dataset.theme === 'dark' : darkQuery.matches;
      ac = getComputedStyle(root).getPropertyValue('--ac').trim() || ac;
      alt = dark ? '#c084fc' : '#7c3aed';
    };

    const resize = () => {
      const dpr = Math.min(window.devicePixelRatio || 1, 1.75);
      const small = window.innerWidth < 860;
      if (small !== W < 860 && W) scene = buildScene(small);
      W = window.innerWidth;
      H = window.innerHeight;
      canvas.width = W * dpr;
      canvas.height = H * dpr;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };

    const project = (x: number, y: number, z: number, cx: number, cy: number) => {
      const s = FOCAL / (FOCAL + z);
      return { x: cx + x * s, y: cy + y * s, s };
    };

    const dot = (x: number, y: number, r: number) => {
      ctx.beginPath();
      ctx.arc(x, y, r, 0, TAU);
      ctx.fill();
    };

    const draw = () => {
      ctx.clearRect(0, 0, W, H);
      mouse.x += (mouse.tx - mouse.x) * 0.04;
      mouse.y += (mouse.ty - mouse.y) * 0.04;
      const base = dark ? 1 : 0.8;

      // dust field
      ctx.fillStyle = ac;
      scene.dust.forEach((d, i) => {
        const z = d.z * 500;
        const drift = ((d.y * H * 0.5 - t * 8 * (1 + (i % 3)) + H * 5) % H) - H / 2;
        const p = project(d.x * W * 0.65 + mouse.x * z * 0.08, drift, z, W / 2, H / 2);
        ctx.globalAlpha = base * 0.35 * p.s * (0.6 + 0.4 * Math.sin(t * 1.5 + i));
        dot(p.x, p.y, 1.4 * p.s);
      });

      // perspective data floor
      ctx.strokeStyle = ac;
      ctx.lineWidth = 1;
      const horizon = H * 0.72;
      for (let i = 0; i < 12; i++) {
        const k = ((i + t * 0.35) % 12) / 12;
        const y = horizon + (H - horizon) * k * k;
        ctx.globalAlpha = base * 0.16 * k;
        ctx.beginPath();
        ctx.moveTo(0, y);
        ctx.lineTo(W, y);
        ctx.stroke();
      }
      ctx.globalAlpha = base * 0.07;
      ctx.beginPath();
      for (let i = -10; i <= 10; i++) {
        ctx.moveTo(W / 2 + i * W * 0.03, horizon);
        ctx.lineTo(W / 2 + i * W * 0.14, H);
      }
      ctx.stroke();

      // neural sphere
      const R = Math.min(W, H) * 0.38;
      const cx = W * (W < 860 ? 0.5 : 0.72) + mouse.x * 30;
      const cy = H * 0.46 + mouse.y * 22;
      const ry = t * 0.12 + mouse.x * 0.5;
      const rx = 0.35 + Math.sin(t * 0.17) * 0.18 + mouse.y * 0.3;
      const pts = scene.nodes.map((v) => {
        const x = v.x * Math.cos(ry) + v.z * Math.sin(ry);
        const z0 = -v.x * Math.sin(ry) + v.z * Math.cos(ry);
        const y = v.y * Math.cos(rx) - z0 * Math.sin(rx);
        const z = v.y * Math.sin(rx) + z0 * Math.cos(rx);
        return { ...project(x * R, y * R, z * R, cx, cy), d: (1 - z) / 2 };
      });

      const glow = ctx.createRadialGradient(cx, cy, 0, cx, cy, R * 1.25);
      glow.addColorStop(0, ac);
      glow.addColorStop(1, 'transparent');
      ctx.globalAlpha = dark ? 0.16 : 0.09;
      ctx.fillStyle = glow;
      dot(cx, cy, R * 1.25);

      scene.edges.forEach(([a, b], i) => {
        const p = pts[a];
        const q = pts[b];
        const depth = (p.d + q.d) / 2;
        ctx.globalAlpha = base * (0.06 + depth * 0.34);
        ctx.strokeStyle = i % 4 === 0 ? alt : ac;
        ctx.beginPath();
        ctx.moveTo(p.x, p.y);
        ctx.lineTo(q.x, q.y);
        ctx.stroke();
        if (i % 9 === 0) {
          const k = (t * 0.45 + i * 0.137) % 1;
          ctx.globalAlpha = base * (0.25 + depth * 0.7) * Math.sin(k * Math.PI);
          ctx.fillStyle = alt;
          dot(p.x + (q.x - p.x) * k, p.y + (q.y - p.y) * k, 2.6);
        }
      });
      ctx.fillStyle = ac;
      pts.forEach((p) => {
        ctx.globalAlpha = base * (0.18 + p.d * 0.65);
        dot(p.x, p.y, (1 + p.d * 2.2) * p.s);
      });

      // orbit rings
      for (let i = 0; i < 2; i++) {
        const tilt = i ? -0.5 : 0.35;
        const rr = R * (1.28 + i * 0.2);
        ctx.strokeStyle = i ? alt : ac;
        ctx.globalAlpha = base * 0.2;
        ctx.beginPath();
        ctx.ellipse(cx, cy, rr, rr * 0.28, tilt, 0, TAU);
        ctx.stroke();
        const a = t * (i ? -0.5 : 0.7);
        const ex = Math.cos(a) * rr;
        const ey = Math.sin(a) * rr * 0.28;
        ctx.fillStyle = i ? alt : ac;
        ctx.globalAlpha = base * 0.85;
        dot(cx + ex * Math.cos(tilt) - ey * Math.sin(tilt), cy + ex * Math.sin(tilt) + ey * Math.cos(tilt), 3.5);
      }

      // floating AI glyph tiles, far to near
      [...scene.floats]
        .sort((a, b) => b.z - a.z)
        .forEach((f) => {
          const z = f.z * 380;
          const bob = Math.sin(t * f.speed * 2 + f.phase) * 22;
          const sway = Math.cos(t * f.speed + f.phase) * 30;
          const p = project(
            f.x * W * 0.5 + sway - mouse.x * (z - 200) * 0.1,
            f.y * H * 0.46 + bob - mouse.y * (z - 200) * 0.08,
            z,
            W / 2,
            H / 2
          );
          const s = f.size * p.s;
          const near = 1 - (f.z + 1) / 2;
          const color = f.g % 3 === 0 ? alt : ac;
          ctx.save();
          ctx.translate(p.x, p.y);
          // fake Y-axis spin for a 3D card feel
          ctx.scale(0.72 + 0.28 * Math.abs(Math.cos(t * f.speed + f.phase)), 1);
          ctx.rotate(Math.sin(t * 0.4 + f.phase) * 0.12);
          ctx.beginPath();
          if (ctx.roundRect) ctx.roundRect(-s / 2, -s / 2, s, s, s * 0.26);
          else ctx.rect(-s / 2, -s / 2, s, s);
          ctx.fillStyle = color;
          ctx.globalAlpha = base * (0.05 + near * 0.08);
          ctx.fill();
          ctx.strokeStyle = color;
          ctx.globalAlpha = base * (0.18 + near * 0.35);
          ctx.lineWidth = 1;
          ctx.stroke();
          const k = (s * 0.58) / 24;
          ctx.scale(k, k);
          ctx.translate(-12, -12);
          ctx.lineWidth = 1.6;
          ctx.lineCap = 'round';
          ctx.lineJoin = 'round';
          ctx.globalAlpha = base * (0.3 + near * 0.55);
          ctx.stroke(paths[f.g]);
          ctx.restore();
        });
      ctx.globalAlpha = 1;
    };

    const loop = (now: number) => {
      raf = requestAnimationFrame(loop);
      const dt = now - last;
      if (dt < 30) return; // ~30fps is enough for a backdrop and spares the CPU
      last = now;
      t += Math.min(dt, 100) / 1000;
      draw();
    };

    const restart = () => {
      cancelAnimationFrame(raf);
      readTheme();
      if (calm()) {
        mouse.x = mouse.y = mouse.tx = mouse.ty = 0;
        draw();
      } else raf = requestAnimationFrame(loop);
    };

    const onResize = () => {
      resize();
      restart();
    };
    const onMove = (e: PointerEvent) => {
      mouse.tx = e.clientX / W - 0.5;
      mouse.ty = e.clientY / H - 0.5;
    };

    const observer = new MutationObserver(restart);
    observer.observe(root, { attributes: true, attributeFilter: ['data-theme', 'data-accent', 'data-motion'] });
    darkQuery.addEventListener('change', restart);
    calmQuery.addEventListener('change', restart);
    window.addEventListener('resize', onResize);
    window.addEventListener('pointermove', onMove, { passive: true });
    onResize();

    return () => {
      cancelAnimationFrame(raf);
      observer.disconnect();
      darkQuery.removeEventListener('change', restart);
      calmQuery.removeEventListener('change', restart);
      window.removeEventListener('resize', onResize);
      window.removeEventListener('pointermove', onMove);
    };
  }, []);

  return <canvas ref={ref} className="ai-bg" aria-hidden="true" />;
}
