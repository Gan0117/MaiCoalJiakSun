/**
 * Navigation registry. Each route is declared once here; the sidebar,
 * breadcrumb and router all read from this list.
 */
import type { LucideIcon } from 'lucide-react';
import { BarChart3, Boxes, ClipboardCheck, FileText, Gauge, Handshake, Map, ScrollText, ShieldCheck, Wallet } from 'lucide-react';
import type { TKey } from '@/i18n';

export type NavGroupId = 'workspace' | 'planning' | 'policyFinance' | 'operations' | 'account';

export interface NavItem {
  key: string;
  labelKey: TKey;
  icon: LucideIcon;
  path: string;
  /** Sidebar group. Workspace is always visible; the middle groups collapse. */
  group: NavGroupId;
}

export const HOME_PATH = '/app/explore';

export const NAV_GROUPS: { id: NavGroupId; labelKey: TKey; collapsible: boolean }[] = [
  { id: 'workspace', labelKey: 'nav.section.workspace', collapsible: false },
  { id: 'planning', labelKey: 'nav.group.planning', collapsible: true },
  { id: 'policyFinance', labelKey: 'nav.group.policyFinance', collapsible: true },
  { id: 'operations', labelKey: 'nav.group.operations', collapsible: true },
  { id: 'account', labelKey: 'nav.section.account', collapsible: false },
];

export const NAV_ITEMS: NavItem[] = [
  { key: 'explore', labelKey: 'nav.factoryMap', icon: Map, path: HOME_PATH, group: 'workspace' },
  { key: 'regional', labelKey: 'nav.regional', icon: BarChart3, path: '/regional', group: 'workspace' },
  { key: 'assessment', labelKey: 'nav.assessment', icon: ClipboardCheck, path: '/app/assessment', group: 'planning' },
  { key: 'studio', labelKey: 'nav.studio', icon: Boxes, path: '/app/studio', group: 'planning' },
  { key: 'policy', labelKey: 'nav.policy', icon: ScrollText, path: '/app/policy', group: 'policyFinance' },
  { key: 'finance', labelKey: 'nav.finance', icon: Wallet, path: '/app/finance', group: 'policyFinance' },
  { key: 'adoption', labelKey: 'nav.adoption', icon: Handshake, path: '/app/adoption', group: 'operations' },
  { key: 'monitor', labelKey: 'nav.monitor', icon: Gauge, path: '/app/monitor', group: 'operations' },
  { key: 'reports', labelKey: 'nav.reports', icon: FileText, path: '/app/reports', group: 'operations' },
  { key: 'privacy', labelKey: 'nav.privacy', icon: ShieldCheck, path: '/app/privacy', group: 'account' },
];

/** A nav item is active on its own path and on any sub-path below it. */
export function isNavActive(item: NavItem, pathname: string): boolean {
  return pathname === item.path || pathname.startsWith(`${item.path}/`);
}

export function activeNavItem(pathname: string): NavItem | undefined {
  return NAV_ITEMS.find((item) => isNavActive(item, pathname));
}
