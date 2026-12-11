/**
 * Wall textures for extruded buildings, drawn on a canvas at start-up so
 * the map needs no image files. Each tile is one storey (about 3.5 m) of
 * façade: a window band over a floor slab, or ribbed cladding for factories.
 */
import type { Map as MLMap } from 'maplibre-gl';

/** Texture tile size in device pixels; registered at pixel ratio 2. */
const S = 64;

type Draw = (g: CanvasRenderingContext2D) => void;

function tile(draw: Draw): ImageData | null {
  const canvas = document.createElement('canvas');
  canvas.width = S;
  canvas.height = S;
  const g = canvas.getContext('2d');
  if (!g) return null;
  draw(g);
  return g.getImageData(0, 0, S, S);
}

/** Offices and homes: light render, recessed window with a sky reflection, floor slab. */
const facade: Draw = (g) => {
  g.fillStyle = '#efece6';
  g.fillRect(0, 0, S, S);
  g.fillStyle = '#e2ded6';
  g.fillRect(0, 54, S, 10);
  const sky = g.createLinearGradient(0, 14, 0, 46);
  sky.addColorStop(0, '#b9c8d3');
  sky.addColorStop(1, '#8fa3b2');
  g.fillStyle = sky;
  g.fillRect(10, 14, 44, 32);
  g.fillStyle = '#d8d4cc';
  g.fillRect(31, 14, 2, 32);
};

/** Towers: glass curtain wall with mullions and spandrel bands. */
const glass: Draw = (g) => {
  const sky = g.createLinearGradient(0, 0, S, S);
  sky.addColorStop(0, '#a9bccb');
  sky.addColorStop(1, '#7f97a9');
  g.fillStyle = sky;
  g.fillRect(0, 0, S, S);
  g.fillStyle = '#c5d2db';
  g.fillRect(0, 0, S, 8);
  g.fillStyle = '#6f8596';
  for (const x of [0, 21, 42]) g.fillRect(x, 0, 2, S);
  g.fillStyle = 'rgba(255,255,255,0.18)';
  g.beginPath();
  g.moveTo(4, S);
  g.lineTo(24, 8);
  g.lineTo(34, 8);
  g.lineTo(14, S);
  g.fill();
};

/** Factory sheds: vertical metal ribs with a high clerestory window strip. */
const cladding: Draw = (g) => {
  g.fillStyle = '#e7ebe8';
  g.fillRect(0, 0, S, S);
  g.fillStyle = '#dde2df';
  for (let x = 0; x < S; x += 16) g.fillRect(x, 0, 4, S);
  g.fillStyle = '#a9bcc1';
  g.fillRect(0, 6, S, 9);
  g.fillStyle = '#45977e';
  g.fillRect(0, 0, S, 3);
};

export const TEXTURES = { facade: 'bld-facade', glass: 'bld-glass', cladding: 'bld-cladding' } as const;

export function addBuildingTextures(map: MLMap) {
  const all: [string, Draw][] = [
    [TEXTURES.facade, facade],
    [TEXTURES.glass, glass],
    [TEXTURES.cladding, cladding],
  ];
  for (const [name, draw] of all) {
    const data = tile(draw);
    if (data && !map.hasImage(name)) map.addImage(name, data, { pixelRatio: 2 });
  }
}
