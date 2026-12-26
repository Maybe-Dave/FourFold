import { EntryPage } from "@/components/entry-page";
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
  const validLink = Boolean(tokenHash && acceptedType);

  return (
    <EntryPage title="Confirm your account">
      {firstValue(params.error) ? (
        <p role="alert">This link could not be confirmed. Request a new one.</p>
      ) : null}
      {validLink ? (
        <form action={confirmAction}>
          <input type="hidden" name="token_hash" value={tokenHash ?? ""} />
          <input type="hidden" name="type" value={type ?? ""} />
          <p>Press the button to continue securely.</p>
          <button type="submit" className="w-full">Continue</button>
        </form>
      ) : (
        <p>This confirmation link is invalid or incomplete.</p>
      )}
    </EntryPage>
  );
}
