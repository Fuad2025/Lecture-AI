// shell.js - the parts of the page that every page has: theme toggle, user menu, account settings, logout.
// Loaded after api.js and theme.js on every page.

(function () {
  const isPublic = document.body.dataset.public === "true";
  let currentUser = null;

  // ---------- Theme toggle (D10) ----------
  function updateToggleLabel() {
    const button = byId("theme-toggle");
    if (!button) return;
    const dark = LectureTheme.current() === "dark";
    button.setAttribute("aria-label", dark ? "Switch to light theme" : "Switch to dark theme");
    button.title = dark ? "Switch to light theme" : "Switch to dark theme";
  }

  async function saveTheme(theme) {
    // Logged-out pages only use localStorage (theme.js already did that). Logged-in pages also save to the account.
    if (isPublic) return true;
    const data = await patchJson("/api/account", { theme: theme });
    if (!data.success) {
      toast("The theme changed on this device but could not be saved to your account.", "danger");
      return false;
    }
    if (currentUser) currentUser.theme = theme;
    return true;
  }

  async function toggleTheme() {
    const next = LectureTheme.current() === "dark" ? "light" : "dark";
    LectureTheme.change(next);
    updateToggleLabel();
    await saveTheme(next);
  }

  // ---------- Show / hide on password fields ----------
  function enhancePasswordFields() {
    document.querySelectorAll('input[type="password"]').forEach(function (input) {
      if (input.parentElement.classList.contains("password-field")) return;
      const wrap = el("div", "password-field");
      input.parentNode.insertBefore(wrap, input);
      wrap.appendChild(input);
      const button = el("button", "pw-toggle", "Show");
      button.type = "button";
      button.setAttribute("aria-label", "Show password");
      button.addEventListener("click", function () {
        const showing = input.type === "text";
        input.type = showing ? "password" : "text";
        button.textContent = showing ? "Show" : "Hide";
        button.setAttribute("aria-label", showing ? "Show password" : "Hide password");
      });
      wrap.appendChild(button);
    });
  }

  // ---------- Logged-in header ----------
  function displayName(user) { return user.display_name || user.email.split("@")[0]; }

  function fillUserMenu(user) {
    byId("user-name").textContent = displayName(user);
    byId("user-email").textContent = user.email;
    byId("user-avatar").textContent = displayName(user).charAt(0).toUpperCase();
  }

  async function loadUser() {
    const data = await apiFetch("/api/auth/me");
    if (!data.success) return null;
    currentUser = data.user;
    fillUserMenu(currentUser);
    if (currentUser.theme) LectureTheme.remember(currentUser.theme);
    return currentUser;
  }

  async function handleLogout() {
    await postJson("/api/auth/logout", {});
    window.location.href = "/login";
  }

  // ---------- Account settings modal ----------
  function openAccountModal() {
    if (!currentUser) return;
    byId("acc-email").value = currentUser.email;
    byId("acc-name").value = currentUser.display_name || "";
    byId("acc-theme-" + LectureTheme.current()).checked = true;
    clearAlert("profile-alert");
    clearAlert("password-alert");
    byId("password-form").reset();
    clearFieldErrors(byId("password-form"));
  }

  async function handleProfileSave(event) {
    event.preventDefault();
    clearAlert("profile-alert");
    const theme = document.querySelector('input[name="acc-theme"]:checked').value;
    const name = byId("acc-name").value.trim();
    const button = event.target.querySelector('button[type="submit"]');
    setLoading(button, true, "Saving\u2026");
    const data = await patchJson("/api/account", { display_name: name, theme: theme });
    setLoading(button, false);

    if (!data.success) { showAlert(errorMessage(data, "Could not save your settings."), "danger", "profile-alert"); return; }
    currentUser = data.user;
    fillUserMenu(currentUser);
    LectureTheme.change(currentUser.theme || theme);
    updateToggleLabel();
    toast("Settings saved.");
  }

  async function handlePasswordChange(event) {
    event.preventDefault();
    const form = event.target;
    clearAlert("password-alert");
    clearFieldErrors(form);
    const current = byId("acc-current"), next = byId("acc-new"), confirm = byId("acc-confirm");

    if (!current.value) setFieldError(current, "Enter your current password.");
    if (next.value.length < 8) setFieldError(next, "Use at least 8 characters.");
    else if (next.value !== confirm.value) setFieldError(confirm, "The two passwords do not match.");
    if (form.querySelector(".is-invalid")) { focusFirstInvalid(form); shake(form); return; }

    const button = form.querySelector('button[type="submit"]');
    setLoading(button, true, "Changing\u2026");
    const data = await postJson("/api/account/change-password", { current_password: current.value, new_password: next.value });
    setLoading(button, false);

    if (!data.success) { showAlert(errorMessage(data, "Could not change the password."), "danger", "password-alert"); shake(form); return; }
    form.reset();
    toast("Password changed.");
  }

  // ---------- Start ----------
  const toggle = byId("theme-toggle");
  if (toggle) toggle.addEventListener("click", toggleTheme);
  updateToggleLabel();
  enhancePasswordFields();

  if (!isPublic) {
    // Other scripts can wait for the user with:  window.userReady.then(function (user) { ... })
    window.userReady = loadUser();
    byId("logout-btn").addEventListener("click", handleLogout);
    byId("account-modal").addEventListener("show.bs.modal", openAccountModal);
    byId("profile-form").addEventListener("submit", handleProfileSave);
    byId("password-form").addEventListener("submit", handlePasswordChange);
  }
})();
