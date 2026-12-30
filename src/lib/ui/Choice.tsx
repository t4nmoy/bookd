interface ChoiceProps<T extends string> {
  label: string;
  value: T;
  options: { value: T; name: string; count?: number }[];
  onChange(value: T): void;
}

// A few buttons side by side, of which one is on.
export function Choice<T extends string>({ label, value, options, onChange }: ChoiceProps<T>) {
  return (
    <div className="choice" role="group" aria-label={label}>
      {options.map(({ value: own, name, count }) => (
        <button key={own} type="button" aria-pressed={own === value} onClick={() => onChange(own)}>
          {name}
          {count !== undefined && <span className="choice__count">{count.toLocaleString('en')}</span>}
        </button>
      ))}
    </div>
  );
}
