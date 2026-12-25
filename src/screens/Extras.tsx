import { BookOpen, CalendarPlus, Download, FolderOpen, Share2, Users } from 'lucide-react';
import { useState } from 'react';
import { toast } from 'sonner';
import { exportPlan, remind, withUndo } from '../components/actions';
import type { Plan } from '../engine';
import { DAMAGED_KEY, readStored, V1_BACKUP_KEY, useStore } from '../state/store';
import { appURL, download, planFromFile, planLink } from '../state/transfer';
import { Button, Card, IconBadge, RowLink } from '../ui/kit';
import { navigate } from '../ui/route';

export function Menu({ plan }: { plan: Plan | null }) {
  const setPlan = useStore((s) => s.setPlan);
  const deletePlan = useStore((s) => s.deletePlan);
  const backups = [V1_BACKUP_KEY, DAMAGED_KEY].filter((k) => readStored(k) !== null);

  const importFile = async (file: File) => {
    const imported = file.size < 2_000_000 ? planFromFile(await file.text()) : null;
    if (!imported) {
      toast.error('This file is not a plan saved from this app. Nothing was changed.');
      return;
    }
    withUndo('Plan imported.', () => setPlan(imported.plan, imported));
    navigate('/', { replace: true });
  };

  return (
    <>
      <Card className="divide-y divide-border overflow-hidden !p-0">
        {plan && (
          <button
            type="button"
            onClick={() => exportPlan(plan)}
            className="flex min-h-[60px] w-full items-center gap-3 px-4 py-2 text-left hover:bg-muted"
          >
            <IconBadge icon={Download} />
            <span className="min-w-0 flex-1">
              <span className="block font-medium">Save a copy of my plan</span>
              <span className="block text-sm text-muted-foreground">
                A file on this device, to restore later or move to another one
              </span>
            </span>
          </button>
        )}
        <label className="relative flex min-h-[60px] cursor-pointer items-center gap-3 px-4 py-2 focus-within:bg-muted focus-within:outline focus-within:outline-2 focus-within:-outline-offset-2 focus-within:outline-ring hover:bg-muted">
          <IconBadge icon={FolderOpen} />
          <span className="font-medium">Open a plan file</span>
          <input
            type="file"
            accept="application/json,.json"
            className="absolute inset-0 h-full w-full cursor-pointer opacity-0"
            onChange={(e) => {
              const file = e.target.files?.[0];
              e.target.value = '';
              if (file) void importFile(file);
            }}
          />
        </label>
        {plan && (
          <button
            type="button"
            onClick={remind}
            className="flex min-h-[60px] w-full items-center gap-3 px-4 py-2 text-left hover:bg-muted"
          >
            <IconBadge icon={CalendarPlus} />
            <span className="min-w-0 flex-1">
              <span className="block font-medium">Remind me to check in</span>
              <span className="block text-sm text-muted-foreground">
                A calendar file, every 6 months. It says nothing about your money
              </span>
            </span>
          </button>
        )}
        <RowLink to="/share" icon={Share2} title="Share" detail="The app, or a link to your plan" />
        <RowLink
          to="/examples"
          icon={Users}
          title="Example people"
          detail="Seven invented lives to look around in"
        />
        <RowLink
          to="/help"
          icon={BookOpen}
          title="How it works"
          detail="The rules, assumptions and limits"
        />
      </Card>
      {backups.length > 0 && (
        <Card className="space-y-2">
          <p className="text-sm">Older data from this browser was kept before it was changed.</p>
          {backups.map((key) => (
            <Button
              key={key}
              variant="secondary"
              onClick={() => download(`${key}.json`, readStored(key) ?? '')}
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
  const life = useStore((s) => s.life);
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
            <li>the big decisions and tests you added, such as a child or a separation</li>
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
                {planLink(plan, life)}
              </p>
              <Button onClick={() => copy(planLink(plan, life), 'Link to your full plan copied.')}>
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
        <h2>Big decisions</h2>
        <ul>
          <li>
            Each decision changes the plan from the age you choose. They are worked out in the order
            of life, each on top of the ones before it, with the same rules as everything else.
          </li>
          <li>
            The line under a decision compares your life with it and without it. All the others
            stay.
          </li>
          <li>
            For a home, a business, a move, a break or a big cost, we check that money is there. We
            look from that age until you stop working. If not, we say what is missing, and from what
            age or up to what amount it works.
          </li>
          <li>
            Two paths share your numbers and tests. Only the decisions differ. We show both and do
            not say which is better.
          </li>
          <li>Bad luck is a test. It is never counted in your result.</li>
          <li>
            <a href="can-i-buy-a-home.html">Can I buy a home?</a> goes through one example, step by
            step.
          </li>
          <li>
            Starting amounts are round examples, not statistics. Prices, fees, benefits and leave
            differ by country, so put in your own.
          </li>
          <li>
            At a check-in, a decision whose age has come turns into ordinary entries of your plan.
          </li>
        </ul>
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
            The chart stops at zero and shows what is missing in red.
          </li>
          <li>One-time amounts are left out of the monthly figures but not out of the plan.</li>
        </ul>
      </section>
      <section>
        <h2>The verdict</h2>
        <ul>
          <li>
            <strong>Covered:</strong> money lasts, also in the cautious case (investments earn 2
            points less, prices rise 1 point faster). We chose that test; it is not a probability.
          </li>
          <li>
            <strong>On track:</strong> it lasts if things go as expected, but not in the cautious
            case, or not if a number you entered is 5% off.
          </li>
          <li>
            <strong>Nearly there:</strong> it falls short by no more than a year of spending, and
            not within five years.
          </li>
          <li>
            <strong>Falls short:</strong> more than that is missing, or money ends soon.
          </li>
          <li>
            <strong>Pension missing:</strong> it falls short after work ends, and no state pension
            is entered.
          </li>
          <li>
            <strong>If it works out:</strong> it lasts only with decisions you have not carried out
            yet.
          </li>
        </ul>
      </section>
      <section>
        <h2>What if</h2>
        <ul>
          <li>
            Every change is calculated with the same rules as your plan. Nothing is saved until you
            keep it.
          </li>
          <li>
            Suggested changes are the smallest that reach the goal in this calculation, in steps of
            €10 or one year. They compare options and do not know your situation.
          </li>
          <li>Spending less or more is shared over your everyday entries, for life.</li>
          <li>Extra investing is assumed to earn 4% a year and stops when you stop working.</li>
          <li>
            Stopping work earlier lowers a state pension that has not started by 2.5% a year, one
            year of a 40-year career. Working longer does not raise it. The real rules differ by
            country.
          </li>
        </ul>
      </section>
      <section>
        <h2>Your next step</h2>
        <p>
          What you decide is counted in the result, which also says how long money lasts without it.
          The order is fixed. First comes a monthly deficit or having no pay, then one month of
          buffer. Debt that costs 8% or more is next, then your full buffer. A missing state pension
          and the long run come last. A step you have decided on is not repeated. Suggestions stop
          at 20% less spending, working until 70 and €500 more a month, all steps together. If that
          is not enough, we say so.
        </p>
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
          <li>
            Tax changes and changing loan rates are not included. Benefits count only if you enter
            them.
          </li>
          <li>
            Changing your retirement age in My plan leaves your state pension as you entered it. As
            a big decision it is lowered for you.
          </li>
          <li>Real returns go up and down. Bad early years hurt more than a smooth line shows.</li>
          <li>
            With “Live with a partner” it plans for a couple until your own goal age. It counts all
            money as shared, and works out one home at a time.
          </li>
          <li>
            Decisions happen at whole ages. A shortage of a few weeks within a month is not seen.
          </li>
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
