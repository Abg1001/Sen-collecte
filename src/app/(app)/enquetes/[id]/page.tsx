import { notFound } from "next/navigation";
import { MapView } from "@/components/map";
import { Review } from "@/components/review";
import { Status, Title } from "@/components/ui";
import { page } from "@/lib/auth";
import type { Section } from "@/lib/form";
import { GEO_TYPES, MEDIA_TYPES, display, sectionKey, visible, type Answers, type Question } from "@/lib/form";
import { loadSubmission } from "@/lib/submissions";

const date = (d: string | Date) => new Date(d).toLocaleString("fr-FR", { timeZone: "Africa/Dakar", dateStyle: "medium", timeStyle: "short" });

function Answer({ q, v }: { q: Question; v: any }) {
  if (v && MEDIA_TYPES.includes(q.type)) {
    const url = `/api/v1/media/${v.media}`;
    if (v.mime.startsWith("image/") && v.mime !== "image/svg+xml") return <a href={url} target="_blank"><img src={url} alt={q.label} className="mt-1 max-h-60 rounded-xl border" /></a>;
    if (v.mime.startsWith("audio/")) return <audio controls src={url} className="mt-1 w-full" />;
    if (v.mime.startsWith("video/")) return <video controls src={url} className="mt-1 max-h-60 rounded-xl" />;
    return <a className="text-map underline" href={url}>{v.name}</a>;
  }
  return <p className="font-medium whitespace-pre-line">{display(q, v)}
    {v && GEO_TYPES.includes(q.type) && <span className="ml-2 text-xs text-gray-500">{v.method === "gps" ? `GPS ± ${v.accuracy} m` : "placé à la main"}</span>}</p>;
}

export default async function Submission({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const { data } = await page(["super_admin", "group_admin"], async (db) =>
    (await db.query("SELECT 1 FROM submissions WHERE id=$1", [id])).rowCount ? loadSubmission(db, id) : null);
  if (!data) notFound();
  const worst = data.locations.filter((l: any) => l.method === "gps" && l.accuracy > 10);
  return (
    <>
      <Title sub={`${data.agent} · ${data.group_name} · collectée le ${date(data.collected_at)} · version ${data.version}`} action={<Status value={data.status} />}>{data.definition.title}</Title>
      <div className="grid gap-4 lg:grid-cols-[1fr_22rem]">
        <div className="space-y-4">
          {data.definition.sections.map((s: Section, i: number) => {
            const rows: Answers[] = s.repeatable ? data.answers[sectionKey(i)] ?? [] : [data.answers];
            return (
              <section key={i} className="card">
                <h2 className="mb-2 font-bold text-brand-900">{s.title}</h2>
                {rows.map((row, n) => (
                  <dl key={n} className="divide-y">
                    {s.repeatable && <p className="pt-2 text-xs font-semibold text-brand-700">Élément {n + 1}</p>}
                    {s.questions.filter((q: Question) => q.type !== "note" && visible(q, { ...data.answers, ...row })).map((q: Question) => (
                      <div key={q.name} className="py-2.5"><dt className="text-sm text-gray-500">{q.label}</dt><dd><Answer q={q} v={row[q.name]} /></dd></div>))}
                  </dl>))}
              </section>);
          })}
        </div>
        <aside className="space-y-4">
          <Review id={data.id} />
          <div className="card">
            <h2 className="mb-2 font-semibold">Position</h2>
            {data.locations.length ? <MapView pins={data.locations} height={240} /> : <p className="text-sm text-gray-500">Aucune position relevée.</p>}
            {worst.length > 0 && <p className="mt-2 text-sm text-amber-700">Attention : précision GPS faible (± {Math.max(...worst.map((l: any) => l.accuracy))} m).</p>}
          </div>
          {data.reviews.length > 0 && <div className="card text-sm"><h2 className="mb-2 font-semibold">Historique</h2>
            {data.reviews.map((r: any, i: number) => <div key={i} className="mb-2"><Status value={r.decision} /> <span className="text-gray-500">{date(r.created_at)}</span>{r.comment && <p>{r.comment}</p>}</div>)}</div>}
        </aside>
      </div>
    </>
  );
}
