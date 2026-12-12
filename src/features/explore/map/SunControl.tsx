/**
 * Sun time for the map's shadows, in Malaysia time: play through the day,
 * scrub the time, pick a date, or jump back to now.
 */
import { useEffect, useRef } from 'react';
import { Layers2, Pause, Play, Sun, Sunrise } from 'lucide-react';
import { formatMinutes, type MytTime } from './sun';

/** Playback speed: Malaysia minutes per real second (one hour every two seconds). */
const PLAY_MIN_PER_SEC = 30;

const POINTS = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'];
const compass = (deg: number) => POINTS[Math.round(deg / 45) % 8];

/** Slider span: daylight with half an hour either side, on half-hour marks. */
function sliderRange(d: { rise: number; set: number }) {
  return { min: Math.floor((d.rise - 30) / 30) * 30, max: Math.ceil((d.set + 30) / 30) * 30 };
}

interface Props {
  time: MytTime;
  daylight: { rise: number; set: number };
  sunAltitudeDeg: number;
  sunAzimuthDeg: number;
  shadows: boolean;
  onShadows: (on: boolean) => void;
  playing: boolean;
  onTime: (t: MytTime) => void;
  onPlaying: (v: boolean) => void;
  onNow: () => void;
}

export function SunControl({ time, daylight, sunAltitudeDeg, sunAzimuthDeg, shadows, onShadows, playing, onTime, onPlaying, onNow }: Props) {
  const latest = useRef({ time, daylight, onTime });
  latest.current = { time, daylight, onTime };

  useEffect(() => {
    if (!playing) return;
    let frame = 0;
    let last = performance.now();
    // Advance by elapsed real time, so speed is the same on any screen refresh rate.
    const tick = (now: number) => {
      const { time: t, daylight: d, onTime: set } = latest.current;
      const { min, max } = sliderRange(d);
      const next = t.minutes + ((now - last) / 1000) * PLAY_MIN_PER_SEC;
      last = now;
      set({ ...t, minutes: next > max || next < min ? min : next });
      frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [playing]);

  const up = sunAltitudeDeg >= 0.5;
  const { min, max } = sliderRange(daylight);
  const pct = (m: number) => `${(((m - min) / (max - min)) * 100).toFixed(2)}%`;
  return (
    <div role="toolbar" aria-label="Sun and shadows" className="solar-sun-control">
      <button type="button" aria-label={playing ? 'Pause the day' : 'Play the day'} title={playing ? 'Pause' : 'Play the day'} aria-pressed={playing} onClick={() => onPlaying(!playing)}>
        {playing ? <Pause size={15} /> : <Play size={15} />}
      </button>
      <output className="solar-sun-time" aria-live="off">
        {formatMinutes(time.minutes)}
        <small>MYT</small>
      </output>
      <input
        type="range"
        aria-label="Time of day, Malaysia time"
        min={min}
        max={max}
        step={1}
        value={Math.min(max, Math.max(min, time.minutes))}
        onChange={(e) => {
          onPlaying(false);
          onTime({ ...time, minutes: Number(e.target.value) });
        }}
        title={`${formatMinutes(min)} – ${formatMinutes(max)}`}
        style={{ ['--rise' as string]: pct(daylight.rise), ['--set' as string]: pct(daylight.set) }}
      />
      <input
        type="date"
        aria-label="Date"
        value={time.date}
        onChange={(e) => e.target.value && onTime({ ...time, date: e.target.value })}
        className="solar-sun-date"
      />
      <button type="button" className="solar-sun-now" onClick={onNow} title="Current Malaysia time">
        Now
      </button>
      <span className="solar-sun-alt" title={up ? 'Sun altitude above the horizon' : 'The sun is down; no shadows'}>
        {up ? <Sun size={14} aria-hidden="true" /> : <Sunrise size={14} aria-hidden="true" />}
        {up ? `${sunAltitudeDeg.toFixed(sunAltitudeDeg < 10 ? 1 : 0)}°` : 'Night'}
      </span>
      {up && (
        <span className="solar-sun-alt" title="Sun azimuth: compass direction of the sun, clockwise from north">
          Az {Math.round(sunAzimuthDeg)}° {compass(sunAzimuthDeg)}
        </span>
      )}
      <button
        type="button"
        className="solar-sun-toggle"
        aria-pressed={shadows}
        title={shadows ? 'Hide shadows' : 'Show shadows'}
        onClick={() => onShadows(!shadows)}
      >
        <Layers2 size={14} aria-hidden="true" /> Shadows
      </button>
    </div>
  );
}
