import Link from "next/link";
import { EntryPage } from "@/components/entry-page";
import { ForgotPasswordForm } from "./forgot-password-form";

export default function ForgotPasswordPage() {
  return (
    <EntryPage
      title="Reset your password"
      intro="Enter your email and we will send you a link to set a new one."
    >
      <ForgotPasswordForm />
      <p className="mt-5">
        <Link href="/login">Back to sign in</Link>
      </p>
    </EntryPage>
  );
}
