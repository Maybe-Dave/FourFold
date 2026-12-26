export function lagosToday(now = new Date()): string {
  return lagosDate(now);
}

export function lagosDate(date: Date | string): string {
  const instant = typeof date === "string" ? new Date(date) : date;
  if (Number.isNaN(instant.getTime())) {
    throw new Error("Could not determine the date in Africa/Lagos.");
  }
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Africa/Lagos",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(instant);
  const values = new Map(parts.map(({ type, value }) => [type, value]));
  const year = values.get("year");
  const month = values.get("month");
  const day = values.get("day");
  if (!year || !month || !day) {
    throw new Error("Could not determine the date in Africa/Lagos.");
  }
  return `${year}-${month}-${day}`;
}

export function formatLagosDateTime(date: Date | string): string {
  const instant = typeof date === "string" ? new Date(date) : date;
  if (Number.isNaN(instant.getTime())) {
    throw new Error("Could not format the time in Africa/Lagos.");
  }
  return new Intl.DateTimeFormat("en-GB", {
    timeZone: "Africa/Lagos",
    day: "numeric",
    month: "short",
    year: "numeric",
    hour: "numeric",
    minute: "2-digit",
    hourCycle: "h12",
  }).format(instant);
}

// "12 March 1990", for a plain date such as 1990-03-12.
export function formatDate(date: string): string {
  return new Intl.DateTimeFormat("en-GB", {
    timeZone: "UTC",
    day: "numeric",
    month: "long",
    year: "numeric",
  }).format(new Date(`${date}T00:00:00Z`));
}

// Shows a plain date such as 2026-12-27, which already is a Lagos date.
// "Sun 27 Dec", or "Sunday 27 December" when long. Other years get the year.
export function formatDay(
  date: string,
  { long = false, today }: { long?: boolean; today?: string } = {}
): string {
  const text = new Intl.DateTimeFormat("en-GB", {
    timeZone: "UTC",
    weekday: long ? "long" : "short",
    day: "numeric",
    month: long ? "long" : "short",
  })
    .format(new Date(`${date}T00:00:00Z`))
    .replace(",", "");
  const year = date.slice(0, 4);
  return today && today.slice(0, 4) !== year ? `${text} ${year}` : text;
}
