/**
 * Alert Settings & Snooze-with-Reason Dialog (FR-094, §6.10):
 * Versioned per-project alert thresholds (coverage %, weather-adjusted residual %,
 * consecutive periods, daily/interval %) + diagnosis snooze-with-reason controls.
 */
import { humanize } from '@/lib/humanize';
import { useState } from 'react';
import { BellOff, CheckCircle2, History, SlidersHorizontal } from 'lucide-react';
import { DEFAULT_MONITORING_SETTINGS } from '@/domain/monitoring/calculations';
import { useP04Monitoring } from '@/stores/p04Monitoring';
import { useSession } from '@/stores/session';
import { Dialog } from '@/components/ui/Dialog';
import { Button } from '@/components/ui/Button';
import { Badge } from '@/components/ui/Badge';

export interface AlertSettingsDialogProps {
  open: boolean;
  onClose: () => void;
  projectId: string;
}

export function AlertSettingsDialog({ open, onClose, projectId }: AlertSettingsDialogProps) {
  const role = useSession((s) => s.role);
  const current = useP04Monitoring((s) => s.settingsByProject[projectId] ?? DEFAULT_MONITORING_SETTINGS);
  const history = useP04Monitoring((s) => s.settingsHistoryByProject[projectId] ?? [current]);
  const diagnosisEvents = useP04Monitoring((s) => s.diagnosisEvents);
  const updateAlertSettings = useP04Monitoring((s) => s.updateAlertSettings);
  const snoozeDiagnosisEvent = useP04Monitoring((s) => s.snoozeDiagnosisEvent);

  const [coveragePct, setCoveragePct] = useState(String(current.coverageThresholdPct));
  const [monthlyAlarmPct, setMonthlyAlarmPct] = useState(String(current.weatherAdjustedAlarmPct));
  const [consecutivePeriods, setConsecutivePeriods] = useState(String(current.consecutivePeriodsForPersistentAlert));
  const [dailyAlarmPct, setDailyAlarmPct] = useState(String(current.dailyIntervalAlarmPct));
  const [savedNotice, setSavedNotice] = useState<string | null>(null);

  // Snooze-with-reason state
  const [selectedDiagId, setSelectedDiagId] = useState(diagnosisEvents[0]?.id ?? '');
  const [snoozeReason, setSnoozeReason] = useState('');
  const [snoozeUntil, setSnoozeUntil] = useState('2027-08-31');
  const [snoozeError, setSnoozeError] = useState<string | null>(null);
  const [snoozeSuccess, setSnoozeSuccess] = useState<string | null>(null);

  const handleSaveThresholds = () => {
    const cov = Math.min(100, Math.max(50, Number(coveragePct) || 90));
    const monthly = Math.min(-1, Math.max(-50, Number(monthlyAlarmPct) || -10));
    const consec = Math.min(6, Math.max(1, Math.round(Number(consecutivePeriods) || 2)));
    const daily = Math.min(-5, Math.max(-60, Number(dailyAlarmPct) || -20));

    const updated = updateAlertSettings(
      projectId,
      {
        coverageThresholdPct: cov,
        weatherAdjustedAlarmPct: monthly,
        consecutivePeriodsForPersistentAlert: consec,
        dailyIntervalAlarmPct: daily,
      },
      `${role} user (demo)`,
    );
    setSavedNotice(`Saved threshold version v${updated.version} for ${projectId}; triggers recomputed.`);
  };

  const handleSnooze = () => {
    setSnoozeError(null);
    setSnoozeSuccess(null);
    if (!selectedDiagId) {
      setSnoozeError('Select a diagnosis event to snooze.');
      return;
    }
    if (!snoozeReason.trim()) {
      setSnoozeError('Snoozing an alert requires a documented reason.');
      return;
    }
    const ok = snoozeDiagnosisEvent(selectedDiagId, snoozeReason.trim(), snoozeUntil || undefined);
    if (ok) {
      setSnoozeSuccess(`Snoozed ${selectedDiagId} until ${snoozeUntil || 'next review'} with audit reason.`);
      setSnoozeReason('');
    }
  };

  return (
    <Dialog
      open={open}
      onClose={onClose}
      size="lg"
      title="Monitoring Alert Thresholds & Snooze Controls"
      description="Thresholds are versioned per project. Changes re-evaluate trigger states without changing the locked baseline."
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            Close
          </Button>
          <Button variant="primary" icon={<SlidersHorizontal size={14} />} onClick={handleSaveThresholds}>
            Save new threshold version
          </Button>
        </>
      }
    >
      <div className="space-y-5 text-sm">
        {/* Disclosures */}
        <div className="rounded-lg border border-border bg-surface-sunken p-3 text-xs text-muted">
          <div className="flex flex-wrap items-center gap-2">
            <Badge tone="info">Active version: v{current.version}</Badge>
            <Badge tone="sim">{current.thresholdOrigin}</Badge>
          </div>
          <p className="mt-1.5">
            <strong>Short weather rule:</strong> {current.shortWeatherEventAction}
          </p>
          <p className="mt-0.5">
            <strong>Model update rule:</strong> {current.modelUpdate}
          </p>
        </div>

        {savedNotice && (
          <div className="flex items-center gap-2 rounded-lg border border-[#bbf0cc] bg-success-soft px-3 py-2 text-xs text-success" role="status">
            <CheckCircle2 size={14} />
            <span>{savedNotice}</span>
          </div>
        )}

        {/* Threshold inputs */}
        <div className="grid gap-3 sm:grid-cols-2">
          <div>
            <label htmlFor="set-cov" className="block text-xs font-semibold text-ink">
              Minimum data coverage gate (%)
            </label>
            <input
              id="set-cov"
              type="number"
              min={50}
              max={100}
              value={coveragePct}
              onChange={(e) => setCoveragePct(e.target.value)}
              className="mt-1 w-full rounded-lg border border-border-strong bg-surface px-3 py-1.5 text-sm text-ink"
            />
            <p className="mt-0.5 text-[11px] text-muted">Below this %, deviation is withheld as N/A (default 90%).</p>
          </div>
          <div>
            <label htmlFor="set-monthly" className="block text-xs font-semibold text-ink">
              Weather-adjusted monthly residual band (%)
            </label>
            <input
              id="set-monthly"
              type="number"
              min={-50}
              max={-1}
              value={monthlyAlarmPct}
              onChange={(e) => setMonthlyAlarmPct(e.target.value)}
              className="mt-1 w-full rounded-lg border border-border-strong bg-surface px-3 py-1.5 text-sm text-ink"
            />
            <p className="mt-0.5 text-[11px] text-muted">Negative threshold for monthly residual breach (default -10%).</p>
          </div>
          <div>
            <label htmlFor="set-consec" className="block text-xs font-semibold text-ink">
              Consecutive periods for persistent alert
            </label>
            <input
              id="set-consec"
              type="number"
              min={1}
              max={6}
              value={consecutivePeriods}
              onChange={(e) => setConsecutivePeriods(e.target.value)}
              className="mt-1 w-full rounded-lg border border-border-strong bg-surface px-3 py-1.5 text-sm text-ink"
            />
            <p className="mt-0.5 text-[11px] text-muted">Default 2 consecutive monthly periods before escalating.</p>
          </div>
          <div>
            <label htmlFor="set-daily" className="block text-xs font-semibold text-ink">
              Daily / interval residual alarm (%)
            </label>
            <input
              id="set-daily"
              type="number"
              min={-60}
              max={-5}
              value={dailyAlarmPct}
              onChange={(e) => setDailyAlarmPct(e.target.value)}
              className="mt-1 w-full rounded-lg border border-border-strong bg-surface px-3 py-1.5 text-sm text-ink"
            />
            <p className="mt-0.5 text-[11px] text-muted">Applied only to daily or interval-cadence imports (default -20%).</p>
          </div>
        </div>

        {/* Snooze-with-reason section */}
        <div className="rounded-xl border border-border p-3.5">
          <h4 className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-muted">
            <BellOff size={13} />
            Snooze Diagnosis Alert with Reason
          </h4>
          <div className="mt-2.5 grid gap-3 sm:grid-cols-2">
            <div>
              <label htmlFor="snooze-event" className="block text-xs font-semibold text-ink">
                Diagnosis event
              </label>
              <select
                id="snooze-event"
                value={selectedDiagId}
                onChange={(e) => setSelectedDiagId(e.target.value)}
                className="mt-1 w-full rounded-lg border border-border-strong bg-surface px-2.5 py-1.5 text-xs text-ink"
              >
                {diagnosisEvents.map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.id} ({d.periodLabel}) — {humanize(d.status)}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label htmlFor="snooze-until" className="block text-xs font-semibold text-ink">
                Snooze until
              </label>
              <input
                id="snooze-until"
                type="date"
                value={snoozeUntil}
                onChange={(e) => setSnoozeUntil(e.target.value)}
                className="mt-1 w-full rounded-lg border border-border-strong bg-surface px-2.5 py-1.5 text-xs text-ink"
              />
            </div>
          </div>
          <div className="mt-2.5">
            <label htmlFor="snooze-reason" className="block text-xs font-semibold text-ink">
              Snooze reason (required)
            </label>
            <div className="mt-1 flex gap-2">
              <input
                id="snooze-reason"
                type="text"
                value={snoozeReason}
                onChange={(e) => setSnoozeReason(e.target.value)}
                placeholder="e.g. Scheduled inverter technician visit booked for 2027-07-20"
                className="flex-1 rounded-lg border border-border-strong bg-surface px-2.5 py-1.5 text-xs text-ink"
              />
              <Button size="sm" variant="secondary" icon={<BellOff size={13} />} onClick={handleSnooze}>
                Snooze
              </Button>
            </div>
            {snoozeError && <p className="mt-1 text-xs text-danger">{snoozeError}</p>}
            {snoozeSuccess && <p className="mt-1 text-xs text-success">{snoozeSuccess}</p>}
          </div>
        </div>

        {/* Version History */}
        <div>
          <h4 className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-muted">
            <History size={13} />
            Threshold Version History ({history.length})
          </h4>
          <div className="mt-2 overflow-x-auto rounded-lg border border-border">
            <table className="w-full border-collapse text-left text-xs">
              <thead>
                <tr className="border-b border-border bg-surface-sunken text-muted">
                  <th className="px-2.5 py-1.5 font-medium">Ver</th>
                  <th className="px-2.5 py-1.5 font-medium">Coverage</th>
                  <th className="px-2.5 py-1.5 font-medium">Monthly band</th>
                  <th className="px-2.5 py-1.5 font-medium">Periods</th>
                  <th className="px-2.5 py-1.5 font-medium">Updated by</th>
                </tr>
              </thead>
              <tbody>
                {history
                  .slice()
                  .reverse()
                  .map((h) => (
                    <tr key={h.version} className="border-b border-border/60 last:border-b-0">
                      <td className="px-2.5 py-1.5 font-medium text-ink">v{h.version}</td>
                      <td className="px-2.5 py-1.5 tabular-nums">{h.coverageThresholdPct}%</td>
                      <td className="px-2.5 py-1.5 tabular-nums">{h.weatherAdjustedAlarmPct}%</td>
                      <td className="px-2.5 py-1.5 tabular-nums">{h.consecutivePeriodsForPersistentAlert}</td>
                      <td className="px-2.5 py-1.5 text-muted">
                        {h.updatedBy ?? 'System'} · {h.updatedAt.slice(0, 10)}
                      </td>
                    </tr>
                  ))}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </Dialog>
  );
}
