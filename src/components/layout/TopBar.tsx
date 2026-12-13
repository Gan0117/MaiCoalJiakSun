/**
 * Compact single-row header: navigation trigger, enterprise name, centred
 * breadcrumb (Factory map / Factory 03 · System design once a factory is
 * chosen), language switch, help menu (guided tour) and account menu
 * (demo role switch and demo reset), matching MaiCoalJiakSun.
 */
import { useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { ChevronDown, CircleHelp, Compass, Menu as MenuIcon, RotateCcw } from 'lucide-react';
import { BRAND } from '@/app/brand';
import { HOME_PATH, activeNavItem, homeForRole } from '@/app/navigation';
import type { Role } from '@/contracts/domain';
import { FACTORIES, factoryForProject } from '@/domain/enterprise/factories';
import { userFactory } from '@/features/explore/data/userSites';
import { useGis } from '@/stores/gis';
import { useFormat, useT } from '@/i18n';
import { resetDemo } from '@/stores/reset';
import { ROLE_LABELS, useSession, type Lang } from '@/stores/session';
import { Button } from '../ui/Button';
import { Dialog } from '../ui/Dialog';
import { Menu, MenuItem, MenuLabel, MenuSeparator } from '../ui/Menu';

/** Languages offered in the header, each named in its own language. */
const LANGUAGES: { id: Lang; code: string; label: string }[] = [
  { id: 'en', code: 'EN', label: 'English' },
  { id: 'ms', code: 'BM', label: 'Bahasa Melayu' },
];

const iconBtn = 'grid h-7 w-7 place-items-center rounded-md text-muted hover:bg-surface-sunken hover:text-ink';

/** Date of the canonical demo data (asOf in src/fixtures/maicoaljiaksun.v1.json). */
const DATA_AS_OF = '2026-12-05';

/** Initials shown on the account button, e.g. BO for Business Owner. */
const ROLE_INITIALS: Record<Role, string> = {
  BUSINESS: 'BO',
  APPROVER: 'BA',
  DEVELOPER: 'DP',
  LANDLORD: 'LL',
  PROVIDER: 'EP',
  FINANCE: 'FP',
  POLICY_ADMIN: 'PA',
  REGIONAL: 'RA',
};

export function TopBar({ onMenu }: { onMenu: () => void }) {
  const t = useT();
  const f = useFormat();
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const lang = useSession((s) => s.lang);
  const setLang = useSession((s) => s.setLang);
  const role = useSession((s) => s.role);
  const setRole = useSession((s) => s.setRole);
  const startTour = useSession((s) => s.startTour);
  const [confirmReset, setConfirmReset] = useState(false);
  const current = activeNavItem(pathname);
  const atHome = current?.path === HOME_PATH;
  const userSites = useGis((s) => s.userSites);
  const mapFactoryId = useGis((s) => s.selectedFactoryId);

  // The factory in view: the one open in the Studio, or the one chosen on the map.
  const studioFactoryId = pathname.match(/^\/app\/factories\/([^/]+)\/studio/)?.[1];
  const studioProjectId = pathname.match(/^\/app\/projects\/([^/]+)\/studio/)?.[1];
  const inStudio = !!(studioFactoryId || studioProjectId);
  const allFactories = [...FACTORIES, ...userSites.map(userFactory)];
  const factory = studioFactoryId
    ? allFactories.find((f) => f.id === studioFactoryId)
    : studioProjectId
      ? factoryForProject(FACTORIES, studioProjectId)
      : atHome
        ? allFactories.find((f) => f.id === mapFactoryId)
        : undefined;
  const crumbBtn = 'max-w-[180px] truncate hover:text-accent';

  return (
    <header className="relative z-40 flex h-9 shrink-0 items-center gap-2 border-b border-border bg-surface px-3">
      <button type="button" className={`${iconBtn} lg:hidden`} onClick={onMenu} aria-label={t('nav.open')}>
        <MenuIcon size={18} />
      </button>
      <span className="min-w-0 truncate text-[15px] font-medium text-ink">{role === 'REGIONAL' ? 'IRDA · Iskandar Malaysia' : BRAND.enterprise}</span>

      <nav aria-label="Breadcrumb" className="absolute left-1/2 hidden -translate-x-1/2 items-center gap-3 whitespace-nowrap text-[13px] text-ink md:flex">
        <Link to={homeForRole(role)} aria-current={atHome && !factory ? 'page' : undefined} className={crumbBtn}>
          {role === 'REGIONAL' ? t('nav.regional') : t('nav.factoryMap')}
        </Link>
        {factory ? (
          <>
            <span className="text-[#b0b0b0]" aria-hidden="true">/</span>
            {inStudio ? (
              <span aria-current="page" className="max-w-[220px] truncate">
                {factory.code} · {t('top.systemDesign')}
              </span>
            ) : (
              <Link to={`/app/factories/${factory.id}/studio`} className="max-w-[220px] truncate hover:text-accent" title={`Open ${factory.code} in the Studio`}>
                {factory.code} · {t('top.systemDesign')}
              </Link>
            )}
          </>
        ) : current && !atHome && current.path !== homeForRole(role) && (
          <>
            <span className="text-[#b0b0b0]" aria-hidden="true">/</span>
            <span aria-current="page">{t(current.labelKey)}</span>
          </>
        )}
      </nav>

      <div className="ml-auto flex shrink-0 items-center gap-0.5">
        <Menu
          label={t('top.language')}
          width="w-44"
          triggerClassName="flex h-7 items-center gap-1 rounded-md px-2 text-[13px] font-medium text-muted hover:bg-surface-sunken hover:text-ink aria-expanded:bg-surface-sunken aria-expanded:text-ink [&[aria-expanded=true]>svg]:rotate-180"
          trigger={
            <>
              <span>{LANGUAGES.find((l) => l.id === lang)?.code}</span>
              <ChevronDown size={14} className="text-subtle transition-transform" aria-hidden="true" />
            </>
          }
        >
          {(close) => (
            <>
              <MenuLabel>{t('top.language')}</MenuLabel>
              {LANGUAGES.map((l) => (
                <MenuItem
                  key={l.id}
                  checked={lang === l.id}
                  icon={<span className="w-5 text-left text-[11px] font-semibold text-muted">{l.code}</span>}
                  onSelect={() => {
                    setLang(l.id);
                    close();
                  }}
                >
                  {l.label}
                </MenuItem>
              ))}
            </>
          )}
        </Menu>

        <Menu label={t('top.help')} dataTour="help-menu" triggerClassName="grid h-7 w-9 place-items-center rounded-md text-muted hover:bg-surface-sunken hover:text-ink" trigger={<CircleHelp size={18} aria-hidden="true" />}>
          {(close) => (
            <>
              <MenuItem
                icon={<Compass size={15} />}
                hint={t('top.guidedTourHint')}
                onSelect={() => {
                  close();
                  startTour();
                }}
              >
                {t('top.guidedTour')}
              </MenuItem>
            </>
          )}
        </Menu>

        <Menu
          label={t('top.account')}
          width="w-72"
          dataTour="role-switcher"
          triggerClassName="ml-1 grid h-7 w-7 place-items-center rounded-full bg-brand-dark text-[11px] font-semibold text-brand-lime ring-offset-2 hover:ring-2 hover:ring-border-strong"
          trigger={<span aria-hidden="true">{ROLE_INITIALS[role]}</span>}
        >
          {(close) => (
            <>
              <div className="border-b border-border px-3 pb-2.5 pt-1.5">
                <div className="truncate text-[13px] font-semibold text-ink">{ROLE_LABELS[role]}</div>
                <div className="text-xs text-muted">
                  {t('top.dataNote')} · {f.date(DATA_AS_OF)}
                </div>
              </div>
              <MenuLabel>{t('top.switchRole')}</MenuLabel>
              <div className="max-h-[40vh] overflow-y-auto">
                {(Object.keys(ROLE_LABELS) as Role[]).map((r) => (
                  <MenuItem
                    key={r}
                    checked={role === r}
                    onSelect={() => {
                      setRole(r);
                      close();
                      // Each role starts on its own home: IRDA never lands on enterprise pages.
                      if ((r === 'REGIONAL') !== (role === 'REGIONAL')) navigate(homeForRole(r));
                    }}
                  >
                    {ROLE_LABELS[r]}
                  </MenuItem>
                ))}
              </div>
              <p className="px-3 pb-1 pt-0.5 text-[11px] text-subtle">{t('top.roleNote')}</p>
              <MenuSeparator />
              <MenuItem
                danger
                icon={<RotateCcw size={15} />}
                onSelect={() => {
                  close();
                  setConfirmReset(true);
                }}
              >
                {t('top.resetDemo')}…
              </MenuItem>
            </>
          )}
        </Menu>
      </div>

      <Dialog
        open={confirmReset}
        onClose={() => setConfirmReset(false)}
        title={t('reset.title')}
        description={t('reset.body')}
        footer={
          <>
            <Button onClick={() => setConfirmReset(false)}>{t('common.cancel')}</Button>
            <Button
              variant="danger"
              onClick={() => {
                resetDemo();
                setConfirmReset(false);
                navigate(homeForRole(role));
              }}
            >
              <RotateCcw size={15} aria-hidden="true" /> {t('top.resetDemo')}
            </Button>
          </>
        }
      />
    </header>
  );
}
