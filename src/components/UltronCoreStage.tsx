import { useEffect, useRef } from 'react';
import type { Look, OrbStyle } from '../types';
import { NeuralOrb } from '../lib/neuralOrb';
import { drawSphere, fire, makeMesh } from '../lib/neuralSphere';
import { OrbParams, demoFrame, type OrbState } from '../lib/orbStates';
import { SentinelHologram } from './SentinelHologram';

interface UltronCoreStageProps {
  look: Look;
  orbStyle: OrbStyle;
  state: OrbState;
  audioLevel: number;
  accentColor: string;
  demoActive: boolean;
  size?: number;
  onPress: () => void;
  onDemoStateLabel?: (state: OrbState) => void;
}

function isSoftwareWebGL(): boolean {
  try {
    const test = document.createElement('canvas');
    const gl = test.getContext('webgl2') || test.getContext('webgl');
    if (!gl) return true;
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    if (!ext) return false;
    const renderer = String(gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) || '');
    return /swiftshader|llvmpipe|software|mesa offscreen/i.test(renderer);
  } catch {
    return true;
  }
}

export function UltronCoreStage({
  look,
  orbStyle,
  state,
  audioLevel,
  accentColor,
  demoActive,
  size = 250,
  onPress,
  onDemoStateLabel,
}: UltronCoreStageProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const stateRef = useRef<OrbState>(state);
  const levelRef = useRef<number>(audioLevel);
  const accentRef = useRef<string>(accentColor);
  const demoRef = useRef<boolean>(demoActive);
  const onDemoLabelRef = useRef(onDemoStateLabel);

  stateRef.current = state;
  levelRef.current = audioLevel;
  accentRef.current = accentColor;
  demoRef.current = demoActive;
  onDemoLabelRef.current = onDemoStateLabel;

  useEffect(() => {
    if (look !== 'orb') return;
    const canvas = canvasRef.current;
    if (!canvas) return;

    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = size * dpr;
    canvas.height = size * dpr;

    const allowWebGL = orbStyle === 'neural' && !isSoftwareWebGL();
    const orb = allowWebGL ? NeuralOrb.create(canvas, 56000) : null;
    const ctx = orb ? null : canvas.getContext('2d');
    const mesh = orb ? null : makeMesh(520, 170, 3, 72);
    const orbParams = new OrbParams();

    let lastState: OrbState = stateRef.current;
    let stateSince = performance.now();
    let prevTime = performance.now();
    let rafId = 0;

    const renderLoop = (now: number) => {
      const dt = Math.min(0.05, Math.max(0.001, (now - prevTime) / 1000));
      prevTime = now;

      const tour = demoRef.current ? demoFrame(now / 1000) : null;
      const liveState: OrbState = tour ? tour.state : stateRef.current;
      if (liveState !== lastState) {
        lastState = liveState;
        stateSince = now;
        if (tour && onDemoLabelRef.current) onDemoLabelRef.current(liveState);
        if (mesh && (liveState === 'wake' || liveState === 'hard' || liveState === 'tool' || liveState === 'success')) {
          fire(mesh, 10, 5);
        }
      }

      const amp = tour
        ? tour.amp
        : liveState === 'speak'
        ? 0.35 + Math.abs(Math.sin(now / 130)) * 0.45
        : levelRef.current;
      const listen = tour ? tour.listen : liveState === 'listen' ? levelRef.current : 0;

      if (orb && !orb.contextLost) {
        orb.render({
          t: now / 1000,
          dt,
          params: orbParams.step(liveState, dt),
          stateAge: (now - stateSince) / 1000,
          amp,
          listen,
          sinceWake: tour ? tour.sinceWake : liveState === 'wake' ? (now - stateSince) / 1000 : Infinity,
          sinceDone: tour ? tour.sinceDone : liveState === 'success' ? (now - stateSince) / 1000 : Infinity,
          accent: accentRef.current,
        });
      } else if (ctx && mesh) {
        ctx.save();
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
        ctx.clearRect(0, 0, size, size);
        const swellLevel =
          liveState === 'hard'
            ? 0.85
            : liveState === 'normal' || liveState === 'tool'
            ? 0.55
            : liveState === 'easy'
            ? 0.32
            : Math.max(amp, listen);
        drawSphere(ctx, mesh, size / 2, size * 0.34, now, swellLevel, accentRef.current);
        ctx.restore();
      }

      rafId = requestAnimationFrame(renderLoop);
    };

    rafId = requestAnimationFrame(renderLoop);
    return () => {
      cancelAnimationFrame(rafId);
      orb?.dispose();
    };
  }, [look, orbStyle, size]);

  if (look === 'humanoid') {
    return (
      <SentinelHologram
        state={state}
        audioLevel={audioLevel}
        accentColor={accentColor}
        size={Math.min(size + 30, 310)}
        onPress={onPress}
      />
    );
  }

  const thinking = state === 'easy' || state === 'normal' || state === 'hard' || state === 'tool';
  const idle = state === 'idle';

  return (
    <button
      type="button"
      onClick={onPress}
      aria-label={state === 'listen' ? 'Stop listening' : state === 'speak' ? 'Stop speaking' : 'Tap core to speak'}
      data-testid="neural-orb-button"
      className={`jv-core ${thinking ? 'jv-thinking' : ''} ${idle ? 'jv-idle' : ''} relative flex items-center justify-center rounded-full focus:outline-none focus-visible:ring-2 focus-visible:ring-white/40 active:scale-[0.97] transition-transform cursor-pointer`}
      style={{
        width: size,
        height: size,
        ['--acc' as string]: accentColor,
      }}
    >
      {/* Exact OpenUltron rotating concentric SVG orbital rings */}
      <svg viewBox="0 0 400 400" className="jv-rings" aria-hidden="true">
        <g className="r1">
          <circle cx="200" cy="200" r="192" strokeWidth="9" strokeDasharray="1.4 5.3" opacity=".55" />
        </g>
        <g className="r1">
          <circle cx="200" cy="200" r="192" strokeWidth="16" strokeDasharray="2.5 98" />
        </g>
        <g className="r2">
          <circle cx="200" cy="200" r="172" strokeWidth="2.5" strokeDasharray="290 70" />
        </g>
        <g className="r3">
          <circle cx="200" cy="200" r="156" strokeWidth="7" strokeDasharray="38 13" opacity=".3" />
        </g>
        <g className="r4">
          <circle cx="200" cy="200" r="140" strokeWidth="1.5" strokeDasharray="210 230" />
        </g>
        <g className="r5">
          <circle cx="200" cy="200" r="124" strokeWidth="3" strokeDasharray="60 120" opacity=".8" />
        </g>
        <circle cx="200" cy="200" r="112" strokeWidth="1" opacity=".5" />
        <g className="jv-spin">
          <circle cx="200" cy="200" r="132" strokeWidth="4" strokeDasharray="90 740" />
        </g>
      </svg>

      <canvas
        key={orbStyle}
        ref={canvasRef}
        data-state={state}
        style={{ width: size, height: size }}
        className="pointer-events-none relative z-10 block rounded-full"
      />
    </button>
  );
}
