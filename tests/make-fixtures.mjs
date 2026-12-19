// Fabrique les documents d'essai dans tests/fixtures (PDF texte, PDF scanné, image, Word, Excel…).
import fs from "node:fs";
import { Document, HeadingLevel, Packer, Paragraph, Table, TableCell, TableRow } from "docx";
import * as XLSX from "@e965/xlsx";
import { PDFDocument, StandardFonts } from "pdf-lib";
import { createCanvas } from "@napi-rs/canvas";

const out = (n, b) => fs.writeFileSync(new URL(`fixtures/${n}`, import.meta.url), b);
const p = (text, o = {}) => new Paragraph({ text, ...o });
const row = (...c) => new TableRow({ children: c.map((t) => new TableCell({ children: [p(t)] })) });
out("menage.docx", await Packer.toBuffer(new Document({ sections: [{ children: [
  p("Enquête ménage à Hann", { heading: HeadingLevel.TITLE }),
  p("Section 1 : Identification", { heading: HeadingLevel.HEADING_1 }),
  p("1. Nom du chef de ménage : ………………"), p("2. Sexe : ☐ Masculin ☐ Féminin"), p("3. Âge : ______"),
  p("4. Le ménage possède-t-il une parcelle ? Oui / Non"),
  p("5. Quelles sont les sources d'eau ? (plusieurs réponses)"), p("Robinet", { bullet: { level: 0 } }), p("Puits", { bullet: { level: 0 } }), p("Borne-fontaine", { bullet: { level: 0 } }),
  p("Section 2 : Équipements", { heading: HeadingLevel.HEADING_1 }),
  new Table({ rows: [row("Équipement", "Bon", "Moyen", "Mauvais"), row("Toilettes", "", "", ""), row("Électricité", "", "", "")] }),
  p("Observations :"), p("Signature de l'enquêté :"),
] }] })));

const book = (sheets) => { const wb = XLSX.utils.book_new(); for (const [n, rows] of Object.entries(sheets)) XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(rows), n); return wb; };
out("xlsform.xlsx", XLSX.write(book({
  survey: [["type", "name", "label", "required", "relevant"], ["begin group", "g1", "Parcelle"], ["select_one oui_non", "a_parcelle", "Avez-vous une parcelle ?", "yes"], ["decimal", "surface", "Superficie", "", "${a_parcelle} = 'oui'"], ["geopoint", "position", "Position"], ["end group"]],
  choices: [["list_name", "name", "label"], ["oui_non", "oui", "Oui"], ["oui_non", "non", "Non"]],
}), { type: "buffer", bookType: "xlsx" }));
const list = [["Section", "Question", "Type", "Choix", "Obligatoire"], ["Commerce", "Nom du commerce", "texte", "", "oui"], ["Commerce", "Activité", "choix unique", "Vente;Service;Artisanat", ""], ["Commerce", "Date de création", "date", "", ""]];
out("liste.xls", XLSX.write(book({ Questions: list }), { type: "buffer", bookType: "biff8" }));
out("donnees.csv", "Nom;Quartier;Nombre d'enfants\nAwa;Hann;2\nMoussa;Bel-Air;3\nFatou;Hann;1\nOmar;Bel-Air;0\n");

const lines = ["FICHE DE RECENSEMENT", "SECTION A : IDENTITE", "1. Nom et prenom : ....................", "2. Profession : ....................", "3. Nombre d'enfants : ........", "4. Etes-vous locataire ? Oui / Non", "5. Date de naissance : ........"];
const pdf = await PDFDocument.create();
const font = await pdf.embedFont(StandardFonts.Helvetica);
const page = pdf.addPage([595, 842]);
lines.forEach((l, i) => page.drawText(l, { x: 50, y: 790 - i * 26, size: 12, font }));
out("fiche.pdf", await pdf.save());

const canvas = createCanvas(1240, 700), g = canvas.getContext("2d");
g.fillStyle = "#fff"; g.fillRect(0, 0, 1240, 700); g.fillStyle = "#000"; g.font = "32px sans-serif";
lines.forEach((l, i) => g.fillText(l, 80, 80 + i * 64));
const png = canvas.toBuffer("image/png");
out("photo.png", png);
const scan = await PDFDocument.create();
scan.addPage([595, 336]).drawImage(await scan.embedPng(png), { x: 0, y: 0, width: 595, height: 336 });
out("scan.pdf", await scan.save());

out("texte.txt", "# Enquête marché\n## Vendeur\nNom du vendeur :\nType de produit :\n- Légumes\n- Poisson\n- Tissu\nMontant du loyer (FCFA) :\n");
