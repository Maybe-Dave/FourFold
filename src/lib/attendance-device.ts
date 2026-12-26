import type { Draft } from "./attendance-draft";
import { deleteAllDrafts, readDrafts } from "./attendance-store";

const LOGIN_KEY = "fourfold-login";

// The offline page cannot ask the server who is signed in, so the device
// remembers the login's id. It is not a password and opens nothing.
export function rememberLogin(loginId: string): void {
  try {
    localStorage.setItem(LOGIN_KEY, loginId);
  } catch {
    // Without storage there are no saved lists to show either.
  }
}

export function rememberedLogin(): string | null {
  try {
    return localStorage.getItem(LOGIN_KEY);
  } catch {
    return null;
  }
}

// Only the lists of the person who last signed in here.
export async function draftsOnThisDevice(): Promise<Draft[]> {
  const loginId = rememberedLogin();
  if (!loginId) return [];
  const drafts = await readDrafts().catch(() => []);
  return drafts.filter((draft) => draft.loginId === loginId);
}

export async function clearThisDevice(): Promise<void> {
  try {
    localStorage.removeItem(LOGIN_KEY);
  } catch {
    // Nothing was stored.
  }
  await deleteAllDrafts().catch(() => undefined);
}
