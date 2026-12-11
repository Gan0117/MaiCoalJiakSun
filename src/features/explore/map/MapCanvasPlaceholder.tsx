/**
 * Empty map area. Reserves the canvas, and the zoom bar the map will drive,
 * for the basemap the user picked until the map views are built.
 */
import { Box, Map as MapIcon, Minus, Plus, WifiOff } from 'lucide-react';
import type { BasemapOption } from './mapStyle';

export function MapCanvasPlaceholder({ basemap, offline }: { basemap: BasemapOption; offline: boolean }) {
  const Icon = offline ? WifiOff : basemap.threeD ? Box : MapIcon;
  const name = offline ? 'Offline schematic map' : basemap.label;
  return (
    <div className="absolute inset-0 bg-surface-sunken" role="img" aria-label={`${name} (not built yet)`}>
      <div className="grid h-full place-items-center p-6 text-center text-[13px] text-subtle">
        <div>
          <Icon size={28} className="mx-auto mb-2" aria-hidden="true" />
          <div className="font-medium text-muted">{name}</div>
          <div className="mt-0.5">Map view not built yet</div>
        </div>
      </div>
      <div className="solar-map-nav" role="toolbar" aria-label="Map navigation">
        <div className="solar-map-zoom">
          <button type="button" aria-label="Zoom out" title="Zoom out (available with the map)" disabled>
            <Minus size={17} />
          </button>
          <button type="button" aria-label="Zoom in" title="Zoom in (available with the map)" disabled>
            <Plus size={17} />
          </button>
        </div>
      </div>
    </div>
  );
}
