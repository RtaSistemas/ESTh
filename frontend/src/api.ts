// In development, the page comes from Vite; in the built program, from the
// backend itself, on any port.
const API_BASE = import.meta.env.DEV ? "http://localhost:8000" : "";

export class ApiError extends Error {
  constructor(message: string, readonly status: number) {
    super(message);
  }
}

// Fails with a message for the user. The caller gets the response only when it
// succeeded: an error body can never become a theme.xml.
export async function request(path: string, init?: RequestInit): Promise<Response> {
  let res: Response;
  try {
    res = await fetch(`${API_BASE}${path}`, init);
  } catch {
    throw new Error("The backend did not respond. Check that it is running.");
  }
  if (res.ok) return res;
  const body = await res.json().catch(() => null);
  throw new ApiError(
    typeof body?.detail === "string" ? body.detail : `Internal error in the backend (code ${res.status}).`,
    res.status
  );
}

export function upload(path: string, file: File): Promise<Response> {
  const body = new FormData();
  body.append("file", file);
  return request(path, { method: "POST", body });
}

export function postJson(path: string, body: unknown): Promise<Response> {
  return request(path, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
}

/**
 * Address of a theme image, read from its folder. Another *version* makes the browser
 * read it again. The path is last: the end of the address tells the type of the file.
 */
export function folderImageUrl(folder: string, path: string, version = 0): string {
  return `${API_BASE}/folder/image?${new URLSearchParams({ ...(version && { version: String(version) }), folder, path })}`;
}

export function folderAnimationUrl(folder: string, path: string): string {
  return `${API_BASE}/folder/animation?${new URLSearchParams({ folder, path })}`;
}

export function folderFontUrl(folder: string, path: string): string {
  return `${API_BASE}/folder/font?${new URLSearchParams({ folder, path })}`;
}
