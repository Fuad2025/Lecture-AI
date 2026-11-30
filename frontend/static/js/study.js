// study.js - the Study Workspace (/study/<id>): tabs, summary, quiz and history.
// Flashcards and chat live in flashcards.js and chat.js. Uses api.js and performance.js (Perf).

(function () {
  const documentId = Number(window.location.pathname.split("/").filter(Boolean).pop());
  let doc = null;                 // the document object, filled by loadDocument()
  let activeTab = "summary";
  const started = {};             // tabs whose content was already loaded
  let historyStale = true;        // set to true after a quiz is submitted

  // ================= Tabs (keyboard: arrows, Home, End) =================
  const tabs = Array.prototype.slice.call(document.querySelectorAll(".study-tab"));
  tabs.forEach(function (t) { t.insertBefore(icon(t.dataset.icon), t.firstChild); });

  function selectTab(name, moveFocus) {
    activeTab = name;
    tabs.forEach(function (t) {
      const on = t.dataset.tab === name;
      t.setAttribute("aria-selected", String(on));
      t.tabIndex = on ? 0 : -1;
      byId("panel-" + t.dataset.tab).hidden = !on;
      if (on && moveFocus) t.focus();
    });
    history.replaceState(null, "", name === "summary" ? window.location.pathname : "#" + name);
    if (doc) startTab(name);
  }

  // Each tab loads its content the first time it is opened.
  function startTab(name) {
    if (name === "history") { if (historyStale) loadHistory(); return; }
    if (started[name]) return;
    started[name] = true;
    if (name === "flashcards") StudyFlashcards.init(doc);
    if (name === "chat") StudyChat.init(doc);
  }

  tabs.forEach(function (t) { t.addEventListener("click", function () { selectTab(t.dataset.tab, false); }); });
  byId("study-tabs").addEventListener("keydown", function (e) {
    const i = tabs.indexOf(document.activeElement);
    if (i < 0) return;
    let next = -1;
    if (e.key === "ArrowRight") next = (i + 1) % tabs.length;
    else if (e.key === "ArrowLeft") next = (i - 1 + tabs.length) % tabs.length;
    else if (e.key === "Home") next = 0;
    else if (e.key === "End") next = tabs.length - 1;
    if (next >= 0) { e.preventDefault(); selectTab(tabs[next].dataset.tab, true); }
  });

  // ================= Document header =================
  async function loadDocument() {
    const data = await apiFetch("/api/documents/" + documentId);
    if (!data.success) {
      document.querySelector(".study-wrap").replaceChildren(stateBox({
        icon: "file", tone: "error",
        title: data.error_code === "NOT_FOUND" ? "Document not found" : "Could not open this document",
        text: data.error_code === "NOT_FOUND" ? "It may have been deleted, or it belongs to another account." : errorMessage(data),
        actionLabel: "Back to " + COURSES_LABEL.toLowerCase(),
        onAction: function () { window.location.href = "/dashboard"; },
      }));
      return;
    }
    doc = data.document || data;        // B7: GET one returns the document plus course_name and summary
    document.title = doc.filename + " | Lecture AI";
    byId("doc-title").textContent = doc.filename;
    byId("crumb-doc").textContent = doc.filename;
    const crumb = byId("crumb-course");
    crumb.textContent = doc.course_name || COURSE_LABEL;
    crumb.href = "/courses/" + doc.course_id;

    const meta = byId("doc-meta");
    meta.appendChild(el("span", "chip", doc.file_type.toUpperCase()));
    meta.appendChild(el("span", "chip", pluralize(doc.unit_count, doc.unit_kind)));
    meta.appendChild(el("span", "chip", formatBytes(doc.size_bytes)));

    if (doc.summary) showSummary(doc.summary);
    startTab(activeTab);
  }

  // ================= Summary =================
  const LOADING_MESSAGES = ["Reading your document\u2026", "Finding the main ideas\u2026", "Writing the summary\u2026", "Still working. Long documents take a little longer\u2026"];
  let rotator = null;

  function showSummary(text) {
    byId("summary-text").textContent = text;
    hide("summary-empty");
    hide("summary-loading");
    show("summary-content");
  }

  async function handleSummary() {
    clearAlert();
    hide("summary-empty");
    byId("summary-skeleton").replaceChildren.apply(byId("summary-skeleton"), skeleton(6));
    show("summary-loading");
    let i = 0;
    byId("summary-loading-text").textContent = LOADING_MESSAGES[0];
    rotator = setInterval(function () {
      i = Math.min(i + 1, LOADING_MESSAGES.length - 1);
      byId("summary-loading-text").textContent = LOADING_MESSAGES[i];
    }, 6000);

    const data = await postJson("/api/summaries/generate", { document_id: documentId });
    clearInterval(rotator);
    if (data.success) {
      showSummary(data.summary);
    } else {
      hide("summary-loading");
      show("summary-empty");
      showAlert(errorMessage(data, "Could not generate the summary."));
    }
  }

  async function handleCopySummary() {
    try {
      await navigator.clipboard.writeText(byId("summary-text").textContent);
      toast("Summary copied.");
    } catch (err) {
      toast("Could not copy. Select the text and copy it by hand.", "danger");
    }
  }

  // ================= Quiz =================
  let quizId = null;
  let questions = [];

  function showQuizStage(stage) {
    ["setup", "run", "results"].forEach(function (s) { (s === stage ? show : hide)("quiz-" + s); });
  }

  function dot(number, onClick) {
    const b = el("button", "dot", String(number));
    b.type = "button";
    b.setAttribute("aria-label", "Go to question " + number);
    b.addEventListener("click", onClick);
    return b;
  }

  function updateProgress() {
    const total = questions.length;
    let answered = 0;
    const dots = byId("quiz-dots").children;
    questions.forEach(function (q, i) {
      const done = !!document.querySelector('input[name="question-' + i + '"]:checked');
      if (done) answered++;
      dots[i].classList.toggle("is-answered", done);
    });
    byId("quiz-progress-text").textContent = answered + " of " + total + " answered";
    byId("quiz-fill").style.setProperty("--p", total ? answered / total : 0); // just the bar width, not a score
  }

  // Draws the questions as radio buttons (also used by "Retake this quiz").
  function renderQuiz() {
    const box = byId("quiz-questions");
    box.replaceChildren();
    byId("quiz-dots").replaceChildren();

    questions.forEach(function (q, i) {
      const block = el("div", "question-block");
      block.id = "q-" + i;
      block.setAttribute("role", "radiogroup");
      block.setAttribute("aria-labelledby", "q-title-" + i);
      const title = el("p", "question-title", (i + 1) + ". " + q.question);
      title.id = "q-title-" + i;
      block.appendChild(title);

      q.options.forEach(function (optionText) {
        const label = el("label", "option");
        const radio = el("input", "form-check-input");
        radio.type = "radio";
        radio.name = "question-" + i;
        radio.value = optionText;                // the backend wants the option TEXT
        radio.addEventListener("change", function () {
          block.querySelectorAll(".option").forEach(function (o) { o.classList.toggle("is-selected", o === label); });
          updateProgress();
        });
        label.appendChild(radio);
        label.appendChild(el("span", "", optionText));
        block.appendChild(label);
      });
      box.appendChild(block);
      byId("quiz-dots").appendChild(dot(i + 1, function () { scrollSmooth(block, "center"); }));
    });

    updateProgress();
    showQuizStage("run");
    scrollSmooth(byId("panel-quiz"), "start");
  }

  async function handleGenerateQuiz(event) {
    event.preventDefault();
    clearAlert();
    const count = parseInt(byId("num-questions").value, 10);
    const difficulty = document.querySelector('input[name="difficulty"]:checked').value;
    if (!(count >= 1 && count <= 20)) { showAlert("Choose between 1 and 20 questions."); return; }

    const button = byId("quiz-btn");
    setLoading(button, true, "Writing your quiz\u2026");
    const data = await postJson("/api/quizzes/generate", { document_id: documentId, num_questions: count, difficulty: difficulty });
    setLoading(button, false);

    if (data.success) {
      quizId = data.quiz_id;
      questions = data.questions;     // D13: questions and options only. The answers arrive after you submit.
      renderQuiz();
    } else {
      showAlert(errorMessage(data, "Could not generate the quiz."));
    }
  }

  async function handleSubmit() {
    clearAlert();
    // One answer per question, in order. null = not answered.
    const answers = questions.map(function (q, i) {
      const picked = document.querySelector('input[name="question-' + i + '"]:checked');
      return picked ? picked.value : null;
    });
    const missing = answers.filter(function (a) { return a === null; }).length;

    if (missing === answers.length) { showAlert("Answer at least one question before you submit."); return; }
    if (missing > 0) {
      const ok = await confirmDialog({
        title: "Submit with unanswered questions?",
        message: (missing === 1 ? "1 question has no answer" : missing + " questions have no answer") + " and will count as wrong.",
        confirmText: "Submit anyway",
      });
      if (!ok) return;
    }

    const button = byId("submit-btn");
    setLoading(button, true, "Submitting\u2026");
    const data = await postJson("/api/quizzes/" + quizId + "/submit", { answers: answers });
    setLoading(button, false);

    if (data.success) {
      historyStale = true;
      showResults(data);
    } else {
      showAlert(errorMessage(data, "Could not submit the quiz."));
    }
  }

  // Everything shown here comes from the backend. Nothing is calculated in the browser.
  function showResults(data) {
    const scoreBox = byId("score-box");
    scoreBox.replaceChildren();
    const big = el("div", "score");
    big.appendChild(el("span", "score-mark", data.score + " / " + data.total));
    scoreBox.appendChild(big);
    scoreBox.appendChild(el("p", "text-muted", "You got " + data.score + " out of " + data.total + " questions right."));

    const list = byId("results-list");
    const dots = byId("result-dots");
    list.replaceChildren();
    dots.replaceChildren();
    data.results.forEach(function (r, i) {
      const item = el("div", "result-item " + (r.is_correct ? "is-correct" : "is-wrong"));
      item.id = "result-" + i;
      item.appendChild(el("p", "question-title", (i + 1) + ". " + r.question));
      item.appendChild(el("p", (r.is_correct ? "verdict-correct" : "verdict-wrong") + " mb-1", r.is_correct ? "Correct" : "Incorrect"));
      item.appendChild(el("p", "mb-1", "Your answer: " + (r.selected || "No answer")));
      if (!r.is_correct) item.appendChild(el("p", "mb-1", "Correct answer: " + r.correct_answer));
      item.appendChild(el("p", "explanation", r.explanation));
      list.appendChild(item);

      const d = dot(i + 1, function () { scrollSmooth(item, "center"); });
      d.classList.add(r.is_correct ? "is-correct" : "is-wrong");
      d.setAttribute("aria-label", "Question " + (i + 1) + ": " + (r.is_correct ? "correct" : "incorrect"));
      dots.appendChild(d);
    });

    showQuizStage("results");
    scrollSmooth(byId("panel-quiz"), "start");
  }

  // ================= History =================
  async function loadHistory() {
    const box = byId("history-box");
    box.replaceChildren.apply(box, skeleton(3, "skeleton-row"));
    const data = await apiFetch("/api/performance/documents/" + documentId);
    if (!data.success) { box.replaceChildren(errorState(errorMessage(data, "Could not load the history."), loadHistory)); return; }
    historyStale = false;
    Perf.renderDocumentHistory(box, data);
  }

  // ================= Start =================
  byId("summary-btn").addEventListener("click", handleSummary);
  byId("copy-summary").addEventListener("click", handleCopySummary);
  byId("quiz-form").addEventListener("submit", handleGenerateQuiz);
  initStepper(byId("num-questions"), byId("num-minus"), byId("num-plus"));
  byId("submit-btn").addEventListener("click", handleSubmit);
  byId("retake-btn").addEventListener("click", renderQuiz);
  byId("new-quiz-btn").addEventListener("click", function () { showQuizStage("setup"); scrollSmooth(byId("panel-quiz"), "start"); });

  // Open the tab named in the address (/study/3#chat), if any.
  const fromHash = window.location.hash.replace("#", "");
  if (tabs.some(function (t) { return t.dataset.tab === fromHash; })) selectTab(fromHash, false);
  loadDocument();
})();
