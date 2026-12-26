type Row = { id: string; name: string; present: number; members: number; percent: number };

// Present against members, as a bar each. Numbers are beside every bar, so
// the bars are never the only way to read it.
export function Bars({ rows }: { rows: Row[] }) {
  if (rows.length === 0) return <p className="text-muted">Nothing to show yet.</p>;
  return (
    <ul className="mt-2">
      {rows.map((row) => (
        <li key={row.id} className="border-0 py-2">
          <p className="my-0 flex justify-between gap-3">
            <span className="font-semibold">{row.name}</span>
            <span>
              {row.present} of {row.members}
              <span className="text-muted"> · {row.percent}%</span>
            </span>
          </p>
          <span className="mt-1 block h-2 w-full rounded-full bg-surface">
            <span
              className="block h-2 rounded-full bg-blue"
              style={{ width: `${Math.min(100, Math.max(0, row.percent))}%` }}
            />
          </span>
        </li>
      ))}
    </ul>
  );
}
