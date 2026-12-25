import { requireEditorOrSuperAdmin } from "@/lib/auth";
import { MemberForm } from "../member-form";

export const instant = false;

export default async function NewMemberPage() {
  const { supabase } = await requireEditorOrSuperAdmin();
  const { data: units, error } = await supabase
    .from("units")
    .select("id, name")
    .order("name");
  if (error) throw new Error(`Could not load units: ${error.message}`);

  return (
    <main>
      <h1>Add a person</h1>
      <MemberForm member={null} units={units} />
    </main>
  );
}
