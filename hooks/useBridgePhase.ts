import { useEffect, useState } from 'react';
import { bridgePhaseAtLeast, type BridgePhase } from '@/services/sync';

/**
 * True once the server's Swimlane bridge rollout has reached `phase`
 * (SWIMLANE_INTEGRATION_PLAN.md §7). False until the stored value has been
 * read, so a gated control never flashes on and off again.
 */
export function useBridgePhaseAtLeast(phase: BridgePhase): boolean {
  const [reached, setReached] = useState(false);
  useEffect(() => {
    let cancelled = false;
    bridgePhaseAtLeast(phase).then(value => { if (!cancelled) setReached(value); });
    return () => { cancelled = true; };
  }, [phase]);
  return reached;
}

type NumberedJob = {
  projectNumber?: string | null;
  projectId?: string | null;
  linkLaterAt?: string | null;
};

/**
 * What to show where a job's number goes. From 1b a job waiting for its
 * project reads "Link later" (the server stamps `linkLaterAt`); otherwise the
 * number, as before. PUWER jobs only — never CE projects.
 */
export function jobNumberLabel(job: NumberedJob, linkLaterOn: boolean): string {
  if (linkLaterOn && job.linkLaterAt && !job.projectId) return 'Link later';
  return job.projectNumber ?? '';
}
