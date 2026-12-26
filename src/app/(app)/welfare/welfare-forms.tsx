"use client";

import {
  startTransition,
  useActionState,
  useEffect,
  useRef,
  type FormEvent,
  type ReactNode,
} from "react";
import {
  addFollowUpNoteAction,
  recordFollowUpResultAction,
  releaseFollowUpAction,
  takeFollowUpAction,
  type WelfareActionState,
} from "./actions";

const initialState: WelfareActionState = { status: "idle", message: "" };

type WelfareAction = (
  previous: WelfareActionState,
  formData: FormData
) => Promise<WelfareActionState>;

function ActionForm({
  action,
  clearOnSuccess = false,
  children,
}: {
  action: WelfareAction;
  clearOnSuccess?: boolean;
  children: (pending: boolean) => ReactNode;
}) {
  const [state, formAction, pending] = useActionState(action, initialState);
  const formRef = useRef<HTMLFormElement>(null);

  // Clear the typed fields once the server confirms the save, but keep the
  // "saved" message visible. form.reset() restores the empty defaults.
  useEffect(() => {
    if (clearOnSuccess && state.status === "success") {
      formRef.current?.reset();
    }
  }, [clearOnSuccess, state]);

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const formData = new FormData(event.currentTarget);
    startTransition(() => formAction(formData));
  }

  return (
    <form ref={formRef} onSubmit={submit}>
      {children(pending)}
      {state.message ? (
        <p aria-live="polite">
          {state.status === "error" ? "Error: " : ""}
          {state.message}
        </p>
      ) : null}
    </form>
  );
}

export function TakeFollowUpForm({
  listId,
  memberId,
}: {
  listId: string;
  memberId: string;
}) {
  return (
    <ActionForm action={takeFollowUpAction}>
      {(pending) => (
        <>
          <input type="hidden" name="list_id" value={listId} />
          <input type="hidden" name="member_id" value={memberId} />
          <button type="submit" disabled={pending}>
            {pending ? "Taking..." : "Take this name"}
          </button>
        </>
      )}
    </ActionForm>
  );
}

export function ReleaseFollowUpForm({
  followUpId,
  memberId,
  revision,
  canRelease,
}: {
  followUpId: string;
  memberId: string;
  revision: number;
  canRelease: boolean;
}) {
  // Only the person holding the follow-up sees a way to put the name back.
  if (!canRelease) return null;
  return (
    <ActionForm action={releaseFollowUpAction}>
      {(pending) => (
        <>
          <input type="hidden" name="follow_up_id" value={followUpId} />
          <input type="hidden" name="member_id" value={memberId} />
          <input type="hidden" name="revision" value={revision} />
          <button type="submit" disabled={pending}>
            {pending ? "Putting back..." : "Put name back"}
          </button>
        </>
      )}
    </ActionForm>
  );
}

export function FollowUpResultForm({
  followUpId,
  memberId,
  revision,
  currentResult,
}: {
  followUpId: string;
  memberId: string;
  revision: number;
  currentResult: string | null;
}) {
  return (
    <ActionForm action={recordFollowUpResultAction}>
      {(pending) => (
        <>
          <input type="hidden" name="follow_up_id" value={followUpId} />
          <input type="hidden" name="member_id" value={memberId} />
          <input type="hidden" name="revision" value={revision} />
          <label>
            Result
            <select name="result" defaultValue={currentResult ?? ""} required>
              <option value="" disabled>
                Choose a result
              </option>
              <option value="reached">Reached</option>
              <option value="no_answer">No answer</option>
              <option value="travelling">Travelling</option>
              <option value="sick">Sick</option>
              <option value="needs_visit">Needs a visit</option>
              <option value="moved_away">Moved away</option>
            </select>
          </label>
          <button type="submit" disabled={pending}>
            {pending ? "Saving..." : "Save result"}
          </button>
        </>
      )}
    </ActionForm>
  );
}

export function FollowUpNoteForm({
  followUpId,
  memberId,
}: {
  followUpId: string;
  memberId: string;
}) {
  return (
    <ActionForm action={addFollowUpNoteAction} clearOnSuccess>
      {(pending) => (
        <>
          <input type="hidden" name="follow_up_id" value={followUpId} />
          <input type="hidden" name="member_id" value={memberId} />
          <label>
            Private note
            <textarea name="body" maxLength={1000} required />
          </label>
          <button type="submit" disabled={pending}>
            {pending ? "Saving..." : "Add private note"}
          </button>
        </>
      )}
    </ActionForm>
  );
}
