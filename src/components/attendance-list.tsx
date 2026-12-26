"use client";

import Link from "next/link";
import {
  memo,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import {
  draftFromServer,
  GROUP_LABELS,
  mergeWithServer,
  needsServerCopy,
  readyToSend,
  REFUSAL_MESSAGES,
  withTick,
  type Draft,
  type ListPerson,
  type ServerList,
} from "@/lib/attendance-draft";
import { deleteDraft, readDraft, saveDraft } from "@/lib/attendance-store";
import {
  onSendResult,
  sendOnce,
  type SendResult,
  type SkippedPerson,
} from "@/lib/attendance-sync";
import { formatDay } from "@/lib/dates";
import { searchNames } from "@/lib/name-search";
import { Icon } from "./icons";

type Filter = "everyone" | "present" | "absent";

const FEEDBACK_MS = 5_000;
const REGULARS_TO_CHECK = 5;

const PersonRow = memo(function PersonRow({
  person,
  present,
  disabled,
  onTick,
}: {
  person: ListPerson;
  present: boolean;
  disabled: boolean;
  onTick: (person: ListPerson, present: boolean) => void;
}) {
  return (
    <li className="p-0">
      <label
        className={`min-h-14 px-4 tablet:px-8 ${present ? "bg-blue-tint" : ""}`}
      >
        <input
          type="checkbox"
          checked={present}
          disabled={disabled}
          onChange={(event) => onTick(person, event.target.checked)}
        />
        <PersonName person={person} present={present} />
      </label>
    </li>
  );
});

function PersonName({
  person,
  present,
}: {
  person: ListPerson;
  present: boolean;
}) {
  return (
    <span className="min-w-0 flex-1 py-2">
      <span className={`block ${present ? "font-semibold" : ""}`}>
        {person.name}
      </span>
      <span className="block text-sm text-muted">
        {person.unit}
        {person.firstTimer ? (
          <span className="font-semibold text-violet"> · First-timer</span>
        ) : null}
      </span>
    </span>
  );
}

export function AttendanceList({
  server,
  canSubmit,
  comparison,
  review,
  notice,
  onServerChange,
}: {
  server: ServerList;
  canSubmit: boolean;
  // Such as "9 more than last Sunday".
  comparison?: string;
  // The editor's approve or reopen button for this revision.
  review?: (revision: number) => ReactNode;
  notice?: ReactNode;
  // Asks for the server's newest copy.
  onServerChange?: () => void;
}) {
  const [draft, setDraft] = useState<Draft>(() => draftFromServer(server));
  const [ready, setReady] = useState(false);
  const [storageFailed, setStorageFailed] = useState(false);
  const [sending, setSending] = useState(false);
  const [waiting, setWaiting] = useState<{ signedOut: boolean } | null>(null);
  const [outcome, setOutcome] = useState<{
    skipped: SkippedPerson[];
    late: boolean;
  } | null>(null);
  const [checking, setChecking] = useState(false);
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState<Filter>("everyone");
  const [feedback, setFeedback] = useState<ListPerson | null>(null);
  const latest = useRef(draft);
  const searchBox = useRef<HTMLInputElement>(null);
  const top = useRef<HTMLDivElement>(null);

  const approved = draft.status === "approved";
  const canTick = canSubmit && ready && !approved;

  const change = useCallback((next: Draft) => {
    latest.current = next;
    setDraft(next);
  }, []);

  const store = useCallback(async (next: Draft) => {
    try {
      await saveDraft(next);
      setStorageFailed(false);
    } catch {
      setStorageFailed(true);
    }
  }, []);

  // Brings back ticks this device already holds for the list.
  useEffect(() => {
    let current = true;
    async function load() {
      const saved = latest.current.changed
        ? latest.current
        : await readDraft(server.listId).catch(() => null);
      if (!current) return;
      const merged = mergeWithServer(saved, server);
      change(merged);
      setReady(true);
      if (!canSubmit) return;
      // Kept before the first tick too, so the list opens without internet.
      const untouched = server.status === "open" || server.status === "confirmed";
      if (merged.changed || untouched) await store(merged);
      else await deleteDraft(server.listId).catch(() => undefined);
      if (current && merged.finishedAt) {
        setSending(true);
        void sendOnce(merged);
      }
    }
    void load();
    return () => {
      current = false;
    };
  }, [server, canSubmit, change, store]);

  const receive = useCallback(
    (result: SendResult) => {
      const now = latest.current;
      setSending(false);
      if (now.submissionId !== result.submissionId) {
        // Newer ticks were made while an older copy was on its way.
        if (result.kind === "sent") {
          change({ ...now, revision: result.revision });
        }
        if (now.finishedAt && result.kind !== "waiting") {
          setSending(true);
          void sendOnce(latest.current);
        }
        return;
      }
      if (result.kind === "waiting") {
        setWaiting({ signedOut: result.signedOut });
        return;
      }
      setWaiting(null);
      if (result.kind === "refused") {
        change({ ...now, finishedAt: null, refusal: result.refusal });
        return;
      }
      change({
        ...now,
        status: "submitted",
        changed: false,
        finishedAt: null,
        refusal: null,
        revision: result.revision,
        presentIds: result.presentIds,
      });
      setOutcome({ skipped: result.skipped, late: result.late });
      onServerChange?.();
    },
    [change, onServerChange]
  );

  useEffect(
    () =>
      onSendResult((listId, result) => {
        if (listId === server.listId) receive(result);
      }),
    [server.listId, receive]
  );

  useEffect(() => {
    if (!feedback) return;
    const timer = setTimeout(() => setFeedback(null), FEEDBACK_MS);
    return () => clearTimeout(timer);
  }, [feedback]);

  const tick = useCallback(
    (person: ListPerson, present: boolean) => {
      const next = withTick(latest.current, person.id, present);
      change(next);
      void store(next);
      setWaiting(null);
      setOutcome(null);
      setFeedback(present ? person : null);
      if (present && searchBox.current?.value) {
        // Ready for the next person without another tap.
        setQuery("");
        searchBox.current.focus();
      }
    },
    [change, store]
  );

  async function send() {
    const next = readyToSend(latest.current);
    change(next);
    setChecking(false);
    setSending(true);
    setWaiting(null);
    top.current?.scrollIntoView();
    await store(next);
    void sendOnce(next);
  }

  async function loadServerCopy() {
    change({ ...latest.current, changed: false });
    await deleteDraft(server.listId).catch(() => undefined);
    if (onServerChange) {
      onServerChange();
      return;
    }
    // The offline page needs a full page load to reach the server again.
    // eslint-disable-next-line @next/next/no-location-assign-relative-destination
    window.location.assign(`/attendance/lists/${server.listId}`);
  }

  const present = useMemo(() => new Set(draft.presentIds), [draft.presentIds]);
  const absentPeople = draft.people.filter(({ id }) => !present.has(id));
  const presentCount = draft.people.length - absentPeople.length;

  const matches = useMemo(
    () => (query.trim() ? searchNames(draft.people, query) : null),
    [draft.people, query]
  );
  const shown =
    matches ??
    (filter === "everyone"
      ? draft.people
      : draft.people.filter(({ id }) => present.has(id) === (filter === "present")));

  const heading = GROUP_LABELS[draft.group];
  const needsCheck = draft.status === "open" || draft.status === "confirmed";
  const place = draft.isEditor ? "device" : "phone";

  function statusText(): string {
    if (approved) return "Approved";
    if (sending) return "Sending…";
    if (draft.refusal) return "Not sent";
    if (waiting) return "Could not send";
    if (storageFailed) return `Not saved on this ${place}`;
    if (draft.changed) return `Saved on this ${place}`;
    return draft.status === "submitted" ? "Sent" : "Not sent yet";
  }

  if (checking) {
    return (
      <main className="max-w-xl">
        <h1>Check before you send</h1>
        <p className="text-6xl font-bold tracking-tight">{presentCount}</p>
        <p>
          present on the {heading} list. The other {absentPeople.length} will be
          recorded as absent.
        </p>
        {absentPeople.length > 0 ? (
          <>
            <h2>Regular people you have not ticked</h2>
            <p className="text-muted">Tick anyone who is here after all.</p>
            <ul className="-mx-4 mt-3 border-b border-line tablet:-mx-8">
              {absentPeople.slice(0, REGULARS_TO_CHECK).map((person) => (
                <PersonRow
                  key={person.id}
                  person={person}
                  present={false}
                  disabled={!canTick}
                  onTick={tick}
                />
              ))}
            </ul>
          </>
        ) : null}
        <div className="mt-6 flex flex-wrap gap-3">
          <button type="button" onClick={send}>
            Send to the editor
          </button>
          <button
            type="button"
            className="border-control bg-transparent text-ink"
            onClick={() => setChecking(false)}
          >
            Keep ticking
          </button>
        </div>
      </main>
    );
  }

  return (
    <main className="px-0 pb-4">
      <div ref={top} className="px-4 tablet:px-8">
        <Link
          href="/attendance"
          className="-mt-3 -ml-1 inline-flex min-h-11 items-center gap-1 text-muted no-underline"
        >
          <Icon name="back" className="size-5" />
          Attendance
        </Link>
        <h1 className="mb-0">{heading}</h1>
        <p className="mt-0.5 text-muted">
          {formatDay(draft.serviceDate, { long: true })} · {draft.serviceName}
        </p>
        {notice}

        {draft.refusal ? (
          <div className="mt-3">
            <p role="alert">{REFUSAL_MESSAGES[draft.refusal]}</p>
            {needsServerCopy(draft.refusal) ? (
              <>
                <p>Loading the newest list replaces the ticks you made here.</p>
                <button type="button" onClick={loadServerCopy}>
                  Load the newest list
                </button>
              </>
            ) : null}
          </div>
        ) : null}
        {waiting ? (
          <div className="mt-3 rounded-lg bg-surface p-4">
            <p className="mt-0 font-semibold">
              {waiting.signedOut
                ? "Sign in again to send this list."
                : "No connection, so the list has not been sent yet."}
            </p>
            <p>
              {storageFailed
                ? "Keep this page open until it is sent."
                : waiting.signedOut
                  ? `Your ticks are saved on this ${place} and will be sent after you sign in.`
                  : `It is saved on this ${place} and sends by itself when the internet returns. If you close FourFold, open it again so it can send.`}
            </p>
            {waiting.signedOut ? (
              <Link
                href="/login"
                className="inline-flex min-h-11 items-center font-semibold"
              >
                Sign in
              </Link>
            ) : (
              <button type="button" onClick={send} disabled={sending}>
                Try again now
              </button>
            )}
          </div>
        ) : null}
        {storageFailed && !waiting ? (
          <p role="alert" className="mt-3">
            This {place} cannot save your ticks. Keep this page open until the
            list is sent.
          </p>
        ) : null}
        {outcome ? (
          <div role="status" className="mt-3 rounded-lg bg-blue-tint p-4 font-normal">
            <p className="mt-0 font-semibold">
              {draft.isEditor
                ? "Changes saved."
                : "Sent. An editor will check it and approve it."}
              {outcome.late ? " It is marked as late." : ""}
            </p>
            {!draft.isEditor ? (
              <p>You can still correct it until midnight on Sunday.</p>
            ) : null}
            {outcome.skipped.length > 0 ? (
              <>
                <p>These people were left out:</p>
                <ul aria-label="People left out">
                  {outcome.skipped.map((person) => (
                    <li key={person.id}>
                      {person.name}:{" "}
                      {person.reason === "moved_group"
                        ? "moved to another group"
                        : "first visit is later than this Sunday"}
                    </li>
                  ))}
                </ul>
              </>
            ) : null}
          </div>
        ) : null}
      </div>

      <div className="sticky top-0 z-5 border-b border-line bg-page px-4 pt-3 pb-3 tablet:px-8">
        <div className="flex min-h-12 items-center gap-3">
          <p className="my-0 text-[2.75rem] leading-none font-bold tracking-tight computer:text-6xl">
            {presentCount}
          </p>
          <div className="min-w-0 flex-1 text-sm leading-snug">
            <p className="my-0">present of {draft.people.length}</p>
            <p role="status" className="my-0 truncate font-semibold">
              {feedback ? `${feedback.name} is ticked` : statusText()}
            </p>
          </div>
          {feedback ? (
            <button
              type="button"
              className="border-control bg-transparent px-4 text-ink"
              onClick={() => tick(feedback, false)}
            >
              Undo
            </button>
          ) : null}
        </div>
        {comparison ? (
          <p className="mt-1 mb-0 text-sm text-muted">{comparison}</p>
        ) : null}
        <form
          role="search"
          className="relative mt-2 mb-0 block max-w-none"
          onSubmit={(event) => {
            event.preventDefault();
            const only = matches?.length === 1 ? matches[0] : null;
            if (only && canTick && !present.has(only.id)) tick(only, true);
          }}
        >
          <Icon
            name="search"
            className="pointer-events-none absolute top-1/2 left-3.5 size-5 -translate-y-1/2 text-muted"
          />
          <input
            ref={searchBox}
            value={query}
            onChange={(event) => {
              setQuery(event.target.value);
              setFeedback(null);
            }}
            aria-label="Find a name"
            placeholder="Find a name"
            autoComplete="off"
            autoCorrect="off"
            spellCheck={false}
            enterKeyHint="done"
            className="px-11!"
          />
          {query ? (
            <button
              type="button"
              aria-label="Clear the search"
              className="absolute inset-y-0 right-0 grid w-12 place-items-center border-0 bg-transparent p-0 text-muted"
              onClick={() => {
                setQuery("");
                searchBox.current?.focus();
              }}
            >
              <Icon name="close" className="size-5" />
            </button>
          ) : null}
        </form>
        <div role="group" aria-label="Show" className="mt-2 flex gap-2">
          {(
            [
              ["everyone", "Everyone"],
              ["absent", approved ? "Absent" : "Not ticked"],
              ["present", "Present"],
            ] as const
          ).map(([value, label]) => {
            const pressed = !matches && filter === value;
            return (
              <button
                key={value}
                type="button"
                aria-pressed={pressed}
                onClick={() => {
                  setFilter(value);
                  setQuery("");
                }}
                className={`min-h-11 flex-1 px-2 text-sm tablet:flex-none tablet:px-5 ${
                  pressed
                    ? "border-blue bg-blue-tint text-blue"
                    : "border-line bg-transparent font-medium text-ink"
                }`}
              >
                {label}
              </button>
            );
          })}
        </div>
      </div>

      {matches ? (
        <p role="status" className="px-4 text-sm font-normal text-muted tablet:px-8">
          {matches.length === 1 ? "1 name" : `${matches.length} names`} found
        </p>
      ) : null}

      <ul aria-label="People" className="scroll-mt-56">
        {shown.map((person) =>
          canSubmit && !approved ? (
            <PersonRow
              key={person.id}
              person={person}
              present={present.has(person.id)}
              disabled={!canTick}
              onTick={tick}
            />
          ) : (
            <li
              key={person.id}
              className="flex min-h-14 items-center gap-3 px-4 py-0 tablet:px-8"
            >
              <PersonName person={person} present={present.has(person.id)} />
              <span
                className={
                  present.has(person.id) ? "font-semibold text-blue" : "text-muted"
                }
              >
                {present.has(person.id) ? "Present" : "Absent"}
              </span>
            </li>
          )
        )}
      </ul>
      {shown.length === 0 ? (
        <p className="px-4 py-6 tablet:px-8">
          {matches
            ? `Nobody called “${query.trim()}” is on the ${heading} list.`
            : filter === "absent"
              ? "Everyone is ticked."
              : "Nobody is ticked yet."}
        </p>
      ) : null}
      {canSubmit && !approved ? (
        <p className="px-4 py-3 tablet:px-8">
          Someone new?{" "}
          <Link
            href={`/register/${draft.group}`}
            className="inline-flex min-h-11 items-center"
          >
            Open the registration form
          </Link>{" "}
          <span className="text-muted">(needs internet)</span>
        </p>
      ) : null}

      <div className="sticky bottom-[var(--bar-height,calc(4rem+env(safe-area-inset-bottom)))] z-5 border-t border-line bg-page px-4 py-3 empty:hidden tablet:bottom-0 tablet:px-8 print:hidden">
        {canSubmit && !approved && (needsCheck || draft.changed) ? (
          <button
            type="button"
            className="w-full tablet:w-auto tablet:min-w-64"
            disabled={!canTick || sending || needsServerCopy(draft.refusal)}
            onClick={() => {
              if (!needsCheck) {
                void send();
                return;
              }
              setChecking(true);
              window.scrollTo(0, 0);
            }}
          >
            {sending
              ? "Sending…"
              : needsCheck
                ? "Check and send"
                : draft.isEditor
                  ? "Save changes"
                  : "Send changes"}
          </button>
        ) : null}
        {review && !needsCheck && !draft.changed ? review(draft.revision) : null}
      </div>
    </main>
  );
}
