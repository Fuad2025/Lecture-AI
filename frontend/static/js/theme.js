// theme.js - loaded in <head> BEFORE the page is painted, so the wrong theme never flashes.
// Logged-in pages: Jinja already wrote data-theme on <html> (from user.theme).
// Logged-out pages: we read localStorage (key "lecture-ai-theme").
(function () {
  var KEY = "lecture-ai-theme";
  var root = document.documentElement;

  function valid(t) { return t === "dark" || t === "light"; }
  function stored() { try { return localStorage.getItem(KEY); } catch (e) { return null; } }
  function remember(theme) { try { localStorage.setItem(KEY, theme); } catch (e) { /* private mode: ignore */ } }

  // Sets data-theme AND Bootstrap's data-bs-theme, so both always agree.
  function apply(theme) {
    if (!valid(theme)) theme = "light";
    root.setAttribute("data-theme", theme);
    root.setAttribute("data-bs-theme", theme);
    return theme;
  }

  // Used by the toggle button: a short colour fade, only while switching.
  function change(theme) {
    root.classList.add("theme-switching");
    apply(theme);
    remember(theme);
    window.setTimeout(function () { root.classList.remove("theme-switching"); }, 300);
  }

  var fromServer = root.getAttribute("data-theme");
  if (valid(fromServer)) {
    apply(fromServer);
    remember(fromServer); // keeps the logged-out pages in step with the saved account theme
  } else {
    apply(stored() || "light");
  }

  window.LectureTheme = {
    current: function () { return root.getAttribute("data-theme") === "dark" ? "dark" : "light"; },
    apply: apply,
    change: change,
    remember: remember,
  };
})();
