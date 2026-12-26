"use client";

import { useEffect, useState } from "react";
import { AttendanceList } from "@/components/attendance-list";
import { OfflineSync } from "@/components/offline-sync";
import { draftsOnThisDevice } from "@/lib/attendance-device";
import { GROUP_LABELS, type Draft } from "@/lib/attendance-draft";
import { formatDay } from "@/lib/dates";

export function OfflineLists() {
  const [saved, setSaved] = useState<{
    drafts: Draft[];
    chosen: string | null;
  } | null>(null);

  useEffect(() => {
    let current = true;
    void draftsOnThisDevice().then((drafts) => {
      if (!current) return;
      const chosen = new URLSearchParams(window.location.search).get("list");
      setSaved({ drafts, chosen });
    });
    return () => {
      current = false;
    };
  }, []);

  if (!saved) return <main aria-busy="true" />;

  const list = saved.drafts.find(({ listId }) => listId === saved.chosen);
  if (list) {
    return (
      <>
        <OfflineSync loginId={list.loginId} />
        <AttendanceList server={list} canSubmit />
      </>
    );
  }

  return (
    <main className="max-w-xl">
      <h1>You are offline</h1>
      {saved.drafts.length > 0 ? (
        <>
          <p>These lists are saved on this device and work without internet.</p>
          <ul className="mt-4 border-b border-line">
            {saved.drafts.map((draft) => (
              <li key={draft.listId} className="p-0">
                <a
                  href={`/offline?list=${draft.listId}`}
                  className="flex min-h-14 flex-col justify-center py-2 text-ink no-underline"
                >
                  <span className="font-semibold">
                    {GROUP_LABELS[draft.group]}
                  </span>
                  <span className="text-sm text-muted">
                    {formatDay(draft.serviceDate, { long: true })}
                    {draft.finishedAt ? " · Waiting to be sent" : ""}
                  </span>
                </a>
              </li>
            ))}
          </ul>
        </>
      ) : (
        <p>
          No attendance list is saved on this device. Open a list once with
          internet, and it will then work without it.
        </p>
      )}
      {/* A plain link, so the page is asked for again from the start. */}
      <p className="mt-6">
        <a href="/attendance" className="inline-flex min-h-11 items-center">
          Try again
        </a>
      </p>
    </main>
  );
}
