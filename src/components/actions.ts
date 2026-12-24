import { toast } from 'sonner';
import type { Plan } from '../engine';
import { download, planToFile } from '../state/transfer';
import { useStore } from '../state/store';

export function exportPlan(plan: Plan) {
  download(`financial-plan-${plan.asOf}.json`, planToFile(plan, useStore.getState().checkIns));
  toast.success('Saved a copy of your plan. The file is not encrypted, so keep it private.');
}

/** Runs a change to the user's own plan and offers to take it back (U4). */
export function withUndo(message: string, change: () => void) {
  const { plan, rough, needsBalances, checkIns } = useStore.getState();
  change();
  if (!plan) {
    toast.success(message);
    return;
  }
  toast(message, {
    duration: 10_000,
    action: {
      label: 'Undo',
      onClick: () => useStore.setState({ plan, rough, needsBalances, checkIns, preview: null }),
    },
  });
}
