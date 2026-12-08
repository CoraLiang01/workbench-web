import { HttpError } from "../shared/http-error";

export class ApiError extends Error {
  constructor(
    readonly status: number,
    readonly field?: string,
  ) {
    super("Request failed");
  }
}

export async function request<T>(path: string, init?: RequestInit): Promise<T> {
  if (import.meta.env.MODE === "static") {
    const { browserRequest } = await import("./browser-api");
    try {
      return (await browserRequest(
        path,
        init?.method,
        typeof init?.body === "string" ? JSON.parse(init.body) : undefined,
      )) as T;
    } catch (error) {
      if (error instanceof HttpError)
        throw new ApiError(error.status, error.field);
      throw error;
    }
  }
  const response = await fetch("/api/v1" + path, {
    ...init,
    redirect: "manual",
  });
  if (
    response.type === "opaqueredirect" ||
    response.redirected ||
    (response.ok &&
      !response.headers.get("Content-Type")?.includes("application/json"))
  )
    throw signInRequired();
  if (!response.ok) {
    const details = await (
      response.json() as Promise<{ field?: string }>
    ).catch(() => undefined);
    if (response.status === 401) throw signInRequired();
    throw new ApiError(response.status, details?.field);
  }
  return (await response.json()) as T;
}

export function write<T>(path: string, method: "POST" | "PATCH", body: object) {
  return request<T>(path, {
    method,
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(10_000),
  });
}

function signInRequired() {
  window.dispatchEvent(new Event("workbench-sign-in"));
  return new ApiError(401);
}
