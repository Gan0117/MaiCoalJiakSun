/**
 * Survey-style measurement overlay for the 3D studio: the usable zone drawn as
 * a slab with real thickness, a dimension label on every edge, keep-out edges
 * around obstacles, building width / depth / height dimension lines and a
 * ground scale bar. All values are metres taken straight from the SceneModel.
 */
import { useMemo } from 'react';
import { Edges, Html, Line } from '@react-three/drei';
import * as THREE from 'three';
import type { SceneModel } from '@/features/gis/buildingModel';

type V3 = [number, number, number];
type Rect = [number, number, number, number];

const fmt = (v: number) => `${v.toFixed(v < 10 ? 2 : 1)} m`;

function Label({ at, text, tone = 'dark', small }: { at: V3; text: string; tone?: 'dark' | 'zone' | 'bad'; small?: boolean }) {
  const bg = tone === 'zone' ? 'rgba(4,120,87,0.92)' : tone === 'bad' ? 'rgba(190,40,45,0.92)' : 'rgba(20,24,30,0.82)';
  return (
    <Html position={at} center zIndexRange={[10, 0]} style={{ pointerEvents: 'none' }}>
      <div
        style={{
          background: bg,
          color: '#fff',
          font: `600 ${small ? 10 : 11}px/1.2 ui-sans-serif, system-ui`,
          padding: small ? '1px 5px' : '2px 7px',
          borderRadius: 999,
          whiteSpace: 'nowrap',
          boxShadow: '0 1px 3px rgba(0,0,0,.3)',
        }}
      >
        {text}
      </div>
    </Html>
  );
}

/** A dimension line from a to b with end ticks and a centred label. */
function Dim({ a, b, tick, text, color = '#111827', tone }: { a: V3; b: V3; tick: V3; text: string; color?: string; tone?: 'dark' | 'zone' | 'bad' }) {
  const mid: V3 = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2];
  const t = (p: V3): [V3, V3] => [
    [p[0] - tick[0], p[1] - tick[1], p[2] - tick[2]],
    [p[0] + tick[0], p[1] + tick[1], p[2] + tick[2]],
  ];
  return (
    <group>
      <Line points={[a, b]} color={color} lineWidth={1.5} />
      <Line points={t(a)} color={color} lineWidth={1.5} />
      <Line points={t(b)} color={color} lineWidth={1.5} />
      <Label at={mid} text={text} tone={tone} />
    </group>
  );
}

/** Edge labels on all four sides of a rectangle at height y, offset outward by off. */
function RectDims({ r, y, off, tone, color, small }: { r: Rect; y: number; off: number; tone: 'zone' | 'bad'; color: string; small?: boolean }) {
  const [x0, z0, x1, z1] = r;
  const w = x1 - x0;
  const d = z1 - z0;
  const tk = 0.4;
  const edges: { a: V3; b: V3; tick: V3; len: number }[] = [
    { a: [x0, y, z0 - off], b: [x1, y, z0 - off], tick: [0, 0, tk], len: w },
    { a: [x0, y, z1 + off], b: [x1, y, z1 + off], tick: [0, 0, tk], len: w },
    { a: [x0 - off, y, z0], b: [x0 - off, y, z1], tick: [tk, 0, 0], len: d },
    { a: [x1 + off, y, z0], b: [x1 + off, y, z1], tick: [tk, 0, 0], len: d },
  ];
  return (
    <group>
      {edges.map((e, i) =>
        small ? (
          <Label key={i} at={[(e.a[0] + e.b[0]) / 2, y, (e.a[2] + e.b[2]) / 2]} text={fmt(e.len)} tone={tone} small />
        ) : (
          <Dim key={i} a={e.a} b={e.b} tick={e.tick} text={fmt(e.len)} color={color} tone={tone} />
        ),
      )}
    </group>
  );
}

const ZONE_T = 0.18; // visible slab thickness of the usable zone, metres

export function UsableZone({ m, showDims }: { m: SceneModel; showDims: boolean }) {
  const [x0, z0, x1, z1] = m.roofRect;
  const w = x1 - x0;
  const d = z1 - z0;
  const area = useMemo(() => {
    // net usable area: zone minus obstacle overlap
    let a = w * d;
    for (const [ox0, oz0, ox1, oz1] of m.obstacles) {
      const ix = Math.max(0, Math.min(x1, ox1) - Math.max(x0, ox0));
      const iz = Math.max(0, Math.min(z1, oz1) - Math.max(z0, oz0));
      a -= ix * iz;
    }
    return a;
  }, [m.obstacles, w, d, x0, x1, z0, z1]);
  const y = m.roofY + ZONE_T / 2 + 0.01;
  return (
    <group>
      <mesh position={[(x0 + x1) / 2, y, (z0 + z1) / 2]}>
        <boxGeometry args={[w, ZONE_T, d]} />
        <meshStandardMaterial color="#34d399" transparent opacity={0.32} depthWrite={false} />
        <Edges color="#047857" />
      </mesh>
      {showDims && (
        <>
          <RectDims r={m.roofRect} y={m.roofY + ZONE_T + 0.05} off={0.9} tone="zone" color="#047857" />
          <Label at={[(x0 + x1) / 2, m.roofY + ZONE_T + 1.2, (z0 + z1) / 2]} text={`Usable ${w.toFixed(1)} × ${d.toFixed(1)} m · ${Math.round(area).toLocaleString()} m² net`} tone="zone" />
          {m.obstacles.map((o, i) => (
            <Label key={i} at={[(o[0] + o[2]) / 2, m.roofY + 2.4, (o[1] + o[3]) / 2]} text={`Keep-out ${(o[2] - o[0]).toFixed(1)} × ${(o[3] - o[1]).toFixed(1)} m`} tone="bad" small />
          ))}
        </>
      )}
    </group>
  );
}

/** Building envelope dimensions (width, depth, height) and a ground scale bar. */
export function BuildingDims({ m }: { m: SceneModel }) {
  const off = 3;
  const g = 0.05;
  const scale = useMemo(() => {
    const step = m.width > 60 ? 10 : 5;
    const n = 4;
    const segs: { x: number; dark: boolean }[] = [];
    for (let i = 0; i < n; i++) segs.push({ x: i * step, dark: i % 2 === 0 });
    return { step, n, segs };
  }, [m.width]);
  const sz = m.depth + off + 5;
  return (
    <group>
      <Dim a={[0, g, m.depth + off]} b={[m.width, g, m.depth + off]} tick={[0, 0, 0.8]} text={`W ${fmt(m.width)}`} />
      <Dim a={[-off, g, 0]} b={[-off, g, m.depth]} tick={[0.8, 0, 0]} text={`D ${fmt(m.depth)}`} />
      <Dim a={[-off, 0, m.depth + off]} b={[-off, m.roofY, m.depth + off]} tick={[0.8, 0, 0]} text={`H ${fmt(m.roofY)}`} />
      <Line points={[[0, m.roofY, m.depth], [-off - 0.8, m.roofY, m.depth + off]]} color="#6b7280" lineWidth={1} dashed dashSize={0.6} gapSize={0.4} />
      {/* ground scale bar */}
      {scale.segs.map((s, i) => (
        <mesh key={i} position={[s.x + scale.step / 2, 0.03, sz]} rotation-x={-Math.PI / 2}>
          <planeGeometry args={[scale.step, 0.8]} />
          <meshBasicMaterial color={s.dark ? '#111827' : '#f9fafb'} side={THREE.DoubleSide} />
        </mesh>
      ))}
      {Array.from({ length: scale.n + 1 }, (_, i) => (
        <Label key={i} at={[i * scale.step, 0.5, sz + 1.6]} text={`${i * scale.step}`} small />
      ))}
      <Label at={[scale.n * scale.step + 4, 0.5, sz]} text="metres" small />
    </group>
  );
}
