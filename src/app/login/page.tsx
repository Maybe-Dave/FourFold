import Link from "next/link";
import { EntryPage } from "@/components/entry-page";
import { LoginForm } from "./login-form";

export default function LoginPage() {
  return (
    <EntryPage title="Sign in">
      <LoginForm />
      <p className="mt-5">
        <Link href="/forgot-password">Forgot your password?</Link>
      </p>
    </EntryPage>
  );
}
