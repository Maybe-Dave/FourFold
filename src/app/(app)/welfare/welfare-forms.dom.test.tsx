// @vitest-environment jsdom

import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  FollowUpResultForm,
  TakeFollowUpForm,
} from "./welfare-forms";

const actions = vi.hoisted(() => ({
  recordFollowUpResultAction: vi.fn(),
  takeFollowUpAction: vi.fn(),
}));

vi.mock("./actions", () => ({
  addFollowUpNoteAction: vi.fn(),
  recordFollowUpResultAction: actions.recordFollowUpResultAction,
  releaseFollowUpAction: vi.fn(),
  takeFollowUpAction: actions.takeFollowUpAction,
}));

describe("welfare action forms", () => {
  beforeEach(() => {
    actions.recordFollowUpResultAction.mockReset();
    actions.takeFollowUpAction.mockReset();
  });

  afterEach(() => cleanup());

  it("keeps a selected result after an error", async () => {
    actions.recordFollowUpResultAction.mockResolvedValue({
      status: "error",
      message: "This follow-up changed. Reload and try again.",
    });
    render(
      <FollowUpResultForm
        followUpId="9a7f3805-a54b-4730-9da2-bd90e8a13390"
        memberId="9a7f3805-a54b-4730-9da2-bd90e8a13391"
        revision={2}
        currentResult="reached"
      />
    );

    fireEvent.change(screen.getByLabelText("Result"), {
      target: { value: "no_answer" },
    });
    fireEvent.submit(screen.getByRole("button", { name: "Save result" }).closest("form")!);

    await screen.findByText(/This follow-up changed/);
    expect((screen.getByLabelText("Result") as HTMLSelectElement).value).toBe(
      "no_answer"
    );
  });

  it("keeps the taken name form visible after its successful result", async () => {
    actions.takeFollowUpAction.mockResolvedValue({
      status: "success",
      message: "Name taken.",
    });
    render(
      <TakeFollowUpForm
        listId="9a7f3805-a54b-4730-9da2-bd90e8a13390"
        memberId="9a7f3805-a54b-4730-9da2-bd90e8a13391"
      />
    );

    fireEvent.submit(screen.getByRole("button", { name: "Take this name" }).closest("form")!);

    await screen.findByText("Name taken.");
    expect(screen.getByRole("button", { name: "Take this name" })).toBeTruthy();
  });
});
