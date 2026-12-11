import { Page } from '@/components/layout/Page';
import { useT } from '@/i18n';

/** Energy Monitor: production and usage monitoring. Build the page content inside <Page>. */
export default function EnergyMonitorPage() {
  const t = useT();
  return <Page title={t('nav.monitor')} />;
}
