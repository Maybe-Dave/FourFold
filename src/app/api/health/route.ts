import { connection } from "next/server";
import { createClient } from "@/lib/supabase/server";

const NO_CACHE_HEADERS = {
  "Cache-Control": "no-store, no-cache, must-revalidate",
};

function logHealthFailure(reason: string, details?: { code?: string }) {
  // Never log secrets, API keys, or full client/config objects.
  if (details?.code) {
    console.error(`[api/health] database check failed (${details.code}): ${reason}`);
    return;
  }
  console.error(`[api/health] database check failed: ${reason}`);
}

export async function GET() {
  // With Cache Components enabled in Next.js 16, connection() ensures this Route Handler
  // runs fresh for every request and bails out of prerendering before entering try/catch.
  await connection();

  const time = new Date().toISOString();

  try {
    const supabase = await createClient();
    const { data, error } = await supabase.rpc("health_check");

    if (error) {
      logHealthFailure(error.message || "RPC returned an error", {
        code: error.code,
      });
      return Response.json(
        { app: "ok", database: "error", time },
        { status: 503, headers: NO_CACHE_HEADERS }
      );
    }

    if (data !== true) {
      logHealthFailure(`health_check returned unexpected value: ${String(data)}`);
      return Response.json(
        { app: "ok", database: "error", time },
        { status: 503, headers: NO_CACHE_HEADERS }
      );
    }

    return Response.json(
      { app: "ok", database: "ok", time },
      { status: 200, headers: NO_CACHE_HEADERS }
    );
  } catch (err) {
    const reason =
      err instanceof Error ? err.message : "Unknown error during health check";
    logHealthFailure(reason);
    return Response.json(
      { app: "ok", database: "error", time },
      { status: 503, headers: NO_CACHE_HEADERS }
    );
  }
}
