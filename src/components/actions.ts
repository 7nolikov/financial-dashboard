import { toast } from 'sonner';
import { saveReminder } from '../state/reminder';
import type { Plan } from '../engine';
import { download, planToFile } from '../state/transfer';
import { NO_LIFE, type Life } from '../state/life';
import { shownPreview } from '../state/shown';
import { useStore } from '../state/store';

export function exportPlan(plan: Plan) {
  const { checkIns, decisions, life } = useStore.getState();
  download(`financial-plan-${plan.asOf}.json`, planToFile(plan, { checkIns, decisions, life }));
  toast.success('Saved a copy of your plan. The file is not encrypted, so keep it private.');
}

/** Runs a change to the user's own plan and offers to take it back (U4). */
export function withUndo(message: string, change: () => void) {
  const { plan, rough, needsBalances, checkIns, decisions, life } = useStore.getState();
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
        useStore.setState({
          plan,
          rough,
          needsBalances,
          checkIns,
          decisions,
          life,
          preview: null,
        }),
    },
  });
}

/** Changes the decisions on screen: someone's own, or those of the example they play with. */
export function changeLife(message: string | null, life: Life) {
  const { plan, preview: chosen, life: own, setLife } = useStore.getState();
  const preview = shownPreview(chosen, plan !== null);
  const before = preview ? (preview.life ?? NO_LIFE) : own;
  const put = (next: Life) => {
    if (preview) useStore.setState({ preview: { ...preview, life: next } });
    else setLife(next);
  };
  put(life);
  if (message === null) return;
  toast.dismiss();
  toast(message, {
    duration: 10_000,
    action: {
      label: 'Undo',
      onClick: () => {
        // Only while the same life is still on screen.
        if (useStore.getState().preview?.title === preview?.title) put(before);
      },
    },
  });
}

export function remind() {
  saveReminder();
  toast.success('Open the downloaded file to add the reminder to your calendar.');
}
