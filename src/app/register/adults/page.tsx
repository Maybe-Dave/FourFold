import { RegistrationFormPage } from "../form-page";
import { Suspense } from "react";

export const instant = false;

export default function AdultsRegistrationPage() {
  return (
    <Suspense fallback={<p>Loading registration form...</p>}>
      <RegistrationFormPage serviceGroup="adults" />
    </Suspense>
  );
}
