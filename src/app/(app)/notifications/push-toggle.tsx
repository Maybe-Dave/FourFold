"use client";

import { useEffect, useState } from "react";
import { Switch } from "@/components/switch";
import { removePushSubscription, savePushSubscription } from "./push-actions";

const SW_URL = "/sw.js";

function urlBase64ToUint8Array(base64String: string): Uint8Array {
  const padding = "=".repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, "+").replace(/_/g, "/");
  const raw = atob(base64);
  const output = new Uint8Array(raw.length);
  for (let i = 0; i < raw.length; i += 1) output[i] = raw.charCodeAt(i);
  return output;
}

function keyToBase64(key: ArrayBuffer | null): string {
  if (!key) return "";
  const bytes = new Uint8Array(key);
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

export function PushToggle({ vapidPublicKey }: { vapidPublicKey: string | null }) {
  const [supported, setSupported] = useState<boolean | null>(null);
  const [subscribed, setSubscribed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");

  useEffect(() => {
    let cancelled = false;
    async function check() {
      const ok =
        typeof window !== "undefined" &&
        "serviceWorker" in navigator &&
        "PushManager" in window &&
        "Notification" in window;
      if (!ok) {
        if (!cancelled) setSupported(false);
        return;
      }
      if (!cancelled) setSupported(true);
      try {
        const registration = await navigator.serviceWorker.register(SW_URL);
        const existing = await registration.pushManager.getSubscription();
        if (!cancelled) setSubscribed(Boolean(existing));
      } catch {
        // Registration can fail on an insecure origin; leave it unsubscribed.
      }
    }
    void check();
    return () => {
      cancelled = true;
    };
  }, []);

  async function enable() {
    if (!vapidPublicKey) return;
    setBusy(true);
    setMessage("");
    try {
      const permission = await Notification.requestPermission();
      if (permission !== "granted") {
        setMessage("Notifications were not allowed in this browser.");
        return;
      }
      const registration = await navigator.serviceWorker.register(SW_URL);
      const subscription = await registration.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: urlBase64ToUint8Array(vapidPublicKey) as BufferSource,
      });
      const json = subscription.toJSON();
      const result = await savePushSubscription({
        endpoint: subscription.endpoint,
        p256dh: json.keys?.p256dh ?? keyToBase64(subscription.getKey("p256dh")),
        auth: json.keys?.auth ?? keyToBase64(subscription.getKey("auth")),
        deviceDescription: navigator.userAgent,
      });
      setMessage(result.message);
      if (result.ok) setSubscribed(true);
    } catch {
      setMessage("Could not turn on notifications on this device.");
    } finally {
      setBusy(false);
    }
  }

  async function disable() {
    setBusy(true);
    setMessage("");
    try {
      const registration = await navigator.serviceWorker.register(SW_URL);
      const subscription = await registration.pushManager.getSubscription();
      if (subscription) {
        await removePushSubscription(subscription.endpoint);
        await subscription.unsubscribe();
      }
      setSubscribed(false);
      setMessage("This device will no longer receive notifications.");
    } catch {
      setMessage("Could not turn off notifications on this device.");
    } finally {
      setBusy(false);
    }
  }

  if (!vapidPublicKey) {
    return (
      <section>
        <p>Browser notifications are not set up yet.</p>
      </section>
    );
  }
  if (supported === false) {
    return (
      <section>
        <p>This browser cannot receive push notifications.</p>
      </section>
    );
  }

  return (
    <section>
      <Switch
        checked={subscribed === true}
        disabled={busy}
        onChange={subscribed ? disable : enable}
        label={busy ? "Working..." : "Notify me on this device"}
      />
      {message ? (
        <p aria-live="polite" className="text-muted">
          {message}
        </p>
      ) : null}
    </section>
  );
}
