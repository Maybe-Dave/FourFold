import { formatDay } from "@/lib/dates";

type Sunday = { service_date: string; total: number };

const WIDTH = 320;
const HEIGHT = 110;
const PADDING = 8;

// A plain line of the last Sundays. No chart library, so the page stays light.
export function TrendChart({ sundays }: { sundays: Sunday[] }) {
  const days = [...sundays].sort((a, b) =>
    a.service_date.localeCompare(b.service_date)
  );
  if (days.length < 2) return null;

  const totals = days.map(({ total }) => total);
  const highest = Math.max(...totals);
  const lowest = Math.min(...totals);
  const span = highest - lowest || 1;
  const points = days.map(({ total }, index) => ({
    x: PADDING + (index * (WIDTH - PADDING * 2)) / (days.length - 1),
    y:
      HEIGHT -
      PADDING -
      ((total - lowest) / span) * (HEIGHT - PADDING * 2),
  }));
  const last = points[points.length - 1];

  return (
    <figure className="my-0">
      <div className="flex justify-between text-sm text-muted">
        <span>{formatDay(days[0].service_date)}</span>
        <span>{formatDay(days[days.length - 1].service_date)}</span>
      </div>
      <svg
        viewBox={`0 0 ${WIDTH} ${HEIGHT}`}
        preserveAspectRatio="none"
        role="img"
        aria-label={`Attendance over the last ${days.length} Sundays: lowest ${lowest}, highest ${highest}, latest ${totals[totals.length - 1]}.`}
        className="h-28 w-full text-blue computer:h-40"
      >
        <polyline
          points={points.map(({ x, y }) => `${x},${y}`).join(" ")}
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinejoin="round"
          strokeLinecap="round"
          vectorEffect="non-scaling-stroke"
        />
        {points.map(({ x, y }, index) => (
          <circle
            key={days[index].service_date}
            cx={x}
            cy={y}
            r={index === points.length - 1 ? 4 : 2}
            fill="currentColor"
            vectorEffect="non-scaling-stroke"
          />
        ))}
        <line
          x1={last.x}
          y1={last.y}
          x2={last.x}
          y2={HEIGHT}
          stroke="currentColor"
          strokeWidth="1"
          strokeDasharray="3 3"
          vectorEffect="non-scaling-stroke"
        />
      </svg>
      <figcaption className="flex justify-between text-sm text-muted">
        <span>Lowest {lowest}</span>
        <span>Highest {highest}</span>
      </figcaption>
    </figure>
  );
}
