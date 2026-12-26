import Link from "next/link";
import { signOutAction } from "@/app/auth-actions";
import { Icon } from "@/components/icons";
import { ThemeSwitch } from "@/components/theme-switch";
import { getNavigationContext } from "@/lib/navigation-context";

export const instant = false;

export default async function AccountPage() {
  const { supabase, login, unitIds, navigation, roleSummary } =
    await getNavigationContext();
  const { data: units, error: unitsError } =
    unitIds.length > 0
      ? await supabase
          .from("units")
          .select("id, name")
          .in("id", unitIds)
          .order("name")
      : { data: [], error: null };

  if (unitsError) {
    throw new Error(`Could not load your units: ${unitsError.message}`);
  }

  return (
    <main>
      <h1 className="mb-1">{login.full_name}</h1>
      <p className="text-muted">{roleSummary}</p>
      {units.length > 0 ? (
        <p className="text-muted">
          Gets absence alerts for {units.map(({ name }) => name).join(", ")}
        </p>
      ) : null}

      {navigation.overflow.length > 0 ? (
        <nav aria-label="More sections" className="mt-5 tablet:hidden">
          {navigation.overflow.map((section) => (
            <Link
              key={section.id}
              href={section.href}
              className="mr-0 flex min-h-14 items-center gap-3 border-t border-line font-semibold text-ink no-underline last:border-b"
            >
              <Icon name={section.id} />
              {section.label}
              <Icon name="next" className="ml-auto size-5 text-muted" />
            </Link>
          ))}
        </nav>
      ) : null}

      <ThemeSwitch />

      <h2>Sign-in</h2>
      <p>
        <Link href="/set-password">Change your password</Link>
      </p>
      <form action={signOutAction}>
        <button type="submit" className="border-control bg-transparent text-ink">
          Sign out
        </button>
      </form>
    </main>
  );
}
