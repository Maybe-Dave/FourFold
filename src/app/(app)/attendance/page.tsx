import Link from "next/link";
import { Icon } from "@/components/icons";
import { GROUP_LABELS } from "@/lib/attendance-draft";
import { requireActiveLogin } from "@/lib/auth";
import { formatDay, lagosToday } from "@/lib/dates";
import type { Enums } from "@/lib/supabase/database.types";
import {
  AssignTakerForm,
  CreateServiceForm,
} from "./attendance-forms";

export const instant = false;

const GROUPS = ["adults", "teens", "children"] as const;
const STATUS_LABELS: Record<Enums<"attendance_list_status">, string> = {
  open: "Not sent yet",
  confirmed: "Not sent yet",
  submitted: "Waiting for approval",
  approved: "Approved",
};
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

  const today = lagosToday();
  const day = (date: string) => formatDay(date, { today });

  return (
    <main className="max-w-3xl">
      <h1>Attendance</h1>
      {isTaker ? (
        <section>
          <h2>My lists to take</h2>
          {myLists.length === 0 ? (
            <p className="text-muted">You have no list to take right now.</p>
          ) : null}
          <ul className="mt-2 grid gap-3">
            {myLists.map((list) => (
              <li key={list.list_id} className="border-0 p-0">
                <Link
                  href={listHref(list.list_id)}
                  className="flex min-h-18 items-center rounded-lg bg-ink px-4 py-3 text-page no-underline"
                >
                  <span className="flex-1">
                    <span className="block text-lg font-bold">
                      Take the {GROUP_LABELS[list.service_group]} list
                    </span>
                    <span className="block text-sm">
                      {day(list.service_date)}
                    </span>
                  </span>
                  <Icon name="next" />
                </Link>
              </li>
            ))}
          </ul>
        </section>
      ) : null}
      {canManage ? (
        <section>
          <h2>Waiting for approval</h2>
          {waitingForApproval.length === 0 ? (
            <p className="text-muted">No lists are waiting for approval.</p>
          ) : null}
          <ul className="mt-2">
            {waitingForApproval.map((list) => (
              <li key={list.list_id} className="p-0">
                <Link
                  href={listHref(list.list_id)}
                  className="flex min-h-14 items-center gap-3 text-ink no-underline"
                >
                  <span className="size-2.5 rounded-full bg-gold" />
                  <span className="flex-1 font-semibold">
                    {GROUP_LABELS[list.service_group]}, {day(list.service_date)}
                  </span>
                  <span className="text-blue">Check</span>
                  <Icon name="next" className="size-5 text-muted" />
                </Link>
              </li>
            ))}
          </ul>
        </section>
      ) : null}
      {canManage ? (
        <details className="card mt-6 rounded-xl">
          <summary className="flex min-h-12 cursor-pointer items-center gap-2 px-4 font-semibold">
            <Icon name="add" className="size-5" />
            Add a service
          </summary>
          <div className="px-4 pb-2">
            <CreateServiceForm />
          </div>
        </details>
      ) : null}

      <div className="mt-8 flex flex-wrap items-center justify-between gap-x-4">
        <p className="my-0 text-lg font-bold">Services</p>
        <Link
          href="/attendance/totals"
          className="inline-flex min-h-11 items-center"
        >
          Sunday totals by unit
        </Link>
      </div>
      {visibleServices.length === 0 ? (
        <p className="text-muted">No services have been added.</p>
      ) : null}
      <ul className="m-0 grid list-none gap-4 p-0">
        {visibleServices.map((service) => {
          const when = `${day(service.service_date)}${
            service.start_time ? `, ${service.start_time.slice(0, 5)}` : ""
          } · ${SERVICE_LABELS[service.kind]}`;

          if (service.kind !== "sunday") {
            const counts = otherById.get(service.id);
            const entered = GROUPS.some((group) => counts?.[group] != null);
            return (
              <li key={service.id} className="card p-4">
                <Link
                  href={`/attendance/services/${service.id}`}
                  className="flex items-center gap-3 text-ink no-underline"
                >
                  <span className="min-w-0 flex-1">
                    <h2 className="my-0">{service.name}</h2>
                    <span className="block text-sm text-muted">{when}</span>
                    <span className="mt-1 block">
                      {entered
                        ? GROUPS.map(
                            (group) =>
                              `${GROUP_LABELS[group]} ${counts?.[group] ?? "not entered"}`
                          ).join(" · ")
                        : "No headcount yet"}
                    </span>
                  </span>
                  <Icon name="next" className="size-5 text-muted" />
                </Link>
              </li>
            );
          }

          const serviceLists = listsByService.get(service.id) ?? [];
          return (
            <li key={service.id} className="card p-4">
              <h2 className="my-0">{service.name}</h2>
              <p className="my-0 text-sm text-muted">{when}</p>
              <ul className="mt-2">
                {GROUPS.map((group) => {
                  const list = serviceLists.find(
                    (candidate) => candidate.service_group === group
                  );
                  if (!list) {
                    return (
                      <li key={group}>{GROUP_LABELS[group]}: not prepared</li>
                    );
                  }
                  const dashboard = dashboardById.get(list.id);
                  const approved = list.status === "approved";
                  const assignedToTaker = isTaker && list.taker_id === user.id;
                  const canOpen = canManage || approved || assignedToTaker;
                  const pendingRegistrations =
                    dashboard?.pending_registrations ?? 0;
                  const row = (
                    <>
                      <span className="flex-1">
                        <span className="block font-semibold">
                          {GROUP_LABELS[group]}
                        </span>
                        <span className="block text-sm text-muted">
                          {canOpen
                            ? STATUS_LABELS[list.status]
                            : "Not approved yet"}
                          {canManage && !approved
                            ? dashboard?.taker_name
                              ? ` · ${dashboard.taker_name}`
                              : " · No taker"
                            : ""}
                        </span>
                      </span>
                      {approved ? (
                        <span>
                          <span className="text-xl font-bold">
                            {presentByDateAndGroup.get(
                              `${service.service_date}:${group}`
                            ) ?? 0}
                          </span>{" "}
                          present
                        </span>
                      ) : null}
                    </>
                  );
                  return (
                    <li key={group} className="p-0">
                      {canOpen ? (
                        <Link
                          href={listHref(list.id)}
                          className="flex min-h-14 items-center gap-3 py-2 text-ink no-underline"
                        >
                          {row}
                          <Icon name="next" className="size-5 text-muted" />
                        </Link>
                      ) : (
                        <div className="flex min-h-14 items-center gap-3 py-2">
                          {row}
                        </div>
                      )}
                      {canManage && pendingRegistrations > 0 ? (
                        <p className="mt-0">
                          <Link
                            href="/admin/registrations"
                            className="inline-flex min-h-11 items-center"
                          >
                            {pendingRegistrations} new{" "}
                            {pendingRegistrations === 1
                              ? "registration"
                              : "registrations"}{" "}
                            to check
                          </Link>
                        </p>
                      ) : null}
                      {canManage && list.status !== "submitted" && !approved ? (
                        <details className="pb-2">
                          <summary className="flex min-h-11 cursor-pointer items-center text-blue underline underline-offset-3">
                            {list.taker_id ? "Change taker" : "Choose a taker"}
                          </summary>
                          <AssignTakerForm
                            listId={list.id}
                            currentTakerId={list.taker_id}
                            takers={takersResult.data}
                          />
                        </details>
                      ) : null}
                    </li>
                  );
                })}
              </ul>
            </li>
          );
        })}
      </ul>
      {hasOlder || offset > 0 ? (
        <nav aria-label="More services" className="border-t border-line pt-2">
          {hasOlder ? (
            <Link href={`/attendance?offset=${offset + PAGE_SIZE}`}>
              Show older
            </Link>
          ) : null}
          {offset > 0 ? (
            <Link
              href={
                offset > PAGE_SIZE
                  ? `/attendance?offset=${offset - PAGE_SIZE}`
                  : "/attendance"
              }
            >
              Show newer
            </Link>
          ) : null}
        </nav>
      ) : null}
    </main>
  );
}
