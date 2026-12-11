/**
 * Compact single-row header: navigation trigger, enterprise name, centred
 * breadcrumb, language switch, help menu and account menu.
 */
import { Link, useLocation } from 'react-router-dom';
import { BookOpen, CircleHelp, Menu as MenuIcon } from 'lucide-react';
import { BRAND } from '@/app/brand';
import { HOME_PATH, activeNavItem } from '@/app/navigation';
import { useT } from '@/i18n';
import { useSession, type Lang } from '@/stores/session';
import { Menu } from '../ui/Menu';

const iconBtn = 'grid h-7 w-7 place-items-center rounded-md text-muted hover:bg-surface-sunken hover:text-ink';

export function TopBar({ onMenu }: { onMenu: () => void }) {
  const t = useT();
  const { pathname } = useLocation();
  const lang = useSession((s) => s.lang);
  const setLang = useSession((s) => s.setLang);
  const current = activeNavItem(pathname);
  const atHome = current?.path === HOME_PATH;

  return (
    <header className="relative z-40 flex h-9 shrink-0 items-center gap-2 border-b border-border bg-surface px-3">
      <button type="button" className={iconBtn} onClick={onMenu} aria-label={t('nav.open')}>
        <MenuIcon size={18} />
      </button>
      <span className="min-w-0 truncate text-[15px] font-medium text-ink">{BRAND.enterprise}</span>

      <nav aria-label="Breadcrumb" className="absolute left-1/2 hidden -translate-x-1/2 items-center gap-3 whitespace-nowrap text-[13px] text-ink md:flex">
        <Link to={HOME_PATH} aria-current={atHome ? 'page' : undefined} className="hover:text-accent">
          {t('nav.factoryMap')}
        </Link>
        {current && !atHome && (
          <>
            <span className="text-[#b0b0b0]" aria-hidden="true">/</span>
            <span aria-current="page">{t(current.labelKey)}</span>
          </>
        )}
      </nav>

      <div className="ml-auto flex shrink-0 items-center gap-0.5">
        <label>
          <span className="sr-only">{t('top.language')}</span>
          <select
            value={lang}
            onChange={(e) => setLang(e.target.value as Lang)}
            className="h-7 cursor-pointer appearance-none rounded-md bg-transparent px-2.5 text-[13px] font-medium text-muted hover:bg-surface-sunken hover:text-ink focus:outline-none"
          >
            <option value="en">EN</option>
            <option value="ms">BM</option>
          </select>
        </label>

        <Menu label={t('top.help')} triggerClassName={iconBtn} trigger={<CircleHelp size={18} aria-hidden="true" />}>
          {() => (
            <div className="flex gap-2.5 px-3 py-2 text-xs text-muted">
              <BookOpen size={14} className="mt-0.5 shrink-0 text-subtle" aria-hidden="true" />
              <span>{t('top.helpBody')}</span>
            </div>
          )}
        </Menu>

        <Menu
          label={t('top.account')}
          width="w-72"
          triggerClassName="ml-1.5 grid h-7 w-7 place-items-center rounded-full bg-accent/10 text-[11px] font-bold tracking-wide text-accent ring-1 ring-accent/30 transition-colors hover:bg-accent/15 hover:ring-accent/50 aria-expanded:bg-accent aria-expanded:text-accent-ink aria-expanded:ring-accent"
          trigger={<span aria-hidden="true">BO</span>}
        >
          {() => (
            <div className="px-3 py-1.5">
              <div className="truncate text-[13px] font-semibold text-ink">{t('top.role')}</div>
              <div className="text-xs text-muted">{t('top.dataNote')}</div>
            </div>
          )}
        </Menu>
      </div>
    </header>
  );
}
