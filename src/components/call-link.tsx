import { Icon } from "@/components/icons";
import { shownPhone } from "@/lib/phone";

// One way to call a person, so the button looks the same everywhere.
export function CallLink({
  phone,
  name,
  parent = false,
  big = false,
  className = "",
}: {
  phone: string;
  name: string;
  parent?: boolean;
  big?: boolean;
  className?: string;
}) {
  const label = `Call ${name} on ${shownPhone(phone)}${
    parent ? ", a parent or guardian's phone" : ""
  }`;
  return (
    <a
      href={`tel:${phone}`}
      aria-label={label}
      className={`flex min-h-12 items-center justify-center gap-2 rounded-lg px-4 font-medium no-underline ${
        big
          ? "bg-ink text-page"
          : "border border-control bg-transparent text-ink"
      } ${className}`}
    >
      <Icon name="phone" className="size-5" />
      <span aria-hidden="true">Call {shownPhone(phone)}</span>
    </a>
  );
}
