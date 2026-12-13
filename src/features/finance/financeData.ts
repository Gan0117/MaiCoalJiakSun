import type { FinanceResult, FinanceYear } from '@/domain/finance/calculations';

export type FinanceDataRow = Omit<FinanceYear, 'procurementPremiumRm' | 'conditionalProcurementKwh'> & {
  procurementPremiumRm: number | null;
  conditionalProcurementKwh: number | null;
  initialEquityRm: number | null;
  annualCashflowRm: number | null;
};

/** Year 0–25 projection rows derived strictly from the evaluated FinanceResult. */
export function financeRecords(finance: FinanceResult): FinanceDataRow[] {
  const yearZeroCashflow = finance.annualCashflows[0] ?? null;
  return [
    {
      year: 0,
      initialEquityRm: finance.upfrontRm,
      annualCashflowRm: yearZeroCashflow,
      netBenefitRm: yearZeroCashflow,
      cumulativeRm: yearZeroCashflow,
      potentialGenerationKwh: null,
      deliveredGenerationKwh: null,
      selfUseKwh: null,
      exportKwh: null,
      curtailmentKwh: null,
      gridImportKwh: null,
      avoidedRm: null,
      exportCreditRm: null,
      baselineBillRm: null,
      modelBillRm: null,
      omRm: null,
      debtServiceRm: null,
      ppaPaymentRm: null,
      procurementPremiumRm: null,
      replacementRm: null,
      totalSiteCostRm: null,
      conditionalProcurementKwh: null,
    },
    ...finance.timeline.map((row) => ({
      ...row,
      initialEquityRm: null,
      annualCashflowRm: finance.annualCashflows[row.year] ?? null,
    })),
  ];
}

export const csvColumns: [keyof FinanceDataRow, string][] = [
  ['year', 'Year'],
  ['initialEquityRm', 'Initial equity (RM)'],
  ['potentialGenerationKwh', 'Potential solar (kWh)'],
  ['deliveredGenerationKwh', 'Delivered solar (kWh)'],
  ['selfUseKwh', 'Self consumption (kWh)'],
  ['exportKwh', 'Export (kWh)'],
  ['curtailmentKwh', 'Curtailment (kWh)'],
  ['gridImportKwh', 'Grid electricity (kWh)'],
  ['avoidedRm', 'Avoided electricity expenditure (RM)'],
  ['exportCreditRm', 'Export credit (RM)'],
  ['baselineBillRm', 'Baseline electricity bill (RM)'],
  ['modelBillRm', 'Model electricity bill (RM)'],
  ['omRm', 'Operations and maintenance (RM)'],
  ['debtServiceRm', 'Loan payments (RM)'],
  ['ppaPaymentRm', 'PPA payments (RM)'],
  ['procurementPremiumRm', 'Procurement premium (RM)'],
  ['replacementRm', 'Replacement (RM)'],
  ['annualCashflowRm', 'Annual cashflow (RM)'],
  ['cumulativeRm', 'Cumulative cashflow (RM)'],
  ['totalSiteCostRm', 'Total site cost (RM)'],
  ['conditionalProcurementKwh', 'Conditional procurement (kWh)'],
];

export function financeCsv(finance: FinanceResult): string {
  return (
    [
      csvColumns.map(([, label]) => label).join(','),
      ...financeRecords(finance).map((row) => csvColumns.map(([key]) => row[key] ?? '').join(',')),
    ].join('\r\n') + '\r\n'
  );
}

export function downloadFinanceCsv(projectId: string, scenarioId: string, revision: number, finance: FinanceResult) {
  const csv = financeCsv(finance);
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = `maicoaljiaksun-${projectId}-${scenarioId}-rev${revision}-cashflow.csv`;
  document.body.appendChild(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
}
