/**
 * Sidebar navigation. Workspace items are always visible; the planning,
 * policy & finance and operations groups collapse, and the group holding
 * the active route opens automatically. Account items sit in the footer.
 */
import { useEffect, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { ChevronDown } from 'lucide-react';
import { NAV_GROUPS, activeNavItem, homeForRole, navItemsForRole, type NavGroupId, type NavItem } from '@/app/navigation';
import { useT } from '@/i18n';
import { useSession } from '@/stores/session';
import { BrandMark } from '../brand/BrandMark';
import { cn } from '../ui/cn';

export function Sidebar({ onNavigate }: { onNavigate?: () => void }) {
  const t = useT();
  const { pathname } = useLocation();
  const role = useSession((s) => s.role);
  const items = navItemsForRole(role);
  const active = activeNavItem(pathname);
  const [open, setOpen] = useState<Partial<Record<NavGroupId, boolean>>>({});

  // Auto-expand the group that contains the current route.
  useEffect(() => {
    if (active) setOpen((o) => (o[active.group] ? o : { ...o, [active.group]: true }));
  }, [active]);

  const link = (item: NavItem, nested = false) => {
    const isActive = item.key === active?.key;
    const Icon = item.icon;
    return (
      <li key={item.key}>
        <Link
          to={item.path}
          onClick={onNavigate}
          aria-current={isActive ? 'page' : undefined}
          className={cn(
            'group relative flex items-center gap-2.5 rounded-md py-[7px] pr-2.5 text-[13.5px] transition-colors',
            nested ? 'pl-[30px]' : 'pl-2.5',
            isActive ? 'bg-accent-soft font-medium text-ink' : 'text-muted hover:bg-surface-sunken hover:text-ink',
          )}
        >
          {isActive && <span aria-hidden="true" className="absolute inset-y-1.5 left-0 w-[3px] rounded-full bg-accent-strong" />}
          <Icon size={nested ? 16 : 17} className={cn('shrink-0', isActive ? 'text-accent-strong' : 'text-subtle group-hover:text-ink')} aria-hidden="true" />
          <span className="truncate">{t(item.labelKey)}</span>
        </Link>
      </li>
    );
  };

  const groups = NAV_GROUPS.map((g) => ({ ...g, list: items.filter((i) => i.group === g.id) })).filter((g) => g.list.length);
  const main = groups.filter((g) => g.id !== 'account');
  const account = groups.find((g) => g.id === 'account');

  return (
    <nav aria-label="Main" className="flex h-full flex-col">
      <div className="flex h-14 shrink-0 items-center border-b border-border px-4">
        <Link to={homeForRole(role)} onClick={onNavigate} aria-label={t('app.name')} className="rounded-lg">
          <BrandMark />
        </Link>
      </div>

      <div className="flex-1 overflow-y-auto px-3 py-3">
        {main.map((g, gi) => {
          if (!g.collapsible) {
            return (
              <div key={g.id} className={gi > 0 ? 'mt-4' : undefined}>
                <div className="px-2.5 pb-1.5 text-[11px] font-medium uppercase tracking-wider text-subtle">{t(g.labelKey)}</div>
                <ul className="space-y-0.5">{g.list.map((i) => link(i))}</ul>
              </div>
            );
          }
          const isOpen = !!open[g.id];
          const containsActive = g.id === active?.group;
          const panelId = `nav-group-${g.id}`;
          return (
            <div key={g.id} className="mt-1 first:mt-0">
              {gi === 1 && <div className="mx-2.5 mb-2 mt-3 h-px bg-border" aria-hidden="true" />}
              <button
                type="button"
                aria-expanded={isOpen}
                aria-controls={panelId}
                onClick={() => setOpen((o) => ({ ...o, [g.id]: !isOpen }))}
                className={cn(
                  'flex w-full items-center gap-2 rounded-md px-2.5 py-[7px] text-left text-[13px] font-medium transition-colors hover:bg-surface-sunken',
                  containsActive && !isOpen ? 'text-ink' : 'text-muted',
                )}
              >
                <span className="flex-1 truncate">{t(g.labelKey)}</span>
                {containsActive && !isOpen && <span className="h-1.5 w-1.5 rounded-full bg-accent-strong" aria-hidden="true" />}
                <ChevronDown size={15} className={cn('shrink-0 text-subtle transition-transform', isOpen && 'rotate-180')} aria-hidden="true" />
              </button>
              {isOpen && (
                <ul id={panelId} className="mt-0.5 space-y-0.5">
                  {g.list.map((i) => link(i, true))}
                </ul>
              )}
            </div>
          );
        })}
      </div>

      {account && (
        <div className="shrink-0 border-t border-border px-3 py-2">
          <ul>{account.list.map((i) => link(i))}</ul>
        </div>
      )}
    </nav>
  );
}
