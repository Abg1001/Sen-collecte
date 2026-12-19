import { z } from "zod";
import { body, HttpError, route } from "@/lib/api";
import { deploy, loadDefinition, saveDefinition } from "@/lib/forms";

/** Groupe : déploie son formulaire, ou copie un modèle général. Super Administrateur : diffuse un modèle à des groupes. */
export const POST = route(["super_admin", "group_admin"], async ({ db, me, req, id }) => {
  const input = await body(req, z.object({ groupIds: z.array(z.uuid()).max(500).optional(), copy: z.boolean().optional() }));
  const { form, definition } = await loadDefinition(db, id);
  if (form.tenant_id) { await deploy(db, id); return { ok: true, deployed: 1 }; }

  const copy = async (tenant: string) => {
    const existing = (await db.query("SELECT id FROM forms WHERE source_form_id=$1 AND tenant_id=$2 AND status <> 'archived'", [id, tenant])).rows[0];
    const saved = await saveDefinition(db, me, definition, existing?.id, tenant);
    await db.query("UPDATE forms SET source_form_id=$2 WHERE id=$1", [saved.id, id]);
    return saved.id;
  };
  if (input.copy && me.role === "group_admin") return { id: await copy(me.tenant_id!) };
  if (me.role !== "super_admin") throw new HttpError(403, "Accès refusé");
  const groups = (await db.query("SELECT id FROM tenants WHERE status='active' AND ($1::uuid[] IS NULL OR id = ANY($1))", [input.groupIds ?? null])).rows;
  if (!groups.length) throw new HttpError(400, "Aucun groupe actif");
  for (const g of groups) await deploy(db, await copy(g.id));
  await db.query("UPDATE forms SET status='ready' WHERE id=$1", [id]);
  return { ok: true, deployed: groups.length };
});
