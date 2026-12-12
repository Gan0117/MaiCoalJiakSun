import { Page } from '@/components/layout/Page';
import ExplorePage from '@/features/gis/ExplorePage';
import { useT } from '@/i18n';

/** Factory map: enterprise map of all factories with the 3D site view. */
export default function FactoryMapPage() {
  const t = useT();
  return (
    <Page title={t('nav.factoryMap')} layout="full" className="solar-workspace">
      <ExplorePage />
    </Page>
  );
}
