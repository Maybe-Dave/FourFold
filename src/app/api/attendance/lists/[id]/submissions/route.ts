import { connection } from "next/server";
import {
  attendanceJson,
  attendanceRpcError,
  readBoundedJson,
  signedInAttendanceClient,
  UUID_PATTERN,
} from "../../../shared";

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

// Accepts the address this request was sent to as well, so preview and local
// copies work. A browser sets both headers itself, so another site cannot
// fake them.
function originMatchesSite(request: Request): boolean {
  const siteUrl = process.env.NEXT_PUBLIC_SITE_URL?.trim();
  const origin = request.headers.get("origin");
  if (!origin) return false;
  try {
    return (
      new URL(origin).host === request.headers.get("host") ||
      (Boolean(siteUrl) && new URL(origin).origin === new URL(siteUrl!).origin)
    );
  } catch {
    return false;
  }
}

export async function POST(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  await connection();
  const auth = await signedInAttendanceClient();
  if ("response" in auth) return auth.response;
  const { id } = await params;
  if (!UUID_PATTERN.test(id)) {
    return attendanceJson({ code: "invalid_data" }, 400);
  }
  if (!originMatchesSite(request)) {
    return attendanceJson({ code: "not_allowed" }, 403);
  }

  const bodyResult = await readBoundedJson(request);
  if ("response" in bodyResult) return bodyResult.response;
  const body = bodyResult.value;
  if (!isRecord(body)) {
    return attendanceJson({ code: "invalid_data" }, 400);
  }

  const memberIds = body.member_ids;
  const finishedAt = body.finished_at;
  const expectedRevision = body.expected_revision;
  if (
    typeof body.submission_id !== "string" ||
    !UUID_PATTERN.test(body.submission_id) ||
    !Array.isArray(memberIds) ||
    memberIds.length > 1000 ||
    !memberIds.every(
      (memberId) =>
        typeof memberId === "string" && UUID_PATTERN.test(memberId)
    ) ||
    typeof finishedAt !== "string" ||
    !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?(?:Z|[+-]\d{2}:\d{2})$/.test(
      finishedAt
    ) ||
    Number.isNaN(Date.parse(finishedAt)) ||
    (expectedRevision !== undefined &&
      expectedRevision !== null &&
      (typeof expectedRevision !== "number" ||
        !Number.isSafeInteger(expectedRevision) ||
        expectedRevision < 0))
  ) {
    return attendanceJson({ code: "invalid_data" }, 400);
  }

  const { data, error } = await auth.supabase.rpc("attendance_submit_list", {
    p_list_id: id,
    p_submission_id: body.submission_id,
    p_member_ids: memberIds,
    p_finished_at: finishedAt,
    p_expected_revision:
      typeof expectedRevision === "number" ? expectedRevision : null,
  });
  if (error) return attendanceRpcError(error);

  const response = isRecord(data) ? data : { code: "server_error" };
  const code = response.code;
  const status =
    code === "saved" || code === "already_saved"
      ? 200
      : code === "newer_copy_exists" ||
          code === "deadline_passed" ||
          code === "not_started" ||
          code === "already_approved" ||
          code === "changed_since_loaded"
        ? 409
        : 500;
  return attendanceJson(response, status);
}
