/**
 * Sun time for the map's shadows, in Malaysia time: play through the day,
 * scrub the time, pick a date, or jump back to now.
 */
import { useEffect, useRef } from 'react';
import { Pause, Play, Sun, Sunrise } from 'lucide-react';
import { formatMinutes, type MytTime } from './sun';

/** Minutes the day advances per animation frame while playing. */
const PLAY_STEP_MIN = 2;

interface Props {
  time: MytTime;
  daylight: { rise: number; set: number };
  sunAltitudeDeg: number;
  playing: boolean;
  onTime: (t: MytTime) => void;
  onPlaying: (v: boolean) => void;
  onNow: () => void;
}

export function SunControl({ time, daylight, sunAltitudeDeg, playing, onTime, onPlaying, onNow }: Props) {
  const latest = useRef({ time, daylight, onTime });
  latest.current = { time, daylight, onTime };

  useEffect(() => {
    if (!playing) return;
    let frame = 0;
    const tick = () => {
      const { time: t, daylight: d, onTime: set } = latest.current;
      const start = d.rise - 30;
      const end = d.set + 30;
      const next = t.minutes + PLAY_STEP_MIN;
      set({ ...t, minutes: next > end || next < start ? start : next });
      frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [playing]);

  const up = sunAltitudeDeg >= 2;
  return (
    <div role="toolbar" aria-label="Sun and shadows" className="solar-sun-control">
      <button type="button" aria-label={playing ? 'Pause the day' : 'Play the day'} title={playing ? 'Pause' : 'Play the day'} aria-pressed={playing} onClick={() => onPlaying(!playing)}>
        {playing ? <Pause size={15} /> : <Play size={15} />}
      </button>
      <output className="solar-sun-time" aria-live="off">{formatMinutes(time.minutes)}</output>
      <input
        type="range"
        aria-label="Time of day, Malaysia time"
        min={0}
        max={1439}
        step={5}
        value={time.minutes}
        onChange={(e) => {
          onPlaying(false);
          onTime({ ...time, minutes: Number(e.target.value) });
        }}
        style={{ ['--rise' as string]: `${(daylight.rise / 1440) * 100}%`, ['--set' as string]: `${(daylight.set / 1440) * 100}%` }}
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
        {up ? `${Math.round(sunAltitudeDeg)}°` : 'Night'}
      </span>
    </div>
  );
}
