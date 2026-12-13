/**
 * Read-only 3D viewer for a factory's Hi3D visual shell (Factory 02, 03).
 * The mesh is illustrative: it has no engineering roof geometry, so there is
 * no layout editing, capacity or evaluation here.
 */
import { Component, Suspense, useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import * as THREE from 'three';
import { Canvas, useThree } from '@react-three/fiber';
import { ContactShadows, Edges, OrbitControls, useGLTF } from '@react-three/drei';
import { Box, Maximize2, PanelTop, ScanLine, Ruler } from 'lucide-react';
import { cn } from '@/components/ui/cn';
import type { FactoryShell } from './factoryShells';
import { getFixture } from '@/fixtures/loader';
import { daylightEnvironment } from '@/lib/daylightEnv';
import { hasWebGL, prefersReducedMotion } from '@/lib/webgl';
import type { SceneModel } from '@/features/gis/buildingModel';
import { BuildingDims, UsableZone } from '@/features/studio/Measurements';

type Rect = [number, number, number, number];

/** Minimal scene model for the overlay, in building-local metres (origin at the NW corner). */
function overlayModel(s: FactoryShell, roofRect: Rect): SceneModel {
  return {
    geometryId: getFixture().geometryFuture.id,
    width: s.lengthM, depth: s.widthM, height: s.heightM, roofRect, roofY: s.heightM,
    panelW: 1.1, panelL: 2, pitchX: 1.2, pitchZ: 2.5, columns: 0, panelCount: 0, obstacles: [], plot: null, neighbour: null,
  };
}

type View = 'iso' | 'top' | 'front';
const DIRS: Record<View, [number, number, number]> = { iso: [-0.62, 0.55, 0.82], top: [0, 1, 0.001], front: [0, 0.18, 1] };

interface OrbitControlsLike {
  target: THREE.Vector3;
  update: () => void;
}

class ShellBoundary extends Component<{ fallback: ReactNode; children: ReactNode; onError: () => void }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  componentDidCatch() {
    this.props.onError();
  }
  render() {
    return this.state.failed ? this.props.fallback : this.props.children;
  }
}

const roofFitCache = new WeakMap<THREE.Object3D, Map<string, { scale: [number, number, number]; position: [number, number, number] }>>();

function getCachedRoofFit(scene: THREE.Object3D, s: FactoryShell) {
  let byShell = roofFitCache.get(scene);
  if (!byShell) roofFitCache.set(scene, (byShell = new Map()));
  let fit = byShell.get(s.id);
  if (!fit) {
    fit = roofFit(scene, s);
    byShell.set(s.id, fit);
  }
  return fit;
}

/**
 * The Hi3D calibration fitted the wall band, which includes the east canopy,
 * so the roof itself came out short of the stated footprint. When an overlay
 * is drawn, refit the model so its roof slab (vertices near the top, 1st-99th
 * percentile) spans exactly length x width and its roof top sits at height.
 */
function roofFit(scene: THREE.Object3D, s: FactoryShell) {
  scene.updateMatrixWorld(true);
  const xs: number[] = [];
  const zs: number[] = [];
  const ys: number[] = [];
  const v = new THREE.Vector3();
  // measure in the scene's own frame (it may already sit under a fitted group)
  const inv = scene.matrixWorld.clone().invert();
  const rel = new THREE.Matrix4();
  scene.traverse((o) => {
    const me = o as THREE.Mesh;
    if (!me.isMesh) return;
    const pa = me.geometry.attributes.position;
    rel.multiplyMatrices(inv, me.matrixWorld);
    for (let i = 0; i < pa.count; i += 5) {
      v.fromBufferAttribute(pa, i).applyMatrix4(rel);
      ys.push(v.y);
      xs.push(v.x);
      zs.push(v.z);
    }
  });
  const q = (a: number[], f: number) => a[Math.floor(f * (a.length - 1))];
  const ySorted = ys.slice().sort((a, b) => a - b);
  const top = q(ySorted, 0.985);
  const band = top * 0.85;
  const rx: number[] = [];
  const rz: number[] = [];
  for (let i = 0; i < ys.length; i++) if (ys[i] > band) (rx.push(xs[i]), rz.push(zs[i]));
  rx.sort((a, b) => a - b);
  rz.sort((a, b) => a - b);
  const [x0, x1, z0, z1] = [q(rx, 0.01), q(rx, 0.99), q(rz, 0.01), q(rz, 0.99)];
  const sx = s.lengthM / (x1 - x0);
  const sz = s.widthM / (z1 - z0);
  const sy = s.heightM / top;
  return { scale: [sx, sy, sz] as [number, number, number], position: [-((x0 + x1) / 2) * sx, 0, -((z0 + z1) / 2) * sz] as [number, number, number] };
}

function Shell({ url, fitTo, onLoaded }: { url: string; fitTo?: FactoryShell; onLoaded?: () => void }) {
  const { scene } = useGLTF(url);
  const invalidate = useThree((s) => s.invalidate);
  useEffect(() => {
    scene.traverse((o) => {
      const mesh = o as THREE.Mesh;
      if (mesh.isMesh) {
        mesh.castShadow = true;
        mesh.receiveShadow = true;
      }
    });
    onLoaded?.();
    invalidate();
  }, [scene, invalidate, onLoaded]);
  const fit = useMemo(() => (fitTo ? getCachedRoofFit(scene, fitTo) : null), [scene, fitTo]);
  return fit ? (
    <group position={fit.position} scale={fit.scale}>
      <primitive object={scene} />
    </group>
  ) : (
    <primitive object={scene} />
  );
}

function Massing({ s }: { s: FactoryShell }) {
  return (
    <mesh position={[0, s.heightM / 2, 0]} castShadow receiveShadow>
      <boxGeometry args={[s.lengthM, s.heightM, s.widthM]} />
      <meshStandardMaterial color="#d9dee3" roughness={0.8} />
      <Edges color="#8b96a0" />
    </mesh>
  );
}

/** Fit the whole building (bounding sphere) to the current viewport. */
function CameraRig({ s, view, nonce }: { s: FactoryShell; view: View; nonce: number }) {
  const { camera, size, invalidate } = useThree();
  const controls = useThree((st) => st.controls) as OrbitControlsLike | null;
  useLayoutEffect(() => {
    const cam = camera as THREE.PerspectiveCamera;
    const r = 0.5 * Math.hypot(s.lengthM, s.widthM, s.heightM) * 0.9;
    const vfov = (cam.fov * Math.PI) / 180;
    const hfov = 2 * Math.atan(Math.tan(vfov / 2) * (size.width / Math.max(1, size.height)));
    const dist = r / Math.sin(Math.min(vfov, hfov) / 2);
    const target = new THREE.Vector3(0, s.heightM * 0.4, 0);
    const d = new THREE.Vector3(...DIRS[view]).normalize();
    cam.position.copy(target.clone().addScaledVector(d, dist));
    cam.lookAt(target);
    cam.updateProjectionMatrix();
    if (controls) {
      controls.target.copy(target);
      controls.update();
    }
    invalidate();
    // Re-fit only on explicit view/shell changes, not on container resize.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [camera, controls, s, view, nonce, invalidate]);
  return null;
}

function SceneEnvironment() {
  const scene = useThree((s) => s.scene);
  const invalidate = useThree((s) => s.invalidate);
  useEffect(() => {
    const prevEnv = scene.environment;
    const prevInt = scene.environmentIntensity;
    scene.environment = daylightEnvironment();
    scene.environmentIntensity = 0.45;
    invalidate();
    return () => {
      scene.environment = prevEnv;
      scene.environmentIntensity = prevInt;
    };
  }, [scene, invalidate]);
  return null;
}

function DemandInvalidator({ deps }: { deps: readonly unknown[] }) {
  const invalidate = useThree((s) => s.invalidate);
  useEffect(() => {
    invalidate();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [invalidate, ...deps]);
  return null;
}

export default function FactoryShellView({ shell, className, usableRoofRect }: { shell: FactoryShell; className?: string; usableRoofRect?: Rect }) {
  const zone = useMemo(() => (usableRoofRect ? overlayModel(shell, usableRoofRect) : null), [shell, usableRoofRect]);
  const [showZone, setShowZone] = useState(true);
  const webgl = useMemo(hasWebGL, []);
  const [view, setView] = useState<View>('iso');
  const [nonce, setNonce] = useState(0);
  const [failed, setFailed] = useState(false);
  const [shellReady, setShellReady] = useState(false);
  const reduceMotion = prefersReducedMotion();
  const cleanupContextLoss = useRef<(() => void) | null>(null);
  useEffect(() => () => { cleanupContextLoss.current?.(); }, []);
  const shadowSpan = Math.max(shell.lengthM, shell.widthM) * 0.85;

  const btn = (active: boolean) =>
    cn('inline-flex items-center gap-1 rounded-md px-2 py-1 text-xs', active ? 'bg-ink text-surface' : 'text-muted hover:bg-surface-sunken');

  return (
    <section aria-label="Factory 3D view" className={cn('flex min-h-[460px] flex-col overflow-hidden rounded-[var(--radius-card)] border border-border bg-surface', className)}>
      <div className="solar-shell-toolbar flex items-center border-b border-border">
        <button type="button" aria-label="Fit building" title="Fit building" className={btn(view === 'iso')} aria-pressed={view === 'iso'} onClick={() => { setView('iso'); setNonce((n) => n + 1); }}>
          <Maximize2 size={18} /><span className="sr-only">Fit building</span>
        </button>
        <button type="button" aria-label="Top" title="Top" className={btn(view === 'top')} aria-pressed={view === 'top'} onClick={() => { setView('top'); setNonce((n) => n + 1); }}>
          <PanelTop size={18} /><span className="sr-only">Top</span>
        </button>
        <button type="button" aria-label="Front" title="Front" className={btn(view === 'front')} aria-pressed={view === 'front'} onClick={() => { setView('front'); setNonce((n) => n + 1); }}>
          <ScanLine size={18} /><span className="sr-only">Front</span>
        </button>
        {zone && (
          <button type="button" aria-label="Usable zone and dimensions" title="Usable zone and dimensions" className={btn(showZone)} aria-pressed={showZone} onClick={() => setShowZone((v) => !v)}>
            <Ruler size={18} /><span className="sr-only">Usable zone and dimensions</span>
          </button>
        )}
        <span className="ml-auto inline-flex items-center gap-1 text-[11px] text-subtle">
          <Box size={12} /> Read-only visual shell
        </span>
      </div>
      <div className="relative min-h-[420px] flex-1">
        {webgl && !failed ? (
          <Canvas
            frameloop="demand"
            shadows
            dpr={[1, 2]}
            camera={{ fov: 38, near: 0.5, far: 3000 }}
            gl={{ antialias: true }}
            aria-label={`${shell.label} 3D view`}
            onCreated={({ gl }) => {
              cleanupContextLoss.current?.();
              const canvas = gl.domElement;
              const onLost = (e: Event) => {
                e.preventDefault();
                setFailed(true);
              };
              canvas.addEventListener('webglcontextlost', onLost, false);
              cleanupContextLoss.current = () => canvas.removeEventListener('webglcontextlost', onLost, false);
            }}
          >
            <SceneEnvironment />
            <DemandInvalidator deps={[shell.id, view, nonce, showZone]} />
            <color attach="background" args={['#dfe7ee']} />
            <fog attach="fog" args={['#dfe7ee', 300, 800]} />
            <hemisphereLight args={['#ffffff', '#9aa79a', 0.9]} />
            <directionalLight
              position={[-70, 130, 100]}
              intensity={2.1}
              castShadow
              shadow-mapSize={[2048, 2048]}
              shadow-camera-left={-shadowSpan}
              shadow-camera-right={shadowSpan}
              shadow-camera-top={shadowSpan}
              shadow-camera-bottom={-shadowSpan}
              shadow-camera-near={10}
              shadow-camera-far={400}
              shadow-bias={-0.0004}
              shadow-normalBias={0.04}
            />
            <mesh rotation-x={-Math.PI / 2} position={[0, -0.05, 0]} receiveShadow>
              <planeGeometry args={[900, 900]} />
              <meshStandardMaterial color="#c9d1c4" roughness={1} />
            </mesh>
            <ContactShadows key={`${shell.id}-${shellReady ? 1 : 0}`} frames={1} resolution={256} position={[0, 0.01, 0]} scale={180} opacity={0.35} blur={2.4} far={24} />
            <ShellBoundary fallback={<Massing s={shell} />} onError={() => undefined}>
              <Suspense fallback={<Massing s={shell} />}>
                <Shell url={shell.url} fitTo={zone ? shell : undefined} onLoaded={() => setShellReady(true)} />
              </Suspense>
            </ShellBoundary>
            {zone && showZone && (
              <group position={[-shell.lengthM / 2, 0, -shell.widthM / 2]}>
                <UsableZone m={zone} showDims />
                <BuildingDims m={zone} />
              </group>
            )}
            <OrbitControls makeDefault enableDamping={!reduceMotion} maxPolarAngle={Math.PI / 2.05} minDistance={20} maxDistance={600} />
            <CameraRig s={shell} view={view} nonce={nonce} />
          </Canvas>
        ) : (
          <div className="grid h-full min-h-[420px] place-items-center p-6 text-center text-[13px] text-muted">
            <div>
              <p className="font-medium text-ink">3D view unavailable</p>
              <p className="mt-1">{failed ? 'The building model could not be loaded.' : 'This browser has no WebGL.'} Dimensions: {shell.lengthM} × {shell.widthM} × {shell.heightM} m.</p>
            </div>
          </div>
        )}
        <p className="pointer-events-none absolute bottom-2 left-2 max-w-[calc(100%-1rem)] rounded-full bg-surface/90 px-2.5 py-1 text-[11px] text-muted shadow-sm">
          {shell.lengthM} × {shell.widthM} × {shell.heightM} m · AI-generated Hi3D shell, illustrative only (not a survey or engineering model)
        </p>
      </div>
    </section>
  );
}
