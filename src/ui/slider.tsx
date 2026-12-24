import { useId } from 'react';

/** One number, changed by finger, mouse or arrow keys, with its meaning in words. */
export function Slider({
  label,
  text,
  detail,
  value,
  min,
  max,
  step,
  onChange,
}: {
  label: string;
  /** The value in words, such as "€1,800 a month". */
  text: string;
  detail?: string;
  value: number;
  min: number;
  max: number;
  step: number;
  onChange: (value: number) => void;
}) {
  const id = useId();
  return (
    <div>
      <div className="flex flex-wrap items-baseline justify-between gap-x-3">
        <label htmlFor={id} className="min-w-0 break-words font-semibold">
          {label}
        </label>
        <span aria-hidden className="font-bold tabular-nums">
          {text}
        </span>
      </div>
      <input
        id={id}
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        aria-valuetext={text}
        aria-describedby={detail ? `${id}-detail` : undefined}
        onChange={(e) => onChange(Number(e.target.value))}
        className="block h-11 w-full accent-primary"
      />
      {detail && (
        <p id={`${id}-detail`} className="-mt-1 text-sm text-muted-foreground">
          {detail}
        </p>
      )}
    </div>
  );
}
