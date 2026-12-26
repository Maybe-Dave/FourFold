"use client";

import { useFormStatus } from "react-dom";

// Goes quiet after the first press, for links that only work once.
export function SubmitButton({
  children,
  busy,
}: {
  children: string;
  busy: string;
}) {
  const { pending } = useFormStatus();
  return (
    <button type="submit" disabled={pending} className="w-full">
      {pending ? busy : children}
    </button>
  );
}
