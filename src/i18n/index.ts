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

  // Ported from EnerPathAI (3D map + Energy Studio)
  'p02.financialSimulator': 'Interactive financial simulator',
  'p02.resetInputs': 'Reset to scenario inputs',
  'p02.forecast': 'Lifecycle forecast',
  'p02.comparison': 'Financing pathway comparison',
  'p02.sensitivity': 'Weather/resource sensitivity',
  'p02.changes': 'Assumptions and changes',
  'p02.returns': 'Returns and financing details',
  'p02.capacity': 'PV capacity (kWp DC)',
  'p02.demand': 'Annual electricity demand (kWh)',
  'p02.cash': 'Available cash (RM)',
  'p02.reserve': 'Operating reserve (RM)',
  'p02.budget': 'Approved equity budget (RM)',
  'p02.capex': 'CAPEX (RM/kWp)',
  'p02.interest': 'Loan interest (% nominal annual)',
  'p02.fraction': 'Loan fraction (%)',
  'p02.tenure': 'Loan term (months)',
  'p02.tariff': 'Avoidable energy rate (RM/kWh)',
  'p02.policyRegister': 'Policy and programme register',
  'p02.trace': 'Rule trace',
  'p02.blockers': 'Commitment blockers',
  'p02.energyResults': 'Energy and decision results',
  'p02.recalculate': 'Re-run assessment',
  'p02.counterfactual': 'Counterfactual exploration',
  'p02.resetExploration': 'Reset exploration',
  'app.tagline': 'From Land to Low Carbon',
  'demo.badge': 'DEMO',
  'demo.banner': 'Prototype with synthetic data. Not a bank offer, regulatory approval, engineering design or real company record.',
  'nav.projects': 'Projects',
  'nav.explore': 'Explore Johor',
  'nav.regional': 'Regional Overview',
  'nav.regionalMap': 'Regional Map',
  'nav.interventions': 'Intervention Lab',
  'nav.development': 'Development Portfolio',
  'nav.policyAdmin': 'Policy Administration',
  'nav.shared': 'Requests & reviews',
  'nav.section.project': 'Project',
  'nav.collapse': 'Collapse sidebar',
  'nav.expand': 'Expand sidebar',
  'top.demoJourneys': 'Demo journeys',
  'top.switchRole': 'Switch demo role',
  'top.allProjects': 'All projects',
  'top.project': 'Project',
  'top.factory': 'Factory',
  'top.allFactories': 'All factories on the map',
  'top.noFactory': 'All factories',
  'top.noProject': 'No project selected',
  'top.freshness': 'Fixture as of',
  'top.resetDemo': 'Reset demo',
  'top.guidedTour': 'Guided tour',
  'common.next': 'Next',
  'common.back': 'Back',
  'common.skip': 'Skip',
  'common.save': 'Save',
  'common.cancel': 'Cancel',
  'common.confirm': 'Confirm',
  'common.retry': 'Retry',
  'common.close': 'Close',
  'common.unknown': 'Unknown',
  'common.markUnknown': "I don't know",
  'common.loading': 'Loading…',
  'common.openProject': 'Open project',
  'common.startAssessment': 'Start assessment',
  'step.site': 'Site & mode',
  'step.documents': 'Documents',
  'step.operations': 'Operations',
  'step.finance': 'Finance',
  'step.goals': 'Goals & ESG',
  'step.enrichment': 'Enrichment',
  'step.review': 'Evidence review',
  'mode.EXISTING': 'Existing Business',
  'mode.FUTURE': 'Future Development',
  'quality.VERIFIED': 'Verified',
  'quality.ESTIMATED': 'Estimated',
  'quality.ASSUMED': 'Assumed',
  'quality.MISSING': 'Missing',
  'explore.title': 'Explore Johor',
  'explore.search': 'Search project or place',
  'explore.layers': 'Layers',
  'explore.selected': 'Selected site',
  'explore.noSelection': 'Select a building or plot on the map',
  'explore.buildingView': 'Building view',
  'explore.offline': 'Offline schematic map — network map tiles unavailable. Geometry is schematic, not a cadastral map.',
  'reset.title': 'Reset demo session?',
  'reset.body': 'This clears demo drafts, created projects, map selections and uploaded files in this browser. Canonical fixtures stay unchanged.',
  'unauth.title': 'Not available for this role',
  'unauth.body': 'Switch demo role to view this page. Prototype role checks are UX only, not production security.',
};

type Dict = Record<keyof typeof en, string>;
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

  // Ported from EnerPathAI (3D map + Energy Studio)
  'p02.financialSimulator': 'Simulator kewangan interaktif',
  'p02.resetInputs': 'Set semula kepada input senario',
  'p02.forecast': 'Unjuran kitar hayat',
  'p02.comparison': 'Perbandingan pilihan pembiayaan',
  'p02.sensitivity': 'Kepekaan cuaca/sumber',
  'p02.changes': 'Andaian dan perubahan',
  'p02.returns': 'Pulangan dan butiran pembiayaan',
  'p02.capacity': 'Kapasiti PV (kWp DC)',
  'p02.demand': 'Permintaan elektrik tahunan (kWh)',
  'p02.cash': 'Tunai tersedia (RM)',
  'p02.reserve': 'Rizab operasi (RM)',
  'p02.budget': 'Bajet ekuiti diluluskan (RM)',
  'p02.capex': 'CAPEX (RM/kWp)',
  'p02.interest': 'Faedah pinjaman (% nominal tahunan)',
  'p02.fraction': 'Bahagian pinjaman (%)',
  'p02.tenure': 'Tempoh pinjaman (bulan)',
  'p02.tariff': 'Kadar tenaga boleh dielak (RM/kWh)',
  'p02.policyRegister': 'Daftar dasar dan program',
  'p02.trace': 'Jejak peraturan',
  'p02.blockers': 'Halangan komitmen',
  'p02.energyResults': 'Keputusan tenaga dan penilaian',
  'p02.recalculate': 'Jalankan semula penilaian',
  'p02.counterfactual': 'Penerokaan andaian alternatif',
  'p02.resetExploration': 'Set semula penerokaan',
  'app.tagline': 'Dari Tanah ke Karbon Rendah',
  'demo.banner': 'Prototaip dengan data sintetik. Bukan tawaran bank, kelulusan kawal selia, reka bentuk kejuruteraan atau rekod syarikat sebenar.',
  'nav.projects': 'Projek',
  'nav.explore': 'Teroka Johor',
  'nav.regional': 'Gambaran Wilayah',
  'nav.regionalMap': 'Peta Wilayah',
  'nav.interventions': 'Makmal Intervensi',
  'nav.development': 'Portfolio Pembangunan',
  'nav.policyAdmin': 'Pentadbiran Dasar',
  'nav.shared': 'Permintaan & semakan',
  'nav.section.project': 'Projek',
  'nav.collapse': 'Kecilkan bar sisi',
  'nav.expand': 'Besarkan bar sisi',
  'top.demoJourneys': 'Perjalanan demo',
  'top.switchRole': 'Tukar peranan demo',
  'top.allProjects': 'Semua projek',
  'top.role': 'Peranan demo',
  'top.project': 'Projek',
  'top.factory': 'Kilang',
  'top.allFactories': 'Semua kilang pada peta',
  'top.noFactory': 'Semua kilang',
  'top.noProject': 'Tiada projek dipilih',
  'top.freshness': 'Data setakat',
  'top.resetDemo': 'Set semula demo',
  'top.guidedTour': 'Lawatan berpandu',
  'common.next': 'Seterusnya',
  'common.back': 'Kembali',
  'common.skip': 'Langkau',
  'common.save': 'Simpan',
  'common.cancel': 'Batal',
  'common.confirm': 'Sahkan',
  'common.retry': 'Cuba lagi',
  'common.close': 'Tutup',
  'common.unknown': 'Tidak diketahui',
  'common.markUnknown': 'Saya tidak tahu',
  'common.loading': 'Memuatkan…',
  'common.openProject': 'Buka projek',
  'common.startAssessment': 'Mula penilaian',
  'step.site': 'Tapak & mod',
  'step.documents': 'Dokumen',
  'step.operations': 'Operasi',
  'step.finance': 'Kewangan',
  'step.goals': 'Matlamat & ESG',
  'step.enrichment': 'Pengayaan data',
  'step.review': 'Semakan bukti',
  'mode.EXISTING': 'Perniagaan Sedia Ada',
  'mode.FUTURE': 'Pembangunan Masa Depan',
  'quality.VERIFIED': 'Disahkan',
  'quality.ESTIMATED': 'Anggaran',
  'quality.ASSUMED': 'Andaian',
  'quality.MISSING': 'Tiada',
  'explore.title': 'Teroka Johor',
  'explore.search': 'Cari projek atau tempat',
  'explore.layers': 'Lapisan',
  'explore.selected': 'Tapak dipilih',
  'explore.noSelection': 'Pilih bangunan atau plot pada peta',
  'explore.buildingView': 'Paparan bangunan',
  'explore.offline': 'Peta skematik luar talian — jubin peta rangkaian tidak tersedia. Geometri adalah skematik, bukan peta kadaster.',
  'reset.title': 'Set semula sesi demo?',
  'reset.body': 'Ini mengosongkan draf demo, projek dicipta, pilihan peta dan fail dimuat naik dalam pelayar ini. Fixture kanonik kekal.',
  'unauth.title': 'Tidak tersedia untuk peranan ini',
  'unauth.body': 'Tukar peranan demo untuk melihat halaman ini. Semakan peranan prototaip hanya UX, bukan keselamatan produksi.',
};

const dictionaries: Record<Lang, Partial<Dict>> = { en, ms };

export function translate(lang: Lang, key: TKey): string {
  return dictionaries[lang][key] ?? en[key] ?? key;
}

export function useT() {
  const lang = useSession((s) => s.lang);
  return (key: TKey) => translate(lang, key);
}

const LOCALE: Record<Lang, string> = { en: 'en-MY', ms: 'ms-MY' };

export function useFormat() {
  const lang = useSession((s) => s.lang);
  return makeFormat(lang);
}

export function makeFormat(lang: Lang) {
  const locale = LOCALE[lang];
  const num = (v: number | null | undefined, digits = 0) =>
    v === null || v === undefined || !Number.isFinite(v) ? '—' : new Intl.NumberFormat(locale, { maximumFractionDigits: digits, minimumFractionDigits: digits }).format(v);
  return {
    locale,
    number: num,
    rm: (v: number | null | undefined, digits = 2) => (v === null || v === undefined ? '—' : `RM${num(v, digits)}`),
    kwh: (v: number | null | undefined) => (v === null || v === undefined ? '—' : `${num(v)} kWh`),
    pct: (v: number | null | undefined, digits = 2) => (v === null || v === undefined ? '—' : `${num(v, digits)}%`),
    date: (iso: string | null | undefined) => {
      if (!iso) return '—';
      const d = new Date(iso.length === 7 ? `${iso}-01` : iso);
      if (Number.isNaN(d.getTime())) return iso;
      return new Intl.DateTimeFormat(locale, {
        timeZone: 'Asia/Kuala_Lumpur',
        year: 'numeric',
        month: 'short',
        ...(iso.length === 7 ? {} : { day: 'numeric' }),
      }).format(d);
    },
    compact: (v: number | null | undefined) =>
      v === null || v === undefined ? '—' : new Intl.NumberFormat(locale, { notation: 'compact', maximumFractionDigits: 2 }).format(v),
  };
}
