"use client";

import { useRouter } from "next/navigation";
import { useCallback } from "react";
import { AttendanceList } from "@/components/attendance-list";
import type { ServerList } from "@/lib/attendance-draft";
import { AttendanceListReviewForms, ConfirmListForm } from "../../attendance-forms";

// The attendance list with the parts that only work online.
export function ListScreen({
  server,
  canSubmit,
  isAssignedTaker,
  comparison,
  details,
}: {
  server: ServerList;
  canSubmit: boolean;
  isAssignedTaker: boolean;
  comparison?: string;
  details: string[];
}) {
  const router = useRouter();
  const refresh = useCallback(() => router.refresh(), [router]);

  return (
    <AttendanceList
      server={server}
      canSubmit={canSubmit}
      comparison={comparison}
      onServerChange={refresh}
      notice={
        <>
          {details.map((detail) => (
            <p key={detail} className="mt-0.5 text-sm text-muted">
              {detail}
            </p>
          ))}
          {server.status === "open" && isAssignedTaker ? (
            <ConfirmListForm listId={server.listId} />
          ) : null}
        </>
      }
      review={
        server.isEditor
          ? (revision) => (
              <AttendanceListReviewForms
                listId={server.listId}
                revision={revision}
                status={server.status}
              />
            )
          : undefined
      }
    />
  );
}
