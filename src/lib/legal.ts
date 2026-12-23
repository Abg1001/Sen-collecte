/** Version des conditions d'utilisation et de la politique de confidentialité (enregistrée à l'inscription). */
export const TERMS_VERSION = "2026-12";
export const TERMS_DATE = "19 décembre 2026";

/** Coordonnées de l'exploitant et du concepteur. Les variables d'environnement LEGAL_* du serveur, si renseignées, priment. */
export const CONTACT = { name: "Alioune B. Gueye", email: "laiounegueye000@gmail.com", phone: "+221 77 113 75 47", phoneRaw: "221771137547" };

export const operator = () => ({
  name: process.env.LEGAL_OPERATOR || CONTACT.name,
  email: process.env.LEGAL_EMAIL || CONTACT.email,
  address: process.env.LEGAL_ADDRESS || "",
  phone: CONTACT.phone,
});
