/**
 * Wall textures for extruded buildings, drawn on a canvas at start-up so
 * the map needs no image files. Each tile is one storey (about 3.5 m) of
 * façade: a window band over a floor slab, or ribbed cladding for factories.
 * Planned buildings get a white model finish and plots a site-plan hatch.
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

/** Planned buildings: white study model with a faint floor and column grid. */
const model: Draw = (g) => {
  g.fillStyle = '#fbfaf7';
  g.fillRect(0, 0, S, S);
  g.fillStyle = '#ebe7df';
  g.fillRect(0, 60, S, 4);
  g.fillRect(0, 0, 2, S);
  g.fillRect(32, 0, 1, S);
};

/** Development plots: thin diagonal site-plan hatch on a transparent ground. */
const hatch: Draw = (g) => {
  g.clearRect(0, 0, S, S);
  g.strokeStyle = 'rgba(181,118,42,0.28)';
  g.lineWidth = 1.5;
  g.beginPath();
  for (let o = -S; o <= S; o += 32) {
    g.moveTo(o, S);
    g.lineTo(o + S, 0);
  }
  g.stroke();
};

export const TEXTURES = { facade: 'bld-facade', glass: 'bld-glass', cladding: 'bld-cladding', model: 'bld-model', hatch: 'plot-hatch', pill: 'dim-pill' } as const;

/** Rounded dark tag behind dimension labels; stretches around its text. */
function addPill(map: MLMap) {
  const w = 24;
  const h = 24;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const g = canvas.getContext('2d');
  if (!g || map.hasImage(TEXTURES.pill)) return;
  g.fillStyle = '#26282b';
  g.beginPath();
  g.roundRect(1, 1, w - 2, h - 2, 8);
  g.fill();
  map.addImage(TEXTURES.pill, g.getImageData(0, 0, w, h), { pixelRatio: 2, stretchX: [[10, 14]], stretchY: [[10, 14]], content: [6, 6, 18, 18] });
}

export function addBuildingTextures(map: MLMap) {
  const all: [string, Draw][] = [
    [TEXTURES.facade, facade],
    [TEXTURES.glass, glass],
    [TEXTURES.cladding, cladding],
    [TEXTURES.model, model],
    [TEXTURES.hatch, hatch],
  ];
  for (const [name, draw] of all) {
    const data = tile(draw);
    if (data && !map.hasImage(name)) map.addImage(name, data, { pixelRatio: 2 });
  }
  addPill(map);
}
