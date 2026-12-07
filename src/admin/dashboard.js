// Protected admin home (admin/index.html). Only the auth shell for now.
import { logoutAndRedirect, requireAdmin } from "./auth.js";

const ROLE_LABEL = { admin: "Admin", super_admin: "Super admin" };

const session = await requireAdmin();
if (session) {
  document.getElementById("adminEmail").textContent = session.user.email || "";
  document.getElementById("adminRole").textContent = ROLE_LABEL[session.role] || "";
  const btn = document.getElementById("logoutBtn");
  btn.addEventListener("click", async () => {
    btn.disabled = true;
    btn.textContent = "Signing out…";
    await logoutAndRedirect();
  });
}
