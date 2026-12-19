/** Version des conditions d'utilisation et de la politique de confidentialité (enregistrée à l'inscription). */
export const TERMS_VERSION = "2026-12";
export const TERMS_DATE = "19 décembre 2026";

/** Coordonnées de l'exploitant, à renseigner dans les variables d'environnement du serveur. */
export const operator = () => ({
  name: process.env.LEGAL_OPERATOR || "l'exploitant de cette plateforme",
  email: process.env.LEGAL_EMAIL || "",
  address: process.env.LEGAL_ADDRESS || "",
});
