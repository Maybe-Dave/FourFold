import { requireActiveLogin } from "@/lib/auth";
import { SetPasswordForm } from "./set-password-form";

export const instant = false;

export default async function SetPasswordPage() {
  await requireActiveLogin();

  return (
    <main>
      <h1>Set your FourFold password</h1>
      <SetPasswordForm />
    </main>
  );
}
