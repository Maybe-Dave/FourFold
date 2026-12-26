import { connection } from "next/server";
import writeXlsxFile, { mapObjectsToDataRows } from "write-excel-file/node";
import type { Column } from "write-excel-file/node";
import { requireActiveLogin } from "@/lib/auth";

type Sunday = {
  service_date: string;
  adults: number;
  teens: number;
  children: number;
  total: number;
};

type Overview = {
  total_members: number;
  total_first_timers: number;
  first_timers_this_month: number;
  became_members_this_month: number;
  pending_approvals: number;
  sundays: Sunday[];
};

type MetricRow = { metric: string; value: string };
type UnitRow = { unit_name: string; present: number; members: number; percent: number };
type DeptRow = {
  department_name: string;
  present: number;
  members: number;
  percent: number;
};
type OtherRow = {
  service_name: string;
  service_date: string;
  adults: number | null;
  teens: number | null;
  children: number | null;
};

export async function GET() {
  await connection();

  const { supabase } = await requireActiveLogin();

  const [overviewResult, trendResult, byUnitResult, byDeptResult, otherResult] =
    await Promise.all([
      supabase.rpc("dashboard_overview"),
      supabase.rpc("dashboard_sunday_trend", { p_count: 12 }),
      supabase.rpc("dashboard_attendance_by_unit"),
      supabase.rpc("dashboard_attendance_by_department"),
      supabase.rpc("attendance_other_service_headcounts"),
    ]);

  if (
    overviewResult.error ||
    trendResult.error ||
    byUnitResult.error ||
    byDeptResult.error ||
    otherResult.error
  ) {
    return Response.json({ error: "Could not build the export." }, { status: 500 });
  }

  const overview = overviewResult.data as unknown as Overview;
  const last = overview.sundays[0];
  const previous = overview.sundays[1];

  const overviewRows: MetricRow[] = [
    { metric: "Members", value: String(overview.total_members) },
    { metric: "First-timers", value: String(overview.total_first_timers) },
    { metric: "First-timers this month", value: String(overview.first_timers_this_month) },
    { metric: "New members this month", value: String(overview.became_members_this_month) },
    { metric: "Lists awaiting approval", value: String(overview.pending_approvals) },
    {
      metric: "Last Sunday",
      value: last
        ? `${last.service_date}: adults ${last.adults}, teens ${last.teens}, children ${last.children}, total ${last.total}`
        : "none",
    },
    {
      metric: "Sunday before",
      value: previous
        ? `${previous.service_date}: adults ${previous.adults}, teens ${previous.teens}, children ${previous.children}, total ${previous.total}`
        : "none",
    },
  ];

  const overviewColumns: Column<MetricRow>[] = [
    { header: "Metric", type: String, value: (row) => row.metric },
    { header: "Value", type: String, value: (row) => row.value },
  ];

  const trendColumns: Column<Sunday>[] = [
    { header: "Sunday", type: String, value: (row) => row.service_date },
    { header: "Adults", type: Number, value: (row) => row.adults },
    { header: "Teens", type: Number, value: (row) => row.teens },
    { header: "Children", type: Number, value: (row) => row.children },
    { header: "Total", type: Number, value: (row) => row.total },
  ];

  const unitColumns: Column<UnitRow>[] = [
    { header: "Unit", type: String, value: (row) => row.unit_name },
    { header: "Present", type: Number, value: (row) => row.present },
    { header: "Members", type: Number, value: (row) => row.members },
    { header: "Percent", type: Number, value: (row) => row.percent },
  ];

  const deptColumns: Column<DeptRow>[] = [
    { header: "Department", type: String, value: (row) => row.department_name },
    { header: "Present", type: Number, value: (row) => row.present },
    { header: "Members", type: Number, value: (row) => row.members },
    { header: "Percent", type: Number, value: (row) => row.percent },
  ];

  const otherColumns: Column<OtherRow>[] = [
    { header: "Service", type: String, value: (row) => row.service_name },
    { header: "Date", type: String, value: (row) => row.service_date },
    { header: "Adults", type: Number, value: (row) => row.adults ?? 0 },
    { header: "Teens", type: Number, value: (row) => row.teens ?? 0 },
    { header: "Children", type: Number, value: (row) => row.children ?? 0 },
  ];

  const result = writeXlsxFile([
    { data: mapObjectsToDataRows(overviewRows, overviewColumns), sheet: "Overview" },
    { data: mapObjectsToDataRows(trendResult.data, trendColumns), sheet: "Sunday trend" },
    { data: mapObjectsToDataRows(byUnitResult.data, unitColumns), sheet: "By unit" },
    {
      data: mapObjectsToDataRows(byDeptResult.data, deptColumns),
      sheet: "By department",
    },
    {
      data: mapObjectsToDataRows(otherResult.data, otherColumns),
      sheet: "Other services",
    },
  ]);
  const buffer = await result.toBuffer();

  const stamp = new Date().toISOString().slice(0, 10);
  return new Response(new Uint8Array(buffer), {
    status: 200,
    headers: {
      "Content-Type":
        "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "Content-Disposition": `attachment; filename="fourfold-dashboard-${stamp}.xlsx"`,
      "Cache-Control": "no-store",
    },
  });
}
