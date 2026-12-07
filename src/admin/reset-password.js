// Choose a new password (admin/reset-password.html), opened from a Supabase reset email.
//
// Supabase (implicit flow) sends the user here with the recovery session in the URL
// fragment (#access_token=…&type=recovery). The Supabase client reads it on start-up,
// verifies it with the server, stores the session, clears the fragment and emits
// PASSWORD_RECOVERY. Expired or used links arrive as #error=…&error_code=otp_expired.
// The form is offered only for a verified recovery session; a normal signed-in
// session is not enough. Nothing from the URL or session is logged.
import { supabase } from "../supabaseClient.js";
import { LOGIN_PAGE, isRecoverySession } from "./auth.js";

const MIN = 8;
const MAX = 72; // Supabase/bcrypt ignores anything after 72 bytes; refuse rather than silently truncate

// Read the fragment before anything else, then make sure tokens/errors don't stay in the address bar.
const hash = new URLSearchParams(location.hash.slice(1));
const linkError = hash.get("error_code") || hash.get("error");
const linkHadToken = hash.has("access_token");
const cleanUrl = () => { if (location.hash) history.replaceState(history.state, "", location.pathname); };
if (linkError) cleanUrl(); // nothing for the client to read: drop it now

let recoveryEvent = false;
supabase.auth.onAuthStateChange((event) => { if (event === "PASSWORD_RECOVERY") recoveryEvent = true; });

const $ = (id) => document.getElementById(id);
const form = $("resetForm"), pw = $("newPassword"), confirm = $("confirmPassword"), submit = $("submitBtn");
const formError = $("formError"), checking = $("checking"), invalid = $("invalid"), invalidMsg = $("invalidMsg"), success = $("success");

const LINK_MESSAGES = {
  expired: "This reset link has expired or has already been used. Request a new one.",
  invalid: "This reset link is invalid or has expired. Request a new one.",
  missing: "Open the reset link from your email to choose a new password.",
  offline: "We couldn't check your reset link. Check your connection and reload this page.",
};
const showInvalid = (key) => {
  checking.hidden = true;
  form.hidden = true;
  invalidMsg.textContent = LINK_MESSAGES[key];
  invalid.hidden = false;
};
const showError = (text, field) => {
  formError.textContent = text || "";
  formError.hidden = !text;
  [pw, confirm].forEach((i) => i.setAttribute("aria-invalid", text && (!field || field === i) ? "true" : "false"));
};
const setBusy = (busy) => {
  submit.disabled = busy;
  submit.classList.toggle("is-busy", busy);
  submit.querySelector(".label").textContent = busy ? "Updating…" : "Update password";
  form.setAttribute("aria-busy", String(busy));
};
const sessionGone = (e) => e?.name === "AuthSessionMissingError" || (e?.name === "AuthApiError" && e.status >= 400 && e.status < 500);

async function start() {
  if (linkError) return showInvalid(hash.get("error_code") === "otp_expired" ? "expired" : "invalid");

  let user;
  try {
    const { data, error } = await supabase.auth.getUser(); // waits for the client to process the link
    cleanUrl();
    if (error && !sessionGone(error)) return showInvalid("offline");
    user = data?.user;
  } catch {
    cleanUrl();
    return showInvalid("offline");
  }
  if (!user) return showInvalid(linkHadToken ? "invalid" : "missing");

  await new Promise((r) => setTimeout(r, 0)); // PASSWORD_RECOVERY is emitted on the next tick
  const { data } = await supabase.auth.getSession();
  if (!recoveryEvent && !isRecoverySession(data?.session)) {
    // Signed in normally (not through a reset link). Leave that session alone.
    return showInvalid("missing");
  }

  $("resetEmail").textContent = user.email || "your account";
  checking.hidden = true;
  form.hidden = false;
  pw.focus();
}

document.querySelectorAll("[data-toggle]").forEach((btn) => btn.addEventListener("click", () => {
  const input = $(btn.dataset.toggle);
  const show = input.type === "password";
  input.type = show ? "text" : "password";
  btn.textContent = show ? "Hide" : "Show";
  btn.setAttribute("aria-pressed", String(show));
}));

form.addEventListener("submit", async (e) => {
  e.preventDefault();
  showError("");
  const value = pw.value;
  if (value.length < MIN) { showError(`Use at least ${MIN} characters.`, pw); pw.focus(); return; }
  if (new TextEncoder().encode(value).length > MAX) { showError(`Use at most ${MAX} characters.`, pw); pw.focus(); return; }
  if (value !== confirm.value) { showError("The passwords don't match.", confirm); confirm.focus(); return; }

  setBusy(true);
  let error;
  try {
    ({ error } = await supabase.auth.updateUser({ password: value }));
  } catch (err) {
    error = err;
  }
  if (error) {
    setBusy(false);
    console.warn("[admin-auth] updateUser:", error.code || error.status || error.name || "error");
    if (error.code === "same_password") return showError("Choose a password different from your current one.", pw);
    if (error.code === "weak_password") return showError("That password is too weak. Use a longer password with a mix of letters, numbers and symbols.", pw);
    if (error.code === "reauthentication_needed" || sessionGone(error)) return showInvalid("expired");
    return showError("We couldn't update your password. Check your connection and try again.");
  }

  // Done: clear the form, end every session for this account, and go to sign in.
  pw.value = confirm.value = "";
  form.hidden = true;
  success.textContent = "Your password has been changed. Taking you to sign in…";
  success.hidden = false;
  const { error: outError } = await supabase.auth.signOut({ scope: "global" }).catch((err) => ({ error: err }));
  if (outError) await supabase.auth.signOut({ scope: "local" }).catch(() => {});
  setTimeout(() => location.replace(`${LOGIN_PAGE}?reason=password-updated`), 1200);
});

start();
