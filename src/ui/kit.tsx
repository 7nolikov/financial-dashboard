import * as Dialog from '@radix-ui/react-dialog';
import { ChevronDown, ChevronRight, X, type LucideIcon } from 'lucide-react';
import type { ButtonHTMLAttributes, ReactNode } from 'react';
import { useStore } from '../state/store';
import { navigate } from './route';

const VARIANTS = {
  primary: 'bg-primary text-primary-foreground shadow-card hover:bg-accent-foreground',
  secondary: 'border border-border bg-card text-foreground hover:bg-muted',
  danger: 'border border-short/40 bg-card text-short hover:bg-short-soft',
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
      className={`inline-flex min-h-[48px] items-center justify-center gap-2 rounded-xl px-5 py-2 text-base font-semibold transition active:scale-[0.98] disabled:opacity-50 ${VARIANTS[variant]} ${className}`}
    />
  );
}

export function Card({ children, className = '' }: { children: ReactNode; className?: string }) {
  return (
    <section className={`rounded-2xl bg-card p-4 shadow-card ring-1 ring-border/60 ${className}`}>
      {children}
    </section>
  );
}

/** Extra detail on request. Open from the start where there is room for it. */
export function Details({
  title,
  open = false,
  children,
}: {
  title: string;
  open?: boolean;
  children: ReactNode;
}) {
  return (
    <details open={open}>
      <summary className="flex min-h-[44px] cursor-pointer items-center justify-between gap-2 font-semibold text-primary">
        {title}
        <ChevronDown aria-hidden className="chevron h-5 w-5 shrink-0 transition-transform" />
      </summary>
      <div className="pt-1">{children}</div>
    </details>
  );
}

const TONES = { info: 'bg-accent text-foreground', warning: 'bg-care-soft text-foreground' };

export function Notice({
  tone = 'info',
  children,
}: {
  tone?: keyof typeof TONES;
  children: ReactNode;
}) {
  return (
    <div role="status" className={`space-y-3 rounded-2xl p-4 text-sm ${TONES[tone]}`}>
      {children}
    </div>
  );
}

/** Without `to` the row only shows its content. */
export function RowLink({
  to,
  title,
  detail,
  icon,
}: {
  to?: string;
  title: string;
  detail?: string;
  icon?: LucideIcon;
}) {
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
      {icon && <IconBadge icon={icon} />}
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
      className="inline-flex min-h-[44px] items-center font-semibold text-primary underline"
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
          <div className="safe-bottom flex-1 scroll-pb-24 overflow-y-auto overscroll-contain">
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
  className = '',
}: {
  label: string;
  value: T;
  options: [T, string][];
  onChange: (v: T) => void;
  className?: string;
}) {
  return (
    <div
      role="group"
      aria-label={label}
      className={`flex max-w-full flex-wrap rounded-xl bg-muted p-1 ${className}`}
    >
      {options.map(([v, text]) => (
        <button
          key={v}
          type="button"
          aria-pressed={v === value}
          onClick={() => onChange(v)}
          className={`min-h-[44px] flex-auto rounded-lg px-3 text-sm font-semibold transition-colors ${v === value ? 'bg-card text-foreground shadow-card' : 'text-muted-foreground hover:text-foreground'}`}
        >
          {text}
        </button>
      ))}
    </div>
  );
}

/** Switches every amount in the result, the chart and the table at once. */
export function EuroChoice({ className }: { className?: string }) {
  const euros = useStore((s) => s.euros);
  const setEuros = useStore((s) => s.setEuros);
  return (
    <Choice
      label="Show amounts"
      value={euros}
      onChange={setEuros}
      className={className}
      options={[
        ['today', "Today's prices"],
        ['future', 'With inflation'],
      ]}
    />
  );
}

/** A soft round badge that gives a row its own face. Decoration only. */
export function IconBadge({ icon: Icon }: { icon: LucideIcon }) {
  return (
    <span
      aria-hidden
      className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-accent text-primary"
    >
      <Icon className="h-5 w-5" />
    </span>
  );
}
