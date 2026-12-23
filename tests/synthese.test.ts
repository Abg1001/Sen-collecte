import { describe, expect, it } from "vitest";
import { synthesise } from "../src/lib/synthese";
import type { Col, Row } from "../src/lib/analyse";

const cols: Col[] = [
  { key: "statut", label: "Statut", type: "meta" }, { key: "enqueteur", label: "Enquêteur", type: "meta" }, { key: "zone", label: "Zone", type: "meta" }, { key: "date_collecte", label: "Date", type: "meta" },
  { key: "eau", label: "Accès à l'eau", type: "yes_no" }, { key: "quartier", label: "Quartier", type: "select_one" }, { key: "revenu", label: "Revenu", type: "integer" }, { key: "taille", label: "Taille du ménage", type: "integer" },
  { key: "latitude", label: "Lat", type: "decimal" }, { key: "longitude", label: "Lng", type: "decimal" },
];
// 80 ménages : l'accès à l'eau dépend du quartier ; le revenu dépend de la taille
const rows: Row[] = Array.from({ length: 80 }, (_, i) => {
  const q = i % 2 ? "Médina" : "Pikine", eau = q === "Médina" ? (i % 10 === 1 ? "Non" : "Oui") : (i % 10 === 0 ? "Oui" : "Non"), taille = 3 + (i % 7);
  return { statut: i % 9 === 0 ? "À corriger" : "Validée", enqueteur: i < 60 ? "Awa" : "Moussa", zone: q, date_collecte: `2026-12-${String(1 + (i % 20)).padStart(2, "0")}T10:00:00Z`, eau, quartier: q, revenu: 50000 + taille * 12000 + ((i * 37) % 9) * 800, taille,
    latitude: 14.7 + (i % 10) * 0.0004 + (i % 2) * 0.05, longitude: -17.4 + Math.floor(i / 10) * 0.0004, precision_m: 4 };
});
describe("Synthèse automatique", () => {
  const s = synthesise(cols, rows);
  it("résultats marquants et qualité", () => {
    expect(s.headline[0]).toMatch(/80 soumission/); expect(s.headline.some((h) => h.includes("intervalle de confiance"))).toBe(true);
    expect(s.quality.some((q) => /géolocalisées/.test(q.text))).toBe(true);
  });
  it("détecte les vrais liens et pas d'autres", () => {
    const txt = s.associations.map((a) => a.text).join("\n");
    expect(txt).toMatch(/Accès à l'eau.*Quartier|Quartier.*Accès à l'eau/); expect(txt).toMatch(/Revenu.*Taille du ménage/);
    expect(s.associations.every((a) => a.p < 0.05)).toBe(true);
  });
  it("compare les enquêteurs et lit la répartition spatiale", () => {
    expect(s.agents.join(" ")).toMatch(/Awa est le plus actif/);
    expect(s.space.length).toBeGreaterThan(0);
  });
  it("reste muet quand il n'y a pas assez de données", () => {
    const t = synthesise(cols, rows.slice(0, 5)); expect(t.associations).toHaveLength(0);
  });
});
