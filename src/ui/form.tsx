import {
  Fragment,
  useEffect,
  useId,
  useRef,
  useState,
  type FormEvent,
  type ReactNode,
} from 'react';
import { isVisible, readDraft, type Draft, type Errors, type Field, type Values } from './draft';
import { Button, Details } from './kit';

const inputClass = (error?: string) =>
  `block min-h-[52px] w-full rounded-xl border bg-card px-4 text-base ${error ? 'border-short' : 'border-[#83958e]'}`;

function FieldRow({
  field,
  value,
  error,
  onChange,
}: {
  field: Field;
  value: string | boolean | undefined;
  error?: string;
  onChange: (v: string | boolean) => void;
}) {
  const id = useId();
  const described =
    [field.hint && `${id}-hint`, error && `${id}-error`].filter(Boolean).join(' ') || undefined;
  const common = {
    id,
    name: field.name,
    'aria-describedby': described,
    'aria-invalid': error ? true : undefined,
  };
  const messages = (
    <>
      {field.hint && (
        <p id={`${id}-hint`} className="mt-1 text-sm text-muted-foreground">
          {field.hint}
        </p>
      )}
      {error && (
        <p id={`${id}-error`} className="mt-1 text-sm font-medium text-short">
          {error}
        </p>
      )}
    </>
  );

  if (field.type === 'check') {
    return (
      <div>
        <label htmlFor={id} className="flex min-h-[44px] items-center gap-3">
          <input
            {...common}
            type="checkbox"
            checked={value === true}
            onChange={(e) => onChange(e.target.checked)}
            className="h-5 w-5 shrink-0 accent-primary"
          />
          <span>{field.label}</span>
        </label>
        {messages}
      </div>
    );
  }

  const text = typeof value === 'string' ? value : '';
  const unit = { money: '€', percent: '%', age: '', number: '', text: '', date: '', select: '' }[
    field.type
  ];
  return (
    <div>
      <label htmlFor={id} className="mb-1.5 block font-semibold">
        {field.label}
        {unit && ` (${unit})`}
        {field.optional && <span className="font-normal text-muted-foreground"> – optional</span>}
      </label>
      {field.type === 'select' ? (
        <select
          {...common}
          value={text}
          onChange={(e) => onChange(e.target.value)}
          className={inputClass(error)}
        >
          {field.options!.map((o) => (
            <option key={o.value} value={o.value}>
              {o.label}
            </option>
          ))}
        </select>
      ) : (
        <input
          {...common}
          type={field.type === 'date' ? 'date' : 'text'}
          inputMode={
            field.type === 'age'
              ? 'numeric'
              : ['text', 'date'].includes(field.type)
                ? undefined
                : 'decimal'
          }
          autoComplete="off"
          maxLength={field.type === 'text' ? 80 : undefined}
          value={text}
          onChange={(e) => onChange(e.target.value)}
          className={inputClass(error)}
        />
      )}
      {messages}
    </div>
  );
}

/** Unsaved input by view, so closing one with Back never loses typing (M8). */
const unsaved = new Map<string, Draft>();

export function Form({
  id,
  fields,
  initial,
  check,
  onSave,
  onChange,
  submitLabel = 'Save',
  keepUnsaved = true,
  children,
}: {
  /** Identifies the view when it is reopened. */
  id: string;
  fields: Field[];
  initial: Draft;
  /** Rules that involve more than one field. */
  check?: (values: Values) => Errors;
  onSave: (values: Values, draft: Draft) => void;
  onChange?: (draft: Draft) => void;
  submitLabel?: string;
  /** Off when the caller stores every change itself. */
  keepUnsaved?: boolean;
  children?: ReactNode;
}) {
  const [restored] = useState(() => unsaved.has(id));
  const [draft, setDraft] = useState<Draft>(() => unsaved.get(id) ?? initial);
  const [errors, setErrors] = useState<Errors>({});
  const [showRestored, setShowRestored] = useState(restored);
  // Decided once: folding up while someone types would hide their own words.
  const [moreOpen] = useState(() => fields.some((f) => f.more && draft[f.name]));
  const form = useRef<HTMLFormElement>(null);

  useEffect(() => {
    if (Object.keys(errors).length === 0) return;
    const invalid = form.current?.querySelector<HTMLElement>('[aria-invalid]');
    invalid?.focus();
    invalid?.scrollIntoView({ block: 'center' });
  }, [errors]);

  const change = (name: string, value: string | boolean) => {
    const next = { ...draft, [name]: value };
    setDraft(next);
    if (keepUnsaved) unsaved.set(id, next);
    onChange?.(next);
  };

  const submit = (e: FormEvent) => {
    e.preventDefault();
    const { values, errors: found } = readDraft(fields, draft);
    const all = Object.keys(found).length ? found : (check?.(values) ?? {});
    setErrors(all);
    if (Object.keys(all).length) return;
    unsaved.delete(id);
    onSave(values, draft);
  };

  const folded = (f: Field) => (typeof f.more === 'function' ? f.more(draft) : f.more === true);
  const visible = fields.filter((f) => isVisible(f, draft));
  const extra = visible.filter(folded);
  const row = (f: Field) => (
    <Fragment key={f.name}>
      {f.heading && <h2 className="pt-2 text-lg font-bold tracking-tight">{f.heading}</h2>}
      <FieldRow
        field={f}
        value={draft[f.name]}
        error={errors[f.name]}
        onChange={(v) => change(f.name, v)}
      />
    </Fragment>
  );

  return (
    <form ref={form} onSubmit={submit} noValidate className="space-y-5">
      {showRestored && (
        <p role="status" className="rounded-xl bg-accent p-3 text-sm">
          Your unsaved changes are back.{' '}
          <button
            type="button"
            className="font-semibold underline"
            onClick={() => {
              unsaved.delete(id);
              setDraft(initial);
              setShowRestored(false);
            }}
          >
            Discard them
          </button>
        </p>
      )}
      {visible.filter((f) => !folded(f)).map(row)}
      {extra.length > 0 && (
        <Details title="More options" open={moreOpen || extra.some((f) => errors[f.name])}>
          <div className="space-y-5 pt-1">{extra.map(row)}</div>
        </Details>
      )}
      {/* In view on long forms, but out of the way when a keyboard leaves little room. */}
      <div className="z-10 -mx-4 bg-background px-4 py-3 [@media(min-height:500px)]:sticky [@media(min-height:500px)]:bottom-0">
        <Button type="submit" className="w-full">
          {submitLabel}
        </Button>
      </div>
      {children}
    </form>
  );
}
