// course.js - the Course Workspace (/courses/<id>): upload materials, list them, open the Study Workspace, course performance.
// Uses api.js and performance.js (Perf).

(function () {
  const courseId = Number(window.location.pathname.split("/").filter(Boolean).pop());
  const ALLOWED = [".pdf", ".docx", ".pptx", ".txt"];
  const MAX_FILE_SIZE = 16 * 1024 * 1024; // same limit as the backend (the server is the real judge)

  const docList = byId("doc-list");
  const perfBox = byId("course-perf");
  const zone = byId("drop-zone");
  const fileInput = byId("file-input");
  const queueBox = byId("upload-queue");
  let documents = [];

  // ---------- Course header ----------
  async function loadCourse() {
    const data = await apiFetch("/api/courses/" + courseId);
    if (!data.success) {
      document.querySelector("main").replaceChildren(stateBox({
        icon: "folder", tone: "error",
        title: data.error_code === "NOT_FOUND" ? COURSE_LABEL + " not found" : "Could not open this " + COURSE_LABEL.toLowerCase(),
        text: data.error_code === "NOT_FOUND" ? "It may have been deleted, or it belongs to another account." : errorMessage(data),
        actionLabel: "Back to " + COURSES_LABEL.toLowerCase(),
        onAction: function () { window.location.href = "/dashboard"; },
      }));
      return false;
    }
    const c = data.course;
    document.title = c.name + " | Lecture AI";
    byId("crumb-name").textContent = c.name;
    byId("course-title").textContent = c.name;
    const chips = byId("course-chips");
    if (c.course_code) chips.appendChild(el("span", "chip", c.course_code));
    if (c.semester) chips.appendChild(el("span", "chip", c.semester));
    if (c.section) chips.appendChild(el("span", "chip", "Section " + c.section));
    if (c.description) { const d = byId("course-desc"); d.textContent = c.description; show(d); }
    return true;
  }

  // ---------- Materials list ----------
  function actionLink(text, iconName, href, className) {
    const a = el("a", "btn btn-sm " + className);
    a.href = href;
    a.appendChild(icon(iconName));
    a.appendChild(document.createTextNode(" " + text));
    return a;
  }

  function docRow(doc) {
    const row = el("div", "file-row");
    row.appendChild(el("div", "file-type", doc.file_type.toUpperCase()));

    const main = el("div", "file-main");
    main.appendChild(el("div", "file-name", doc.filename));
    const meta = el("div", "file-meta");
    meta.appendChild(el("span", "", formatBytes(doc.size_bytes)));
    meta.appendChild(el("span", "", pluralize(doc.unit_count, doc.unit_kind)));
    const added = el("span", "", "Added ");
    added.appendChild(timeEl(doc.uploaded_at));
    meta.appendChild(added);
    if (doc.has_summary) meta.appendChild(el("span", "chip", "Summary ready"));
    main.appendChild(meta);
    row.appendChild(main);

    const actions = el("div", "file-actions");
    actions.appendChild(actionLink("Study", "book", "/study/" + doc.document_id, "btn-primary"));
    if (doc.file_type === "pdf") {            // only PDFs may open in the browser (D8); everything else downloads
      const open = actionLink("Open", "external", "/api/documents/" + doc.document_id + "/file", "btn-outline-secondary");
      open.target = "_blank";
      open.rel = "noopener";
      actions.appendChild(open);
    }
    actions.appendChild(actionLink("Download", "download", "/api/documents/" + doc.document_id + "/file?download=1", "btn-outline-secondary"));

    const remove = el("button", "btn btn-sm btn-outline-secondary");
    remove.type = "button";
    remove.setAttribute("aria-label", "Delete " + doc.filename);
    remove.title = "Delete";
    remove.appendChild(icon("trash"));
    remove.addEventListener("click", function () { deleteDocument(doc, row); });
    actions.appendChild(remove);
    row.appendChild(actions);
    return row;
  }

  function renderDocuments(data) {
    docList.setAttribute("aria-busy", "false");
    docList.replaceChildren();
    if (!data.success) {
      docList.appendChild(errorState(errorMessage(data, "Could not load the materials."), loadAll));
      byId("materials-count").textContent = "";
      return;
    }
    documents = data.documents;
    byId("materials-count").textContent = documents.length ? pluralize(documents.length, "file") : "";
    if (documents.length === 0) {
      docList.appendChild(stateBox({ icon: "file", title: "No materials yet", text: "Drop a lecture PDF, DOCX, PPTX or TXT file above to get started." }));
      return;
    }
    documents.forEach(function (d) { docList.appendChild(docRow(d)); });
  }

  function renderPerformance(docsData, perfData) {
    perfBox.setAttribute("aria-busy", "false");
    if (!perfData.success) { perfBox.replaceChildren(errorState(errorMessage(perfData, "Could not load the performance."), loadAll)); return; }
    Perf.renderCoursePerformance(perfBox, perfData, docsData.success ? docsData.documents : []);
  }

  // Loads the list and the performance together (the table needs both).
  async function loadAll() {
    docList.setAttribute("aria-busy", "true");
    perfBox.setAttribute("aria-busy", "true");
    if (documents.length === 0) {
      docList.replaceChildren.apply(docList, skeleton(2, "skeleton-row"));
      perfBox.replaceChildren.apply(perfBox, skeleton(2, "skeleton-row"));
    }
    const results = await Promise.all([
      apiFetch("/api/documents?course_id=" + courseId),
      apiFetch("/api/performance/courses/" + courseId),
    ]);
    renderDocuments(results[0]);
    renderPerformance(results[0], results[1]);
  }

  async function deleteDocument(doc, row) {
    const ok = await confirmDialog({
      title: "Delete this document?",
      message: "\u201c" + doc.filename + "\u201d will be deleted for good, with its summary, quizzes, flashcards and chat. This cannot be undone.",
      confirmText: "Delete document",
      danger: true,
    });
    if (!ok) return;
    const data = await deleteRequest("/api/documents/" + doc.document_id);
    if (!data.success) { showAlert(errorMessage(data, "Could not delete the document.")); return; }
    row.classList.add("is-removing");
    toast("Document deleted.");
    setTimeout(loadAll, reducedMotion() ? 0 : 200);
  }

  // ---------- Upload: drag and drop, one file at a time ----------
  const pending = [];
  let running = false;

  // Quick checks so the student does not wait for a long upload that will fail (the server checks again).
  function checkFile(file) {
    const name = file.name.toLowerCase();
    const ext = name.slice(name.lastIndexOf("."));
    if (ext === ".doc" || ext === ".ppt") return "Old " + ext + " files are not supported. Save it as " + ext + "x and try again.";
    if (ALLOWED.indexOf(ext) < 0) return "Use a PDF, DOCX, PPTX or TXT file.";
    if (file.size === 0) return "This file is empty.";
    if (file.size > MAX_FILE_SIZE) return "This file is larger than 16 MB.";
    return null;
  }

  function queueItem(file) {
    const li = el("li", "upload-item");
    const name = el("span", "name", file.name + " (" + formatBytes(file.size) + ")");
    const status = el("span", "status", "Waiting\u2026");
    const bar = el("div", "upload-bar");
    const fill = el("div", "upload-fill");
    bar.appendChild(fill);
    li.appendChild(name);
    li.appendChild(status);
    li.appendChild(bar);
    queueBox.appendChild(li);
    return { li: li, status: status, fill: fill, bar: bar };
  }

  function failItem(item, message) {
    item.li.classList.add("is-error");
    item.status.textContent = message;
    item.bar.remove();
    const dismiss = el("button", "btn btn-ghost btn-sm", "Dismiss");
    dismiss.type = "button";
    dismiss.addEventListener("click", function () { item.li.remove(); });
    item.li.appendChild(dismiss);
  }

  async function uploadOne(job) {
    const item = job.item;
    item.status.textContent = "Uploading 0%";
    const formData = new FormData();
    formData.append("file", job.file);          // field names must be "file" and "course_id" (B7)
    formData.append("course_id", String(courseId));

    const data = await uploadFile("/api/documents/upload", formData, function (p) {
      item.fill.style.setProperty("--p", p);
      if (p >= 1) { item.status.textContent = "Reading the file\u2026"; item.fill.classList.add("is-busy"); }
      else item.status.textContent = "Uploading " + Math.round(p * 100) + "%";
    });

    if (data.success) {
      item.fill.classList.remove("is-busy");
      item.fill.style.setProperty("--p", 1);
      item.li.classList.add("is-done");
      item.status.textContent = "Added";
      loadAll();
      setTimeout(function () { item.li.remove(); }, 3500);
    } else {
      failItem(item, errorMessage(data, "Upload failed."));
    }
  }

  async function runQueue() {
    if (running) return;
    running = true;
    while (pending.length) await uploadOne(pending.shift());
    running = false;
  }

  function addFiles(fileList) {
    Array.from(fileList).forEach(function (file) {
      const item = queueItem(file);
      const problem = checkFile(file);
      if (problem) failItem(item, problem);
      else pending.push({ file: file, item: item });
    });
    runQueue();
  }

  zone.addEventListener("click", function () { fileInput.click(); });
  zone.addEventListener("keydown", function (e) { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); fileInput.click(); } });
  ["dragenter", "dragover"].forEach(function (name) {
    zone.addEventListener(name, function (e) { e.preventDefault(); zone.classList.add("is-dragover"); });
  });
  ["dragleave", "drop"].forEach(function (name) {
    zone.addEventListener(name, function (e) { e.preventDefault(); zone.classList.remove("is-dragover"); });
  });
  zone.addEventListener("drop", function (e) { addFiles(e.dataTransfer.files); });
  fileInput.addEventListener("change", function () { addFiles(fileInput.files); fileInput.value = ""; });
  // A file dropped beside the zone should not make the browser open it and leave the page.
  window.addEventListener("dragover", function (e) { e.preventDefault(); });
  window.addEventListener("drop", function (e) { e.preventDefault(); });

  // ---------- Start ----------
  loadCourse().then(function (found) { if (found) loadAll(); });
})();
