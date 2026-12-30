const API_BASE = "http://localhost:8000";

// Falha com uma mensagem para o usuário. Quem chama só recebe a resposta
// quando ela deu certo — um corpo de erro nunca pode virar um theme.xml.
export async function request(path: string, init?: RequestInit): Promise<Response> {
  let res: Response;
  try {
    res = await fetch(`${API_BASE}${path}`, init);
  } catch {
    throw new Error("O backend não respondeu. Verifique se ele está rodando na porta 8000.");
  }
  if (res.ok) return res;
  const body = await res.json().catch(() => null);
  throw new Error(
    typeof body?.detail === "string" ? body.detail : `Erro interno do backend (código ${res.status}).`
  );
}

export function upload(path: string, file: File): Promise<Response> {
  const body = new FormData();
  body.append("file", file);
  return request(path, { method: "POST", body });
}
