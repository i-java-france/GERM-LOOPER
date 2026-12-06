(() => {
  const { t, setLanguage } = window.WortDuellI18n;
  const api = window.WortDuellApi;
  const app = document.querySelector("#online-app");
  const languagePicker = document.querySelector("#ui-language");
  const STORAGE_KEY = "wort-duell-online-session-v1";
  const TOPICS = [
    ["Alltag", "topicAll"],
    ["Freundschaft", "topicFriendship"],
    ["Arbeit", "topicWork"],
    ["Liebe", "topicLove"],
    ["Reisen", "topicTravel"],
    ["Familie", "topicFamily"],
    ["Essen", "topicFood"],
    ["Freizeit", "topicLeisure"],
    ["Zufälliges Thema", "topicRandom"]
  ];

  let session = readSession();
  let room = null;
  let studyList = null;
  let checkerState = null;
  let results = null;
  let checkerOpen = false;
  let pageError = "";
  let busy = false;
  let socket = null;
  let reconnectTimer = null;
  let refreshTimer = null;
  let clockTimer = null;
  let clockDeadline = null;
  let clockRemaining = 0;
  let reconnectDelay = 1000;
  let manuallyDisconnected = false;
  let toastTimer = null;

  function readSession() {
    try {
      const saved = JSON.parse(localStorage.getItem(STORAGE_KEY) || "null");
      if (
        saved &&
        typeof saved.token === "string" &&
        typeof saved.roomId === "string" &&
        typeof saved.playerId === "string" &&
        ["en", "de", "ar"].includes(saved.language)
      ) {
        return saved;
      }
    } catch {
      try {
        localStorage.removeItem(STORAGE_KEY);
      } catch {
        return null;
      }
    }
    return null;
  }

  function saveSession() {
    if (!session) return;
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(session));
    } catch {
      showError(new Error("Session storage is unavailable"));
    }
  }

  function clearSession() {
    session = null;
    room = null;
    studyList = null;
    checkerState = null;
    results = null;
    checkerOpen = false;
    clockDeadline = null;
    clockRemaining = 0;
    stopClock();
    disconnectSocket();
    try {
      localStorage.removeItem(STORAGE_KEY);
    } catch {
      showToast(t("unexpected"));
    }
  }

  function escapeHTML(value) {
    return String(value ?? "").replace(/[&<>"']/g, (character) => ({
      "&": "&amp;",
      "<": "&lt;",
      ">": "&gt;",
      '"': "&quot;",
      "'": "&#39;"
    })[character]);
  }

  function selectedLanguage() {
    return window.WortDuellI18n.language;
  }

  function formatTime(seconds) {
    const safeSeconds = Math.max(0, Math.floor(seconds));
    const minutes = Math.floor(safeSeconds / 60).toString().padStart(2, "0");
    const remainder = (safeSeconds % 60).toString().padStart(2, "0");
    return `${minutes}:${remainder}`;
  }

  function errorMessage(error) {
    if (error?.name === "ApiConfigurationError") return t("apiMissing");
    if (error?.name === "NetworkError") return t("networkError");
    if (error instanceof api.ApiError) {
      if (error.status === 401) return t("sessionExpired");
      if (error.status === 403) return t("accessDenied");
      if (error.status === 404) return t("notFound");
      if (error.status === 409) return t("conflict");
      if (error.status === 410) return t("expired");
      if (error.status === 422) return t("invalidInput");
      if (error.status === 429) return t("rateLimited");
      if (error.status >= 500) return t("serverError");
    }
    return t("unexpected");
  }

  function showError(error, message = "") {
    pageError = message || errorMessage(error);
    render();
  }

  function showToast(message) {
    const toast = document.querySelector("#online-toast");
    if (!toast) return;
    toast.textContent = message;
    toast.classList.add("is-visible");
    if (toastTimer) window.clearTimeout(toastTimer);
    toastTimer = window.setTimeout(() => {
      toast.classList.remove("is-visible");
      toastTimer = null;
    }, 2800);
  }

  function setBusy(value) {
    busy = value;
    app.querySelectorAll(
      "button[type='submit'], [data-busy-action], [data-action], [data-evaluation], [data-player-decision], [data-player-remove], [data-create-round]"
    ).forEach((button) => {
      button.disabled = value;
    });
  }

  function languageSelect(id, value) {
    return `<label class="online-field">
      <span>${escapeHTML(t("language"))}</span>
      <select id="${id}" name="language" required>
        <option value="en" ${value === "en" ? "selected" : ""}>English</option>
        <option value="de" ${value === "de" ? "selected" : ""}>Deutsch</option>
        <option value="ar" ${value === "ar" ? "selected" : ""}>العربية</option>
      </select>
    </label>`;
  }

  function renderError() {
    if (!pageError) return "";
    return `<div class="online-alert" role="alert">
      <p>${escapeHTML(pageError)}</p>
      ${session ? `<button class="button button-outline" type="button" data-action="refresh">${escapeHTML(t("retry"))}</button>` : ""}
    </div>`;
  }

  function renderHome() {
    const queryToken = new URLSearchParams(window.location.search).get("join");
    return `
      ${renderError()}
      <section class="online-welcome" aria-labelledby="online-title">
        <div class="online-welcome-copy">
          <h1 id="online-title">${escapeHTML(t("title"))}</h1>
          <p>${escapeHTML(t("intro"))}</p>
          <div class="online-route-art" aria-hidden="true">
            <span></span><span></span><span></span><span></span>
          </div>
        </div>
        <div class="online-forms">
          <form id="create-room-form" class="online-form">
            <h2>${escapeHTML(t("createRoom"))}</h2>
            <label class="online-field">
              <span>${escapeHTML(t("playerName"))}</span>
              <input name="nickname" type="text" maxlength="40" autocomplete="given-name" required>
              <small>${escapeHTML(t("nicknameHint"))}</small>
            </label>
            <label class="online-field">
              <span>${escapeHTML(t("displayName"))}</span>
              <input name="display_name" type="text" maxlength="80" autocomplete="nickname">
            </label>
            ${languageSelect("host-language", selectedLanguage())}
            <div class="online-form-grid">
              <label class="online-field">
                <span>${escapeHTML(t("level"))}</span>
                <select name="level">
                  ${["A1", "A2", "B1", "B2"].map((level) => `<option value="${level}">${level}</option>`).join("")}
                </select>
              </label>
              <label class="online-field">
                <span>${escapeHTML(t("topic"))}</span>
                <select name="topic">
                  ${TOPICS.map(([topic, key]) => `<option value="${topic}">${escapeHTML(t(key))}</option>`).join("")}
                </select>
              </label>
              <label class="online-field">
                <span>${escapeHTML(t("wordCount"))}</span>
                <select name="word_count">${[8, 10, 12, 14].map((count) => `<option value="${count}">${count} ${escapeHTML(t("wordsUnit"))}</option>`).join("")}</select>
              </label>
              <label class="online-field">
                <span>${escapeHTML(t("speakingTime"))}</span>
                <select name="duration_minutes">${[1, 2, 3, 5].map((minutes) => `<option value="${minutes}" ${minutes === 2 ? "selected" : ""}>${minutes} ${escapeHTML(t("minutesUnit"))}</option>`).join("")}</select>
              </label>
            </div>
            <button class="button button-primary button-wide" type="submit" ${busy ? "disabled" : ""}>${escapeHTML(t("create"))}</button>
          </form>
          <form id="join-room-form" class="online-form online-join-form">
            <h2>${escapeHTML(t("joinRoom"))}</h2>
            <p>${escapeHTML(t("joinHelp"))}</p>
            <label class="online-field">
              <span>${escapeHTML(t("invitationCode"))}</span>
              <input name="invite" type="text" maxlength="500" value="${escapeHTML(queryToken || "")}" autocomplete="url" required>
            </label>
            <label class="online-field">
              <span>${escapeHTML(t("playerName"))}</span>
              <input name="nickname" type="text" maxlength="40" autocomplete="given-name" required>
            </label>
            <label class="online-field">
              <span>${escapeHTML(t("displayName"))}</span>
              <input name="display_name" type="text" maxlength="80" autocomplete="nickname">
            </label>
            ${languageSelect("guest-language", selectedLanguage())}
            <button class="button button-outline button-wide" type="submit" ${busy ? "disabled" : ""}>${escapeHTML(t("join"))}</button>
          </form>
        </div>
      </section>
    `;
  }

  function displayName(player) {
    return player.display_name || player.nickname;
  }

  function renderPlayers() {
    const visiblePlayers = room?.players?.filter((player) => player.approval_status !== "removed") ?? [];
    if (!visiblePlayers.length) {
      return `<p class="online-muted">${escapeHTML(t("emptyPlayers"))}</p>`;
    }
    return `<ul class="online-player-list">
      ${visiblePlayers.map((player) => {
        const isCurrent = player.id === session.playerId;
        const label = player.role === "admin" ? t("host") : player.approval_status === "pending" ? t("pending") : "";
        return `<li class="online-player">
          <div class="online-player-name">
            <span class="online-presence ${player.online ? "is-online" : ""}" aria-hidden="true"></span>
            <strong>${escapeHTML(displayName(player))}${isCurrent ? ` (${escapeHTML(t("you"))})` : ""}</strong>
            ${label ? `<span class="online-player-label">${escapeHTML(label)}</span>` : ""}
            <span class="online-player-status">${escapeHTML(player.online ? t("online") : t("offline"))}</span>
          </div>
          ${session.playerId !== player.id &&
            room.players.some((candidate) => candidate.id === session.playerId && candidate.role === "admin") &&
            player.approval_status === "pending"
            ? `<div class="online-player-actions">
                <button class="button button-outline" type="button" data-player-decision="approve" data-player-id="${escapeHTML(player.id)}">${escapeHTML(t("approve"))}</button>
                <button class="button button-quiet" type="button" data-player-decision="reject" data-player-id="${escapeHTML(player.id)}">${escapeHTML(t("reject"))}</button>
              </div>`
            : ""}
          ${session.playerId !== player.id &&
            room.players.some((candidate) => candidate.id === session.playerId && candidate.role === "admin") &&
            player.role === "player" && player.approval_status === "approved" &&
            (!room.active_round || room.active_round.status === "completed")
            ? `<div class="online-player-actions">
                <button class="button button-quiet" type="button" data-player-remove="${escapeHTML(player.id)}">${escapeHTML(t("removePlayer"))}</button>
              </div>`
            : ""}
        </li>`;
      }).join("")}
    </ul>`;
  }

  function isHost() {
    return room?.players?.some((player) => player.id === session.playerId && player.role === "admin") ?? false;
  }

  function currentPlayer() {
    return room?.players?.find((player) => player.id === session.playerId) ?? null;
  }

  function renderInvite() {
    if (!isHost() || !session.invitationUrl) return "";
    return `<section class="online-invite" aria-labelledby="invite-title">
      <div>
        <h2 id="invite-title">${escapeHTML(t("roomCode"))}</h2>
        <label class="sr-only" for="invite-link">${escapeHTML(t("roomCode"))}</label>
        <input id="invite-link" type="url" readonly value="${escapeHTML(session.invitationUrl)}" dir="ltr">
      </div>
      <button class="button button-outline" type="button" data-action="copy-invite">${escapeHTML(t("copy"))}</button>
    </section>`;
  }

  function approvedPlayers() {
    return (room?.players ?? []).filter((player) => player.approval_status === "approved");
  }

  function selectedRoundPlayers() {
    const participants = approvedPlayers();
    const latestRound = room?.active_round;
    let speakerId = participants[0]?.id ?? "";
    if (latestRound && latestRound.status === "completed" && participants.length > 1) {
      speakerId = participants.find((player) => player.id !== latestRound.active_speaker_id)?.id ?? speakerId;
    }
    let checkerId = participants.find((player) => player.id !== speakerId)?.id ?? "";
    if (latestRound && latestRound.status === "completed" && participants.length === 2) {
      checkerId = latestRound.active_speaker_id;
    }
    return { participants, speakerId, checkerId };
  }

  function renderRoundSetup() {
    const { participants, speakerId, checkerId } = selectedRoundPlayers();
    if (participants.length < 2) {
      return `<section class="online-empty-state">
        <h2>${escapeHTML(t("ready"))}</h2>
        <p>${escapeHTML(t("waitingPlayers"))}</p>
      </section>`;
    }
    const lastRound = room.active_round;
    const canReuse = lastRound?.status === "completed";
    return `<section class="online-turn-setup" aria-labelledby="turn-setup-title">
      <h2 id="turn-setup-title">${escapeHTML(t("ready"))}</h2>
      <div class="online-form-grid">
        <label class="online-field">
          <span>${escapeHTML(t("chooseSpeaker"))}</span>
          <select id="speaker-select">
            ${participants.map((player) => `<option value="${escapeHTML(player.id)}" ${player.id === speakerId ? "selected" : ""}>${escapeHTML(displayName(player))}</option>`).join("")}
          </select>
        </label>
        <label class="online-field">
          <span>${escapeHTML(t("chooseChecker"))}</span>
          <select id="checker-select">
            ${participants.filter((player) => player.id !== speakerId).map((player) => `<option value="${escapeHTML(player.id)}" ${player.id === checkerId ? "selected" : ""}>${escapeHTML(displayName(player))}</option>`).join("")}
          </select>
        </label>
      </div>
      <div class="online-actions">
        ${canReuse
          ? `<button class="button button-outline" type="button" data-create-round="same" ${busy ? "disabled" : ""}>${escapeHTML(t("nextTurn"))}</button>`
          : ""}
        <button class="button button-primary" type="button" data-create-round="new" ${busy ? "disabled" : ""}>${escapeHTML(t("newRound"))}</button>
      </div>
    </section>`;
  }

  function renderStudy() {
    const round = room.active_round;
    if (!studyList || studyList.round_id !== round.id) {
      return `<section class="online-empty-state">
        <h2>${escapeHTML(t("loading"))}</h2>
        <p>${escapeHTML(t("studyLoadError"))}</p>
        <button class="button button-outline" type="button" data-action="refresh">${escapeHTML(t("retry"))}</button>
      </section>`;
    }
    const countdown = Math.max(0, clockDeadline ? Math.ceil((clockDeadline - Date.now()) / 1000) : studyList.preparation_seconds);
    const canStart = isHost();
    return `<section class="online-phase" aria-labelledby="study-title">
      <div class="online-phase-heading">
        <div>
          <h2 id="study-title">${escapeHTML(t("studyTitle"))}</h2>
          <p>${escapeHTML(t("studyHelp"))}</p>
        </div>
        <div class="online-count"><strong>${studyList.words.length}</strong><span>${escapeHTML(t("remember"))}</span></div>
      </div>
      <div class="online-prompt-line"><span>${escapeHTML(t("topicPrompt"))}:</span> <strong>${escapeHTML(studyList.topic)}</strong></div>
      <div class="online-study-grid">
        ${studyList.words.map((word, index) => `<article class="online-word" style="--card-index:${index}">
          <div class="online-word-title">${escapeHTML(word.german)}</div>
          <div class="online-word-meaning">${escapeHTML(word.english)}</div>
          <p>${escapeHTML(word.example)}</p>
        </article>`).join("")}
      </div>
      <div class="online-study-footer">
        <div>
          <span class="online-clock" data-preparation-clock>${countdown}</span>
          <div><strong>${escapeHTML(t("preparation"))}</strong><small>${escapeHTML(displayName(room.players.find((player) => player.id === round.active_speaker_id) ?? { nickname: "" }))}</small></div>
        </div>
        ${canStart
          ? `<button class="button button-primary" type="button" data-action="start-speaking" ${busy ? "disabled" : ""}>${escapeHTML(t("startSpeaking"))}</button>`
          : `<span class="online-muted">${escapeHTML(t("waitingForHost"))}</span>`}
      </div>
    </section>`;
  }

  function renderSpeaking() {
    const round = room.active_round;
    const speaker = room.players.find((player) => player.id === round.active_speaker_id);
    const activeSpeaker = round.active_speaker_id === session.playerId;
    const authorizedChecker = !activeSpeaker && (
      round.checker_player_id === session.playerId || isHost()
    );
    const checkers = approvedPlayers().filter((player) => player.id !== round.active_speaker_id);
    const remaining = round.status === "paused"
      ? round.remaining_seconds
      : Math.max(0, clockDeadline ? Math.ceil((clockDeadline - Date.now()) / 1000) : round.remaining_seconds);
    return `<section class="online-phase" aria-labelledby="speaking-title">
      <div class="online-phase-heading">
        <div>
          <h2 id="speaking-title">${escapeHTML(t("speakingTitle", { name: speaker ? displayName(speaker) : "" }))}</h2>
          <p>${escapeHTML(t("speakingHelp"))}</p>
        </div>
        <div class="online-live-badge"><span aria-hidden="true"></span>${escapeHTML(t("round", { number: round.sequence }))}</div>
      </div>
      <section class="online-speaking-stage ${remaining <= 30 ? "is-warning" : ""}" aria-label="${escapeHTML(t("speakingTitle", { name: speaker ? displayName(speaker) : "" }))}">
        <div class="online-speaking-copy">
          <span class="online-topic">${escapeHTML(round.topic)} · ${round.word_count} ${escapeHTML(t("wordsUnit"))}</span>
          <h3>${escapeHTML(round.prompt)}</h3>
          <p>${escapeHTML(t("speakingHelp"))}</p>
        </div>
        <div class="online-timer">
          <strong data-speaking-clock>${formatTime(remaining)}</strong>
          <span>${escapeHTML(t("timeLeft"))}</span>
        </div>
      </section>
      <div class="online-actions online-round-controls">
        ${isHost() && checkers.length > 1
          ? `<label class="online-inline-field">
              <span>${escapeHTML(t("checker"))}</span>
              <select id="transfer-checker-select">
                ${checkers.map((player) => `<option value="${escapeHTML(player.id)}" ${player.id === round.checker_player_id ? "selected" : ""}>${escapeHTML(displayName(player))}</option>`).join("")}
              </select>
            </label>
            <button class="button button-outline" type="button" data-action="transfer-checker" ${busy ? "disabled" : ""}>${escapeHTML(t("transferChecker"))}</button>`
          : ""}
        ${isHost() && round.status === "active"
          ? `<button class="button button-outline" type="button" data-action="pause" ${busy ? "disabled" : ""}>${escapeHTML(t("pause"))}</button>`
          : ""}
        ${isHost() && round.status === "paused"
          ? `<button class="button button-outline" type="button" data-action="resume" ${busy ? "disabled" : ""}>${escapeHTML(t("resume"))}</button>`
          : ""}
        ${isHost()
          ? `<button class="button button-primary" type="button" data-action="finish-turn" ${busy ? "disabled" : ""}>${escapeHTML(t("finishTurn"))}</button>`
          : ""}
        ${authorizedChecker
          ? `<button class="button button-outline" type="button" data-action="open-checker" ${busy ? "disabled" : ""}>${escapeHTML(t("openCheck"))}</button>`
          : ""}
      </div>
    </section>`;
  }

  function evaluationButton(word, status, key, label) {
    const selected = word.status === status;
    return `<button type="button" class="online-evaluation ${selected ? "is-selected" : ""}"
      data-evaluation="${status}" data-word-id="${escapeHTML(word.id)}"
      aria-pressed="${selected}" ${busy ? "disabled" : ""}>${escapeHTML(label)}</button>`;
  }

  function renderCheckerPanel() {
    if (!checkerOpen || !checkerState) return "";
    return `<div class="online-check-overlay">
      <section class="online-checker" role="dialog" aria-modal="true" aria-labelledby="checker-title">
        <header class="online-checker-header">
          <div><h2 id="checker-title">${escapeHTML(t("privateCheck"))}</h2><p>${escapeHTML(t("warning"))}</p></div>
          <button class="button button-quiet" type="button" data-action="close-checker">${escapeHTML(t("hideCheck"))}</button>
        </header>
        <div class="online-checker-list">
          ${checkerState.words.map((word) => `<article class="online-check-word" data-word-id="${escapeHTML(word.id)}">
            <div><strong>${escapeHTML(word.german)}</strong><span>${escapeHTML(word.english)}</span></div>
            <p>${escapeHTML(word.example)}</p>
            <div class="online-evaluation-row">
              ${evaluationButton(word, "correct", "correct", t("correct"))}
              ${evaluationButton(word, "incorrect", "incorrect", t("incorrect"))}
              ${evaluationButton(word, "not_used", "not_used", t("notUsed"))}
            </div>
          </article>`).join("")}
        </div>
      </section>
    </div>`;
  }

  function renderResults() {
    const round = room.active_round;
    if (!results || results.round_id !== round.id) {
      return `<section class="online-empty-state">
        <h2>${escapeHTML(t("loading"))}</h2>
        <button class="button button-outline" type="button" data-action="refresh">${escapeHTML(t("retry"))}</button>
      </section>`;
    }
    const speaker = room.players.find((player) => player.id === results.speaker_player_id);
    return `<section class="online-phase" aria-labelledby="results-title">
      <div class="online-phase-heading">
        <div>
          <h2 id="results-title">${escapeHTML(t("results"))}</h2>
          <p>${escapeHTML(speaker ? displayName(speaker) : results.speaker_nickname)} · ${escapeHTML(t("round", { number: results.sequence }))}</p>
        </div>
        <div class="online-result-score"><strong>${results.correct_count}/${results.words.length}</strong><span>${escapeHTML(t("used"))}</span></div>
      </div>
      <div class="online-score-strip">
        <div><span>${escapeHTML(t("used"))}</span><strong>${results.correct_count}</strong></div>
        <div><span>${escapeHTML(t("incorrect"))}</span><strong>${results.incorrect_count}</strong></div>
        <div><span>${escapeHTML(t("notUsed"))}</span><strong>${results.not_used_count}</strong></div>
        <div><span>${escapeHTML(t("completion"))}</span><strong>${results.completion_percent}%</strong></div>
      </div>
      <div class="online-result-list">
        ${results.words.map((word) => `<article class="online-result-word">
          <div><strong>${escapeHTML(word.german)}</strong><span>${escapeHTML(word.english)} · ${escapeHTML(word.example)}</span></div>
          <span class="online-result-status is-${word.status}">${escapeHTML(t(word.status === "correct" ? "correct" : word.status === "incorrect" ? "incorrect" : "notUsed"))}</span>
        </article>`).join("")}
      </div>
      <section class="online-leaderboard" aria-labelledby="scoreboard-title">
        <h3 id="scoreboard-title">${escapeHTML(t("scoreboard"))}</h3>
        ${room.scores.length
          ? room.scores.map((score) => {
            const player = room.players.find((participant) => participant.id === score.player_id);
            return `<div class="online-leaderboard-row">
              <span>${escapeHTML(player ? displayName(player) : t("offline"))}</span>
              <strong>${score.correct_count}/${score.total_words}</strong>
              <small>${score.turns_completed} ${escapeHTML(t("turns"))}</small>
            </div>`;
          }).join("")
          : `<p class="online-muted">${escapeHTML(t("waitingForHost"))}</p>`}
      </section>
      ${isHost() ? renderRoundSetup() : `<p class="online-muted">${escapeHTML(t("waitingForHost"))}</p>`}
    </section>`;
  }

  function renderRoom() {
    if (!room) {
      return `<section class="online-empty-state"><h1>${escapeHTML(t("loading"))}</h1></section>`;
    }
    const player = currentPlayer();
    if (!player) {
      return `<section class="online-alert" role="alert"><p>${escapeHTML(t("sessionExpired"))}</p>
        <button class="button button-outline" type="button" data-action="leave">${escapeHTML(t("leave"))}</button></section>`;
    }
    const activeRound = room.active_round;
    let stage = "";
    if (player.approval_status === "pending") {
      stage = `<section class="online-empty-state"><h2>${escapeHTML(t("waitingApproval"))}</h2><p>${escapeHTML(t("waitingApprovalHelp"))}</p></section>`;
    } else if (activeRound?.status === "study") {
      stage = renderStudy();
    } else if (activeRound?.status === "active" || activeRound?.status === "paused") {
      stage = renderSpeaking();
    } else if (activeRound?.status === "completed") {
      stage = renderResults();
    } else if (isHost()) {
      stage = renderRoundSetup();
    } else {
      stage = `<section class="online-empty-state"><h2>${escapeHTML(t("ready"))}</h2><p>${escapeHTML(t("waitingForHost"))}</p></section>`;
    }
    return `
      ${renderError()}
      <section class="online-room" aria-labelledby="room-title">
        <div class="online-room-heading">
          <div><h1 id="room-title">${escapeHTML(t("room"))}</h1><p>${escapeHTML(room.level)} · ${escapeHTML(room.topic)} · ${room.word_count} ${escapeHTML(t("wordsUnit"))}</p></div>
          <div class="online-room-actions">
            ${isHost() && (!activeRound || activeRound.status === "completed")
              ? `<button class="button button-quiet" type="button" data-action="close-room">${escapeHTML(t("closeRoom"))}</button>`
              : ""}
            <button class="button button-quiet" type="button" data-action="refresh">${escapeHTML(t("refresh"))}</button>
            <button class="button button-quiet" type="button" data-action="leave">${escapeHTML(t("leave"))}</button>
          </div>
        </div>
        ${renderInvite()}
        <section class="online-players" aria-labelledby="players-title">
          <h2 id="players-title">${escapeHTML(t("players"))}</h2>
          ${renderPlayers()}
        </section>
        ${stage}
      </section>
      ${renderCheckerPanel()}
    `;
  }

  function render() {
    document.documentElement.lang = selectedLanguage();
    document.documentElement.dir = selectedLanguage() === "ar" ? "rtl" : "ltr";
    if (languagePicker) languagePicker.value = selectedLanguage();
    const localLink = document.querySelector("#local-game-link");
    if (localLink) localLink.textContent = t("localGame");
    app.innerHTML = session ? renderRoom() : renderHome();
    if (busy) setBusy(true);
    startClock();
  }

  function updateClockElements() {
    const round = room?.active_round;
    const remaining = round?.status === "paused"
      ? round.remaining_seconds
      : clockDeadline
        ? Math.max(0, Math.ceil((clockDeadline - Date.now()) / 1000))
        : clockRemaining;
    const speaking = app.querySelector("[data-speaking-clock]");
    if (speaking) speaking.textContent = formatTime(remaining);
    const prep = app.querySelector("[data-preparation-clock]");
    if (prep) prep.textContent = String(
      clockDeadline ? Math.max(0, Math.ceil((clockDeadline - Date.now()) / 1000)) : remaining
    );
    const stage = app.querySelector(".online-speaking-stage");
    if (stage) stage.classList.toggle("is-warning", remaining > 0 && remaining <= 30);
  }

  function stopClock() {
    if (clockTimer !== null) {
      window.clearInterval(clockTimer);
      clockTimer = null;
    }
  }

  function startClock() {
    stopClock();
    if (!room?.active_round || !["study", "active", "paused"].includes(room.active_round.status)) return;
    clockTimer = window.setInterval(updateClockElements, 500);
    updateClockElements();
  }

  function resetClockFromRoom(snapshot) {
    const round = snapshot.active_round;
    if (!round || !["study", "active", "paused"].includes(round.status)) {
      clockDeadline = null;
      clockRemaining = 0;
      return;
    }
    clockRemaining = round.status === "study"
      ? round.preparation_remaining_seconds
      : round.remaining_seconds;
    clockDeadline = round.status === "paused"
      ? null
      : Date.now() + clockRemaining * 1000;
  }

  async function loadRoom() {
    if (!session) return;
    const snapshot = await api.getRoom(session.roomId, session.token);
    room = snapshot;
    resetClockFromRoom(snapshot);
    const round = snapshot.active_round;
    studyList = null;
    results = null;
    const player = currentPlayer();
    if (round?.status === "study" && player?.approval_status === "approved") {
      studyList = await api.getStudyList(session.roomId, round.id, session.token);
      clockRemaining = studyList.preparation_seconds;
      clockDeadline = Date.now() + studyList.preparation_seconds * 1000;
    } else if (round?.status === "completed" && player?.approval_status === "approved") {
      results = await api.getResults(session.roomId, round.id, session.token);
    }
    if (!round || round.status !== "active" && round.status !== "paused") {
      checkerState = null;
      checkerOpen = false;
    }
    pageError = "";
    render();
  }

  async function refreshRoom() {
    if (!session || busy) return;
    try {
      await loadRoom();
    } catch (error) {
      if (error instanceof api.ApiError && [401, 403, 410].includes(error.status)) {
        clearSession();
        pageError = error.status === 401 ? t("sessionExpired") : errorMessage(error);
        render();
        return;
      }
      showError(error);
    }
  }

  function scheduleRefresh() {
    if (refreshTimer) window.clearTimeout(refreshTimer);
    refreshTimer = window.setTimeout(() => {
      refreshTimer = null;
      void refreshRoom();
    }, 100);
  }

  function disconnectSocket() {
    manuallyDisconnected = true;
    if (reconnectTimer) {
      window.clearTimeout(reconnectTimer);
      reconnectTimer = null;
    }
    if (socket) {
      socket.onclose = null;
      socket.close();
      socket = null;
    }
  }

  async function connectSocket() {
    if (!session || socket?.readyState === WebSocket.OPEN || socket?.readyState === WebSocket.CONNECTING) return;
    manuallyDisconnected = false;
    try {
      const response = await api.createWebSocketTicket(session.roomId, session.token);
      const connection = new WebSocket(api.websocketUrl(session.roomId, response.ticket));
      socket = connection;
      connection.onopen = () => {
        reconnectDelay = 1000;
      };
      connection.onmessage = (event) => {
        let message;
        try {
          message = JSON.parse(event.data);
        } catch {
          showError(new Error("Invalid WebSocket event"));
          return;
        }
        if (message.type === "room_snapshot") {
          scheduleRefresh();
        } else {
          if (message.type === "room_closed") {
            clearSession();
            pageError = t("roomClosed");
            render();
            return;
          }
          if (message.type === "checker_transferred" && message.payload?.checker_player_id !== session.playerId) {
            if (currentPlayer()?.role !== "admin") {
              checkerState = null;
              checkerOpen = false;
            }
          }
          scheduleRefresh();
        }
      };
      connection.onerror = () => {
        if (!manuallyDisconnected) showToast(t("networkError"));
      };
      connection.onclose = () => {
        if (socket === connection) socket = null;
        if (session && !manuallyDisconnected) {
          reconnectTimer = window.setTimeout(() => {
            reconnectTimer = null;
            void connectSocket();
          }, reconnectDelay);
          reconnectDelay = Math.min(30000, reconnectDelay * 2);
        }
      };
    } catch (error) {
      if (error instanceof api.ApiError && (error.status === 401 || error.status === 403)) {
        showError(error);
        return;
      }
      showToast(errorMessage(error));
      if (session && !manuallyDisconnected) {
        reconnectTimer = window.setTimeout(() => {
          reconnectTimer = null;
          void connectSocket();
        }, reconnectDelay);
        reconnectDelay = Math.min(30000, reconnectDelay * 2);
      }
    }
  }

  function invitationToken(value) {
    const trimmed = value.trim();
    try {
      const url = new URL(trimmed, window.location.href);
      const queryToken = url.searchParams.get("join");
      if (queryToken) return queryToken;
      const pathMatch = url.pathname.match(/\/join\/([^/]+)/);
      if (pathMatch) return decodeURIComponent(pathMatch[1]);
    } catch {
      return trimmed;
    }
    return trimmed;
  }

  function saveNewSession(response, language, invitationUrl = "") {
    session = {
      roomId: response.room_id,
      playerId: response.player_id,
      token: response.access_token,
      language,
      invitationUrl
    };
    setLanguage(language);
    saveSession();
  }

  async function handleCreateRoom(event) {
    event.preventDefault();
    if (busy) return;
    setBusy(true);
    pageError = "";
    if (!(event.target instanceof HTMLFormElement)) {
      setBusy(false);
      showError(new TypeError("Room creation must be submitted from a form"));
      return;
    }
    const formData = new FormData(event.target);
    try {
      const response = await api.createRoom({
        nickname: String(formData.get("nickname") || "").trim(),
        display_name: String(formData.get("display_name") || "").trim() || null,
        language: String(formData.get("language")),
        level: String(formData.get("level")),
        topic: String(formData.get("topic")),
        word_count: Number(formData.get("word_count")),
        duration_minutes: Number(formData.get("duration_minutes"))
      });
      saveNewSession(response, String(formData.get("language")), response.invitation_url);
      await loadRoom();
      void connectSocket();
    } catch (error) {
      showError(error);
    } finally {
      setBusy(false);
      render();
    }
  }

  async function handleJoinRoom(event) {
    event.preventDefault();
    if (busy) return;
    setBusy(true);
    pageError = "";
    if (!(event.target instanceof HTMLFormElement)) {
      setBusy(false);
      showError(new TypeError("Room joining must be submitted from a form"));
      return;
    }
    const formData = new FormData(event.target);
    try {
      const token = invitationToken(String(formData.get("invite") || ""));
      if (!token || token.length < 20) {
        throw new Error(t("invalidInput"));
      }
      const response = await api.joinRoom(token, {
        nickname: String(formData.get("nickname") || "").trim(),
        display_name: String(formData.get("display_name") || "").trim() || null,
        language: String(formData.get("language"))
      });
      saveNewSession(response, String(formData.get("language")));
      window.history.replaceState(null, "", window.location.pathname);
      await loadRoom();
      void connectSocket();
    } catch (error) {
      showError(error);
    } finally {
      setBusy(false);
      render();
    }
  }

  async function createRound(mode) {
    if (busy || !room) return;
    const speakerId = document.querySelector("#speaker-select")?.value;
    const checkerId = document.querySelector("#checker-select")?.value;
    if (!speakerId || !checkerId || speakerId === checkerId) {
      showError(new Error(t("invalidInput")));
      return;
    }
    setBusy(true);
    try {
      const latestRound = room.active_round;
      const payload = {
        speaker_player_id: speakerId,
        checker_player_id: checkerId
      };
      if (mode === "same" && latestRound?.challenge_round_id) {
        payload.challenge_round_id = latestRound.challenge_round_id;
      }
      await api.createRound(session.roomId, session.token, payload);
      await loadRoom();
    } catch (error) {
      showError(error);
    } finally {
      setBusy(false);
      render();
    }
  }

  async function withAction(action) {
    if (busy || !session || !room) return;
    const round = room.active_round;
    setBusy(true);
    try {
      if (action === "start-speaking" && round) {
        await api.startSpeaking(session.roomId, round.id, session.token);
      } else if (action === "transfer-checker" && round) {
        const checkerId = document.querySelector("#transfer-checker-select")?.value;
        if (!checkerId) throw new Error(t("invalidInput"));
        await api.transferChecker(session.roomId, round.id, session.token, checkerId);
      } else if ((action === "pause" || action === "resume") && round) {
        await api.updateTimer(session.roomId, round.id, session.token, action);
      } else if (action === "finish-turn" && round) {
        await api.finishRound(session.roomId, round.id, session.token);
      }
      await loadRoom();
    } catch (error) {
      showError(error);
    } finally {
      setBusy(false);
      render();
    }
  }

  async function updatePlayerDecision(button) {
    if (busy) return;
    setBusy(true);
    try {
      room = await api.decidePlayer(
        session.roomId,
        session.token,
        button.dataset.playerId,
        button.dataset.playerDecision
      );
      pageError = "";
      render();
    } catch (error) {
      showError(error);
    } finally {
      setBusy(false);
      render();
    }
  }

  async function removePlayer(button) {
    if (busy || !window.confirm(t("removePlayerConfirm"))) return;
    setBusy(true);
    try {
      room = await api.removePlayer(session.roomId, session.token, button.dataset.playerRemove);
      pageError = "";
    } catch (error) {
      showError(error);
    } finally {
      setBusy(false);
      render();
    }
  }

  async function closeRoom() {
    if (busy || !window.confirm(t("closeRoomConfirm"))) return;
    setBusy(true);
    try {
      await api.closeRoom(session.roomId, session.token);
      clearSession();
      pageError = t("roomClosed");
    } catch (error) {
      showError(error);
    } finally {
      setBusy(false);
      render();
    }
  }

  async function openChecker() {
    if (!room?.active_round || busy) return;
    setBusy(true);
    try {
      checkerState = await api.getCheckerState(session.roomId, room.active_round.id, session.token);
      checkerOpen = true;
      pageError = "";
      render();
    } catch (error) {
      showError(error, t("checkerLoadError"));
    } finally {
      setBusy(false);
      render();
      if (checkerOpen) app.querySelector("[data-evaluation]")?.focus({ preventScroll: true });
    }
  }

  async function updateEvaluation(button) {
    if (busy || !room?.active_round) return;
    setBusy(true);
    let nextWordId = "";
    try {
      const currentIndex = checkerState?.words.findIndex((word) => word.id === button.dataset.wordId) ?? -1;
      const nextWord = currentIndex >= 0 ? checkerState.words[currentIndex + 1] : undefined;
      checkerState = await api.updateEvaluation(
        session.roomId,
        room.active_round.id,
        session.token,
        button.dataset.wordId,
        button.dataset.evaluation
      );
      nextWordId = nextWord?.id ?? "";
      pageError = "";
    } catch (error) {
      showError(error);
    } finally {
      setBusy(false);
      render();
      if (checkerOpen && nextWordId) {
        requestAnimationFrame(() => {
          const nextCard = [...app.querySelectorAll(".online-check-word")]
            .find((card) => card.dataset.wordId === nextWordId);
          if (!nextCard) return;
          const behavior = window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth";
          nextCard.scrollIntoView({ block: "nearest", behavior });
          nextCard.querySelector("[data-evaluation]")?.focus({ preventScroll: true });
        });
      }
    }
  }

  async function copyInvitation() {
    const linkInput = document.querySelector("#invite-link");
    if (!linkInput) return;
    linkInput.focus();
    linkInput.select();
    try {
      if (!navigator.clipboard?.writeText) throw new Error("Clipboard API unavailable");
      await navigator.clipboard.writeText(linkInput.value);
      showToast(t("copied"));
    } catch {
      showToast(t("copyError"));
    }
  }

  async function changeLanguage(language) {
    const previous = selectedLanguage();
    setLanguage(language);
    if (!session) {
      render();
      return;
    }
    session.language = language;
    saveSession();
    try {
      await api.updateLanguage(session.roomId, session.token, language);
      await loadRoom();
      pageError = "";
    } catch (error) {
      setLanguage(previous);
      session.language = previous;
      saveSession();
      showError(error);
      return;
    }
    render();
  }

  function handleClick(event) {
    const removeButton = event.target.closest("[data-player-remove]");
    if (removeButton) {
      void removePlayer(removeButton);
      return;
    }
    const decision = event.target.closest("[data-player-decision]");
    if (decision) {
      void updatePlayerDecision(decision);
      return;
    }
    const evaluation = event.target.closest("[data-evaluation]");
    if (evaluation) {
      void updateEvaluation(evaluation);
      return;
    }
    const roundButton = event.target.closest("[data-create-round]");
    if (roundButton) {
      void createRound(roundButton.dataset.createRound);
      return;
    }
    const button = event.target.closest("[data-action]");
    if (!button) return;
    const action = button.dataset.action;
    if (action === "refresh") void refreshRoom();
    else if (action === "copy-invite") void copyInvitation();
    else if (action === "close-room") void closeRoom();
    else if (action === "start-speaking" || action === "pause" || action === "resume" || action === "finish-turn" || action === "transfer-checker") {
      void withAction(action);
    } else if (action === "open-checker") {
      void openChecker();
    } else if (action === "close-checker") {
      checkerOpen = false;
      checkerState = null;
      render();
    } else if (action === "leave") {
      clearSession();
      pageError = "";
      window.history.replaceState(null, "", window.location.pathname);
      render();
    }
  }

  function handleKeydown(event) {
    if (event.key === "Escape" && checkerOpen) {
      checkerOpen = false;
      checkerState = null;
      render();
      return;
    }
    const dialog = app.querySelector(".online-checker");
    if (!dialog || event.key !== "Tab") return;
    const focusable = [...dialog.querySelectorAll("button:not(:disabled)")];
    if (!focusable.length) return;
    const first = focusable[0];
    const last = focusable[focusable.length - 1];
    if (event.shiftKey && document.activeElement === first) {
      event.preventDefault();
      last.focus();
    } else if (!event.shiftKey && document.activeElement === last) {
      event.preventDefault();
      first.focus();
    }
  }

  async function handleLanguageChange(event) {
    if (event.target !== languagePicker) return;
    await changeLanguage(languagePicker.value);
  }

  document.addEventListener("submit", (event) => {
    if (event.target.matches("#create-room-form")) void handleCreateRoom(event);
    else if (event.target.matches("#join-room-form")) void handleJoinRoom(event);
  });
  document.addEventListener("click", handleClick);
  document.addEventListener("keydown", handleKeydown);
  languagePicker.addEventListener("change", handleLanguageChange);
  document.addEventListener("change", (event) => {
    if (event.target.id === "speaker-select" && room) {
      const checkerSelect = document.querySelector("#checker-select");
      const nextChecker = approvedPlayers().find((player) => player.id !== event.target.value);
      if (checkerSelect && nextChecker) checkerSelect.value = nextChecker.id;
    }
  });

  if (session) setLanguage(session.language);
  else setLanguage(selectedLanguage());
  render();
  if (session) {
    void refreshRoom();
    void connectSocket();
  }
})();
