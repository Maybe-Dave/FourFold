import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  createClient: vi.fn(),
  connection: vi.fn(),
  getUser: vi.fn(),
  from: vi.fn(),
  rpc: vi.fn(),
}));

vi.mock("@/lib/supabase/server", () => ({
  createClient: mocks.createClient,
}));
vi.mock("next/server", () => ({
  connection: mocks.connection,
}));

import { GET } from "./lists/[id]/route";
import { POST } from "./lists/[id]/submissions/route";

const listId = "9a7f3805-a54b-4730-9da2-bd90e8a1339d";
const submissionId = "9a7f3805-a54b-4730-9da2-bd90e8a1339e";
const memberId = "9a7f3805-a54b-4730-9da2-bd90e8a1339f";

function routeParams(id = listId) {
  return { params: Promise.resolve({ id }) };
}

function validPost(body: unknown = {
  submission_id: submissionId,
  member_ids: [memberId],
  finished_at: "2026-12-20T10:00:00.000Z",
}) {
  return new Request("https://fourfold.example.com/api/attendance/lists/test/submissions", {
    method: "POST",
    headers: {
      "content-type": "application/json",
      origin: "https://fourfold.example.com",
    },
    body: JSON.stringify(body),
  });
}

describe("attendance offline API", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    process.env.NEXT_PUBLIC_SITE_URL = "https://fourfold.example.com/";
    mocks.connection.mockResolvedValue(undefined);
    mocks.getUser.mockResolvedValue({
      data: { user: { id: "9a7f3805-a54b-4730-9da2-bd90e8a13390" } },
      error: null,
    });
    const loginQuery = {
      select: vi.fn().mockReturnThis(),
      eq: vi.fn().mockReturnThis(),
      maybeSingle: vi.fn().mockResolvedValue({
        data: { id: "9a7f3805-a54b-4730-9da2-bd90e8a13390", active: true },
        error: null,
      }),
    };
    mocks.from.mockReturnValue(loginQuery);
    mocks.rpc.mockResolvedValue({
      data: [],
      error: null,
    });
    mocks.createClient.mockResolvedValue({
      auth: { getUser: mocks.getUser },
      from: mocks.from,
      rpc: mocks.rpc,
    });
  });

  it("returns uncached 401 JSON for signed-out list and submission requests", async () => {
    mocks.getUser.mockResolvedValue({
      data: { user: null },
      error: { message: "no session" },
    });

    const listResponse = await GET(
      new Request(`https://fourfold.example.com/api/attendance/lists/${listId}`),
      routeParams()
    );
    const submitResponse = await POST(validPost(), routeParams());

    expect(listResponse.status).toBe(401);
    expect(await listResponse.json()).toEqual({ code: "signed_out" });
    expect(listResponse.headers.get("cache-control")).toContain("no-store");
    expect(submitResponse.status).toBe(401);
    expect(await submitResponse.json()).toEqual({ code: "signed_out" });
    expect(submitResponse.headers.get("cache-control")).toContain("no-store");
  });

  it("returns retryable 503 JSON when Supabase cannot be reached", async () => {
    mocks.getUser.mockRejectedValue(new TypeError("fetch failed"));

    const response = await POST(validPost(), routeParams());

    expect(response.status).toBe(503);
    expect(await response.json()).toEqual({ code: "try_again" });
    expect(response.headers.get("cache-control")).toContain("no-store");
    expect(mocks.rpc).not.toHaveBeenCalled();
  });

  it("returns 403 JSON for a switched-off login", async () => {
    mocks.from.mockReturnValue({
      select: vi.fn().mockReturnThis(),
      eq: vi.fn().mockReturnThis(),
      maybeSingle: vi.fn().mockResolvedValue({ data: null, error: null }),
    });

    const response = await POST(validPost(), routeParams());

    expect(response.status).toBe(403);
    expect(await response.json()).toEqual({ code: "not_allowed" });
  });

  it("returns approved roster data through the approved-list read function", async () => {
    mocks.rpc
      .mockResolvedValueOnce({
        data: [{ list_status: "approved", service_date: "2026-12-20" }],
        error: null,
      })
      .mockResolvedValueOnce({ data: [{ member_id: memberId, unit_name: "Youth" }], error: null });

    const response = await GET(
      new Request(`https://fourfold.example.com/api/attendance/lists/${listId}`),
      routeParams()
    );

    expect(response.status).toBe(200);
    expect(mocks.rpc.mock.calls.map(([name]) => name)).toEqual([
      "attendance_list_summary",
      "attendance_approved_list_people",
    ]);
  });

  it("maps a role refusal to 403 JSON", async () => {
    mocks.rpc.mockResolvedValue({
      data: null,
      error: { code: "42501", message: "private database detail" },
    });

    const response = await GET(
      new Request(`https://fourfold.example.com/api/attendance/lists/${listId}`),
      routeParams()
    );

    expect(response.status).toBe(403);
    expect(await response.json()).toEqual({ code: "not_allowed" });
  });

  it("returns retryable 503 when the attendance RPC cannot reach Supabase", async () => {
    mocks.rpc.mockResolvedValueOnce({
      data: null,
      error: { code: "", message: "TypeError: fetch failed" },
    });

    const response = await GET(
      new Request(`https://fourfold.example.com/api/attendance/lists/${listId}`),
      routeParams()
    );

    expect(response.status).toBe(503);
    expect(await response.json()).toEqual({ code: "try_again" });
  });

  it("rejects a request from another website", async () => {
    const request = new Request(
      "https://fourfold.example.com/api/attendance/lists/test/submissions",
      {
        method: "POST",
        headers: {
          "content-type": "application/json",
          origin: "https://attacker.example",
        },
        body: JSON.stringify({}),
      }
    );

    const response = await POST(request, routeParams());

    expect(response.status).toBe(403);
    expect(await response.json()).toEqual({ code: "not_allowed" });
    expect(mocks.rpc).not.toHaveBeenCalled();
  });

  it("accepts the address the request was sent to, but no other", async () => {
    mocks.rpc.mockResolvedValue({
      data: { code: "saved", revision: 1, skipped_people: [], present_ids: [] },
      error: null,
    });
    const send = async (origin: string) => {
      const request = validPost();
      request.headers.set("host", "localhost:3000");
      request.headers.set("origin", origin);
      return (await POST(request, routeParams())).status;
    };

    expect(await send("http://localhost:3000")).toBe(200);
    delete process.env.NEXT_PUBLIC_SITE_URL;
    expect(await send("http://localhost:3000")).toBe(200);
    expect(await send("http://localhost:4000")).toBe(403);
    expect(await send("null")).toBe(403);
  });

  it("rejects invalid content types and malformed IDs", async () => {
    const wrongType = new Request(
      "https://fourfold.example.com/api/attendance/lists/test/submissions",
      {
        method: "POST",
        headers: {
          "content-type": "text/plain",
          origin: "https://fourfold.example.com",
        },
        body: "not-json",
      }
    );
    const typeResponse = await POST(wrongType, routeParams());
    const idResponse = await POST(validPost(), routeParams("not-a-uuid"));

    expect(typeResponse.status).toBe(415);
    expect(idResponse.status).toBe(400);
    expect(mocks.rpc).not.toHaveBeenCalled();
  });

  it("rejects submissions containing more than 1,000 member IDs", async () => {
    const request = validPost({
      submission_id: submissionId,
      member_ids: Array.from({ length: 1001 }, () => memberId),
      finished_at: "2026-12-20T10:00:00.000Z",
    });

    const response = await POST(request, routeParams());

    expect(response.status).toBe(400);
    expect(await response.json()).toEqual({ code: "invalid_data" });
    expect(mocks.rpc).not.toHaveBeenCalled();
  });

  it("measures the real POST stream and rejects payloads over 64 KB", async () => {
    const tooLarge = new Request(
      "https://fourfold.example.com/api/attendance/lists/test/submissions",
      {
        method: "POST",
        headers: {
          "content-type": "application/json",
          "content-length": "1",
          origin: "https://fourfold.example.com",
        },
        body: JSON.stringify({ extra: "x".repeat(65 * 1024) }),
      }
    );

    const response = await POST(tooLarge, routeParams());

    expect(response.status).toBe(413);
    expect(await response.json()).toEqual({ code: "invalid_data" });
  });

  it("submits valid JSON to the checked database function", async () => {
    mocks.rpc.mockResolvedValueOnce({
      data: {
        code: "saved",
        revision: 1,
        skipped_people: [],
        present_ids: [memberId],
        uploaded_late: true,
      },
      error: null,
    });

    const response = await POST(validPost(), routeParams());

    expect(response.status).toBe(200);
    expect(await response.json()).toMatchObject({
      code: "saved",
      uploaded_late: true,
    });
    expect(mocks.rpc).toHaveBeenCalledWith(
      "attendance_submit_list",
      expect.objectContaining({
        p_list_id: listId,
        p_submission_id: submissionId,
        p_member_ids: [memberId],
      })
    );
  });

  it("maps a service that has not started yet to 409", async () => {
    mocks.rpc.mockResolvedValueOnce({
      data: { code: "not_started" },
      error: null,
    });

    const response = await POST(validPost(), routeParams());

    expect(response.status).toBe(409);
    expect(await response.json()).toEqual({ code: "not_started" });
  });
});
