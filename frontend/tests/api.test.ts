import { afterEach, describe, expect, it, vi } from "vitest";
import { request } from "../src/api";

afterEach(() => vi.unstubAllGlobals());

const answer = (body: string, status: number) =>
  vi.stubGlobal("fetch", vi.fn(async () => new Response(body, { status })));

describe("request", () => {
  it("returns the response when it succeeds", async () => {
    answer("<theme/>", 200);
    expect(await (await request("/x")).text()).toBe("<theme/>");
  });

  it("fails with the cause that the backend gave", async () => {
    answer(JSON.stringify({ detail: "itemScale outside the range" }), 422);
    await expect(request("/x")).rejects.toThrow("itemScale outside the range");
  });

  it("never returns the body of an internal error as if it were the file", async () => {
    answer("Internal Server Error", 500);
    await expect(request("/x")).rejects.toThrow("500");
  });

  it("explains when the backend is down", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => Promise.reject(new TypeError("Failed to fetch"))));
    await expect(request("/x")).rejects.toThrow("did not respond");
  });
});
