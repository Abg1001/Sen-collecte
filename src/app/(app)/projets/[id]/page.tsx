import { ArrowLeft, BarChart3, CheckCircle2, Circle, ClipboardCheck, Download, FileText, FolderKanban, Lock, MapPinned, Users } from "lucide-react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ApiButton } from "@/components/client";
import { AddForm, Moderation } from "@/components/project-client";
import { Compliance, KindIcon, ProjectStatus, SensitiveBadge } from "@/components/project-ui";
import { Status, Title } from "@/components/ui";
import { page } from "@/lib/auth";
import { KINDS, TEMPLATES } from "@/lib/templates";

export default async function Projet({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const { me, data } = await page(["super_admin", "group_admin"], async (db) => {
    const p = (await db.query(`SELECT p.*, t.name AS group_name, u.full_name AS owner_name, u.username AS owner_username
      FROM projects p JOIN tenants t ON t.id = p.tenant_id LEFT JOIN users u ON u.id = p.created_by WHERE p.id = $1`, [id])).rows[0];
    if (!p) return null;
    const forms = (await db.query(`SELECT f.id, f.title, f.status,
        (SELECT count(*)::int FROM submissions s WHERE s.deleted_at IS NULL AND s.form_id = f.id) AS n,
        (SELECT count(*)::int FROM submissions s WHERE s.deleted_at IS NULL AND s.form_id = f.id AND s.status = 'approved') AS ok
      FROM project_forms pf JOIN forms f ON f.id = pf.form_id WHERE pf.project_id = $1 ORDER BY f.created_at`, [id])).rows;
    const agents = (await db.query("SELECT count(*)::int AS n FROM users WHERE tenant_id = $1 AND role = 'agent'", [p.tenant_id])).rows[0].n;
    const zones = (await db.query("SELECT count(*)::int AS n FROM zones WHERE tenant_id = $1", [p.tenant_id])).rows[0].n;
    return { p, forms, agents, zones };
  });
  if (!data) notFound();
  const { p, forms, agents, zones } = data;
  const isSuper = me.role === "super_admin";
  const total = forms.reduce((a, f) => a + f.n, 0), approved = forms.reduce((a, f) => a + f.ok, 0);
  const steps = [
    ["Créer ou choisir un formulaire", forms.length > 0, "/formulaires", FileText],
    ["Déployer le formulaire aux enquêteurs", forms.some((f) => f.status === "deployed"), "/formulaires", ClipboardCheck],
    ["Créer les comptes des enquêteurs", agents > 0, "/users", Users],
    ["Dessiner les zones d'intervention", zones > 0, "/zones", MapPinned],
    ["Recevoir et vérifier les enquêtes", total > 0, "/enquetes", ClipboardCheck],
    ["Analyser et exporter les résultats", approved > 0, "/analyses", BarChart3],
  ] as const;
  const templates = TEMPLATES.map((t) => ({ id: t.id, title: t.title, questions: t.sections.reduce((a, s) => a + s.questions.length, 0) }));
  return (
    <>
      <Link href="/projets" className="mb-3 inline-flex items-center gap-1.5 text-sm text-gray-600 hover:text-brand-800"><ArrowLeft size={15} />Tous les projets</Link>
      <Title icon={FolderKanban} sub={`${KINDS[p.kind]?.label ?? p.kind}${isSuper ? ` · espace « ${p.group_name} »` : ""}`}
        action={<span className="flex flex-wrap gap-2"><ProjectStatus value={p.status} /><Compliance value={p.compliance} /></span>}>{p.name}</Title>
      {p.moderation_note && (
        <div className={`mb-5 rounded-xl border p-4 text-sm ${p.status === "suspended" ? "border-red-200 bg-red-50 text-red-900" : "border-blue-200 bg-blue-50 text-blue-900"}`} role="status">
          <p className="font-semibold">Décision du Super Administrateur{p.moderated_at ? ` · ${new Date(p.moderated_at).toLocaleDateString("fr-FR")}` : ""}</p>
          <p className="mt-1 whitespace-pre-line">{p.moderation_note}</p>
        </div>
      )}
      <div className="grid gap-5 lg:grid-cols-[1fr_22rem]">
        <div className="space-y-5">
          {p.description && <div className="card"><p className="whitespace-pre-line text-gray-700">{p.description}</p></div>}
          <section className="card space-y-4">
            <div className="flex items-center justify-between gap-3"><h2 className="font-display text-lg font-bold">Formulaires du projet</h2><span className="text-sm text-gray-500">{forms.length}</span></div>
            {forms.length === 0 && <p className="text-sm text-gray-500">Aucun formulaire pour le moment.</p>}
            <div className="grid gap-3 sm:grid-cols-2">
              {forms.map((f) => (
                <Link key={f.id} href={`/formulaires/${f.id}`} className="rounded-xl border p-3.5 transition hover:border-brand-500 hover:bg-brand-50/50">
                  <div className="flex items-start justify-between gap-2"><p className="font-semibold leading-snug">{f.title}</p><Status value={f.status} /></div>
                  <p className="mt-2 text-xs text-gray-500">{f.n} enquête(s) · {f.ok} validée(s)</p>
                </Link>
              ))}
            </div>
            {!isSuper && p.status === "active" && <div className="border-t pt-4"><AddForm projectId={p.id} templates={templates} /></div>}
          </section>
          {!isSuper && (
            <section className="card">
              <h2 className="font-display text-lg font-bold">Avancement</h2>
              <ol className="mt-3 space-y-2">
                {steps.map(([label, done, href, Icon]) => (
                  <li key={label}><Link href={href} className="flex items-center gap-3 rounded-lg px-2 py-2 transition hover:bg-brand-50">
                    {done ? <CheckCircle2 size={20} className="text-brand-600" /> : <Circle size={20} className="text-gray-300" />}
                    <span className={done ? "text-gray-500 line-through decoration-gray-300" : "font-medium"}>{label}</span><Icon size={16} className="ml-auto text-gray-400" />
                  </Link></li>
                ))}
              </ol>
            </section>
          )}
        </div>
        <aside className="space-y-5">
          <section className="card space-y-3">
            <h2 className="font-display text-lg font-bold">Protection des données</h2>
            <SensitiveBadge personal={p.personal_data} sensitive={p.sensitive_data} />
            <p className="text-sm text-gray-600">Engagement de conformité déclaré le {new Date(p.commitment_at).toLocaleDateString("fr-FR")}{p.owner_name ? ` par ${p.owner_name}` : ""}.</p>
            {(p.personal_data || p.sensitive_data) && <p className="text-sm text-gray-600">Consentement de chaque personne, minimisation des données et accès limité sont requis.</p>}
            <p className="text-sm"><Link href="/confidentialite" target="_blank" className="font-semibold text-brand-700 hover:underline">Politique de confidentialité</Link> · <Link href="/conditions" target="_blank" className="font-semibold text-brand-700 hover:underline">Conditions</Link></p>
            <p className="flex items-center gap-2 text-xs text-gray-500"><Lock size={13} />Accès : l'espace propriétaire et le Super Administrateur (supervision journalisée).</p>
          </section>
          {isSuper && (
            <section className="card space-y-3">
              <h2 className="font-display text-lg font-bold">Décision du Super Administrateur</h2>
              <p className="text-sm text-gray-600">Titulaire : {p.owner_name ?? "—"}{p.owner_username ? ` (@${p.owner_username})` : ""}. {total} enquête(s) reçue(s).</p>
              <Moderation projectId={p.id} status={p.status} />
              <p className="text-xs text-gray-500">Suspendre ou archiver met en pause les formulaires du projet ; réactiver les remet comme avant. Chaque décision est inscrite au journal.</p>
            </section>
          )}
          {!isSuper && p.status !== "suspended" && (
            <section className="card space-y-2">
              <h2 className="font-display text-lg font-bold">Gestion</h2>
              <ApiButton url={`/api/v1/projects/${p.id}`} data={{ status: p.status === "archived" ? "active" : "archived" }} label={p.status === "archived" ? "Réactiver le projet" : "Archiver le projet"} />
            </section>
          )}
          {!isSuper && <Link href="/exports" className="btn-light w-full"><Download size={16} />Exporter les données</Link>}
          <p className="flex items-center gap-2 text-xs text-gray-400"><KindIcon kind={p.kind} size={14} />Créé le {new Date(p.created_at).toLocaleDateString("fr-FR")}</p>
        </aside>
      </div>
    </>
  );
}
