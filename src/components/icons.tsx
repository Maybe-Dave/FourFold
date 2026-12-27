import type { SectionId } from "@/lib/navigation";

const PATHS = {
  home: "M4 11l8-7 8 7v9h-5v-6H9v6H4z",
  attendance:
    "M9 6h11M9 12h11M9 18h11M3.5 6l1 1 2-2M3.5 12l1 1 2-2M3.5 18l1 1 2-2",
  people:
    "M9 4.5a3.5 3.5 0 100 7 3.5 3.5 0 000-7zM2.5 20c.5-4 3-6 6.5-6s6 2 6.5 6M16 5a3.5 3.5 0 010 6.5M18 14.5c2 .8 3.2 2.7 3.5 5.5",
  "follow-up":
    "M5 4h4l1.5 4.5L8 10.5a12 12 0 005.5 5.5l2-2.5L20 15v4c0 .6-.4 1-1 1C10.5 20 4 13.5 4 5c0-.6.4-1 1-1z",
  calendar:
    "M5.5 5h13A1.5 1.5 0 0120 6.5v12a1.5 1.5 0 01-1.5 1.5h-13A1.5 1.5 0 014 18.5v-12A1.5 1.5 0 015.5 5zM4 10h16M8 3v4M16 3v4",
  admin:
    "M12 3l7 3v5.5c0 4.2-2.8 7.6-7 9.5-4.2-1.9-7-5.3-7-9.5V6zM9 12l2 2 4-4",
  more: "M4 7h16M4 12h16M4 17h16",
  bell: "M6 16v-5a6 6 0 0112 0v5l1.5 2h-15zM10 21h4",
  next: "M9 5l7 7-7 7",
  back: "M15 5l-7 7 7 7",
  phone:
    "M5 4h4l1.5 4.5L8 10.5a12 12 0 005.5 5.5l2-2.5L20 15v4c0 .6-.4 1-1 1C10.5 20 4 13.5 4 5c0-.6.4-1 1-1z",
  pencil:
    "M4 20l1-4L16.5 4.5a2.1 2.1 0 013 3L8 19l-4 1z",
  search: "M10.5 4a6.5 6.5 0 100 13 6.5 6.5 0 000-13zM15.5 15.5L20 20",
  close: "M6 6l12 12M18 6L6 18",
  check: "M5 12.5l4.5 4.5L19 7.5",
  add: "M12 5v14M5 12h14",
  "phone-install":
    "M8 3h8a1.5 1.5 0 011.5 1.5v15A1.5 1.5 0 0116 21H8a1.5 1.5 0 01-1.5-1.5v-15A1.5 1.5 0 018 3zM12 7.5v6M9.5 11l2.5 2.5 2.5-2.5",
  mail: "M5 5.5h14A1.5 1.5 0 0120.5 7v10a1.5 1.5 0 01-1.5 1.5H5A1.5 1.5 0 013.5 17V7A1.5 1.5 0 015 5.5zM4 7l8 6 8-6",
  lock: "M7 11h10a1.5 1.5 0 011.5 1.5v6A1.5 1.5 0 0117 20H7a1.5 1.5 0 01-1.5-1.5v-6A1.5 1.5 0 017 11zM8.5 11V8a3.5 3.5 0 017 0v3",
  show: "M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12zM12 9.2a2.8 2.8 0 100 5.6 2.8 2.8 0 000-5.6z",
  sun: "M12 7.6a4.4 4.4 0 100 8.8 4.4 4.4 0 000-8.8zM12 2.5v2.2M12 19.3v2.2M4.2 4.2l1.6 1.6M18.2 18.2l1.6 1.6M2.5 12h2.2M19.3 12h2.2M4.2 19.8l1.6-1.6M18.2 5.8l1.6-1.6",
  moon: "M20.5 14.8A8.6 8.6 0 019.2 3.5a8.6 8.6 0 1011.3 11.3z",
  device: "M4.5 5h15A1.5 1.5 0 0121 6.5v8a1.5 1.5 0 01-1.5 1.5h-15A1.5 1.5 0 013 14.5v-8A1.5 1.5 0 014.5 5zM9 20h6M12 16v4",
  hide: "M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12zM12 9.2a2.8 2.8 0 100 5.6 2.8 2.8 0 000-5.6zM4 4l16 16",
} satisfies Record<
  | SectionId
  | "more"
  | "bell"
  | "next"
  | "mail"
  | "lock"
  | "show"
  | "hide"
  | "back"
  | "search"
  | "phone"
  | "pencil"
  | "close"
  | "check"
  | "add"
  | "phone-install"
  | "sun"
  | "moon"
  | "device",
  string
>;

export type IconName = keyof typeof PATHS;

// Icons always sit beside words, so screen readers can skip them.
export function Icon({
  name,
  className = "size-6",
}: {
  name: IconName;
  className?: string;
}) {
  return (
    <svg
      viewBox="0 0 24 24"
      className={`shrink-0 ${className}`}
      fill="none"
      stroke="currentColor"
      strokeWidth={1.8}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d={PATHS[name]} />
    </svg>
  );
}
