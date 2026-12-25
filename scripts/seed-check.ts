import {
  buildSeedDataset,
  SEED_LOGIN_EMAILS,
  TEST_PEOPLE,
} from "./lib/seed-data";
import { connectSeedDb, loadSeedEnv } from "./lib/seed-db";

async function main() {
  const env = loadSeedEnv({ requireAdmin: false });
  const client = await connectSeedDb(env);
  const seedDataset = buildSeedDataset();
  const seedMemberIds = seedDataset.members.map((member) => member.id);
  const seedServiceIds = seedDataset.services.map((service) => service.id);
  const seedListIds = seedDataset.attendanceLists.map((list) => list.id);

  try {
    const totalPeople = await client.query<{ count: string }>(
      "SELECT count(*)::text AS count FROM public.members WHERE id = ANY($1::uuid[])",
      [seedMemberIds]
    );
    const byUnit = await client.query<{ name: string; count: string }>(
      `SELECT u.name, count(m.id)::text AS count
         FROM public.units AS u
         LEFT JOIN public.members AS m
           ON m.unit_id = u.id
          AND m.id = ANY($1::uuid[])
        GROUP BY u.name
        ORDER BY u.name`,
      [seedMemberIds]
    );
    const byStatus = await client.query<{ status: string; count: string }>(
      `SELECT status::text, count(*)::text AS count
         FROM public.members
        WHERE id = ANY($1::uuid[])
        GROUP BY status
        ORDER BY status`,
      [seedMemberIds]
    );
    const inactiveReasons = await client.query<{
      inactive_reason: string;
      count: string;
    }>(
      `SELECT inactive_reason::text, count(*)::text AS count
         FROM public.members
        WHERE status = 'inactive'
          AND id = ANY($1::uuid[])
        GROUP BY inactive_reason
        ORDER BY inactive_reason`,
      [seedMemberIds]
    );
    const logins = await client.query<{ count: string }>(
      "SELECT count(*)::text AS count FROM public.logins WHERE lower(email) = ANY($1::text[])",
      [SEED_LOGIN_EMAILS.map((email) => email.toLowerCase())]
    );
    const unitLeaders = await client.query<{ count: string }>(
      `SELECT count(*)::text AS count
         FROM public.unit_leaders AS ul
         JOIN public.logins AS l ON l.id = ul.login_id
        WHERE lower(l.email) = ANY($1::text[])`,
      [SEED_LOGIN_EMAILS.map((email) => email.toLowerCase())]
    );
    const sundays = await client.query<{ count: string }>(
      `SELECT count(*)::text AS count
         FROM public.services
        WHERE id = ANY($1::uuid[])
          AND kind = 'sunday'`,
      [seedServiceIds]
    );
    const lists = await client.query<{ total: string; approved: string }>(
      `SELECT
         count(*)::text AS total,
         count(*) FILTER (WHERE status = 'approved')::text AS approved
       FROM public.attendance_lists
      WHERE id = ANY($1::uuid[])`,
      [seedListIds]
    );
    const marks = await client.query<{ count: string }>(
      "SELECT count(*)::text AS count FROM public.attendance_marks WHERE list_id = ANY($1::uuid[])",
      [seedListIds]
    );
    const otherServices = await client.query<{ count: string }>(
      `SELECT count(*)::text AS count
         FROM public.services
        WHERE id = ANY($1::uuid[])
          AND kind <> 'sunday'`,
      [seedServiceIds]
    );
    const headcounts = await client.query<{ count: string }>(
      "SELECT count(*)::text AS count FROM public.headcounts WHERE service_id = ANY($1::uuid[])",
      [seedServiceIds]
    );
    const titles = await client.query<{ count: string }>(
      "SELECT count(*)::text AS count FROM public.titles WHERE member_id = ANY($1::uuid[])",
      [seedMemberIds]
    );
    const specialDates = await client.query<{ count: string }>(
      "SELECT count(*)::text AS count FROM public.special_dates WHERE member_id = ANY($1::uuid[])",
      [seedMemberIds]
    );
    const byDept = await client.query<{ name: string; count: string }>(
      `SELECT d.name, count(md.id)::text AS count
         FROM public.departments AS d
         LEFT JOIN public.member_departments AS md
           ON md.department_id = d.id
          AND md.member_id = ANY($1::uuid[])
        GROUP BY d.name
        ORDER BY d.name`,
      [seedMemberIds]
    );
    const auditRows = await client.query<{ count: string }>(
      "SELECT count(*)::text AS count FROM public.audit_log"
    );
    const lastSunday = await client.query<{
      service_group: string;
      present: string;
      absent: string;
      total: string;
    }>(
      `SELECT
         al.service_group::text,
         count(*) FILTER (WHERE am.present)::text AS present,
         count(*) FILTER (WHERE NOT am.present)::text AS absent,
         count(am.id)::text AS total
       FROM public.attendance_lists AS al
       JOIN public.services AS s ON s.id = al.service_id
       LEFT JOIN public.attendance_marks AS am ON am.list_id = al.id
       WHERE s.kind = 'sunday'
         AND s.service_date = '2026-12-20'
         AND al.id = ANY($1::uuid[])
       GROUP BY al.service_group
       ORDER BY al.service_group`,
      [seedListIds]
    );

    const welfareGroups = await client.query<{
      service_group: string;
      category: string;
      people: string;
      ranked: string;
    }>(
      `SELECT
         al.service_group::text,
         COALESCE(sug.category::text, 'none') AS category,
         count(DISTINCT m.id)::text AS people,
         count(DISTINCT m.id) FILTER (WHERE sug.rank IS NOT NULL)::text AS ranked
       FROM public.attendance_lists AS al
       JOIN public.services AS s ON s.id = al.service_id
       JOIN public.attendance_marks AS am ON am.list_id = al.id
       JOIN public.members AS m ON m.id = am.member_id
       LEFT JOIN public.absence_suggestions AS sug
         ON sug.list_id = al.id
        AND sug.member_id = m.id
        AND sug.is_current
       WHERE al.id = ANY($1::uuid[])
         AND al.status = 'approved'
         AND s.service_date = '2026-12-20'
         AND NOT am.present
         AND m.status <> 'inactive'
       GROUP BY al.service_group, sug.category
       ORDER BY al.service_group, sug.category NULLS LAST`,
      [seedListIds]
    );

    const testPeopleRes = await client.query<{
      full_name: string;
      pattern: string;
    }>(
      `SELECT
         m.full_name,
         COALESCE(string_agg(CASE WHEN am.present THEN 'P' ELSE 'A' END, '' ORDER BY s.service_date), '') AS pattern
       FROM public.members AS m
       LEFT JOIN public.attendance_marks AS am
         ON am.member_id = m.id
        AND am.list_id = ANY($2::uuid[])
       LEFT JOIN public.attendance_lists AS al ON al.id = am.list_id
       LEFT JOIN public.services AS s ON s.id = al.service_id
       WHERE m.id = ANY($1::uuid[])
       GROUP BY m.full_name`,
      [
        TEST_PEOPLE.map((tp) => seedMemberIds[tp.number - 1]),
        seedListIds,
      ]
    );
    const patternByName = new Map(
      testPeopleRes.rows.map((r) => [r.full_name, r.pattern])
    );

    console.log("=== PEOPLE ===");
    console.log(`Total: ${totalPeople.rows[0].count}`);
    console.log(
      "By unit:",
      byUnit.rows.map((r) => `${r.name}=${r.count}`).join(", ")
    );
    console.log(
      "By status:",
      byStatus.rows.map((r) => `${r.status}=${r.count}`).join(", ")
    );
    if (inactiveReasons.rows.length > 0) {
      console.log(
        "Inactive reasons:",
        inactiveReasons.rows
          .map((r) => `${r.inactive_reason}=${r.count}`)
          .join(", ")
      );
    }

    console.log("=== LOGINS ===");
    console.log(
      `Seed logins: ${logins.rows[0].count}, Seed unit leader links: ${unitLeaders.rows[0].count}`
    );

    console.log("=== ATTENDANCE ===");
    console.log(
      `Sundays: ${sundays.rows[0].count}, Lists: ${lists.rows[0].total}, Approved lists: ${lists.rows[0].approved}, Marks: ${marks.rows[0].count}`
    );
    console.log(
      `Other services: ${otherServices.rows[0].count}, Headcounts: ${headcounts.rows[0].count}`
    );

    console.log("=== STRUCTURE ===");
    console.log(
      `Titles: ${titles.rows[0].count}, Special dates: ${specialDates.rows[0].count}, Audit log rows: ${auditRows.rows[0].count}`
    );
    console.log(
      "By department:",
      byDept.rows.map((r) => `${r.name}=${r.count}`).join(", ")
    );

    console.log("=== ATTENDANCE ON 2026-12-20 ===");
    for (const row of lastSunday.rows) {
      console.log(
        `${row.service_group}: present=${row.present}, absent=${row.absent}, total=${row.total}`
      );
    }

    console.log("=== WELFARE GROUPS ON 2026-12-20 ===");
    const categories = [
      "urgent",
      "new",
      "check_in",
      "slipping",
      "long_absent",
      "none",
    ];
    for (const group of ["adults", "teens", "children"]) {
      const countsByCategory = new Map<string, string>();
      for (const result of welfareGroups.rows) {
        if (result.service_group === group) {
          countsByCategory.set(
            result.category,
            `people=${result.people}, ranked=${result.ranked}`
          );
        }
      }
      console.log(
        `${group}: ${categories
          .map(
            (category) =>
              `${category} (${countsByCategory.get(category) ?? "people=0, ranked=0"})`
          )
          .join("; ")}`
      );
    }

    console.log("=== 12 TEST PEOPLE ===");
    for (const tp of TEST_PEOPLE) {
      const actual = patternByName.get(tp.fullName) ?? "(missing)";
      console.log(
        `${String(tp.number).padStart(2, " ")}. ${tp.fullName} (${tp.unitName}): ${actual} [expected: ${tp.pattern}]`
      );
    }
  } finally {
    await client.end();
  }
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : String(error));
  process.exit(1);
});
