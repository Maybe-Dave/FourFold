import { describe, expect, it } from "vitest";
import { hasServiceStarted } from "./service-time";

describe("hasServiceStarted", () => {
  it("uses Lagos clock time and includes the exact start minute", () => {
    expect(
      hasServiceStarted(
        "2026-12-25",
        "18:30:00",
        new Date("2026-12-25T17:29:00.000Z")
      )
    ).toBe(false);
    expect(
      hasServiceStarted(
        "2026-12-25",
        "18:30:00",
        new Date("2026-12-25T17:30:00.000Z")
      )
    ).toBe(true);
  });

  it("handles a service at 00:30 Lagos time", () => {
    expect(
      hasServiceStarted(
        "2026-12-25",
        "00:30:00",
        new Date("2026-12-24T23:29:00.000Z")
      )
    ).toBe(false);
    expect(
      hasServiceStarted(
        "2026-12-25",
        "00:30:00",
        new Date("2026-12-24T23:30:00.000Z")
      )
    ).toBe(true);
  });

  it("does not gate a same-day service with no start time", () => {
    expect(
      hasServiceStarted(
        "2026-12-25",
        null,
        new Date("2026-12-25T17:29:00.000Z")
      )
    ).toBe(true);
    expect(
      hasServiceStarted(
        "2026-12-26",
        null,
        new Date("2026-12-25T17:30:00.000Z")
      )
    ).toBe(false);
  });
});
