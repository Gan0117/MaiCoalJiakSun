import { InfoTip } from '@/components/ui/InfoTip';
import { Link, useLocation, useSearchParams } from 'react-router-dom';

import { InterventionLab } from './InterventionLab';
import { Development } from './Development';
import './planning.css';
import { lazy, Suspense, useMemo } from 'react';
import { ArrowRight, BarChart3, Download, LockKeyhole, ShieldCheck, Sun, Users, Zap } from 'lucide-react';
import { Page } from '@/components/layout/Page';
import { useSession } from '@/stores/session';
import { usePrivacy } from '../privacy/privacyStore';
import { DEMO_PERIOD, regionalAggregateCsv, type RegionalFilter } from './aggregate';
import { getDemoRegionalAggregate } from './demoRegionalService';
import { defaultRegionalFilter, regionalCopy } from './regionalCopy';
import './regionalOverview.css';

const RegionalMap = lazy(() => import('./RegionalMap').then(m => ({ default: m.RegionalMap })));

const tabs = [
  ['', 'Overview', 'Gambaran'],
  ['/map', 'Barrier map', 'Peta halangan'],
  ['/interventions', 'Intervention Lab', 'Makmal intervensi'],
  ['/development', 'Development', 'Pembangunan'],
] as const;

export default function RegionalOverviewPage() {
  const { pathname, search } = useLocation();
  const current = pathname.replace(/\/$/, '').toLowerCase();
  const development = current === '/regional/development';

  const tab = tabs.find(([path]) => current === '/regional' + path) ?? tabs[0];
  const role = useSession((s) => s.role);
  const lang = useSession((s) => s.lang);
  const label = lang === 'ms' ? 2 : 1;
  const setRole = useSession((s) => s.setRole);
  const t = regionalCopy[lang];

  return (
    <Page title={tab === tabs[0] ? t.title : tab[label]} layout="full" className="regional-workspace">
      <div className="regional-layout">
        <header className="regional-header">
          <div>
            <p className="regional-title" aria-hidden="true">{tab === tabs[0] ? t.title : 'IRDA · ' + tab[label]}</p>
          </div>
          <span className="regional-demo"><span aria-hidden="true" />{t.demo}</span>
        </header>
        <nav className="rp-tabs" aria-label="IRDA">
          {tabs.filter(item => item[0] !== '/development' || role === 'DEVELOPER').map(item => <Link key={item[0]} aria-current={item === tab ? 'page' : undefined}
            to={'/regional' + item[0] + search}>{item[label]}</Link>)}
        </nav>
        {development && role === 'DEVELOPER' ? <Development /> :
        development ? <section className="regional-card regional-gate"><button className="regional-button" onClick={() => setRole('DEVELOPER')}>{lang === 'ms' ? 'Pratonton sebagai pemaju' : 'Preview as developer'}</button></section> :
        role === 'REGIONAL' ? <Overview section={tab[0]} /> : (
          <section className="regional-card regional-gate">
            <span className="regional-icon"><LockKeyhole size={24} aria-hidden="true" /></span>
            <div><h2 className="flex items-center gap-1.5">{t.access}<InfoTip>{t.accessDetail}</InfoTip></h2></div>
            <button className="regional-button regional-button-primary" type="button" onClick={() => setRole('REGIONAL')}>
              {t.switchRole}<ArrowRight size={17} aria-hidden="true" />
            </button>
          </section>
        )}
      </div>
    </Page>
  );
}

function Overview({ section }: { section: string }) {
  const lang = useSession((s) => s.lang);
  const receipt = usePrivacy((s) => s.receipt);
  const t = regionalCopy[lang];
  const [params, update] = useSearchParams();
  const filter = useMemo<RegionalFilter>(() => {
    const zoneId = params.get('zone');
    const segment = params.get('group');
    return {
      zoneId: zoneId === 'ZONE-KULAI' || zoneId === 'ZONE-SEDENAK' ? zoneId : 'ALL',
      segment: segment === 'GENERAL' || segment === 'SMALL_TEST' ? segment : 'ALL',
    };
  }, [params]);
  function setFilter(next: RegionalFilter) {
    update({ zone: next.zoneId, group: next.segment }, { replace: true });
  }
  const aggregate = useMemo(() => getDemoRegionalAggregate(filter, receipt), [filter, receipt]);
  const locale = lang === 'ms' ? 'ms-MY' : 'en-MY';
  const numbers = new Intl.NumberFormat(locale);
  const period = new Intl.DateTimeFormat(locale, { month: 'long', year: 'numeric', timeZone: 'UTC' })
    .format(new Date(`${DEMO_PERIOD.slice(0, 7)}-01T00:00:00Z`));

  function exportCsv() {
    const csv = regionalAggregateCsv(aggregate);
    if (!csv) return;
    const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
    const link = document.createElement('a');
    link.href = url;
    link.download = `irda-demo-${aggregate.zoneId.toLowerCase()}-${aggregate.segment.toLowerCase()}.csv`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 0);
  }

  const stages = aggregate.status === 'available' ? aggregate.stages : null;
  const barriers = aggregate.status === 'available' ? aggregate.barriers : null;
  const stageRows = stages
    ? [stages.denominator, stages.feasible, stages.rfq, stages.financingArranged, stages.signed, stages.implemented]
      .map((count, index) => ({ label: t.stages[index], count }))
    : [];
  const barrierRows = barriers
    ? (Object.keys(t.barrierLabels) as (keyof typeof t.barrierLabels)[]).map((key) => ({
        label: t.barrierLabels[key], count: barriers.counts[key],
      }))
    : [];

  return (
    <>
      <section className="regional-toolbar" aria-label={`${t.zone} · ${t.segment}`}>
        <label>{t.zone}
          <select value={filter.zoneId} onChange={(event) => {
            setFilter({ ...filter, zoneId: event.target.value as RegionalFilter['zoneId'] });
          }}>
            {Object.entries(t.zones).map(([key, text]) => <option key={key} value={key}>{text}</option>)}
          </select>
        </label>
        <label>{t.segment}
          <select value={filter.segment} onChange={(event) => {
            setFilter({ ...filter, segment: event.target.value as RegionalFilter['segment'] });
          }}>
            {Object.entries(t.segments).map(([key, text]) => <option key={key} value={key}>{text}</option>)}
          </select>
        </label>
        {!section && <span className="rp-date">{period}</span>}
        {!section && <button className="regional-button" type="button" disabled={aggregate.status === 'suppressed'} onClick={exportCsv}>
          <Download size={17} aria-hidden="true" />{t.export}
        </button>}
      </section>

      {aggregate.status === 'suppressed' ? (
        <section className="regional-card regional-gate" role="status">
          <span className="regional-icon"><ShieldCheck size={24} aria-hidden="true" /></span>
          <div><h2>{t.hidden}</h2><p>{t.hiddenDetail}</p></div>
          <button className="regional-button" type="button" onClick={() => setFilter(defaultRegionalFilter)}>{t.reset}</button>
        </section>
      ) : (
        <>
          {section === '/map' ? <Suspense fallback={<p>…</p>}><RegionalMap filter={filter} setFilter={setFilter} /></Suspense> :
            section === '/interventions' ? <InterventionLab filter={filter} /> : <>
          <dl className="regional-metrics">
            {([
              { label: t.contributors, hint: t.contributorsHint, value: aggregate.groupCount, icon: Users },
              { label: t.feasible, hint: t.feasibleHint, value: stages?.feasible ?? null, base: stages?.denominator, icon: BarChart3 },
              { label: t.potential, hint: t.potentialHint, value: aggregate.potentialCapacityKwp, unit: 'kWp', icon: Sun },
              { label: t.implemented, hint: t.implementedHint, value: aggregate.implementedCapacityKwp, unit: 'kWp', icon: Zap },
            ]).map(({ label, hint, value, base, unit, icon: Icon }) => (
              <div className="regional-metric" key={label}>
                <dt><span className="regional-icon"><Icon size={19} aria-hidden="true" /></span>{label}</dt>
                <dd>
                  {value === null ? <span className="regional-unavailable">{t.unavailable}</span> : (
                    <>{numbers.format(value)}{base !== undefined && <small> / {numbers.format(base)}</small>}{unit && <small> {unit}</small>}</>
                  )}
                  <span className="regional-metric-hint">{value === null ? t.insufficient : hint}</span>
                </dd>
              </div>
            ))}
          </dl>

          <div className="regional-charts">
            <section className="regional-card regional-funnel">
              <h2 className="flex items-center gap-1.5">{t.funnel}<InfoTip>{t.funnelHint}</InfoTip></h2>
              {stages ? <Chart rows={stageRows} denominator={stages.denominator} numbers={numbers} /> : <p className="regional-chart-empty">{t.insufficient}</p>}
            </section>
            <section className="regional-card regional-barriers">
              <h2 className="flex items-center gap-1.5">{t.barriers}<InfoTip>{t.barriersHint}</InfoTip></h2>
              {barriers ? (
                <>
                  <Chart rows={barrierRows} denominator={barriers.denominator} numbers={numbers} />
                  <dl className="regional-overlap">
                    <dt>{t.overlap}</dt><dd>{numbers.format(barriers.withMultipleBarriers)} / {numbers.format(barriers.denominator)}</dd>
                  </dl>
                </>
              ) : <p className="regional-chart-empty">{t.insufficient}</p>}
            </section>
          </div>
          </>}
        </>
      )}

      <details className="rp-gap"><summary>{t.method}</summary><p>{t.methodDetail}</p></details>
    </>
  );
}

function Chart({ rows, denominator, numbers }: {
  rows: { label: string; count: number }[];
  denominator: number;
  numbers: Intl.NumberFormat;
}) {
  return (
    <ul className="regional-chart">
      {rows.map(({ label, count }) => (
        <li className="regional-chart-row" key={label}>
          <span>{label}</span>
          <strong>{numbers.format(count)} <span>/ {numbers.format(denominator)}</span></strong>
          <div className="regional-track" aria-hidden="true">
            <span style={{ width: `${(count / denominator) * 100}%` }} />
          </div>
        </li>
      ))}
    </ul>
  );
}
