import { EntryPage } from "@/components/entry-page";
import { LoginForm } from "./login-form";

export default function LoginPage() {
  return (
    <EntryPage title="Sign in" intro="Use the email your invitation was sent to.">
      <LoginForm />
    </EntryPage>
  );
}
