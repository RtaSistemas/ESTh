// No desenvolvimento, a página vem do Vite; no programa pronto, vem do próprio
// backend, em qualquer porta.
const API_BASE = import.meta.env.DEV ? "http://localhost:8000" : "";

export class ApiError extends Error {
  constructor(message: string, readonly status: number) {
    super(message);
  }
}

// Falha com uma mensagem para o usuário. Quem chama só recebe a resposta
// quando ela deu certo — um corpo de erro nunca pode virar um theme.xml.
export async function request(path: string, init?: RequestInit): Promise<Response> {
  let res: Response;
  try {
    res = await fetch(`${API_BASE}${path}`, init);
  } catch {
    throw new Error("O backend não respondeu. Verifique se ele está rodando.");
  }
  if (res.ok) return res;
  const body = await res.json().catch(() => null);
  throw new ApiError(
    typeof body?.detail === "string" ? body.detail : `Erro interno do backend (código ${res.status}).`,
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

/** Endereço de uma imagem do tema, lida da pasta dele. */
export function folderImageUrl(folder: string, path: string): string {
  return `${API_BASE}/folder/image?${new URLSearchParams({ folder, path })}`;
}

export function folderFontUrl(folder: string, path: string): string {
  return `${API_BASE}/folder/font?${new URLSearchParams({ folder, path })}`;
}
