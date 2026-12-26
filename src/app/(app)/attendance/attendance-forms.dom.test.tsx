// @vitest-environment jsdom

import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  AttendanceListReviewForms,
  CreateServiceForm,
  HeadcountForm,
} from "./attendance-forms";

const actions = vi.hoisted(() => ({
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
}));

describe("attendance forms", () => {
  afterEach(() => {
    cleanup();
  });

  beforeEach(() => {
    actions.reviewAttendanceListAction.mockReset();
    actions.createServiceAction.mockReset();
    actions.saveHeadcountsAction.mockReset();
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

  it("adds up the headcount and accepts digits only", () => {
    render(
      <HeadcountForm
        service={{
          service_id: "9a7f3805-a54b-4730-9da2-bd90e8a13390",
          adults: 31,
          teens: 12,
          children: null,
        }}
      />
    );
    expect(screen.getByRole("status").textContent).toBe("43");
    fireEvent.change(screen.getByLabelText(/^Children/), {
      target: { value: "-8 a" },
    });
    expect((screen.getByLabelText(/^Children/) as HTMLInputElement).value).toBe(
      "8"
    );
    expect(screen.getByRole("status").textContent).toBe("51");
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
