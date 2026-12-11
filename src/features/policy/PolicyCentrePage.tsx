import { Page } from '@/components/layout/Page';
import { useT } from '@/i18n';

/** Policy Centre: incentives and policy evaluation. Build the page content inside <Page>. */
export default function PolicyCentrePage() {
  const t = useT();
  return <Page title={t('nav.policy')} />;
}
