import Link from "next/link";
import { requireEditorOrSuperAdmin } from "@/lib/auth";
import { Icon } from "@/components/icons";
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
      <p className="mt-0 mb-3">
        <Link href="/members" className="flex items-center gap-1 text-muted">
          <Icon name="back" className="size-4" />
          People
        </Link>
      </p>
      <h1>Add a person</h1>
      <p className="text-muted">
        Only a name, phone, gender and unit are needed. The rest can wait.
      </p>
      <MemberForm member={null} units={units} />
    </main>
  );
}
