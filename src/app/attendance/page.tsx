import Link from "next/link";
import { requireActiveLogin } from "@/lib/auth";
import {
  AssignTakerForm,
  CreateServiceForm,
} from "./attendance-forms";

export const instant = false;

const GROUPS = ["adults", "teens", "children"] as const;
const GROUP_LABELS = {
  adults: "Adults",
  teens: "Teens",
  children: "Children",
} as const;
const SERVICE_LABELS = {
  sunday: "Sunday",
  friday: "Friday",
  midweek: "Midweek",
  other: "Other",
} as const;
const PAGE_SIZE = 20;

function listHref(listId: string) {
  return `/attendance/lists/${listId}`;
}

export default async function AttendancePage({
  searchParams,
}: {
  searchParams: Promise<{ [key: string]: string | string[] | undefined }>;
}) {
  const params = await searchParams;
  const offsetParam = Array.isArray(params.offset)
    ? params.offset[0]
    : params.offset;
  const requestedOffset = Number(offsetParam ?? "0");
  const offset =
    Number.isSafeInteger(requestedOffset) && requestedOffset >= 0
      ? requestedOffset
      : 0;
  const { supabase, user } = await requireActiveLogin();
  const [
    { data: services, error: servicesError },
    { data: roleRows, error: roleError },
    { data: dashboardLists, error: dashboardError },
    { data: otherServices, error: otherServicesError },
    { data: sundayTotals, error: totalsError },
  ] = await Promise.all([
    supabase
      .from("services")
      .select("id,service_date,kind,name,start_time")
      .order("service_date", { ascending: false })
      .order("id", { ascending: false })
      .range(offset, offset + PAGE_SIZE),
    supabase.from("login_roles").select("role").eq("login_id", user.id),
    supabase.rpc("attendance_dashboard_lists"),
    supabase.rpc("attendance_other_service_headcounts"),
    supabase.rpc("attendance_approved_sunday_totals"),
  ]);

  if (
    servicesError ||
    roleError ||
    dashboardError ||
    otherServicesError ||
    totalsError
  ) {
    return (
      <main>
        <h1>Attendance</h1>
        <p role="alert">Could not load attendance. Please refresh and try again.</p>
      </main>
    );
  }

  const visibleServices = services.slice(0, PAGE_SIZE);
  const sundayServiceIds = visibleServices
    .filter((service) => service.kind === "sunday")
    .map((service) => service.id);
  const listsResult =
    sundayServiceIds.length > 0
      ? await supabase
          .from("attendance_lists")
          .select("id,service_id,service_group,status,taker_id")
          .in("service_id", sundayServiceIds)
      : { data: [], error: null };
  if (listsResult.error) {
    return (
      <main>
        <h1>Attendance</h1>
        <p role="alert">Could not load Sunday lists. Please refresh and try again.</p>
      </main>
    );
  }

  const roleSet = new Set(roleRows.map(({ role }) => role));
  const canManage = roleSet.has("editor") || roleSet.has("super_admin");
  const isTaker = roleSet.has("attendance_taker");
  const takersResult = canManage
    ? await supabase.rpc("attendance_active_takers")
    : { data: [], error: null };
  if (takersResult.error) {
    return (
      <main>
        <h1>Attendance</h1>
        <p role="alert">Could not load attendance takers. Please refresh and try again.</p>
      </main>
    );
  }

  const dashboardById = new Map(
    dashboardLists.map((list) => [list.list_id, list])
  );
  const listsByService = new Map<string, typeof listsResult.data>();
  for (const list of listsResult.data) {
    const serviceLists = listsByService.get(list.service_id) ?? [];
    serviceLists.push(list);
    listsByService.set(list.service_id, serviceLists);
  }
  const presentByDateAndGroup = new Map<string, number>();
  for (const total of sundayTotals) {
    if (total.unit_id === null) {
      presentByDateAndGroup.set(
        `${total.service_date}:${total.service_group}`,
        total.present_count
      );
    }
  }
  const otherById = new Map(
    otherServices.map((service) => [service.service_id, service])
  );
  const waitingForApproval = canManage
    ? dashboardLists.filter((list) => list.list_status === "submitted")
    : [];
  const myLists = isTaker
    ? dashboardLists.filter(
        (list) =>
          list.taker_id === user.id &&
          (list.list_status === "open" || list.list_status === "confirmed")
      )
    : [];
  const hasOlder = services.length > PAGE_SIZE;

  return (
    <main>
      <h1>Attendance</h1>
      {canManage ? (
        <section>
          <h2>Waiting for approval</h2>
          {waitingForApproval.length === 0 ? <p>No lists are waiting for approval.</p> : null}
          <ul>
            {waitingForApproval.map((list) => (
              <li key={list.list_id}>
                <Link href={listHref(list.list_id)}>
                  {list.service_date} — {GROUP_LABELS[list.service_group]}
                </Link>
              </li>
            ))}
          </ul>
        </section>
      ) : null}
      {isTaker ? (
        <section>
          <h2>My lists to take</h2>
          {myLists.length === 0 ? <p>No open or confirmed lists are assigned to you.</p> : null}
          <ul>
            {myLists.map((list) => (
              <li key={list.list_id}>
                <Link href={listHref(list.list_id)}>
                  {list.service_date} — {GROUP_LABELS[list.service_group]}
                </Link>{" "}
                — {list.list_status}
              </li>
            ))}
          </ul>
        </section>
      ) : null}
      {canManage ? <CreateServiceForm /> : null}
      <p>
        <Link href="/attendance/totals">Approved Sunday totals by unit</Link>
      </p>
      {visibleServices.length === 0 ? <p>No services have been added.</p> : null}
      <ul>
        {visibleServices.map((service) => {
          if (service.kind !== "sunday") {
            const counts = otherById.get(service.id);
            return (
              <li key={service.id}>
                <h2>{service.name}</h2>
                <p>
                  {service.service_date}
                  {service.start_time
                    ? ` — ${service.start_time.slice(0, 5)} Lagos time`
                    : ""}
                  {" — "}{SERVICE_LABELS[service.kind]}
                </p>
                <p>
                  Adults: {counts?.adults ?? "Not entered"}; Teens:{" "}
                  {counts?.teens ?? "Not entered"}; Children:{" "}
                  {counts?.children ?? "Not entered"}
                </p>
                <Link href={`/attendance/services/${service.id}`}>Open</Link>
              </li>
            );
          }

          const serviceLists = listsByService.get(service.id) ?? [];
          return (
            <li key={service.id}>
              <h2>{service.name}</h2>
              <p>
                {service.service_date}
                {service.start_time
                  ? ` — ${service.start_time.slice(0, 5)} Lagos time`
                  : ""}
                {" — "}{SERVICE_LABELS[service.kind]}
              </p>
              <ul>
                {GROUPS.map((group) => {
                  const list = serviceLists.find(
                    (candidate) => candidate.service_group === group
                  );
                  if (!list) {
                    return (
                      <li key={group}>
                        {GROUP_LABELS[group]} — Not prepared
                      </li>
                    );
                  }
                  const dashboard = dashboardById.get(list.id);
                  const approved = list.status === "approved";
                  const assignedToTaker =
                    isTaker && list.taker_id === user.id;
                  const canOpen = canManage || approved || assignedToTaker;
                  const status = canManage || assignedToTaker || approved
                    ? list.status
                    : "Not approved yet";
                  return (
                    <li key={group}>
                      {canOpen ? (
                        <Link href={listHref(list.id)}>
                          {GROUP_LABELS[group]} — {status}
                        </Link>
                      ) : (
                        <span>
                          {GROUP_LABELS[group]} — {status}
                        </span>
                      )}
                      {approved ? (
                        <> — {presentByDateAndGroup.get(
                          `${service.service_date}:${group}`
                        ) ?? 0} present</>
                      ) : null}
                      {canManage ? (
                        <>
                          <p>
                            {dashboard?.taker_name
                              ? `Taker: ${dashboard.taker_name}`
                              : "No taker assigned."}
                          </p>
                          <p>
                            Pending registrations:{" "}
                            {dashboard?.pending_registrations ?? 0}
                          </p>
                          {list.status !== "submitted" && !approved ? (
                            <AssignTakerForm
                              listId={list.id}
                              currentTakerId={list.taker_id}
                              takers={takersResult.data}
                            />
                          ) : null}
                        </>
                      ) : null}
                    </li>
                  );
                })}
              </ul>
            </li>
          );
        })}
      </ul>
      {hasOlder ? (
        <p>
          <Link href={`/attendance?offset=${offset + PAGE_SIZE}`}>
            Show older
          </Link>
        </p>
      ) : null}
      {offset > 0 ? (
        <p>
          <Link href={offset >= PAGE_SIZE ? `/attendance?offset=${offset - PAGE_SIZE}` : "/attendance"}>
            Show newer
          </Link>
        </p>
      ) : null}
    </main>
  );
}
