"use client";

// A plain on/off switch: one tap, and it says what it means.
export function Switch({
  checked,
  onChange,
  label,
  disabled = false,
}: {
  checked: boolean;
  onChange: (next: boolean) => void;
  label: string;
  disabled?: boolean;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      disabled={disabled}
      onClick={() => onChange(!checked)}
      className={`flex! min-h-14 w-full items-center justify-between gap-4 rounded-xl border-line! bg-card! px-4! text-left font-medium text-ink! ${
        disabled ? "opacity-60" : ""
      }`}
    >
      {label}
      <span
        aria-hidden="true"
        className={`relative h-7 w-12 shrink-0 rounded-full transition-colors ${
          checked ? "bg-blue" : "bg-control"
        }`}
      >
        <span
          className={`absolute top-0.5 size-6 rounded-full bg-white shadow-sm transition-[left] ${
            checked ? "left-[1.375rem]" : "left-0.5"
          }`}
        />
      </span>
    </button>
  );
}

// A row of choices where exactly one is on, such as the look of the app.
export function Segmented<T extends string>({
  name,
  value,
  options,
  onChange,
}: {
  name: string;
  value: T;
  options: Array<{ value: T; label: string }>;
  onChange: (next: T) => void;
}) {
  return (
    <div
      role="radiogroup"
      aria-label={name}
      className="inline-flex w-full rounded-xl bg-surface p-1 tablet:w-auto"
    >
      {options.map((option) => (
        <button
          key={option.value}
          type="button"
          role="radio"
          aria-checked={value === option.value}
          onClick={() => onChange(option.value)}
          className={`m-0! min-h-11! flex-auto basis-auto whitespace-nowrap rounded-lg px-4! text-sm! ${
            value === option.value
              ? "border-transparent! bg-card! text-ink!"
              : "border-transparent! bg-transparent! text-muted! shadow-none!"
          }`}
        >
          {option.label}
        </button>
      ))}
    </div>
  );
}
