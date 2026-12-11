import { Page } from '@/components/layout/Page';
import { useT } from '@/i18n';

/** Reports: exportable project reports. Build the page content inside <Page>. */
export default function ReportsPage() {
  const t = useT();
  return <Page title={t('nav.reports')} />;
}
