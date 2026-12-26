import { EntryPage } from "@/components/entry-page";
import { requireActiveLogin } from "@/lib/auth";
import { SetPasswordForm } from "./set-password-form";

export const instant = false;

export default async function SetPasswordPage() {
  await requireActiveLogin();

  return (
    <EntryPage title="Set your password" intro="Use at least 10 characters.">
      <SetPasswordForm />
    </EntryPage>
  );
}
