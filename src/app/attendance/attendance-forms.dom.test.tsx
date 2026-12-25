// @vitest-environment jsdom

import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  AttendanceSubmissionForm,
  AttendanceListReviewForms,
  CreateServiceForm,
  HeadcountForm,
  type AttendancePerson,
} from "./attendance-forms";

const actions = vi.hoisted(() => ({
  submitAttendanceListAction: vi.fn(),
  reviewAttendanceListAction: vi.fn(),
  createServiceAction: vi.fn(),
  saveHeadcountsAction: vi.fn(),
}));

vi.mock("./actions", () => ({
  approveAttendanceListAction: vi.fn(),
  assignAttendanceTakerAction: vi.fn(),
  confirmAttendanceListAction: vi.fn(),
  createServiceAction: actions.createServiceAction,
  reviewAttendanceListAction: actions.reviewAttendanceListAction,
  reopenAttendanceListAction: vi.fn(),
  saveHeadcountsAction: actions.saveHeadcountsAction,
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
    actions.reviewAttendanceListAction.mockReset();
    actions.createServiceAction.mockReset();
    actions.saveHeadcountsAction.mockReset();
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
      screen.getByRole("button", { name: "Save" }).closest("form")!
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
      screen.getByRole("button", { name: "Save" }).closest("form")!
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

  it("starts with no service type and keeps service values after an error", async () => {
    actions.createServiceAction.mockResolvedValue({
      status: "error",
      message: "Choose a valid service date.",
    });
    render(<CreateServiceForm />);

    const type = screen.getByLabelText("Type") as HTMLSelectElement;
    expect(type.value).toBe("");
    fireEvent.change(type, { target: { value: "midweek" } });
    fireEvent.change(screen.getByLabelText("Date"), {
      target: { value: "2026-12-26" },
    });
    fireEvent.change(screen.getByLabelText("Name"), {
      target: { value: "Made-up evening service" },
    });
    fireEvent.change(screen.getByLabelText("Start time (optional)"), {
      target: { value: "18:30" },
    });
    fireEvent.submit(
      screen.getByRole("button", { name: "Add service" }).closest("form")!
    );

    await screen.findByRole("alert");
    expect(type.value).toBe("midweek");
    expect((screen.getByLabelText("Date") as HTMLInputElement).value).toBe(
      "2026-12-26"
    );
    expect(
      (screen.getByLabelText("Name") as HTMLInputElement).value
    ).toBe("Made-up evening service");
    expect(
      (screen.getByLabelText("Start time (optional)") as HTMLInputElement).value
    ).toBe("18:30");
  });

  it("warns when a Friday service is dated on another weekday", () => {
    render(<CreateServiceForm />);
    fireEvent.change(screen.getByLabelText("Type"), {
      target: { value: "friday" },
    });
    fireEvent.change(screen.getByLabelText("Date"), {
      target: { value: "2026-12-26" },
    });

    expect(
      screen.getByText("This date is not a Friday. You can still add the service.")
    ).toBeTruthy();
  });

  it("keeps all headcount values after an error", async () => {
    actions.saveHeadcountsAction.mockResolvedValue({
      status: "error",
      message: "Check the attendance details and try again.",
    });
    render(
      <HeadcountForm
        service={{
          service_id: "9a7f3805-a54b-4730-9da2-bd90e8a13390",
          adults: null,
          teens: null,
          children: null,
        }}
      />
    );
    fireEvent.change(screen.getByLabelText(/^Adults/), {
      target: { value: "31" },
    });
    fireEvent.change(screen.getByLabelText(/^Teens/), {
      target: { value: "12" },
    });
    fireEvent.change(screen.getByLabelText(/^Children/), {
      target: { value: "8" },
    });
    fireEvent.submit(screen.getByRole("button", { name: "Save" }).closest("form")!);

    await screen.findByRole("alert");
    expect((screen.getByLabelText(/^Adults/) as HTMLInputElement).value).toBe(
      "31"
    );
    expect((screen.getByLabelText(/^Teens/) as HTMLInputElement).value).toBe(
      "12"
    );
    expect((screen.getByLabelText(/^Children/) as HTMLInputElement).value).toBe(
      "8"
    );
  });

  it("shows only the latest message when a save is followed by an error", async () => {
    actions.saveHeadcountsAction
      .mockResolvedValueOnce({
        status: "success",
        message: "Headcounts saved.",
      })
      .mockResolvedValueOnce({
        status: "error",
        message: "Could not save attendance. Please try again.",
      });
    render(
      <HeadcountForm
        service={{
          service_id: "9a7f3805-a54b-4730-9da2-bd90e8a13390",
          adults: 31,
          teens: 12,
          children: 8,
        }}
      />
    );

    fireEvent.submit(screen.getByRole("button", { name: "Save" }).closest("form")!);
    await screen.findByText("Headcounts saved.");
    fireEvent.submit(screen.getByRole("button", { name: "Save" }).closest("form")!);

    await screen.findByRole("alert");
    expect(screen.queryByText("Headcounts saved.")).toBeNull();
    expect(
      screen.getByText("Could not save attendance. Please try again.")
    ).toBeTruthy();
  });

  it("keeps the approval and reopen messages as the list status changes", async () => {
    actions.reviewAttendanceListAction.mockImplementation(
      (_previousState: unknown, formData: FormData) =>
        Promise.resolve(
          formData.get("review_action") === "approve"
            ? {
                status: "success",
                message:
                  "Attendance approved. 2 registration(s) are still waiting for review.",
              }
            : { status: "success", message: "Attendance list reopened." }
        )
    );
    const listId = "9a7f3805-a54b-4730-9da2-bd90e8a13390";
    const view = render(
      <AttendanceListReviewForms
        listId={listId}
        revision={4}
        status="submitted"
      />
    );

    fireEvent.submit(
      screen.getByRole("button", { name: "Approve list" }).closest("form")!
    );
    await screen.findByText(
      "Attendance approved. 2 registration(s) are still waiting for review."
    );

    view.rerender(
      <AttendanceListReviewForms
        listId={listId}
        revision={4}
        status="approved"
      />
    );
    expect(
      screen.getByText(
        "Attendance approved. 2 registration(s) are still waiting for review."
      )
    ).toBeTruthy();

    fireEvent.submit(
      screen.getByRole("button", { name: "Reopen list" }).closest("form")!
    );
    await screen.findByText("Attendance list reopened.");
    expect(
      screen.queryByText(
        "Attendance approved. 2 registration(s) are still waiting for review."
      )
    ).toBeNull();
  });

  it("clears Add Service fields after success and keeps its message", async () => {
    actions.createServiceAction.mockImplementation(() =>
      Promise.resolve({ status: "success", message: "Service added." })
    );
    render(<CreateServiceForm />);
    fireEvent.change(screen.getByLabelText("Type"), {
      target: { value: "midweek" },
    });
    fireEvent.change(screen.getByLabelText("Date"), {
      target: { value: "2026-12-26" },
    });
    fireEvent.change(screen.getByLabelText("Name"), {
      target: { value: "Made-up evening service" },
    });
    fireEvent.change(screen.getByLabelText("Start time (optional)"), {
      target: { value: "18:30" },
    });

    fireEvent.submit(
      screen.getByRole("button", { name: "Add service" }).closest("form")!
    );

    await screen.findByText("Service added.");
    expect((screen.getByLabelText("Type") as HTMLSelectElement).value).toBe("");
    expect((screen.getByLabelText("Date") as HTMLInputElement).value).toBe("");
    fireEvent.change(screen.getByLabelText("Type"), {
      target: { value: "other" },
    });
    expect((screen.getByLabelText("Name") as HTMLInputElement).value).toBe("");
    expect(
      (screen.getByLabelText("Start time (optional)") as HTMLInputElement).value
    ).toBe("");
    expect(screen.getByText("Service added.")).toBeTruthy();
  });
});
