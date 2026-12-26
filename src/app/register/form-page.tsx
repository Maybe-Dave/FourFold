import Link from "next/link";
import { connection } from "next/server";
import { randomUUID } from "node:crypto";
import { Suspense } from "react";
import { EntryPage } from "@/components/entry-page";
import type { RegistrationGroup } from "@/lib/registration";
import {
  registerAdultsAction,
  registerChildrenAction,
  registerTeensAction,
} from "./actions";
import { RegistrationForm } from "./registration-form";

const groups = {
  adults: {
    label: "Adults",
    title: "Welcome!",
    intro: "Tell us about you. It takes about a minute.",
    nameLabel: "Full name",
    phoneLabel: "Phone number",
    action: registerAdultsAction,
  },
  teens: {
    label: "Teens",
    title: "Teen registration",
    intro: "Use the phone number of a parent or guardian.",
    nameLabel: "Teenager’s full name",
    phoneLabel: "Parent or guardian phone number",
    action: registerTeensAction,
  },
  children: {
    label: "Children",
    title: "Children registration",
    intro: "A parent, guardian or counselor fills this in for each child.",
    nameLabel: "Child’s full name",
    phoneLabel: "Parent or guardian phone number",
    action: registerChildrenAction,
  },
} satisfies Record<RegistrationGroup, unknown>;

export function RegistrationFormPage({
  serviceGroup,
}: {
  serviceGroup: RegistrationGroup;
}) {
  const group = groups[serviceGroup];

  return (
    <EntryPage compact title={group.title} intro={group.intro}>
      {/* For anyone who scanned the wrong code. */}
      <nav
        aria-label="Who is registering"
        className="mb-6 flex rounded-lg bg-surface p-1"
      >
        {(Object.keys(groups) as RegistrationGroup[]).map((key) => (
          <Link
            key={key}
            href={`/register/${key}`}
            aria-current={key === serviceGroup ? "page" : undefined}
            className={`mr-0! min-h-11! flex-1 justify-center rounded-md no-underline ${
              key === serviceGroup
                ? "bg-page font-bold text-ink"
                : "text-muted"
            }`}
          >
            {groups[key].label}
          </Link>
        ))}
      </nav>
      <Suspense fallback={<p>Loading the form…</p>}>
        <FreshForm serviceGroup={serviceGroup} />
      </Suspense>
    </EntryPage>
  );
}

// Every visit gets its own id, so sending the same form twice saves it once.
async function FreshForm({ serviceGroup }: { serviceGroup: RegistrationGroup }) {
  await connection();
  const { action, nameLabel, phoneLabel } = groups[serviceGroup];
  return (
    <RegistrationForm
      action={action}
      serviceGroup={serviceGroup}
      submissionId={randomUUID()}
      nameLabel={nameLabel}
      phoneLabel={phoneLabel}
      anotherHref={`/register/${serviceGroup}`}
    />
  );
}
