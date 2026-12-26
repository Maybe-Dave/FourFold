// A few choices shown as large buttons, so picking one takes a single tap.
// Underneath they are ordinary radio buttons.
export function ChoiceButtons({
  legend,
  name,
  options,
  value,
  onChange,
  errorId,
}: {
  legend: string;
  name: string;
  options: ReadonlyArray<{ value: string; label: string }>;
  value: string;
  onChange: (value: string) => void;
  errorId?: string;
}) {
  return (
    <fieldset aria-describedby={errorId}>
      <legend>{legend}</legend>
      <div className="mt-1.5 flex gap-3">
        {options.map((option) => (
          <label
            key={option.value}
            className={`flex-1 rounded-lg border px-3 ${
              value === option.value
                ? "border-blue bg-blue-tint font-semibold!"
                : errorId
                  ? "border-red"
                  : "border-control"
            }`}
          >
            <input
              type="radio"
              name={name}
              value={option.value}
              checked={value === option.value}
              onChange={() => onChange(option.value)}
            />
            {option.label}
          </label>
        ))}
      </div>
    </fieldset>
  );
}
