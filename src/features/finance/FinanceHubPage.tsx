import { Page } from '@/components/layout/Page';
import { useT } from '@/i18n';

/** Finance Hub: financing pathways and returns. Build the page content inside <Page>. */
export default function FinanceHubPage() {
  const t = useT();
  return <Page title={t('nav.finance')} />;
}
