import * as Dialog from '@radix-ui/react-dialog';
import { ChevronRight, X } from 'lucide-react';
import type { ButtonHTMLAttributes, ReactNode } from 'react';
import { useStore } from '../state/store';
import { navigate } from './route';

const VARIANTS = {
  primary: 'bg-primary text-primary-foreground hover:opacity-90',
  secondary: 'border border-border bg-card text-foreground hover:bg-muted',
  danger: 'border border-red-300 bg-card text-red-700 hover:bg-red-50',
};

export function Button({
  variant = 'primary',
  className = '',
  ...props
}: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: keyof typeof VARIANTS }) {
  return (
    <button
      type="button"
      {...props}
      className={`inline-flex min-h-[44px] items-center justify-center gap-2 rounded-lg px-4 py-2 text-base font-semibold transition-colors disabled:opacity-50 ${VARIANTS[variant]} ${className}`}
    />
  );
}

export function Card({ children, className = '' }: { children: ReactNode; className?: string }) {
  return (
    <section className={`rounded-2xl border border-border bg-card p-4 ${className}`}>
      {children}
    </section>
  );
}

const TONES = {
  info: 'border-indigo-200 bg-indigo-50 text-indigo-950',
  warning: 'border-amber-300 bg-amber-50 text-amber-950',
};

export function Notice({
  tone = 'info',
  children,
}: {
  tone?: keyof typeof TONES;
  children: ReactNode;
}) {
  return (
    <div role="status" className={`space-y-3 rounded-2xl border p-4 text-sm ${TONES[tone]}`}>
      {children}
    </div>
  );
}

/** Without `to` the row only shows its content. */
export function RowLink({ to, title, detail }: { to?: string; title: string; detail?: string }) {
  const text = (
    <span className="min-w-0 flex-1">
      <span className="block hyphens-auto break-words font-medium">{title}</span>
      {detail && <span className="block text-sm text-muted-foreground">{detail}</span>}
    </span>
  );
  if (!to) return <div className="flex min-h-[52px] items-center px-4 py-2">{text}</div>;
  return (
    <a
      href={`#${to}`}
      onClick={(e) => {
        if (e.metaKey || e.ctrlKey || e.shiftKey) return;
        e.preventDefault();
        navigate(to);
      }}
      className="flex min-h-[52px] items-center gap-3 px-4 py-2 hover:bg-muted"
    >
      {text}
      <ChevronRight aria-hidden className="h-5 w-5 shrink-0 text-muted-foreground" />
    </a>
  );
}

export function TextLink({ to, children }: { to: string; children: ReactNode }) {
  return (
    <a
      href={`#${to}`}
      onClick={(e) => {
        if (e.metaKey || e.ctrlKey || e.shiftKey) return;
        e.preventDefault();
        navigate(to);
      }}
      className="inline-flex min-h-[44px] items-center font-semibold text-indigo-700 underline"
    >
      {children}
    </a>
  );
}

/** Full screen on phones, a side panel from 1024 px. */
export function Sheet({
  title,
  onClose,
  children,
}: {
  title: string;
  onClose: () => void;
  children: ReactNode;
}) {
  return (
    <Dialog.Root open onOpenChange={(open) => !open && onClose()}>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-40 hidden bg-black/30 lg:block" />
        <Dialog.Content
          aria-describedby={undefined}
          onOpenAutoFocus={(e) => {
            // Focus the panel, not its first field: no surprise keyboard on phones.
            e.preventDefault();
            (e.currentTarget as HTMLElement).focus();
          }}
          onInteractOutside={(e) => {
            // Messages such as “Undo” sit above the sheet and must not close it.
            if ((e.target as HTMLElement).closest('[data-sonner-toaster]')) e.preventDefault();
          }}
          className="safe-x fixed inset-0 z-50 flex flex-col bg-background focus:outline-none lg:left-auto lg:w-[480px] lg:border-l lg:border-border lg:shadow-xl"
        >
          <header className="safe-top flex items-center gap-2 border-b border-border bg-card py-1 pl-4 pr-2">
            <Dialog.Title className="flex-1 text-lg font-semibold">{title}</Dialog.Title>
            <Dialog.Close
              aria-label="Close"
              className="inline-flex h-11 w-11 items-center justify-center rounded-lg hover:bg-muted"
            >
              <X aria-hidden className="h-5 w-5" />
            </Dialog.Close>
          </header>
          <div className="safe-bottom flex-1 overflow-y-auto overscroll-contain">
            <div className="space-y-4 p-4">{children}</div>
          </div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}

export function Choice<T extends string>({
  label,
  value,
  options,
  onChange,
}: {
  label: string;
  value: T;
  options: [T, string][];
  onChange: (v: T) => void;
}) {
  return (
    <div
      role="group"
      aria-label={label}
      className="flex w-fit max-w-full flex-wrap rounded-lg border border-border"
    >
      {options.map(([v, text]) => (
        <button
          key={v}
          type="button"
          aria-pressed={v === value}
          onClick={() => onChange(v)}
          className={`min-h-[44px] rounded-lg px-3 text-sm font-medium ${v === value ? 'bg-accent text-accent-foreground' : 'text-muted-foreground'}`}
        >
          {text}
        </button>
      ))}
    </div>
  );
}

/** Switches every amount in the result, the chart and the table at once. */
export function EuroChoice() {
  const euros = useStore((s) => s.euros);
  const setEuros = useStore((s) => s.setEuros);
  return (
    <Choice
      label="Show amounts"
      value={euros}
      onChange={setEuros}
      options={[
        ['today', "Today's prices"],
        ['future', 'With inflation'],
      ]}
    />
  );
}
