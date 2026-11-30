// performance.js - shows performance numbers on the dashboard, the course page and the study History tab.
// RULE (E4): never calculate performance here. We only display what the API sends. null means "No attempts yet".

window.Perf = (function () {
  const EMPTY = "No attempts yet";

  function percentText(value) { return value === null || value === undefined ? EMPTY : value + "%"; }

  // Counts a number up from 0 once (about 0.4 s). Skipped when the user prefers reduced motion.
  function countUp(node, value, suffix) {
    const end = String(value) + (suffix || "");
    if (reducedMotion() || typeof value !== "number") { node.textContent = end; return; }
    const decimals = String(value).indexOf(".") >= 0 ? 1 : 0;
    const start = performance.now(), duration = 400;
    node.textContent = "0" + (suffix || "");
    function frame(now) {
      const t = Math.min((now - start) / duration, 1);
      node.textContent = (t < 1 ? (value * (1 - Math.pow(1 - t, 3))).toFixed(decimals) + (suffix || "") : end);
      if (t < 1) requestAnimationFrame(frame);
    }
    requestAnimationFrame(frame);
  }

  // A number tile. value null -> "No attempts yet".
  function statTile(label, value, suffix) {
    const tile = el("div", "stat-tile");
    tile.appendChild(el("span", "stat-label", label));
    const number = el("span", "stat-number");
    if (value === null || value === undefined) {
      number.classList.add("is-empty");
      number.textContent = EMPTY;
    } else {
      countUp(number, value, suffix);
    }
    tile.appendChild(number);
    return tile;
  }

  // One horizontal bar. percent is the number from the API (or null). The bar only draws it.
  function barRow(name, href, percent, caption) {
    const row = el("div", "bar-row");
    const head = el("div", "bar-head");
    if (href) { const a = el("a", "", name); a.href = href; head.appendChild(a); } else head.appendChild(el("span", "", name));
    head.appendChild(el("span", percent === null ? "pct-empty" : "pct", percentText(percent)));
    row.appendChild(head);

    const track = el("div", "bar-track");
    track.setAttribute("role", "img");
    track.setAttribute("aria-label", percent === null ? EMPTY : percent + " percent");
    const fill = el("div", "bar-fill");
    if (percent !== null) fill.style.setProperty("--p", percent / 100);
    track.appendChild(fill);
    row.appendChild(track);
    if (caption) row.appendChild(el("div", "bar-caption", caption));
    return row;
  }

  // Bars grow from 0 after the first paint (transform only).
  function animateIn(container) {
    requestAnimationFrame(function () { requestAnimationFrame(function () { container.classList.add("is-in"); }); });
  }

  function attemptsTable(attempts, options) {
    const opts = options || {};
    if (!attempts || attempts.length === 0) return el("p", "empty-state", "No quizzes taken yet. Open a document, go to the Quiz tab and generate one.");

    const wrap = el("div", "table-responsive");
    const table = el("table", "table table-hover align-middle mb-0");
    const headRow = el("tr");
    const columns = [];
    if (!opts.hideDocument) columns.push("Document");
    if (opts.showCourse) columns.push(COURSE_LABEL);
    columns.push("Level", "Score", "Result", "Taken");
    columns.forEach(function (title) { headRow.appendChild(el("th", "", title)); });
    table.appendChild(el("thead")).appendChild(headRow);

    const body = el("tbody");
    attempts.forEach(function (a) {
      const row = el("tr");
      if (!opts.hideDocument) {
        const cell = el("td");
        const link = el("a", "", a.filename);
        link.href = "/study/" + a.document_id;
        cell.appendChild(link);
        row.appendChild(cell);
      }
      if (opts.showCourse) {
        const cell = el("td");
        const link = el("a", "", a.course_name);
        link.href = "/courses/" + a.course_id;
        cell.appendChild(link);
        row.appendChild(cell);
      }
      row.appendChild(el("td", "", capitalize(a.difficulty)));
      row.appendChild(el("td", "fw-semibold", a.score + " / " + a.total));
      row.appendChild(el("td", "pct", percentText(a.percent)));
      const when = el("td", "text-muted");
      when.appendChild(timeEl(a.taken_at));
      row.appendChild(when);
      body.appendChild(row);
    });
    table.appendChild(body);
    wrap.appendChild(table);
    return wrap;
  }

  // ---------- Dashboard: Overall Performance ----------
  function renderOverview(box, data) {
    box.replaceChildren();
    const overall = data.overall;

    const tiles = el("div", "stat-grid");
    tiles.appendChild(statTile("Overall average", overall.average_percent, "%"));
    tiles.appendChild(statTile("Quizzes completed", overall.quizzes_completed));
    tiles.appendChild(statTile(COURSES_LABEL + " with quiz data", overall.courses_with_data, " of " + overall.courses_total));
    box.appendChild(tiles);

    if (overall.courses_with_data === 0 && data.recent_attempts.length === 0) {
      box.appendChild(stateBox({ icon: "chart", title: "No quiz results yet", text: "Open a document, generate a quiz and submit your answers. Your scores will show up here." }));
      return;
    }

    // best and weakest only appear when the API sends them (it needs 2+ courses with different averages)
    if (data.best_course || data.weakest_course) {
      const awards = el("div", "awards");
      if (data.best_course) awards.appendChild(el("span", "chip chip-good", "Best " + COURSE_LABEL.toLowerCase() + ": " + data.best_course.name + " (" + percentText(data.best_course.average_percent) + ")"));
      if (data.weakest_course) awards.appendChild(el("span", "chip chip-bad", "Weakest " + COURSE_LABEL.toLowerCase() + ": " + data.weakest_course.name + " (" + percentText(data.weakest_course.average_percent) + ")"));
      box.appendChild(awards);
    }

    const bars = el("section", "panel");
    bars.appendChild(el("h3", "h5 mb-3", "By " + COURSE_LABEL.toLowerCase()));
    const list = el("div", "bar-list");
    data.courses.forEach(function (c) {
      const caption = c.quizzes_completed + (c.quizzes_completed === 1 ? " quiz" : " quizzes") + ", " + c.documents_attempted + " of " + pluralize(c.documents_total, "document") + " attempted";
      list.appendChild(barRow(c.name, "/courses/" + c.course_id, c.average_percent, caption));
    });
    bars.appendChild(list);
    box.appendChild(bars);
    animateIn(bars);

    const recent = el("section", "panel");
    recent.appendChild(el("h3", "h5 mb-3", "Recent quizzes"));
    recent.appendChild(attemptsTable(data.recent_attempts, { showCourse: true }));
    box.appendChild(recent);
  }

  // ---------- Course Workspace: performance panel ----------
  // documents = the course's document list, so documents with no attempts still show "No attempts yet".
  function renderCoursePerformance(box, perf, documents) {
    box.replaceChildren();
    const tiles = el("div", "stat-grid");
    tiles.appendChild(statTile("Course average", perf.average_percent, "%"));
    tiles.appendChild(statTile("Quizzes completed", perf.quizzes_completed));
    box.appendChild(tiles);

    const byDoc = {};
    perf.documents.forEach(function (d) { byDoc[d.document_id] = d; });
    const rows = documents.map(function (doc) {
      return byDoc[doc.document_id] || { document_id: doc.document_id, filename: doc.filename, average_percent: null, best_percent: null, latest_percent: null, attempts: 0 };
    });

    if (rows.length > 0) {
      const wrap = el("div", "table-responsive mb-4");
      const table = el("table", "table table-hover align-middle mb-0");
      const headRow = el("tr");
      ["Document", "Average", "Best", "Latest", "Attempts"].forEach(function (t) { headRow.appendChild(el("th", "", t)); });
      table.appendChild(el("thead")).appendChild(headRow);
      const body = el("tbody");
      rows.forEach(function (d) {
        const row = el("tr");
        const nameCell = el("td");
        const link = el("a", "", d.filename);
        link.href = "/study/" + d.document_id;
        nameCell.appendChild(link);
        row.appendChild(nameCell);
        if (d.average_percent === null) {
          const empty = el("td", "pct-empty", EMPTY);
          empty.colSpan = 3;
          row.appendChild(empty);
        } else {
          row.appendChild(el("td", "pct", percentText(d.average_percent)));
          row.appendChild(el("td", "", percentText(d.best_percent)));
          row.appendChild(el("td", "", percentText(d.latest_percent)));
        }
        row.appendChild(el("td", "", String(d.attempts)));
        body.appendChild(row);
      });
      table.appendChild(body);
      wrap.appendChild(table);
      box.appendChild(wrap);
    }

    box.appendChild(el("h3", "h6 mb-2", "Attempt history"));
    box.appendChild(attemptsTable(perf.attempts, {}));
  }

  // ---------- Study Workspace: History tab ----------
  function renderDocumentHistory(box, data) {
    box.replaceChildren();
    const tiles = el("div", "stat-grid");
    tiles.appendChild(statTile("Average", data.average_percent, "%"));
    tiles.appendChild(statTile("Best", data.best_percent, "%"));
    tiles.appendChild(statTile("Latest", data.latest_percent, "%"));
    tiles.appendChild(statTile("Attempts", data.attempts_count));
    box.appendChild(tiles);
    box.appendChild(attemptsTable(data.attempts, { hideDocument: true }));
  }

  return { percentText: percentText, renderOverview: renderOverview, renderCoursePerformance: renderCoursePerformance, renderDocumentHistory: renderDocumentHistory };
})();
