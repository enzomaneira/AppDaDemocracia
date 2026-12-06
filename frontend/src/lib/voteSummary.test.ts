import { describe, expect, it } from "vitest";

import { tallyLine, voteTitle } from "./voteSummary";

describe("tallyLine", () => {
  it("conta por grupo, na ordem fixa, e omite grupos vazios", () => {
    expect(tallyLine(["nao", "sim", "ausente", "sim", "abstencao"])).toBe("2 sim · 1 não · 1 abst. · 1 aus.");
    expect(tallyLine(["sim"])).toBe("1 sim");
    expect(tallyLine([])).toBe("");
  });
});

describe("voteTitle", () => {
  const bill = {
    id: "b",
    type: "PL",
    number: 10,
    year: 2026,
    official_summary: "Dispõe sobre transparência.",
    plain_summary: null,
    plain_summary_ai: false,
    url: null,
  };

  it("usa o projeto e o tema como título", () => {
    expect(voteTitle({ bill, description: "Aprovado o projeto" })).toBe("PL 10/2026: Dispõe sobre transparência.");
    expect(voteTitle({ bill: { ...bill, plain_summary: "Mais transparência." }, description: null })).toBe(
      "PL 10/2026: Mais transparência.",
    );
  });

  it("sem projeto, cai na descrição da votação", () => {
    expect(voteTitle({ bill: null, description: "Requerimento de urgência" })).toBe("Requerimento de urgência");
    expect(voteTitle({ bill: null, description: null })).toBe("Votação nominal");
  });
});
