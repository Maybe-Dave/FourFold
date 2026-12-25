import { lagosToday } from "@/lib/dates";

export function hasServiceStarted(
  serviceDate: string,
  lagosStartTime: string | null,
  now: Date
): boolean {
  const today = lagosToday(now);
  if (serviceDate < today) return true;
  if (serviceDate > today) return false;
  if (!lagosStartTime) return true;

  const [hours, minutes] = lagosStartTime
    .slice(0, 5)
    .split(":")
    .map(Number);
  const startMinuteOfDay = hours * 60 + minutes;
  const nowParts = new Intl.DateTimeFormat("en-GB", {
    timeZone: "Africa/Lagos",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).formatToParts(now);
  const values = new Map(nowParts.map(({ type, value }) => [type, value]));
  const currentMinuteOfDay =
    Number(values.get("hour")) * 60 + Number(values.get("minute"));
  return currentMinuteOfDay >= startMinuteOfDay;
}
