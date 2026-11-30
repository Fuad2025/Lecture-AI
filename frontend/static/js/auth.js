// auth.js - the public pages only: login, register, forgot password, reset password.
// (The shared helpers moved to api.js. Logout lives in shell.js.)
// The server is the real judge of every field. The checks here just save a round trip and give instant feedback.

(function () {
  const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
  const MIN_PASSWORD = 8;

  function validEmail(input) {
    if (EMAIL_RE.test(input.value.trim())) return true;
    setFieldError(input, "Enter a valid email address, like name@example.com.");
    return false;
  }

  // ---------- Login ----------
  async function handleLogin(event) {
    event.preventDefault();
    const form = event.target;
    clearAlert();
    clearFieldErrors(form);
    const email = byId("email"), password = byId("password");

    validEmail(email);
    if (!password.value) setFieldError(password, "Enter your password.");
    if (form.querySelector(".is-invalid")) { focusFirstInvalid(form); shake(form.closest(".panel")); return; }

    const button = form.querySelector("button[type=submit]");
    setLoading(button, true, "Logging in\u2026");
    const data = await postJson("/api/auth/login", { email: email.value.trim(), password: password.value });
    if (data.success) {
      // Copy the saved theme to this device so the logged-out pages match it later (D10).
      if (data.user && data.user.theme) LectureTheme.remember(data.user.theme);
      window.location.href = "/dashboard";
    } else {
      showAlert(errorMessage(data, "Login failed."));
      setLoading(button, false);
      shake(form.closest(".panel"));
      password.select();
    }
  }

  // ---------- Register ----------
  function updateRules() {
    const pw = byId("password").value, confirm = byId("confirm").value;
    byId("rule-length").classList.toggle("ok", pw.length >= MIN_PASSWORD);
    byId("rule-match").classList.toggle("ok", pw.length > 0 && pw === confirm);
  }

  async function handleRegister(event) {
    event.preventDefault();
    const form = event.target;
    clearAlert();
    clearFieldErrors(form);
    const email = byId("email"), name = byId("display-name"), password = byId("password"), confirm = byId("confirm");

    validEmail(email);
    if (password.value.length < MIN_PASSWORD) setFieldError(password, "Use at least " + MIN_PASSWORD + " characters.");
    else if (password.value !== confirm.value) setFieldError(confirm, "The two passwords do not match.");
    if (form.querySelector(".is-invalid")) { focusFirstInvalid(form); shake(form.closest(".panel")); return; }

    const body = { email: email.value.trim(), password: password.value };
    if (name.value.trim()) body.display_name = name.value.trim();

    const button = form.querySelector("button[type=submit]");
    setLoading(button, true, "Creating account\u2026");
    const data = await postJson("/api/auth/register", body);
    if (data.success) {
      window.location.href = "/dashboard"; // the backend logs the user in after registering
    } else {
      showAlert(errorMessage(data, "Could not create the account."));
      setLoading(button, false);
      shake(form.closest(".panel"));
    }
  }

  // ---------- Forgot password ----------
  async function handleForgot(event) {
    event.preventDefault();
    const form = event.target;
    clearAlert();
    clearFieldErrors(form);
    const email = byId("email");
    if (!validEmail(email)) { focusFirstInvalid(form); return; }

    const button = form.querySelector("button[type=submit]");
    setLoading(button, true, "Sending\u2026");
    const data = await postJson("/api/auth/forgot-password", { email: email.value.trim() });
    setLoading(button, false);

    if (data.success) {
      // The backend always sends the same generic message, so we never reveal whether the email exists.
      const box = stateBox({ icon: "check", title: "Check your email", text: data.message || "If an account exists for that email, we sent a reset link. It works for 30 minutes." });
      const back = el("a", "btn btn-outline-primary btn-sm mt-3", "Back to log in");
      back.href = "/login";
      box.appendChild(back);
      form.replaceWith(box);
    } else {
      showAlert(errorMessage(data, "Could not send the reset link."));
    }
  }

  // ---------- Reset password (token comes from the URL: /reset-password/<token>) ----------
  async function handleReset(event) {
    event.preventDefault();
    const form = event.target;
    clearAlert();
    clearFieldErrors(form);
    const password = byId("password"), confirm = byId("confirm");
    const token = window.location.pathname.split("/").filter(Boolean).pop();

    if (password.value.length < MIN_PASSWORD) setFieldError(password, "Use at least " + MIN_PASSWORD + " characters.");
    else if (password.value !== confirm.value) setFieldError(confirm, "The two passwords do not match.");
    if (form.querySelector(".is-invalid")) { focusFirstInvalid(form); shake(form.closest(".panel")); return; }

    const button = form.querySelector("button[type=submit]");
    setLoading(button, true, "Saving\u2026");
    const data = await postJson("/api/auth/reset-password", { token: token, new_password: password.value });

    if (data.success) {
      // After a reset the user logs in again (D5).
      const box = stateBox({ icon: "check", title: "Password updated", text: "You can now log in with your new password. Taking you there\u2026" });
      const go = el("a", "btn btn-primary btn-sm mt-3", "Log in now");
      go.href = "/login";
      box.appendChild(go);
      form.replaceWith(box);
      setTimeout(function () { window.location.href = "/login"; }, 3000);
    } else {
      setLoading(button, false);
      showAlert(errorMessage(data, "This reset link is not valid any more."));
      const again = el("p", "mt-3 mb-0 text-center");
      const link = el("a", "", "Ask for a new link");
      link.href = "/forgot-password";
      again.appendChild(link);
      byId("alert-box").appendChild(again);
      shake(form.closest(".panel"));
    }
  }

  // ---------- Start ----------
  const login = byId("login-form");
  if (login) login.addEventListener("submit", handleLogin);

  const register = byId("register-form");
  if (register) {
    register.addEventListener("submit", handleRegister);
    byId("password").addEventListener("input", updateRules);
    byId("confirm").addEventListener("input", updateRules);
  }

  const forgot = byId("forgot-form");
  if (forgot) forgot.addEventListener("submit", handleForgot);

  const reset = byId("reset-form");
  if (reset) reset.addEventListener("submit", handleReset);

  const firstField = document.querySelector(".auth-card input");
  if (firstField) firstField.focus();
})();
