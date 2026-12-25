import { requireEditorOrSuperAdmin } from "@/lib/auth";
import { RegistrationQueue } from "./registration-queue";

export const instant = false;

type Candidate = {
  id: string;
  full_name: string;
  phone: string;
  gender: "male" | "female";
  status: "first_timer" | "member" | "inactive";
  unit_id: string;
};

function candidatesFromJson(value: unknown): Candidate[] {
  if (!Array.isArray(value)) return [];
  return value.filter(
    (candidate): candidate is Candidate =>
      typeof candidate === "object" &&
      candidate !== null &&
      "id" in candidate &&
      typeof candidate.id === "string" &&
      "full_name" in candidate &&
      typeof candidate.full_name === "string" &&
      "phone" in candidate &&
      typeof candidate.phone === "string" &&
      "gender" in candidate &&
      (candidate.gender === "male" || candidate.gender === "female") &&
      "status" in candidate &&
      (candidate.status === "first_timer" ||
        candidate.status === "member" ||
        candidate.status === "inactive") &&
      "unit_id" in candidate &&
      typeof candidate.unit_id === "string"
  );
}

export default async function AdminRegistrationsPage() {
  const { supabase } = await requireEditorOrSuperAdmin();
  const [{ data: registrations, error: registrationsError }, unitsResult, members] =
    await Promise.all([
      supabase.rpc("admin_registration_queue"),
      supabase.from("units").select("id, name, service_group, required_gender").order("name"),
      loadAllMembers(supabase),
    ]);

  if (registrationsError) {
    throw new Error(`Could not load the registration queue: ${registrationsError.message}`);
  }
  if (unitsResult.error) {
    throw new Error(`Could not load units: ${unitsResult.error.message}`);
  }

  return (
    <main>
      <h1>Registration queue</h1>
      {registrations.length === 0 ? <p>No pending registrations.</p> : null}
      <RegistrationQueue
        registrations={registrations.map((registration) => ({
          ...registration,
          likely_matches: candidatesFromJson(registration.likely_matches),
        }))}
        units={unitsResult.data}
        members={members}
      />
    </main>
  );
}

async function loadAllMembers(
  supabase: Awaited<ReturnType<typeof requireEditorOrSuperAdmin>>["supabase"]
) {
  const allMembers: Array<{
    id: string;
    full_name: string;
    phone: string;
    status: "first_timer" | "member" | "inactive";
  }> = [];
  const pageSize = 1000;

  for (let from = 0; ; from += pageSize) {
    const { data, error } = await supabase
      .from("members")
      .select("id, full_name, phone, status")
      .order("full_name")
      .range(from, from + pageSize - 1);
    if (error) {
      throw new Error(`Could not load members for registration review: ${error.message}`);
    }
    allMembers.push(...data);
    if (data.length < pageSize) return allMembers;
  }
}
