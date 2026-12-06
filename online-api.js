(() => {
  class ApiError extends Error {
    constructor(statusCode, detail) {
      super(detail || "Request failed");
      this.name = "ApiError";
      this.status = statusCode;
    }
  }

  function getBaseUrl() {
    const base = String(window.WORT_DUELL_CONFIG?.apiBaseUrl ?? "").trim().replace(/\/+$/, "");
    if (!base) {
      const error = new Error("apiBaseUrl is not configured");
      error.name = "ApiConfigurationError";
      throw error;
    }
    return base;
  }

  async function request(path, { token, method = "GET", body, timeout = 15000 } = {}) {
    const controller = new AbortController();
    const timeoutId = window.setTimeout(() => controller.abort(), timeout);
    const headers = { Accept: "application/json" };
    if (token) headers.Authorization = `Bearer ${token}`;
    if (body !== undefined) headers["Content-Type"] = "application/json";

    try {
      const response = await fetch(`${getBaseUrl()}${path}`, {
        method,
        headers,
        body: body === undefined ? undefined : JSON.stringify(body),
        signal: controller.signal,
        credentials: "omit",
        cache: "no-store"
      });
      const text = await response.text();
      let payload = null;
      if (text) {
        try {
          payload = JSON.parse(text);
        } catch {
          throw new ApiError(response.status, "The server returned an invalid response.");
        }
      }
      if (!response.ok) {
        const detail = typeof payload?.detail === "string"
          ? payload.detail
          : Array.isArray(payload?.detail)
            ? payload.detail.map((item) => item.msg).filter(Boolean).join(" ")
            : "";
        throw new ApiError(response.status, detail);
      }
      return payload;
    } catch (error) {
      if (error instanceof ApiError || error?.name === "ApiConfigurationError") throw error;
      if (error?.name === "AbortError") {
        const timeoutError = new Error("Request timed out");
        timeoutError.name = "NetworkError";
        throw timeoutError;
      }
      const networkError = new Error("Could not reach the game server");
      networkError.name = "NetworkError";
      throw networkError;
    } finally {
      window.clearTimeout(timeoutId);
    }
  }

  function roomPath(roomId) {
    return `/api/rooms/${encodeURIComponent(roomId)}`;
  }

  function roundPath(roomId, roundId) {
    return `${roomPath(roomId)}/rounds/${encodeURIComponent(roundId)}`;
  }

  function websocketUrl(roomId, ticket) {
    const url = new URL(`/ws/rooms/${encodeURIComponent(roomId)}`, getBaseUrl());
    url.protocol = url.protocol === "https:" ? "wss:" : "ws:";
    url.searchParams.set("ticket", ticket);
    return url.toString();
  }

  window.WortDuellApi = {
    ApiError,
    createRoom: (payload) => request("/api/rooms", { method: "POST", body: payload }),
    joinRoom: (inviteToken, payload) => request(`/api/join/${encodeURIComponent(inviteToken)}`, {
      method: "POST",
      body: payload
    }),
    getRoom: (roomId, token) => request(roomPath(roomId), { token }),
    updateLanguage: (roomId, token, language) => request(`${roomPath(roomId)}/language`, {
      token,
      method: "PUT",
      body: { language }
    }),
    decidePlayer: (roomId, token, playerId, decision) => request(
      `${roomPath(roomId)}/players/${encodeURIComponent(playerId)}/approval`,
      { token, method: "POST", body: { decision } }
    ),
    removePlayer: (roomId, token, playerId) => request(
      `${roomPath(roomId)}/players/${encodeURIComponent(playerId)}`,
      { token, method: "DELETE" }
    ),
    createRound: (roomId, token, payload) => request(`${roomPath(roomId)}/rounds`, {
      token,
      method: "POST",
      body: payload
    }),
    transferChecker: (roomId, roundId, token, checkerPlayerId) => request(
      `${roundPath(roomId, roundId)}/checker`,
      {
        token,
        method: "POST",
        body: { checker_player_id: checkerPlayerId }
      }
    ),
    getStudyList: (roomId, roundId, token) => request(`${roundPath(roomId, roundId)}/study-list`, { token }),
    startSpeaking: (roomId, roundId, token) => request(`${roundPath(roomId, roundId)}/start`, {
      token,
      method: "POST"
    }),
    updateTimer: (roomId, roundId, token, action) => request(`${roundPath(roomId, roundId)}/timer`, {
      token,
      method: "POST",
      body: { action }
    }),
    finishRound: (roomId, roundId, token) => request(`${roundPath(roomId, roundId)}/finish`, {
      token,
      method: "POST"
    }),
    getCheckerState: (roomId, roundId, token) => request(`${roundPath(roomId, roundId)}/checker-state`, { token }),
    updateEvaluation: (roomId, roundId, token, roundVocabularyId, evaluation) => request(
      `${roundPath(roomId, roundId)}/evaluations`,
      {
        token,
        method: "PUT",
        body: {
          evaluations: [{
            round_vocabulary_id: roundVocabularyId,
            status: evaluation
          }]
        }
      }
    ),
    getResults: (roomId, roundId, token) => request(`${roundPath(roomId, roundId)}/results`, { token }),
    createWebSocketTicket: (roomId, token) => request(`${roomPath(roomId)}/ws-ticket`, {
      token,
      method: "POST"
    }),
    closeRoom: (roomId, token) => request(`${roomPath(roomId)}/close`, {
      token,
      method: "POST"
    }),
    websocketUrl
  };
})();
