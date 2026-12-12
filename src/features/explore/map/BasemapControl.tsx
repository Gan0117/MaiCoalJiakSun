import { Check, ChevronUp, Eye, Map, Ruler, SquareDashed } from 'lucide-react';
import { Menu } from '@/components/ui/Menu';
import type { MapStyleId } from '@/stores/gis';
import { BASEMAPS, type BasemapOption, SATELLITE_CREDIT } from './mapStyle';

interface Props {
  current: BasemapOption;
  offline: boolean;
  multiSelect: boolean;
  measuring: boolean;
  onChange: (id: MapStyleId) => void;
  onLayers: () => void;
  onMultiSelect: () => void;
  onMeasure: () => void;
}

/** Bottom-left map source picker plus view tools. Only configured sources can be selected. */
export function BasemapControl({ current, offline, multiSelect, measuring, onChange, onLayers, onMultiSelect, onMeasure }: Props) {
  return (
    <div className="solar-basemap-control" role="toolbar" aria-label="Map display" data-tour="map-source">
      <Menu
        label="Map source"
        align="start"
        side="up"
        width="solar-basemap-menu"
        triggerClassName="solar-basemap-trigger"
        trigger={<><Map size={17} /><span>{offline ? 'Offline schematic map' : current.label}</span><ChevronUp size={15} className="solar-basemap-caret" /></>}
      >
        {(close) => (
          <>
            {(['Standard', 'Satellite imagery'] as const).map((group) => (
            <div key={group} role="group" aria-label={group} className="solar-basemap-group">
              <div className="solar-basemap-group-label">{group}</div>
              {BASEMAPS.filter((b) => (b.id === 'satellite') === (group === 'Satellite imagery')).map((b) => (
                  <button
                    key={b.id}
                    type="button"
                    role="menuitemradio"
                    aria-checked={current.id === b.id && !offline}
                    disabled={!!b.unavailable || offline}
                    title={b.unavailable ?? b.description}
                    onClick={() => { onChange(b.id); close(); }}
                  >
                    <span>{b.label}{b.unavailable && <small>Source not configured</small>}</span>
                    {current.id === b.id && !offline && <Check size={16} aria-hidden="true" />}
                  </button>
              ))}
            </div>
            ))}
            <div className="solar-basemap-source-note">
              {offline
                ? 'Return to the live map to change its source.'
                : `${current.id === 'satellite' ? `${SATELLITE_CREDIT} · ` : ''}Map data © OpenStreetMap contributors · CARTO · OpenFreeMap`}
            </div>
          </>
        )}
      </Menu>
      <button type="button" aria-label="Show map layers" title="Map layers" onClick={onLayers}><Eye size={17} /></button>
      <button type="button" aria-label="Select several sites" title="Select several sites" aria-pressed={multiSelect} onClick={onMultiSelect}><SquareDashed size={17} /></button>
      <button type="button" aria-label={measuring ? 'Stop measuring' : 'Measure distance'} title="Measure distance" aria-pressed={measuring} disabled={offline} onClick={onMeasure}><Ruler size={17} /></button>
    </div>
  );
}
