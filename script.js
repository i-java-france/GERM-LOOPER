const { topics, vocabulary } = window.WORT_DUELL_WORDS;

const STORAGE_KEY = "wort-duell-game-v1";
const PREPARATION_SECONDS = 30;
const RELATED_TOPICS = {
  Alltag: ["Alltag", "Familie", "Essen"],
  Freundschaft: ["Freundschaft", "Liebe", "Freizeit"],
  Arbeit: ["Arbeit", "Alltag", "Reisen"],
  Liebe: ["Liebe", "Freundschaft", "Familie"],
  Reisen: ["Reisen", "Freizeit", "Alltag"],
  Familie: ["Familie", "Alltag", "Essen"],
  Essen: ["Essen", "Alltag", "Freizeit"],
  Freizeit: ["Freizeit", "Freundschaft", "Reisen"]
};
const PROMPTS = {
  Alltag: "Was wäre dein perfekter freier Tag?",
  Freundschaft: "Was macht eine richtig gute Freundschaft aus?",
  Arbeit: "Wie sieht ein Arbeitstag aus, auf den du dich freust?",
  Liebe: "Woran merkt man, dass zwei Menschen gut zusammenpassen?",
  Reisen: "Wohin würdest du reisen und was würdest du dort erleben?",
  Familie: "Welche Tradition sollte jede Familie haben?",
  Essen: "Beschreibe dein perfektes Essen mit Freunden.",
  Freizeit: "Wie verbringst du einen Tag, an dem du ganz frei entscheiden kannst?"
};
const ROUTE_PHASES = ["home", "study", "challenge", "turnReview", "results"];

const app = document.querySelector("#app");
const routeTrack = document.querySelector("#route-track");
const saveState = document.querySelector("#save-state");
const saveStateText = document.querySelector("#save-state-text");
const toast = document.querySelector("#toast");

let timerInterval = null;
let toastTimeout = null;
let storageError = "";
let state = readSavedState();

function freshState(settings = {}) {
  return {
    version: 1,
    phase: "home",
    resumePhase: null,
    settings: {
      players: ["", ""],
      level: "A1",
      topic: "Zufälliges Thema",
      count: 8,
      minutes: 2,
      ...settings
    },
    roundTopic: null,
    prompt: null,
    words: [],
    scores: [[], []],
    turnIndex: 0,
    clock: {
      kind: null,
      remaining: 0,
      deadline: null,
      paused: true
    },
    finishedByTimeout: false
  };
}

function readSavedState() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return freshState();
    const saved = JSON.parse(raw);
    if (
      saved?.version !== 1 ||
      !Array.isArray(saved.settings?.players) ||
      !Array.isArray(saved.words) ||
      !Array.isArray(saved.scores) ||
      !ROUTE_PHASES.concat("turnReview").includes(saved.phase)
    ) {
      throw new Error("The saved game has an unsupported format.");
    }
    return {
      ...freshState(saved.settings),
      ...saved,
      settings: { ...freshState().settings, ...saved.settings },
      clock: { ...freshState().clock, ...saved.clock }
    };
  } catch (error) {
    storageError = error instanceof Error
      ? `Saved game could not be restored: ${error.message}`
      : "Saved game could not be restored.";
    return freshState();
  }
}

function saveGame() {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    storageError = "";
  } catch (error) {
    storageError = error instanceof Error
      ? `Could not save this game: ${error.message}`
      : "Could not save this game in this browser.";
  }
  updateSaveStatus();
}

function updateSaveStatus() {
  const isError = Boolean(storageError);
  saveState.classList.toggle("is-error", isError);
  saveState.setAttribute("aria-label", isError ? storageError : "Game saved on this device");
  saveStateText.textContent = isError ? "Save unavailable in this browser" : "Saved on this device";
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

function arrowIcon() {
  return `<svg class="button-arrow" viewBox="0 0 20 20" aria-hidden="true">
    <path d="M3.5 10h12m-5-5 5 5-5 5" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/>
  </svg>`;
}

function shuffle(items) {
  const copy = [...items];
  for (let index = copy.length - 1; index > 0; index -= 1) {
    const swapIndex = Math.floor(Math.random() * (index + 1));
    [copy[index], copy[swapIndex]] = [copy[swapIndex], copy[index]];
  }
  return copy;
}

function getWordPool(level, selectedTopic) {
  const targetTopic = selectedTopic === "Zufälliges Thema"
    ? topics[Math.floor(Math.random() * topics.length)]
    : selectedTopic;
  const includedTopics = RELATED_TOPICS[targetTopic] ?? [targetTopic];
  const seen = new Set();
  const pool = vocabulary.filter((word) => {
    if (word.level !== level || !includedTopics.includes(word.topic)) return false;
    const key = word.de.trim().toLocaleLowerCase("de");
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
  return { targetTopic, pool };
}

function makeChallenge(settings) {
  const { targetTopic, pool } = getWordPool(settings.level, settings.topic);
  if (pool.length < Number(settings.count)) {
    showToast(`Für ${settings.level} und ${targetTopic} fehlen noch passende Wörter.`);
    return false;
  }
  state = {
    ...freshState(settings),
    phase: "study",
    roundTopic: targetTopic,
    prompt: PROMPTS[targetTopic],
    words: shuffle(pool).slice(0, Number(settings.count)).map((word, index) => ({
      ...word,
      roundWordId: `${index}-${word.id}`
    })),
    scores: [[], []],
    turnIndex: 0,
    clock: {
      kind: "prep",
      remaining: PREPARATION_SECONDS,
      deadline: Date.now() + PREPARATION_SECONDS * 1000,
      paused: false
    }
  };
  saveGame();
  render();
  return true;
}

function phaseIndex(phase = state.phase) {
  if (phase === "home") return 0;
  if (phase === "study") return 1;
  if (phase === "challenge") return 2;
  return 3;
}

function renderTopRoute() {
  const active = phaseIndex();
  const stops = ["Setup", "Study", "Speak", "Reveal"];
  routeTrack.innerHTML = stops.map((label, index) => {
    const status = index < active ? "is-complete" : index === active ? "is-active" : "";
    return `<span class="route-stop ${status}" style="--stop-index:${index}" aria-label="${label}${index === active ? ", current stage" : ""}"></span>`;
  }).join("");
  routeTrack.style.setProperty("--route-fraction", String(active / 3));
}

function routeRibbon(activeIndex) {
  const labels = ["Prepare", "Remember", "Speak", "Reveal"];
  return `<ol class="route-ribbon" aria-label="Game stages">${labels.map((label, index) => `
    <li class="${index < activeIndex ? "is-done" : ""} ${index === activeIndex ? "is-active" : ""}"${index === activeIndex ? ' aria-current="step"' : ""}>
      <span class="station" aria-hidden="true">${index + 1}</span><span>${label}</span>
    </li>`).join("")}</ol>`;
}

function namesFromState() {
  return state.settings.players.map((name, index) => name || `Spieler ${index + 1}`);
}

function renderHome() {
  const [playerOne, playerTwo] = state.settings.players;
  const canResume = Boolean(state.resumePhase && state.words.length);
  return `
    <section class="setup-layout" aria-labelledby="home-title">
      <div class="setup-intro">
        <h1 id="home-title">Merken.<br>Sprechen.<br>Punkten.</h1>
        <p class="lede">Einmal gut einprägen. Dann ist die Wortliste weg. Wer bringt mehr Wörter ganz natürlich ins Gespräch?</p>
        <div class="route-art" aria-hidden="true">
          <span class="route-art-stop"></span><span class="route-art-stop"></span>
          <span class="route-art-stop is-hot"></span><span class="route-art-stop"></span>
          <span class="route-art-stop"></span>
          <span class="route-art-label">Start</span><span class="route-art-label">Merken</span>
          <span class="route-art-label">Sprechen</span><span class="route-art-label">Punkten</span>
          <span class="route-art-label">Ziel</span>
        </div>
      </div>
      <form class="setup-form" id="setup-form">
        <div class="form-title">
          <div>
            <h2>Wer spielt mit?</h2>
          </div>
          <span class="station-badge" aria-hidden="true">2×</span>
        </div>
        <div class="field-grid">
          <div class="field">
            <label for="player-one">Spieler:in 1</label>
            <input id="player-one" name="playerOne" type="text" maxlength="24" autocomplete="given-name" placeholder="z. B. Alex" value="${escapeHTML(playerOne)}" required>
          </div>
          <div class="field">
            <label for="player-two">Spieler:in 2</label>
            <input id="player-two" name="playerTwo" type="text" maxlength="24" autocomplete="given-name" placeholder="z. B. Sam" value="${escapeHTML(playerTwo)}" required>
          </div>
          <div class="field">
            <label for="level">Deutschlevel</label>
            <select id="level" name="level">
              ${["A1", "A2", "B1", "B2"].map((level) => `<option value="${level}" ${state.settings.level === level ? "selected" : ""}>${level}</option>`).join("")}
            </select>
          </div>
          <div class="field">
            <label for="topic">Thema</label>
            <select id="topic" name="topic">
              ${["Alltag", "Freundschaft", "Arbeit", "Liebe", "Reisen", "Familie", "Essen", "Freizeit", "Zufälliges Thema"].map((topic) => `<option value="${topic}" ${state.settings.topic === topic ? "selected" : ""}>${topic}</option>`).join("")}
            </select>
          </div>
          <div class="field">
            <label for="word-count">Wörter pro Runde</label>
            <select id="word-count" name="count">
              ${[8, 10, 12, 14].map((count) => `<option value="${count}" ${Number(state.settings.count) === count ? "selected" : ""}>${count} Wörter</option>`).join("")}
            </select>
          </div>
          <div class="field">
            <label for="minutes">Sprechzeit</label>
            <select id="minutes" name="minutes">
              ${[1, 2, 3, 5].map((minutes) => `<option value="${minutes}" ${Number(state.settings.minutes) === minutes ? "selected" : ""}>${minutes} ${minutes === 1 ? "Minute" : "Minuten"}</option>`).join("")}
            </select>
          </div>
        </div>
        <p class="form-error" id="form-error" role="alert" hidden></p>
        <button class="button button-primary button-wide" type="submit">
          <span>GENERATE WORDS</span>${arrowIcon()}
        </button>
        ${canResume ? `
          <div class="resume-strip">
            <p>Deine Runde wartet. ${escapeHTML(state.words.length)} Wörter sind bereit.</p>
            <button class="button button-outline" type="button" data-action="resume">Runde fortsetzen</button>
          </div>` : ""}
      </form>
      <div class="online-home-link">
        <p>Online mit Freund:innen spielen?</p>
        <a class="button button-outline" href="online.html">Online-Raum öffnen <span aria-hidden="true">→</span></a>
      </div>
    </section>
  `;
}

function wordCard(word, index, mode = "study", usedSet = new Set()) {
  const statusClass = mode === "review"
    ? usedSet.has(word.roundWordId) ? "is-used" : "is-missed"
    : "";
  return `<article class="word-card ${statusClass}" style="--card-index:${index}">
    <div>
      <div class="word-german">${escapeHTML(word.de)}</div>
      <span class="word-english">${escapeHTML(word.en)}</span>
    </div>
    <p class="word-example"><strong>Zum Beispiel:</strong> ${escapeHTML(word.example)}</p>
  </article>`;
}

function speakerIndex() {
  return state.turnIndex % 2;
}

function currentUsedWords() {
  return new Set(state.scores[speakerIndex()] ?? []);
}

function funnyScoreMessage(score, total) {
  const percentage = total ? score / total : 0;
  if (percentage >= 0.8) return "Wort-Meister! Du bist eine Maschine! Sehr stark. 🚀";
  if (percentage >= 0.55) return "Nicht schlecht — dein Deutsch hat heute Rückenwind. 😎";
  if (percentage >= 0.3) return "Da geht noch was. Dein Deutsch braucht vielleicht einen Kaffee. ☕";
  return "Die Wörter waren kurz auf Urlaub. Nächste Runde schnappst du sie dir! 😂";
}

function renderStudy() {
  const player = namesFromState()[speakerIndex()];
  const isSecondPlayer = state.turnIndex === 1;
  const remaining = Math.max(0, state.clock.remaining);
  const heading = isSecondPlayer ? `Jetzt ist ${escapeHTML(player)} dran.` : "Prägt sie euch ein.";
  return `
    <section aria-labelledby="study-title">
      ${routeRibbon(1)}
      <div class="phase-header">
        <div>
          <h1 id="study-title">${heading}</h1>
          <p class="lede">${isSecondPlayer ? "Die Wortliste ist für euch beide gleich. Jetzt darf " + escapeHTML(player) + " noch einmal in Ruhe schauen." : "Schaut euch die Wörter gemeinsam an. Beim Sprechen verschwinden sie — dann zählt euer Gedächtnis."}</p>
        </div>
        <div class="phase-count" aria-label="${state.words.length} Wörter merken">
          <strong>${state.words.length}</strong><span>Wörter merken</span>
        </div>
      </div>
      <div class="word-grid">${state.words.map((word, index) => wordCard(word, index)).join("")}</div>
      <div class="study-control">
        <div class="prep-status">
          <span class="prep-clock" data-prep-clock>${remaining}</span>
          <p><strong>${remaining > 0 ? "Vorbereitungszeit" : "Bereit, wenn ihr es seid"}</strong>${remaining > 0 ? "Die Sekunden laufen — ihr könnt jederzeit starten." : "Alles eingeprägt? Der Sprecher kann übernehmen."}</p>
        </div>
        <div class="study-buttons">
          ${remaining > 0 ? `<button class="button button-outline" type="button" data-action="toggle-clock">${state.clock.paused ? "Vorbereitung fortsetzen" : "Pause"}</button>` : ""}
          <button class="button button-primary" type="button" data-action="start-speaking">Sprechen starten ${arrowIcon()}</button>
        </div>
      </div>
      <p class="study-foot">Thema: <strong>${escapeHTML(state.roundTopic)}</strong> · ${state.settings.minutes} ${Number(state.settings.minutes) === 1 ? "Minute" : "Minuten"} Sprechzeit pro Person · Gespeichert in diesem Browser</p>
      <div class="review-actions">
        <button class="button button-outline" type="button" data-action="new-words">Neue Wörter mischen</button>
        <button class="button button-quiet" type="button" data-action="remove-list">Wortliste entfernen</button>
      </div>
    </section>
  `;
}

function renderChecker() {
  const used = currentUsedWords();
  return `<div class="check-overlay" data-check-overlay>
    <section class="check-panel" role="dialog" aria-modal="true" aria-labelledby="check-title">
      <div class="check-panel-head">
        <div>
          <h2 id="check-title">Wort-Check</h2>
          <p>${escapeHTML(namesFromState()[speakerIndex()])} spricht gerade. Nur für die zuhörende Person.</p>
        </div>
        <button class="button button-quiet" type="button" data-action="close-checker" aria-label="Wort-Check schließen">Schließen ×</button>
      </div>
      <div class="listener-warning">
        <span class="listener-warning-mark" aria-hidden="true">!</span>
        <span>NUR FÜR ZUHÖRENDE — bitte vom Sprecher abwenden. Diese Liste enthält die Wörter der aktiven Runde.</span>
      </div>
      <div class="check-list" id="check-list">
        ${state.words.map((word) => {
          const checked = used.has(word.roundWordId);
          return `<label class="check-item ${checked ? "is-checked" : ""}">
            <input type="checkbox" data-word-check="${escapeHTML(word.roundWordId)}" ${checked ? "checked" : ""}>
            <span>${escapeHTML(word.de)}<small>${escapeHTML(word.en)}</small></span>
          </label>`;
        }).join("")}
      </div>
      <div class="check-panel-foot">
        <span>Abhaken, wenn natürlich und richtig verwendet.</span>
        <button class="button button-primary" type="button" data-action="close-checker">Fertig</button>
      </div>
    </section>
  </div>`;
}

function renderChallenge(showChecker = false) {
  const index = speakerIndex();
  const player = namesFromState()[index];
  const roundNumber = state.turnIndex + 1;
  const totalSeconds = Number(state.settings.minutes) * 60;
  const remaining = Math.max(0, state.clock.remaining);
  const progress = totalSeconds ? (remaining / totalSeconds) * 100 : 0;
  const timerState = remaining === 0 ? "is-expired" : remaining <= 30 ? "is-warning" : "";
  return `
    <section aria-labelledby="challenge-title">
      ${routeRibbon(2)}
      <div class="phase-header">
        <div>
          <h1 id="challenge-title">Dein Zug, ${escapeHTML(player)}.</h1>
          <p class="round-context">Runde ${roundNumber} · ${escapeHTML(state.roundTopic)}</p>
          <p class="lede">Sprich frei auf Deutsch. Denk an die Wörter — die Liste ist jetzt weg.</p>
        </div>
      </div>
      <div class="challenge-layout">
        <div>
          <section class="speaker-stage ${timerState}" aria-label="Sprechbereich">
            <div>
              <div class="speaker-route"><span class="station" aria-hidden="true"></span><span>${escapeHTML(player)} am Wort-Bahnhof</span></div>
              <h2 class="speaker-name">${escapeHTML(player)}</h2>
              <span class="challenge-topic">${escapeHTML(state.roundTopic)} · ${state.words.length} Wörter im Kopf behalten</span>
              <p class="challenge-prompt">${escapeHTML(state.prompt)}</p>
              <p class="challenge-guidance">Erzähl eine Geschichte, gib einen Tipp oder spinne einfach drauflos. Hauptsache: auf Deutsch!</p>
            </div>
            <div class="timer-block ${timerState}" data-timer-block>
              <div class="timer-readout">
                <strong class="timer-value" data-timer-value>${formatTime(remaining)}</strong>
                <span class="timer-unit">verbleibend</span>
              </div>
              <div class="timer-track" role="progressbar" aria-label="Verbleibende Sprechzeit" aria-valuemin="0" aria-valuemax="${totalSeconds}" aria-valuenow="${remaining}">
                <span data-timer-progress style="transform:scaleX(${progress / 100})"></span>
              </div>
              <p class="sr-only" aria-live="polite" data-timer-announcement></p>
            </div>
          </section>
          <div class="challenge-controls">
            <button class="button button-outline" type="button" data-action="toggle-clock">${state.clock.paused ? "Fortsetzen" : "Pause"}</button>
            <button class="button button-primary" type="button" data-action="finish-turn">Zug beenden</button>
            <span class="spacer"></span>
            <button class="button button-quiet" type="button" data-action="home">Zum Start</button>
          </div>
        </div>
        <aside class="challenge-aside" aria-label="Hinweise für die zuhörende Person">
          <div>
            <div class="turn-marker"><span class="turn-marker-dot" aria-hidden="true"></span>Du hörst zu</div>
            <h2>Ohren auf!</h2>
            <p>Markiere nur Wörter, die natürlich und korrekt im Satz vorkommen.</p>
          </div>
          <div class="aside-score">
            <span>Aktiver Zug</span>
            <strong>${roundNumber} / 2</strong>
          </div>
        </aside>
      </div>
      <div class="private-check">
        <p><strong>Abhaken, ohne zu verraten.</strong> Die Liste bleibt verborgen, bis die zuhörende Person sie öffnet.</p>
        <button class="button button-outline" type="button" data-action="open-checker">Listener-Check öffnen</button>
      </div>
    </section>
  ` + (showChecker ? renderChecker() : "");
}

function formatTime(seconds) {
  const safe = Math.max(0, Math.floor(seconds));
  const minutes = Math.floor(safe / 60).toString().padStart(2, "0");
  const remainder = (safe % 60).toString().padStart(2, "0");
  return `${minutes}:${remainder}`;
}

function renderTurnReview() {
  const index = speakerIndex();
  const used = currentUsedWords();
  const total = state.words.length;
  const score = used.size;
  const missed = total - score;
  const isLastTurn = state.turnIndex === 1;
  const player = namesFromState()[index];
  return `
    <section aria-labelledby="review-title">
      ${routeRibbon(3)}
      <div class="phase-header">
        <div>
          <h1 id="review-title">${escapeHTML(player)} hat geliefert.</h1>
          <p class="lede">${escapeHTML(funnyScoreMessage(score, total))}</p>
        </div>
        <div class="phase-count"><strong>${score}/${total}</strong><span>Wörter genutzt</span></div>
      </div>
      <div class="review-summary" aria-label="Ergebnis für ${escapeHTML(player)}">
        <div class="summary-cell"><span>Richtig verwendet</span><strong>${score}</strong></div>
        <div class="summary-cell"><span>Noch nicht gehört</span><strong>${missed}</strong></div>
        <div class="summary-cell"><span>Trefferquote</span><strong>${total ? Math.round((score / total) * 100) : 0}%</strong></div>
      </div>
      <div class="review-word-list" aria-label="Alle Wörter und ihr Status">
        ${state.words.map((word) => {
          const wasUsed = used.has(word.roundWordId);
          return `<article class="review-word">
            <div><strong>${escapeHTML(word.de)}</strong><span>${escapeHTML(word.en)} · ${escapeHTML(word.example)}</span></div>
            <span class="word-status ${wasUsed ? "is-used" : "is-missed"}">${wasUsed ? "✓ Verwendet" : "– Verpasst"}</span>
          </article>`;
        }).join("")}
      </div>
      <div class="review-actions">
        ${isLastTurn
          ? `<button class="button button-primary" type="button" data-action="show-results">Ergebnisse ansehen ${arrowIcon()}</button>`
          : `<button class="button button-primary" type="button" data-action="next-player">Nächste Station: ${escapeHTML(namesFromState()[1])} ${arrowIcon()}</button>`}
        <span class="spacer"></span>
        <button class="button button-outline" type="button" data-action="new-words">Neue Wörter mischen</button>
        <button class="button button-quiet" type="button" data-action="remove-list">Wortliste entfernen</button>
      </div>
    </section>
  `;
}

function resultStats(index) {
  const used = new Set(state.scores[index] ?? []);
  const total = state.words.length;
  return {
    used: used.size,
    missed: total - used.size,
    percent: total ? Math.round((used.size / total) * 100) : 0
  };
}

function renderResults() {
  const names = namesFromState();
  const first = resultStats(0);
  const second = resultStats(1);
  const winner = first.used === second.used ? null : first.used > second.used ? 0 : 1;
  const resultLine = winner === null
    ? "Unentschieden! Die Wörter brauchen eine Verlängerung. 🤝"
    : funnyScoreMessage(Math.max(first.used, second.used), state.words.length);
  return `
    <section aria-labelledby="results-title">
      ${routeRibbon(3)}
      <div class="result-hero">
        <div>
          <h1 id="results-title">${winner === null ? "Wortgleichstand!" : `${escapeHTML(names[winner])} gewinnt!`}</h1>
          <p>${escapeHTML(resultLine)}</p>
        </div>
        <div class="result-winner">
          <span>${winner === null ? "Euer Duell" : "Rundenmeister:in"}</span>
          <strong>${winner === null ? "Remis!" : escapeHTML(names[winner])}</strong>
        </div>
      </div>
      <table class="score-table">
        <caption>Das Wort-Konto</caption>
        <thead><tr><th scope="col">Spieler:in</th><th scope="col">Genutzt</th><th scope="col">Verpasst</th><th scope="col">Quote</th></tr></thead>
        <tbody>
          ${names.map((name, index) => {
            const result = index === 0 ? first : second;
            return `<tr>
              <td>${escapeHTML(name)}${winner === index ? " · Sieger:in" : ""}</td>
              <td class="score-number">${result.used}/${state.words.length}</td>
              <td>${result.missed}</td>
              <td>${result.percent}%</td>
            </tr>`;
          }).join("")}
        </tbody>
      </table>
      <p class="study-foot">Thema: <strong>${escapeHTML(state.roundTopic)}</strong> · Level ${escapeHTML(state.settings.level)} · ${state.settings.minutes} ${Number(state.settings.minutes) === 1 ? "Minute" : "Minuten"} pro Zug · ${state.words.length} Wörter</p>
      <div class="result-actions">
        <button class="button button-primary" type="button" data-action="play-again">Noch eine Runde</button>
        <button class="button button-outline" type="button" data-action="new-words">Neue Wörter generieren</button>
        <button class="button button-outline" type="button" data-action="change-players">Spieler:innen ändern</button>
        <button class="button button-quiet" type="button" data-action="home">Zurück zum Start</button>
      </div>
      <div class="review-actions">
        <button class="button button-quiet" type="button" data-action="reveal-results">Wortliste und Beispiele ansehen</button>
        <button class="button button-quiet" type="button" data-action="remove-list">Challenge entfernen</button>
      </div>
      ${state.showResultsWords ? `<div class="review-word-list" aria-label="Alle Wörter aus der Runde">${state.words.map((word) => {
        const firstUsed = new Set(state.scores[0] ?? []).has(word.roundWordId);
        const secondUsed = new Set(state.scores[1] ?? []).has(word.roundWordId);
        return `<article class="review-word result-word">
          <div><strong>${escapeHTML(word.de)}</strong><span>${escapeHTML(word.en)} · ${escapeHTML(word.example)}</span></div>
          <div class="result-word-status">
            <span class="word-status ${firstUsed ? "is-used" : "is-missed"}">${escapeHTML(names[0])}: ${firstUsed ? "✓" : "–"}</span>
            <span class="word-status ${secondUsed ? "is-used" : "is-missed"}">${escapeHTML(names[1])}: ${secondUsed ? "✓" : "–"}</span>
          </div>
        </article>`;
      }).join("")}</div>` : ""}
    </section>
  `;
}

function render() {
  renderTopRoute();
  updateSaveStatus();
  if (state.phase === "home") app.innerHTML = renderHome();
  else if (state.phase === "study") app.innerHTML = renderStudy();
  else if (state.phase === "challenge") app.innerHTML = renderChallenge();
  else if (state.phase === "turnReview") app.innerHTML = renderTurnReview();
  else if (state.phase === "results") app.innerHTML = renderResults();
  else app.innerHTML = renderHome();
  if (state.clock.kind && !state.clock.paused && state.clock.deadline) startTicker();
  else stopTicker();
}

function stopTicker() {
  if (timerInterval !== null) {
    window.clearInterval(timerInterval);
    timerInterval = null;
  }
}

function updateTimerElements() {
  const remaining = Math.max(0, state.clock.remaining);
  const value = app.querySelector("[data-timer-value]");
  const prep = app.querySelector("[data-prep-clock]");
  const block = app.querySelector("[data-timer-block]");
  const stage = app.querySelector(".speaker-stage");
  if (value) value.textContent = formatTime(remaining);
  if (prep) prep.textContent = String(remaining);
  const totalSeconds = Number(state.settings.minutes) * 60;
  const progress = state.clock.kind === "challenge" && totalSeconds
    ? (remaining / totalSeconds) * 100
    : 100;
  const progressBar = app.querySelector("[data-timer-progress]");
  if (progressBar) progressBar.style.transform = `scaleX(${progress / 100})`;
  const progressTrack = app.querySelector('[role="progressbar"]');
  if (progressTrack) progressTrack.setAttribute("aria-valuenow", String(remaining));
  for (const element of [block, stage]) {
    if (!element) continue;
    element.classList.toggle("is-warning", remaining > 0 && remaining <= 30);
    element.classList.toggle("is-expired", remaining === 0);
  }
  if (remaining === 30 && state.clock.kind === "challenge") {
    const announcement = app.querySelector("[data-timer-announcement]");
    if (announcement) announcement.textContent = "Achtung, noch 30 Sekunden!";
    showToast("Noch 30 Sekunden — Endspurt!");
  }
}

function finishPreparation() {
  stopTicker();
  state.clock = { kind: null, remaining: 0, deadline: null, paused: true };
  saveGame();
  render();
}

function playFinishEffect() {
  const stage = app.querySelector(".speaker-stage");
  if (stage) {
    stage.classList.add("is-expired");
    stage.setAttribute("aria-label", "Sprechzeit abgelaufen");
  }
  showToast("Zeit! Das war ein starker Wort-Sprint. 🚉");
}

function tickClock() {
  if (!state.clock.deadline || state.clock.paused) {
    stopTicker();
    return;
  }
  const millisecondsLeft = state.clock.deadline - Date.now();
  const nextRemaining = Math.max(0, Math.ceil(millisecondsLeft / 1000));
  const changed = nextRemaining !== state.clock.remaining;
  state.clock.remaining = nextRemaining;
  if (changed) {
    updateTimerElements();
    saveGame();
  }
  if (millisecondsLeft <= 0) {
    if (state.clock.kind === "prep") {
      finishPreparation();
    } else if (state.clock.kind === "challenge") {
      playFinishEffect();
      finishTurn(true);
    }
  }
}

function startTicker() {
  stopTicker();
  tickClock();
  if (state.clock.deadline && !state.clock.paused && timerInterval === null) {
    timerInterval = window.setInterval(tickClock, 200);
  }
}

function beginClock(kind, seconds) {
  stopTicker();
  state.clock = {
    kind,
    remaining: seconds,
    deadline: Date.now() + seconds * 1000,
    paused: false
  };
  saveGame();
  render();
}

function pauseClock() {
  if (state.clock.paused || !state.clock.deadline) return;
  state.clock.remaining = Math.max(0, Math.ceil((state.clock.deadline - Date.now()) / 1000));
  state.clock.deadline = null;
  state.clock.paused = true;
  stopTicker();
  saveGame();
  render();
}

function resumeClock() {
  if (!state.clock.kind || !state.clock.paused || state.clock.remaining <= 0) return;
  state.clock.deadline = Date.now() + state.clock.remaining * 1000;
  state.clock.paused = false;
  saveGame();
  render();
}

function startSpeaking() {
  const seconds = Number(state.settings.minutes) * 60;
  state.phase = "challenge";
  state.finishedByTimeout = false;
  beginClock("challenge", seconds);
}

function finishTurn(timedOut = false) {
  if (state.phase !== "challenge") return;
  stopTicker();
  state.finishedByTimeout = timedOut;
  state.clock = { kind: null, remaining: 0, deadline: null, paused: true };
  state.phase = state.turnIndex === 0 ? "turnReview" : "results";
  state.showResultsWords = false;
  saveGame();
  render();
  app.focus({ preventScroll: true });
}

function beginSecondPlayer() {
  state.turnIndex = 1;
  state.phase = "study";
  state.clock = {
    kind: "prep",
    remaining: PREPARATION_SECONDS,
    deadline: Date.now() + PREPARATION_SECONDS * 1000,
    paused: false
  };
  saveGame();
  render();
  app.focus({ preventScroll: true });
}

function showResults() {
  state.phase = "results";
  state.showResultsWords = false;
  saveGame();
  render();
  app.focus({ preventScroll: true });
}

function goHome() {
  if (state.phase === "home") return;
  if (state.phase === "challenge" || state.phase === "study") {
    if (!state.clock.paused && state.clock.deadline) {
      state.clock.remaining = Math.max(0, Math.ceil((state.clock.deadline - Date.now()) / 1000));
      state.clock.deadline = null;
      state.clock.paused = true;
    }
    state.resumePhase = state.phase;
  } else {
    state.resumePhase = state.phase;
  }
  state.phase = "home";
  saveGame();
  render();
}

function resumeGame() {
  const destination = state.resumePhase;
  if (!destination) return;
  state.phase = destination;
  state.resumePhase = null;
  if (state.clock.kind && state.clock.paused && state.clock.remaining > 0) {
    state.clock.deadline = Date.now() + state.clock.remaining * 1000;
    state.clock.paused = false;
  }
  saveGame();
  render();
}

function removeChallenge() {
  if (!window.confirm("Wortliste und Punktestand wirklich entfernen?")) return;
  const settings = { ...state.settings };
  stopTicker();
  state = freshState(settings);
  saveGame();
  render();
}

function showToast(message) {
  toast.textContent = message;
  toast.classList.add("is-visible");
  if (toastTimeout) window.clearTimeout(toastTimeout);
  toastTimeout = window.setTimeout(() => {
    toast.classList.remove("is-visible");
    toastTimeout = null;
  }, 3200);
}

function updateCheckedWord(input) {
  const playerIndex = speakerIndex();
  const current = new Set(state.scores[playerIndex] ?? []);
  if (input.checked) current.add(input.dataset.wordCheck);
  else current.delete(input.dataset.wordCheck);
  state.scores[playerIndex] = [...current];
  saveGame();
  input.closest(".check-item")?.classList.toggle("is-checked", input.checked);
}

function openChecker() {
  app.innerHTML = renderChallenge(true);
  const firstCheckbox = app.querySelector("[data-word-check]");
  if (firstCheckbox) firstCheckbox.focus({ preventScroll: true });
  startTicker();
}

function closeChecker() {
  app.innerHTML = renderChallenge();
  const trigger = app.querySelector('[data-action="open-checker"]');
  if (trigger) trigger.focus({ preventScroll: true });
  startTicker();
}

function handleSetup(event) {
  event.preventDefault();
  const form = event.target;
  const formData = new FormData(form);
  const players = [String(formData.get("playerOne") ?? "").trim(), String(formData.get("playerTwo") ?? "").trim()];
  const error = form.querySelector("#form-error");
  if (!players[0] || !players[1]) {
    error.textContent = "Bitte tragt für beide Spieler:innen einen Namen ein.";
    error.hidden = false;
    form.querySelector(!players[0] ? "#player-one" : "#player-two").focus();
    return;
  }
  const settings = {
    players,
    level: String(formData.get("level")),
    topic: String(formData.get("topic")),
    count: Number(formData.get("count")),
    minutes: Number(formData.get("minutes"))
  };
  makeChallenge(settings);
}

function handleClick(event) {
  const link = event.target.closest("#home-link");
  if (link) {
    event.preventDefault();
    goHome();
    return;
  }
  const button = event.target.closest("[data-action]");
  if (!button) return;
  const action = button.dataset.action;
  if (action === "home") goHome();
  else if (action === "resume") resumeGame();
  else if (action === "start-speaking") startSpeaking();
  else if (action === "toggle-clock") state.clock.paused ? resumeClock() : pauseClock();
  else if (action === "finish-turn") finishTurn(false);
  else if (action === "open-checker") openChecker();
  else if (action === "close-checker") closeChecker();
  else if (action === "next-player") beginSecondPlayer();
  else if (action === "show-results") showResults();
  else if (action === "new-words" || action === "play-again") makeChallenge(state.settings);
  else if (action === "remove-list") removeChallenge();
  else if (action === "change-players") {
    stopTicker();
    state = freshState(state.settings);
    saveGame();
    render();
  } else if (action === "reveal-results") {
    state.showResultsWords = !state.showResultsWords;
    saveGame();
    render();
  }
}

function handleChange(event) {
  const input = event.target;
  if (input.matches("[data-word-check]")) {
    updateCheckedWord(input);
    return;
  }
  if (input.matches("#setup-form input, #setup-form select")) {
    const form = input.closest("form");
    const formData = new FormData(form);
    state.settings = {
      ...state.settings,
      players: [
        String(formData.get("playerOne") ?? "").trim(),
        String(formData.get("playerTwo") ?? "").trim()
      ],
      level: String(formData.get("level")),
      topic: String(formData.get("topic")),
      count: Number(formData.get("count")),
      minutes: Number(formData.get("minutes"))
    };
    saveGame();
  }
}

function handleKeydown(event) {
  const overlay = app.querySelector("[data-check-overlay]");
  if (event.key === "Escape" && overlay) {
    closeChecker();
    return;
  }
  if (event.key === "Tab" && overlay) {
    const focusable = [...overlay.querySelectorAll("button, input[type='checkbox']")];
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
}

document.addEventListener("submit", (event) => {
  if (event.target.matches("#setup-form")) handleSetup(event);
});
document.addEventListener("click", handleClick);
document.addEventListener("change", handleChange);
document.addEventListener("keydown", handleKeydown);

render();
