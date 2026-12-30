import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { WarningsPanel } from "../src/components/WarningsPanel";

afterEach(cleanup);

describe("WarningsPanel", () => {
  it("não aparece sem avisos", () => {
    const { container } = render(<WarningsPanel warnings={[]} />);
    expect(container.firstChild).toBeNull();
  });

  it("mostra os avisos abertos, com os repetidos agrupados", () => {
    render(<WarningsPanel warnings={["bloco <include>", "bloco <include>", "outro"]} />);
    expect(screen.getByRole("button").textContent).toContain("3 avisos");
    expect(screen.getAllByRole("listitem").map((li) => li.textContent)).toEqual([
      "bloco <include> (×2)",
      "outro",
    ]);
  });

  it("fecha com um clique e abre de novo quando outro tema é importado", () => {
    const { rerender } = render(<WarningsPanel warnings={["a"]} />);
    fireEvent.click(screen.getByRole("button"));
    expect(screen.queryByRole("list")).toBeNull();
    rerender(<WarningsPanel warnings={["b"]} />);
    expect(screen.queryByRole("list")).not.toBeNull();
  });
});
