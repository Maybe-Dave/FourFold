import Link from "next/link";
import { EntryPage } from "@/components/entry-page";
import { SubmitButton } from "@/components/submit-button";
import { confirmAction } from "./actions";

export const instant = false;

type SearchParams = {
  token_hash?: string | string[];
  type?: string | string[];
  error?: string | string[];
};

function firstValue(value: string | string[] | undefined): string | null {
  return typeof value === "string" ? value : null;
}

export default async function ConfirmPage({
  searchParams,
}: {
  searchParams: Promise<SearchParams>;
}) {
  const params = await searchParams;
  const tokenHash = firstValue(params.token_hash);
  const type = firstValue(params.type);
  const acceptedType = type === "invite" || type === "recovery";

  if (!tokenHash || !acceptedType || firstValue(params.error)) {
    return (
      <EntryPage
        title="This link no longer works"
        intro="Each link works once, and only for a short time."
      >
        <Link
          href="/forgot-password"
          className="flex min-h-12 items-center justify-center rounded-lg bg-ink px-5 font-semibold text-page no-underline"
        >
          Send me a new link
        </Link>
        <p className="mt-5">
          Invited, and never set a password? Ask the person who invited you to
          send a new invitation.
        </p>
        <p>
          <Link href="/login" className="inline-flex min-h-11 items-center">
            Back to sign in
          </Link>
        </p>
      </EntryPage>
    );
  }

  return (
    <EntryPage
      title={type === "invite" ? "Welcome to FourFold" : "Reset your password"}
      intro={
        type === "invite"
          ? "You have been invited. Next, choose a password."
          : "Next, choose a new password."
      }
    >
      {/* The link is only used up by this press, so an email scanner that
          opens it first does no harm. */}
      <form action={confirmAction} className="max-w-none">
        <input type="hidden" name="token_hash" value={tokenHash} />
        <input type="hidden" name="type" value={type} />
        <SubmitButton busy="Checking...">Continue</SubmitButton>
      </form>
    </EntryPage>
  );
}
