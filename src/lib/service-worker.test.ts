import { readFileSync } from "node:fs";
import { createContext, runInContext } from "node:vm";
import { describe, expect, it } from "vitest";

// Runs the real public/sw.js in a small stand-in for a service worker, so the
// rules about which files are kept can be checked.
type Listener = (event: unknown) => void;

function runServiceWorker() {
  const listeners = new Map<string, Listener>();
  const stores = new Map<string, Map<string, { body: string; ok: boolean; status: number }>>();
  const asked: string[] = [];

  const makeResponse = (body: string) => ({
    body,
    ok: true,
    status: 200,
    clone() {
      return makeResponse(body);
    },
  });

  const caches = {
    async open(name: string) {
      if (!stores.has(name)) stores.set(name, new Map());
      const store = stores.get(name)!;
      return {
        async put(url: string, response: { body: string; ok: boolean; status: number }) {
          store.delete(url);
          store.set(url, response);
        },
        async keys() {
          return [...store.keys()];
        },
        async delete(url: string) {
          return store.delete(url);
        },
        async match(url: string) {
          return store.get(url);
        },
      };
    },
    async match(url: string) {
      for (const store of stores.values()) {
        const found = store.get(url);
        if (found) return found;
      }
      return undefined;
    },
  };

  const self = {
    location: { origin: "https://example.test" },
    skipWaiting() {},
    clients: { claim() {} },
    registration: { showNotification() {} },
    addEventListener(name: string, listener: Listener) {
      listeners.set(name, listener);
    },
  };

  const context = createContext({
    self,
    caches,
    URL,
    Response: { redirect: (url: string) => ({ redirected: url }) },
    setTimeout,
    fetch: async (request: { url: string }) => {
      asked.push(request.url);
      return makeResponse(`body of ${request.url}`);
    },
  });
  runInContext(readFileSync("public/sw.js", "utf8"), context);

  // Asks the worker for a file the way the browser does, and waits for its answer.
  const get = async (url: string) => {
    let answer: Promise<{ body: string }> | undefined;
    await listeners.get("fetch")!({
      request: { url, method: "GET", mode: "no-cors" },
      respondWith(result: Promise<{ body: string }>) {
        answer = result;
      },
    });
    return answer ? await answer : undefined;
  };

  return { get, asked, stores };
}

describe("the service worker", () => {
  it("fetches one of the app's own files once, then uses the saved copy", async () => {
    const worker = runServiceWorker();
    const file = "https://example.test/_next/static/chunks/main-abc123.js";

    const first = await worker.get(file);
    const second = await worker.get(file);

    expect(first?.body).toBe(`body of ${file}`);
    expect(second?.body).toBe(`body of ${file}`);
    expect(worker.asked).toEqual([file]);
  });

  it("keeps the saved files to a sensible number, oldest out first", async () => {
    const worker = runServiceWorker();
    for (let i = 0; i < 155; i += 1) {
      await worker.get(`https://example.test/_next/static/chunks/file-${i}.js`);
    }

    const saved = [...(worker.stores.get("fourfold-files") ?? new Map()).keys()];
    expect(saved.length).toBe(150);
    expect(saved).not.toContain("https://example.test/_next/static/chunks/file-0.js");
    expect(saved).toContain("https://example.test/_next/static/chunks/file-154.js");
  });

  it("leaves other addresses alone", async () => {
    const worker = runServiceWorker();
    const answer = await worker.get("https://somewhere.else/_next/static/x.js");
    expect(answer).toBeUndefined();
    expect(worker.asked).toEqual([]);
  });
});
