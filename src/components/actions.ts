import { toast } from 'sonner';
import { saveReminder } from '../state/reminder';
import type { Plan } from '../engine';
import { download, planToFile } from '../state/transfer';
import { useStore } from '../state/store';

export function exportPlan(plan: Plan) {
  const { checkIns, decisions } = useStore.getState();
  download(`financial-plan-${plan.asOf}.json`, planToFile(plan, { checkIns, decisions }));
  toast.success('Saved a copy of your plan. The file is not encrypted, so keep it private.');
}

/** Runs a change to the user's own plan and offers to take it back (U4). */
export function withUndo(message: string, change: () => void) {
  const { plan, rough, needsBalances, checkIns, decisions } = useStore.getState();
  change();
  if (!plan) {
    toast.success(message);
    return;
  }
  // Only the latest change can be taken back safely, so only that one is offered.
  toast.dismiss();
  toast(message, {
    duration: 10_000,
    action: {
      label: 'Undo',
      onClick: () =>
        useStore.setState({ plan, rough, needsBalances, checkIns, decisions, preview: null }),
    },
  });
}

export function remind() {
  saveReminder();
  toast.success('Open the downloaded file to add the reminder to your calendar.');
}
