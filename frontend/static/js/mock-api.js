// mock-api.js - TEMPORARY. Delete this file (and its <script> line in base.html) before release (E1).
//
// A fake backend that answers /api/... calls with data in the exact B7 contract shape, so the pages can be built
// before Ashikur's stubs exist. It does nothing unless the address has ?mock=1 (it then stays on for this tab).
//   ?mock=1                  turn the mock on        ?mock=0   turn it off
//   ?mock=1&fail=AI_QUOTA    make every AI call fail with that error_code (AI_UNAVAILABLE, AI_CONFIG, ...). fail=none clears it.
// Data is kept in sessionStorage, so it survives page changes in the same tab. Open/Download links return 404 here.

(function () {
  const params = new URLSearchParams(window.location.search);
  if (params.get("mock") === "0") sessionStorage.removeItem("lecture-ai-mock");
  if (params.get("mock") === "1") sessionStorage.setItem("lecture-ai-mock", "1");
  if (sessionStorage.getItem("lecture-ai-mock") !== "1") return;
  if (params.has("fail")) { if (params.get("fail") === "none") sessionStorage.removeItem("lecture-ai-fail"); else sessionStorage.setItem("lecture-ai-fail", params.get("fail")); }
  const FAIL = sessionStorage.getItem("lecture-ai-fail");
  console.info("[mock-api] ON" + (FAIL ? " (AI calls fail with " + FAIL + ")" : "") + ". Use ?mock=0 to turn it off.");

  // ---------- Data ----------
  const DAY = 86400000;
  const ago = function (days) { return new Date(Date.now() - days * DAY).toISOString(); };
  const UNIT_KIND = { pdf: "page", pptx: "slide", docx: "section", txt: "part" };
  const STATUS = { VALIDATION: 400, NOT_FOUND: 404, EXTRACTION_FAILED: 400, UNSUPPORTED_FILE: 400, RATE_LIMITED: 429, AI_QUOTA: 429, AI_UNAVAILABLE: 502, AI_CONFIG: 502, AI_INVALID_RESPONSE: 502, AI_TOO_LONG: 502, SERVER_ERROR: 500 };

  let db = JSON.parse(sessionStorage.getItem("lecture-ai-mock-db") || "null");
  if (!db) {
    db = {
      next: 100,
      user: { id: 1, email: "peter@example.com", display_name: "Peter", theme: window.LectureTheme ? LectureTheme.current() : "light" },
      courses: [
        { course_id: 1, name: "Software Development III", course_code: "CSE 4104", semester: "Fall 2026", section: "7A", description: "Design patterns, testing and teamwork.", created_at: ago(30) },
        { course_id: 2, name: "Database Systems", course_code: "CSE 3201", semester: "Fall 2026", section: "5B", description: "", created_at: ago(20) },
        { course_id: 3, name: "Computer Networks", course_code: "", semester: "", section: "", description: "", created_at: ago(2) },
      ],
      documents: [
        { document_id: 1, course_id: 1, filename: "Lecture 3 - Design Patterns.pdf", file_type: "pdf", size_bytes: 2400000, unit_count: 24, summary: null, uploaded_at: ago(5) },
        { document_id: 2, course_id: 1, filename: "Lecture 4 - Testing.pptx", file_type: "pptx", size_bytes: 1100000, unit_count: 40, summary: "Testing checks that software does what it should.\n\nKey ideas: unit tests, integration tests and test-driven development.", uploaded_at: ago(4) },
        { document_id: 3, course_id: 2, filename: "ER diagrams notes.docx", file_type: "docx", size_bytes: 85000, unit_count: 9, summary: null, uploaded_at: ago(3) },
      ],
      attempts: [
        { attempt_id: 1, quiz_id: 1, document_id: 1, difficulty: "medium", score: 4, total: 5, taken_at: ago(3) },
        { attempt_id: 2, quiz_id: 2, document_id: 1, difficulty: "hard", score: 2, total: 5, taken_at: ago(2) },
        { attempt_id: 3, quiz_id: 3, document_id: 2, difficulty: "easy", score: 7, total: 10, taken_at: ago(1) },
      ],
      quizzes: {}, flashcards: {}, chats: {},
    };
  }
  function save() { sessionStorage.setItem("lecture-ai-mock-db", JSON.stringify(db)); }
  function newId() { db.next += 1; return db.next; }

  // ---------- B9 maths (mock only. The real backend does this, the frontend never does) ----------
  function round1(n) { return Math.round(n * 10) / 10; }
  function mean(list) { return list.length ? list.reduce(function (s, x) { return s + x; }, 0) / list.length : null; }
  function rounded(n) { return n === null ? null : round1(n); }
  function percentOf(a) { return (a.score / a.total) * 100; }
  function docOf(id) { return db.documents.find(function (d) { return d.document_id === id; }); }
  function courseOf(id) { return db.courses.find(function (c) { return c.course_id === id; }); }
  function attemptsOfDoc(id) { return db.attempts.filter(function (a) { return a.document_id === id; }); }
  function docStats(doc) {
    const list = attemptsOfDoc(doc.document_id).sort(function (a, b) { return new Date(a.taken_at) - new Date(b.taken_at); });
    const ps = list.map(percentOf);
    return { n: list.length, avg: mean(ps), best: ps.length ? Math.max.apply(null, ps) : null, latest: ps.length ? ps[ps.length - 1] : null };
  }
  function courseStats(course) {
    const docs = db.documents.filter(function (d) { return d.course_id === course.course_id; });
    const withData = docs.filter(function (d) { return docStats(d).n > 0; });
    const attempts = db.attempts.filter(function (a) { return docs.some(function (d) { return d.document_id === a.document_id; }); });
    return { docs: docs, withData: withData, attempts: attempts, avg: mean(withData.map(function (d) { return docStats(d).avg; })) };
  }
  function attemptObj(a) {
    const d = docOf(a.document_id), c = courseOf(d.course_id);
    return { attempt_id: a.attempt_id, quiz_id: a.quiz_id, document_id: d.document_id, course_id: c.course_id, filename: d.filename, course_name: c.name, difficulty: a.difficulty, score: a.score, total: a.total, percent: round1(percentOf(a)), taken_at: a.taken_at };
  }
  function byNewest(list) { return list.slice().sort(function (a, b) { return new Date(b.taken_at) - new Date(a.taken_at); }); }
  function courseObj(c) {
    const s = courseStats(c);
    const stamps = s.docs.map(function (d) { return d.uploaded_at; }).concat(s.attempts.map(function (a) { return a.taken_at; })).sort();
    return Object.assign({}, c, { document_count: s.docs.length, quizzes_completed: s.attempts.length, average_percent: rounded(s.avg), last_activity_at: stamps.length ? stamps[stamps.length - 1] : null });
  }
  function docObj(d) { return { document_id: d.document_id, course_id: d.course_id, filename: d.filename, file_type: d.file_type, size_bytes: d.size_bytes, unit_kind: UNIT_KIND[d.file_type], unit_count: d.unit_count, has_summary: !!d.summary, uploaded_at: d.uploaded_at }; }

  // ---------- Router ----------
  function ok(body, status) { return { status: status || 200, body: Object.assign({ success: true }, body) }; }
  function err(code, message) { return { status: STATUS[code] || 400, body: { success: false, error: message || code, error_code: code } }; }
  function ai(fn) { return FAIL ? err(FAIL, "Mock failure: " + FAIL) : fn(); }
  const notFound = function () { return err("NOT_FOUND", "Not found."); };

  function handle(method, path, query, body) {
    let m;
    // auth and account
    if (path === "/api/auth/me") return ok({ user: db.user });
    if (path === "/api/auth/login" || path === "/api/auth/register") return ok({ user: db.user }, path.endsWith("register") ? 201 : 200);
    if (path === "/api/auth/logout") return ok({});
    if (path === "/api/auth/forgot-password") return ok({ message: "If an account exists for that email, we sent a reset link. It works for 30 minutes." });
    if (path === "/api/auth/reset-password") return body.token === "expired" ? err("VALIDATION", "This reset link has expired or was already used.") : ok({});
    if (path === "/api/account" && method === "PATCH") { Object.assign(db.user, body); save(); return ok({ user: db.user }); }
    if (path === "/api/account/change-password") return body.current_password === "wrong" ? err("VALIDATION", "Your current password is not correct.") : ok({});

    // courses
    if (path === "/api/courses" && method === "GET") return ok({ courses: db.courses.map(courseObj) });
    if (path === "/api/courses" && method === "POST") {
      if (!body.name) return err("VALIDATION", "Name is required.");
      const c = { course_id: newId(), name: body.name, course_code: body.course_code || "", semester: body.semester || "", section: body.section || "", description: body.description || "", created_at: new Date().toISOString() };
      db.courses.push(c); save(); return ok({ course: courseObj(c) }, 201);
    }
    if ((m = path.match(/^\/api\/courses\/(\d+)$/))) {
      const c = courseOf(+m[1]); if (!c) return notFound();
      if (method === "PATCH") { Object.assign(c, body); save(); }
      if (method === "DELETE") {
        const gone = db.documents.filter(function (d) { return d.course_id === c.course_id; }).map(function (d) { return d.document_id; });
        db.documents = db.documents.filter(function (d) { return gone.indexOf(d.document_id) < 0; });
        db.attempts = db.attempts.filter(function (a) { return gone.indexOf(a.document_id) < 0; });
        db.courses = db.courses.filter(function (x) { return x !== c; }); save(); return ok({});
      }
      return ok({ course: courseObj(c) });
    }

    // documents
    if (path === "/api/documents" && method === "GET") {
      const cid = query.get("course_id");
      return ok({ documents: db.documents.filter(function (d) { return !cid || d.course_id === +cid; }).map(docObj) });
    }
    if ((m = path.match(/^\/api\/documents\/(\d+)$/))) {
      const d = docOf(+m[1]); if (!d) return notFound();
      if (method === "DELETE") {
        db.documents = db.documents.filter(function (x) { return x !== d; });
        db.attempts = db.attempts.filter(function (a) { return a.document_id !== d.document_id; }); save(); return ok({});
      }
      return ok({ document: Object.assign(docObj(d), { course_name: courseOf(d.course_id).name, summary: d.summary }) });
    }

    // AI features
    if (path === "/api/summaries/generate") return ai(function () {
      const d = docOf(body.document_id); if (!d) return notFound();
      d.summary = d.summary || "This is a sample summary of \u201c" + d.filename + "\u201d.\n\nIt has a few key points, written in plain language, so you can check the layout of long text, line breaks and the Copy button.";
      save(); return ok({ summary: d.summary });
    });
    if (path === "/api/quizzes/generate") return ai(function () {
      const d = docOf(body.document_id); if (!d) return notFound();
      const id = newId(), n = body.num_questions || 5, list = [];
      for (let i = 1; i <= n; i++) list.push({ question: "Sample question " + i + " about " + d.filename + ": which option is right?", options: ["Option A", "Option B", "Option C", "Option D"], answer: "Option " + "ABCD"[i % 4] });
      db.quizzes[id] = { document_id: d.document_id, difficulty: body.difficulty || "medium", list: list }; save();
      return ok({ quiz_id: id, questions: list.map(function (q) { return { question: q.question, options: q.options }; }) }); // D13: no answers here
    });
    if ((m = path.match(/^\/api\/quizzes\/(\d+)\/submit$/))) {
      const q = db.quizzes[+m[1]]; if (!q) return notFound();
      if (!body.answers || body.answers.every(function (a) { return a === null; })) return err("VALIDATION", "Answer at least one question.");
      const results = q.list.map(function (item, i) {
        const picked = body.answers[i];
        return { question: item.question, selected: picked, correct_answer: item.answer, is_correct: picked === item.answer, explanation: "This is a sample explanation for question " + (i + 1) + "." };
      });
      const attempt = { attempt_id: newId(), quiz_id: +m[1], document_id: q.document_id, difficulty: q.difficulty, score: results.filter(function (r) { return r.is_correct; }).length, total: results.length, taken_at: new Date().toISOString() };
      db.attempts.push(attempt); save();
      return ok({ attempt_id: attempt.attempt_id, score: attempt.score, total: attempt.total, results: results });
    }
    if (path === "/api/quizzes/history") {
      const cid = query.get("course_id"), did = query.get("document_id");
      return ok({ attempts: byNewest(db.attempts).map(attemptObj).filter(function (a) { return (!cid || a.course_id === +cid) && (!did || a.document_id === +did); }) });
    }
    if (path === "/api/flashcards/generate") return ai(function () {
      const d = docOf(body.document_id); if (!d) return notFound();
      const cards = [];
      for (let i = 1; i <= (body.num_cards || 10); i++) cards.push({ front: "Sample question " + i + ": what does this idea mean?", back: "Sample answer " + i + ". Short and clear, taken from the document.", source: i % 4 === 0 ? null : capitalize(UNIT_KIND[d.file_type]) + " " + i });
      db.flashcards[d.document_id] = { set_id: newId(), cards: cards, created_at: new Date().toISOString() }; save();
      return ok(db.flashcards[d.document_id]);
    });
    if ((m = path.match(/^\/api\/documents\/(\d+)\/flashcards$/))) return ok(db.flashcards[+m[1]] || { set_id: null, cards: [], created_at: null });
    if (path === "/api/chat" && method === "POST") return ai(function () {
      const d = docOf(body.document_id); if (!d) return notFound();
      const found = !/unknown|xyz|weather/i.test(body.message);
      const label = capitalize(UNIT_KIND[d.file_type]);
      const thread = db.chats[d.document_id] = db.chats[d.document_id] || [];
      thread.push({ message_id: newId(), role: "user", content: body.message, sources: [], created_at: new Date().toISOString() });
      const reply = { message_id: newId(), role: "assistant", content: found ? "Here is a sample answer, based on the document. It can be long and have several lines.\n\nSecond paragraph of the answer." : "I could not find that in this document.", sources: found ? [label + " 2", label + " 5"] : [], created_at: new Date().toISOString() };
      thread.push(reply); save();
      return ok({ message: reply, found: found, truncated: d.document_id === 2, covered_through: d.document_id === 2 ? "Slide 14" : null });
    });
    if ((m = path.match(/^\/api\/chat\/(\d+)$/))) {
      const id = +m[1];
      if (method === "DELETE") { delete db.chats[id]; save(); return ok({}); }
      const d = docOf(id);
      return ok({ messages: db.chats[id] || [], truncated: !!d && d.document_id === 2, covered_through: d && d.document_id === 2 ? "Slide 14" : null });
    }

    // performance
    if (path === "/api/performance/overview") {
      const rows = db.courses.map(function (c) { const s = courseStats(c); return { c: c, s: s }; });
      const withData = rows.filter(function (r) { return r.s.avg !== null; });
      const out = {
        overall: { average_percent: rounded(mean(withData.map(function (r) { return r.s.avg; }))), quizzes_completed: db.attempts.length, courses_with_data: withData.length, courses_total: db.courses.length },
        courses: rows.map(function (r) { return { course_id: r.c.course_id, name: r.c.name, average_percent: rounded(r.s.avg), quizzes_completed: r.s.attempts.length, documents_attempted: r.s.withData.length, documents_total: r.s.docs.length }; }),
        recent_attempts: byNewest(db.attempts).slice(0, 10).map(attemptObj), best_course: null, weakest_course: null,
      };
      const sorted = withData.slice().sort(function (a, b) { return b.s.avg - a.s.avg; });
      if (sorted.length >= 2 && sorted[0].s.avg !== sorted[sorted.length - 1].s.avg) {
        const pick = function (r) { return { course_id: r.c.course_id, name: r.c.name, average_percent: round1(r.s.avg) }; };
        out.best_course = pick(sorted[0]); out.weakest_course = pick(sorted[sorted.length - 1]);
      }
      return ok(out);
    }
    if ((m = path.match(/^\/api\/performance\/courses\/(\d+)$/))) {
      const c = courseOf(+m[1]); if (!c) return notFound();
      const s = courseStats(c);
      return ok({
        course: { course_id: c.course_id, name: c.name }, average_percent: rounded(s.avg), quizzes_completed: s.attempts.length,
        documents: s.withData.map(function (d) { const x = docStats(d); return { document_id: d.document_id, filename: d.filename, average_percent: round1(x.avg), best_percent: round1(x.best), latest_percent: round1(x.latest), attempts: x.n }; }),
        attempts: byNewest(s.attempts).map(attemptObj),
      });
    }
    if ((m = path.match(/^\/api\/performance\/documents\/(\d+)$/))) {
      const d = docOf(+m[1]); if (!d) return notFound();
      const x = docStats(d);
      return ok({ document: { document_id: d.document_id, filename: d.filename, course_id: d.course_id }, average_percent: rounded(x.avg), best_percent: rounded(x.best), latest_percent: rounded(x.latest), attempts_count: x.n, attempts: byNewest(attemptsOfDoc(d.document_id)).map(attemptObj) });
    }
    return err("NOT_FOUND", "The mock has no route for " + method + " " + path);
  }

  function capitalize(s) { return s.charAt(0).toUpperCase() + s.slice(1); }
  function wait(ms) { return new Promise(function (r) { setTimeout(r, ms); }); }
  function delayFor(path) { return /summaries|quizzes\/generate|flashcards\/generate/.test(path) ? 1800 : path === "/api/chat" ? 1200 : 250; }

  // ---------- Hook into the page ----------
  const realFetch = window.fetch.bind(window);
  window.fetch = async function (input, init) {
    const url = new URL(typeof input === "string" ? input : input.url, window.location.origin);
    if (url.pathname.indexOf("/api/") !== 0 || /\/file$/.test(url.pathname)) return realFetch(input, init);
    const method = ((init && init.method) || "GET").toUpperCase();
    const body = init && typeof init.body === "string" ? JSON.parse(init.body) : {};
    await wait(delayFor(url.pathname));
    const result = handle(method, url.pathname, url.searchParams, body);
    return new Response(JSON.stringify(result.body), { status: result.status, headers: { "Content-Type": "application/json" } });
  };

  // Used by uploadFile() in api.js: pretends to upload, with a progress bar. A file called "bad.pdf" fails, so you can see the error state.
  window.MOCK_API = {
    upload: async function (url, formData, onProgress) {
      const file = formData.get("file"), courseId = +formData.get("course_id");
      for (let p = 0; p <= 1; p += 0.2) { if (onProgress) onProgress(p); await wait(150); }
      if (onProgress) onProgress(1);
      await wait(700);
      if (/^bad/i.test(file.name)) return err("EXTRACTION_FAILED", "This PDF has no selectable text. Scanned PDFs are not supported.").body;
      const type = file.name.split(".").pop().toLowerCase();
      const d = { document_id: newId(), course_id: courseId, filename: file.name, file_type: type, size_bytes: file.size, unit_count: 5 + (file.size % 20), summary: null, uploaded_at: new Date().toISOString() };
      db.documents.push(d); save();
      return { success: true, document_id: d.document_id, filename: d.filename, message: "Uploaded.", document: docObj(d) };
    },
  };
})();
