import { RegistrationFormPage } from "../form-page";
import { Suspense } from "react";

export const instant = false;

export default function TeensRegistrationPage() {
  return (
    <Suspense fallback={<p>Loading registration form...</p>}>
      <RegistrationFormPage serviceGroup="teens" />
    </Suspense>
  );
}
