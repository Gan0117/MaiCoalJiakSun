/**
 * P03 3D site view. The Hi3D GLB (factory-a-v2) is a visual shell whose mesh
 * roof was removed during calibration; the roof deck, parapet, plant
 * enclosure, usable zone and PV array are drawn from GEOM-A so that panels
 * always sit on the visible deck and validation matches what is shown.
 */
import { Component, Suspense, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { Canvas, useThree, type ThreeEvent } from '@react-three/fiber';
import { ContactShadows, Edges, OrbitControls, useGLTF } from '@react-three/drei';
import * as THREE from 'three';
import type { SceneModel } from '@/features/gis/buildingModel';
import { arrayBounds, checkLayout, dragTo, panelCell, rows, type ArrayLayout } from './layout';
import { FACTORY_A_SHELL, PARAPET_H, PARAPET_T } from './shell';
import { useStudio } from './studioStore';
import { BuildingDims, UsableZone } from './Measurements';

export type CameraView = 'iso' | 'top' | 'front';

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

function HiShell() {
  const { scene } = useGLTF(FACTORY_A_SHELL.url);
  useEffect(() => {
    scene.traverse((o) => {
      const mesh = o as THREE.Mesh;
      if (mesh.isMesh) {
        mesh.castShadow = true;
        mesh.receiveShadow = true;
      }
    });
  }, [scene]);
  return <primitive object={scene} />;
}

/** Lightweight procedural body used while loading or if the GLB fails. */
function ProceduralBody({ m }: { m: SceneModel }) {
  return (
    <mesh position={[m.width / 2, FACTORY_A_SHELL.cutHeightM / 2, m.depth / 2]} castShadow receiveShadow>
      <boxGeometry args={[m.width, FACTORY_A_SHELL.cutHeightM, m.depth]} />
      <meshStandardMaterial color="#d9dee3" roughness={0.8} />
      <Edges color="#8b96a0" />
    </mesh>
  );
}

function RoofDeck({ m, showAnnex }: { m: SceneModel; showAnnex: boolean }) {
  const y0 = FACTORY_A_SHELL.cutHeightM;
  const deckH = m.roofY - y0;
  const o = 0.15; // overhang hides the cut wall tops
  const W = m.width + 2 * o;
  const D = m.depth + 2 * o;
  const [ax0, az0, ax1, az1] = FACTORY_A_SHELL.annexRect;
  const parapets: [number, number, number, number, number][] = [
    // cx, cz, sx, sz
    [m.width / 2, -o + PARAPET_T / 2, W, PARAPET_T, 0],
    [m.width / 2, m.depth + o - PARAPET_T / 2, W, PARAPET_T, 0],
    [-o + PARAPET_T / 2, m.depth / 2, PARAPET_T, D, 0],
    [m.width + o - PARAPET_T / 2, m.depth / 2, PARAPET_T, D, 0],
  ];
  return (
    <group>
      <mesh position={[m.width / 2, y0 + deckH / 2, m.depth / 2]} castShadow receiveShadow>
        <boxGeometry args={[W, deckH, D]} />
        <meshStandardMaterial color="#c9ced3" roughness={0.6} metalness={0.25} />
      </mesh>
      {/* standing-seam lines */}
      {Array.from({ length: Math.floor(m.width / 2) }, (_, i) => (
        <mesh key={i} position={[1 + i * 2, m.roofY + 0.012, m.depth / 2]}>
          <boxGeometry args={[0.05, 0.02, m.depth]} />
          <meshStandardMaterial color="#b4bac0" />
        </mesh>
      ))}
      {parapets.map(([cx, cz, sx, sz], i) => (
        <group key={i}>
          <mesh position={[cx, m.roofY + PARAPET_H / 2, cz]} castShadow>
            <boxGeometry args={[sx, PARAPET_H, sz]} />
            <meshStandardMaterial color="#e9ecef" roughness={0.5} />
          </mesh>
          <mesh position={[cx, m.roofY + PARAPET_H - 0.08, cz]}>
            <boxGeometry args={[sx + 0.02, 0.16, sz + 0.02]} />
            <meshStandardMaterial color="#1f4fbf" roughness={0.4} />
          </mesh>
        </group>
      ))}
      {showAnnex && (
        <mesh position={[(ax0 + ax1) / 2, y0 + deckH / 2, (az0 + az1) / 2]} castShadow>
          <boxGeometry args={[ax1 - ax0 + 0.3, deckH, az1 - az0 + 0.3]} />
          <meshStandardMaterial color="#3a4048" roughness={0.6} />
        </mesh>
      )}
    </group>
  );
}

function PlantEnclosure({ rect, roofY }: { rect: [number, number, number, number]; roofY: number }) {
  const [x0, z0, x1, z1] = rect;
  const h = 1.8;
  return (
    <group>
      <mesh position={[(x0 + x1) / 2, roofY + h / 2, (z0 + z1) / 2]} castShadow>
        <boxGeometry args={[x1 - x0, h, z1 - z0]} />
        <meshStandardMaterial color="#aab1b7" roughness={0.5} metalness={0.3} />
        <Edges color="#6c757d" />
      </mesh>
      {Array.from({ length: 8 }, (_, i) => (
        <mesh key={i} position={[(x0 + x1) / 2, roofY + 0.25 + i * 0.18, z1 + 0.01]}>
          <boxGeometry args={[x1 - x0 - 0.4, 0.05, 0.02]} />
          <meshStandardMaterial color="#7d858c" />
        </mesh>
      ))}
    </group>
  );
}

const COL_OK = new THREE.Color('#1d3d6e');
const COL_SEL = new THREE.Color('#1b6fd8');
const COL_GHOST_OK = new THREE.Color('#2fbf71');
const COL_BAD = new THREE.Color('#e5484d');
/** Proposed but conditional (e.g. rented without owner consent, FR-059). */
const COL_COND = new THREE.Color('#c98a12');

type PointerHandlers = Partial<Record<'onPointerDown' | 'onPointerMove' | 'onPointerUp' | 'onPointerOver' | 'onPointerOut', (e: ThreeEvent<PointerEvent>) => void>>;

function PvArray({ m, layout, mode, invalid, handlers }: { m: SceneModel; layout: ArrayLayout; mode: 'normal' | 'selected' | 'ghost'; invalid: Set<number>; handlers: PointerHandlers }) {
  const ref = useRef<THREE.InstancedMesh>(null);
  const n = layout.panelCount;
  const conditional = useStudio((s) => s.tenure !== 'RECORDED');
  useEffect(() => {
    const mesh = ref.current;
    if (!mesh) return;
    const o = new THREE.Object3D();
    for (let i = 0; i < n; i++) {
      const [x0, z0, x1, z1] = panelCell(m, layout, i);
      o.position.set((x0 + x1) / 2, m.roofY + 0.32, (z0 + z1) / 2);
      o.rotation.set(-0.17, 0, 0); // ~10 deg tilt
      o.updateMatrix();
      mesh.setMatrixAt(i, o.matrix);
      const c = invalid.has(i) ? COL_BAD : mode === 'ghost' ? COL_GHOST_OK : conditional ? COL_COND : mode === 'selected' ? COL_SEL : COL_OK;
      mesh.setColorAt(i, c);
    }
    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    mesh.computeBoundingSphere();
  }, [m, layout, n, mode, invalid, conditional]);
  const r = rows(layout);
  const usedCols = Math.min(layout.columns, n);
  return (
    <group>
      {n > 0 && (
        <instancedMesh key={n} ref={ref} args={[undefined, undefined, n]} castShadow {...handlers}>
          <boxGeometry args={[m.panelW, 0.05, m.panelL]} />
          <meshStandardMaterial color="#ffffff" metalness={0.45} roughness={0.28} />
        </instancedMesh>
      )}
      {/* mounting rails: panels rest on these, so nothing floats above the deck */}
      {Array.from({ length: r }, (_, row) => {
        const inRow = row === r - 1 ? n - row * layout.columns : usedCols;
        const len = inRow * m.pitchX;
        const z = layout.originZ + (row + 0.5) * m.pitchZ;
        return [-0.55, 0.55].map((dz) => (
          <mesh key={`${row}${dz}`} position={[layout.originX + len / 2, m.roofY + 0.15, z + dz]}>
            <boxGeometry args={[len, 0.3, 0.06]} />
            <meshStandardMaterial color="#8a939b" metalness={0.6} roughness={0.4} />
          </mesh>
        ));
      })}
    </group>
  );
}

function CameraRig({ view, m, nonce }: { view: CameraView; m: SceneModel; nonce: number }) {
  const { camera, controls, size } = useThree() as unknown as {
    camera: THREE.PerspectiveCamera;
    controls: { target: THREE.Vector3; update: () => void } | null;
    size: { width: number; height: number };
  };
  useEffect(() => {
    // Fit the whole building (hall + front annex south of the canonical
    // footprint) into view for the current viewport aspect.
    const annexZ = FACTORY_A_SHELL.annexRect[3];
    const minZ = 0;
    const maxZ = Math.max(m.depth, annexZ);
    const cx = m.width / 2;
    const cz = (minZ + maxZ) / 2;
    const cy = m.height / 2;
    const radius = 1.08 * Math.hypot(m.width / 2, (maxZ - minZ) / 2, m.height / 2);
    const aspect = size.width / Math.max(1, size.height);
    const vfov = THREE.MathUtils.degToRad(camera.fov);
    const hfov = 2 * Math.atan(Math.tan(vfov / 2) * aspect);
    const dist = radius / Math.sin(Math.min(vfov, hfov) / 2);
    const dir: Record<CameraView, [number, number, number]> = {
      iso: [-0.62, 0.55, 0.82],
      top: [0, 1, 0.001],
      front: [0, 0.18, 1],
    };
    const d = new THREE.Vector3(...dir[view]).normalize().multiplyScalar(dist);
    camera.position.set(cx + d.x, cy + d.y, cz + d.z);
    camera.lookAt(cx, cy, cz);
    if (controls) {
      controls.target.set(cx, cy, cz);
      controls.update();
    }
    // Re-fit only on explicit view changes / mount, not on every resize.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [view, m, camera, controls, nonce]);
  return null;
}

function DragLayer({ m }: { m: SceneModel }) {
  const { controls, gl, camera } = useThree() as unknown as { controls: { enabled: boolean } | null; gl: THREE.WebGLRenderer; camera: THREE.Camera };
  const layout = useStudio((s) => s.layout);
  const preview = useStudio((s) => s.dragPreview);
  const selected = useStudio((s) => s.selected);
  const setDragPreview = useStudio((s) => s.setDragPreview);
  const commitLayout = useStudio((s) => s.commitLayout);
  const select = useStudio((s) => s.select);
  const start = useRef<{ x: number; z: number; base: ArrayLayout } | null>(null);
  const [, setDragging] = useState(false);
  const plane = useMemo(() => new THREE.Plane(new THREE.Vector3(0, 1, 0), -m.roofY), [m.roofY]);
  const hit = (e: ThreeEvent<PointerEvent>) => {
    const p = new THREE.Vector3();
    return e.ray.intersectPlane(plane, p) ? p : null;
  };
  const shown = preview ?? layout;
  const check = useMemo(() => (shown ? checkLayout(m, shown) : null), [m, shown]);
  if (!shown) return null;

  // OrbitControls reads `enabled` on pointerdown, so it must already be off
  // while the pointer is over the array; otherwise the camera orbits instead.
  const onOver = (e: ThreeEvent<PointerEvent>) => {
    e.stopPropagation();
    if (controls) controls.enabled = false;
    document.body.style.cursor = 'grab';
  };
  const onOut = () => {
    if (start.current) return;
    if (controls) controls.enabled = true;
    document.body.style.cursor = '';
  };
  const onDown = (e: ThreeEvent<PointerEvent>) => {
    e.stopPropagation();
    select('array');
    const p = hit(e);
    if (!p || !layout) return;
    start.current = { x: p.x, z: p.z, base: layout };
    setDragging(true);
    if (controls) controls.enabled = false;
    // Track the rest of the gesture on window so a fast drag that leaves the
    // array (or the canvas) still previews and commits.
    const el = gl.domElement;
    const ray = new THREE.Raycaster();
    const ndc = new THREE.Vector2();
    const project = (ev: PointerEvent) => {
      const r = el.getBoundingClientRect();
      ndc.set(((ev.clientX - r.left) / r.width) * 2 - 1, -((ev.clientY - r.top) / r.height) * 2 + 1);
      ray.setFromCamera(ndc, camera);
      const q = new THREE.Vector3();
      return ray.ray.intersectPlane(plane, q) ? q : null;
    };
    const move = (ev: PointerEvent) => {
      const s = start.current;
      const q = project(ev);
      if (s && q) setDragPreview(dragTo(m, s.base, q.x - s.x, q.z - s.z));
    };
    const up = (ev: PointerEvent) => {
      move(ev);
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
      window.removeEventListener('pointercancel', up);
      onUp();
    };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
    window.addEventListener('pointercancel', up);
  };
  const onUp = () => {
    if (!start.current) return;
    const next = useStudio.getState().dragPreview;
    start.current = null;
    setDragging(false);
    if (controls) controls.enabled = true;
    document.body.style.cursor = '';
    if (next) commitLayout(next);
    else setDragPreview(null);
  };

  return (
    <group>
      <PvArray
        m={m}
        layout={shown}
        mode={preview ? 'ghost' : selected === 'array' ? 'selected' : 'normal'}
        invalid={check?.invalidPanels ?? new Set()}
        handlers={{}}
      />
      {/* Grab target: one plain box over the whole array block. Raycasting the
          thin instanced panels proved unreliable, this is a solid hit area. */}
      {(() => {
        const [bx0, bz0, bx1, bz1] = arrayBounds(m, layout ?? shown);
        return (
          <mesh
            position={[(bx0 + bx1) / 2, m.roofY + 0.35, (bz0 + bz1) / 2]}
            onPointerDown={onDown}
            onPointerOver={onOver}
            onPointerOut={onOut}
          >
            <boxGeometry args={[bx1 - bx0, 0.7, bz1 - bz0]} />
            <meshBasicMaterial transparent opacity={0} depthWrite={false} colorWrite={false} />
          </mesh>
        );
      })()}
    </group>
  );
}

export interface StudioSceneProps {
  model: SceneModel;
  view: CameraView;
  nonce: number;
  showUsable: boolean;
  /** Before/after or stage view: hide the proposed array, keep the camera (FR-054, FR-057). */
  hideProposed?: boolean;
  showObstacles: boolean;
  showDims?: boolean;
  onShellError?: () => void;
}

export default function StudioScene({ model: m, view, nonce, showUsable, showObstacles, showDims = true, onShellError, hideProposed = false }: StudioSceneProps) {
  const select = useStudio((s) => s.select);
  return (
    <Canvas shadows dpr={[1, 2]} camera={{ fov: 38, near: 0.5, far: 3000 }} gl={{ antialias: true, preserveDrawingBuffer: true }} aria-label="Energy Studio 3D site view" onPointerMissed={() => select(null)}>
      <color attach="background" args={['#dfe7ee']} />
      <fog attach="fog" args={['#dfe7ee', 260, 700]} />
      <hemisphereLight args={['#ffffff', '#9aa79a', 0.9]} />
      <directionalLight position={[-60, 120, 90]} intensity={2.1} castShadow shadow-mapSize={[2048, 2048]} shadow-camera-left={-120} shadow-camera-right={120} shadow-camera-top={120} shadow-camera-bottom={-120} />
      <mesh rotation-x={-Math.PI / 2} position={[m.width / 2, -0.05, m.depth / 2]} receiveShadow>
        <planeGeometry args={[900, 900]} />
        <meshStandardMaterial color="#c9d1c4" roughness={1} />
      </mesh>
      <ContactShadows position={[m.width / 2, 0.01, m.depth / 2]} scale={160} opacity={0.35} blur={2.4} far={20} />

      <ShellBoundary fallback={<ProceduralBody m={m} />} onError={() => onShellError?.()}>
        <Suspense fallback={<ProceduralBody m={m} />}>
          <HiShell />
        </Suspense>
      </ShellBoundary>
      <RoofDeck m={m} showAnnex />

      {showUsable && <UsableZone m={m} showDims={showDims} />}
      {showDims && <BuildingDims m={m} />}
      {m.obstacles.map((o, i) => (
        <group key={i}>
          <PlantEnclosure rect={o} roofY={m.roofY} />
          {showObstacles && (
            <mesh rotation-x={-Math.PI / 2} position={[(o[0] + o[2]) / 2, m.roofY + 0.04, (o[1] + o[3]) / 2]}>
              <planeGeometry args={[o[2] - o[0] + 1, o[3] - o[1] + 1]} />
              <meshBasicMaterial color="#e5484d" transparent opacity={0.25} depthWrite={false} />
            </mesh>
          )}
        </group>
      ))}
      {!hideProposed && <DragLayer m={m} />}

      <OrbitControls makeDefault enableDamping maxPolarAngle={Math.PI / 2.08} minDistance={15} maxDistance={420} target={[m.width / 2, m.height / 2, m.depth / 2]} />
      <CameraRig view={view} m={m} nonce={nonce} />
    </Canvas>
  );
}
