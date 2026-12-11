import { Page } from '@/components/layout/Page';
import { useT } from '@/i18n';

/** Privacy: data sharing and consent settings. Build the page content inside <Page>. */
export default function PrivacyPage() {
  const t = useT();
  return <Page title={t('nav.privacy')} />;
}
