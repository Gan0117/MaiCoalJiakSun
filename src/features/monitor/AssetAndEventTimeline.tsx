/**
 * Asset Health, Safety-Alarm Simulation, Contract/ATAP Expiry Timeline &
 * Unified Lifecycle Event Feed (§6.10, FR-086).
 */
import { useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Activity,
  AlertOctagon,
  CalendarClock,
  Check,
  Cpu,
  Gauge,
  ShieldAlert,
  Sun,
  Wrench,
} from 'lucide-react';
import { useP04Monitoring, type LifecycleEventKind } from '@/stores/p04Monitoring';
import { useSession } from '@/stores/session';
import { canMutateProject } from '@/features/auth/permissions';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';

export interface AssetAndEventTimelineProps {
  projectId: string;
  commissioningNote?: string;
}

const EVENT_KIND_LABEL: Record<LifecycleEventKind, string> = {
  POLICY_UPDATE: 'Policy update',
  CONTRACT_EXPIRY: 'Contract horizon',
  ATAP_EXPIRY: 'ATAP expiry',
  OUTAGE: 'Outage / derating',
  STALE_DATA: 'Stale / incomplete data',
  ANOMALY: 'Performance anomaly',
  EXPANSION_REQUEST: 'Expansion review',
};

export function AssetAndEventTimeline({ projectId, commissioningNote }: AssetAndEventTimelineProps) {
  const assetHealth = useP04Monitoring((s) => s.assetHealth);
  const lifecycleEvents = useP04Monitoring((s) => s.lifecycleEvents);
  const recordSafetyAlarm = useP04Monitoring((s) => s.recordSafetyAlarm);
  const acknowledgeLifecycleEvent = useP04Monitoring((s) => s.acknowledgeLifecycleEvent);
  const role = useSession((s) => s.role);
  const canMutate = canMutateProject(role);
  const [alarmSimulated, setAlarmSimulated] = useState(false);

  const isCanonical = projectId === 'PROJ-C';
  const visibleAssets = isCanonical ? assetHealth : [];
  const visibleEvents = isCanonical ? lifecycleEvents : [];

  const handleSimulateSafetyAlarm = () => {
    recordSafetyAlarm('OBS-FAULT-2', {
      code: 'INV-ISO-FAULT-01',
      severity: 'SEVERE',
      message:
        'Simulated DC insulation resistance fault on String 2. Single severe safety/asset alarm triggers immediate inspection rather than waiting for 2 consecutive monthly residuals.',
      observedAt: new Date().toISOString(),
    });
    setAlarmSimulated(true);
  };

  if (!isCanonical) {
    return (
      <div className="rounded-xl border border-border bg-surface p-5 space-y-2 text-xs">
        <div className="flex items-center gap-2">
          <Badge tone="sim">SIMULATED_INSTALLED</Badge>
          <h3 className="text-sm font-semibold text-ink">{projectId} Commissioned Assets</h3>
        </div>
        <p className="text-muted">
          {commissioningNote || 'Unlocked from Adoption commissioning proof. Import monthly bills or inverter CSV records to build operational history.'}
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Asset Health & Single Severe Safety-Alarm Simulation */}
      <div className="rounded-xl border border-border bg-surface p-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h3 className="flex items-center gap-2 text-sm font-semibold text-ink">
              <Wrench size={15} className="text-accent-strong" />
              Installed Asset Health &amp; Safety Alarm Trigger (Demo)
            </h3>
            <p className="mt-0.5 text-xs text-muted">
              Routine weather-adjusted residuals require 2 consecutive periods before escalating, whereas a single severe safety/asset alarm triggers immediate inspection.
            </p>
          </div>
          <Button
            size="sm"
            variant="danger"
            icon={<ShieldAlert size={14} />}
            disabled={!canMutate}
            onClick={handleSimulateSafetyAlarm}
          >
            {alarmSimulated ? 'Re-trigger severe safety alarm (demo)' : 'Simulate severe safety alarm'}
          </Button>
        </div>

        <div className="mt-4 grid gap-3 md:grid-cols-3">
          {visibleAssets.map((asset) => {
            const Icon = asset.kind === 'PV_ARRAY' ? Sun : asset.kind === 'INVERTER' ? Cpu : Gauge;
            const statusTone =
              asset.maintenanceStatus === 'ALARM_ACTIVE'
                ? 'danger'
                : asset.maintenanceStatus === 'INSPECTION_DUE'
                  ? 'warning'
                  : 'success';
            return (
              <div key={asset.id} className="rounded-lg border border-border bg-surface-sunken/60 p-3">
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <Icon size={15} className="text-accent-strong shrink-0" />
                    <div>
                      <p className="text-xs font-semibold text-ink">{asset.label}</p>
                      <p className="text-[11px] text-muted">{asset.ratedCapacityLabel}</p>
                    </div>
                  </div>
                  <Badge tone={statusTone}>{asset.maintenanceStatus.replace(/_/g, ' ')}</Badge>
                </div>
                <dl className="mt-2.5 grid grid-cols-2 gap-1 text-[11px]">
                  <div>
                    <dt className="text-muted">Commissioned</dt>
                    <dd className="font-medium text-ink">{asset.commissioningDate}</dd>
                  </div>
                  <div>
                    <dt className="text-muted">Last check</dt>
                    <dd className="font-medium text-ink">{asset.lastMaintenanceDate ?? 'Not recorded'}</dd>
                  </div>
                </dl>
                <p className="mt-2 text-[11px] text-muted">{asset.note}</p>
                {asset.activeAlarms.length > 0 && (
                  <div className="mt-2 rounded-md border border-[#f8c4c4] bg-danger-soft p-2 text-[11px] text-danger">
                    <div className="flex items-center gap-1 font-semibold">
                      <AlertOctagon size={12} />
                      {asset.activeAlarms[0].code} — IMMEDIATE SAFETY INSPECTION
                    </div>
                    <p className="mt-0.5 text-ink">{asset.activeAlarms[0].message}</p>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </div>

      {/* Contract & Solar ATAP Horizon Timeline */}
      <div className="rounded-xl border border-border bg-surface p-4">
        <h3 className="flex items-center gap-2 text-sm font-semibold text-ink">
          <CalendarClock size={15} className="text-accent-strong" />
          Contract, Loan &amp; Solar ATAP Horizon Timeline
        </h3>
        <div className="mt-3 grid gap-3 sm:grid-cols-3">
          <div className="rounded-lg border border-border p-3">
            <Badge tone="sim">2027-01-01</Badge>
            <p className="mt-1.5 text-xs font-semibold text-ink">Commissioning Baseline (SNAP-C-001)</p>
            <p className="mt-0.5 text-[11px] text-muted">
              200 kWp DC / 180 kWac installed baseline locked. 10-year illustrative commercial loan starts.
            </p>
          </div>
          <div className="rounded-lg border border-border p-3">
            <Badge tone="info">2036-12-31 (Year 10)</Badge>
            <p className="mt-1.5 text-xs font-semibold text-ink">Solar ATAP &amp; Loan Tenure Horizon</p>
            <p className="mt-0.5 text-[11px] text-muted">
              Modelled ATAP operating term ends; Years 11–25 assume compliant self-consumption only. Expansion does not automatically restart ATAP term.
            </p>
          </div>
          <div className="rounded-lg border border-border p-3">
            <Badge tone="warning">2039 (Year 13)</Badge>
            <p className="mt-1.5 text-xs font-semibold text-ink">Scheduled Inverter Replacement</p>
            <p className="mt-0.5 text-[11px] text-muted">
              Budgeted RM 60,000 replacement provision (RM 300/kWp) included in 25-year NPV model.
            </p>
          </div>
        </div>
      </div>

      {/* Unified Lifecycle Event Feed */}
      <div className="rounded-xl border border-border bg-surface p-4">
        <div className="flex items-center justify-between gap-2">
          <h3 className="flex items-center gap-2 text-sm font-semibold text-ink">
            <Activity size={15} className="text-accent-strong" />
            Unified Lifecycle Event Feed
          </h3>
          <Badge tone="neutral">{lifecycleEvents.length} events</Badge>
        </div>

        <ul className="mt-3 space-y-2">
          {visibleEvents.map((evt) => {
            const sevTone = evt.severity === 'CRITICAL' ? 'danger' : evt.severity === 'WARNING' ? 'warning' : 'info';
            const reviewTarget =
              evt.linkedEntityId && (evt.linkedEntityId.startsWith('DIAG-') || evt.linkedEntityId.startsWith('REV-'))
                ? `/app/projects/${projectId}/monitor/review/${evt.linkedEntityId}`
                : null;
            return (
              <li
                key={evt.id}
                className="flex flex-wrap items-start justify-between gap-3 rounded-lg border border-border p-3 text-xs"
              >
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <Badge tone={sevTone}>{evt.severity}</Badge>
                    <Badge tone="neutral">{EVENT_KIND_LABEL[evt.kind]}</Badge>
                    <span className="text-[11px] text-muted">{evt.occurredAt.slice(0, 10)}</span>
                    {evt.acknowledged && <Badge tone="success">Acknowledged</Badge>}
                  </div>
                  <p className="mt-1 font-semibold text-ink">{evt.title}</p>
                  <p className="mt-0.5 text-muted">{evt.detail}</p>
                </div>
                <div className="flex shrink-0 items-center gap-2">
                  {reviewTarget && (
                    <Link
                      to={reviewTarget}
                      className="rounded-md border border-border-strong bg-surface px-2.5 py-1 text-xs font-medium text-ink hover:bg-surface-sunken"
                    >
                      Open review
                    </Link>
                  )}
                  {!evt.acknowledged && (
                    <Button
                      size="sm"
                      variant="ghost"
                      icon={<Check size={13} />}
                      disabled={!canMutate}
                      onClick={() => acknowledgeLifecycleEvent(evt.id)}
                    >
                      Acknowledge
                    </Button>
                  )}
                </div>
              </li>
            );
          })}
        </ul>
      </div>
    </div>
  );
}
