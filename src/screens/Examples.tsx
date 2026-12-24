import { EXAMPLES } from '../state/examples';
import { previewOf } from '../state/shown';
import { useStore } from '../state/store';
import { Card, IconBadge } from '../ui/kit';
import { navigate } from '../ui/route';
import {
  Armchair,
  Baby,
  Briefcase,
  ChevronRight,
  CreditCard,
  House,
  KeyRound,
  Sunset,
  type LucideIcon,
} from 'lucide-react';

const ICONS: Record<string, LucideIcon> = {
  renter: KeyRound,
  homeowner: House,
  parent: Baby,
  'no-job': Briefcase,
  debts: CreditCard,
  'near-retirement': Sunset,
  pensioner: Armchair,
};

export function Examples() {
  const setPreview = useStore((s) => s.setPreview);
  return (
    <div className="space-y-5">
      <section>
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
    </div>
  );
}
