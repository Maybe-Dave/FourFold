import type { Enums } from "@/lib/supabase/database.types";

export const GROUP_LABELS: Record<Enums<"service_group">, string> = {
  adults: "Adults",
  teens: "Teens",
  children: "Children",
};

// What a phone keeps about each person. Never phone numbers or addresses.
export type ListPerson = {
  id: string;
  name: string;
  unit: string;
  firstTimer: boolean;
};

export type ListStatus = Enums<"attendance_list_status">;

// A list as the server last described it.
export type ServerList = {
  listId: string;
  loginId: string;
  serviceName: string;
  serviceDate: string;
  group: Enums<"service_group">;
  status: ListStatus;
  revision: number;
  // Editors must send the revision they started from. Takers do not.
  isEditor: boolean;
  people: ListPerson[];
  presentIds: string[];
};

// The server refused the list, so sending it again would not help.
export type Refusal =
  | "newer_copy_exists"
  | "changed_since_loaded"
  | "deadline_passed"
  | "not_started"
  | "already_approved"
  | "not_allowed"
  | "invalid_data";

// A list as this device holds it.
export type Draft = ServerList & {
  // Names each version of the ticks, so sending one twice is harmless.
  // Empty until the first tick or send.
  submissionId: string;
  // True while the ticks differ from what the server has.
  changed: boolean;
  // Set when the person presses Send. The list then goes as soon as it can.
  finishedAt: string | null;
  refusal: Refusal | null;
};

export const REFUSAL_MESSAGES: Record<Refusal, string> = {
  newer_copy_exists:
    "A newer copy of this list was already sent from another device.",
  changed_since_loaded:
    "Someone else changed this list after you opened it.",
  deadline_passed:
    "Lists close at midnight on Sunday. Ask an editor to make this change.",
  not_started:
    "This service has not started yet. Your ticks are kept. Send the list once it starts.",
  already_approved: "An editor has already approved this list.",
  not_allowed: "This list is not assigned to you. Ask an editor to check.",
  invalid_data:
    "The list could not be read. Ask an editor for help before you close this page.",
};

// After these, the only way forward is to load the server's copy.
export function needsServerCopy(refusal: Refusal | null): boolean {
  return (
    refusal === "newer_copy_exists" ||
    refusal === "changed_since_loaded" ||
    refusal === "already_approved"
  );
}

export function draftFromServer(server: ServerList): Draft {
  return {
    ...server,
    submissionId: "",
    changed: false,
    finishedAt: null,
    refusal: null,
  };
}

// Opens a list that this device may already hold ticks for. Unsent ticks
// always win; only the names around them are brought up to date.
export function mergeWithServer(saved: Draft | null, server: ServerList): Draft {
  if (!saved || !saved.changed || saved.loginId !== server.loginId) {
    return draftFromServer(server);
  }
  const known = new Set(saved.people.map(({ id }) => id));
  const listed = new Set(server.people.map(({ id }) => id));
  const newcomers = server.presentIds.filter((id) => !known.has(id));
  return {
    ...saved,
    ...server,
    // The revision the ticks started from, so the server can spot a clash.
    revision: saved.revision,
    presentIds: [
      ...saved.presentIds.filter((id) => listed.has(id)),
      ...newcomers,
    ],
    refusal: server.status === "approved" ? "already_approved" : saved.refusal,
    finishedAt: server.status === "approved" ? null : saved.finishedAt,
  };
}

export function withTick(draft: Draft, personId: string, present: boolean): Draft {
  const others = draft.presentIds.filter((id) => id !== personId);
  return {
    ...draft,
    presentIds: present ? [...others, personId] : others,
    submissionId: crypto.randomUUID(),
    changed: true,
    finishedAt: null,
    refusal: null,
  };
}

export function readyToSend(draft: Draft, now = new Date()): Draft {
  return {
    ...draft,
    submissionId: draft.submissionId || crypto.randomUUID(),
    // Kept from the first press, because the midnight rule looks at when the
    // taker finished and not at when the internet came back.
    finishedAt: draft.finishedAt ?? now.toISOString(),
    changed: true,
    refusal: null,
  };
}
