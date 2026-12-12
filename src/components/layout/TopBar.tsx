/**
 * Compact single-row header: navigation trigger, enterprise name, centred
 * breadcrumb, language switch, help menu (with Guided Tour restart) and
 * account menu (with Demo Role Switcher, fixture freshness date, and Reset demo).
 */
import { useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { BookOpen, Calendar, CircleHelp, Compass, Menu as MenuIcon, RotateCcw, Shield } from 'lucide-react';
import { BRAND } from '@/app/brand';
import { HOME_PATH, activeNavItem } from '@/app/navigation';
import type { Role } from '@/contracts/domain';
import { useT } from '@/i18n';
import { resetDemo } from '@/stores/reset';
import { ROLE_LABELS, useSession, type Lang } from '@/stores/session';
import { Button } from '../ui/Button';
import { Dialog } from '../ui/Dialog';
import { Menu, MenuItem, MenuLabel, MenuSeparator } from '../ui/Menu';

const iconBtn = 'grid h-7 w-7 place-items-center rounded-md text-muted hover:bg-surface-sunken hover:text-ink';

const FIXTURE_AS_OF = '2026-12-05';

const ROLE_INITIALS: Record<Role, string> = {
  BUSINESS: 'BO',
  APPROVER: 'AP',
  LANDLORD: 'LL',
  FINANCE: 'FN',
  PROVIDER: 'PR',
  REGIONAL: 'IR',
  DEVELOPER: 'DV',
  POLICY_ADMIN: 'PA',
};

const DEMO_ROLES: { role: Role; hint: string }[] = [
  { role: 'BUSINESS', hint: 'Full project workspace (default)' },
  { role: 'APPROVER', hint: 'Internal version-bound approval' },
  { role: 'LANDLORD', hint: 'Limited consent & roof proposal scope' },
  { role: 'FINANCE', hint: 'Lender & financing readiness scope' },
  { role: 'PROVIDER', hint: 'RFQ & quotation scope' },
  { role: 'REGIONAL', hint: 'Consented aggregates only (groups ≥ 5)' },
  { role: 'DEVELOPER', hint: 'Future development portfolio' },
  { role: 'POLICY_ADMIN', hint: 'Policy version administration' },
];

export function TopBar({ onMenu }: { onMenu: () => void }) {
  const t = useT();
  const { pathname } = useLocation();
  const lang = useSession((s) => s.lang);
  const setLang = useSession((s) => s.setLang);
  const role = useSession((s) => s.role);
  const setRole = useSession((s) => s.setRole);
  const [confirmResetOpen, setConfirmResetOpen] = useState(false);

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

        <Menu
          label={t('top.help')}
          dataTour="help-menu"
          triggerClassName={iconBtn}
          trigger={<CircleHelp size={18} aria-hidden="true" />}
        >
          {(close) => (
            <>
              <div className="flex gap-2.5 px-3 py-2 text-xs text-muted">
                <BookOpen size={14} className="mt-0.5 shrink-0 text-subtle" aria-hidden="true" />
                <span>{t('top.helpBody')}</span>
              </div>
              <MenuSeparator />
              <MenuItem
                icon={<Compass size={14} aria-hidden="true" />}
                hint="Walk through the full factory-to-report journey"
                onSelect={() => {
                  close();
                  useSession.getState().startTour();
                }}
              >
                {t('top.guidedTour')}
              </MenuItem>
            </>
          )}
        </Menu>

        <Menu
          label={t('top.account')}
          width="w-80"
          triggerClassName="ml-1.5 grid h-7 w-7 place-items-center rounded-full bg-accent/10 text-[11px] font-bold tracking-wide text-accent ring-1 ring-accent/30 transition-colors hover:bg-accent/15 hover:ring-accent/50 aria-expanded:bg-accent aria-expanded:text-accent-ink aria-expanded:ring-accent"
          trigger={<span aria-hidden="true">{ROLE_INITIALS[role]}</span>}
        >
          {(close) => (
            <>
              <div className="px-3 py-1.5">
                <div className="truncate text-[13px] font-semibold text-ink">{ROLE_LABELS[role]}</div>
                <div className="text-xs text-muted">{t('top.dataNote')}</div>
                <div className="mt-1 flex items-center gap-1.5 text-[11px] text-subtle">
                  <Calendar size={11} aria-hidden="true" />
                  <span>
                    {t('top.freshness')}: <strong className="font-medium text-ink">{FIXTURE_AS_OF}</strong>
                  </span>
                </div>
              </div>

              <MenuSeparator />

              <MenuLabel>{t('top.demoRoleSwitcher')}</MenuLabel>
              <div className="px-3 pb-1 text-[11px] text-subtle">{t('top.roleScopeNote')}</div>
              <div className="max-h-56 overflow-y-auto">
                {DEMO_ROLES.map((item) => (
                  <MenuItem
                    key={item.role}
                    icon={<Shield size={13} aria-hidden="true" />}
                    hint={item.hint}
                    checked={role === item.role}
                    onSelect={() => {
                      setRole(item.role);
                      close();
                    }}
                  >
                    {ROLE_LABELS[item.role]}
                  </MenuItem>
                ))}
              </div>

              <MenuSeparator />

              <MenuItem
                icon={<RotateCcw size={14} aria-hidden="true" />}
                hint="Clears drafts, edits & copilot threads"
                danger
                onSelect={() => {
                  close();
                  setConfirmResetOpen(true);
                }}
              >
                {t('top.resetDemo')}
              </MenuItem>
            </>
          )}
        </Menu>
      </div>

      <Dialog
        open={confirmResetOpen}
        onClose={() => setConfirmResetOpen(false)}
        size="sm"
        title={t('reset.title')}
        description={t('reset.body')}
        footer={
          <>
            <Button size="sm" variant="secondary" onClick={() => setConfirmResetOpen(false)}>
              {t('common.cancel')}
            </Button>
            <Button
              size="sm"
              variant="danger"
              icon={<RotateCcw size={13} aria-hidden="true" />}
              onClick={() => {
                resetDemo();
                setConfirmResetOpen(false);
              }}
            >
              {t('top.resetDemo')}
            </Button>
          </>
        }
      />
    </header>
  );
}
