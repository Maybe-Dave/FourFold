"use client";

import { useEffect } from "react";
import { rememberLogin } from "@/lib/attendance-device";
import { sendWaitingLists } from "@/lib/attendance-sync";

const RETRY_MS = 30_000;

async function prepareOffline() {
  const registration = await navigator.serviceWorker.register("/sw.js");
  const worker =
    registration.active ?? (await navigator.serviceWorker.ready).active;
  worker?.postMessage("prepare-offline");
}

// Sends finished lists that are still on this device, and keeps the offline
// page up to date. It draws nothing.
export function OfflineSync({ loginId }: { loginId: string }) {
  useEffect(() => {
    rememberLogin(loginId);
    const send = () => {
      if (document.visibilityState === "visible") void sendWaitingLists(loginId);
    };
    send();
    window.addEventListener("online", send);
    document.addEventListener("visibilitychange", send);
    const timer = setInterval(send, RETRY_MS);
    return () => {
      window.removeEventListener("online", send);
      document.removeEventListener("visibilitychange", send);
      clearInterval(timer);
    };
  }, [loginId]);

  useEffect(() => {
    // Development files change without changing their names, so a saved copy
    // would go stale.
    if (process.env.NODE_ENV !== "production") return;
    if ("serviceWorker" in navigator) {
      prepareOffline().catch(() => undefined);
    }
  }, []);

  return null;
}
