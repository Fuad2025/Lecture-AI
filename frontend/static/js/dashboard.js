// dashboard.js - the Global Workspace (/dashboard): course grid/list, search, create/edit/delete, overall performance.
// Uses api.js (apiFetch, el, toast, confirmDialog, ...) and performance.js (Perf).

(function () {
  const area = byId("course-area");
  const overviewArea = byId("overview-area");
  const search = byId("course-search");
  const label = COURSE_LABEL.toLowerCase();
  const VIEW_KEY = "lecture-ai-view";

  let courses = [];
  let query = "";
  let view = readView();

  // ---------- Grid / list preference (remembered in localStorage) ----------
  function readView() { try { return localStorage.getItem(VIEW_KEY) === "list" ? "list" : "grid"; } catch (e) { return "grid"; } }
  function saveView(v) { try { localStorage.setItem(VIEW_KEY, v); } catch (e) { /* ignore */ } }

  function applyViewButtons() {
    document.querySelectorAll("[data-view]").forEach(function (b) {
      b.setAttribute("aria-pressed", String(b.dataset.view === view));
    });
  }

  // ---------- Course cards ----------
  function statBlock(name, value, isEmpty) {
    const block = el("div");
    block.appendChild(el("span", "stat-label", name));
    block.appendChild(el("span", "stat-value" + (isEmpty ? " is-empty" : ""), value));
    return block;
  }

  function menuItem(text, iconName, onClick, danger) {
    const li = el("li");
    const button = el("button", "dropdown-item" + (danger ? " item-danger" : ""));
    button.type = "button";
    button.appendChild(icon(iconName));
    button.appendChild(el("span", "", text));
    button.addEventListener("click", onClick);
    li.appendChild(button);
    return li;
  }

  function courseMenu(c) {
    const wrap = el("div", "dropdown course-menu");
    const button = el("button", "icon-btn");
    button.type = "button";
    button.setAttribute("data-bs-toggle", "dropdown");
    button.setAttribute("aria-expanded", "false");
    button.setAttribute("aria-label", "Options for " + c.name);
    button.appendChild(icon("more"));
    const menu = el("ul", "dropdown-menu dropdown-menu-end");
    menu.appendChild(menuItem("Edit", "edit", function () { openCourseModal(c); }));
    menu.appendChild(menuItem("Delete", "trash", function () { deleteCourse(c); }, true));
    wrap.appendChild(button);
    wrap.appendChild(menu);
    return wrap;
  }

  function courseCard(c) {
    const card = el("article", "course-card");
    const info = el("div", "course-info");

    const title = el("h3", "course-name");
    const link = el("a", "stretched-link", c.name);
    link.href = "/courses/" + c.course_id;
    title.appendChild(link);
    info.appendChild(title);

    const chips = el("div", "chips");
    if (c.course_code) chips.appendChild(el("span", "chip", c.course_code));
    if (c.semester) chips.appendChild(el("span", "chip", c.semester));
    if (c.section) chips.appendChild(el("span", "chip", "Section " + c.section));
    if (chips.children.length) info.appendChild(chips);
    if (c.description) info.appendChild(el("p", "course-desc", c.description));
    card.appendChild(info);

    const stats = el("div", "course-stats");
    stats.appendChild(statBlock("Documents", String(c.document_count)));
    const noScore = c.average_percent === null || c.average_percent === undefined;
    stats.appendChild(statBlock("Average", Perf.percentText(c.average_percent), noScore));
    stats.appendChild(statBlock("Last activity", c.last_activity_at ? relativeTime(c.last_activity_at) : "No activity yet", !c.last_activity_at));
    card.appendChild(stats);

    card.appendChild(courseMenu(c));
    return card;
  }

  function matches(c) {
    if (!query) return true;
    return [c.name, c.course_code, c.semester, c.section].some(function (v) { return v && v.toLowerCase().indexOf(query) >= 0; });
  }

  // animate = true on load and after changes; false while typing in the search box
  function renderCourses(animate) {
    area.setAttribute("aria-busy", "false");
    area.className = "view-" + view + (animate ? " is-entering" : "");
    area.replaceChildren();
    const count = byId("course-count");

    if (courses.length === 0) {
      count.textContent = "";
      area.className = "";
      const welcome = byId("welcome-template").content.cloneNode(true);
      welcome.querySelector("[data-welcome-create]").addEventListener("click", function () { openCourseModal(null); });
      area.appendChild(welcome);
      return;
    }

    const shown = courses.filter(matches);
    count.textContent = shown.length === courses.length ? pluralize(courses.length, label) : shown.length + " of " + courses.length;

    if (shown.length === 0) {
      area.className = "";
      area.appendChild(stateBox({
        icon: "help", title: "No " + label + " matches \u201c" + search.value.trim() + "\u201d",
        text: "Check the spelling, or search by code, semester or section.",
        actionLabel: "Clear search",
        onAction: function () { search.value = ""; query = ""; renderCourses(false); search.focus(); },
      }));
      return;
    }
    shown.forEach(function (c) { area.appendChild(courseCard(c)); });
  }

  async function loadCourses(animate) {
    area.className = "view-grid";
    area.setAttribute("aria-busy", "true");
    area.replaceChildren.apply(area, skeleton(3, "skeleton-card"));
    const data = await apiFetch("/api/courses");
    if (!data.success) {
      area.className = "";
      area.replaceChildren(errorState(errorMessage(data, "Could not load your " + label + "s."), function () { loadCourses(true); }));
      return;
    }
    courses = data.courses;
    renderCourses(animate !== false);
  }

  async function loadOverview() {
    overviewArea.setAttribute("aria-busy", "true");
    overviewArea.replaceChildren.apply(overviewArea, skeleton(2, "skeleton-row"));
    const data = await apiFetch("/api/performance/overview");
    overviewArea.setAttribute("aria-busy", "false");
    if (!data.success) {
      overviewArea.replaceChildren(errorState(errorMessage(data, "Could not load your performance."), loadOverview));
      return;
    }
    Perf.renderOverview(overviewArea, data);
  }

  // ---------- Create / edit modal ----------
  const modalEl = byId("course-modal");
  const modal = bootstrap.Modal.getOrCreateInstance(modalEl);
  const form = byId("course-form");
  const fields = { name: byId("cf-name"), code: byId("cf-code"), semester: byId("cf-semester"), section: byId("cf-section"), description: byId("cf-description") };
  let editing = null; // the course being edited, or null when creating

  function updateDescriptionCount() { byId("cf-description-count").textContent = fields.description.value.length + " / 500"; }

  function openCourseModal(course) {
    editing = course;
    form.reset();
    clearFieldErrors(form);
    clearAlert("course-alert");
    byId("course-modal-title").textContent = course ? "Edit " + label : "New " + label;
    byId("course-save").textContent = course ? "Save changes" : "Create " + label;
    if (course) {
      fields.name.value = course.name;
      fields.code.value = course.course_code || "";
      fields.semester.value = course.semester || "";
      fields.section.value = course.section || "";
      fields.description.value = course.description || "";
    }
    updateDescriptionCount();
    modal.show();
  }

  async function saveCourse(event) {
    event.preventDefault();
    clearFieldErrors(form);
    clearAlert("course-alert");
    const name = fields.name.value.trim();
    if (!name) {
      setFieldError(fields.name, "Give your " + label + " a name.");
      fields.name.focus();
      shake(modalEl.querySelector(".modal-content"));
      return;
    }

    const body = { name: name };
    const optional = { course_code: fields.code, semester: fields.semester, section: fields.section, description: fields.description };
    Object.keys(optional).forEach(function (key) {
      const value = optional[key].value.trim();
      if (value || editing) body[key] = value; // when editing, an empty box clears the field
    });

    const button = byId("course-save");
    setLoading(button, true, "Saving\u2026");
    const data = editing ? await patchJson("/api/courses/" + editing.course_id, body) : await postJson("/api/courses", body);
    setLoading(button, false);

    if (!data.success) { showAlert(errorMessage(data, "Could not save the " + label + "."), "danger", "course-alert"); return; }
    modal.hide();
    toast(editing ? "Changes saved." : COURSE_LABEL + " created.");
    loadCourses(true);
    loadOverview();
  }

  async function deleteCourse(c) {
    const ok = await confirmDialog({
      title: "Delete this " + label + "?",
      message: "\u201c" + c.name + "\u201d and its " + pluralize(c.document_count, "document") + " will be deleted for good, together with their quizzes, flashcards and chats. This cannot be undone.",
      confirmText: "Delete " + label,
      danger: true,
    });
    if (!ok) return;
    const data = await deleteRequest("/api/courses/" + c.course_id);
    if (!data.success) { showAlert(errorMessage(data, "Could not delete the " + label + ".")); return; }
    toast(COURSE_LABEL + " deleted.");
    loadCourses(true);
    loadOverview();
  }

  // ---------- Start ----------
  byId("new-course-btn").addEventListener("click", function () { openCourseModal(null); });
  form.addEventListener("submit", saveCourse);
  fields.description.addEventListener("input", updateDescriptionCount);
  modalEl.addEventListener("shown.bs.modal", function () { fields.name.focus(); });

  search.addEventListener("input", debounce(function () { query = search.value.trim().toLowerCase(); renderCourses(false); }, 120));
  search.addEventListener("keydown", function (e) {
    if (e.key === "Escape" && search.value) { search.value = ""; query = ""; renderCourses(false); }
  });

  document.querySelectorAll("[data-view]").forEach(function (b) {
    b.addEventListener("click", function () {
      view = b.dataset.view;
      saveView(view);
      applyViewButtons();
      if (courses.length) renderCourses(false);
    });
  });

  // Keyboard shortcuts: "/" jumps to search, "N" opens the new course form.
  document.addEventListener("keydown", function (e) {
    if (e.ctrlKey || e.metaKey || e.altKey || isTyping(e) || document.body.classList.contains("modal-open")) return;
    if (e.key === "/") { e.preventDefault(); search.focus(); }
    else if (e.key === "n" || e.key === "N") { e.preventDefault(); openCourseModal(null); }
  });

  applyViewButtons();
  if (window.userReady) {
    window.userReady.then(function (user) {
      if (user) byId("greeting").textContent = "Welcome back, " + (user.display_name || user.email.split("@")[0]);
    });
  }
  loadCourses(true);
  loadOverview();
})();
