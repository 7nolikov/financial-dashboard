import { useState } from 'react';
import { toast } from 'sonner';
import { exportPlan, withUndo } from '../components/actions';
import type { Plan } from '../engine';
import { DAMAGED_KEY, V1_BACKUP_KEY, useStore } from '../state/store';
import { appURL, download, planFromFile, planLink } from '../state/transfer';
import { Button, Card, RowLink } from '../ui/kit';
import { navigate } from '../ui/route';

export function Menu({ plan }: { plan: Plan | null }) {
  const setPlan = useStore((s) => s.setPlan);
  const deletePlan = useStore((s) => s.deletePlan);
  const backups = [V1_BACKUP_KEY, DAMAGED_KEY].filter((k) => localStorage.getItem(k) !== null);

  const importFile = async (file: File) => {
    const imported = file.size < 2_000_000 ? planFromFile(await file.text()) : null;
    if (!imported) {
      toast.error('This file is not a plan saved from this app. Nothing was changed.');
      return;
    }
    withUndo('Plan imported.', () => setPlan(imported));
    navigate('/', { replace: true });
  };

  return (
    <>
      <Card className="divide-y divide-border overflow-hidden !p-0">
        {plan && (
          <button
            type="button"
            onClick={() => exportPlan(plan)}
            className="block min-h-[52px] w-full px-4 py-2 text-left hover:bg-muted"
          >
            <span className="block font-medium">Save a copy of my plan</span>
            <span className="block text-sm text-muted-foreground">
              A file on this device, to restore later or move to another one
            </span>
          </button>
        )}
        <label className="block cursor-pointer px-4 py-3 focus-within:bg-muted hover:bg-muted">
          <span className="block font-medium">Open a plan file</span>
          <input
            type="file"
            accept="application/json,.json"
            className="mt-2 block min-h-[44px] w-full text-sm"
            onChange={(e) => {
              const file = e.target.files?.[0];
              e.target.value = '';
              if (file) void importFile(file);
            }}
          />
        </label>
        <RowLink to="/share" title="Share" detail="The app, or a link to your plan" />
        <RowLink to="/help" title="How it works" detail="The rules, assumptions and limits" />
      </Card>
      {backups.length > 0 && (
        <Card className="space-y-2">
          <p className="text-sm">Older data from this browser was kept before it was changed.</p>
          {backups.map((key) => (
            <Button
              key={key}
              variant="secondary"
              onClick={() => download(`${key}.json`, localStorage.getItem(key) ?? '')}
            >
              {key === V1_BACKUP_KEY ? 'Download my old plan' : 'Download unreadable data'}
            </Button>
          ))}
        </Card>
      )}
      {plan && (
        <Button
          variant="danger"
          className="w-full"
          onClick={() => {
            withUndo('Your plan was deleted.', deletePlan);
            navigate('/', { replace: true });
          }}
        >
          Delete my plan
        </Button>
      )}
    </>
  );
}

async function copy(text: string, message: string) {
  try {
    await navigator.clipboard.writeText(text);
    toast.success(message);
  } catch {
    toast.error('Copying is blocked in this browser. Select the link and copy it yourself.');
  }
}

export function Share({ plan }: { plan: Plan | null }) {
  const [agreed, setAgreed] = useState(false);
  const url = appURL();
  return (
    <>
      <Card className="space-y-3">
        <h2 className="font-semibold">Share the app</h2>
        <p className="text-sm">This link contains nothing about you.</p>
        <p className="select-all break-all rounded-lg bg-muted p-3 text-sm" data-testid="app-link">
          {url}
        </p>
        <div className="flex flex-wrap gap-2">
          {'share' in navigator && (
            <Button
              onClick={() => {
                // Rejects when the user closes the system dialog; nothing to report.
                navigator.share({ title: 'Financial Life Tracker', url }).catch(() => undefined);
              }}
            >
              Share…
            </Button>
          )}
          <Button variant="secondary" onClick={() => copy(url, 'App link copied.')}>
            Copy app link
          </Button>
        </div>
      </Card>
      {plan && (
        <Card className="space-y-3">
          <h2 className="font-semibold">Share my full plan</h2>
          <p className="text-sm">Anyone who gets this link can see:</p>
          <ul className="list-disc space-y-1 pl-5 text-sm">
            <li>every income, expense, balance and debt, with the names you gave them</li>
            <li>the value of your home and your retirement age</li>
            <li>the month and year you were born (not the day)</li>
          </ul>
          <p className="text-sm">
            The link cannot be taken back. Do not post it publicly. Later changes to your plan are
            not included.
          </p>
          <label className="flex min-h-[44px] items-center gap-3">
            <input
              type="checkbox"
              checked={agreed}
              onChange={(e) => setAgreed(e.target.checked)}
              className="h-5 w-5 shrink-0 accent-primary"
            />
            I understand what this link reveals
          </label>
          {agreed && (
            <>
              <p
                className="max-h-24 select-all overflow-y-auto break-all rounded-lg bg-muted p-3 text-xs"
                data-testid="plan-link"
                tabIndex={0}
              >
                {planLink(plan)}
              </p>
              <Button onClick={() => copy(planLink(plan), 'Link to your full plan copied.')}>
                Copy link to my full plan
              </Button>
            </>
          )}
        </Card>
      )}
    </>
  );
}

export function Help() {
  return (
    <div className="space-y-5 [&_h2]:mb-1 [&_h2]:font-semibold [&_li]:mt-1 [&_ul]:list-disc [&_ul]:pl-5">
      <section>
        <h2>What it does</h2>
        <p>
          It starts from what you have today and goes month by month: money in, money out, debts,
          saving. If cash runs out, investments are sold. If those run out too, that month is short.
        </p>
      </section>
      <section>
        <h2>The rules</h2>
        <ul>
          <li>Cash is spent first. Investments are sold only when cash is gone.</li>
          <li>Pay stops when you retire. The state pension starts at its own age.</li>
          <li>Money locked in a pension cannot be used before the age you enter.</li>
          <li>If there is not enough left to save what you planned, less is saved.</li>
          <li>Your home counts as wealth, never as money to spend, unless you plan to sell it.</li>
          <li>
            Loan payments stay the same. Other amounts rise with prices unless marked as fixed.
          </li>
          <li>A future home or loan is entered at today&apos;s prices and rises until then.</li>
          <li>
            If money falls short, the missing amount rises with prices. Loan interest is not added.
          </li>
          <li>One-time amounts are left out of the monthly figures but not out of the plan.</li>
        </ul>
      </section>
      <section>
        <h2>Two ways to show amounts</h2>
        <ul>
          <li>
            <strong>Today&apos;s prices:</strong> what the money is worth today. Best for judging
            whether it is enough.
          </li>
          <li>
            <strong>With inflation:</strong> the euros you would see on your account in those years.
            The numbers are larger, but buy the same.
          </li>
          <li>Ages and conclusions are the same in both.</li>
        </ul>
      </section>
      <section>
        <h2>What we assume</h2>
        <ul>
          <li>
            Prices rise 2% a year, the{' '}
            <a
              className="text-primary underline"
              href="https://www.ecb.europa.eu/mopo/strategy/pricestab/html/index.en.html"
              target="_blank"
              rel="noreferrer"
            >
              European Central Bank&apos;s target
            </a>
            . You can change it.
          </li>
          <li>New investments start at 4% a year and cash at 0%. These are not forecasts.</li>
          <li>
            Pay, state pension and spending rise with prices. Real pensions can rise more slowly: to
            see the harder case, mark yours as an amount that never rises.
          </li>
          <li>
            All amounts are after tax. Far-off amounts are rounded, because they are estimates.
          </li>
        </ul>
      </section>
      <section>
        <h2>What it cannot tell you</h2>
        <ul>
          <li>Tax changes, benefits, illness, divorce and changing loan rates are not included.</li>
          <li>Retiring earlier usually lowers your state pension. Change the amount yourself.</li>
          <li>Real returns go up and down. Bad early years hurt more than a smooth line shows.</li>
          <li>It plans for one person. For a couple, enter your shared totals with care.</li>
        </ul>
        <p className="mt-2 font-medium">This is a planning tool, not financial advice.</p>
      </section>
      <section>
        <h2>Your data</h2>
        <p>
          Your plan stays in this browser. It leaves only if you save a file, copy the link to your
          full plan or save a chart image. There is no account, tracking or server storage.
        </p>
      </section>
    </div>
  );
}
