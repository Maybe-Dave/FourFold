import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  requireEditorOrSuperAdmin: vi.fn(),
  revalidatePath: vi.fn(),
  rpc: vi.fn(),
  from: vi.fn(),
}));

vi.mock("@/lib/auth", () => ({
  requireEditorOrSuperAdmin: mocks.requireEditorOrSuperAdmin,
}));

vi.mock("next/cache", () => ({
  revalidatePath: mocks.revalidatePath,
}));

import { createServiceAction } from "./actions";

function form(values: Record<string, string>): FormData {
  const data = new FormData();
  for (const [key, value] of Object.entries(values)) data.set(key, value);
  return data;
}

describe("create service action", () => {
  beforeEach(() => {
    mocks.requireEditorOrSuperAdmin.mockReset();
    mocks.revalidatePath.mockReset();
    mocks.rpc.mockReset();
    mocks.from.mockReset();
    mocks.requireEditorOrSuperAdmin.mockResolvedValue({
      supabase: { rpc: mocks.rpc, from: mocks.from },
    });
  });

  it("rejects an empty service type on the server", async () => {
    const result = await createServiceAction(
      { status: "idle", message: "" },
      form({ kind: "", service_date: "2026-12-27" })
    );

    expect(result).toMatchObject({
      status: "error",
      message: "Choose a service type.",
    });
    expect(mocks.rpc).not.toHaveBeenCalled();
    expect(mocks.from).not.toHaveBeenCalled();
  });

  it("prepares a Sunday through the existing database function", async () => {
    mocks.rpc.mockResolvedValue({ error: null });

    const result = await createServiceAction(
      { status: "idle", message: "" },
      form({ kind: "sunday", service_date: "2026-12-27" })
    );

    expect(result).toMatchObject({ status: "success" });
    expect(mocks.rpc).toHaveBeenCalledWith("admin_prepare_sunday", {
      p_service_date: "2026-12-27",
    });
    expect(mocks.from).not.toHaveBeenCalled();
  });

  it("inserts non-Sunday services with defaults and the entered Lagos start time", async () => {
    const branchQuery = {
      select: vi.fn().mockReturnThis(),
      eq: vi.fn().mockReturnThis(),
      limit: vi.fn().mockReturnThis(),
      maybeSingle: vi.fn().mockResolvedValue({
        data: { id: "9a7f3805-a54b-4730-9da2-bd90e8a13390" },
        error: null,
      }),
    };
    const serviceInsert = vi.fn().mockResolvedValue({ error: null });
    mocks.from.mockImplementation((table: string) =>
      table === "branches" ? branchQuery : { insert: serviceInsert }
    );

    const result = await createServiceAction(
      { status: "idle", message: "" },
      form({
        kind: "friday",
        service_date: "2026-12-26",
        name: "",
        start_time: "18:30",
      })
    );

    expect(result).toMatchObject({ status: "success" });
    expect(serviceInsert).toHaveBeenCalledWith({
      branch_id: "9a7f3805-a54b-4730-9da2-bd90e8a13390",
      kind: "friday",
      service_date: "2026-12-26",
      start_time: "18:30",
      name: "Friday service",
    });
  });

  it("requires a name for Other services", async () => {
    const result = await createServiceAction(
      { status: "idle", message: "" },
      form({ kind: "other", service_date: "2026-12-26" })
    );

    expect(result).toMatchObject({
      status: "error",
      message: "Enter a name for this service.",
    });
    expect(mocks.from).not.toHaveBeenCalled();
  });
});
