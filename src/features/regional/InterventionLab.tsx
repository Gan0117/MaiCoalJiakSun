import { useState } from 'react';
import { create } from 'zustand';
import { registerReset } from '@/stores/reset';
import { useSession } from '@/stores/session';
import { usePrivacy } from '../privacy/privacyStore';
import type { RegionalFilter } from './aggregate';
import { runPlan } from './demoRegionalService';
import { barriers, brief, defaults, type Plan } from './intervention';
import { regionalCopy } from './regionalCopy';

// Save assumptions only. Recompute every comparison under current consent and filters.
const usePlans = create<{ name: string; plan: Plan }[]>(() => []);
registerReset('p05:plans', () => usePlans.setState([], true));

export function InterventionLab({ filter }: { filter: RegionalFilter }) {
  const lang = useSession(s => s.lang);
  const ms = lang === 'ms';
  const t = regionalCopy[lang];
  const receipt = usePrivacy(s => s.receipt);
  const [plan, set] = useState(defaults);
  const [name, rename] = useState('');
  const saved = usePlans();
  const result = runPlan(filter, receipt, plan);
  if (!result) return <p className="regional-card">{t.insufficient}</p>;
  const { total, reached, newlyReady, capacity, allocated, baseline, before, remaining } = result;
  const format = (n: number) => n.toLocaleString('en-MY');
  const half = runPlan(filter, receipt, { ...plan, budget: Math.floor(plan.budget/2) });
  function slider(key: keyof Plan, label: string, max: number, step = 1, min = 0) {
    return <label className="rp-control">{label}
      <strong>{format(plan[key])}</strong>
      <input type="range" min={min} max={max} step={step} value={plan[key]}
        onChange={e => set({ ...plan, [key]: Number(e.target.value) })} />
    </label>;
  }
  return <>
    <div className="regional-charts rp-lab">
      <section className="regional-card">
        <h2>{ms ? 'Apakah bantuan yang diperlukan?' : 'What support can we offer?'}</h2>
        {slider('budget', ms ? 'Bajet (RM)' : 'Funding budget (RM)', 250000, 5000)}
        <p>{ms ? 'Geran setiap projek' : 'Grant per business'} · RM {format(plan.cap)}</p>
        {(['mediation', 'advisory', 'inspections'] as const).map((key, i) =>
          <label className="rp-toggle" key={key}>
            <input type="checkbox" checked={plan[key] > 0}
              onChange={e => set({ ...plan, [key]: e.target.checked ? [4,4,2][i] : 0 })} />
            {(ms ? ['Mediasi tuan tanah','Nasihat dasar','Pemeriksaan teknikal'] :
              ['Landlord mediation','Policy advice','Site inspections'])[i]}
          </label>)}
        <details className="rp-gap">
          <summary>{ms ? 'Tetapan terperinci' : 'Adjust grant and service limits'}</summary>
          {slider('cap', ms ? 'Geran (RM)' : 'Grant size (RM)', 50000, 5000, 5000)}
          {slider('mediation', ms ? 'Mediasi' : 'Mediation slots', 10)}
          {slider('advisory', ms ? 'Nasihat' : 'Advisory slots', 10)}
          {slider('effectiveness', ms ? 'Keberkesanan (%)' : 'Advisory success (%)', 100, 5)}
          {slider('inspections', ms ? 'Pemeriksaan' : 'Inspections', 10)}
        </details>
      </section>
      <section className="regional-card">
        <div className="rp-result" aria-live="polite">
          <div><strong>+{newlyReady}</strong>{ms ? 'Baharu bersedia' : 'More businesses ready to decide'}</div>
          <div><strong>{format(capacity)} kWp</strong>{ms ? 'Potensi tambahan' : 'Potential solar capacity'}</div>
        </div>
        <p>{ms ? 'Simulasi kesediaan sahaja. Tiada jaminan pemasangan.' : 'A business is ready when all its reported barriers are cleared. Actual installations may differ.'}</p>
        <dl>
          {[
            [ms ? 'Bersedia sebelum → selepas' : 'Ready before → after', baseline + ' → ' + (baseline + newlyReady) + ' / ' + total],
            [ms ? 'Organisasi dibantu' : 'Unique organisations helped', reached],
            [ms ? 'Dibantu tetapi masih terhalang' : 'Helped but still blocked', reached - newlyReady],
            [ms ? 'Dana diperuntukkan' : 'Funding allocated', 'RM ' + format(allocated)],
          ].map(([label,value]) => <div key={label} className="regional-overlap"><dt>{label}</dt><dd>{value}</dd></div>)}
        </dl>
        <h2 className="rp-gap">{ms ? 'Baki halangan' : 'Remaining barriers'}</h2>
        <ul className="regional-chart">{barriers.map(key => <li key={key} className="regional-chart-row">
          <span>{t.barrierLabels[key]}</span><strong>{before[key]} → {remaining[key]}</strong>
          <div className="regional-track"><span style={{ width: 100 * remaining[key] / Math.max(1,...Object.values(before)) + '%' }}/></div>
        </li>)}</ul>
        <p className="rp-gap">{ms ? 'Dengan separuh bajet, bilangan baharu bersedia' : 'Newly ready at half the funding budget'} · <b>{half?.newlyReady}</b></p>
      </section>
    </div>
    <details className="regional-card rp-gap">
      <summary>{ms ? 'Simpan, banding atau eksport' : 'Save, compare or export scenarios'}</summary>
      <p>{ms ? 'Andaian disimpan untuk sesi ini dan dikira semula mengikut penapis serta persetujuan terkini.' : 'Saved assumptions last for this session. Results use current filters and consent.'}</p>
      <div className="rp-row">
        <input maxLength={48} aria-label={ms ? 'Nama senario' : 'Scenario name'} placeholder={ms ? 'Nama senario' : 'Scenario name'} value={name} onChange={e => rename(e.target.value)} />
        <button disabled={!name.trim() || saved.some(s => s.name === name.trim())}
          onClick={() => { usePlans.setState([...saved,{ name: name.trim(), plan }], true); rename(''); }}>{ms ? 'Simpan' : 'Save scenario'}</button>
        <a className="regional-button" download="irda-simulation.json" href={'data:application/json;charset=utf-8,' + encodeURIComponent(brief(filter, plan, result) ?? '')}>{ms ? 'Eksport simulasi' : 'Export scenario'}</a>
      </div>
      {saved.map(item => {
        const other = runPlan(filter, receipt, item.plan);
        return other && <div className="rp-row" key={item.name}>
          <button onClick={() => set(item.plan)}>{item.name}</button>
          <span>RM {format(other.allocated)} · +{other.newlyReady} {ms ? 'bersedia' : 'ready'} · {other.capacity} kWp</span>
          <button onClick={() => usePlans.setState(saved.filter(s => s !== item), true)}>{ms ? 'Padam' : 'Remove'}</button>
        </div>;
      })}
      <p className="rp-gap">{ms ? 'Hanya rekod dengan tahap, halangan dan kapasiti disertakan. Geran penuh dan slot mengikut turutan data. Setiap slot menyelesaikan satu halangan. Kejayaan nasihat dibundarkan ke bawah. Kos perkhidmatan tidak termasuk.' :
        'Only records sharing stage, barriers and capacity qualify. Full grants and service slots follow demo record order. Each clears one matching blocker. Advisory successes round down. Service costs are excluded.'}</p>
    </details>
  </>;
}
