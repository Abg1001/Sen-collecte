import { describe, expect, it } from "vitest";
import { classify, parseHeading } from "../src/lib/import/classify";

const p = (text: string) => ({ kind: "line", text }) as any;

describe("Groupes A., B.", () => {
  it("parseHeading sépare le code et le titre", () => {
    expect(parseHeading("A. IDENTIFICATION DU MÉNAGE")).toEqual({ code: "A", title: "Identification du ménage" });
    expect(parseHeading("B) Habitat")).toEqual({ code: "B", title: "Habitat" });
    expect(parseHeading("A.1 Localisation")).toEqual({ code: "A.1", title: "Localisation" });
    expect(parseHeading("Section 2 : Santé").code).toBeUndefined();
  });
  it("un questionnaire découpé en A., B. donne des groupes codés", () => {
    const d = classify([p("Enquête test"), p("A. IDENTIFICATION"), p("1. Nom du chef de ménage : ........"), p("B. HABITAT"), p("2. Type de logement :"), p("A. Villa"), p("B. Baraque")], "x");
    expect(d.sections.map((s) => [s.code, s.title])).toEqual([["A", "Identification"], ["B", "Habitat"]]);
    expect(d.sections[1].questions[0].choices?.map((c) => c.label)).toEqual(["Villa", "Baraque"]);
  });
});
