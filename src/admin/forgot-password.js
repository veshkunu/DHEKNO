// Password reset request (admin/forgot-password.html).
// The confirmation is the same whether or not the email has an account, so this
// page can't be used to find out which emails are admins.
import { requestPasswordReset } from "./auth.js";

const $ = (id) => document.getElementById(id);
const form = $("forgotForm"), email = $("email"), submit = $("submitBtn");
const formError = $("formError"), notice = $("notice"), intro = $("intro");

const showError = (text) => {
  formError.textContent = text || "";
  formError.hidden = !text;
  email.setAttribute("aria-invalid", text ? "true" : "false");
};
const setBusy = (busy) => {
  submit.disabled = busy;
  submit.classList.toggle("is-busy", busy);
  submit.querySelector(".label").textContent = busy ? "Sending…" : "Send reset link";
  form.setAttribute("aria-busy", String(busy));
};

form.addEventListener("submit", async (e) => {
  e.preventDefault();
  showError("");
  const mail = email.value.trim();
  if (!mail || !email.checkValidity()) {
    showError("Enter a valid email address.");
    email.focus();
    return;
  }
  setBusy(true);
  const { status } = await requestPasswordReset(mail);
  setBusy(false);
  if (status === "sent") {
    form.hidden = true;
    intro.hidden = true;
    notice.textContent = "If that email belongs to an admin account, a reset link is on its way. It works once and expires after a short time — check your spam folder if it doesn't arrive.";
    notice.hidden = false;
    notice.focus?.();
    return;
  }
  showError(status === "rate-limited"
    ? "Too many reset requests. Please wait a few minutes and try again."
    : "We couldn't send the link right now. Check your connection and try again.");
});
