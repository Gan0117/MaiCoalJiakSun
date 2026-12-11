/**
 * Localisation. English is the default; Bahasa Melayu entries fall back to
 * English when a key is missing.
 */
import { BRAND } from '@/app/brand';
import { useSession, type Lang } from '@/stores/session';

const en = {
  'app.name': BRAND.name,

  'nav.factoryMap': 'Factory map',
  'nav.assessment': 'Assessment',
  'nav.studio': 'Energy Studio',
  'nav.policy': 'Policy Centre',
  'nav.finance': 'Finance Hub',
  'nav.adoption': 'Adoption',
  'nav.monitor': 'Energy Monitor',
  'nav.reports': 'Reports',
  'nav.privacy': 'Privacy',
  'nav.section.workspace': 'Workspace',
  'nav.section.account': 'Account',
  'nav.group.planning': 'Energy Planning',
  'nav.group.policyFinance': 'Policy & Finance',
  'nav.group.operations': 'Energy Operations',
  'nav.open': 'Open navigation',
  'nav.close': 'Close navigation',

  'top.language': 'Language',
  'top.help': 'Help',
  'top.helpBody': 'Every figure shows whether it is verified, estimated, assumed or missing.',
  'top.account': 'Account',
  'top.role': 'Business Owner / Energy Manager',
  'top.dataNote': 'Prototype · all data is synthetic',

  'page.notFound': 'Page not found',
  'page.backHome': 'Open factory map',
  'a11y.skip': 'Skip to content',
};

type Dict = typeof en;
export type TKey = keyof Dict;

const ms: Partial<Dict> = {

  'nav.factoryMap': 'Peta kilang',
  'nav.assessment': 'Penilaian',
  'nav.studio': 'Studio Tenaga',
  'nav.policy': 'Pusat Dasar',
  'nav.finance': 'Hab Kewangan',
  'nav.adoption': 'Penerimagunaan',
  'nav.monitor': 'Pemantau Tenaga',
  'nav.reports': 'Laporan',
  'nav.privacy': 'Privasi',
  'nav.section.workspace': 'Ruang kerja',
  'nav.section.account': 'Akaun',
  'nav.group.planning': 'Perancangan Tenaga',
  'nav.group.policyFinance': 'Dasar & Kewangan',
  'nav.group.operations': 'Operasi Tenaga',
  'nav.open': 'Buka navigasi',
  'nav.close': 'Tutup navigasi',

  'top.language': 'Bahasa',
  'top.help': 'Bantuan',
  'top.account': 'Akaun',
  'top.dataNote': 'Prototaip · semua data adalah sintetik',

  'page.notFound': 'Halaman tidak ditemui',
  'page.backHome': 'Buka peta kilang',
  'a11y.skip': 'Langkau ke kandungan',
};

const dictionaries: Record<Lang, Partial<Dict>> = { en, ms };

export function translate(lang: Lang, key: TKey): string {
  return dictionaries[lang][key] ?? en[key] ?? key;
}

export function useT() {
  const lang = useSession((s) => s.lang);
  return (key: TKey) => translate(lang, key);
}
