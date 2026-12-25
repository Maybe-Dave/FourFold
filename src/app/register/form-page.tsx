import { connection } from "next/server";
import { randomUUID } from "node:crypto";
import type { RegistrationGroup } from "@/lib/registration";
import {
  registerAdultsAction,
  registerChildrenAction,
  registerTeensAction,
} from "./actions";
import { RegistrationForm } from "./registration-form";

const groupTitles: Record<RegistrationGroup, string> = {
  adults: "Adult registration",
  teens: "Teen registration",
  children: "Children registration",
};

const phoneLabels: Record<RegistrationGroup, string> = {
  adults: "Phone number",
  teens: "Parent or guardian phone number",
  children: "Parent or guardian phone number",
};

const actions = {
  adults: registerAdultsAction,
  teens: registerTeensAction,
  children: registerChildrenAction,
};

export async function RegistrationFormPage({
  serviceGroup,
}: {
  serviceGroup: RegistrationGroup;
}) {
  await connection();
  const submissionId = randomUUID();
  const formPath = `/register/${serviceGroup}`;

  return (
    <main>
      <h1>{groupTitles[serviceGroup]}</h1>
      <RegistrationForm
        action={actions[serviceGroup]}
        submissionId={submissionId}
        phoneLabel={phoneLabels[serviceGroup]}
        anotherHref={formPath}
      />
    </main>
  );
}
