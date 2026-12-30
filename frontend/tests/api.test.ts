import { afterEach, describe, expect, it, vi } from "vitest";
import { request } from "../src/api";

afterEach(() => vi.unstubAllGlobals());

const answer = (body: string, status: number) =>
  vi.stubGlobal("fetch", vi.fn(async () => new Response(body, { status })));

describe("request", () => {
  it("devolve a resposta quando dá certo", async () => {
    answer("<theme/>", 200);
    expect(await (await request("/x")).text()).toBe("<theme/>");
  });

  it("falha com a causa que o backend informou", async () => {
    answer(JSON.stringify({ detail: "itemScale fora da faixa" }), 422);
    await expect(request("/x")).rejects.toThrow("itemScale fora da faixa");
  });

  it("nunca devolve o corpo de um erro interno como se fosse o arquivo", async () => {
    answer("Internal Server Error", 500);
    await expect(request("/x")).rejects.toThrow("500");
  });

  it("explica quando o backend está fora do ar", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => Promise.reject(new TypeError("Failed to fetch"))));
    await expect(request("/x")).rejects.toThrow("não respondeu");
  });
});
