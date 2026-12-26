import type { Draft, Refusal } from "./attendance-draft";
import { readDrafts, updateDraft } from "./attendance-store";

export type SkippedPerson = {
  id: string;
  name: string;
  reason: "moved_group" | "first_visit_later";
};

export type SendResult =
  | {
      kind: "sent";
      submissionId: string;
      revision: number;
      presentIds: string[];
      skipped: SkippedPerson[];
      late: boolean;
    }
  | { kind: "refused"; submissionId: string; refusal: Refusal }
  // Worth trying again by itself: no internet, or the server is busy.
  | { kind: "waiting"; submissionId: string; signedOut: boolean };

const REFUSALS: readonly string[] = [
  "newer_copy_exists",
  "changed_since_loaded",
  "deadline_passed",
  "not_started",
  "already_approved",
  "not_allowed",
  "invalid_data",
] satisfies Refusal[];

const SEND_TIMEOUT_MS = 20_000;

export async function sendDraft(draft: Draft): Promise<SendResult> {
  const { submissionId } = draft;
  const waiting: SendResult = { kind: "waiting", submissionId, signedOut: false };
  let body: Record<string, unknown>;
  try {
    const response = await fetch(
      `/api/attendance/lists/${draft.listId}/submissions`,
      {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          submission_id: submissionId,
          member_ids: draft.presentIds,
          finished_at: draft.finishedAt,
          expected_revision: draft.isEditor ? draft.revision : null,
        }),
        signal: AbortSignal.timeout(SEND_TIMEOUT_MS),
      }
    );
    body = (await response.json()) as Record<string, unknown>;
  } catch {
    return waiting;
  }

  const code = String(body.code);
  if (code === "saved" || code === "already_saved") {
    return {
      kind: "sent",
      submissionId,
      revision: Number(body.revision),
      presentIds: body.present_ids as string[],
      skipped: body.skipped_people as SkippedPerson[],
      late: body.uploaded_late === true,
    };
  }
  if (REFUSALS.includes(code)) {
    return { kind: "refused", submissionId, refusal: code as Refusal };
  }
  return { ...waiting, signedOut: code === "signed_out" };
}

type Listener = (listId: string, result: SendResult) => void;
const listeners = new Set<Listener>();
const sending = new Map<string, Promise<SendResult | null>>();

export function onSendResult(listener: Listener): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

// Remembers the result on the device, unless newer ticks were made meanwhile.
async function record(listId: string, result: SendResult): Promise<void> {
  if (result.kind === "waiting") return;
  await updateDraft(listId, (latest) => {
    if (latest.submissionId !== result.submissionId) {
      return result.kind === "sent"
        ? { ...latest, revision: result.revision }
        : latest;
    }
    return result.kind === "sent"
      ? null
      : { ...latest, finishedAt: null, refusal: result.refusal };
  });
}

// Sends one finished list. Calls for a list that is already on its way share
// the same attempt.
export function sendOnce(draft: Draft): Promise<SendResult | null> {
  const current = sending.get(draft.listId);
  if (current) return current;
  const attempt = (async () => {
    const result = await sendDraft(draft);
    // A device that cannot store anything still needs to hear the result.
    await record(draft.listId, result).catch(() => undefined);
    sending.delete(draft.listId);
    for (const listener of listeners) listener(draft.listId, result);
    return result;
  })();
  sending.set(draft.listId, attempt);
  return attempt;
}

// Sends every finished list this login left on the device.
export async function sendWaitingLists(loginId: string): Promise<void> {
  const drafts = await readDrafts().catch(() => []);
  await Promise.all(
    drafts
      .filter((draft) => draft.loginId === loginId && draft.finishedAt)
      .map(sendOnce)
  );
}
