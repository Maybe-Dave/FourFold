import { describe, expect, it, vi } from "vitest";

const { mockRpc, mockCreateClient, mockConnection } = vi.hoisted(() => {
  const rpc = vi.fn();
  const createClient = vi.fn(async () => ({ rpc }));
  const connection = vi.fn(async () => undefined);
  return {
    mockRpc: rpc,
    mockCreateClient: createClient,
    mockConnection: connection,
  };
});

vi.mock("next/server", () => ({
  connection: mockConnection,
}));

vi.mock("@/lib/supabase/server", () => ({
  createClient: mockCreateClient,
}));

import { GET } from "./route";

describe("GET /api/health", () => {
  it("returns 200 with ok status and no-store caching when database answers", async () => {
    mockRpc.mockResolvedValueOnce({ data: true, error: null });

    const response = await GET();
    const body = await response.json();

    expect(mockConnection).toHaveBeenCalledTimes(1);
    expect(mockRpc).toHaveBeenCalledWith("health_check");
    expect(response.status).toBe(200);
    expect(response.headers.get("Cache-Control")).toContain("no-store");
    expect(body.app).toBe("ok");
    expect(body.database).toBe("ok");
    expect(Number.isNaN(Date.parse(body.time))).toBe(false);
  });

  it("returns 503 with no internal details and logs the reason when database returns an error", async () => {
    const errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});
    mockRpc.mockResolvedValueOnce({
      data: null,
      error: { message: "secret internal db failure", code: "42501" },
    });

    const response = await GET();
    const rawText = await response.text();
    const body = JSON.parse(rawText);

    expect(response.status).toBe(503);
    expect(response.headers.get("Cache-Control")).toContain("no-store");
    expect(body.app).toBe("ok");
    expect(body.database).toBe("error");
    expect(Number.isNaN(Date.parse(body.time))).toBe(false);
    expect(rawText).not.toContain("secret internal db failure");
    expect(rawText).not.toContain("42501");
    expect(errorSpy).toHaveBeenCalledTimes(1);
    expect(String(errorSpy.mock.calls[0]?.[0])).toContain(
      "secret internal db failure"
    );
  });

  it("returns 503 with no internal details and logs the reason when the call throws", async () => {
    const errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});
    mockCreateClient.mockRejectedValueOnce(new Error("connection reset"));

    const response = await GET();
    const rawText = await response.text();
    const body = JSON.parse(rawText);

    expect(response.status).toBe(503);
    expect(response.headers.get("Cache-Control")).toContain("no-store");
    expect(body.app).toBe("ok");
    expect(body.database).toBe("error");
    expect(rawText).not.toContain("connection reset");
    expect(errorSpy).toHaveBeenCalledTimes(1);
    expect(String(errorSpy.mock.calls[0]?.[0])).toContain("connection reset");
  });
});
