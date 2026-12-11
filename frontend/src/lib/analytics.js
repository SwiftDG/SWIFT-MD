import { supabase } from "./supabase";

// Lightweight, first-party usage analytics stored in Swift's own Supabase
// (table: app_events, insert-only for the browser). Never blocks the UI and
// never throws: analytics must not break the app.

const SESSION_KEY = "swift:analytics-session";

function sessionId() {
  try {
    let id = window.sessionStorage.getItem(SESSION_KEY);
    if (!id) {
      id = (window.crypto?.randomUUID?.() || `${Date.now()}-${Math.random()}`).toString();
      window.sessionStorage.setItem(SESSION_KEY, id);
    }
    return id;
  } catch {
    return "no-storage";
  }
}

let cachedUserId;
supabase.auth.onAuthStateChange((_event, session) => {
  cachedUserId = session?.user?.id || null;
});

export function track(name, props = {}) {
  try {
    const row = {
      event: String(name).slice(0, 60),
      path: window.location.pathname.slice(0, 200),
      props,
      session_id: sessionId(),
      user_id: cachedUserId || null,
    };
    supabase.from("app_events").insert(row).then(() => {}, () => {});
  } catch {
    // ignore
  }
}
