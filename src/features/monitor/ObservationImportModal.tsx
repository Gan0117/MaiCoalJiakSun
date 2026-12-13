/**
 * Observation Import Modal (FR-081, §6.10):
 * Supports manual monthly entry, CSV/bill file upload with client-side validation
 * (duplicates, overlaps, negative/impossible values, missing intervals,
 * exclude-with-reason, explicit bill-only vs PV-generation distinction) and
 * one-click reload of canonical demo series.
 */
import { useState, type ChangeEvent } from 'react';
import { AlertTriangle, CheckCircle2, FileSpreadsheet, RotateCcw, Upload, XCircle } from 'lucide-react';
import type { ObservationImportRow, ObservationSource } from '@/contracts/p04';
import type { ExtendedObservationImportResult } from '@/domain/monitoring/calculations';
import { useP04Monitoring } from '@/stores/p04Monitoring';
import { Dialog } from '@/components/ui/Dialog';
import { Button } from '@/components/ui/Button';
import { Badge } from '@/components/ui/Badge';
import { Tabs } from '@/components/ui/Tabs';
import { SimulationBanner } from '@/components/evidence/SimulationBanner';

export interface ObservationImportModalProps {
  open: boolean;
  onClose: () => void;
  projectId?: string;
  siteId?: string;
}

type ImportTab = 'manual' | 'csv';

const SAMPLE_VALID_CSV = `periodStart,periodEnd,actualKwh,weatherAdjustedKwh,baselineKwh,gridImportKwh,demandKwh,billRm,coveragePct,unit,timezone,source,cadence
2027-07-01,2027-07-31,21800,22400,22400,78200,100000,35190,98,kWh,Asia/Kuala_Lumpur,INVERTER_EXPORT,MONTHLY
2027-08-01,2027-08-31,,23600,23600,79500,100000,35775,100,kWh,Asia/Kuala_Lumpur,UPLOADED_BILL,MONTHLY`;

const SAMPLE_ERROR_CSV = `periodStart,periodEnd,actualKwh,weatherAdjustedKwh,baselineKwh,gridImportKwh,demandKwh,billRm,coveragePct,unit,timezone,source,cadence
2027-03-01,2027-03-31,20000,20800,25000,,,34000,100,kWh,Asia/Kuala_Lumpur,METER_CSV,MONTHLY
2027-07-01,2027-07-31,-500,22400,22400,,,35000,95,kWh,Asia/Kuala_Lumpur,METER_CSV,MONTHLY
2027-08-01,2027-08-31,999999,23600,23600,,,35000,95,kWh,Asia/Kuala_Lumpur,INVERTER_EXPORT,MONTHLY
2027-10-01,2027-10-31,19800,22400,22400,,,35000,82,kWh,Asia/Kuala_Lumpur,INVERTER_EXPORT,MONTHLY`;

export function ObservationImportModal({ open, onClose, projectId, siteId }: ObservationImportModalProps) {
  const importObservations = useP04Monitoring((s) => s.importObservations);
  const importObservationsCsv = useP04Monitoring((s) => s.importObservationsCsv);
  const resetMonitoring = useP04Monitoring((s) => s.reset);

  const [tab, setTab] = useState<ImportTab>('manual');
  const [result, setResult] = useState<ExtendedObservationImportResult | null>(null);
  const [reloadedNotice, setReloadedNotice] = useState<string | null>(null);

  // Manual entry fields
  const [periodStart, setPeriodStart] = useState('2027-07-01');
  const [periodEnd, setPeriodEnd] = useState('2027-07-31');
  const [source, setSource] = useState<ObservationSource>('INVERTER_EXPORT');
  const [baselineKwh, setBaselineKwh] = useState('22400');
  const [weatherAdjustedKwh, setWeatherAdjustedKwh] = useState('22000');
  const [actualKwh, setActualKwh] = useState('21400');
  const [gridImportKwh, setGridImportKwh] = useState('78600');
  const [demandKwh, setDemandKwh] = useState('100000');
  const [billRm, setBillRm] = useState('35370');
  const [coveragePct, setCoveragePct] = useState('98');
  const [unit, setUnit] = useState('kWh');
  const [timezone, setTimezone] = useState('Asia/Kuala_Lumpur');
  const [excludeRow, setExcludeRow] = useState(false);
  const [exclusionReason, setExclusionReason] = useState('');

  // CSV entry fields
  const [csvText, setCsvText] = useState(SAMPLE_VALID_CSV);

  const isBillOnlySource = source === 'MANUAL_BILL' || source === 'UPLOADED_BILL';

  const parseOptNum = (v: string): number | null => {
    const trimmed = v.trim();
    if (!trimmed) return null;
    const n = Number(trimmed);
    return Number.isFinite(n) ? n : Number.NaN;
  };

  const handleManualSubmit = () => {
    setReloadedNotice(null);
    const row: ObservationImportRow = {
      periodStart: periodStart.trim(),
      periodEnd: periodEnd.trim(),
      baselineKwh: parseOptNum(baselineKwh),
      weatherAdjustedKwh: parseOptNum(weatherAdjustedKwh),
      actualKwh: isBillOnlySource ? null : parseOptNum(actualKwh),
      gridImportKwh: parseOptNum(gridImportKwh),
      demandKwh: parseOptNum(demandKwh),
      billRm: parseOptNum(billRm),
      coveragePct: Number(coveragePct),
      unit: unit.trim() || 'kWh',
      timezone: timezone.trim() || 'Asia/Kuala_Lumpur',
      source,
      cadence: 'MONTHLY',
    };
    const exclusions = excludeRow && exclusionReason.trim() ? { 0: exclusionReason.trim() } : undefined;
    const res = importObservations([row], { projectId, siteId, exclusions });
    setResult(res);
  };

  const handleCsvSubmit = () => {
    setReloadedNotice(null);
    const res = importObservationsCsv(csvText, projectId || siteId ? { projectId, siteId } : undefined);
    setResult(res);
  };

  const handleFileUpload = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        setCsvText(reader.result);
      }
    };
    reader.readAsText(file);
  };

  const handleReloadCanonical = () => {
    resetMonitoring();
    setResult(null);
    setReloadedNotice('Canonical demo observation series (OBS-RAIN, OBS-FAULT-1, OBS-FAULT-2, OBS-MISSING) reloaded.');
  };

  return (
    <Dialog
      open={open}
      onClose={onClose}
      size="lg"
      title="Import Monitoring Observations"
      description="Enter monthly readings or upload CSV/bill exports. Records stay in browser memory only (not persisted to localStorage) and are validated before acceptance."
      footer={
        <div className="flex w-full flex-wrap items-center justify-between gap-2">
          {(!siteId || siteId === 'SITE-C') ? (
            <Button variant="ghost" size="sm" icon={<RotateCcw size={14} />} onClick={handleReloadCanonical}>
              Reload canonical demo series
            </Button>
          ) : <span />}
          <div className="flex items-center gap-2">
            <Button variant="ghost" onClick={onClose}>
              Close
            </Button>
            {tab === 'manual' ? (
              <Button variant="primary" icon={<Upload size={14} />} onClick={handleManualSubmit}>
                Validate &amp; import row
              </Button>
            ) : (
              <Button variant="primary" icon={<FileSpreadsheet size={14} />} onClick={handleCsvSubmit}>
                Validate &amp; import CSV
              </Button>
            )}
          </div>
        </div>
      }
    >
      <div className="space-y-4 text-sm">
        <SimulationBanner kind="offline">
          <strong>Not live telemetry (FR-081 / FR-095):</strong> Manual entries and uploaded CSV/bill files are validated locally. Missing intervals are flagged and never silently interpolated.
        </SimulationBanner>

        {reloadedNotice && (
          <div className="flex items-center gap-2 rounded-lg border border-[#bbf0cc] bg-success-soft px-3 py-2 text-xs text-success" role="status">
            <CheckCircle2 size={14} />
            <span>{reloadedNotice}</span>
          </div>
        )}

        <Tabs
          value={tab}
          onChange={setTab}
          label="Import mode"
          tabs={[
            { value: 'manual', label: 'Manual monthly entry' },
            { value: 'csv', label: 'CSV / bill file upload' },
          ]}
        />

        {tab === 'manual' ? (
          <div className="space-y-3">
            <div className="grid gap-3 sm:grid-cols-3">
              <div>
                <label htmlFor="obs-start" className="block text-xs font-semibold text-ink">
                  Period start
                </label>
                <input
                  id="obs-start"
                  type="date"
                  value={periodStart}
                  onChange={(e) => setPeriodStart(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-border-strong bg-surface px-2.5 py-1.5 text-xs text-ink"
                />
              </div>
              <div>
                <label htmlFor="obs-end" className="block text-xs font-semibold text-ink">
                  Period end
                </label>
                <input
                  id="obs-end"
                  type="date"
                  value={periodEnd}
                  onChange={(e) => setPeriodEnd(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-border-strong bg-surface px-2.5 py-1.5 text-xs text-ink"
                />
              </div>
              <div>
                <label htmlFor="obs-source" className="block text-xs font-semibold text-ink">
                  Record source
                </label>
                <select
                  id="obs-source"
                  value={source}
                  onChange={(e) => setSource(e.target.value as ObservationSource)}
                  className="mt-1 w-full rounded-lg border border-border-strong bg-surface px-2.5 py-1.5 text-xs text-ink"
                >
                  <option value="INVERTER_EXPORT">Inverter PV generation export</option>
                  <option value="METER_CSV">Generation meter CSV</option>
                  <option value="MANUAL_BILL">Manual utility bill (grid import only)</option>
                  <option value="UPLOADED_BILL">Uploaded utility bill (grid import only)</option>
                </select>
              </div>
            </div>

            {isBillOnlySource && (
              <div className="rounded-lg border border-warning/40 bg-warning-soft px-3 py-2 text-xs text-ink">
                <strong className="text-warning">Bill-only vs PV generation distinction:</strong> Utility bills record grid import and RM charges only. They cannot prove PV generation without separate generation meter readings, so PV deviation will remain <strong>N/A</strong>.
              </div>
            )}

            <div className="grid gap-3 sm:grid-cols-3">
              <div>
                <label htmlFor="obs-baseline" className="block text-xs font-semibold text-ink">
                  Original baseline (kWh)
                </label>
                <input
                  id="obs-baseline"
                  type="number"
                  value={baselineKwh}
                  onChange={(e) => setBaselineKwh(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-border-strong bg-surface px-2.5 py-1.5 text-xs text-ink"
                />
              </div>
              <div>
                <label htmlFor="obs-adjusted" className="block text-xs font-semibold text-ink">
                  Weather-adjusted (kWh)
                </label>
                <input
                  id="obs-adjusted"
                  type="number"
                  value={weatherAdjustedKwh}
                  onChange={(e) => setWeatherAdjustedKwh(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-border-strong bg-surface px-2.5 py-1.5 text-xs text-ink"
                />
              </div>
              <div>
                <label htmlFor="obs-actual" className="block text-xs font-semibold text-ink">
                  Actual PV generation (kWh)
                </label>
                <input
                  id="obs-actual"
                  type="number"
                  disabled={isBillOnlySource}
                  value={isBillOnlySource ? '' : actualKwh}
                  placeholder={isBillOnlySource ? 'Not available from bill alone' : 'e.g. 21400'}
                  onChange={(e) => setActualKwh(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-border-strong bg-surface px-2.5 py-1.5 text-xs text-ink disabled:bg-surface-sunken disabled:text-muted"
                />
              </div>
            </div>

            <div className="grid gap-3 sm:grid-cols-3">
              <div>
                <label htmlFor="obs-import" className="block text-xs font-semibold text-ink">
                  Grid import (kWh)
                </label>
                <input
                  id="obs-import"
                  type="number"
                  value={gridImportKwh}
                  onChange={(e) => setGridImportKwh(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-border-strong bg-surface px-2.5 py-1.5 text-xs text-ink"
                />
              </div>
              <div>
                <label htmlFor="obs-demand" className="block text-xs font-semibold text-ink">
                  Total demand (kWh)
                </label>
                <input
                  id="obs-demand"
                  type="number"
                  value={demandKwh}
                  onChange={(e) => setDemandKwh(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-border-strong bg-surface px-2.5 py-1.5 text-xs text-ink"
                />
              </div>
              <div>
                <label htmlFor="obs-bill" className="block text-xs font-semibold text-ink">
                  Electricity bill (RM)
                </label>
                <input
                  id="obs-bill"
                  type="number"
                  value={billRm}
                  onChange={(e) => setBillRm(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-border-strong bg-surface px-2.5 py-1.5 text-xs text-ink"
                />
              </div>
            </div>

            <div className="grid gap-3 sm:grid-cols-3">
              <div>
                <label htmlFor="obs-cov" className="block text-xs font-semibold text-ink">
                  Data coverage (%)
                </label>
                <input
                  id="obs-cov"
                  type="number"
                  min={0}
                  max={100}
                  value={coveragePct}
                  onChange={(e) => setCoveragePct(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-border-strong bg-surface px-2.5 py-1.5 text-xs text-ink"
                />
              </div>
              <div>
                <label htmlFor="obs-unit" className="block text-xs font-semibold text-ink">
                  Energy unit
                </label>
                <input
                  id="obs-unit"
                  type="text"
                  value={unit}
                  onChange={(e) => setUnit(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-border-strong bg-surface px-2.5 py-1.5 text-xs text-ink"
                />
              </div>
              <div>
                <label htmlFor="obs-tz" className="block text-xs font-semibold text-ink">
                  Timezone
                </label>
                <input
                  id="obs-tz"
                  type="text"
                  value={timezone}
                  onChange={(e) => setTimezone(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-border-strong bg-surface px-2.5 py-1.5 text-xs text-ink"
                />
              </div>
            </div>

            <div className="rounded-lg border border-border p-3">
              <label className="flex cursor-pointer items-center gap-2 text-xs font-medium text-ink">
                <input
                  type="checkbox"
                  checked={excludeRow}
                  onChange={(e) => setExcludeRow(e.target.checked)}
                />
                <span>Import as excluded observation (with documented reason)</span>
              </label>
              {excludeRow && (
                <input
                  type="text"
                  value={exclusionReason}
                  onChange={(e) => setExclusionReason(e.target.value)}
                  placeholder="Reason for excluding this period (e.g. planned plant shutdown or meter swap)..."
                  className="mt-2 w-full rounded-lg border border-border-strong bg-surface px-2.5 py-1.5 text-xs text-ink"
                />
              )}
            </div>
          </div>
        ) : (
          <div className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <label className="inline-flex cursor-pointer items-center gap-2 rounded-lg border border-border-strong bg-surface px-3 py-1.5 text-xs font-medium text-ink hover:bg-surface-sunken">
                <Upload size={14} />
                <span>Choose CSV / bill text file</span>
                <input type="file" accept=".csv,.txt" onChange={handleFileUpload} className="sr-only" />
              </label>
              <div className="flex flex-wrap gap-1.5">
                <Button size="sm" variant="secondary" onClick={() => setCsvText(SAMPLE_VALID_CSV)}>
                  Load valid sample
                </Button>
                <Button size="sm" variant="secondary" onClick={() => setCsvText(SAMPLE_ERROR_CSV)}>
                  Load validation-error sample
                </Button>
              </div>
            </div>

            <div>
              <label htmlFor="obs-csv-text" className="block text-xs font-semibold text-ink">
                CSV rows (headers: periodStart, periodEnd, actualKwh, weatherAdjustedKwh, baselineKwh, gridImportKwh, demandKwh, billRm, coveragePct, unit, timezone, source, cadence)
              </label>
              <textarea
                id="obs-csv-text"
                rows={7}
                value={csvText}
                onChange={(e) => setCsvText(e.target.value)}
                className="mt-1 w-full rounded-lg border border-border-strong bg-surface p-2.5 font-mono text-[11px] text-ink"
              />
            </div>
          </div>
        )}

        {/* Validation feedback */}
        {result && (
          <div className="space-y-2 rounded-xl border border-border bg-surface-sunken p-3 text-xs">
            <div className="flex flex-wrap items-center gap-2">
              <span className="font-semibold text-ink">Validation summary:</span>
              <Badge tone="success" icon={<CheckCircle2 size={11} />}>
                {result.accepted.length} accepted
              </Badge>
              <Badge tone={result.rejected.length > 0 ? 'danger' : 'neutral'} icon={<XCircle size={11} />}>
                {result.rejected.length} rejected
              </Badge>
              <Badge tone={result.issues.length > 0 ? 'warning' : 'neutral'} icon={<AlertTriangle size={11} />}>
                {result.issues.length} issue(s)
              </Badge>
              {result.missingIntervalGaps.length > 0 && (
                <Badge tone="warning">{result.missingIntervalGaps.length} missing gap(s) — not interpolated</Badge>
              )}
            </div>

            {result.issues.length > 0 && (
              <ul className="space-y-1">
                {result.issues.map((issue, idx) => (
                  <li
                    key={`${issue.code}-${idx}`}
                    className="flex items-start gap-2 rounded-md border border-border bg-surface px-2.5 py-1.5"
                  >
                    <Badge tone={issue.severity === 'ERROR' ? 'danger' : 'warning'}>{issue.code}</Badge>
                    <span className="text-ink">
                      <span className="font-medium text-muted">[{issue.period}] </span>
                      {issue.message}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </div>
        )}
      </div>
    </Dialog>
  );
}
