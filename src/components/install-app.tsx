"use client";

import { useEffect, useState, useSyncExternalStore } from "react";
import { Icon } from "./icons";

// Chrome's own install question, which a page may ask for once.
type InstallQuestion = Event & { prompt: () => Promise<unknown> };

function isInstalled(): boolean {
  return (
    window.matchMedia("(display-mode: standalone)").matches ||
    // iPhones report it here instead.
    (navigator as { standalone?: boolean }).standalone === true
  );
}

function isAppleDevice(): boolean {
  return (
    /iPhone|iPad|iPod/.test(navigator.userAgent) ||
    // iPads describe themselves as Macs, but Macs have no touch screen.
    (/Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints > 1)
  );
}

const never = () => () => undefined;

export function InstallApp() {
  const [question, setQuestion] = useState<InstallQuestion | null>(null);
  const device = useSyncExternalStore(
    never,
    () => (isInstalled() ? "installed" : isAppleDevice() ? "apple" : "other"),
    () => "installed"
  );

  useEffect(() => {
    const keep = (event: Event) => {
      event.preventDefault();
      setQuestion(event as InstallQuestion);
    };
    window.addEventListener("beforeinstallprompt", keep);
    return () => window.removeEventListener("beforeinstallprompt", keep);
  }, []);

  if (device === "installed") return null;

  return (
    <section>
      <h2>Put FourFold on your home screen</h2>
      <p>It opens like any other app, and your lists work without internet.</p>
      {question ? (
        <button
          type="button"
          className="mt-2 inline-flex items-center gap-2"
          onClick={async () => {
            await question.prompt();
            setQuestion(null);
          }}
        >
          <Icon name="phone-install" className="size-5" />
          Install FourFold
        </button>
      ) : device === "apple" ? (
        <ol className="mt-2 list-decimal pl-5">
          <li>Open this page in Safari.</li>
          <li>Tap the Share button.</li>
          <li>Choose “Add to Home Screen”, then “Add”.</li>
        </ol>
      ) : (
        <p className="text-muted">
          In your browser’s menu, choose “Install app” or “Add to Home screen”.
        </p>
      )}
    </section>
  );
}
