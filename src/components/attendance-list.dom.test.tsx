// @vitest-environment jsdom

import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Draft, ServerList } from "@/lib/attendance-draft";
import { sendWaitingLists } from "@/lib/attendance-sync";
import { AttendanceList } from "./attendance-list";

const phone = vi.hoisted(() => ({ drafts: new Map<string, unknown>() }));

// Stands in for the browser's database, which jsdom does not have.
vi.mock("@/lib/attendance-store", () => ({
  readDraft: async (id: string) => phone.drafts.get(id) ?? null,
  readDrafts: async () => [...phone.drafts.values()],
  saveDraft: async (draft: { listId: string }) => {
    phone.drafts.set(draft.listId, draft);
  },
  deleteDraft: async (id: string) => {
    phone.drafts.delete(id);
  },
  updateDraft: async (id: string, change: (draft: unknown) => unknown) => {
    if (!phone.drafts.has(id)) return;
    const next = change(phone.drafts.get(id));
    if (next) phone.drafts.set(id, next);
    else phone.drafts.delete(id);
  },
}));

vi.mock("next/link", () => ({
  default: (props: React.ComponentProps<"a">) => <a {...props} />,
}));

const LIST = "9a7f3805-a54b-4730-9da2-bd90e8a13390";
const server: ServerList = {
  listId: LIST,
  loginId: "login",
  serviceName: "Sunday service",
  serviceDate: "2026-12-27",
  group: "adults",
  status: "confirmed",
  revision: 3,
  isEditor: false,
  people: [
    { id: "one", name: "Made Up Member One", unit: "Youth", firstTimer: false },
    { id: "two", name: "Made Up Member Two", unit: "Youth", firstTimer: false },
    { id: "three", name: "Adébáyọ̀ Sample", unit: "Men", firstTimer: true },
  ],
  presentIds: ["one"],
};

const fetchMock = vi.fn();
const answer = (body: unknown, status = 200) =>
  fetchMock.mockImplementation(async () => Response.json(body, { status }));
const sentBody = (call = 0) => JSON.parse(fetchMock.mock.calls[call][1].body);
const saved = () => phone.drafts.get(LIST) as Draft | undefined;
const box = (name: RegExp) =>
  screen.getByRole("checkbox", { name }) as HTMLInputElement;

async function open(list: ServerList = server) {
  const view = render(<AttendanceList server={list} canSubmit />);
  await waitFor(() =>
    expect(
      (screen.getAllByRole("checkbox")[0] as HTMLInputElement).disabled
    ).toBe(false)
  );
  return view;
}

async function checkAndSend() {
  fireEvent.click(screen.getByRole("button", { name: "Check and send" }));
  await act(async () => {
    fireEvent.click(screen.getByRole("button", { name: "Send to the editor" }));
  });
}

describe("attendance list", () => {
  beforeEach(() => {
    phone.drafts.clear();
    fetchMock.mockReset();
    vi.stubGlobal("fetch", fetchMock);
    Element.prototype.scrollIntoView = vi.fn();
    window.scrollTo = vi.fn();
  });

  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
  });

  it("keeps the edited ticks on screen and on the phone after a refusal", async () => {
    answer({ code: "newer_copy_exists" }, 409);
    await open();
    fireEvent.click(box(/Member One/));
    fireEvent.click(box(/Member Two/));
    await checkAndSend();

    expect((await screen.findByRole("alert")).textContent).toMatch(
      /newer copy of this list/
    );
    expect(box(/Member One/).checked).toBe(false);
    expect(box(/Member Two/).checked).toBe(true);
    expect(saved()?.presentIds).toEqual(["two"]);
    // Sending it again would not help, so it must not go by itself.
    expect(saved()?.finishedAt).toBeNull();
  });

  it("shows who was left out and keeps that after the newest copy loads", async () => {
    answer({
      code: "saved",
      revision: 4,
      present_ids: ["one"],
      skipped_people: [
        { id: "two", name: "Made Up Member Two", reason: "moved_group" },
      ],
      uploaded_late: false,
    });
    const view = await open();
    fireEvent.click(box(/Member Two/));
    await checkAndSend();

    const leftOut = await screen.findByRole("list", { name: "People left out" });
    expect(leftOut.textContent).toBe("Made Up Member Two: moved to another group");
    expect(sentBody().member_ids).toEqual(["one", "two"]);
    expect(saved()).toBeUndefined();

    await act(async () => {
      view.rerender(
        <AttendanceList
          server={{ ...server, status: "submitted", revision: 4 }}
          canSubmit
        />
      );
    });
    expect(screen.getByRole("list", { name: "People left out" })).toBeTruthy();
    expect(box(/Member One/).checked).toBe(true);
    expect(box(/Member Two/).checked).toBe(false);
  });

  it("changes the submission id when a tick changes", async () => {
    await open();
    fireEvent.click(box(/Member Two/));
    const before = saved()?.submissionId;
    fireEvent.click(box(/Adébáyọ̀/));
    expect(before).toBeTruthy();
    expect(saved()?.submissionId).not.toBe(before);
  });

  it("brings ticks back after closing, and sends them once internet returns", async () => {
    fetchMock.mockRejectedValue(new TypeError("Failed to fetch"));
    const view = await open();
    fireEvent.click(box(/Member Two/));
    await checkAndSend();
    expect(
      await screen.findByText(/the list has not been sent yet/)
    ).toBeTruthy();
    const pressedAt = saved()?.finishedAt;
    view.unmount();

    await open();
    expect(box(/Member Two/).checked).toBe(true);

    fetchMock.mockReset();
    answer({
      code: "saved",
      revision: 4,
      present_ids: ["one", "two"],
      skipped_people: [],
      uploaded_late: false,
    });
    await act(() => sendWaitingLists("login"));
    expect(sentBody().member_ids).toEqual(["one", "two"]);
    expect(sentBody().finished_at).toBe(pressedAt);
    expect(await screen.findByText(/An editor will check it/)).toBeTruthy();
    expect(saved()).toBeUndefined();
  });

  it("asks a signed-out taker to sign in and keeps the ticks", async () => {
    answer({ code: "signed_out" }, 401);
    await open();
    fireEvent.click(box(/Member Two/));
    await checkAndSend();
    expect(await screen.findByRole("link", { name: "Sign in" })).toBeTruthy();
    expect(saved()?.presentIds).toEqual(["one", "two"]);
    expect(saved()?.finishedAt).toBeTruthy();
  });

  it("finds a name without accents, ticks it and is ready for the next one", async () => {
    await open();
    const search = screen.getByRole("textbox", {
      name: "Find a name",
    }) as HTMLInputElement;
    fireEvent.change(search, { target: { value: "adeb" } });
    expect(screen.getAllByRole("checkbox")).toHaveLength(1);
    fireEvent.submit(search.closest("form")!);

    expect(search.value).toBe("");
    expect(document.activeElement).toBe(search);
    expect(box(/Adébáyọ̀/).checked).toBe(true);
    expect(screen.getByText("Adébáyọ̀ Sample is ticked")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Undo" }));
    expect(box(/Adébáyọ̀/).checked).toBe(false);
  });

  it("shows the regular people not ticked before sending", async () => {
    await open();
    fireEvent.click(screen.getByRole("button", { name: "Check and send" }));
    expect(fetchMock).not.toHaveBeenCalled();
    expect(
      screen.getAllByRole("checkbox").map((item) => item.closest("li")?.textContent)
    ).toEqual(["Made Up Member TwoYouth", "Adébáyọ̀ SampleMen · First-timer"]);
    expect(screen.getByText(/The other 2 will be recorded as absent/)).toBeTruthy();
  });

  it("sends the revision an editor started from", async () => {
    answer({ code: "changed_since_loaded" }, 409);
    await open({ ...server, isEditor: true, status: "submitted" });
    fireEvent.click(box(/Member Two/));
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Save changes" }));
    });
    expect(sentBody().expected_revision).toBe(3);
    expect(await screen.findByRole("alert")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Load the newest list" })).toBeTruthy();
  });

  it("offers approval only while no change is waiting", async () => {
    render(
      <AttendanceList
        server={{ ...server, isEditor: true, status: "submitted" }}
        canSubmit
        review={(revision) => <button>Approve {revision}</button>}
      />
    );
    await waitFor(() => expect(box(/Member Two/).disabled).toBe(false));
    expect(screen.getByRole("button", { name: "Approve 3" })).toBeTruthy();
    fireEvent.click(box(/Member Two/));
    expect(screen.queryByRole("button", { name: "Approve 3" })).toBeNull();
  });

  it("shows an approved list without tick boxes", () => {
    render(
      <AttendanceList server={{ ...server, status: "approved" }} canSubmit={false} />
    );
    expect(screen.queryByRole("checkbox")).toBeNull();
    const people = screen.getByRole("list", { name: "People" });
    expect(within(people).getAllByText("Present")).toHaveLength(1);
    expect(within(people).getAllByText("Absent")).toHaveLength(2);
    expect(phone.drafts.size).toBe(0);
  });
});
