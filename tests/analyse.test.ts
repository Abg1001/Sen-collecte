import { describe, expect, it } from "vitest";
import { checkPosition, limitsOf, type ZoneShape } from "../src/lib/geo";
import { countBy, crossTab, cramerV, histogram, kindOf, numStats, readCategorical, readNumeric, readSeries, timeSeries } from "../src/lib/analyse";
import { choropleth, densityGrid } from "../src/lib/thematic";

const square = (w: number, s: number, e: number, n: number) => ({ type: "Polygon" as const, coordinates: [[[w, s], [e, s], [e, n], [w, n], [w, s]]] });
const zone = (id: string, kind: "zone" | "commune", g = square(-17.5, 14.6, -17.3, 14.8)): ZoneShape => ({ id, name: id, kind, color: "#000000", geometry: g });

describe("Limite d'intervention de l'enquêteur", () => {
  it("sans zone ni commune : aucune restriction", () => expect(checkPosition([], 0, 0)).toBe("free"));
  it("dans la zone : autorisé ; dehors : bloqué", () => {
    const z = [zone("A", "zone")];
    expect(checkPosition(z, 14.7, -17.4, 8)).toBe("inside");
    expect(checkPosition(z, 15.5, -16.0, 8)).toBe("outside");
  });
  it("un relevé trop imprécis ne déclenche pas l'alerte", () => expect(checkPosition([zone("A", "zone")], 15.5, -16, 500)).toBe("unsure"));
  it("les zones de l'enquêteur priment sur la limite de la commune", () => {
    const zs = [zone("commune", "commune", square(-18, 14, -17, 15)), zone("Z", "zone")];
    expect(limitsOf(zs).map((z) => z.id)).toEqual(["Z"]);
    expect(checkPosition(zs, 14.9, -17.1, 5)).toBe("outside");
    expect(checkPosition([zs[0]], 14.9, -17.1, 5)).toBe("inside");
  });
});

describe("Analyses", () => {
  const rows = [{ sexe: "F", age: 30, v: "a, b" }, { sexe: "F", age: 40, v: "a" }, { sexe: "M", age: 50, v: null }, { sexe: null, age: 1000, v: "b" }];
  it("types de colonnes", () => {
    expect(kindOf({ key: "x", label: "x", type: "select_one" })).toBe("cat");
    expect(kindOf({ key: "x", label: "x", type: "select_multiple" })).toBe("multi");
    expect(kindOf({ key: "x", label: "x", type: "integer" })).toBe("num");
    expect(kindOf({ key: "latitude", label: "x", type: "decimal" })).toBe("skip");
    expect(kindOf({ key: "x", label: "x", type: "photo" })).toBe("skip");
  });
  it("comptages, y compris choix multiples", () => {
    expect(countBy(rows, "sexe").counts).toEqual([{ label: "F", n: 2 }, { label: "M", n: 1 }]);
    expect(countBy(rows, "v", true).counts.map((c) => [c.label, c.n])).toEqual([["a", 2], ["b", 2]]);
  });
  it("statistiques et valeurs atypiques", () => {
    const st = numStats([30, 40, 50, 1000])!;
    expect(st.median).toBe(45);
    expect(st.outliers).toBe(1);
    expect(histogram([1, 2, 3, 4, 5, 6, 7, 8, 9, 10]).reduce((a, c) => a + c.n, 0)).toBe(10);
  });
  it("interprétations lisibles en français", () => {
    const c = countBy(rows, "sexe");
    expect(readCategorical("Sexe", c.counts, c.answered, 4).join(" ")).toMatch(/« F » est la réponse la plus citée : 2 fois/);
    expect(readNumeric("Âge", numStats([30, 40, 50, 1000]), 4).join(" ")).toMatch(/valeur\(s\) atypique/);
    const s = timeSeries([{ d: "2026-12-01" }, { d: "2026-12-03" }, { d: "2026-12-03" }], "d", "day");
    expect(s.map((x) => x.n)).toEqual([1, 0, 2]);
    expect(readSeries("", s, "day").join(" ")).toMatch(/Pic d'activité : 2026-12-03/);
  });
  it("croisement et V de Cramér", () => {
    const x = crossTab([{ a: "x", b: "u" }, { a: "x", b: "u" }, { a: "y", b: "w" }, { a: "y", b: "w" }], "a", false, "b", false);
    expect(x.n).toBe(4);
    expect(cramerV(x.cells)).toBeCloseTo(1, 5);
    expect(cramerV([[5, 5], [5, 5]])).toBeCloseTo(0, 5);
  });
});

describe("Cartes thématiques", () => {
  const z = [zone("N", "zone", square(0, 0, 1, 1)), zone("S", "zone", square(0, 1, 1, 2))];
  const pts = [{ lat: 0.5, lng: 0.5, category: "a", value: 10 }, { lat: 0.6, lng: 0.4, category: "a", value: 20 }, { lat: 1.5, lng: 0.5, category: "b", value: 5 }];
  it("choroplèthe : comptage et moyenne par zone", () => {
    expect(choropleth(pts, z, "count").values.map((v) => v.v)).toEqual([2, 1]);
    expect(choropleth(pts, z, "mean").values.map((v) => v.v)).toEqual([15, 5]);
  });
  it("grille de densité", () => expect(densityGrid(pts).reduce((a, c) => a + Number(c.label.split(" ")[0]), 0)).toBe(3));
});
