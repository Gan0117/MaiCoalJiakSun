import { Page } from '@/components/layout/Page';
import { useT } from '@/i18n';

/** Adoption: provider selection and commitment. Build the page content inside <Page>. */
export default function AdoptionPage() {
  const t = useT();
  return <Page title={t('nav.adoption')} />;
}
