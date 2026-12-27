"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { findSection, isWithin, type Navigation } from "@/lib/navigation";
import { Brand } from "./brand";
import { Icon, type IconName } from "./icons";
import { ThemeButton } from "./theme-button";

const FOCUS = "focus-visible:-outline-offset-2";

function BarItem({
  href,
  icon,
  label,
  current,
}: {
  href: string;
  icon: IconName;
  label: string;
  current: boolean;
}) {
  return (
    <Link
      href={href}
      aria-current={current ? "page" : undefined}
      className={`flex min-w-0 flex-1 flex-col items-center justify-center gap-0.5 text-xs ${FOCUS} ${
        current ? "font-bold text-blue" : "font-medium text-muted"
      }`}
    >
      <Icon name={icon} />
      {label}
    </Link>
  );
}

function SideItem({
  href,
  icon,
  label,
  current,
  badge = 0,
}: {
  href: string;
  icon: IconName;
  label: string;
  current: boolean;
  badge?: number;
}) {
  return (
    <Link
      href={href}
      aria-current={current ? "page" : undefined}
      className={`relative flex flex-col items-center gap-0.5 rounded-lg py-2 text-xs computer:min-h-12 computer:flex-row computer:gap-3 computer:px-3 computer:text-base ${FOCUS} ${
        current ? "bg-blue-tint font-bold text-blue" : "text-ink hover:bg-surface"
      }`}
    >
      <Icon name={icon} />
      {label}
      <UnreadBadge
        count={badge}
        className="absolute top-1 right-3 computer:static computer:ml-auto"
      />
    </Link>
  );
}

function UnreadBadge({
  count,
  className,
}: {
  count: number;
  className: string;
}) {
  if (count === 0) return null;
  return (
    <span
      className={`grid h-5 min-w-5 place-items-center rounded-full bg-red px-1 text-xs font-bold text-page ${className}`}
    >
      <span aria-hidden="true">{count > 99 ? "99+" : count}</span>
      <span className="sr-only">, {count} unread</span>
    </span>
  );
}

export function AppMenu({
  navigation,
  name,
  roleSummary,
  unread,
}: {
  navigation: Navigation;
  name: string;
  roleSummary: string;
  unread: number;
}) {
  const pathname = usePathname();
  const current = findSection(navigation.sections, pathname);
  const onNotifications = isWithin(pathname, "/notifications");
  const onAccount = isWithin(pathname, "/account");
  const barHasCurrent = navigation.bar.some(({ id }) => id === current?.id);

  return (
    <>
      <header className="glass flex items-center justify-between border-b border-line px-4 py-2 tablet:hidden print:hidden!">
        <Link href="/dashboard" className="flex min-h-12 items-center">
          <Brand />
        </Link>
        <div className="-mr-3 flex items-center">
          <ThemeButton className="size-12" />
          <Link
            href="/notifications"
            aria-current={onNotifications ? "page" : undefined}
            className={`relative grid size-12 place-items-center ${
              onNotifications ? "text-blue" : "text-ink"
            }`}
          >
            <Icon name="bell" />
            <span className="sr-only">Notifications</span>
            <UnreadBadge count={unread} className="absolute top-1 right-0.5" />
          </Link>
        </div>
      </header>

      <nav
        aria-label="Main"
        className="glass fixed inset-y-0 left-0 hidden w-24 flex-col gap-1 overflow-y-auto border-r border-line p-2 tablet:flex computer:w-56 computer:px-3 computer:py-5 print:hidden!"
      >
        <Link
          href="/dashboard"
          className="mb-3 flex justify-center py-2 computer:justify-start computer:px-3"
        >
          <Brand nameClass="sr-only computer:not-sr-only" />
        </Link>
        {navigation.sections.map((section) => (
          <SideItem
            key={section.id}
            href={section.href}
            icon={section.id}
            label={section.label}
            current={section.id === current?.id}
          />
        ))}
        <SideItem
          href="/notifications"
          icon="bell"
          label="Notifications"
          current={onNotifications}
          badge={unread}
        />
        <ThemeButton
          className="mt-auto w-full rounded-lg py-2 hover:bg-surface computer:justify-start computer:px-3"
          showLabel
        />
        <Link
          href="/account"
          aria-current={onAccount ? "page" : undefined}
          className={`flex min-h-12 flex-col justify-center rounded-lg px-1 py-2 text-center text-xs computer:px-3 computer:text-left computer:text-base ${FOCUS} ${
            onAccount ? "bg-blue-tint text-blue" : "text-ink hover:bg-surface"
          }`}
        >
          <span className="block font-semibold computer:hidden">Account</span>
          <span className="hidden font-semibold computer:block">{name}</span>
          <span className="hidden text-sm text-muted computer:block">
            {roleSummary}
          </span>
        </Link>
      </nav>

      <nav
        aria-label="Main"
        className="glass fixed inset-x-0 bottom-0 z-10 flex h-[calc(4rem+env(safe-area-inset-bottom))] border-t border-line pb-[env(safe-area-inset-bottom)] tablet:hidden print:hidden"
      >
        {navigation.bar.map((section) => (
          <BarItem
            key={section.id}
            href={section.href}
            icon={section.id}
            label={section.label}
            current={section.id === current?.id}
          />
        ))}
        <BarItem
          href="/account"
          icon="more"
          label="More"
          current={onAccount || Boolean(current && !barHasCurrent)}
        />
      </nav>
    </>
  );
}
