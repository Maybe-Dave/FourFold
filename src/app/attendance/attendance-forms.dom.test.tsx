// @vitest-environment jsdom

import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  AttendanceSubmissionForm,
  type AttendancePerson,
} from "./attendance-forms";

const actions = vi.hoisted(() => ({
  submitAttendanceListAction: vi.fn(),
}));

vi.mock("./actions", () => ({
  approveAttendanceListAction: vi.fn(),
  assignAttendanceTakerAction: vi.fn(),
  confirmAttendanceListAction: vi.fn(),
  createServiceAction: vi.fn(),
  prepareSundayAction: vi.fn(),
  reopenAttendanceListAction: vi.fn(),
  saveHeadcountsAction: vi.fn(),
  submitAttendanceListAction: actions.submitAttendanceListAction,
}));

const personOne: AttendancePerson = {
  member_id: "9a7f3805-a54b-4730-9da2-bd90e8a1339d",
  full_name: "Made Up Member One",
  unit_id: "9a7f3805-a54b-4730-9da2-bd90e8a1339e",
  unit_name: "Youth",
  member_status: "member",
  present: true,
};
const personTwo: AttendancePerson = {
  member_id: "9a7f3805-a54b-4730-9da2-bd90e8a1339f",
  full_name: "Made Up Member Two",
  unit_id: "9a7f3805-a54b-4730-9da2-bd90e8a1339e",
  unit_name: "Youth",
  member_status: "member",
  present: false,
};

function renderForm(
  revision = 0,
  people = [personOne, personTwo]
) {
  return render(
    <AttendanceSubmissionForm
      listId="9a7f3805-a54b-4730-9da2-bd90e8a13390"
      revision={revision}
      people={people}
      canEdit
    />
  );
}

function submissionIdInput(): HTMLInputElement {
  return document.querySelector('input[name="submission_id"]') as HTMLInputElement;
}

describe("attendance submission form", () => {
  afterEach(() => {
    cleanup();
  });

  beforeEach(() => {
    actions.submitAttendanceListAction.mockReset();
  });

  it("keeps the edited ticks in the DOM after an error", async () => {
    actions.submitAttendanceListAction.mockResolvedValue({
      status: "error",
      message: "This list changed since you loaded it. Reload before saving.",
    });
    renderForm();

    fireEvent.click(screen.getByRole("checkbox", { name: /Made Up Member One/ }));
    fireEvent.click(screen.getByRole("checkbox", { name: /Made Up Member Two/ }));
    fireEvent.submit(
      screen.getByRole("button", { name: "Submit attendance" }).closest("form")!
    );

    await screen.findByRole("alert");
    expect(
      (screen.getByRole("checkbox", { name: /Made Up Member One/ }) as HTMLInputElement)
        .checked
    ).toBe(false);
    expect(
      (screen.getByRole("checkbox", { name: /Made Up Member Two/ }) as HTMLInputElement)
        .checked
    ).toBe(true);
  });

  it("keeps saved and skipped results while refreshing to the newest revision and ticks", async () => {
    actions.submitAttendanceListAction.mockImplementation(
      (_previousState: unknown, formData: FormData) =>
        Promise.resolve({
          status: "success",
          message: "Attendance saved. 1 selection(s) were skipped.",
          revision: 1,
          presentIds: [personOne.member_id],
          skippedPeople: [
            {
              id: personTwo.member_id,
              name: personTwo.full_name,
              reason: "moved_group",
            },
          ],
          submissionToken: String(formData.get("submission_id")),
        })
    );
    const view = renderForm();
    const submissionId = submissionIdInput().value;

    fireEvent.submit(
      screen.getByRole("button", { name: "Submit attendance" }).closest("form")!
    );
    await screen.findByText("Attendance saved. 1 selection(s) were skipped.");
    expect(submissionIdInput().value).toBe(submissionId);

    view.rerender(
      <AttendanceSubmissionForm
        listId="9a7f3805-a54b-4730-9da2-bd90e8a13390"
        revision={1}
        people={[
          { ...personOne, present: true },
          { ...personTwo, present: false },
        ]}
        canEdit
      />
    );

    expect(screen.getByText("Attendance saved. 1 selection(s) were skipped.")).toBeTruthy();
    expect(screen.getByText("Made Up Member Two — moved to another group")).toBeTruthy();
    expect(
      (screen.getByRole("checkbox", { name: /Made Up Member One/ }) as HTMLInputElement)
        .checked
    ).toBe(true);
    expect(screen.getByDisplayValue("1")).toBeTruthy();
  });

  it("changes the submission ID when a tick changes", () => {
    renderForm();
    const before = submissionIdInput().value;

    fireEvent.click(screen.getByRole("checkbox", { name: /Made Up Member Two/ }));

    expect(submissionIdInput().value).not.toBe(before);
  });
});
