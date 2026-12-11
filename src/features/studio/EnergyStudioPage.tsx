import { Page } from '@/components/layout/Page';
import { useT } from '@/i18n';

/** Energy Studio: interactive 3D system design (full-bleed workspace). Build the page content inside <Page>. */
export default function EnergyStudioPage() {
  const t = useT();
  return <Page title={t('nav.studio')} layout="full" />;
}
