import fs from "node:fs";
import { describe, expect, it } from "vitest";
import { importFile } from "../src/lib/import";

const run = async (name: string) => importFile(name, fs.readFileSync(new URL(`fixtures/${name}`, import.meta.url)));
const all = (r: Awaited<ReturnType<typeof run>>) => r.definition.sections.flatMap((s) => s.questions);
const types = (r: Awaited<ReturnType<typeof run>>) => Object.fromEntries(all(r).map((q) => [q.label, q.type]));

describe("Importation de documents", () => {
  it("Word : sections, choix, oui/non, tableau, signature", async () => {
    const r = await run("menage.docx");
    expect(r.definition.title).toBe("Enquête ménage à Hann");
    expect(r.definition.sections.map((s) => s.title)).toEqual(["Identification", "Équipements"]);
    expect(all(r).map((q) => q.type)).toEqual(["text", "select_one", "integer", "yes_no", "select_multiple", "matrix", "long_text", "signature"]);
    expect(all(r)[4].choices?.map((c) => c.label)).toEqual(["Robinet", "Puits", "Borne-fontaine"]);
    expect(all(r)[5].rows).toEqual(["Toilettes", "Électricité"]);
  });
  it("Excel XLSForm : choix, conditions, GPS", async () => {
    const r = await run("xlsform.xlsx");
    expect(all(r).map((q) => q.type)).toEqual(["select_one", "decimal", "gps"]);
    expect(all(r)[1].visibleIf).toEqual({ question: "a_parcelle", op: "=", value: "oui" });
  });
  it("ancien Excel .xls : liste de questions", async () => {
    const r = await run("liste.xls");
    expect(all(r).map((q) => q.type)).toEqual(["text", "select_one", "date"]);
    expect(all(r)[1].choices).toHaveLength(3);
  });
  it("CSV de données : une colonne par question", async () => {
    expect(types(await run("donnees.csv"))).toEqual({ Nom: "text", Quartier: "select_one", "Nombre d'enfants": "integer" });
  });
  for (const file of ["fiche.pdf", "scan.pdf", "photo.png"]) {
    it(`${file} : les 5 questions de la fiche`, async () => {
      const r = await run(file);
      expect(all(r).map((q) => q.type), JSON.stringify(r.definition, null, 1)).toEqual(["text", "text", "integer", "yes_no", "date"]);
    }, 90000);
  }
  it("texte, RTF et ODT", async () => {
    expect(all(await run("texte.txt")).map((q) => q.type)).toEqual(["text", "select_one", "decimal"]);
    expect(all(await run("fiche.rtf")).map((q) => q.label)).toEqual(["Nom du propriétaire", "Superficie"]);
    expect(all(await run("fiche.odt")).map((q) => q.label)).toEqual(["Nom complet", "Quartier"]);
  });
  it("refuse un format inconnu et un fichier corrompu", async () => {
    await expect(importFile("a.exe", Buffer.from("x"))).rejects.toThrow(/non pris en charge/);
    await expect(importFile("a.docx", Buffer.from("pas un zip"))).rejects.toThrow(/illisible/);
  });
});
