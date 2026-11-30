// chat.js - the Chat tab. study.js calls StudyChat.init(doc) the first time the tab opens.
// Answers come back as {message, found, truncated, covered_through}. Sources are real labels like "Page 4" (D9).
// Everything is written with textContent. Never innerHTML: the answer text came from an AI.

window.StudyChat = (function () {
  let doc = null;
  let busy = false;
  let hasMessages = false;

  const log = byId("chat-log");
  const input = byId("chat-input");
  const sendBtn = byId("chat-send");
  const clearBtn = byId("chat-clear");
  const notice = byId("chat-notice");
  const SUGGESTIONS = ["Summarise the main ideas", "What are the key terms I should know?", "Explain the most important concept in simple words"];

  // ---------- Drawing messages ----------
  function scrollToEnd() { log.scrollTo({ top: log.scrollHeight, behavior: reducedMotion() ? "auto" : "smooth" }); }

  // m = {role, content, sources, created_at}. options.notFound = the AI said the answer is not in the document.
  function messageNode(m, options) {
    const opts = options || {};
    const row = el("div", "msg msg-" + m.role + (opts.notFound ? " msg-notfound" : ""));
    const bubble = el("div", "msg-bubble");
    if (opts.notFound) {
      const flag = el("div", "msg-flag");
      flag.appendChild(icon("help"));
      flag.appendChild(el("span", "", "Not found in this document"));
      bubble.appendChild(flag);
    }
    bubble.appendChild(el("p", "msg-text", m.content));
    if (m.role === "assistant" && m.sources && m.sources.length) {
      const sources = el("div", "msg-sources");
      m.sources.forEach(function (label) { sources.appendChild(el("span", "source-chip", "Source: " + doc.filename + ", " + label)); });
      bubble.appendChild(sources);
    }
    row.appendChild(bubble);
    if (m.created_at) row.appendChild(el("span", "msg-time", formatTime(m.created_at)));
    return row;
  }

  function clearEmptyState() {
    const empty = log.querySelector(".state-box");
    if (empty) empty.remove();
  }

  function addMessage(m, options) {
    clearEmptyState();
    hasMessages = true;
    clearBtn.disabled = false;
    const node = messageNode(m, options);
    log.appendChild(node);
    scrollToEnd();
    return node;
  }

  function renderEmpty() {
    hasMessages = false;
    clearBtn.disabled = true;
    log.replaceChildren();
    const box = stateBox({ icon: "chat", title: "Ask anything about this document", text: "Answers come only from your file, and each one shows the " + doc.unit_kind + " it came from." });
    const chips = el("div", "suggestions");
    SUGGESTIONS.forEach(function (text) {
      const button = el("button", "suggestion", text);
      button.type = "button";
      button.addEventListener("click", function () { send(text); });
      chips.appendChild(button);
    });
    box.appendChild(chips);
    log.appendChild(box);
  }

  function updateNotice(truncated, coveredThrough) {
    if (!truncated) { hide(notice); return; }
    notice.replaceChildren(icon("alert"), el("span", "", "This document is long, so answers use only the first part of it, up to " + coveredThrough + "."));
    show(notice);
  }

  // ---------- Sending ----------
  function showTyping() {
    const row = el("div", "msg msg-assistant");
    row.id = "chat-typing";
    row.setAttribute("aria-label", "The assistant is typing");
    const bubble = el("div", "msg-bubble typing");
    bubble.appendChild(el("span"));
    bubble.appendChild(el("span"));
    bubble.appendChild(el("span"));
    row.appendChild(bubble);
    log.appendChild(row);
    scrollToEnd();
  }
  function hideTyping() { const t = byId("chat-typing"); if (t) t.remove(); }

  function updateSendState() {
    sendBtn.disabled = busy || input.value.trim().length === 0;
  }

  // Asks the backend. The question is already on screen, so a retry does not add it twice.
  async function ask(text) {
    busy = true;
    updateSendState();
    showTyping();
    const data = await postJson("/api/chat", { document_id: doc.document_id, message: text });
    hideTyping();
    busy = false;
    updateSendState();

    if (data.success) {
      addMessage(data.message, { notFound: data.found === false });
      updateNotice(data.truncated, data.covered_through);
      return;
    }
    const row = el("div", "msg msg-assistant msg-error");
    const bubble = el("div", "msg-bubble");
    bubble.appendChild(el("p", "msg-text", errorMessage(data, "The assistant could not answer.")));
    const retry = el("button", "btn btn-outline-secondary btn-sm mt-2", "Try again");
    retry.type = "button";
    retry.addEventListener("click", function () { row.remove(); ask(text); });
    bubble.appendChild(retry);
    row.appendChild(bubble);
    log.appendChild(row);
    scrollToEnd();
  }

  function send(text) {
    text = text.trim();
    if (!text || busy || !doc) return;
    addMessage({ role: "user", content: text, created_at: new Date().toISOString() });
    input.value = "";
    resizeInput();
    ask(text);
    input.focus();
  }

  function resizeInput() {
    input.style.height = "auto";
    input.style.height = Math.min(input.scrollHeight, 144) + "px";
    byId("chat-counter").textContent = input.value.length + " / 1000";
    updateSendState();
  }

  // ---------- Loading the saved conversation ----------
  async function loadHistory() {
    log.replaceChildren.apply(log, skeleton(3, "skeleton-row"));
    const data = await apiFetch("/api/chat/" + doc.document_id);
    if (!data.success) {
      log.replaceChildren(errorState(errorMessage(data, "Could not load the conversation."), loadHistory));
      return;
    }
    updateNotice(data.truncated, data.covered_through);
    if (data.messages.length === 0) { renderEmpty(); return; }
    log.replaceChildren();
    data.messages.forEach(function (m) { addMessage(m); });
    log.scrollTop = log.scrollHeight;
  }

  async function handleClear() {
    const ok = await confirmDialog({
      title: "Clear this chat?",
      message: "The whole conversation about this document will be deleted. This cannot be undone.",
      confirmText: "Clear chat",
      danger: true,
    });
    if (!ok) return;
    const data = await deleteRequest("/api/chat/" + doc.document_id);
    if (!data.success) { showAlert(errorMessage(data, "Could not clear the chat.")); return; }
    hide(notice);
    renderEmpty();
    toast("Chat cleared.");
  }

  // Listeners are attached right away (not in init), so nothing can fall through to a normal form submit.
  input.addEventListener("input", resizeInput);
  input.addEventListener("keydown", function (e) {
    // Enter sends, Shift+Enter makes a new line. e.isComposing keeps Bangla and other IME typing working.
    if (e.key === "Enter" && !e.shiftKey && !e.isComposing) { e.preventDefault(); send(input.value); }
  });
  byId("chat-form").addEventListener("submit", function (e) { e.preventDefault(); send(input.value); });
  clearBtn.addEventListener("click", handleClear);

  function init(documentObject) {
    doc = documentObject;
    resizeInput();
    loadHistory();
  }

  return { init: init };
})();
