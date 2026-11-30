// flashcards.js - the Flashcards tab. study.js calls StudyFlashcards.init(doc) the first time the tab opens.
// Keyboard: click, Space or Enter flips the card. Left and Right arrows move between cards.

window.StudyFlashcards = (function () {
  let doc = null;
  let cards = [];
  let index = 0;
  let flipped = false;
  let view = null;      // the nodes of the card viewer, or null when no set is shown

  const area = byId("fc-area");
  const panel = byId("panel-flashcards");

  function isOpen() { return !panel.hidden && view !== null; }

  // ---------- Viewer ----------
  function face(className, tag) {
    const f = el("div", "fc-face " + className);
    f.appendChild(el("span", "fc-tag", tag));
    const text = el("p", "fc-text");
    f.appendChild(text);
    return { node: f, text: text };
  }

  function buildViewer() {
    const root = el("div", "fc-viewer");

    const meta = el("div", "fc-meta");
    const counter = el("span", "", "");
    counter.setAttribute("aria-live", "polite");
    meta.appendChild(counter);
    meta.appendChild(el("span", "", "Click the card or press Space to flip"));
    root.appendChild(meta);

    const progress = el("div", "progress-thin fc-progress");
    const fill = el("div", "quiz-fill");
    progress.appendChild(fill);
    root.appendChild(progress);

    const card = el("div", "fc-card");
    card.tabIndex = 0;
    card.setAttribute("role", "button");
    card.setAttribute("aria-pressed", "false");
    const inner = el("div", "fc-inner");
    const front = face("fc-front", "Question");
    const back = face("fc-back", "Answer");
    const source = el("span", "chip");
    back.node.appendChild(source);
    inner.appendChild(front.node);
    inner.appendChild(back.node);
    card.appendChild(inner);
    root.appendChild(card);

    const nav = el("div", "fc-nav");
    const prev = el("button", "btn btn-outline-secondary");
    prev.type = "button";
    prev.appendChild(icon("left"));
    prev.appendChild(document.createTextNode(" Previous"));
    const next = el("button", "btn btn-primary");
    next.type = "button";
    next.appendChild(document.createTextNode("Next "));
    next.appendChild(icon("right"));
    nav.appendChild(prev);
    nav.appendChild(next);
    root.appendChild(nav);

    card.addEventListener("click", flip);
    card.addEventListener("keydown", function (e) { if (e.key === " " || e.key === "Enter") { e.preventDefault(); flip(); } });
    prev.addEventListener("click", function () { go(index - 1); });
    next.addEventListener("click", function () { go(index + 1); });

    return { root: root, counter: counter, fill: fill, card: card, front: front, back: back, source: source, prev: prev, next: next };
  }

  function setFlipped(value) {
    flipped = value;
    view.card.classList.toggle("is-flipped", flipped);
    view.card.setAttribute("aria-pressed", String(flipped));
    // Screen readers should only meet the side that is showing.
    view.front.node.setAttribute("aria-hidden", String(flipped));
    view.back.node.setAttribute("aria-hidden", String(!flipped));
  }

  function flip() { setFlipped(!flipped); }

  function fillCard() {
    const c = cards[index];
    view.front.text.textContent = c.front;
    view.back.text.textContent = c.back;
    view.source.textContent = c.source || "";
    view.source.classList.toggle("d-none", !c.source);
    view.counter.textContent = "Card " + (index + 1) + " of " + cards.length;
    view.fill.style.setProperty("--p", (index + 1) / cards.length); // progress through the deck
    view.prev.disabled = index === 0;
    view.next.disabled = index === cards.length - 1;
    view.card.setAttribute("aria-label", "Flashcard " + (index + 1) + " of " + cards.length + ". Press Enter or Space to flip.");
  }

  function go(n) {
    if (n < 0 || n >= cards.length || n === index) return;
    const wasFlipped = flipped;
    index = n;
    setFlipped(false);
    // If the answer was showing, let the card turn back before the next question appears (no answer peeking).
    if (wasFlipped && !reducedMotion()) setTimeout(fillCard, 160);
    else fillCard();
  }

  function showSet(list) {
    cards = list;
    index = 0;
    area.replaceChildren();
    view = buildViewer();
    area.appendChild(view.root);
    setFlipped(false);
    fillCard();
  }

  // ---------- Loading and generating ----------
  async function loadSaved() {
    area.replaceChildren.apply(area, skeleton(1, "skeleton-card"));
    const data = await apiFetch("/api/documents/" + doc.document_id + "/flashcards");
    if (!data.success) {
      view = null;
      area.replaceChildren(errorState(errorMessage(data, "Could not load your flashcards."), loadSaved));
      return;
    }
    if (!data.cards || data.cards.length === 0) {
      view = null;
      area.replaceChildren(stateBox({ icon: "cards", title: "No flashcards yet", text: "Choose how many cards you want, then generate a set from this document." }));
      return;
    }
    showSet(data.cards);
  }

  async function handleGenerate(event) {
    event.preventDefault();
    if (!doc) return;                      // the document is still loading
    clearAlert();
    const count = parseInt(byId("fc-count").value, 10);
    if (!(count >= 5 && count <= 30)) { showAlert("Choose between 5 and 30 cards."); return; }

    const button = byId("fc-btn");
    setLoading(button, true, "Writing your cards\u2026");
    const data = await postJson("/api/flashcards/generate", { document_id: doc.document_id, num_cards: count });
    setLoading(button, false);

    if (!data.success) { showAlert(errorMessage(data, "Could not generate the flashcards.")); return; }
    showSet(data.cards);
    toast(pluralize(data.cards.length, "flashcard") + " ready.");
    byId("fc-btn").textContent = "Generate a new set";
  }

  // Listeners are attached right away (not in init), so a click before the document has loaded can never fall through to a normal form submit.
  byId("fc-form").addEventListener("submit", handleGenerate);
  initStepper(byId("fc-count"), byId("fc-minus"), byId("fc-plus"));
  // Arrow keys work while this tab is open and the student is not typing in a field.
  document.addEventListener("keydown", function (e) {
    if (!isOpen() || isTyping(e) || e.ctrlKey || e.metaKey || e.altKey) return;
    if (e.key === "ArrowRight") { e.preventDefault(); go(index + 1); }
    else if (e.key === "ArrowLeft") { e.preventDefault(); go(index - 1); }
  });

  function init(documentObject) {
    doc = documentObject;
    loadSaved().then(function () { if (view) byId("fc-btn").textContent = "Generate a new set"; });
  }

  return { init: init };
})();
