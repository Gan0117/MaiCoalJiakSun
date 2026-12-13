import { useEffect, useRef, useState } from 'react';
import {
  ArrowRight, Building2, Check, Clock3, FileText, FlaskConical, Landmark, LockKeyhole,
  Network, ShieldCheck, Users,
} from 'lucide-react';
import { Page } from '@/components/layout/Page';
import { useSession } from '@/stores/session';
import {
  CONTRIBUTION_FIELDS, projectContribution, type ContributionField, type RegionalContribution,
} from './consent';
import { GrantHistory } from './GrantHistory';
import { privacyCopy } from './privacyCopy';
import { usePrivacy } from './privacyStore';
import './privacy.css';

// Safe subset of the canonical EnerPathAI synthetic consent example.
const demoContribution: RegionalContribution = {
  zoneId: 'ZONE-KULAI', period: '2026-12-DEMO', stage: 'IMPLEMENTED', capacityKwp: 100, barrierCategory: [],
};

const choiceOrder: readonly ContributionField[] = ['period', ...CONTRIBUTION_FIELDS.filter((field) => field !== 'period')];
const privateIcons = [Building2, FileText, Landmark];

export default function PrivacyPage() {
  const lang = useSession((state) => state.lang);
  const role = useSession((state) => state.role);
  const setRole = useSession((state) => state.setRole);
  const t = privacyCopy[lang];

  if (role === 'BUSINESS' || role === 'DEVELOPER') return <PrivacyWorkspace />;
  return (
    <Page title={t.title} layout="full" className="privacy-workspace">
      <div className="privacy-layout">
        <section className="privacy-card">
          <header className="privacy-card-heading">
            <span className="privacy-icon"><LockKeyhole size={22} aria-hidden="true" /></span>
            <div><h2>{t.ownerOnly}</h2><p>{t.ownerOnlyDetail}</p></div>
          </header>
          <div className="privacy-actions">
            <button className="privacy-button privacy-primary" type="button" onClick={() => setRole('BUSINESS')}>
              {t.ownerDemo}<ArrowRight size={17} aria-hidden="true" />
            </button>
          </div>
        </section>
      </div>
    </Page>
  );
}

function PrivacyWorkspace() {
  const lang = useSession((state) => state.lang);
  const t = privacyCopy[lang];
  const { receipt, history, grant, revoke } = usePrivacy();
  const [editing, setEditing] = useState(false);
  const [selected, setSelected] = useState<ContributionField[]>([]);
  const focusOnChange = useRef(false);
  const actionHeading = useRef<HTMLHeadingElement>(null);
  const choiceField = useRef<HTMLInputElement>(null);
  const canShare = selected.includes('period');
  const sharing = receipt?.fields.includes('period') ?? false;
  const statusTitle = sharing ? t.on : receipt ? t.incomplete : t.off;
  const statusDetail = sharing ? t.onDetail : receipt ? t.incompleteDetail : t.offDetail;
  const preview = projectContribution(demoContribution, receipt?.fields ?? (editing ? selected : undefined));
  const locale = lang === 'ms' ? 'ms-MY' : 'en-MY';
  const timestamp = new Intl.DateTimeFormat(locale, {
    dateStyle: 'medium', timeStyle: 'short', timeZone: 'Asia/Kuala_Lumpur',
  });
  const demoPeriod = new Intl.DateTimeFormat(locale, { month: 'long', year: 'numeric', timeZone: 'UTC' })
    .format(new Date('2026-12-01T00:00:00Z'));
  const values: Partial<Record<ContributionField, string>> = preview ? {
    zoneId: preview.zoneId && t.zone,
    period: preview.period && demoPeriod,
    stage: preview.stage && t.stage,
    capacityKwp: preview.capacityKwp === undefined ? undefined : `${new Intl.NumberFormat(locale).format(preview.capacityKwp)} kWp`,
    barrierCategory: preview.barrierCategory && t.none,
  } : {};

  useEffect(() => {
    if (!focusOnChange.current) return;
    focusOnChange.current = false;
    (editing ? choiceField.current : actionHeading.current)?.focus();
  }, [editing, receipt]);

  return (
    <Page title={t.title} layout="full" className="privacy-workspace">
      <div className="privacy-layout">
        <header className="privacy-heading">
          <div>
            <p className="privacy-page-title" aria-hidden="true">{t.title}</p>
            <p className="privacy-intro">{t.intro}</p>
          </div>
          <span className="privacy-demo"><FlaskConical size={15} aria-hidden="true" />{t.demo}</span>
        </header>

        <section className="privacy-hero" aria-labelledby="privacy-status-title">
          <div className="privacy-hero-copy">
            <p className="privacy-status-label"><span aria-hidden="true" />{t.status}</p>
            <div role="status">
              <h2 id="privacy-status-title">{statusTitle}</h2>
              <p>{statusDetail}</p>
            </div>
          </div>
          <div className="privacy-orbit" aria-hidden="true">
            <div className="privacy-lock"><ShieldCheck size={51} /></div>
            <div className="privacy-orbit-node privacy-orbit-document"><FileText size={20} /></div>
            <div className="privacy-orbit-node privacy-orbit-group"><Network size={21} /></div>
          </div>
        </section>

        <div className="privacy-columns">
          <div className="privacy-main">
            <section className="privacy-card privacy-contribution" aria-labelledby="privacy-contribution-title">
              <header className="privacy-card-heading">
                <span className="privacy-icon"><Network size={22} aria-hidden="true" /></span>
                <div>
                  <h2 id="privacy-contribution-title" tabIndex={-1} ref={actionHeading}>{t.regional}</h2>
                  <p>{t.regionalIntro}</p>
                </div>
              </header>

              <dl className="privacy-facts">
                <div><dt>{t.recipient}</dt><dd>{t.planner}</dd></div>
                <div><dt>{t.view}</dt><dd>{t.totals}</dd></div>
              </dl>

              {editing && (
                <form className="privacy-form" onSubmit={(event) => {
                  event.preventDefault();
                  if (!canShare) return;
                  focusOnChange.current = true;
                  grant(selected);
                  setEditing(false);
                }}>
                  <fieldset>
                    <legend>{t.select}</legend>
                    <p id="privacy-choice-instructions" className="privacy-help">{t.selectDetail}</p>
                    <div className="privacy-options">
                      {choiceOrder.map((field) => {
                        const [label, detail] = t.fields[field];
                        const checked = selected.includes(field);
                        return (
                          <label key={field} className="privacy-option" data-checked={checked}>
                            <input
                              ref={field === 'period' ? choiceField : undefined}
                              type="checkbox"
                              required={field === 'period'}
                              aria-describedby={field === 'period' ? 'privacy-choice-instructions' : undefined}
                              checked={checked}
                              onChange={(event) => {
                                setSelected(event.target.checked ? [...selected, field] : selected.filter((value) => value !== field));
                              }}
                            />
                            <span><strong>{label}</strong><small>{detail}</small></span>
                            {field === 'period' && <span className="privacy-required">{t.required}</span>}
                          </label>
                        );
                      })}
                    </div>
                  </fieldset>

                  <section className="privacy-preview" aria-labelledby="privacy-preview-title">
                    <h3 id="privacy-preview-title">{t.preview}</h3>
                    <p className="privacy-help">{t.previewDetail}</p>
                    {preview ? (
                      <dl>
                        {choiceOrder.filter((field) => values[field] !== undefined).map((field) => (
                          <div key={field}><dt>{t.fields[field][0]}</dt><dd>{values[field]}</dd></div>
                        ))}
                      </dl>
                    ) : <p className="privacy-preview-empty">{t.emptyPreview}</p>}
                  </section>

                  <div className="privacy-actions">
                    <button className="privacy-button privacy-primary" type="submit" disabled={!canShare}>
                      <Check size={17} aria-hidden="true" />{t.consent}
                    </button>
                    <button className="privacy-button privacy-secondary" type="button" onClick={() => {
                      focusOnChange.current = true;
                      setEditing(false);
                    }}>{t.cancel}</button>
                  </div>
                </form>
              )}

              {receipt && (
                <div className="privacy-active-scope">
                  <h3>{t.activeScope}</h3>
                  <ul className="privacy-tags">
                    {choiceOrder.filter((field) => receipt.fields.includes(field)).map((field) => (
                      <li key={field}><Check size={14} aria-hidden="true" />{t.fields[field][0]}</li>
                    ))}
                  </ul>
                  <p className="privacy-help">{t.consequence}</p>
                  <button className="privacy-button privacy-secondary" type="button" onClick={() => {
                    focusOnChange.current = true;
                    revoke();
                  }}>{t.revoke}</button>
                </div>
              )}

              {!receipt && !editing && (
                <div className="privacy-start">
                  <button className="privacy-button privacy-primary" type="button" onClick={() => {
                    focusOnChange.current = true;
                    setSelected([]);
                    setEditing(true);
                  }}>{t.previewButton}<ArrowRight size={17} aria-hidden="true" /></button>
                  <p className="privacy-help">{t.local}</p>
                </div>
              )}
            </section>

            <GrantHistory />
            <section className="privacy-card privacy-history" aria-labelledby="privacy-history-title">
              <header className="privacy-card-heading">
                <span className="privacy-icon privacy-icon-neutral"><Clock3 size={21} aria-hidden="true" /></span>
                <div>
                  <h2 id="privacy-history-title">{t.history}</h2>
                  <p>{t.historyIntro}</p>
                </div>
              </header>
              {!history.length ? <p className="privacy-history-empty">{t.emptyHistory}</p> : (
                <ol className="privacy-events">
                  {history.map(({ id, action, at, receipt: recorded }) => (
                    <li key={id}>
                      <span className="privacy-event-dot" aria-hidden="true" />
                      <div>
                        <div className="privacy-event-heading">
                          <strong>{t[action]}</strong>
                          <time dateTime={at}>{timestamp.format(new Date(at))}</time>
                        </div>
                        <p>{t.actor} · {recorded.version}</p>
                        <p>{recorded.fields.map((field) => t.fields[field][0]).join(', ')}</p>
                      </div>
                    </li>
                  ))}
                </ol>
              )}
            </section>
          </div>

          <aside className="privacy-card privacy-protections" aria-labelledby="privacy-protections-title">
            <header className="privacy-card-heading">
              <span className="privacy-icon privacy-icon-neutral"><LockKeyhole size={21} aria-hidden="true" /></span>
              <h2 id="privacy-protections-title">{t.privateTitle}</h2>
            </header>
            <ul className="privacy-private-list">
              {t.privateItems.map(([label, detail], index) => {
                const Icon = privateIcons[index];
                return <li key={label}><Icon size={19} aria-hidden="true" /><span><strong>{label}</strong><small>{detail}</small></span></li>;
              })}
            </ul>
            <div className="privacy-threshold">
              <Users size={19} aria-hidden="true" />
              <div><h3>{t.protection}</h3><p>{t.protectionDetail}</p></div>
            </div>
          </aside>
        </div>
      </div>
    </Page>
  );
}
