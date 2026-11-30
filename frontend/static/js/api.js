// api.js - shared helpers. Loaded on EVERY page, before every other script.
// (v1 kept these in auth.js. Login/register code now lives in auth.js only.)
//
// Rule: text from the AI, from PDFs or from users goes in with textContent (el()), never innerHTML.
// innerHTML is used below only for fixed strings written by us (icons, spinner).

// ================= Talking to the backend =================

function csrfToken() {
  const meta = document.querySelector('meta[name="csrf-token"]');
  return meta ? meta.content : "";
}

// Friendly text for error_code values (B7). Codes that are not listed here use the server's own message.
const ERROR_MESSAGES = {
  NETWORK: "Cannot reach the server. Check your internet connection and try again.",
  UNAUTHORIZED: "Your session has ended. Please log in again.",
  FILE_TOO_LARGE: "This file is larger than 16 MB.",
  RATE_LIMITED: "You are going a little fast. Wait a few seconds and try again.",
  AI_QUOTA: "The AI service has reached its usage limit for now. Wait a minute, then try again.",
  AI_UNAVAILABLE: "The AI service is busy or unavailable right now. Try again in a moment.",
  AI_CONFIG: "The AI service is not set up correctly. Please tell your team leader.",
  AI_INVALID_RESPONSE: "The AI sent an answer we could not read. Please try again.",
  SERVER_ERROR: "Something went wrong on the server. Please try again.",
};

// Picks the best message for a failed response.
function errorMessage(data, fallback) {
  if (data && ERROR_MESSAGES[data.error_code]) return ERROR_MESSAGES[data.error_code];
  return (data && data.error) || fallback || "Something went wrong. Please try again.";
}

function failure(code) { return { success: false, error: ERROR_MESSAGES[code], error_code: code }; }

// Reads a response. ALWAYS returns an object with "success", so callers never need try/catch.
async function readResponse(response) {
  const onPublicPage = document.body.dataset.public === "true";
  if (response.status === 401 && !onPublicPage) {
    window.location.href = "/login";
    return failure("UNAUTHORIZED");
  }
  try {
    return await response.json();
  } catch (err) {
    // Not JSON (for example an error page from a proxy): guess the code from the status.
    const code = response.status === 413 ? "FILE_TOO_LARGE" : response.status === 429 ? "RATE_LIMITED" : "SERVER_ERROR";
    return failure(code);
  }
}

async function apiFetch(url, options) {
  const opts = Object.assign({ credentials: "same-origin" }, options || {});
  const method = (opts.method || "GET").toUpperCase();
  opts.headers = Object.assign({ Accept: "application/json" }, opts.headers || {});
  if (method !== "GET" && method !== "HEAD") opts.headers["X-CSRFToken"] = csrfToken(); // D14

  let response;
  try {
    response = await fetch(url, opts);
  } catch (err) {
    return failure("NETWORK");
  }
  return readResponse(response);
}

function sendJson(method, url, body) {
  return apiFetch(url, {
    method: method,
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body || {}),
  });
}
function postJson(url, body) { return sendJson("POST", url, body); }
function patchJson(url, body) { return sendJson("PATCH", url, body); }
function deleteRequest(url) { return apiFetch(url, { method: "DELETE" }); }

// Upload with a progress callback (fetch cannot report upload progress, XMLHttpRequest can).
// onProgress receives a number from 0 to 1. Returns the same {success, ...} object as apiFetch.
function uploadFile(url, formData, onProgress) {
  if (window.MOCK_API) return window.MOCK_API.upload(url, formData, onProgress); // temporary, see mock-api.js
  return new Promise(function (resolve) {
    const xhr = new XMLHttpRequest();
    xhr.open("POST", url);
    xhr.setRequestHeader("Accept", "application/json");
    xhr.setRequestHeader("X-CSRFToken", csrfToken());
    xhr.upload.onprogress = function (e) { if (e.lengthComputable && onProgress) onProgress(e.loaded / e.total); };
    xhr.onerror = function () { resolve(failure("NETWORK")); };
    xhr.onload = function () {
      if (xhr.status === 401) { window.location.href = "/login"; resolve(failure("UNAUTHORIZED")); return; }
      try {
        resolve(JSON.parse(xhr.responseText));
      } catch (err) {
        resolve(failure(xhr.status === 413 ? "FILE_TOO_LARGE" : xhr.status === 429 ? "RATE_LIMITED" : "SERVER_ERROR"));
      }
    };
    xhr.send(formData);
  });
}

// ================= Building the page =================

// Creates an element. textContent means text from a PDF or the AI can never inject HTML.
function el(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined && text !== null) node.textContent = text;
  return node;
}

function byId(id) { return document.getElementById(id); }
function show(target) { (typeof target === "string" ? byId(target) : target).classList.remove("d-none"); }
function hide(target) { (typeof target === "string" ? byId(target) : target).classList.add("d-none"); }
function reducedMotion() { return window.matchMedia("(prefers-reduced-motion: reduce)").matches; }
function scrollSmooth(node, block) { node.scrollIntoView({ behavior: reducedMotion() ? "auto" : "smooth", block: block || "start" }); }
function debounce(fn, ms) { let t; return function () { const a = arguments; clearTimeout(t); t = setTimeout(function () { fn.apply(null, a); }, ms); }; }
function isTyping(e) {
  const t = e.target;
  return !!t && (t.isContentEditable || ["INPUT", "TEXTAREA", "SELECT"].includes(t.tagName));
}

// Small line icons (24x24). The strings below are written by us, never by users.
const ICONS = {
  check: '<polyline points="20 6 9 17 4 12"/>',
  alert: '<circle cx="12" cy="12" r="10"/><line x1="12" y1="8" x2="12" y2="12"/><line x1="12" y1="16" x2="12.01" y2="16"/>',
  plus: '<line x1="12" y1="5" x2="12" y2="19"/><line x1="5" y1="12" x2="19" y2="12"/>',
  upload: '<path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="17 8 12 3 7 8"/><line x1="12" y1="3" x2="12" y2="15"/>',
  download: '<path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="7 10 12 15 17 10"/><line x1="12" y1="15" x2="12" y2="3"/>',
  external: '<path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6"/><polyline points="15 3 21 3 21 9"/><line x1="10" y1="14" x2="21" y2="3"/>',
  trash: '<polyline points="3 6 5 6 21 6"/><path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6"/><path d="M10 11v6M14 11v6"/><path d="M9 6V4a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v2"/>',
  edit: '<path d="M12 20h9"/><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4z"/>',
  more: '<circle cx="12" cy="5" r="1"/><circle cx="12" cy="12" r="1"/><circle cx="12" cy="19" r="1"/>',
  send: '<line x1="22" y1="2" x2="11" y2="13"/><polygon points="22 2 15 22 11 13 2 9 22 2"/>',
  copy: '<rect x="9" y="9" width="13" height="13" rx="2"/><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/>',
  refresh: '<polyline points="23 4 23 10 17 10"/><path d="M20.5 15a9 9 0 1 1-2.1-9.4L23 10"/>',
  left: '<polyline points="15 18 9 12 15 6"/>',
  right: '<polyline points="9 18 15 12 9 6"/>',
  file: '<path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14 2 14 8 20 8"/>',
  book: '<path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20"/><path d="M6.5 2H20v20H6.5A2.5 2.5 0 0 1 4 19.5v-15A2.5 2.5 0 0 1 6.5 2z"/>',
  folder: '<path d="M22 19a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h5l2 3h9a2 2 0 0 1 2 2z"/>',
  chat: '<path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/>',
  cards: '<rect x="3" y="7" width="14" height="13" rx="2"/><path d="M7 7V5a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2h-2"/>',
  chart: '<line x1="18" y1="20" x2="18" y2="10"/><line x1="12" y1="20" x2="12" y2="4"/><line x1="6" y1="20" x2="6" y2="14"/>',
  help: '<circle cx="12" cy="12" r="10"/><path d="M9.1 9a3 3 0 0 1 5.8 1c0 2-3 3-3 3"/><line x1="12" y1="17" x2="12.01" y2="17"/>',
};
function icon(name) {
  const wrap = document.createElement("span");
  wrap.innerHTML = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">' + (ICONS[name] || "") + "</svg>";
  return wrap.firstChild;
}

// Alert inside <div id="alert-box"> (or another box). type: "danger", "success", ...
function showAlert(message, type, boxId) {
  const box = byId(boxId || "alert-box");
  if (!box) return;
  box.innerHTML = "";
  const alertDiv = el("div", "alert alert-" + (type || "danger"), message);
  alertDiv.setAttribute("role", "alert");
  box.appendChild(alertDiv);
  if (!boxId) scrollSmooth(box, "nearest");
}
function clearAlert(boxId) {
  const box = byId(boxId || "alert-box");
  if (box) box.innerHTML = "";
}

// Disables a button and shows a spinner while we wait. Call again with false to undo.
function setLoading(button, isLoading, loadingText) {
  if (isLoading) {
    // A disabled button loses keyboard focus (so Esc would stop closing a modal). Remember it, give it back later.
    button.dataset.hadFocus = document.activeElement === button ? "1" : "";
    button.dataset.label = button.innerHTML;
    button.disabled = true;
    button.innerHTML = '<span class="spinner-border spinner-border-sm me-2" aria-hidden="true"></span>' + loadingText;
  } else {
    button.disabled = false;
    if (button.dataset.label !== undefined) button.innerHTML = button.dataset.label;
    if (button.dataset.hadFocus === "1") button.focus();
  }
}

// Small message in the corner. type: "success" (default) or "danger".
function toast(message, type) {
  const stack = byId("toast-stack");
  if (!stack) return;
  const item = el("div", "toast-item toast-" + (type || "success"));
  item.setAttribute("role", type === "danger" ? "alert" : "status");
  item.appendChild(icon(type === "danger" ? "alert" : "check"));
  item.appendChild(el("span", "", message));
  const close = el("button", "toast-close", "\u00d7");
  close.type = "button";
  close.setAttribute("aria-label", "Dismiss message");
  item.appendChild(close);

  let timer;
  function remove() {
    clearTimeout(timer);
    item.classList.add("is-leaving");
    setTimeout(function () { item.remove(); }, 220);
  }
  close.addEventListener("click", remove);
  timer = setTimeout(remove, type === "danger" ? 7000 : 4000);
  stack.appendChild(item);
}

// Yes/No question in a modal. Returns a promise: true if the user confirmed.
function confirmDialog(options) {
  return new Promise(function (resolve) {
    const modalEl = byId("confirm-modal");
    modalEl.querySelector(".modal-title").textContent = options.title;
    modalEl.querySelector("[data-confirm-message]").textContent = options.message;
    const ok = modalEl.querySelector("[data-confirm-ok]");
    ok.textContent = options.confirmText || "Confirm";
    ok.className = "btn " + (options.danger ? "btn-danger" : "btn-primary");
    const modal = bootstrap.Modal.getOrCreateInstance(modalEl);

    let answer = false;
    function onOk() { answer = true; modal.hide(); }
    function onHidden() {
      ok.removeEventListener("click", onOk);
      modalEl.removeEventListener("hidden.bs.modal", onHidden);
      resolve(answer);
    }
    ok.addEventListener("click", onOk);
    modalEl.addEventListener("hidden.bs.modal", onHidden);
    modal.show();
  });
}

// Inline error under one form field.
function setFieldError(input, message) {
  const field = input.closest(".field") || input.parentElement;
  let msg = field.querySelector(".field-error");
  if (!msg) {
    msg = el("div", "field-error");
    msg.id = (input.id || "field") + "-error";
    field.appendChild(msg);
  }
  msg.textContent = message;
  input.classList.add("is-invalid");
  input.setAttribute("aria-invalid", "true");
  input.setAttribute("aria-describedby", msg.id);
}
function clearFieldErrors(form) {
  form.querySelectorAll(".field-error").forEach(function (n) { n.remove(); });
  form.querySelectorAll(".is-invalid").forEach(function (i) {
    i.classList.remove("is-invalid");
    i.removeAttribute("aria-invalid");
    i.removeAttribute("aria-describedby");
  });
}
function focusFirstInvalid(form) {
  const bad = form.querySelector(".is-invalid");
  if (bad) bad.focus();
}
// Wrong password / failed form: a quick sideways shake (transform only).
function shake(node) {
  node.classList.remove("shake");
  void node.offsetWidth; // restart the animation
  node.classList.add("shake");
}

// Number input with - and + buttons. Uses the input's own min and max.
function initStepper(input, minusBtn, plusBtn) {
  function change(step) {
    const min = Number(input.min), max = Number(input.max);
    const next = Math.min(max, Math.max(min, (parseInt(input.value, 10) || min) + step));
    input.value = next;
    input.dispatchEvent(new Event("input", { bubbles: true }));
  }
  minusBtn.addEventListener("click", function () { change(-1); });
  plusBtn.addEventListener("click", function () { change(1); });
}

// ================= Loading, empty and error states =================

// {icon, title, text, actionLabel, onAction, tone: "error"}
function stateBox(options) {
  const box = el("div", "state-box" + (options.tone ? " state-" + options.tone : ""));
  if (options.icon) {
    const circle = el("div", "state-icon");
    circle.appendChild(icon(options.icon));
    box.appendChild(circle);
  }
  if (options.title) box.appendChild(el("p", "state-title", options.title));
  if (options.text) box.appendChild(el("p", "state-text", options.text));
  if (options.actionLabel) {
    const button = el("button", "btn btn-primary btn-sm mt-3", options.actionLabel);
    button.type = "button";
    button.addEventListener("click", options.onAction);
    box.appendChild(button);
  }
  return box;
}
function errorState(message, retry) {
  return stateBox({ icon: "alert", tone: "error", title: "That did not work", text: message, actionLabel: retry ? "Try again" : null, onAction: retry });
}
// Grey shimmering placeholders: skeleton(3, "skeleton-row") returns 3 nodes.
function skeleton(count, className) {
  const nodes = [];
  for (let i = 0; i < count; i++) nodes.push(el("div", "skeleton " + (className || "skeleton-line")));
  return nodes;
}

// ================= Formatting (the server sends ISO 8601 UTC with a Z) =================

function formatBytes(n) {
  if (n < 1024) return n + " B";
  if (n < 1024 * 1024) return Math.round(n / 1024) + " KB";
  return (n / (1024 * 1024)).toFixed(1) + " MB";
}
function formatDateTime(iso) {
  const d = new Date(iso);
  return isNaN(d) ? "" : d.toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" });
}
function formatTime(iso) {
  const d = new Date(iso);
  return isNaN(d) ? "" : d.toLocaleTimeString(undefined, { timeStyle: "short" });
}
function relativeTime(iso) {
  const d = new Date(iso);
  if (!iso || isNaN(d)) return "";
  const seconds = Math.round((d.getTime() - Date.now()) / 1000);
  const units = [["year", 31536000], ["month", 2592000], ["day", 86400], ["hour", 3600], ["minute", 60]];
  const rtf = new Intl.RelativeTimeFormat(undefined, { numeric: "auto" });
  for (let i = 0; i < units.length; i++) {
    if (Math.abs(seconds) >= units[i][1]) return rtf.format(Math.round(seconds / units[i][1]), units[i][0]);
  }
  return "just now";
}
// <time> element: shows "3 days ago", the full date appears on hover.
function timeEl(iso) {
  const t = el("time", "", relativeTime(iso));
  t.setAttribute("datetime", iso);
  t.title = formatDateTime(iso);
  return t;
}
function capitalize(s) { return s ? s.charAt(0).toUpperCase() + s.slice(1) : ""; }
function pluralize(n, word) { return n + " " + word + (n === 1 ? "" : "s"); }

// The word "Course" is written once, in base.html. Read it here (for example "Lecture" if the team renames it).
const COURSE_LABEL = document.body.dataset.courseLabel || "Course";
const COURSES_LABEL = document.body.dataset.coursesLabel || "Courses";
