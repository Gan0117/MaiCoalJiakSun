import { InfoTip } from '@/components/ui/InfoTip';
import { RefreshCw } from 'lucide-react';
import { SimulationBanner } from '@/components/evidence/SimulationBanner';
import { Button } from '@/components/ui/Button';
import type { PolicyDraft } from '@/domain/policy/versions';

export function PolicyImpactNotice({
  updates,
  stale,
  onApply,
}: {
  updates: PolicyDraft[];
  stale?: boolean;
  onApply?: () => void;
}) {
  if (updates.length === 0 && !stale) return null;

  return (
    <SimulationBanner
      kind="warning"
      action={
        onApply && updates.length > 0 ? (
          <Button size="sm" variant="secondary" icon={<RefreshCw size={13} />} onClick={onApply}>
            Apply successor &amp; re-evaluate
          </Button>
        ) : undefined
      }
    >
      <div className="flex items-center gap-1.5 font-medium">
        {updates.length > 0
          ? `New policy version available (${updates.map((u) => `${u.baseVersionId} → ${u.version.id}`).join(', ')})`
          : 'Results out of date'}
        <InfoTip className="text-current opacity-70">
          Historical approved snapshots remain preserved. Applying a successor updates only the active draft and triggers deterministic re-evaluation.
        </InfoTip>
      </div>
    </SimulationBanner>
  );
}
