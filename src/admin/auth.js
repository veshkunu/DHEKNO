// Admin authentication helpers (Supabase email/password + admin_roles lookup).
//
// Security model
// - This only decides what the admin UI shows. The real protection is Supabase
//   Row Level Security: every admin read/write must still be allowed by RLS.
// - Identity comes from supabase.auth.getUser(), which validates the access token
//   with the Supabase Auth server (getSession() only reads browser storage).
// - The role is always read fresh from public.admin_roles for that user. Nothing
//   role-related is ever read from, or written to, localStorage or the URL.
// - Errors are reported by code only; tokens, passwords and emails are never logged.
import { supabase } from "../supabaseClient.js";

export const ADMIN_ROLES = Object.freeze(["admin", "super_admin"]);

// Paths are relative to the admin/ folder, where every admin page lives.
export const LOGIN_PAGE = "login.html";
export const HOME_PAGE = "index.html";
export const RESET_PAGE = "reset-password.html";

/** Outcome of an access check. */
export const Access = Object.freeze({
  GRANTED: "granted",
  SIGNED_OUT: "signed-out", // no session, or it expired / was revoked
  NOT_ADMIN: "not-admin", // valid user without an admin role
  RECOVERY: "recovery", // signed in through a password-reset link: may only set a new password
  ERROR: "error", // network or server problem: deny, never guess
});

const log = (where, err) => console.warn(`[admin-auth] ${where}:`, err?.code || err?.status || err?.name || "error");

// The Auth server rejected the session (missing, expired, revoked, bad token),
// as opposed to a temporary failure to reach it.
const sessionGone = (error) =>
  error.name === "AuthSessionMissingError" ||
  (error.name === "AuthApiError" && error.status >= 400 && error.status < 500);

/**
 * True when the session came from a password-reset link. Supabase records how a
 * session was created in the access token's `amr` claim ("recovery" for reset
 * links). Only used to decide what the UI offers: the token itself is verified by
 * the server (getUser / updateUser), and RLS still guards all data.
 */
export function isRecoverySession(session) {
  try {
    const part = session?.access_token?.split(".")[1];
    if (!part) return false;
    const claims = JSON.parse(atob(part.replace(/-/g, "+").replace(/_/g, "/")));
    return Array.isArray(claims.amr) && claims.amr.some((m) => m?.method === "recovery");
  } catch {
    return false;
  }
}

/**
 * Look up the role for a user id. Returns the role string, or null when the user
 * has no admin_roles row or an unknown role. Throws on query errors.
 */
async function fetchRole(userId) {
  const { data, error } = await supabase
    .from("admin_roles")
    .select("role")
    .eq("user_id", userId)
    .maybeSingle();
  if (error) throw error;
  return data && ADMIN_ROLES.includes(data.role) ? data.role : null;
}

/**
 * Verify the current session with Supabase and check the admin role.
 * @returns {Promise<{status: string, user?: {id: string, email?: string}, role?: string}>}
 */
export async function checkAdminAccess() {
  let user;
  try {
    const { data, error } = await supabase.auth.getUser();
    if (error && !sessionGone(error)) {
      // Network trouble, a lock timeout or a server error: deny for now but keep the
      // session, so a slow connection never signs an admin out.
      log("getUser", error);
      return { status: Access.ERROR };
    }
    if (error || !data?.user) {
      // No session, expired refresh token or revoked session: make sure nothing stale remains.
      if (error && error.name !== "AuthSessionMissingError") log("getUser", error);
      await supabase.auth.signOut({ scope: "local" }).catch(() => {});
      return { status: Access.SIGNED_OUT };
    }
    user = data.user;
    // A reset-link session proves email access, not the password: it may only be
    // used on the reset page, never to open the admin area.
    const { data: s } = await supabase.auth.getSession();
    if (isRecoverySession(s?.session)) return { status: Access.RECOVERY };
  } catch (err) {
    log("getUser", err);
    return { status: Access.ERROR };
  }

  try {
    const role = await fetchRole(user.id);
    if (!role) return { status: Access.NOT_ADMIN };
    return { status: Access.GRANTED, user: { id: user.id, email: user.email }, role };
  } catch (err) {
    log("role lookup", err);
    return { status: Access.ERROR };
  }
}

/**
 * Sign in with email + password, then require an admin role.
 * A user without a role is signed straight back out.
 * @returns {Promise<{status: string, role?: string, reason?: string}>}
 *   status: Access.* or "invalid" (wrong credentials) / "unconfirmed" / "rate-limited".
 */
export async function signInAdmin(email, password) {
  let result;
  try {
    result = await supabase.auth.signInWithPassword({ email, password });
  } catch (err) {
    log("signIn", err);
    return { status: Access.ERROR };
  }
  const { error } = result;
  if (error) {
    if (error.code === "email_not_confirmed") return { status: "unconfirmed" };
    if (error.status === 429 || error.code === "over_request_rate_limit") return { status: "rate-limited" };
    if (error.status === 400 || error.code === "invalid_credentials") return { status: "invalid" };
    log("signIn", error);
    return { status: Access.ERROR };
  }

  const access = await checkAdminAccess();
  if (access.status !== Access.GRANTED) await signOutAdmin();
  return access;
}

/**
 * Sign out on this device. The local session is cleared first, so this works even
 * offline; revoking the refresh token on the server is best effort.
 */
export async function signOutAdmin() {
  try {
    const { error } = await supabase.auth.signOut({ scope: "local" });
    if (error) log("signOut", error);
  } catch (err) {
    log("signOut", err);
  }
}

/**
 * Ask Supabase to email a password-reset link that opens admin/reset-password.html.
 * Supabase answers the same way whether or not the email has an account, so the
 * caller must not reveal which it was.
 * @returns {Promise<{status: "sent"|"rate-limited"|"error"}>}
 */
export async function requestPasswordReset(email) {
  try {
    const { error } = await supabase.auth.resetPasswordForEmail(email, {
      redirectTo: window.location.origin + "/admin/reset-password.html",
    });
    if (!error) return { status: "sent" };
    if (error.status === 429 || /rate_limit/.test(error.code || "")) return { status: "rate-limited" };
    log("resetPasswordForEmail", error);
    return { status: "error" };
  } catch (err) {
    log("resetPasswordForEmail", err);
    return { status: "error" };
  }
}

/** Where to send someone after login: only same-folder admin pages, never another site. */
export function safeNext(value) {
  const authPages = [LOGIN_PAGE, RESET_PAGE, "forgot-password.html"];
  if (!value || !/^[a-z0-9-]+\.html$/i.test(value) || authPages.includes(value)) return HOME_PAGE;
  return value;
}

/** Login page URL carrying a reason and the page to return to. */
export function loginUrl(reason, next) {
  const q = new URLSearchParams();
  if (reason) q.set("reason", reason);
  if (next && next !== HOME_PAGE) q.set("next", next);
  const s = q.toString();
  return LOGIN_PAGE + (s ? "?" + s : "");
}

let leaving = false; // set while this tab signs out on purpose

/** Sign out, then go to the login page with a "you have signed out" message. */
export async function logoutAndRedirect() {
  leaving = true;
  await signOutAdmin();
  location.replace(loginUrl("logged-out"));
}

const currentPage = () => location.pathname.split("/").pop() || HOME_PAGE;

/**
 * Guard for protected admin pages. Keeps the page hidden (html.auth-pending) until
 * access is confirmed, otherwise redirects to the login page. Re-checks when the
 * session changes and when the tab becomes visible again, so an expired session or
 * a removed role does not leave a stale page open.
 * @returns {Promise<{user, role}|null>} null when redirecting.
 */
export async function requireAdmin() {
  const page = currentPage();
  const deny = (status) => {
    leaving = true; // this redirect wins over the SIGNED_OUT listener below
    if (status === Access.RECOVERY) { location.replace(RESET_PAGE); return; }
    const reason = status === Access.NOT_ADMIN ? "not-authorized" : status === Access.ERROR ? "error" : "signed-out";
    if (status === Access.NOT_ADMIN) signOutAdmin();
    location.replace(loginUrl(reason, page));
  };

  const access = await checkAdminAccess();
  if (access.status !== Access.GRANTED) {
    deny(access.status);
    return null;
  }
  document.documentElement.classList.remove("auth-pending");

  supabase.auth.onAuthStateChange((event) => {
    // Signed out elsewhere (another tab, expired refresh token, revoked session).
    if (event === "SIGNED_OUT" && !leaving) location.replace(loginUrl("signed-out", page));
  });
  let checking = false;
  document.addEventListener("visibilitychange", async () => {
    if (document.visibilityState !== "visible" || checking) return;
    checking = true;
    const again = await checkAdminAccess();
    checking = false;
    if (again.status !== Access.GRANTED) deny(again.status);
  });
  return { user: access.user, role: access.role };
}
