import { useEffect, useState } from 'react';
import { services } from '@/services';
import { useSession } from '@/stores/session';
import type { FixtureFutureDemandCase } from '@/contracts/fixture';

type Estimate = Pick<FixtureFutureDemandCase, 'demandKwh' | 'capacityKwp' | 'renewableSharePct' | 'surplusKwh'>;

export function Development() {
  const ms = useSession(s => s.lang) === 'ms';
  const developer = useSession(s => s.role) === 'DEVELOPER';
  const [cases, set] = useState<Estimate[]>();
  const [attempt, retry] = useState(0);
  useEffect(() => {
    let active = true;
    set(undefined);
    services.getFutureDemandCases('PROJ-B').then(rows => {
      if (active) set(rows.map(({ demandKwh, capacityKwp, renewableSharePct, surplusKwh }) =>
        ({ demandKwh, capacityKwp, renewableSharePct, surplusKwh })));
    }).catch(() => { if (active) set([]); });
    return () => { active = false; };
  }, [attempt]);
  const names = ms ? ['Rendah','Asas','Tinggi'] : ['Low','Base','High'];
  return <section className="regional-card rp-gap">
    <h2>{developer ? 'EBP9 · ' : ''}{ms ? 'Cadangan pembuatan' : 'Proposed manufacturing development'}</h2>
    <p>{ms ? 'Sumber: model penilaian demo · Sasaran 2029 · Tiada bacaan sebenar' : 'Shared demo assessment · Target commissioning 2029 · No actual readings'}</p>
    {!cases ? <p role="status">{ms ? 'Memuatkan…' : 'Loading…'}</p> : cases.length !== 3 ?
      <button className="regional-button" onClick={() => retry(attempt+1)}>{ms ? 'Cuba lagi' : 'Estimates unavailable · Retry'}</button> :
      <div className="rp-cases">{cases.map((row,i) => <article key={names[i]}>
        <h3>{names[i]}</h3><strong>{(row.demandKwh/1000).toLocaleString('en-MY')} MWh</strong>
        <p>{ms ? 'Anggaran permintaan tahunan' : 'Estimated annual demand'}</p>
        <dl>
          <div className="regional-overlap"><dt>{ms ? 'Kapasiti' : 'Candidate PV'}</dt><dd>{row.capacityKwp} kWp</dd></div>
          <div className="regional-overlap"><dt>{ms ? 'Tenaga boleh baharu' : 'Renewable share'}</dt><dd>{row.renewableSharePct.toFixed(1)}%</dd></div>
          <div className="regional-overlap"><dt>{ms ? 'Lebihan tahunan' : 'Annual surplus'}</dt><dd>{row.surplusKwh/1000} MWh</dd></div>
        </dl>
      </article>)}</div>}
    <p className="rp-gap">{ms ? 'Semak teduhan bangunan bersebelahan dan permintaan serentak sebelum mencadangkan perkongsian tenaga. Bukti masih belum mencukupi.' :
      'Check shading from the proposed neighbouring block and matching daytime demand before considering shared energy. Eligibility remains unverified.'}</p>
  </section>;
}
