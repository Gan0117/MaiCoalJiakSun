/**
 * Read-only 3D building scene (image-2 style). Local metres, axis x east,
 * y up, z south (GEOM-A / GEOM-B). Panel placement follows the canonical
 * formula: x = rx0 + (col + 0.5) * pitchX, z = rz0 + (row + 0.5) * pitchZ,
 * y = roofY + 0.15, col = i % columns, row = floor(i / columns).
 * P03 Energy Studio owns editing; this component never mutates geometry.
 */
import { useEffect, useMemo, useRef } from 'react';
import { Canvas, useThree } from '@react-three/fiber';
import { Edges, Grid, OrbitControls } from '@react-three/drei';
import * as THREE from 'three';
import { BuildingDims, UsableZone } from '@/features/studio/Measurements';
import { panelCentres, type CameraPreset, type SceneModel, type SceneToggles } from './buildingModel';

function Panels({ m }: { m: SceneModel }) {
  const ref = useRef<THREE.InstancedMesh>(null);
  const centres = useMemo(() => panelCentres(m), [m]);
  useEffect(() => {
    const mesh = ref.current;
    if (!mesh) return;
    const o = new THREE.Object3D();
    centres.forEach((c, i) => {
      o.position.set(c[0], c[1], c[2]);
      o.rotation.set(-0.12, 0, 0);
      o.updateMatrix();
      mesh.setMatrixAt(i, o.matrix);
    });
    mesh.instanceMatrix.needsUpdate = true;
  }, [centres]);
  if (!centres.length) return null;
  return (
    <instancedMesh ref={ref} args={[undefined, undefined, centres.length]} castShadow>
      <boxGeometry args={[m.panelW, 0.06, m.panelL]} />
      <meshStandardMaterial color="#1d3d6e" metalness={0.5} roughness={0.25} emissive="#0b1a33" />
    </instancedMesh>
  );
}

function CameraRig({ preset, m, nonce }: { preset: CameraPreset; m: SceneModel; nonce: number }) {
  const { camera, controls, size } = useThree() as unknown as { camera: THREE.PerspectiveCamera; controls: { target: THREE.Vector3; update: () => void } | null; size: { width: number; height: number } };
  useEffect(() => {
    // Fit the building's bounding sphere to the canvas, whatever its shape.
    const target = new THREE.Vector3(m.width / 2, m.height / 2, m.depth / 2);
    const r = 0.5 * Math.hypot(m.width, m.depth, m.height) * 1.08;
    const vfov = (camera.fov * Math.PI) / 180;
    const hfov = 2 * Math.atan(Math.tan(vfov / 2) * (size.width / Math.max(1, size.height)));
    const dist = r / Math.sin(Math.min(vfov, hfov) / 2);
    const dirs: Record<CameraPreset, [number, number, number]> = {
      iso: [0.62, 0.55, 0.82],
      top: [0, 1, 0.001],
      front: [0, 0.18, 1],
    };
    const d = new THREE.Vector3(...dirs[preset]).normalize();
    camera.position.copy(target.clone().addScaledVector(d, dist));
    camera.lookAt(target);
    camera.updateProjectionMatrix();
    if (controls) {
      controls.target.copy(target);
      controls.update();
    }
  }, [preset, m, camera, controls, nonce, size.width, size.height]);
  return null;
}

export default function Building3D({ model, toggles, preset, nonce }: { model: SceneModel; toggles: SceneToggles; preset: CameraPreset; nonce: number }) {
  const m = model;
  return (
    <Canvas shadows dpr={[1, 2]} camera={{ fov: 40, near: 0.5, far: 2000 }} gl={{ antialias: true, preserveDrawingBuffer: true }} aria-label="3D building model">
      <color attach="background" args={['#eef2ec']} />
      <hemisphereLight args={['#ffffff', '#b9c4b5', 0.85]} />
      <directionalLight position={[m.width * 1.4, m.height * 6, -m.depth * 0.6]} intensity={1.6} castShadow shadow-mapSize={[2048, 2048]} shadow-camera-left={-150} shadow-camera-right={150} shadow-camera-top={150} shadow-camera-bottom={-150} />

      {/* Ground + grid */}
      <mesh rotation-x={-Math.PI / 2} position={[m.width / 2, -0.01, m.depth / 2]} receiveShadow>
        <planeGeometry args={[600, 600]} />
        <meshStandardMaterial color="#dfe6dc" />
      </mesh>
      <Grid position={[m.width / 2, 0, m.depth / 2]} args={[400, 400]} cellSize={5} sectionSize={25} cellColor="#cbd5c6" sectionColor="#aebba8" fadeDistance={320} infiniteGrid={false} />

      {/* Site plot (future) */}
      {m.plot && (
        <mesh rotation-x={-Math.PI / 2} position={[(m.plot[0] + m.plot[2]) / 2, 0.02, (m.plot[1] + m.plot[3]) / 2]}>
          <planeGeometry args={[m.plot[2] - m.plot[0], m.plot[3] - m.plot[1]]} />
          <meshStandardMaterial color="#f5b544" transparent opacity={0.22} />
        </mesh>
      )}

      {/* Building */}
      <mesh position={[m.width / 2, m.height / 2, m.depth / 2]} castShadow receiveShadow>
        <boxGeometry args={[m.width, m.height, m.depth]} />
        <meshStandardMaterial color="#f7f8f5" roughness={0.85} />
        <Edges color="#8f9a8c" />
      </mesh>

      {/* Usable roof area, with edge dimensions and building scale */}
      {toggles.roofArea && <UsableZone m={m} showDims />}
      {toggles.roofArea && <BuildingDims m={m} />}

      {toggles.panels && <Panels m={m} />}

      {toggles.obstacles &&
        m.obstacles.map(([x0, z0, x1, z1], i) => (
          <mesh key={i} position={[(x0 + x1) / 2, m.roofY + 0.9, (z0 + z1) / 2]} castShadow>
            <boxGeometry args={[x1 - x0, 1.8, z1 - z0]} />
            <meshStandardMaterial color="#c9ccc6" />
            <Edges color="#e05252" />
          </mesh>
        ))}

      {toggles.neighbour && m.neighbour && (
        <mesh position={[m.neighbour.origin[0] + m.neighbour.width / 2, m.neighbour.height / 2, m.neighbour.origin[2] + m.neighbour.depth / 2]} castShadow>
          <boxGeometry args={[m.neighbour.width, m.neighbour.height, m.neighbour.depth]} />
          <meshStandardMaterial color="#5aa9ff" transparent opacity={0.55} />
          <Edges color="#2563c9" />
        </mesh>
      )}

      <OrbitControls makeDefault enableDamping maxPolarAngle={Math.PI / 2.05} minDistance={20} maxDistance={800} />
      <CameraRig preset={preset} m={m} nonce={nonce} />
    </Canvas>
  );
}
