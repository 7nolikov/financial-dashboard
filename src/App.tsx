import {
  ChartLine,
  ClipboardList,
  Menu as MenuIcon,
  SlidersHorizontal,
  type LucideIcon,
} from 'lucide-react';
import { Suspense, lazy, useEffect, useRef, type ReactNode } from 'react';
import { Toaster, toast } from 'sonner';
import { ENTITY, isListName, isSettingsName } from './components/entities';
import { ErrorBoundary } from './components/ErrorBoundary';
import { PlanScreen } from './screens/PlanScreen';
import { Result } from './screens/Result';
import { nextStep, STEPS } from './screens/start-steps';
import { Welcome } from './screens/Welcome';
import { currentMonth } from './state/clock';
import { describeKind, KINDS, currentPath, type ChoiceKind } from './state/life';
import { useLived } from './state/lived';
import { useShown } from './state/shown';
import { useStorageStatus, useStore } from './state/store';
import { planFromHash } from './state/transfer';
import { Button, Notice, Sheet } from './ui/kit';
import { goBack, navigate, useMediaQuery, usePath } from './ui/route';

/** Loaded right after the first screen, so that screen stays small and the rest opens at once. */
const loadWhatIf = () => import('./screens/WhatIf');
const WhatIf = lazy(() => loadWhatIf().then((m) => ({ default: m.WhatIf })));

const loadLife = () => import('./screens/LifeSheets');
const LifeCatalogue = lazy(() => loadLife().then((m) => ({ default: m.LifeCatalogue })));
const ChoiceEditor = lazy(() => loadLife().then((m) => ({ default: m.ChoiceEditor })));
const Compare = lazy(() => loadLife().then((m) => ({ default: m.Compare })));

type Tab = 'result' | 'what-if' | 'plan';
const TABS: { id: Tab; path: string; label: string; icon: LucideIcon }[] = [
  { id: 'result', path: '/', label: 'My life', icon: ChartLine },
  { id: 'what-if', path: '/what-if', label: 'What if', icon: SlidersHorizontal },
  { id: 'plan', path: '/plan', label: 'My plan', icon: ClipboardList },
];
const SETTINGS_TITLES = {
  basics: 'Age and retirement',
  cash: 'Cash',
  assumptions: 'Assumptions',
};

/** Opens a plan link as a preview, so it can never overwrite the user's plan. */
function usePlanLinks() {
  useEffect(() => {
    const open = () => {
      const plan = planFromHash(window.location.hash, currentMonth());
      if (plan === undefined) return;
      navigate('/', { replace: true });
      if (plan) useStore.getState().setPreview({ title: 'Shared plan', ...plan });
      else toast.error('This plan link is damaged or incomplete. Nothing was changed.');
    };
    open();
    window.addEventListener('hashchange', open);
    return () => window.removeEventListener('hashchange', open);
  }, []);
}

const loadStart = () => import('./screens/Start');
const Start = lazy(() => loadStart().then((m) => ({ default: m.Start })));
const loadEditor = () => import('./screens/Editor');
const BalancesEditor = lazy(() => loadEditor().then((m) => ({ default: m.BalancesEditor })));
const HomeEditor = lazy(() => loadEditor().then((m) => ({ default: m.HomeEditor })));
const ItemEditor = lazy(() => loadEditor().then((m) => ({ default: m.ItemEditor })));
const SettingsEditor = lazy(() => loadEditor().then((m) => ({ default: m.SettingsEditor })));
const loadExamples = () => import('./screens/Examples');
const Examples = lazy(() => loadExamples().then((m) => ({ default: m.Examples })));
const loadExtras = () => import('./screens/Extras');
const Menu = lazy(() => loadExtras().then((m) => ({ default: m.Menu })));
const Share = lazy(() => loadExtras().then((m) => ({ default: m.Share })));
const Help = lazy(() => loadExtras().then((m) => ({ default: m.Help })));

type View = { tab?: Tab; title: string; parent: string; body: ReactNode };

function useSheet(parts: string[]): View | null {
  const plan = useStore((s) => s.plan);
  const [first, name, id, more] = parts;
  const { life } = useShown();
  const lifeSheet = (what?: string, key?: string, age?: string): View | null => {
    const view = (title: string, body: ReactNode): View => ({
      tab: 'result',
      title,
      parent: '/',
      body,
    });
    if (what === 'compare') return view('Compare two paths', <Compare />);
    if (what === 'new' && key && Object.hasOwn(KINDS, key))
      return view(
        describeKind(key as ChoiceKind).title,
        <ChoiceEditor key={key} kind={key} age={age} />,
      );
    if (what === 'edit' && key) {
      const choice = [...currentPath(life), ...life.tests].find((c) => c.id === key);
      return view(
        choice ? describeKind(choice.kind).title : 'Big decision',
        <ChoiceEditor key={key} id={key} />,
      );
    }
    return view('Add a big decision', <LifeCatalogue age={key} />);
  };
  if (first === 'menu') return { title: 'Menu', parent: '/', body: <Menu plan={plan} /> };
  if (first === 'share') return { title: 'Share', parent: '/menu', body: <Share plan={plan} /> };
  if (first === 'help') return { title: 'How it works', parent: '/menu', body: <Help /> };
  if (first === 'examples') return { title: 'Example people', parent: '/', body: <Examples /> };
  if (first === 'life') return lifeSheet(name, id, more);
  if (first !== 'plan' || !plan) return null;

  const view = (title: string, body: ReactNode): View => ({
    tab: 'plan',
    title,
    parent: '/plan',
    body,
  });
  if (isListName(name) && id) {
    const { add, edit } = ENTITY[name];
    const key = decodeURIComponent(id);
    return view(
      key === 'new' ? add : key === 'new-pension' ? 'Add state pension' : edit,
      <ItemEditor key={`${name}/${key}`} plan={plan} list={name} id={key} />,
    );
  }
  if (isSettingsName(name)) {
    return view(SETTINGS_TITLES[name], <SettingsEditor key={name} plan={plan} name={name} />);
  }
  if (name === 'home') return view('Home', <HomeEditor plan={plan} />);
  if (name === 'balances') return view('Check in', <BalancesEditor plan={plan} />);
  return null;
}

function Shell() {
  usePlanLinks();
  useEffect(() => {
    // Offline before the first download: each tries again when it is opened.
    loadStart().catch(() => undefined);
    loadEditor().catch(() => undefined);
    loadWhatIf().catch(() => undefined);
    loadLife().catch(() => undefined);
    loadExtras().catch(() => undefined);
    loadExamples().catch(() => undefined);
  }, []);
  const path = usePath();
  const wide = useMediaQuery('(min-width: 1024px)');
  const { preview, active, hasPlan } = useShown();
  const needsBalances = useStore((s) => s.needsBalances);
  const parts = path.split('/').filter(Boolean);
  const sheet = useSheet(parts);

  // Menu, share and help open above whichever screen was there before.
  const lastTab = useRef<Tab>('result');
  const tab: Tab =
    parts[0] === 'plan' || parts[0] === 'what-if' ? parts[0] : sheet ? lastTab.current : 'result';
  useEffect(() => {
    lastTab.current = tab;
  }, [tab]);

  useEffect(() => {
    if (!sheet) document.querySelector('main')?.scrollTo(0, 0);
    // Only a change of screen resets scrolling, not opening an editor.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tab]);

  const lived = useLived();
  const waiting = needsBalances && !preview;

  const result = waiting ? (
    <AskBalances />
  ) : lived && tab === 'what-if' ? (
    <Suspense fallback={null}>
      <WhatIf lived={lived} />
    </Suspense>
  ) : lived ? (
    <Result lived={lived} />
  ) : (
    <Welcome />
  );

  const step =
    parts[0] === 'start' ? Math.min(STEPS.length, Math.max(1, Number(parts[1]) || 1)) : null;
  const tabBody = tab === 'plan' && active && !waiting ? <PlanScreen /> : null;
  const tabTitle =
    tab === 'plan' && preview?.summary ? 'Example plan' : TABS.find((t) => t.id === tab)!.label;

  const main =
    step !== null ? (
      <Suspense fallback={null}>
        <Start step={step} />
      </Suspense>
    ) : wide || !tabBody ? (
      result
    ) : (
      <div className="mx-auto max-w-2xl space-y-4 p-4">
        <h1 className="px-1 text-[1.7rem] font-bold tracking-tight">{tabTitle}</h1>
        {tabBody}
      </div>
    );

  return (
    <div className="flex h-dvh flex-col bg-background text-foreground">
      <header className="safe-top safe-x shrink-0 bg-card shadow-card">
        <div className="flex min-h-[56px] flex-wrap items-center gap-x-2 pl-4 pr-1">
          <a
            href="#/"
            onClick={(e) => {
              e.preventDefault();
              navigate('/');
            }}
            className="inline-flex min-h-[44px] items-center gap-2.5 font-bold tracking-tight"
          >
            <img src={`${import.meta.env.BASE_URL}icon.svg`} alt="" className="h-7 w-7" />
            Financial Life Tracker
          </a>
          {wide && step === null && <Tabs tab={tab} className="ml-6 flex gap-1" />}
          <button
            type="button"
            onClick={() => navigate('/menu')}
            className="ml-auto inline-flex min-h-[44px] items-center gap-2 rounded-xl px-3 text-sm font-semibold hover:bg-muted"
          >
            <MenuIcon aria-hidden className="h-5 w-5" />
            Menu
          </button>
        </div>
      </header>

      <main className="safe-x flex min-h-0 flex-1 flex-col overflow-y-auto">
        <Banners />
        <div className="lg:min-h-0 lg:flex-1">{main}</div>
      </main>

      {!hasPlan && active && step === null && <StartBar />}
      {!wide && step === null && (
        <Tabs
          tab={tab}
          className="safe-bottom safe-x flex shrink-0 border-t border-border bg-card"
        />
      )}

      {sheet ? (
        <Sheet key={path} title={sheet.title} onClose={() => goBack(sheet.parent)}>
          <Suspense fallback={null}>{sheet.body}</Suspense>
        </Sheet>
      ) : (
        wide &&
        tabBody &&
        step === null && (
          <Sheet title={tabTitle} onClose={() => goBack('/')}>
            {tabBody}
          </Sheet>
        )
      )}
    </div>
  );
}

/** Always at hand while looking at an example; nothing is asked before it is pressed. */
function StartBar() {
  const draft = useStore((s) => s.startDraft);
  const begun = Object.keys(draft).length > 0;
  return (
    <div className="safe-x shrink-0 border-t border-border bg-card">
      <div className="flex flex-wrap items-center justify-center gap-x-4 px-4 py-2.5">
        <p className="hidden text-sm text-muted-foreground sm:block">
          Six questions. No account. Saved only in this browser.
        </p>
        <Button
          className="w-full sm:w-auto"
          onClick={() => navigate(`/start/${begun ? nextStep(draft) : 1}`)}
        >
          {begun ? 'Continue my plan' : 'Start my plan'}
        </Button>
      </div>
    </div>
  );
}

function Tabs({ tab, className }: { tab: Tab; className: string }) {
  return (
    <nav aria-label="Main" className={className}>
      {TABS.map(({ id, path, label, icon: Icon }) => (
        <a
          key={id}
          href={`#${path}`}
          aria-current={tab === id ? 'page' : undefined}
          onClick={(e) => {
            if (e.metaKey || e.ctrlKey || e.shiftKey) return;
            e.preventDefault();
            navigate(path);
          }}
          className={`flex min-h-[60px] flex-1 flex-col items-center justify-center gap-0.5 text-sm font-medium transition-colors lg:font-semibold lg:min-h-[44px] lg:flex-none lg:flex-row lg:gap-2 lg:rounded-xl lg:px-4 ${tab === id ? 'text-primary lg:bg-accent' : 'text-muted-foreground lg:hover:bg-muted'}`}
        >
          <span
            className={`grid h-7 w-14 place-items-center rounded-full transition-colors lg:h-auto lg:w-auto lg:bg-transparent ${tab === id ? 'bg-accent' : ''}`}
          >
            <Icon aria-hidden className="h-5 w-5" />
          </span>
          {label}
        </a>
      ))}
    </nav>
  );
}

function Banners() {
  const preview = useStore((s) => s.preview);
  const plan = useStore((s) => s.plan);
  const setPreview = useStore((s) => s.setPreview);
  const { damaged, saveFailed } = useStorageStatus();
  return (
    <>
      {preview && (plan || !preview.summary) && (
        <div className="flex items-center gap-2 bg-primary py-1 pl-4 pr-2 text-sm text-white">
          <span className="min-w-0 flex-1">
            Viewing: <strong>{preview.title}</strong>
          </span>
          <button
            type="button"
            onClick={() => setPreview(null)}
            className="min-h-[44px] shrink-0 rounded-lg px-3 font-semibold underline"
          >
            {plan ? 'Back to my plan' : 'Close'}
          </button>
        </div>
      )}
      {saveFailed && (
        <div className="p-4 pb-0">
          <Notice tone="warning">
            This browser is not saving your changes. It may be full or in private mode. Save a copy
            from the menu before you leave.
          </Notice>
        </div>
      )}
      {damaged && !plan && (
        <div className="p-4 pb-0">
          <Notice tone="warning">
            Your saved plan could not be read. A copy was kept: download it from the menu. You can
            start a new plan or open a saved file.
          </Notice>
        </div>
      )}
    </>
  );
}

function AskBalances() {
  const plan = useStore((s) => s.plan)!;
  return (
    <div className="mx-auto max-w-lg space-y-4 p-4 pt-6">
      <h1 className="text-2xl font-bold">Your plan has moved to a new version</h1>
      <p>
        The old version guessed what you have today. The new one starts from your real balances, so
        please enter them once. Your income, spending and debts were kept.
      </p>
      <Suspense fallback={null}>
        <BalancesEditor plan={plan} onDone={() => navigate('/')} />
      </Suspense>
      <Button variant="secondary" className="w-full" onClick={() => navigate('/menu')}>
        Open the menu instead
      </Button>
    </div>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <Shell />
      <Toaster position="top-center" richColors closeButton />
    </ErrorBoundary>
  );
}
