import { createClient } from "@/lib/supabase/server";

export const MAX_ATTENDANCE_BODY_BYTES = 64 * 1024;
export const NO_CACHE_HEADERS = {
  "Cache-Control": "no-store, no-cache, must-revalidate",
};
export const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export function attendanceJson(
  body: Record<string, unknown>,
  status = 200
): Response {
  return Response.json(body, { status, headers: NO_CACHE_HEADERS });
}

function isSupabaseUnavailable(error: unknown): boolean {
  if (typeof error !== "object" || error === null) return false;
  const value = error as {
    name?: unknown;
    code?: unknown;
    message?: unknown;
    status?: unknown;
    cause?: unknown;
  };
  if (
    value.name === "AuthRetryableFetchError" ||
    value.name === "FetchError" ||
    value.status === 0 ||
    (typeof value.status === "number" && value.status >= 500) ||
    (typeof value.code === "string" &&
      ["ECONNREFUSED", "ECONNRESET", "ENOTFOUND", "ETIMEDOUT"].includes(
        value.code
      )) ||
    (typeof value.message === "string" &&
      /^(?:TypeError|FetchError|AbortError):|fetch failed|network error/i.test(
        value.message
      ))
  ) {
    return true;
  }
  return value.cause !== undefined && isSupabaseUnavailable(value.cause);
}

function tryAgainResponse(): Response {
  return attendanceJson({ code: "try_again" }, 503);
}

export async function signedInAttendanceClient(): Promise<
  | {
      supabase: Awaited<ReturnType<typeof createClient>>;
    }
  | { response: Response }
> {
  const supabase = await createClient();
  let authResult;
  try {
    authResult = await supabase.auth.getUser();
  } catch (error) {
    if (isSupabaseUnavailable(error)) return { response: tryAgainResponse() };
    throw error;
  }
  const { data, error } = authResult;
  if (error && isSupabaseUnavailable(error)) {
    return { response: tryAgainResponse() };
  }
  if (error || !data.user) {
    return {
      response: attendanceJson({ code: "signed_out" }, 401),
    };
  }

  let loginResult;
  try {
    loginResult = await supabase
      .from("logins")
      .select("id, active")
      .eq("id", data.user.id)
      .maybeSingle();
  } catch (error) {
    if (isSupabaseUnavailable(error)) return { response: tryAgainResponse() };
    throw error;
  }
  const { data: login, error: loginError } = loginResult;
  if (loginError && isSupabaseUnavailable(loginError)) {
    return { response: tryAgainResponse() };
  }
  if (loginError || !login?.active) {
    return {
      response: attendanceJson({ code: "not_allowed" }, 403),
    };
  }

  return { supabase };
}

export function attendanceRpcError(error: {
  code: string;
  message?: string;
  status?: number;
  name?: string;
}): Response {
  if (isSupabaseUnavailable(error)) return tryAgainResponse();
  if (error.code === "42501") {
    return attendanceJson({ code: "not_allowed" }, 403);
  }
  if (error.code === "P0002") {
    return attendanceJson({ code: "not_allowed" }, 404);
  }
  if (error.code === "22023" || error.code === "23514") {
    return attendanceJson({ code: "invalid_data" }, 400);
  }
  return attendanceJson({ code: "server_error" }, 500);
}

export async function readBoundedJson(
  request: Request
): Promise<{ value: unknown } | { response: Response }> {
  if (
    request.headers
      .get("content-type")
      ?.split(";", 1)[0]
      .trim()
      .toLowerCase() !== "application/json"
  ) {
    return { response: attendanceJson({ code: "invalid_data" }, 415) };
  }

  const lengthHeader = request.headers.get("content-length");
  if (lengthHeader !== null && /^\d+$/.test(lengthHeader)) {
    if (Number(lengthHeader) > MAX_ATTENDANCE_BODY_BYTES) {
      return { response: attendanceJson({ code: "invalid_data" }, 413) };
    }
  }

  if (!request.body) {
    return { response: attendanceJson({ code: "invalid_data" }, 400) };
  }

  const reader = request.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      total += value.byteLength;
      if (total > MAX_ATTENDANCE_BODY_BYTES) {
        await reader.cancel();
        return { response: attendanceJson({ code: "invalid_data" }, 413) };
      }
      chunks.push(value);
    }
  } catch {
    return { response: attendanceJson({ code: "invalid_data" }, 400) };
  } finally {
    reader.releaseLock();
  }

  const bytes = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.byteLength;
  }
  try {
    return { value: JSON.parse(new TextDecoder().decode(bytes)) as unknown };
  } catch {
    return { response: attendanceJson({ code: "invalid_data" }, 400) };
  }
}
