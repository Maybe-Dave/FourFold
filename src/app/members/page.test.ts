import { beforeEach, describe, expect, it, vi } from "vitest";

const { requireActiveLogin, rpc } = vi.hoisted(() => ({
  requireActiveLogin: vi.fn(),
  rpc: vi.fn(),
}));

vi.mock("@/lib/auth", () => ({ requireActiveLogin }));

import MembersPage from "./page";

function resolvedQuery(data: unknown[]) {
  return {
    order: vi.fn(() => Promise.resolve({ data, error: null })),
    eq: vi.fn(() => Promise.resolve({ data, error: null })),
    range: vi.fn(() => Promise.resolve({ data, error: null })),
  };
}

describe("members page search arguments", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    rpc.mockResolvedValue({ data: [], error: null });
    const supabase = {
      rpc,
      from: vi.fn((table: string) => ({
        select: vi.fn(() => {
          if (table === "titles") {
            return {
              order: vi.fn(() => ({
                range: vi.fn(() => Promise.resolve({ data: [], error: null })),
              })),
            };
          }
          return resolvedQuery([]);
        }),
      })),
    };
    requireActiveLogin.mockResolvedValue({
      supabase,
      user: { id: "00000000-0000-4000-8000-000000000001" },
    });
  });

  it("sends null for every empty filter when opened without search parameters", async () => {
    await MembersPage({ searchParams: Promise.resolve({}) });

    expect(rpc).toHaveBeenCalledWith("search_members", {
      p_query: null,
      p_unit_id: null,
      p_department_id: null,
      p_title: null,
      p_status: null,
      p_page: 1,
    });
  });
});
