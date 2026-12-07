// Admin login page (admin/login.html).
import { Access, HOME_PAGE, checkAdminAccess, safeNext, signInAdmin, signOutAdmin } from "./auth.js";

const $ = (id) => document.getElementById(id);
const form = $("loginForm"), email = $("email"), password = $("password");
const submit = $("submitBtn"), formError = $("formError"), notice = $("notice"), toggle = $("togglePassword");
const params = new URLSearchParams(location.search);
const next = safeNext(params.get("next"));

const MESSAGES = {
  "signed-out": "Your session has ended. Please sign in again.",
  "logged-out": "You have signed out.",
  "not-authorized": "This account doesn't have admin access.",
  "error": "We couldn't verify your access. Please try again.",
  "password-updated": "Your password has been changed. Sign in with your new password.",
};
const ERRORS = {
  invalid: "Incorrect email or password.",
  unconfirmed: "This email address hasn't been confirmed yet.",
  "rate-limited": "Too many attempts. Please wait a moment and try again.",
  [Access.NOT_ADMIN]: "This account doesn't have admin access.",
  [Access.SIGNED_OUT]: "We couldn't start your session. Please try again.",
  [Access.ERROR]: "Something went wrong. Check your connection and try again.",
};

const showNotice = (text) => { notice.textContent = text || ""; notice.hidden = !text; };
const showError = (text) => {
  formError.textContent = text || "";
  formError.hidden = !text;
  [email, password].forEach((i) => i.setAttribute("aria-invalid", text ? "true" : "false"));
};
const setBusy = (busy) => {
  submit.disabled = busy;
  submit.classList.toggle("is-busy", busy);
  submit.querySelector(".label").textContent = busy ? "Signing in…" : "Sign in";
  form.setAttribute("aria-busy", String(busy));
};
const goIn = () => location.replace(next || HOME_PAGE);

showNotice(MESSAGES[params.get("reason")]);

// Already signed in as an admin? Skip the form.
(async () => {
  const access = await checkAdminAccess();
  if (access.status === Access.GRANTED) goIn();
  else if (access.status === Access.NOT_ADMIN) await signOutAdmin();
})();

toggle.addEventListener("click", () => {
  const show = password.type === "password";
  password.type = show ? "text" : "password";
  toggle.textContent = show ? "Hide" : "Show";
  toggle.setAttribute("aria-pressed", String(show));
});

form.addEventListener("submit", async (e) => {
  e.preventDefault();
  showError("");
  const mail = email.value.trim();
  if (!mail || !password.value) {
    showError("Enter your email and password.");
    (mail ? password : email).focus();
    return;
  }
  setBusy(true);
  const result = await signInAdmin(mail, password.value);
  if (result.status === Access.GRANTED) { goIn(); return; }
  setBusy(false);
  password.value = "";
  showNotice("");
  showError(ERRORS[result.status] || ERRORS[Access.ERROR]);
  password.focus();
});
