import { useEffect, useRef } from 'react';
import type { OrbState } from '../lib/orbStates';

interface SentinelHologramProps {
  state: OrbState;
  audioLevel: number;
  accentColor: string;
  size?: number;
  onPress: () => void;
}

function hexToRgb(hex: string): [number, number, number] {
  const clean = hex.replace('#', '');
  const num = parseInt(clean.length === 3 ? clean.replace(/(.)/g, '$1$1') : clean, 16);
  return [(num >> 16) & 255, (num >> 8) & 255, num & 255];
}

/**
 * Self-contained real-time holographic Sentinel bust (zero external GLB/CDN dependency).
 * Head contour lines, neural throat veins, eye/core aperture (no mouth), and ridged
 * horizon mountains react to voice level, thinking state, and active accent color.
 */
export function SentinelHologram({
  state,
  audioLevel,
  accentColor,
  size = 280,
  onPress,
}: SentinelHologramProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const stateRef = useRef(state);
  const levelRef = useRef(audioLevel);
  const accentRef = useRef(accentColor);

  stateRef.current = state;
  levelRef.current = audioLevel;
  accentRef.current = accentColor;

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const w = size;
    const h = size;
    canvas.width = w * dpr;
    canvas.height = h * dpr;
    ctx.scale(dpr, dpr);

    // Deterministic seeded dust particles
    const dust = Array.from({ length: 72 }, (_, i) => {
      const s = Math.sin(i * 127.1) * 43758.5453;
      const r1 = s - Math.floor(s);
      const s2 = Math.sin(i * 269.5) * 43758.5453;
      const r2 = s2 - Math.floor(s2);
      return { x: r1, y: r2, speed: 0.015 + (i % 5) * 0.008, sz: 0.8 + (i % 3) * 0.65 };
    });

    let rafId = 0;
    let t = 0;
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    const draw = () => {
      const st = stateRef.current;
      const [ar, ag, ab] = hexToRgb(accentRef.current || '#ff2a1f');
      const isThinking = st === 'easy' || st === 'normal' || st === 'hard' || st === 'tool';
      const isSpeaking = st === 'speak';
      const isListening = st === 'listen' || st === 'wake';
      const isError = st === 'error';

      const targetAmp = isSpeaking
        ? 0.45 + Math.abs(Math.sin(t * 7.2)) * 0.45
        : isThinking
        ? 0.3 + Math.abs(Math.sin(t * 5.0)) * 0.25
        : levelRef.current;

      t += reduced ? 0.005 : 0.022;
      const cx = w / 2;
      const cy = h * 0.46;
      const breath = Math.sin(t * 1.4) * 3;
      const yaw = Math.sin(t * 0.6) * (isThinking ? 5.5 : 3.2);
      const nod = Math.cos(t * 0.9) * (isSpeaking ? 3.5 : 1.8);

      ctx.clearRect(0, 0, w, h);

      // Subtle atmospheric backdrop glow
      const bg = ctx.createRadialGradient(cx, cy, 8, cx, cy, w * 0.48);
      bg.addColorStop(0, `rgba(${ar},${ag},${ab},${0.22 + targetAmp * 0.14})`);
      bg.addColorStop(0.55, `rgba(${ar},${ag},${ab},0.05)`);
      bg.addColorStop(1, 'rgba(3,1,2,0)');
      ctx.fillStyle = bg;
      ctx.fillRect(0, 0, w, h);

      // Ridged hologram horizon mountains at bottom
      const ridgeY = h * 0.80;
      for (let layer = 0; layer < 3; layer++) {
        ctx.beginPath();
        const base = ridgeY + layer * 11;
        ctx.moveTo(0, h);
        for (let x = 0; x <= w; x += 6) {
          const n =
            Math.sin(x * 0.03 + t * 0.4 + layer * 1.7) * (10 - layer * 2) +
            Math.cos(x * 0.075 - layer) * 4;
          ctx.lineTo(x, base + n - (1 - Math.abs(x - cx) / cx) * (16 - layer * 4));
        }
        ctx.lineTo(w, h);
        ctx.closePath();
        ctx.strokeStyle = `rgba(${ar},${ag},${ab},${0.28 - layer * 0.07})`;
        ctx.lineWidth = 1;
        ctx.stroke();
      }

      // Hologram bust silhouette + horizontal contour scan slices
      const headW = w * 0.255;
      const headH = h * 0.31;
      const hx = cx + yaw * 0.7;
      const hy = cy - 10 + breath * 0.5 + nod * 0.5;

      // Contour slices across cranium, jaw, neck, and shoulders
      const slices = 22;
      for (let i = 0; i < slices; i++) {
        const u = i / (slices - 1); // 0 top .. 1 shoulders
        let sy = hy - headH * 0.85 + u * (headH * 2.25);
        let rx = 0;
        if (u < 0.42) {
          // Cranium
          const v = u / 0.42;
          rx = headW * Math.sin(v * Math.PI * 0.72 + 0.25);
        } else if (u < 0.68) {
          // Cheek to jawline taper
          const v = (u - 0.42) / 0.26;
          rx = headW * (0.94 - v * 0.46);
        } else if (u < 0.8) {
          // Neck
          rx = headW * 0.38;
        } else {
          // Shoulders flare
          const v = (u - 0.8) / 0.2;
          rx = headW * (0.48 + v * 1.15);
          sy += v * 4;
        }

        const ripple =
          isSpeaking || isListening
            ? Math.sin(u * 14 - t * 6.5) * (2.5 + targetAmp * 5)
            : isThinking
            ? Math.sin(u * 10 - t * 5) * 2
            : 0;
        const glitchX = isError && i % 4 === 0 ? Math.sin(t * 25 + i) * 7 : 0;

        ctx.beginPath();
        ctx.ellipse(hx + glitchX, sy, Math.max(4, rx + ripple), Math.max(2, rx * 0.16), 0, 0, Math.PI * 2);
        const alpha = u > 0.75 ? 0.28 : 0.16 + Math.sin(u * Math.PI) * 0.34;
        ctx.strokeStyle = `rgba(${ar},${ag},${ab},${alpha + targetAmp * 0.12})`;
        ctx.lineWidth = i % 3 === 0 ? 1.25 : 0.75;
        ctx.stroke();
      }

      // Vertical meridian ribs (gives 3D sculpted helmet/head depth)
      for (let m = -3; m <= 3; m++) {
        const frac = m / 3;
        ctx.beginPath();
        ctx.moveTo(hx + frac * headW * 0.2, hy - headH * 0.84);
        ctx.bezierCurveTo(
          hx + frac * headW * 1.05,
          hy - headH * 0.3,
          hx + frac * headW * 0.92,
          hy + headH * 0.35,
          hx + frac * headW * 0.42,
          hy + headH * 0.92
        );
        ctx.strokeStyle = `rgba(${ar},${ag},${ab},${0.22 - Math.abs(frac) * 0.08})`;
        ctx.lineWidth = m === 0 ? 1.4 : 0.85;
        ctx.stroke();
      }

      // Throat & cranial gold/accent neural synapses
      const veins = 6;
      for (let v = 0; v < veins; v++) {
        const side = v % 2 === 0 ? -1 : 1;
        const offset = Math.floor(v / 2) * 8 + 7;
        const pulse = (Math.sin(t * (isThinking ? 8 : 3.2) + v * 1.3) + 1) / 2;
        ctx.beginPath();
        ctx.moveTo(hx + side * (offset * 0.55), hy + headH * 0.48);
        ctx.quadraticCurveTo(
          hx + side * (offset * 1.15),
          hy + headH * 0.82,
          hx + side * (offset * 2.25),
          hy + headH * 1.25
        );
        ctx.strokeStyle = isThinking
          ? `rgba(255, 196, 84, ${0.25 + pulse * 0.55})`
          : `rgba(${ar}, ${ag}, ${ab}, ${0.22 + pulse * 0.42})`;
        ctx.lineWidth = 1.1 + pulse * 0.7;
        ctx.stroke();
      }

      // Twin luminous Sentinel eyes / visor core (no mouth)
      const eyeY = hy - headH * 0.06;
      const eyeSpan = headW * 0.42;
      const eyeIntensity = 0.7 + targetAmp * 0.3;
      [-1, 1].forEach((side) => {
        const ex = hx + side * eyeSpan;
        const glow = ctx.createRadialGradient(ex, eyeY, 0, ex, eyeY, 18 + targetAmp * 8);
        glow.addColorStop(0, `rgba(255, 240, 236, ${eyeIntensity})`);
        glow.addColorStop(0.32, `rgba(${ar}, ${ag}, ${ab}, ${0.85})`);
        glow.addColorStop(1, `rgba(${ar}, ${ag}, ${ab}, 0)`);
        ctx.fillStyle = glow;
        ctx.beginPath();
        ctx.arc(ex, eyeY, 18 + targetAmp * 8, 0, Math.PI * 2);
        ctx.fill();

        // Crisp narrow horizontal optic slit
        ctx.fillStyle = '#fff5f5';
        ctx.beginPath();
        ctx.ellipse(ex, eyeY, 7 + targetAmp * 2.5, 2.2 + targetAmp * 1.2, side * -0.16, 0, Math.PI * 2);
        ctx.fill();
      });

      // Forehead / voice core resonance node
      const coreGlow = ctx.createRadialGradient(hx, hy - headH * 0.34, 0, hx, hy - headH * 0.34, 16 + targetAmp * 14);
      coreGlow.addColorStop(0, isThinking ? 'rgba(255,220,140,0.85)' : `rgba(255,235,235,${0.45 + targetAmp * 0.45})`);
      coreGlow.addColorStop(1, `rgba(${ar},${ag},${ab},0)`);
      ctx.fillStyle = coreGlow;
      ctx.beginPath();
      ctx.arc(hx, hy - headH * 0.34, 16 + targetAmp * 14, 0, Math.PI * 2);
      ctx.fill();

      // Drifting holographic dust
      dust.forEach((p, idx) => {
        const px = ((p.x + Math.sin(t * 0.25 + idx) * 0.03) * w + w) % w;
        const py = ((p.y - t * p.speed * 0.14) % 1 + 1) % 1 * h;
        ctx.fillStyle = idx % 5 === 0 ? `rgba(255, 224, 178, 0.45)` : `rgba(${ar},${ag},${ab},0.36)`;
        ctx.beginPath();
        ctx.arc(px, py, p.sz, 0, Math.PI * 2);
        ctx.fill();
      });

      rafId = requestAnimationFrame(draw);
    };

    draw();
    return () => cancelAnimationFrame(rafId);
  }, [size]);

  return (
    <button
      type="button"
      onClick={onPress}
      aria-label="Tap Sentinel hologram to speak or interrupt"
      data-testid="sentinel-hologram-button"
      className="relative flex items-center justify-center rounded-full focus:outline-none focus-visible:ring-2 focus-visible:ring-white/40 active:scale-[0.98] transition-transform cursor-pointer"
      style={{ width: size, height: size }}
    >
      <canvas
        ref={canvasRef}
        data-state={state}
        style={{
          width: size,
          height: size,
          WebkitMaskImage: 'radial-gradient(ellipse 68% 68% at 50% 48%, #000 54%, transparent 98%)',
          maskImage: 'radial-gradient(ellipse 68% 68% at 50% 48%, #000 54%, transparent 98%)',
        }}
        className="pointer-events-none block"
      />
    </button>
  );
}
