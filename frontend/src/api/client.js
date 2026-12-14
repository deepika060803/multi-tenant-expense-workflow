function getCookie(name) {
  const value = `; ${document.cookie}`;
  const parts = value.split(`; ${name}=`);
  if (parts.length === 2) {
    return parts.pop().split(";").shift();
  }
  return "";
}

export async function ensureCsrfToken() {
  const existing = getCookie("csrftoken");
  if (existing) {
    return existing;
  }

  try {
    const response = await fetch("/api/v1/auth/csrf/", {
      method: "GET",
      credentials: "include",
    });
    const rawText = await response.text();
    if (!rawText) {
      return getCookie("csrftoken") || "";
    }
    try {
      const data = JSON.parse(rawText);
      return data.csrfToken || data.csrftoken || getCookie("csrftoken") || "";
    } catch {
      return getCookie("csrftoken") || "";
    }
  } catch {
    return getCookie("csrftoken") || "";
  }
}

export async function apiRequest(path, options = {}) {
  const normalizedPath = path.startsWith("/") ? path : `/${path}`;
  const method = (options.method || "GET").toUpperCase();
  const headers = {
    "Content-Type": "application/json",
    ...(options.headers || {}),
  };

  if (!["GET", "HEAD", "OPTIONS"].includes(method)) {
    const csrftoken = getCookie("csrftoken") || (await ensureCsrfToken());
    if (csrftoken) {
      headers["X-CSRFToken"] = csrftoken;
    }
  }

  const response = await fetch(`/api/v1${normalizedPath}`, {
    ...options,
    method,
    headers,
    credentials: "include",
  });

  const rawText = await response.text();
  let data = {};

  if (rawText) {
    try {
      data = JSON.parse(rawText);
    } catch {
      data = {
        detail: `HTTP ${response.status}: ${rawText.replace(/<[^>]*>/g, " ").trim().slice(0, 140) || "Non-JSON response"}`,
      };
    }
  }

  if (!response.ok) {
    const message =
      data.detail ||
      data.error ||
      (typeof data === "string" ? data : `Request failed with status ${response.status}.`);
    throw new Error(message);
  }

  return data;
}