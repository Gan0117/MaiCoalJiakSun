import * as THREE from 'three';

let daylightCube: THREE.CubeTexture | null = null;

/** Soft sky/ground reflections give PBR glass and metal a believable daylight environment. */
export function daylightEnvironment(): THREE.CubeTexture {
  if (daylightCube) return daylightCube;
  const faces = Array.from({ length: 6 }, (_, face) => {
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = 64;
    const ctx = canvas.getContext('2d')!;
    const gradient = ctx.createLinearGradient(0, 0, 0, 64);
    if (face === 2) {
      gradient.addColorStop(0, '#e7eef0');
      gradient.addColorStop(1, '#c5d6df');
    } else if (face === 3) {
      gradient.addColorStop(0, '#a3a995');
      gradient.addColorStop(1, '#858e7e');
    } else {
      gradient.addColorStop(0, '#c9dce5');
      gradient.addColorStop(0.5, '#e0e5e0');
      gradient.addColorStop(0.55, '#c2c6b8');
      gradient.addColorStop(1, '#8c9983');
    }
    ctx.fillStyle = gradient;
    ctx.fillRect(0, 0, 64, 64);
    return canvas;
  });
  daylightCube = new THREE.CubeTexture(faces);
  daylightCube.colorSpace = THREE.SRGBColorSpace;
  daylightCube.needsUpdate = true;
  return daylightCube;
}
