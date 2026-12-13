/**
 * P03 3D site view. The Hi3D GLB (factory-a-v2) is a visual shell whose mesh
 * roof was removed during calibration; the roof deck, parapet, plant
 * enclosure, usable zone and PV array are drawn from GEOM-A so that panels
 * always sit on the visible deck and validation matches what is shown.
 */
import { Component, memo, Suspense, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { Canvas, useThree, type ThreeEvent } from '@react-three/fiber';
import { ContactShadows, Edges, Html, OrbitControls, useGLTF } from '@react-three/drei';
import * as THREE from 'three';
import { daylightEnvironment } from '@/lib/daylightEnv';
import { prefersReducedMotion } from '@/lib/webgl';
import { factoryRoofTexture } from '@/features/gis/sceneDetails';
import type { SceneModel } from '@/features/gis/buildingModel';
import { panelSize, type PlacedPanel } from './layout';
import { accessGrid, checkLayout, HEAVY_SHADE_BELOW, SHADED_BELOW } from './placement';
import { registerRoofPicker } from './pick';
import { FACTORY_A_SHELL, PARAPET_H, PARAPET_T } from './shell';
import { useStudio } from './studioStore';
import { BuildingDims, UsableZone } from './Measurements';

export type CameraView = 'iso' | 'top' | 'front';

interface OrbitControlsLike {
  target: THREE.Vector3;
  enabled: boolean;
  update: () => void;
}

if (typeof window !== 'undefined' && import.meta.env.MODE !== 'test') {
  useGLTF.preload(FACTORY_A_SHELL.url);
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

function HiShell({ onLoaded }: { onLoaded?: () => void }) {
  const { scene } = useGLTF(FACTORY_A_SHELL.url);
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
  const roofTex = useMemo(() => factoryRoofTexture(W, D), [W, D]);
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
      {/* Standing-seam texture sheet avoids sub-metre mesh flicker and 30+ seam draw calls */}
      <mesh rotation-x={-Math.PI / 2} position={[m.width / 2, m.roofY + 0.004, m.depth / 2]} receiveShadow>
        <planeGeometry args={[W, D]} />
        <meshStandardMaterial
          color="#d7dde2"
          map={roofTex}
          bumpMap={roofTex}
          bumpScale={0.015}
          roughness={0.62}
          metalness={0.22}
          polygonOffset
          polygonOffsetFactor={-1}
          polygonOffsetUnits={-1}
        />
      </mesh>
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
  const louverRef = useRef<THREE.InstancedMesh>(null);
  useEffect(() => {
    const mesh = louverRef.current;
    if (!mesh) return;
    const o = new THREE.Object3D();
    const cx = (x0 + x1) / 2;
    const width = Math.max(0.1, x1 - x0 - 0.4);
    for (let i = 0; i < 8; i++) {
      o.position.set(cx, roofY + 0.25 + i * 0.18, z1 + 0.01);
      o.scale.set(width, 0.05, 0.02);
      o.updateMatrix();
      mesh.setMatrixAt(i, o.matrix);
    }
    mesh.instanceMatrix.needsUpdate = true;
    mesh.computeBoundingSphere();
  }, [x0, x1, z1, roofY]);
  return (
    <group>
      <mesh position={[(x0 + x1) / 2, roofY + h / 2, (z0 + z1) / 2]} castShadow>
        <boxGeometry args={[x1 - x0, h, z1 - z0]} />
        <meshStandardMaterial color="#aab1b7" roughness={0.5} metalness={0.3} />
        <Edges color="#6c757d" />
      </mesh>
      <instancedMesh ref={louverRef} args={[undefined, undefined, 8]}>
        <boxGeometry args={[1, 1, 1]} />
        <meshStandardMaterial color="#7d858c" />
      </instancedMesh>
    </group>
  );
}

const COL_OK = new THREE.Color('#ffffff');
const COL_SEL = new THREE.Color('#7fb4ff');
const COL_SHADE = new THREE.Color('#f2b84b');
const COL_HEAVY = new THREE.Color('#f08a3c');
const COL_BAD = new THREE.Color('#ff6b6f');
/** Proposed but conditional (e.g. rented without owner consent, FR-059). */
const COL_COND = new THREE.Color('#e7c37a');
const TILT = 0.17; // ~10 deg, facing south

const MODULE_TEX_CACHE: Partial<Record<0 | 90, THREE.CanvasTexture>> = {};

/** Monocrystalline module face: dark cells, thin busbars, a silver frame (cached per orientation). */
function getModuleTexture(rot: 0 | 90): THREE.CanvasTexture {
  const cached = MODULE_TEX_CACHE[rot];
  if (cached) return cached;
  const c = document.createElement('canvas');
  const w = rot === 0 ? 66 : 120, h = rot === 0 ? 120 : 66;
  c.width = w; c.height = h;
  const g = c.getContext('2d')!;
  g.fillStyle = '#c9ced4'; g.fillRect(0, 0, w, h); // frame
  g.fillStyle = '#16243d'; g.fillRect(3, 3, w - 6, h - 6);
  const cols = rot === 0 ? 6 : 10, rows = rot === 0 ? 10 : 6;
  const cw = (w - 6) / cols, ch = (h - 6) / rows;
  for (let i = 0; i < cols; i++) for (let j = 0; j < rows; j++) {
    g.fillStyle = (i + j) % 2 ? '#1c2e4d' : '#1a2b48';
    g.fillRect(3 + i * cw + 0.6, 3 + j * ch + 0.6, cw - 1.2, ch - 1.2);
  }
  g.fillStyle = 'rgba(200,210,225,0.35)';
  for (let i = 1; i < cols; i++) g.fillRect(3 + i * cw - 0.3, 3, 0.6, h - 6);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  MODULE_TEX_CACHE[rot] = t;
  return t;
}

type PanelRow = { p: PlacedPanel; i: number };

/** One instanced mesh per orientation, so the texture runs the right way. */
function PanelMeshes({ m, rows, colour }: { m: SceneModel; rows: PanelRow[]; colour: (i: number) => THREE.Color }) {
  const portrait = useMemo(() => rows.filter((r) => r.p.rot === 0), [rows]);
  const landscape = useMemo(() => rows.filter((r) => r.p.rot === 90), [rows]);
  return (
    <>
      <PanelInstances m={m} rows={portrait} rot={0} colour={colour} />
      <PanelInstances m={m} rows={landscape} rot={90} colour={colour} />
    </>
  );
}

const INSTANCE_BUCKET = 2048;

function PanelInstances({ m, rows, rot, colour }: { m: SceneModel; rows: PanelRow[]; rot: 0 | 90; colour: (i: number) => THREE.Color }) {
  const ref = useRef<THREE.InstancedMesh>(null);
  const rails = useRef<THREE.InstancedMesh>(null);
  const tex = useMemo(() => getModuleTexture(rot), [rot]);
  const n = rows.length;
  const cap = n <= INSTANCE_BUCKET ? INSTANCE_BUCKET : Math.ceil(n / 1024) * 1024;
  const [sx, sz] = panelSize(m, rot);
  useEffect(() => {
    const mesh = ref.current, rail = rails.current;
    if (!mesh || !rail) return;
    mesh.count = n;
    rail.count = n * 2;
    mesh.visible = n > 0;
    rail.visible = n > 0;
    if (!n) return;
    const o = new THREE.Object3D();
    rows.forEach(({ p, i }, k) => {
      // Lower (south) edge on the rails, upper edge raised by the tilt.
      o.position.set(p.x, m.roofY + 0.24 + Math.sin(TILT) * sz / 2, p.z);
      o.rotation.set(-TILT, 0, 0);
      o.scale.set(sx, 1, sz);
      o.updateMatrix();
      mesh.setMatrixAt(k, o.matrix);
      mesh.setColorAt(k, colour(i));
      for (const [j, dz] of [[0, -0.3], [1, 0.3]] as const) {
        o.position.set(p.x, m.roofY + 0.1 + (dz < 0 ? Math.sin(TILT) * sz * 0.6 : 0), p.z + dz * sz);
        o.rotation.set(0, 0, 0);
        o.scale.set(sx + 0.08, dz < 0 ? 0.2 + Math.sin(TILT) * sz * 1.2 : 0.2, 0.05);
        o.updateMatrix();
        rail.setMatrixAt(k * 2 + j, o.matrix);
      }
    });
    mesh.instanceMatrix.needsUpdate = true;
    rail.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    mesh.computeBoundingSphere();
    rail.computeBoundingSphere();
  }, [m, rows, n, sx, sz, colour]);
  return (
    <group>
      <instancedMesh key={`p${cap}`} ref={ref} args={[undefined, undefined, cap]} castShadow receiveShadow frustumCulled={false}>
        <boxGeometry args={[1, 0.04, 1]} />
        <meshStandardMaterial map={tex} metalness={0.35} roughness={0.32} />
      </instancedMesh>
      <instancedMesh key={`r${cap}`} ref={rails} args={[undefined, undefined, cap * 2]} castShadow frustumCulled={false}>
        <boxGeometry args={[1, 1, 1]} />
        <meshStandardMaterial color="#9aa3ab" metalness={0.6} roughness={0.4} />
      </instancedMesh>
    </group>
  );
}

/** Ghost of the panel about to be placed, with what the check says about the spot. */
function GhostPanel({ m }: { m: SceneModel }) {
  const ghost = useStudio((s) => s.ghost);
  const invalidate = useThree((s) => s.invalidate);
  const meshRef = useRef<THREE.InstancedMesh>(null);
  const cells = ghost?.cells;
  const rot = ghost?.rot ?? 0;
  const cap = Math.max(64, cells?.length ?? 0);
  useEffect(() => {
    const mesh = meshRef.current;
    if (!mesh) return;
    if (!cells?.length) {
      mesh.count = 0;
      mesh.visible = false;
      invalidate();
      return;
    }
    const [sx, sz] = panelSize(m, rot);
    const o = new THREE.Object3D();
    const col = new THREE.Color();
    mesh.count = cells.length;
    mesh.visible = true;
    cells.forEach((c, i) => {
      o.position.set(c.x, m.roofY + 0.3, c.z);
      o.rotation.set(-TILT, 0, 0);
      o.scale.set(sx, 0.06, sz);
      o.updateMatrix();
      mesh.setMatrixAt(i, o.matrix);
      mesh.setColorAt(i, col.set(c.blocked ? '#e5484d' : c.access < SHADED_BELOW ? '#f0a020' : '#2fbf71'));
    });
    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    mesh.computeBoundingSphere();
    invalidate();
  }, [m, cells, rot, cap, invalidate]);

  if (!ghost) return null;
  const bad = !!ghost.reason;
  const shaded = !bad && ghost.access < SHADED_BELOW;
  const n = ghost.cells.length;
  const tip = bad
    ? ghost.reason
    : `${n > 1 ? `${n} modules · ` : ''}Sun access ${Math.round(ghost.access * 100)}%${shaded ? ' · partly shaded' : ''}`;
  return (
    <group>
      <instancedMesh key={`ghost-${cap}`} ref={meshRef} args={[undefined, undefined, cap]} frustumCulled={false} raycast={() => null}>
        <boxGeometry args={[1, 1, 1]} />
        <meshBasicMaterial transparent opacity={0.6} depthWrite={false} />
      </instancedMesh>
      <Html position={[ghost.x, m.roofY + 1.5, ghost.z]} center style={{ pointerEvents: 'none' }}>
        <div className="solar-ghost-tip" data-tone={bad ? 'bad' : shaded ? 'warn' : 'ok'}>{tip}</div>
      </Html>
    </group>
  );
}

/** Cells of the usable roof that the sun reaches less, so users see where not to put panels. */
function SunMap({ m }: { m: SceneModel }) {
  const lat = useStudio((s) => s.latitude);
  const ref = useRef<THREE.InstancedMesh>(null);
  const cells = useMemo(() => {
    const g = accessGrid(m, lat);
    const out: { x: number; z: number; v: number }[] = [];
    for (let r = 0; r < g.rows; r++) for (let c = 0; c < g.cols; c++) {
      const v = g.values[r * g.cols + c];
      if (v < 0.97) out.push({ x: g.x0 + (c + 0.5) * g.cellM, z: g.z0 + (r + 0.5) * g.cellM, v });
    }
    return { out, cell: g.cellM };
  }, [m, lat]);
  useEffect(() => {
    const mesh = ref.current;
    if (!mesh) return;
    const o = new THREE.Object3D();
    const c = new THREE.Color();
    cells.out.forEach(({ x, z, v }, i) => {
      o.position.set(x, m.roofY + 0.03, z);
      o.rotation.set(-Math.PI / 2, 0, 0);
      o.scale.set(cells.cell, cells.cell, 1);
      o.updateMatrix();
      mesh.setMatrixAt(i, o.matrix);
      mesh.setColorAt(i, c.set(v < HEAVY_SHADE_BELOW ? '#e5484d' : v < SHADED_BELOW ? '#f08a3c' : '#f2c94c'));
    });
    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
  }, [cells, m.roofY]);
  if (!cells.out.length) return null;
  return (
    <instancedMesh ref={ref} args={[undefined, undefined, cells.out.length]} raycast={() => null}>
      <planeGeometry args={[1, 1]} />
      <meshBasicMaterial transparent opacity={0.45} depthWrite={false} />
    </instancedMesh>
  );
}

function CameraRig({ view, m, nonce }: { view: CameraView; m: SceneModel; nonce: number }) {
  const camera = useThree((s) => s.camera) as THREE.PerspectiveCamera;
  const controls = useThree((s) => s.controls) as OrbitControlsLike | null;
  const size = useThree((s) => s.size);
  const invalidate = useThree((s) => s.invalidate);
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
    invalidate();
    // Re-fit only on explicit view changes / mount, not on every resize.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [view, m, camera, controls, nonce, invalidate]);
  return null;
}

function PanelLayer({ m }: { m: SceneModel }) {
  const controls = useThree((s) => s.controls) as OrbitControlsLike | null;
  const gl = useThree((s) => s.gl);
  const camera = useThree((s) => s.camera);
  const layout = useStudio((s) => s.layout);
  const preview = useStudio((s) => s.dragPreview);
  const selection = useStudio((s) => s.selection);
  const placeMode = useStudio((s) => s.placeMode);
  const lat = useStudio((s) => s.latitude);
  const conditional = useStudio((s) => s.tenure !== 'RECORDED');
  const plane = useMemo(() => new THREE.Plane(new THREE.Vector3(0, 1, 0), -m.roofY), [m.roofY]);
  const dragging = useRef(false);
  const shown = preview ?? layout;
  const check = useMemo(() => (shown ? checkLayout(m, shown, lat) : null), [m, shown, lat]);

  // Screen → roof, for the tray's drag and drop.
  useEffect(() => {
    const ray = new THREE.Raycaster();
    const ndc = new THREE.Vector2();
    return registerRoofPicker(() => gl.domElement, (cx, cy) => {
      const r = gl.domElement.getBoundingClientRect();
      ndc.set(((cx - r.left) / r.width) * 2 - 1, -((cy - r.top) / r.height) * 2 + 1);
      ray.setFromCamera(ndc, camera);
      const q = new THREE.Vector3();
      return ray.ray.intersectPlane(plane, q) ? { x: q.x, z: q.z } : null;
    });
  }, [gl, camera, plane]);

  const rowsOf = useMemo(() => (shown ? shown.panels.map((p, i) => ({ p, i })) : []), [shown]);
  const selected = useMemo(() => new Set(selection), [selection]);
  const colour = useMemo(() => (i: number) => {
    if (!shown || !check) return COL_OK;
    const st = check.status[i];
    if (st?.blocking) return COL_BAD;
    if (selected.has(shown.panels[i].id)) return COL_SEL;
    if (st?.advice.includes('HEAVY_SHADE')) return COL_HEAVY;
    if (st?.advice.includes('SHADED')) return COL_SHADE;
    return conditional ? COL_COND : COL_OK;
  }, [shown, check, selected, conditional]);

  const roofHit = (e: { ray: THREE.Ray }) => {
    const p = new THREE.Vector3();
    return e.ray.intersectPlane(plane, p) ? p : null;
  };

  const onOver = (e: ThreeEvent<PointerEvent>) => {
    if (placeMode) return;
    e.stopPropagation();
    if (controls) controls.enabled = false;
    document.body.style.cursor = 'grab';
  };
  const onOut = () => {
    if (dragging.current) return;
    if (controls) controls.enabled = true;
    document.body.style.cursor = '';
  };
  const onDown = (e: ThreeEvent<PointerEvent>) => {
    if (placeMode || e.instanceId === undefined || !layout) return;
    e.stopPropagation();
    const st = useStudio.getState();
    const id = layout.panels[e.instanceId]?.id;
    if (!id) return;
    const additive = e.shiftKey || e.ctrlKey || e.metaKey;
    if (additive) { st.toggleSelected(id); return; }
    if (!st.selection.includes(id)) st.setSelection([id]);
    const ids = useStudio.getState().selection;
    const start = roofHit(e);
    if (!start) return;
    dragging.current = true;
    if (controls) controls.enabled = false;
    document.body.style.cursor = 'grabbing';
    // Track the gesture on window so a fast drag that leaves the panel still previews and commits.
    const el = gl.domElement;
    const ray = new THREE.Raycaster();
    const ndc = new THREE.Vector2();
    let moved = false;
    const project = (ev: PointerEvent) => {
      const r = el.getBoundingClientRect();
      ndc.set(((ev.clientX - r.left) / r.width) * 2 - 1, -((ev.clientY - r.top) / r.height) * 2 + 1);
      ray.setFromCamera(ndc, camera);
      const q = new THREE.Vector3();
      return ray.ray.intersectPlane(plane, q) ? q : null;
    };
    const move = (ev: PointerEvent) => {
      const q = project(ev);
      if (!q) return;
      if (Math.hypot(q.x - start.x, q.z - start.z) > 0.3) moved = true;
      if (moved) useStudio.getState().previewMove(ids, q.x - start.x, q.z - start.z);
    };
    const up = (ev: PointerEvent) => {
      move(ev);
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
      window.removeEventListener('pointercancel', up);
      dragging.current = false;
      if (controls) controls.enabled = true;
      document.body.style.cursor = '';
      const s = useStudio.getState();
      if (moved && s.dragPreview) s.commitPreview();
      else s.setDragPreview(null);
    };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
    window.addEventListener('pointercancel', up);
  };

  // Solid, thicker hit targets: the thin tilted modules alone are hard to grab.
  const hitRef = useRef<THREE.InstancedMesh>(null);
  const hitCount = layout?.panels.length ?? 0;
  const hitCap = hitCount <= INSTANCE_BUCKET ? INSTANCE_BUCKET : Math.ceil(hitCount / 1024) * 1024;
  useEffect(() => {
    const mesh = hitRef.current;
    if (!mesh) return;
    mesh.count = hitCount;
    mesh.visible = hitCount > 0;
    if (!layout || !hitCount) return;
    const o = new THREE.Object3D();
    layout.panels.forEach((p, i) => {
      const [sx, sz] = panelSize(m, p.rot);
      o.position.set(p.x, m.roofY + 0.35, p.z);
      o.scale.set(sx, 0.6, sz);
      o.updateMatrix();
      mesh.setMatrixAt(i, o.matrix);
    });
    mesh.instanceMatrix.needsUpdate = true;
    mesh.computeBoundingSphere();
  }, [m, layout, hitCount]);

  if (!shown) return null;
  return (
    <group>
      <PanelMeshes m={m} rows={rowsOf} colour={colour} />
      <instancedMesh key={`hit-${hitCap}`} ref={hitRef} args={[undefined, undefined, hitCap]} frustumCulled={false} onPointerDown={onDown} onPointerOver={onOver} onPointerOut={onOut} onDoubleClick={(e) => { if (placeMode || e.instanceId === undefined || !layout) return; e.stopPropagation(); const id = layout.panels[e.instanceId]?.id; if (id) useStudio.getState().selectBlockOf(id); }}>
        <boxGeometry args={[1, 1, 1]} />
        <meshBasicMaterial transparent opacity={0} depthWrite={false} colorWrite={false} />
      </instancedMesh>
      {/* Place mode: the whole roof takes clicks; a ghost shows whether the spot is allowed. */}
      {placeMode && (
        <mesh
          rotation-x={-Math.PI / 2}
          position={[m.width / 2, m.roofY + 0.02, m.depth / 2]}
          onPointerMove={(e) => { const p = roofHit(e); useStudio.getState().hoverPlace(p ? p.x : null, p?.z); }}
          onPointerOut={() => useStudio.getState().hoverPlace(null)}
          onClick={(e) => { e.stopPropagation(); const p = roofHit(e); if (p) useStudio.getState().placePanel(p.x, p.z); }}
        >
          <planeGeometry args={[m.width + 20, m.depth + 20]} />
          <meshBasicMaterial transparent opacity={0} depthWrite={false} colorWrite={false} />
        </mesh>
      )}
      <GhostPanel m={m} />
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
  /** Tint roof cells the sun reaches less (parapet / plant shade). */
  showSun?: boolean;
  onShellError?: () => void;
  onContextLost?: () => void;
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
  const layout = useStudio((s) => s.layout);
  const dragPreview = useStudio((s) => s.dragPreview);
  const ghost = useStudio((s) => s.ghost);
  const selection = useStudio((s) => s.selection);
  const tenure = useStudio((s) => s.tenure);
  const placeMode = useStudio((s) => s.placeMode);
  const latitude = useStudio((s) => s.latitude);
  useEffect(() => {
    invalidate();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [invalidate, layout, dragPreview, ghost, selection, tenure, placeMode, latitude, ...deps]);
  return null;
}

function StudioSunLight({ m }: { m: SceneModel }) {
  const lightRef = useRef<THREE.DirectionalLight>(null);
  const shadowSpan = Math.max(m.width, m.depth) * 0.95;
  useEffect(() => {
    const light = lightRef.current;
    if (!light) return;
    light.target.position.set(m.width / 2, 0, m.depth / 2);
    light.target.updateMatrixWorld();
  }, [m.width, m.depth]);
  return (
    <directionalLight
      ref={lightRef}
      position={[m.width / 2 - 60, 120, m.depth / 2 + 90]}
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
  );
}

const StudioScene = memo(function StudioScene({ model: m, view, nonce, showUsable, showObstacles, showDims = true, showSun = false, onShellError, onContextLost, hideProposed = false }: StudioSceneProps) {
  const clearSelection = useStudio((s) => s.setSelection);
  const [shellReady, setShellReady] = useState(false);
  const reduceMotion = prefersReducedMotion();
  const cleanupContextLoss = useRef<(() => void) | null>(null);
  useEffect(() => () => { cleanupContextLoss.current?.(); }, []);
  return (
    <Canvas
      frameloop="demand"
      shadows
      dpr={[1, 2]}
      camera={{ fov: 38, near: 0.5, far: 3000 }}
      gl={{ antialias: true }}
      aria-label="Energy Studio 3D site view"
      onCreated={({ gl }) => {
        cleanupContextLoss.current?.();
        const canvas = gl.domElement;
        const onLost = (e: Event) => {
          e.preventDefault();
          onContextLost?.();
        };
        canvas.addEventListener('webglcontextlost', onLost, false);
        cleanupContextLoss.current = () => canvas.removeEventListener('webglcontextlost', onLost, false);
      }}
      onPointerMissed={() => { if (!useStudio.getState().placeMode) clearSelection([]); }}
    >
      <SceneEnvironment />
      <DemandInvalidator deps={[m, view, nonce, showUsable, showObstacles, showDims, showSun, hideProposed]} />
      <color attach="background" args={['#dfe7ee']} />
      <fog attach="fog" args={['#dfe7ee', 260, 700]} />
      <hemisphereLight args={['#ffffff', '#9aa79a', 0.9]} />
      <StudioSunLight m={m} />
      <mesh rotation-x={-Math.PI / 2} position={[m.width / 2, -0.05, m.depth / 2]} receiveShadow>
        <planeGeometry args={[900, 900]} />
        <meshStandardMaterial color="#c9d1c4" roughness={1} />
      </mesh>
      <ContactShadows key={`${m.geometryId}-${shellReady ? 1 : 0}`} frames={1} resolution={256} position={[m.width / 2, 0.01, m.depth / 2]} scale={160} opacity={0.35} blur={2.4} far={20} />

      <ShellBoundary fallback={<ProceduralBody m={m} />} onError={() => onShellError?.()}>
        <Suspense fallback={<ProceduralBody m={m} />}>
          <HiShell onLoaded={() => setShellReady(true)} />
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
      {showSun && <SunMap m={m} />}
      {!hideProposed && <PanelLayer m={m} />}

      <OrbitControls makeDefault enableDamping={!reduceMotion} maxPolarAngle={Math.PI / 2.08} minDistance={15} maxDistance={420} />
      <CameraRig view={view} m={m} nonce={nonce} />
    </Canvas>
  );
});

export default StudioScene;
