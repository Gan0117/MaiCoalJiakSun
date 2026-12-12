/**
 * Sun position for the factory map, in Malaysia time (MYT, UTC+8, no
 * daylight saving). Times on the map are always MYT wall-clock times,
 * whatever the viewer's own time zone is.
 */
import SunCalc from 'suncalc';
import type { LonLat } from '@/domain/geometry/polygon';

export const MY_TIME_ZONE = 'Asia/Kuala_Lumpur';
const MYT_OFFSET_MIN = 8 * 60;

export interface SunPosition {
  /** Degrees above the horizon (negative below it). */
  altitudeDeg: number;
  /** Compass bearing of the sun, degrees clockwise from north. */
  azimuthDeg: number;
}

/** A Malaysia-time moment: calendar date (YYYY-MM-DD) and minutes after midnight. */
export interface MytTime {
  date: string;
  minutes: number;
}

export function sunPosition(at: Date, [lon, lat]: LonLat): SunPosition {
  const p = SunCalc.getPosition(at, lat, lon);
  // SunCalc measures azimuth from south, positive towards west.
  return { altitudeDeg: (p.altitude * 180) / Math.PI, azimuthDeg: ((p.azimuth * 180) / Math.PI + 180 + 360) % 360 };
}

/** The instant of a Malaysia-time date and time. */
export function instantFromMyt({ date, minutes }: MytTime): Date {
  const [y, m, d] = date.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d, 0, 0) + (minutes - MYT_OFFSET_MIN) * 60_000);
}

/** The current Malaysia date and time, to the minute. */
export function mytNow(now = new Date()): MytTime {
  const local = new Date(now.getTime() + MYT_OFFSET_MIN * 60_000);
  const date = local.toISOString().slice(0, 10);
  return { date, minutes: local.getUTCHours() * 60 + local.getUTCMinutes() };
}

/** Sunrise and sunset in Malaysia minutes after midnight for a date and place. */
export function daylightMinutes(date: string, [lon, lat]: LonLat): { rise: number; set: number } {
  const noon = instantFromMyt({ date, minutes: 12 * 60 });
  const t = SunCalc.getTimes(noon, lat, lon);
  const toMin = (d: Date) => mytNow(d).minutes;
  return { rise: toMin(t.sunrise), set: toMin(t.sunset) };
}

export function formatMinutes(minutes: number): string {
  const m = ((Math.round(minutes) % 1440) + 1440) % 1440;
  return `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
}
