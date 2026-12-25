import { RegistrationFormPage } from "../form-page";
import { Suspense } from "react";

export const instant = false;

export default function ChildrenRegistrationPage() {
  return (
    <Suspense fallback={<p>Loading registration form...</p>}>
      <RegistrationFormPage serviceGroup="children" />
    </Suspense>
  );
}
