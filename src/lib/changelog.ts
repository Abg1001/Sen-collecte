/** Journal des nouveautés montré aux utilisateurs après une mise à jour. Ajoutez une entrée à chaque version publiée (et changez la version dans package.json). */
export type Release = { version: string; date: string; title: string; items: string[] };

export const CHANGELOG: Release[] = [
  { version: "1.3.2", date: "2026-12-23", title: "Correctif Analyses", items: [
    "Correction du chargement des données dans Analyses (requête des géométries simplifiée).",
  ] },
  { version: "1.3.1", date: "2026-12-23", title: "Cartes avec vrai fond de carte", items: [
    "Les cartes thématiques s'affichent maintenant sur un vrai fond : plan OpenStreetMap, plan clair ou satellite.",
    "Le fond est inclus dans l'image PNG, le SVG et le PDF exportés, avec son crédit.",
  ] },
  { version: "1.3.0", date: "2026-12-23", title: "Analyses approfondies et atelier de cartes", items: [
    "Synthèse automatique de l'enquête : résultats marquants avec intervalles de confiance, qualité des données, comparaison des enquêteurs et répartition spatiale.",
    "Tests statistiques (khi-deux, ANOVA, corrélation, tendance) : les liens significatifs entre questions sont détectés et expliqués.",
    "Chaque diagramme est interprété selon son type (secteurs, barres, courbes) avec prudence sur la fiabilité.",
    "Nouvel atelier de cartes thématiques : situation géographique, localisation des résultats, symboles proportionnels, classes, densité, zones colorées — pour points, lignes et polygones.",
    "Cartes complètes : titre, flèche du nord, barre d'échelle, légende, coordonnées, source. Export PNG, SVG, PDF (impression) et GeoJSON.",
  ] },
  { version: "1.2.2", date: "2026-12-22", title: "Contact du concepteur", items: [
    "Les coordonnées du concepteur (WhatsApp, appel, e-mail) sont affichées sur la page d'accueil et dans les pages de confidentialité et conditions.",
  ] },
  { version: "1.2.1", date: "2026-12-22", title: "Hors ligne, exports et mises à jour", items: [
    "Les exports Shapefile et GeoPackage contiennent maintenant les vrais polygones et lignes relevés (couches séparées : points, lignes, polygones).",
    "Vous êtes prévenu quand une nouvelle version est disponible, et vous pouvez la mettre à jour d'un geste sans perdre vos enquêtes.",
    "Ce message vous présente les nouveautés après chaque mise à jour.",
    "Ouvrir le lien sans réseau vous ramène à votre espace de collecte, si vous vous y êtes déjà connecté une fois avec du réseau.",
  ] },
  { version: "1.2.0", date: "2026-12-22", title: "Géométrie d'étude, carte et vérification", items: [
    "Géométrie d'étude par formulaire : point, ligne ou polygone (bâti, parcelle, bornes), relevée avant, pendant ou après l'enquête avec le GPS.",
    "Hors de votre zone, vous pouvez toujours envoyer les enquêtes déjà terminées.",
    "Carte : bouton de position, fond de carte, modification d'une géométrie puis reprise de l'enquête, itinéraire routier.",
    "Vérification en tableau : voir, modifier, supprimer (corbeille), statuts Valider / En attente / Retourner avec motif.",
  ] },
  { version: "1.1.1", date: "2026-12-20", title: "Accueil public, espaces personnels et projets", items: [
    "Page d'accueil publique et création d'un espace personnel pour mener sa propre étude.",
    "Projets avec modèles de formulaires, politique de confidentialité et conditions d'utilisation.",
    "Le Super Administrateur voit tous les projets et espaces et peut suspendre ce qui n'est pas conforme.",
  ] },
];

const num = (v: string) => v.split(".").map((x) => parseInt(x, 10) || 0);
/** Compare deux versions « 1.2.0 » : négatif si a < b. */
export function compareVersions(a: string, b: string) {
  const x = num(a), y = num(b);
  for (let i = 0; i < 3; i++) if ((x[i] ?? 0) !== (y[i] ?? 0)) return (x[i] ?? 0) - (y[i] ?? 0);
  return 0;
}
/** Nouveautés publiées après `seen` et jusqu'à `current` incluse, de la plus récente à la plus ancienne. */
export const releasesBetween = (seen: string, current: string) =>
  CHANGELOG.filter((r) => compareVersions(r.version, seen) > 0 && compareVersions(r.version, current) <= 0).sort((a, b) => compareVersions(b.version, a.version));
