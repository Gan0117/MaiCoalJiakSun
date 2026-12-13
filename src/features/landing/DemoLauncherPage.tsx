/**
 * Guided demo launcher (§6.01, FR-001/108). Each example loads a labelled
 * sample project in one click; reset clears demo session data only after
 * confirmation.
 */
import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { ArrowRight, BarChart3, Building2, Factory, Gauge, PlayCircle, RotateCcw } from 'lucide-react';
import { BrandMark } from '@/components/brand/BrandMark';
import { Button, ButtonLink } from '@/components/ui/Button';
import { Dialog } from '@/components/ui/Dialog';
import { Badge } from '@/components/ui/Badge';
import { BRAND } from '@/app/brand';
import type { Role } from '@/contracts/domain';
import { useProjects } from '@/stores/projects';
import { resetDemo } from '@/stores/reset';
import { useSession } from '@/stores/session';

const EXAMPLES: { id: string; icon: typeof Factory; title: string; body: string; role: Role; projectId: string | null; to: string; steps: string[] }[] = [
  { id: 'existing', icon: Factory, title: 'Existing SME', body: 'Kulai precision-parts factory with 12 months of bills and a rented roof.', role: 'BUSINESS', projectId: 'PROJ-A', to: '/app/assessment', steps: ['Assessment', 'Studio', 'Finance', 'Adoption'] },
  { id: 'future', icon: Building2, title: 'Future development', body: 'A planned Sedenak plot with low, base and high demand cases.', role: 'BUSINESS', projectId: 'PROJ-B', to: '/app/assessment', steps: ['Assessment', 'Policy', 'Studio'] },
  { id: 'installed', icon: Gauge, title: 'Installed system', body: 'A 200 kWp system one year after commissioning, with a performance gap to diagnose.', role: 'BUSINESS', projectId: 'PROJ-C', to: '/app/monitor', steps: ['Monitor', 'Diagnosis', 'Revision'] },
  { id: 'irda', icon: BarChart3, title: 'IRDA regional analyst', body: 'Aggregate adoption barriers across the region. No single company is identifiable.', role: 'REGIONAL', projectId: null, to: '/regional', steps: ['Overview', 'Barrier map', 'Interventions'] },
];

export default function DemoLauncherPage() {
  const nav = useNavigate();
  const setRole = useSession((s) => s.setRole);
  const startTour = useSession((s) => s.startTour);
  const setActive = useProjects((s) => s.setActive);
  const [confirmReset, setConfirmReset] = useState(false);
  const [done, setDone] = useState(false);
  useEffect(() => {
    document.title = `Guided demo · ${BRAND.name}`;
  }, []);

  return (
    <div className="min-h-full bg-surface-sunken text-ink">
      <header className="mx-auto flex max-w-[1100px] items-center justify-between gap-4 px-4 py-4 sm:px-8">
        <BrandMark />
        <ButtonLink to="/app/explore" variant="ghost">Back to workspace</ButtonLink>
      </header>
      <main className="mx-auto max-w-[1100px] px-4 pb-16 sm:px-8">
        <Badge tone="sim">Prototype mode · synthetic data</Badge>
        <h1 className="mt-3 text-3xl font-bold tracking-tight">Pick an example to explore</h1>
        <div className="mt-6 grid gap-4 md:grid-cols-2">
          {EXAMPLES.map((ex) => (
            <div key={ex.id} className="flex flex-col rounded-xl border border-border bg-surface p-5">
              <div className="flex items-center gap-3">
                <span className="grid h-10 w-10 place-items-center rounded-lg bg-accent-soft text-accent-strong"><ex.icon className="h-5 w-5" aria-hidden /></span>
                <div className="text-lg font-semibold">{ex.title}</div>
              </div>
              <p className="mt-2 text-sm text-muted">{ex.body}</p>
              <ol className="mt-4 flex flex-wrap items-center gap-1.5 text-xs text-muted">
                {ex.steps.map((s, i) => (
                  <li key={s} className="flex items-center gap-1.5">
                    <span className="rounded-full bg-surface-sunken px-2 py-1">{s}</span>
                    {i < ex.steps.length - 1 && <ArrowRight className="h-3 w-3" aria-hidden />}
                  </li>
                ))}
              </ol>
              <Button
                variant="primary"
                className="mt-5 self-start"
                icon={<ArrowRight className="h-4 w-4" />}
                onClick={() => {
                  setRole(ex.role);
                  if (ex.projectId) setActive(ex.projectId);
                  nav(ex.to);
                }}
              >
                Open example
              </Button>
            </div>
          ))}
        </div>
        <div className="mt-8 flex flex-wrap items-center gap-3">
          <Button icon={<PlayCircle className="h-4 w-4" />} onClick={() => { setActive('PROJ-A'); startTour(); nav('/app/explore'); }}>Take the guided tour</Button>
          <Button variant="ghost" icon={<RotateCcw className="h-4 w-4" />} onClick={() => setConfirmReset(true)}>Reset demo data</Button>
          {done && <span role="status" className="text-sm text-success">Demo data cleared.</span>}
        </div>
      </main>
      <Dialog
        open={confirmReset}
        onClose={() => setConfirmReset(false)}
        title="Reset demo data?"
        description="Clears drafts, approvals and settings saved in this browser for the demo. Nothing else is affected."
        footer={
          <>
            <Button onClick={() => setConfirmReset(false)}>Cancel</Button>
            <Button variant="danger" onClick={() => { resetDemo(); setConfirmReset(false); setDone(true); }}>Reset</Button>
          </>
        }
      />
    </div>
  );
}
