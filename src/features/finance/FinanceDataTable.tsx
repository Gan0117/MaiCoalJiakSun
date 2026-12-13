import { InfoTip } from '@/components/ui/InfoTip';
import { Download } from 'lucide-react';
import type { FinanceResult } from '@/domain/finance/calculations';
import { Button } from '@/components/ui/Button';
import { useFormat } from '@/i18n';
import { downloadFinanceCsv, financeRecords } from './financeData';

export function FinanceDataTable({
  projectId,
  scenarioId,
  revision,
  finance,
}: {
  projectId: string;
  scenarioId: string;
  revision: number;
  finance: FinanceResult;
}) {
  const f = useFormat();
  const rows = financeRecords(finance);

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="flex items-center gap-1 text-xs text-muted">
          Year 0–{rows.length - 1}
          <InfoTip size={12}>Grouped by Energy, Revenue &amp; Costs, and Cashflow. Year 0 shows initial equity outlay; operational cells are not applicable.</InfoTip>
        </p>
        <Button
          size="sm"
          variant="secondary"
          icon={<Download size={14} />}
          onClick={() => downloadFinanceCsv(projectId, scenarioId, revision, finance)}
        >
          Export CSV
        </Button>
      </div>

      <div
        tabIndex={0}
        aria-label="Year 0 to 25 financial projection table"
        className="max-h-[460px] overflow-auto rounded-lg border border-border bg-surface focus:outline-none focus:ring-2 focus:ring-accent"
      >
        <table className="w-full border-collapse text-right text-xs">
          <thead className="sticky top-0 z-10 bg-surface-sunken text-[11px] text-muted">
            <tr className="border-b border-border">
              <th rowSpan={2} className="sticky left-0 z-20 bg-surface-sunken px-3 py-2 text-left font-semibold text-ink">
                Year
              </th>
              <th colSpan={4} className="border-l border-border px-2 py-1 text-center font-semibold text-ink">
                Energy (kWh)
              </th>
              <th colSpan={6} className="border-l border-border px-2 py-1 text-center font-semibold text-ink">
                Revenue &amp; Costs (RM)
              </th>
              <th colSpan={3} className="border-l border-border px-2 py-1 text-center font-semibold text-ink">
                Cashflow (RM)
              </th>
            </tr>
            <tr className="border-b border-border">
              <th className="border-l border-border px-2.5 py-1.5 font-medium">Delivered</th>
              <th className="px-2.5 py-1.5 font-medium">Self-use</th>
              <th className="px-2.5 py-1.5 font-medium">Export</th>
              <th className="px-2.5 py-1.5 font-medium">Grid import</th>
              <th className="border-l border-border px-2.5 py-1.5 font-medium">Avoided bill</th>
              <th className="px-2.5 py-1.5 font-medium">Export credit</th>
              <th className="px-2.5 py-1.5 font-medium">O&amp;M</th>
              <th className="px-2.5 py-1.5 font-medium">Debt service</th>
              <th className="px-2.5 py-1.5 font-medium">PPA / GET</th>
              <th className="px-2.5 py-1.5 font-medium">Replacement</th>
              <th className="border-l border-border px-2.5 py-1.5 font-medium">Initial equity</th>
              <th className="px-2.5 py-1.5 font-medium">Annual</th>
              <th className="px-2.5 py-1.5 font-medium">Cumulative</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-border tabular-nums">
            {rows.map((row) => (
              <tr key={row.year} className="hover:bg-surface-sunken/70">
                <td className="sticky left-0 bg-surface px-3 py-2 text-left font-sans font-semibold text-ink">
                  {row.year === 0 ? 'Year 0' : `Year ${row.year}`}
                </td>
                <td className="border-l border-border px-2.5 py-2">{row.year === 0 ? '—' : f.number(row.deliveredGenerationKwh)}</td>
                <td className="px-2.5 py-2">{row.year === 0 ? '—' : f.number(row.selfUseKwh)}</td>
                <td className="px-2.5 py-2">{row.year === 0 ? '—' : f.number(row.exportKwh)}</td>
                <td className="px-2.5 py-2">{row.year === 0 ? '—' : f.number(row.gridImportKwh)}</td>
                <td className="border-l border-border px-2.5 py-2">{row.year === 0 ? '—' : f.rm(row.avoidedRm, 0)}</td>
                <td className="px-2.5 py-2">{row.year === 0 ? '—' : f.rm(row.exportCreditRm, 0)}</td>
                <td className="px-2.5 py-2">{row.year === 0 ? '—' : f.rm(row.omRm, 0)}</td>
                <td className="px-2.5 py-2">{row.year === 0 ? '—' : f.rm(row.debtServiceRm, 0)}</td>
                <td className="px-2.5 py-2">
                  {row.year === 0 ? '—' : f.rm((row.ppaPaymentRm ?? 0) + (row.procurementPremiumRm ?? 0), 0)}
                </td>
                <td className="px-2.5 py-2">{row.year === 0 ? '—' : f.rm(row.replacementRm, 0)}</td>
                <td className="border-l border-border px-2.5 py-2">
                  {row.year === 0 ? (row.initialEquityRm === null ? 'Unknown' : f.rm(row.initialEquityRm, 0)) : '—'}
                </td>
                <td className="px-2.5 py-2">{f.rm(row.annualCashflowRm, 0)}</td>
                <td className="px-2.5 py-2 font-semibold text-ink">{f.rm(row.cumulativeRm, 0)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
