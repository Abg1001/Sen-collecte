import { describe, expect, it } from "vitest";
import { breaks, buildMap, composeMap, type Layout, type Params } from "../src/lib/cartography";

const zone = (id: string, x: number) => ({ id, name: "Zone " + id, kind: "zone" as const, color: "#2563eb", geometry: { type: "Polygon" as const, coordinates: [[[x, 14.7], [x + 0.02, 14.7], [x + 0.02, 14.72], [x, 14.72], [x, 14.7]]] } });
const zones = [zone("a", -17.45), zone("b", -17.42)];
const columns = [{ key: "statut", label: "Statut" }, { key: "age", label: "Âge", type: "integer" }];
const rows = Array.from({ length: 30 }, (_, i) => ({ id: String(i), statut: i % 3 ? "Validée" : "À corriger", age: 20 + i, latitude: 14.7 + (i % 6) * 0.003, longitude: -17.45 + (i % 5) * 0.007 + (i > 20 ? 0.03 : 0) }));
const geoms = [{ id: "1", kind: "polygon" as const, geometry: { type: "Polygon", coordinates: [[[-17.449, 14.701], [-17.447, 14.701], [-17.447, 14.703], [-17.449, 14.701]]] } }];
const P: Params = { kind: "situation", by: "statut", num: "age", agg: "count", classes: 4, method: "quantile", showZones: true };
const L: Layout = { title: "Test", subtitle: "sous", author: "A", source: "Source", paper: "A4l", north: true, scale: true, legend: true, graticule: true, frame: true, showTitle: true, background: "white", basemap: "none" };

describe("cartographie thématique", () => {
  it("classes : bornes croissantes", () => {
    const b = breaks([1, 2, 3, 4, 5, 6, 7, 8, 9, 10], 4, "equal");
    expect(b).toEqual([1, 3.25, 5.5, 7.75, 10]);
    expect(breaks([5, 5, 5], 4, "quantile")).toEqual([5, 5]);
  });
  for (const kind of ["situation", "results", "proportional", "classes", "density", "choropleth"] as const) {
    it(`carte « ${kind} » : SVG complet avec nord, échelle, légende`, () => {
      const m = buildMap({ title: "Enq", columns, rows, zones, geoms }, { ...P, kind });
      expect(m.count).toBe(30);
      const out = composeMap(m.draw, m.legends, { ...L, title: m.title });
      expect(out.svg).toContain('aria-label="Nord"');
      expect(out.svg).toContain('aria-label="Échelle"');
      expect(out.svg).toContain("Légende");
      expect(out.svg).toContain("EPSG:3857");
      expect(out.metersPerPx).toBeGreaterThan(0);
      expect(m.notes.length).toBeGreaterThan(0);
    });
  }
  it("échelle : à 14,7° N, 1 px ≈ plus petit qu'à l'équateur", () => {
    const m = buildMap({ title: "E", columns, rows, zones, geoms }, P);
    const out = composeMap(m.draw, m.legends, L);
    expect(out.metersPerPx).toBeGreaterThan(1);
    expect(out.metersPerPx).toBeLessThan(40);
  });
  it("options désactivées : pas de nord ni d'échelle", () => {
    const m = buildMap({ title: "E", columns, rows, zones, geoms }, P);
    const out = composeMap(m.draw, m.legends, { ...L, north: false, scale: false, legend: false });
    expect(out.svg).not.toContain('aria-label="Nord"');
    expect(out.svg).not.toContain("Légende");
  });
  it("la géométrie relevée remplace le point (polygone dessiné)", () => {
    const m = buildMap({ title: "E", columns, rows, zones, geoms }, { ...P, kind: "results" });
    expect(m.draw.shapes.length).toBe(1);
    expect(m.draw.points.length).toBe(29);
  });
  it("aucune donnée : avertissement", () => {
    expect(buildMap({ title: "E", columns, rows: [], zones, geoms: [] }, P).warn).toMatch(/Aucune/);
  });
});

describe("fond de carte", () => {
  it("les tuiles couvrent le cadre, avec crédit", async () => {
    const { tileUrl } = await import("../src/lib/cartography");
    const m = buildMap({ title: "E", columns, rows, zones, geoms }, P);
    const out = composeMap(m.draw, m.legends, { ...L, basemap: "osm" });
    expect(out.tiles.length).toBeGreaterThan(0);
    expect(out.tiles.length).toBeLessThanOrEqual(80);
    expect(out.tiles[0]).toMatch(/^https:\/\/tile\.openstreetmap\.org\/\d+\/\d+\/\d+\.png$/);
    expect(out.svg).toContain("<image");
    expect(out.svg).toContain("OpenStreetMap");
    // Les indices de tuile suivent la formule « slippy map » : la tuile qui contient (14.71, -17.44) existe au zoom choisi.
    const z = parseInt(out.tiles[0].split("/").slice(-3)[0]), n = 2 ** z;
    const tx = Math.floor(((-17.44 + 180) / 360) * n), ty = Math.floor(((1 - Math.log(Math.tan((14.71 * Math.PI) / 180) + 1 / Math.cos((14.71 * Math.PI) / 180)) / Math.PI) / 2) * n);
    expect(out.tiles).toContain(`https://tile.openstreetmap.org/${z}/${tx}/${ty}.png`);
    expect(tileUrl("https://{s}.x/{z}/{x}/{y}.png", 3, 4, 5)).toMatch(/^https:\/\/[a-d]\.x\/3\/4\/5\.png$/);
    expect(composeMap(m.draw, m.legends, { ...L, basemap: "none" }).tiles).toHaveLength(0);
    const e = composeMap(m.draw, m.legends, { ...L, basemap: "esri" });
    expect(e.tiles[0]).toContain("World_Imagery");
  });
});
