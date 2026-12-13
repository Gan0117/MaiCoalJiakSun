import { RotateCcw } from 'lucide-react';
import type { FinanceInput, FinancingModel } from '@/domain/finance/calculations';
import { Button } from '@/components/ui/Button';
import { Card, CardBody, CardHeader } from '@/components/ui/Card';
import { SelectInput, TextInput } from '@/components/ui/Field';
import { useT } from '@/i18n';

const num = (raw: string, fallback: number): number => {
  if (raw.trim() === '') return fallback;
  const parsed = Number(raw);
  return Number.isFinite(parsed) ? parsed : fallback;
};

export function FinanceInputsPanel({
  input,
  edited,
  readOnly = false,
  onPatch,
  onReset,
}: {
  input: FinanceInput;
  edited: boolean;
  readOnly?: boolean;
  onPatch: (mutator: (next: FinanceInput) => void) => void;
  onReset: () => void;
}) {
  const t = useT();

  return (
    <Card>
      <CardHeader
        title={t('p02.financialSimulator')}
        subtitle="Changes save to the shared scenario draft and re-evaluate energy, finance, policy, and blockers together."
        action={
          edited && !readOnly ? (
            <Button size="sm" variant="secondary" icon={<RotateCcw size={13} />} onClick={onReset}>
              {t('p02.resetInputs')}
            </Button>
          ) : undefined
        }
      />
      <CardBody className="space-y-4">
        <fieldset disabled={readOnly} className="space-y-4 disabled:opacity-75">
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <SelectInput
            label="Financing model"
            value={input.financingModel}
            onChange={(e) => onPatch((next) => { next.financingModel = e.target.value as FinancingModel; })}
            options={[
              { value: 'CASH', label: 'Direct cash purchase' },
              { value: 'LOAN', label: 'Green / bank loan' },
              { value: 'PPA', label: 'Power Purchase Agreement (PPA)' },
              { value: 'PROCUREMENT', label: 'Green procurement (GET)' },
              { value: 'MIXED', label: 'Mixed / hybrid' },
            ]}
          />
          <SelectInput
            label="Export arrangement"
            value={input.energy.exportArrangement}
            onChange={(e) =>
              onPatch((next) => {
                next.energy.exportArrangement = e.target.value as FinanceInput['energy']['exportArrangement'];
              })
            }
            options={[
              { value: 'ATAP', label: 'Solar ATAP (export rules apply)' },
              { value: 'SELCO', label: 'SELCO (zero export credit)' },
              { value: 'NO_EXPORT', label: 'No export / curtailment' },
            ]}
          />
        </div>

        <div className="grid grid-cols-1 gap-3 border-t border-border pt-3 sm:grid-cols-2">
          <TextInput
            label={t('p02.capacity')}
            type="number"
            min={0}
            step={5}
            value={input.energy.generation.capacityKwp ?? ''}
            onChange={(e) => onPatch((next) => { next.energy.generation.capacityKwp = num(e.target.value, next.energy.generation.capacityKwp ?? 0); })}
          />
          <TextInput
            label={t('p02.demand')}
            type="number"
            min={0}
            step={10000}
            value={input.energy.annualDemandKwh ?? ''}
            onChange={(e) => {
              const value = num(e.target.value, nextVal(input.energy.annualDemandKwh));
              onPatch((next) => {
                const old = next.energy.annualDemandKwh;
                next.energy.annualDemandKwh = value;
                if (old && old > 0 && next.energy.monthlyDemandKwh) {
                  next.energy.monthlyDemandKwh = next.energy.monthlyDemandKwh.map((m) => (m * value) / old);
                }
              });
            }}
          />
          <TextInput
            label={t('p02.cash')}
            type="number"
            min={0}
            step={10000}
            value={input.financingCashRm ?? ''}
            onChange={(e) => onPatch((next) => { next.financingCashRm = num(e.target.value, next.financingCashRm ?? 0); })}
          />
          <TextInput
            label={t('p02.reserve')}
            type="number"
            min={0}
            step={10000}
            value={input.operatingReserveRm ?? ''}
            onChange={(e) => onPatch((next) => { next.operatingReserveRm = num(e.target.value, next.operatingReserveRm ?? 0); })}
          />
          <TextInput
            label={t('p02.budget')}
            type="number"
            min={0}
            step={10000}
            value={input.approvedEquityBudgetRm ?? ''}
            onChange={(e) => onPatch((next) => { next.approvedEquityBudgetRm = num(e.target.value, next.approvedEquityBudgetRm ?? 0); })}
          />
          <TextInput
            label={t('p02.capex')}
            type="number"
            min={0}
            step={100}
            value={input.assumptions.capexRmPerKwp}
            onChange={(e) => onPatch((next) => { next.assumptions.capexRmPerKwp = num(e.target.value, next.assumptions.capexRmPerKwp); })}
          />
        </div>

        <div className="grid grid-cols-1 gap-3 border-t border-border pt-3 sm:grid-cols-2">
          <TextInput
            label={t('p02.fraction')}
            type="number"
            min={0}
            max={100}
            step={5}
            value={Math.round(input.assumptions.loanFraction * 100)}
            onChange={(e) => onPatch((next) => { next.assumptions.loanFraction = Math.min(1, Math.max(0, num(e.target.value, 80) / 100)); })}
          />
          <TextInput
            label={t('p02.interest')}
            type="number"
            min={0}
            max={30}
            step={0.25}
            value={(input.assumptions.loanAnnualRate * 100).toFixed(2)}
            onChange={(e) => onPatch((next) => { next.assumptions.loanAnnualRate = Math.max(0, num(e.target.value, 5) / 100); })}
          />
          <TextInput
            label={t('p02.tenure')}
            type="number"
            min={12}
            max={240}
            step={12}
            value={input.assumptions.loanMonths}
            onChange={(e) => onPatch((next) => { next.assumptions.loanMonths = Math.max(1, Math.round(num(e.target.value, 120))); })}
          />
          <TextInput
            label={t('p02.tariff')}
            type="number"
            min={0}
            step={0.01}
            value={input.assumptions.avoidableRateRmPerKwh ?? ''}
            onChange={(e) => onPatch((next) => { next.assumptions.avoidableRateRmPerKwh = num(e.target.value, next.assumptions.avoidableRateRmPerKwh ?? 0.45); })}
          />
        </div>

        <label className="flex cursor-pointer items-start gap-2.5 rounded-lg border border-border bg-surface-sunken p-3 text-xs">
          <input
            type="checkbox"
            checked={input.includeHypotheticalCredits}
            onChange={(e) => onPatch((next) => { next.includeHypotheticalCredits = e.target.checked; })}
            className="mt-0.5 h-4 w-4 accent-[var(--color-accent)]"
          />
          <span>
            <strong className="text-ink">Include hypothetical export credit sensitivity</strong>
            <span className="mt-0.5 block text-muted">
              Separate sensitivity toggle. Base case excludes unverified export credits; SELCO always receives RM0 export credit.
            </span>
          </span>
        </label>
        </fieldset>
      </CardBody>
    </Card>
  );
}

function nextVal(v: number | null): number {
  return v ?? 0;
}
