import { z } from "zod";
import { TYPES } from "./form";
export const name = z.string().trim().min(2, "Nom trop court").max(100);
export const username = z.string().trim().toLowerCase().regex(/^[a-z0-9_.-]{3,50}$/, "Identifiant : 3 à 50 caractères (lettres sans accent, chiffres, _ . -)");
export const status = z.enum(["active", "suspended"]);
export const newPassword = z.string().min(10, "Au moins 10 caractères").max(200)
  .refine((p) => /[a-zA-Z]/.test(p) && /[0-9]/.test(p), "Au moins une lettre et un chiffre");

const short = z.string().max(2000);
const question = z.object({
  name: z.string().max(60).default(""), label: short, type: z.enum(Object.keys(TYPES) as [keyof typeof TYPES]),
  required: z.boolean().default(false), hint: short.nullish().transform((v) => v ?? undefined),
  choices: z.array(z.object({ value: z.coerce.string().max(100), label: z.coerce.string().max(500) })).max(500).nullish().transform((v) => v ?? undefined),
  rows: z.array(z.string().max(500)).max(100).nullish().transform((v) => v ?? undefined),
  min: z.number().nullish().transform((v) => v ?? undefined), max: z.number().nullish().transform((v) => v ?? undefined),
  calculation: z.string().max(500).nullish().transform((v) => v ?? undefined),
  visibleIf: z.object({ question: z.string(), op: z.enum(["=", "!=", ">", "<", "contains"]), value: z.coerce.string() }).nullish(),
});
export const definitionSchema = z.object({
  title: z.string().trim().min(1, "Donnez un titre au formulaire").max(200),
  description: short.nullish().transform((v) => v ?? undefined),
  instructions: z.string().max(5000).nullish().transform((v) => v ?? undefined),
  geometry: z.object({ kind: z.enum(["point", "line", "polygon"]), required: z.boolean().default(false), maxAccuracy: z.number().min(0.1).max(1000).nullish().transform((v) => v ?? undefined) }).nullish().transform((v) => v ?? undefined),
  sections: z.array(z.object({ title: z.string().max(300).default("Section"), code: z.string().max(12).optional(), repeatable: z.boolean().optional(), questions: z.array(question).max(500) })).max(100),
});

export const zoneInput = z.object({
  name, kind: z.enum(["zone", "commune"]).default("zone"),
  color: z.string().regex(/^#[0-9a-fA-F]{6}$/, "Couleur invalide").default("#16a870"),
  geometry: z.any(), agentIds: z.array(z.uuid()).max(500).default([]),
});
