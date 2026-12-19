import type { Type } from "./form";

type Q = { label: string; type: Type; required?: boolean; hint?: string; choices?: string[]; min?: number; max?: number };
type S = { title: string; code?: string; repeatable?: boolean; questions: Q[] };
export type Template = { id: string; title: string; description: string; kinds: string[]; sensitive?: boolean; sections: S[] };

const consent: S = { title: "Consentement", code: "A.", questions: [
  { label: "Consentement de la personne enquêtée", type: "consent", required: true, hint: "Présentez-vous, expliquez l'objectif de l'enquête, précisez que la participation est volontaire et que les réponses restent confidentielles. Ne continuez qu'avec un accord clair." },
] };
const yn = ["Oui", "Non"];
const rating = ["Très satisfait", "Satisfait", "Peu satisfait", "Pas satisfait"];

export const TEMPLATES: Template[] = [
  { id: "menages", title: "Enquête ménages", description: "Profil du ménage, accès à l'eau, à l'électricité et à l'assainissement, position GPS du logement.", kinds: ["collecte", "recensement", "autre"],
    sections: [consent,
      { title: "Identification du ménage", code: "B.", questions: [
        { label: "Code du ménage", type: "text", required: true, hint: "Utilisez un code plutôt que le nom pour protéger l'identité." },
        { label: "Sexe du chef de ménage", type: "select_one", required: true, choices: ["Féminin", "Masculin"] },
        { label: "Âge du chef de ménage", type: "integer", min: 15, max: 110 },
        { label: "Nombre de personnes dans le ménage", type: "integer", required: true, min: 1, max: 60 } ] },
      { title: "Conditions de vie", code: "C.", questions: [
        { label: "Principale source d'eau potable", type: "select_one", choices: ["Robinet dans le logement", "Borne fontaine", "Puits", "Forage", "Autre"] },
        { label: "Le ménage a-t-il accès à l'électricité ?", type: "yes_no" },
        { label: "Type de toilettes", type: "select_one", choices: ["Chasse d'eau", "Latrines améliorées", "Latrines simples", "Aucune"] },
        { label: "Position du logement", type: "gps" },
        { label: "Observations", type: "long_text" } ] }] },
  { id: "satisfaction", title: "Satisfaction des usagers", description: "Mesurer l'avis des usagers sur un service : accueil, délais, propreté, coût.", kinds: ["satisfaction", "collecte", "autre"],
    sections: [consent,
      { title: "Profil de l'usager", code: "B.", questions: [
        { label: "Tranche d'âge", type: "select_one", choices: ["Moins de 18 ans", "18 à 35 ans", "36 à 59 ans", "60 ans et plus"] },
        { label: "Sexe", type: "select_one", choices: ["Féminin", "Masculin"] },
        { label: "Fréquence d'utilisation du service", type: "select_one", choices: ["Première fois", "Occasionnelle", "Régulière"] } ] },
      { title: "Évaluation du service", code: "C.", questions: [
        { label: "Qualité de l'accueil", type: "select_one", required: true, choices: rating },
        { label: "Rapidité du service", type: "select_one", required: true, choices: rating },
        { label: "Propreté des lieux", type: "select_one", choices: rating },
        { label: "Coût du service", type: "select_one", choices: rating },
        { label: "Recommanderiez-vous ce service ?", type: "yes_no" },
        { label: "Suggestions pour s'améliorer", type: "long_text" } ] }] },
  { id: "marche", title: "Étude de marché et prix", description: "Relevé des prix et de la disponibilité des produits par point de vente, avec position GPS.", kinds: ["etude_marche", "collecte", "autre"],
    sections: [
      { title: "Point de vente", code: "A.", questions: [
        { label: "Nom du point de vente", type: "text", required: true },
        { label: "Type de point de vente", type: "select_one", choices: ["Marché", "Boutique", "Supermarché", "Vendeur ambulant", "Autre"] },
        { label: "Position du point de vente", type: "gps", required: true },
        { label: "Photo de l'étal", type: "photo" } ] },
      { title: "Produits relevés", code: "B.", repeatable: true, questions: [
        { label: "Produit", type: "text", required: true },
        { label: "Unité de vente", type: "select_one", choices: ["Kilogramme", "Litre", "Pièce", "Sac", "Autre"] },
        { label: "Prix (FCFA)", type: "decimal", required: true, min: 0 },
        { label: "Produit disponible ?", type: "yes_no" } ] },
      { title: "Observations", code: "C.", questions: [{ label: "Remarques sur l'approvisionnement", type: "long_text" }] }] },
  { id: "infrastructures", title: "Recensement d'infrastructures", description: "Inventaire géolocalisé : écoles, forages, marchés, centres de santé… avec état et photo.", kinds: ["recensement", "collecte", "autre"],
    sections: [
      { title: "Identification", code: "A.", questions: [
        { label: "Type d'infrastructure", type: "select_one", required: true, choices: ["École", "Centre de santé", "Forage ou point d'eau", "Marché", "Route ou piste", "Autre"] },
        { label: "Nom ou description", type: "text", required: true },
        { label: "État général", type: "select_one", required: true, choices: ["Bon", "Moyen", "Mauvais", "Hors service"] } ] },
      { title: "Localisation et preuves", code: "B.", questions: [
        { label: "Position de l'infrastructure", type: "gps", required: true },
        { label: "Photo", type: "photo" },
        { label: "Remarques", type: "long_text" } ] }] },
  { id: "suivi", title: "Suivi-évaluation d'activité", description: "Suivre les activités d'un projet : lieu, bénéficiaires, avancement, difficultés.", kinds: ["suivi_evaluation", "autre"],
    sections: [
      { title: "Activité", code: "A.", questions: [
        { label: "Date de l'activité", type: "date", required: true },
        { label: "Intitulé de l'activité", type: "text", required: true },
        { label: "Lieu de l'activité", type: "gps" } ] },
      { title: "Bénéficiaires", code: "B.", questions: [
        { label: "Nombre de femmes", type: "integer", min: 0 }, { label: "Nombre d'hommes", type: "integer", min: 0 },
        { label: "Nombre de jeunes de moins de 25 ans", type: "integer", min: 0 } ] },
      { title: "Avancement", code: "C.", questions: [
        { label: "Statut de l'activité", type: "select_one", required: true, choices: ["Non démarrée", "En cours", "Terminée", "Suspendue"] },
        { label: "Difficultés rencontrées", type: "long_text" }, { label: "Photo de l'activité", type: "photo" } ] }] },
  { id: "sante", title: "Santé communautaire (données sensibles)", description: "Enquête sur l'accès aux soins et la prévention. Données de santé : consentement explicite et anonymisation exigés.", kinds: ["sante"], sensitive: true,
    sections: [
      { title: "Consentement explicite", code: "A.", questions: [
        { label: "Consentement explicite à la collecte de données de santé", type: "consent", required: true, hint: "Expliquez quelles informations de santé sont demandées, pourquoi, qui y aura accès, et que la personne peut refuser de répondre à toute question." },
        { label: "La personne enquêtée est-elle majeure ?", type: "yes_no", required: true, hint: "Pour un mineur, l'accord d'un parent ou tuteur est nécessaire." } ] },
      { title: "Identification anonymisée", code: "B.", questions: [
        { label: "Code anonyme de la personne", type: "text", required: true, hint: "Ne saisissez ni nom, ni téléphone : utilisez un code." },
        { label: "Sexe", type: "select_one", choices: ["Féminin", "Masculin"] },
        { label: "Âge", type: "integer", min: 0, max: 120 } ] },
      { title: "Accès aux soins", code: "C.", questions: [
        { label: "A consulté un service de santé au cours des 3 derniers mois ?", type: "yes_no" },
        { label: "Distance au centre de santé le plus proche", type: "select_one", choices: ["Moins de 1 km", "1 à 5 km", "Plus de 5 km"] },
        { label: "Dort sous une moustiquaire", type: "yes_no" } ] }] },
];

export const templateById = (id: string) => TEMPLATES.find((t) => t.id === id);
export const toDefinition = (t: Template, title?: string) => ({
  title: title ?? t.title, description: t.description,
  sections: t.sections.map((s) => ({ title: s.title, code: s.code, repeatable: s.repeatable,
    questions: s.questions.map((q) => ({ label: q.label, type: q.type, required: !!q.required, hint: q.hint, min: q.min, max: q.max,
      choices: q.choices?.map((label) => ({ label, value: "" })) })) })),
});
export const blankDefinition = (title: string) => ({ title, sections: [{ title: "Section A", code: "A.", questions: [] }] });

export const KINDS: Record<string, { label: string; hint: string; tools: string[] }> = {
  collecte: { label: "Enquête de collecte", hint: "Collecte de données par questionnaire sur le terrain.", tools: ["Formulaire", "Enquêteurs", "Zones", "Vérification", "Analyses"] },
  etude_marche: { label: "Étude de marché", hint: "Prix, offre, concurrence, comportements d'achat.", tools: ["Formulaire", "Carte des points de vente", "Analyses", "Exports"] },
  recensement: { label: "Recensement et cartographie", hint: "Inventaire géolocalisé de ménages ou d'équipements.", tools: ["Formulaire", "Zones", "Carte", "Exports QGIS"] },
  satisfaction: { label: "Satisfaction et opinion", hint: "Mesurer l'avis des usagers ou des bénéficiaires.", tools: ["Formulaire", "Analyses", "Rapport"] },
  suivi_evaluation: { label: "Suivi-évaluation", hint: "Suivre les activités, indicateurs et résultats d'un programme.", tools: ["Formulaire", "Analyses", "Carte", "Exports"] },
  sante: { label: "Santé et données sensibles", hint: "Études touchant à la santé ou à la vie privée : protection renforcée.", tools: ["Formulaire", "Vérification", "Journal", "Analyses"] },
  autre: { label: "Autre étude", hint: "Un autre type d'étude : choisissez librement vos outils.", tools: ["Formulaire", "Zones", "Carte", "Analyses", "Exports"] },
};
