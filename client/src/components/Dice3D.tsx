import { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';

interface Dice3DProps {
  /** Target rolled face (1-6) */
  value: number;
  /** Incrementing key to re-trigger a 3D throw animation even if the same value is rolled twice */
  rollKey: number;
  /** Whether the local player can click the die to roll */
  canRoll?: boolean;
  onRollClick?: () => void;
  /** Fires right when the 3D die finishes landing and stops */
  onRollComplete?: () => void;
  size?: number;
}

// Face order for BoxGeometry / RoundedBoxGeometry material groups:
// 0: +X (right)  -> 3
// 1: -X (left)   -> 4
// 2: +Y (top)    -> 1
// 3: -Y (bottom) -> 6
// 4: +Z (front)  -> 2
// 5: -Z (back)   -> 5
const FACE_VALUES = [3, 4, 1, 6, 2, 5] as const;

const PIP_COLORS: Record<number, string> = {
  1: '#F04523', // Vermilion
  2: '#2D88DF', // Cobalt
  3: '#209E4F', // Kelly
  4: '#E383B8', // Magenta
  5: '#111114', // Ink
  6: '#F04523', // Vermilion
};

function createFaceTexture(val: number): THREE.CanvasTexture {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;

  // Warm paper ivory face
  ctx.fillStyle = '#FFFDF5';
  ctx.fillRect(0, 0, size, size);

  // Subtle corner pop-art halftone tint
  ctx.fillStyle = 'rgba(17, 17, 20, 0.045)';
  for (let y = 16; y < size; y += 22) {
    for (let x = 16; x < size; x += 22) {
      ctx.beginPath();
      ctx.arc(x, y, 2.2, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  // Crisp inner ink frame
  ctx.strokeStyle = '#111114';
  ctx.lineWidth = 10;
  ctx.strokeRect(10, 10, size - 20, size - 20);

  // Colored accent hairline
  ctx.strokeStyle = PIP_COLORS[val] ?? '#111114';
  ctx.lineWidth = 4;
  ctx.strokeRect(20, 20, size - 40, size - 40);

  const lo = 72;
  const mid = 128;
  const hi = 184;
  const coords: Record<number, Array<[number, number]>> = {
    1: [[mid, mid]],
    2: [
      [lo, lo],
      [hi, hi],
    ],
    3: [
      [lo, lo],
      [mid, mid],
      [hi, hi],
    ],
    4: [
      [lo, lo],
      [hi, lo],
      [lo, hi],
      [hi, hi],
    ],
    5: [
      [lo, lo],
      [hi, lo],
      [mid, mid],
      [lo, hi],
      [hi, hi],
    ],
    6: [
      [lo, lo],
      [hi, lo],
      [lo, mid],
      [hi, mid],
      [lo, hi],
      [hi, hi],
    ],
  };

  const r = val === 1 ? 30 : 21;
  const pips = coords[val] ?? coords[1];

  for (const [x, y] of pips) {
    // Drop offset shadow
    ctx.fillStyle = '#111114';
    ctx.beginPath();
    ctx.arc(x + 3, y + 3, r, 0, Math.PI * 2);
    ctx.fill();

    // Pip fill
    ctx.fillStyle = PIP_COLORS[val] ?? '#111114';
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();

    // Pip outline
    ctx.strokeStyle = '#111114';
    ctx.lineWidth = 4;
    ctx.stroke();

    // Glossy highlight dot
    ctx.fillStyle = 'rgba(255,255,255,0.65)';
    ctx.beginPath();
    ctx.arc(x - r * 0.3, y - r * 0.3, r * 0.22, 0, Math.PI * 2);
    ctx.fill();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

// Target Euler rotations that bring the requested face value cleanly toward the camera (+Z)
function targetEulerForValue(val: number): THREE.Euler {
  switch (val) {
    case 1: // +Y -> +Z
      return new THREE.Euler(Math.PI / 2, 0, 0);
    case 2: // +Z -> +Z
      return new THREE.Euler(0, 0, 0);
    case 3: // +X -> +Z
      return new THREE.Euler(0, -Math.PI / 2, 0);
    case 4: // -X -> +Z
      return new THREE.Euler(0, Math.PI / 2, 0);
    case 5: // -Z -> +Z
      return new THREE.Euler(0, Math.PI, 0);
    case 6: // -Y -> +Z
      return new THREE.Euler(-Math.PI / 2, 0, 0);
    default:
      return new THREE.Euler(0, 0, 0);
  }
}

export function Dice3D({
  value,
  rollKey,
  canRoll = false,
  onRollClick,
  onRollComplete,
  size = 96,
}: Dice3DProps) {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const [webglFailed, setWebglFailed] = useState(false);
  const onRollCompleteRef = useRef(onRollComplete);
  onRollCompleteRef.current = onRollComplete;

  const animStateRef = useRef({
    rolling: false,
    startTime: 0,
    duration: 1700,
    startEuler: new THREE.Euler(0.35, 0.45, 0.1),
    endEuler: targetEulerForValue(value),
    canRoll,
    burstTime: -1,
  });

  useEffect(() => {
    animStateRef.current.canRoll = canRoll;
  }, [canRoll]);

  // Trigger a fresh slow, weighty 3D tumble whenever rollKey increments
  useEffect(() => {
    if (rollKey <= 0) {
      animStateRef.current.endEuler = targetEulerForValue(value);
      return;
    }

    if (webglFailed) {
      const t = window.setTimeout(() => onRollCompleteRef.current?.(), 900);
      return () => window.clearTimeout(t);
    }

    const end = targetEulerForValue(value);
    const spinsX = (2 + Math.floor(Math.random() * 2)) * Math.PI * 2;
    const spinsY = (2 + Math.floor(Math.random() * 2)) * Math.PI * 2;
    const spinsZ = (1 + Math.floor(Math.random() * 2)) * Math.PI * 2;
    animStateRef.current.startEuler = new THREE.Euler(
      end.x - spinsX,
      end.y - spinsY,
      end.z - spinsZ,
    );
    animStateRef.current.endEuler = end;
    animStateRef.current.startTime = performance.now();
    animStateRef.current.rolling = true;
    animStateRef.current.burstTime = -1;
  }, [rollKey, value, webglFailed]);

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({
        alpha: true,
        antialias: true,
        powerPreference: 'high-performance',
      });
    } catch {
      setWebglFailed(true);
      return;
    }

    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(size, size);
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    container.innerHTML = '';
    container.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(34, 1, 0.1, 100);
    camera.position.set(0, 0.35, 4.45);
    camera.lookAt(0, 0, 0);

    // Bright stadium three-point lighting
    const ambient = new THREE.AmbientLight(0xffffff, 1.35);
    scene.add(ambient);

    const keyLight = new THREE.DirectionalLight(0xfff8e7, 1.3);
    keyLight.position.set(3, 5, 6);
    scene.add(keyLight);

    const rimLight = new THREE.DirectionalLight(0x2d88df, 0.45);
    rimLight.position.set(-4, -2, 3);
    scene.add(rimLight);

    // Rounded 3D Die
    const geometry = new RoundedBoxGeometry(1.55, 1.55, 1.55, 4, 0.22);
    const textures = FACE_VALUES.map((v) => createFaceTexture(v));
    const materials = textures.map(
      (map) =>
        new THREE.MeshStandardMaterial({
          map,
          roughness: 0.28,
          metalness: 0.05,
        }),
    );
    const die = new THREE.Mesh(geometry, materials);
    die.rotation.copy(animStateRef.current.endEuler);
    scene.add(die);

    // Soft elliptical ground shadow that squashes/grows with bounce height
    const shadowGeo = new THREE.CircleGeometry(0.95, 28);
    const shadowMat = new THREE.MeshBasicMaterial({
      color: 0x111114,
      transparent: true,
      opacity: 0.18,
    });
    const shadow = new THREE.Mesh(shadowGeo, shadowMat);
    shadow.rotation.x = -Math.PI / 2;
    shadow.position.y = -1.05;
    scene.add(shadow);

    // CMYK impact burst sparks
    const sparkColors = [0xf04523, 0xf7c927, 0x209e4f, 0x2d88df, 0xe383b8];
    const sparks: Array<{ mesh: THREE.Mesh; vel: THREE.Vector3 }> = [];
    const sparkGeo = new THREE.OctahedronGeometry(0.11, 0);
    for (let i = 0; i < 10; i++) {
      const mat = new THREE.MeshBasicMaterial({
        color: sparkColors[i % sparkColors.length],
        transparent: true,
        opacity: 0,
      });
      const m = new THREE.Mesh(sparkGeo, mat);
      const angle = (i / 10) * Math.PI * 2;
      sparks.push({
        mesh: m,
        vel: new THREE.Vector3(
          Math.cos(angle) * 2.1,
          Math.sin(angle) * 2.1,
          (Math.random() - 0.5) * 1.4,
        ),
      });
      scene.add(m);
    }

    let rafId = 0;
    const renderLoop = (now: number) => {
      rafId = requestAnimationFrame(renderLoop);
      const st = animStateRef.current;

      if (st.rolling) {
        const elapsed = now - st.startTime;
        const t = Math.min(1, elapsed / st.duration);
        // Smooth quartic ease-out so the die decelerates dramatically before stopping
        const easeOut = 1 - Math.pow(1 - t, 4);
        die.rotation.set(
          THREE.MathUtils.lerp(st.startEuler.x, st.endEuler.x, easeOut),
          THREE.MathUtils.lerp(st.startEuler.y, st.endEuler.y, easeOut),
          THREE.MathUtils.lerp(st.startEuler.z, st.endEuler.z, easeOut),
        );

        // Three readable gravity bounces before settling
        let hopY = 0;
        if (t < 0.52) {
          const u = t / 0.52;
          hopY = Math.sin(u * Math.PI) * 1.05;
        } else if (t < 0.78) {
          const u = (t - 0.52) / 0.26;
          hopY = Math.sin(u * Math.PI) * 0.44;
        } else if (t < 0.93) {
          const u = (t - 0.78) / 0.15;
          hopY = Math.sin(u * Math.PI) * 0.16;
        } else {
          const u = (t - 0.93) / 0.07;
          hopY = Math.sin(u * Math.PI) * 0.04;
        }
        die.position.y = hopY;

        // Slight impact squash on floor contact
        const squash = hopY < 0.05 && t > 0.48 ? 1.07 : 1;
        die.scale.set(squash, 1 / squash, squash);

        // Shadow tracks height
        const sScale = Math.max(0.5, 1 - hopY * 0.42);
        shadow.scale.set(sScale, sScale, 1);
        shadowMat.opacity = Math.max(0.05, 0.2 - hopY * 0.12);

        if (t >= 1) {
          st.rolling = false;
          st.burstTime = now;
          die.position.y = 0;
          die.scale.set(1, 1, 1);
          die.rotation.copy(st.endEuler);
          // Notify parent that the die has stopped so racer movement can begin
          onRollCompleteRef.current?.();
        }
      } else {
        // Gentle inviting idle float when it's your turn to roll
        const pulse = st.canRoll ? Math.sin(now * 0.0045) : Math.sin(now * 0.002);
        die.position.y = st.canRoll ? Math.abs(pulse) * 0.11 : pulse * 0.025;
        die.rotation.set(
          st.endEuler.x + (st.canRoll ? Math.sin(now * 0.0032) * 0.12 : 0.06),
          st.endEuler.y + (st.canRoll ? Math.cos(now * 0.0028) * 0.16 : 0.08),
          st.endEuler.z,
        );
        shadow.scale.set(1, 1, 1);
        shadowMat.opacity = 0.16;
      }

      // Animate landing spark burst
      if (st.burstTime > 0) {
        const bt = (now - st.burstTime) / 560;
        if (bt >= 1) {
          st.burstTime = -1;
          for (const s of sparks) {
            (s.mesh.material as THREE.MeshBasicMaterial).opacity = 0;
          }
        } else {
          for (const s of sparks) {
            s.mesh.position.copy(s.vel).multiplyScalar(bt * 0.9);
            s.mesh.rotation.x += 0.2;
            s.mesh.rotation.y += 0.16;
            const mat = s.mesh.material as THREE.MeshBasicMaterial;
            mat.opacity = 1 - bt;
            const sc = 1 - bt * 0.6;
            s.mesh.scale.set(sc, sc, sc);
          }
        }
      }

      renderer.render(scene, camera);
    };

    rafId = requestAnimationFrame(renderLoop);

    return () => {
      cancelAnimationFrame(rafId);
      geometry.dispose();
      textures.forEach((t) => t.dispose());
      materials.forEach((m) => m.dispose());
      shadowGeo.dispose();
      shadowMat.dispose();
      sparkGeo.dispose();
      sparks.forEach((s) => (s.mesh.material as THREE.Material).dispose());
      renderer.dispose();
    };
  }, [size]);

  if (webglFailed) {
    return (
      <button
        type="button"
        disabled={!canRoll}
        onClick={onRollClick}
        className="w-16 h-16 rounded-2xl bg-white border-2 border-ink shadow-[3px_3px_0_#111114] flex items-center justify-center font-display text-3xl text-vermilion"
      >
        {value}
      </button>
    );
  }

  return (
    <button
      type="button"
      disabled={!canRoll}
      onClick={canRoll ? onRollClick : undefined}
      title={canRoll ? 'Click to roll the 3D die!' : `Last roll: ${value}`}
      aria-label={canRoll ? 'Roll 3D die' : `Die showing ${value}`}
      style={{ width: size, height: size }}
      className={[
        'relative shrink-0 rounded-2xl flex items-center justify-center transition-transform focus:outline-none',
        canRoll
          ? 'cursor-pointer hover:scale-105 active:scale-95 ring-2 ring-marigold bg-marigold/15'
          : 'cursor-default',
      ].join(' ')}
    >
      <div ref={mountRef} style={{ width: size, height: size }} />
      {canRoll && (
        <span className="pointer-events-none absolute -bottom-1.5 px-1.5 py-0.5 rounded-full bg-vermilion text-white font-mono text-[9px] font-bold border border-ink shadow-sm animate-bounce">
          TAP!
        </span>
      )}
    </button>
  );
}
