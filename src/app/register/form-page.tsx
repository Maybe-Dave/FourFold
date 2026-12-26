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

const actions = {
  adults: registerAdultsAction,
  teens: registerTeensAction,
  children: registerChildrenAction,
};

// The QR code opens this without a group, so the person must choose one.
// Links from an attendance list already know the group.
export function RegistrationFormPage({
  serviceGroup,
}: {
  serviceGroup?: RegistrationGroup;
}) {
  return (
    <EntryPage
      compact
      title="Welcome!"
      intro="We are glad you are here. This takes about a minute."
    >
      <Suspense fallback={<p>Loading the form…</p>}>
        <FreshForm serviceGroup={serviceGroup} />
      </Suspense>
    </EntryPage>
  );
}

// Every visit gets its own id, so sending the same form twice saves it once.
async function FreshForm({ serviceGroup }: { serviceGroup?: RegistrationGroup }) {
  await connection();
  return (
    <RegistrationForm
      actions={actions}
      initialGroup={serviceGroup}
      submissionId={randomUUID()}
      anotherHref={serviceGroup ? `/register/${serviceGroup}` : "/register"}
    />
  );
}
