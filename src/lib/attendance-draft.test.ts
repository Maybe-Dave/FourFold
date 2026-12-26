import { describe, expect, it } from "vitest";
import {
  draftFromServer,
  mergeWithServer,
  readyToSend,
  withTick,
  type ServerList,
} from "./attendance-draft";

const person = (id: string) => ({ id, name: id, unit: "Youth", firstTimer: false });
const server: ServerList = {
  listId: "list",
  loginId: "login",
  serviceName: "Sunday service",
  serviceDate: "2026-12-27",
  group: "adults",
  status: "confirmed",
  revision: 2,
  isEditor: false,
  people: [person("a"), person("b"), person("c")],
  presentIds: ["a"],
};

describe("attendance drafts", () => {
  it("gives every change of ticks a new submission id", () => {
    const first = withTick(draftFromServer(server), "b", true);
    const second = withTick(first, "b", false);
    expect(first.presentIds).toEqual(["a", "b"]);
    expect(second.presentIds).toEqual(["a"]);
    expect(second.submissionId).not.toBe(first.submissionId);
  });

  it("keeps the time of the first Send when it is tried again", () => {
    const beforeMidnight = new Date("2026-12-27T22:50:00Z");
    const afterMidnight = new Date("2026-12-27T23:20:00Z");
    const sent = readyToSend(draftFromServer(server), beforeMidnight);
    const again = readyToSend(sent, afterMidnight);
    expect(again.finishedAt).toBe(beforeMidnight.toISOString());
    expect(again.submissionId).toBe(sent.submissionId);
  });

  it("uses a new time once the ticks change after a Send", () => {
    const sent = readyToSend(
      draftFromServer(server),
      new Date("2026-12-27T22:50:00Z")
    );
    const later = new Date("2026-12-27T23:20:00Z");
    expect(readyToSend(withTick(sent, "b", true), later).finishedAt).toBe(
      later.toISOString()
    );
  });

  it("keeps unsent ticks and the revision they started from", () => {
    const saved = withTick(draftFromServer(server), "b", true);
    const merged = mergeWithServer(saved, {
      ...server,
      revision: 5,
      people: [person("a"), person("b"), person("new")],
      presentIds: ["new"],
    });
    // A newcomer registered at the door is already marked present.
    expect(merged.presentIds).toEqual(["a", "b", "new"]);
    expect(merged.revision).toBe(2);
    expect(merged.changed).toBe(true);
  });

  it("uses the server's ticks when nothing is waiting here", () => {
    const newest = { ...server, revision: 5, presentIds: ["c"] };
    expect(mergeWithServer(draftFromServer(server), newest).presentIds).toEqual([
      "c",
    ]);
  });

  it("never shows one login the ticks of another", () => {
    const saved = withTick(draftFromServer(server), "b", true);
    const merged = mergeWithServer(saved, { ...server, loginId: "other" });
    expect(merged.presentIds).toEqual(["a"]);
    expect(merged.changed).toBe(false);
  });

  it("stops sending once an editor has approved the list", () => {
    const saved = readyToSend(withTick(draftFromServer(server), "b", true));
    const merged = mergeWithServer(saved, { ...server, status: "approved" });
    expect(merged.finishedAt).toBeNull();
    expect(merged.refusal).toBe("already_approved");
  });
});
