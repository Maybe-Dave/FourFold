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
          <button
            type="submit"
            disabled={pending}
            className="w-full tablet:w-auto"
          >
            {pending ? "Taking..." : "I will call"}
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
          <button
            type="submit"
            disabled={pending}
            className="border-control bg-transparent text-ink"
          >
            {pending ? "Putting back..." : "Put the name back"}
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

const RESULTS = [
  ["reached", "Reached"],
  ["no_answer", "No answer"],
  ["travelling", "Travelling"],
  ["sick", "Sick"],
  ["needs_visit", "Needs a visit"],
  ["moved_away", "Moved away"],
] as const;

export function ResultButtons({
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
          <p className="m-0 w-full text-sm text-muted">What happened?</p>
          <div className="grid w-full grid-cols-2 gap-2 computer:grid-cols-3">
            {RESULTS.map(([value, label]) => (
              <button
                key={value}
                type="submit"
                name="result"
                value={value}
                disabled={pending}
                className={`m-0! w-full px-2! text-sm! ${
                  currentResult === value
                    ? "border-blue bg-blue text-on-blue"
                    : "border-control bg-transparent text-ink"
                }`}
              >
                {label}
              </button>
            ))}
          </div>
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
