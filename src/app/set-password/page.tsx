import { EntryPage } from "@/components/entry-page";
import { requireActiveLogin } from "@/lib/auth";
import { SetPasswordForm } from "./set-password-form";

export const instant = false;

export default async function SetPasswordPage() {
  const { user } = await requireActiveLogin();

  return (
    <EntryPage title="Choose a password" intro={`For ${user.email}`}>
      <SetPasswordForm email={user.email ?? ""} />
    </EntryPage>
  );
}
