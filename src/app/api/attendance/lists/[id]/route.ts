import { connection } from "next/server";
import {
  attendanceJson,
  attendanceRpcError,
  signedInAttendanceClient,
  UUID_PATTERN,
} from "../../shared";

export async function GET(
  _request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  await connection();
  const auth = await signedInAttendanceClient();
  if ("response" in auth) return auth.response;
  const { id } = await params;
  if (!UUID_PATTERN.test(id)) {
    return attendanceJson({ code: "invalid_data" }, 400);
  }

  const { supabase } = auth;
  const { data: summaries, error: summaryError } = await supabase.rpc(
    "attendance_list_summary",
    { p_list_id: id }
  );
  if (summaryError) return attendanceRpcError(summaryError);
  const summary = summaries[0];
  if (!summary) return attendanceJson({ code: "not_allowed" }, 404);

  const { data: people, error: peopleError } =
    summary.list_status === "approved"
      ? await supabase.rpc("attendance_approved_list_people", {
          p_list_id: id,
        })
      : await supabase.rpc("attendance_list_people", { p_list_id: id });
  if (peopleError) return attendanceRpcError(peopleError);

  return attendanceJson({ code: "saved", summary, people });
}
