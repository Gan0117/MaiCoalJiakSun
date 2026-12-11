import { Link } from 'react-router-dom';
import { HOME_PATH } from '@/app/navigation';
import { Page } from '@/components/layout/Page';
import { useT } from '@/i18n';

export default function NotFoundPage() {
  const t = useT();
  return (
    <Page title={t('page.notFound')} className="text-center">
      <p className="pt-14 text-lg font-bold text-ink" aria-hidden="true">{t('page.notFound')}</p>
      <Link to={HOME_PATH} className="mt-5 inline-flex h-10 items-center rounded-md bg-accent px-4 text-sm text-accent-ink hover:bg-accent-hover">
        {t('page.backHome')}
      </Link>
    </Page>
  );
}
