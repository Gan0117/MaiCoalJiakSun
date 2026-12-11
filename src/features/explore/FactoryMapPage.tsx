import { Page } from '@/components/layout/Page';
import { useT } from '@/i18n';

/** Factory map: enterprise map of all factories (full-bleed workspace). Build the page content inside <Page>. */
export default function FactoryMapPage() {
  const t = useT();
  return <Page title={t('nav.factoryMap')} layout="full" />;
}
