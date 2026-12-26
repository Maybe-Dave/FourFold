"use client";

import { startTransition, useState } from "react";
import { signOutAction } from "@/app/auth-actions";
import { clearThisDevice, draftsOnThisDevice } from "@/lib/attendance-device";

export function SignOut() {
  const [unsent, setUnsent] = useState(false);

  async function signOut(force: boolean) {
    if (!force) {
      const drafts = await draftsOnThisDevice();
      if (drafts.some(({ changed }) => changed)) {
        setUnsent(true);
        return;
      }
    }
    await clearThisDevice();
    startTransition(() => signOutAction());
  }

  if (unsent) {
    return (
      <div className="mt-3 max-w-md">
        <p role="alert">
          An attendance list on this device has not been sent. Signing out
          deletes its ticks.
        </p>
        <div className="mt-3 flex flex-wrap gap-3">
          <button type="button" onClick={() => setUnsent(false)}>
            Stay signed in
          </button>
          <button
            type="button"
            className="border-control bg-transparent text-red"
            onClick={() => signOut(true)}
          >
            Delete ticks and sign out
          </button>
        </div>
      </div>
    );
  }

  return (
    <button
      type="button"
      className="mt-3 border-control bg-transparent text-ink"
      onClick={() => signOut(false)}
    >
      Sign out
    </button>
  );
}
