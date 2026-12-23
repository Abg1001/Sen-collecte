import { describe, expect, it } from "vitest";
import { anova, chi2P, chiSquare, fP, nearestNeighbour, pearson, tP, trend, uniformTest, wilson } from "../src/lib/stats";

const near = (a: number, b: number, tol = 0.002) => expect(Math.abs(a - b)).toBeLessThan(tol);
describe("Statistiques", () => {
  it("lois de probabilité (valeurs de référence des tables)", () => {
    near(chi2P(3.841, 1), 0.05); near(chi2P(5.991, 2), 0.05); near(chi2P(16.919, 9), 0.05); near(chi2P(0, 3), 1);
    near(tP(2.228, 10), 0.05); near(tP(1.96, 1000), 0.05, 0.003);
    near(fP(4.103, 2, 10), 0.05); near(fP(3.885, 2, 12), 0.05);
  });
  it("intervalle de Wilson", () => {
    const w = wilson(50, 100); near(w.lo, 0.404, 0.003); near(w.hi, 0.596, 0.003);
    expect(wilson(0, 0)).toEqual({ lo: 0, hi: 0 });
  });
  it("khi-deux d'indépendance : lien net vs aucun lien", () => {
    const lie = chiSquare([[40, 10], [10, 40]]);
    expect(lie.p).toBeLessThan(0.001); expect(lie.v).toBeGreaterThan(0.5); expect(lie.df).toBe(1);
    expect(chiSquare([[25, 25], [25, 25]]).p).toBeGreaterThan(0.99);
    expect(chiSquare([[5, 5]]).df).toBe(0);
  });
  it("répartition égale, corrélation, tendance, ANOVA", () => {
    expect(uniformTest([25, 25, 25, 25]).p).toBeGreaterThan(0.99); expect(uniformTest([70, 10, 10, 10]).p).toBeLessThan(0.001);
    const xs = Array.from({ length: 30 }, (_, i) => i), r = pearson(xs, xs.map((x) => 2 * x + 1)); near(r.r, 1, 1e-9); expect(r.p).toBeLessThan(0.001);
    expect(pearson(xs, xs.map((x) => (x % 2 ? 1 : -1))).p).toBeGreaterThan(0.2);
    const t = trend([1, 2, 3, 4, 5, 6, 7, 8]); near(t.slope, 1, 1e-9); expect(t.p).toBeLessThan(0.001);
    expect(anova([[1, 2, 3, 2], [10, 11, 12, 11], [20, 21, 19, 20]]).p).toBeLessThan(0.001);
    expect(anova([[1, 2, 3, 4], [1, 2, 3, 4]]).p).toBeGreaterThan(0.9);
  });
  it("plus proche voisin : regroupé vs régulier", () => {
    const grid = Array.from({ length: 100 }, (_, i) => ({ lat: 14.7 + Math.floor(i / 10) * 0.001, lng: -17.4 + (i % 10) * 0.001 }));
    expect(nearestNeighbour(grid)!.r).toBeGreaterThan(1.5);
    const clustered = [...Array.from({ length: 40 }, (_, i) => ({ lat: 14.7 + (i % 7) * 1e-5, lng: -17.4 + Math.floor(i / 7) * 1e-5 })), ...Array.from({ length: 40 }, (_, i) => ({ lat: 14.75 + (i % 7) * 1e-5, lng: -17.35 + Math.floor(i / 7) * 1e-5 }))];
    expect(nearestNeighbour(clustered)!.r).toBeLessThan(0.3);
    expect(nearestNeighbour(grid.slice(0, 3))).toBeNull();
  });
});
