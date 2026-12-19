import { API_BASE_URL } from "../config/env";
import { getAuthToken } from "../storage/tokenStorage";
import type { ApiErrorPayload } from "./types";

const REQUEST_TIMEOUT_MS = 15000;

export class ApiClientError extends Error {
  status: number;
  payload?: ApiErrorPayload;

  constructor(message: string, status: number, payload?: ApiErrorPayload) {
    super(message);
    this.name = "ApiClientError";
    this.status = status;
    this.payload = payload;
  }
}

interface RequestOptions {
  method?: "GET" | "POST" | "PUT" | "DELETE";
  body?: unknown;
  authenticated?: boolean;
}

/**
 * Shared mobile HTTP client:
 * - Always sends X-Client-Type: mobile so /api/auth/login returns a Bearer JWT.
 * - Attaches Authorization: Bearer <token> from expo-secure-store when present.
 * - Enforces a 15s timeout so poor mobile networks fail cleanly instead of hanging.
 */
export async function apiRequest<T>(
  path: string,
  options: RequestOptions = {}
): Promise<T> {
  const { method = "GET", body, authenticated = true } = options;

  const headers: Record<string, string> = {
    "Content-Type": "application/json",
    "X-Client-Type": "mobile",
  };

  if (authenticated) {
    const token = await getAuthToken();
    if (token) {
      headers.Authorization = `Bearer ${token}`;
    }
  }

  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);

  try {
    const response = await fetch(`${API_BASE_URL}${path}`, {
      method,
      headers,
      body: body !== undefined ? JSON.stringify(body) : undefined,
      signal: controller.signal,
    });

    const text = await response.text();
    let data: unknown = null;
    if (text) {
      try {
        data = JSON.parse(text);
      } catch {
        data = { message: text };
      }
    }

    if (!response.ok) {
      const errPayload = (data && typeof data === "object" ? data : {}) as ApiErrorPayload;
      const msg =
        errPayload.message ||
        errPayload.error ||
        `Request failed (${response.status})`;
      throw new ApiClientError(msg, response.status, errPayload);
    }

    return data as T;
  } catch (err) {
    if (err instanceof ApiClientError) {
      throw err;
    }
    if (err instanceof Error && err.name === "AbortError") {
      throw new ApiClientError(
        "Server timed out. Check your connection and API URL.",
        408
      );
    }
    throw new ApiClientError(
      `Could not reach server (${API_BASE_URL}). Make sure the backend is running.`,
      0
    );
  } finally {
    clearTimeout(timeoutId);
  }
}
