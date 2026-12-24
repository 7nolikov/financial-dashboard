import { EXAMPLES } from '../state/examples';
import { currentMonth } from '../state/clock';
import { useStore } from '../state/store';
import { Card } from '../ui/kit';
import { navigate } from '../ui/route';
import { ChevronRight } from 'lucide-react';

export function Scenarios() {
  const setPreview = useStore((s) => s.setPreview);
  return (
    <div className="space-y-5">
      <section>
        <h2 className="mb-1 px-1 text-base font-semibold">Example people</h2>
        <Card className="divide-y divide-border overflow-hidden !p-0">
          {EXAMPLES.map((e) => (
            <button
              key={e.id}
              type="button"
              onClick={() => {
                setPreview({ title: e.title, plan: e.build(currentMonth()) });
                navigate('/');
              }}
              className="flex min-h-[60px] w-full items-center gap-3 px-4 py-2 text-left hover:bg-muted"
            >
              <span className="flex-1">
                <span className="block font-medium">{e.title}</span>
                <span className="block text-sm text-muted-foreground">{e.summary}</span>
              </span>
              <ChevronRight aria-hidden className="h-5 w-5 shrink-0 text-muted-foreground" />
            </button>
          ))}
        </Card>
        <p className="mt-2 px-1 text-sm text-muted-foreground">
          Opening an example does not change your plan. These people are invented. The first
          person&apos;s figures follow Eurostat averages for the EU:{' '}
          <a
            className="font-medium text-indigo-700 underline"
            href="https://ec.europa.eu/eurostat/statistics-explained/index.php/Wages_and_labour_costs"
            target="_blank"
            rel="noreferrer"
          >
            net pay in 2025
          </a>{' '}
          and{' '}
          <a
            className="font-medium text-indigo-700 underline"
            href="https://ec.europa.eu/eurostat/statistics-explained/index.php/Social_protection_statistics_-_pension_expenditure_and_pension_beneficiaries"
            target="_blank"
            rel="noreferrer"
          >
            old-age pension in 2023, before tax
          </a>
          . The other amounts are illustrations, not statistics.
        </p>
      </section>
      <section>
        <h2 className="mb-1 px-1 text-base font-semibold">Two cases for every plan</h2>
        <Card className="space-y-2 text-sm">
          <p>
            <strong>Expected:</strong> returns and price rises exactly as entered.
          </p>
          <p>
            <strong>Cautious:</strong> investments earn 2 points less a year and prices rise 1 point
            faster. This is a stress test we chose, not a probability.
          </p>
        </Card>
      </section>
    </div>
  );
}
