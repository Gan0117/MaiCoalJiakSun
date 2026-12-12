import { useState } from 'react';
import { Page } from '@/components/layout/Page';
import { useSession } from '@/stores/session';
import {
  CONTRIBUTION_FIELDS, MIN_GROUP_SIZE, projectContribution,
  type ContributionField, type RegionalContribution,
} from './consent';
import { usePrivacy } from './privacyStore';

// Safe subset of the canonical EnerPathAI synthetic consent example.
const demoContribution: RegionalContribution = {
  zoneId: 'ZONE-KULAI', period: '2026-12-DEMO', stage: 'IMPLEMENTED', capacityKwp: 100, barrierCategory: [],
};

const labels = {
  en: {
    title: 'Privacy and consent', demo: 'Synthetic demo · consent is saved in this browser.',
    privateTitle: 'Private enterprise data',
    privateBody: 'Company names, bills, account numbers, exact site locations, financials and contracts stay in the enterprise workspace.',
    regional: 'Regional contribution', off: 'Private · contribution off', on: 'Contribution enabled',
    purpose: 'Recipient: IRDA demo dashboard. Purpose: aggregate regional planning.',
    suppression: `The regional release threshold is ${MIN_GROUP_SIZE} contributing organisations. This preview shows your demo contribution before aggregation.`,
    preview: 'Preview contribution', select: 'Choose categories to contribute', grant: 'Confirm demo consent',
    revoke: 'Revoke consent', cancel: 'Cancel',
    consequence: 'Revocation stops future contributions. Previously downloaded exports remain with their recipients.',
    history: 'Consent history', empty: 'No consent changes yet.',
    granted: 'Consent granted', revoked: 'Consent revoked', actor: 'Demo business owner',
    fields: { zoneId: 'Zone', period: 'Reporting period', stage: 'Adoption stage', capacityKwp: 'Capacity (rounded)', barrierCategory: 'Barrier categories' },
    stage: 'Implemented (demo)', none: 'None recorded',
  },
  ms: {
    title: 'Privasi dan persetujuan', demo: 'Demo sintetik · persetujuan disimpan dalam pelayar ini.',
    privateTitle: 'Data perniagaan persendirian',
    privateBody: 'Nama syarikat, bil, nombor akaun, lokasi tepat tapak, data kewangan dan kontrak kekal dalam ruang kerja perniagaan.',
    regional: 'Sumbangan serantau', off: 'Persendirian · sumbangan dimatikan', on: 'Sumbangan diaktifkan',
    purpose: 'Penerima: papan pemuka demo IRDA. Tujuan: perancangan serantau menggunakan data agregat.',
    suppression: `Data serantau hanya dipaparkan apabila sekurang-kurangnya ${MIN_GROUP_SIZE} organisasi menyumbang. Pratonton ini menunjukkan sumbangan demo anda sebelum pengagregatan.`,
    preview: 'Pratonton sumbangan', select: 'Pilih kategori untuk disumbangkan', grant: 'Sahkan persetujuan demo',
    revoke: 'Tarik balik persetujuan', cancel: 'Batal',
    consequence: 'Penarikan balik menghentikan sumbangan seterusnya. Eksport yang telah dimuat turun kekal bersama penerima.',
    history: 'Sejarah persetujuan', empty: 'Belum ada perubahan persetujuan.',
    granted: 'Persetujuan diberikan', revoked: 'Persetujuan ditarik balik', actor: 'Pemilik perniagaan demo',
    fields: { zoneId: 'Zon', period: 'Tempoh pelaporan', stage: 'Peringkat penggunaan', capacityKwp: 'Kapasiti (dibundarkan)', barrierCategory: 'Kategori halangan' },
    stage: 'Dilaksanakan (demo)', none: 'Tiada rekod',
  },
};

const primaryButton = 'rounded-md bg-ink px-4 py-2.5 font-bold text-white hover:opacity-85 disabled:opacity-50';
const secondaryButton = 'rounded-md border border-border-strong bg-surface px-4 py-2.5 font-bold hover:bg-surface-sunken';

export default function PrivacyPage() {
  const lang = useSession((state) => state.lang);
  const t = labels[lang];
  const { receipt, history, grant, revoke } = usePrivacy();
  const [editing, setEditing] = useState(false);
  const [selected, setSelected] = useState<ContributionField[]>([]);
  const preview = projectContribution(demoContribution, receipt?.fields ?? (editing ? selected : undefined));
  const values: Partial<Record<ContributionField, string>> = preview ? {
    zoneId: preview.zoneId,
    period: preview.period,
    stage: preview.stage && t.stage,
    capacityKwp: preview.capacityKwp === undefined ? undefined : `${preview.capacityKwp} kWp`,
    barrierCategory: preview.barrierCategory && t.none,
  } : {};
  const date = new Intl.DateTimeFormat(lang === 'ms' ? 'ms-MY' : 'en-MY', {
    dateStyle: 'medium', timeStyle: 'short', timeZone: 'Asia/Kuala_Lumpur',
  });

  return (
    <Page title={t.title}>
      <div className="max-w-3xl space-y-5">
        <header>
          <p className="text-sm text-ink">{t.demo}</p>
          <p className="mt-1 text-3xl font-bold tracking-tight" aria-hidden="true">{t.title}</p>
        </header>
        <section className="rounded-lg border border-border p-5">
          <h2 className="text-base font-bold">{t.privateTitle}</h2>
          <p className="mt-2 leading-relaxed">{t.privateBody}</p>
        </section>
        <section className="space-y-3 rounded-lg border border-border p-5">
          <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
            <h2 className="text-base font-bold">{t.regional}</h2>
            <span role="status" className="rounded-md bg-surface-sunken px-2 py-1 text-xs font-bold">{receipt ? t.on : t.off}</span>
          </div>
          <p>{t.purpose}</p>
          {(editing || receipt) && <p className="text-sm">{t.suppression}</p>}
          {editing && (
            <fieldset className="space-y-1 rounded-lg border border-border p-3">
              <legend className="px-1 font-bold">{t.select}</legend>
              {CONTRIBUTION_FIELDS.map((field) => (
                <label key={field} className="flex min-h-9 items-center gap-2">
                  <input type="checkbox" checked={selected.includes(field)} onChange={(event) => {
                    setSelected(event.target.checked ? [...selected, field] : selected.filter((value) => value !== field));
                  }} />
                  {t.fields[field]}
                </label>
              ))}
            </fieldset>
          )}
          {preview && (
            <dl className="space-y-2 rounded-lg bg-surface-sunken p-3">
              {CONTRIBUTION_FIELDS.filter((field) => values[field] !== undefined).map((field) => (
                <div key={field} className="flex flex-wrap justify-between gap-x-3">
                  <dt>{t.fields[field]}</dt><dd className="font-bold">{values[field]}</dd>
                </div>
              ))}
            </dl>
          )}
          {receipt ? (
            <>
              <p className="text-sm">{t.consequence}</p>
              <button className={secondaryButton} onClick={revoke}>{t.revoke}</button>
            </>
          ) : editing ? (
            <div className="flex flex-wrap gap-2">
              <button className={primaryButton} disabled={!selected.length} onClick={() => { grant(selected); setEditing(false); }}>{t.grant}</button>
              <button className={secondaryButton} onClick={() => setEditing(false)}>{t.cancel}</button>
            </div>
          ) : (
            <button className={primaryButton} onClick={() => { setSelected([]); setEditing(true); }}>{t.preview}</button>
          )}
        </section>
        <section className="rounded-lg border border-border p-5">
          <h2 className="text-base font-bold">{t.history}</h2>
          {!history.length ? <p className="mt-2">{t.empty}</p> : (
            <ul className="mt-2 divide-y divide-border">
              {history.map(({ id, action, at, receipt: recorded }) => (
                <li key={id} className="space-y-1 py-2">
                  <p><strong>{t[action]}</strong> · <time dateTime={at}>{date.format(new Date(at))}</time></p>
                  <p className="text-sm">{t.actor} · {recorded.version}</p>
                  <p className="text-sm">{recorded.fields.map((field) => t.fields[field]).join(', ')}</p>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>
    </Page>
  );
}
