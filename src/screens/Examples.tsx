import { EXAMPLES } from '../state/examples';
import { previewOf } from '../state/shown';
import { useStore } from '../state/store';
import { Card, IconBadge } from '../ui/kit';
import { navigate } from '../ui/route';
import {
  Baby,
  Briefcase,
  Car,
  ChevronRight,
  House,
  KeyRound,
  Sunset,
  type LucideIcon,
} from 'lucide-react';

const ICONS: Record<string, LucideIcon> = {
  renter: KeyRound,
  homeowner: House,
  parent: Baby,
  'self-employed': Briefcase,
  'late-start': Car,
  'near-retirement': Sunset,
};

export function Examples() {
  const setPreview = useStore((s) => s.setPreview);
  return (
    <div className="space-y-5">
      <section>
        <h2 className="mb-2 px-1 text-lg font-bold tracking-tight">Example people</h2>
        <Card className="divide-y divide-border overflow-hidden !p-0">
          {EXAMPLES.map((e) => (
            <button
              key={e.id}
              type="button"
              onClick={() => {
                setPreview(previewOf(e));
                navigate('/');
              }}
              className="flex min-h-[68px] w-full items-center gap-3 px-4 py-3 text-left hover:bg-muted"
            >
              <IconBadge icon={ICONS[e.id] ?? House} />
              <span className="min-w-0 flex-1">
                <span className="block font-semibold">{e.title}</span>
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
            className="font-medium text-primary underline"
            href="https://ec.europa.eu/eurostat/statistics-explained/index.php/Wages_and_labour_costs"
            target="_blank"
            rel="noreferrer"
          >
            net pay in 2025
          </a>{' '}
          and{' '}
          <a
            className="font-medium text-primary underline"
            href="https://ec.europa.eu/eurostat/statistics-explained/index.php/Social_protection_statistics_-_pension_expenditure_and_pension_beneficiaries"
            target="_blank"
            rel="noreferrer"
          >
            old-age pension in 2023
          </a>
          . That pension is before tax and used here as if none were due, which is a little
          optimistic. The other amounts are illustrations, not statistics.
        </p>
      </section>
      <section>
        <h2 className="mb-2 px-1 text-lg font-bold tracking-tight">Two cases for every plan</h2>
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
