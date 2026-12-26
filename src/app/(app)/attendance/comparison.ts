import type { Enums } from "@/lib/supabase/database.types";

type SundayTotal = {
  service_date: string;
  service_group: Enums<"service_group">;
  unit_id: string | null;
  present_count: number;
};

// "9 more than the Sunday before (187)", from the newest approved Sunday
// before this one. Nothing when there is none.
export function compareWithLastSunday(
  totals: readonly SundayTotal[],
  group: Enums<"service_group">,
  serviceDate: string,
  present: number
): string | undefined {
  const earlier = totals
    .filter(
      (total) =>
        total.unit_id === null &&
        total.service_group === group &&
        total.service_date < serviceDate
    )
    .sort((a, b) => b.service_date.localeCompare(a.service_date))[0];
  if (!earlier) return undefined;

  const change = present - earlier.present_count;
  if (change === 0) return `The same as the Sunday before (${present})`;
  return `${Math.abs(change)} ${change > 0 ? "more" : "fewer"} than the Sunday before (${earlier.present_count})`;
}
