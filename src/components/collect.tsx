"use client";
import { Bell, KeyRound, LogOut, ShieldCheck, AlertTriangle, ArrowLeft, CalendarCheck, CheckCircle2, ChevronRight, CloudUpload, FileText, ListChecks, Map as MapIcon, PenLine, Plus, RefreshCw, Trash2, UserRound, Wifi, WifiOff } from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { GEO_TYPES, MEDIA_TYPES, display, sectionKey, validate, type Answers, type Media } from "@/lib/form";
import { openStore, uuid, type Downloaded, type Draft, type Stored } from "@/lib/local";
import { api, toBase64 } from "./forms-admin";
import { Runner, getPosition, type Files } from "./runner";
import { logout } from "./shell";
import { Empty, Status } from "./ui";
import { MapView } from "./map";
import { beep, GuardBanner, GuardOverlay, useZoneGuard, type Guard } from "./zone-guard";
import { zoneAt, type ZoneShape } from "@/lib/geo";
import { check, fmtArea, fmtLen, KIND_LABEL, measure, type Captured, type GeometryKind, type Vertex } from "@/lib/geometry";
import { AgentMap } from "./agent-map";
import { GeometryCapture } from "./geometry-capture";

type Sent = { id: string; clientUuid: string; status: string; collectedAt: string; title: string; comment?: string; lat?: number | null; lng?: number | null };
type Notif = { id: string; kind: string; title: string; body: string; createdAt: string; read: boolean };
type Tab = "forms" | "day" | "map" | "sent" | "me";
const when = (d: string) => new Date(d).toLocaleString("fr-FR", { day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit" });
const summary = (d: Draft) => d.definition.sections.filter((s) => !s.repeatable).flatMap((s) => s.questions)
  .filter((q) => ["text", "integer", "select_one"].includes(q.type) && d.answers[q.name]).slice(0, 2).map((q) => display(q, d.answers[q.name])).join(" · ");

export function Collect({ userId, name, group }: { userId: string; name: string; group: string }) {
  const store = useMemo(() => (typeof indexedDB === "undefined" ? null : openStore(userId)), [userId]);
  const [tab, setTab] = useState<Tab>("forms");
  const [forms, setForms] = useState<Downloaded[]>([]);
  const [drafts, setDrafts] = useState<Draft[]>([]);
  const [files, setFiles] = useState<Stored[]>([]);
  const [sent, setSent] = useState<Sent[]>([]);
  const [current, setCurrent] = useState<Draft>();
  const [online, setOnline] = useState(true);
  const [notice, setNotice] = useState<{ text: string; bad?: boolean }>();
  const [busy, setBusy] = useState("");
  const [confirming, setConfirming] = useState(false);
  const urls = useRef(new Map<string, string>());
  const [zones, setZones] = useState<ZoneShape[]>([]);
  const [pos, setPos] = useState<{ lat: number; lng: number; accuracy: number } | null>(null);
  const [notifs, setNotifs] = useState<Notif[]>([]);
  const [fSent, setFSent] = useState<"all" | "wait" | "ok" | "fix">("all");
  const guard = useZoneGuard(zones);

  useEffect(() => {
    if (tab !== "map" || !navigator.geolocation) return;
    const id = navigator.geolocation.watchPosition((p) => setPos({ lat: p.coords.latitude, lng: p.coords.longitude, accuracy: p.coords.accuracy }), () => {}, { enableHighAccuracy: true, maximumAge: 5000 });
    return () => navigator.geolocation.clearWatch(id);
  }, [tab]);

  const reload = useCallback(async () => {
    if (!store) return;
    setForms(await store.all<Downloaded>("forms"));
    setDrafts((await store.all<Draft>("drafts")).sort((a, b) => b.updatedAt.localeCompare(a.updatedAt)));
    setFiles(await store.all<Stored>("files"));
  }, [store]);

  /** Télécharge les formulaires et l'état des enquêtes envoyées. */
  const refresh = useCallback(async () => {
    if (!store || !navigator.onLine) return;
    try {
      const list: Downloaded[] = await api("/api/v1/collect/forms");
      for (const old of await store.all<Downloaded>("forms")) if (!list.some((f) => f.formId === old.formId)) await store.remove("forms", old.formId);
      for (const f of list) await store.put("forms", f);
      try {
        const z: ZoneShape[] = await api("/api/v1/collect/zones");
        localStorage.setItem(`zones-${userId}`, JSON.stringify(z)); setZones(z);
      } catch {}
      try {
        const list: Notif[] = await api("/api/v1/collect/notifications");
        const seen: string[] = JSON.parse(localStorage.getItem(`notif-seen-${userId}`) ?? "[]");
        const fresh = list.filter((n) => !n.read && !seen.includes(n.id));
        if (fresh.length) {
          beep(2);
          try { if (Notification.permission === "granted") fresh.forEach((n) => new Notification(n.title, { body: n.body })); } catch {}
          localStorage.setItem(`notif-seen-${userId}`, JSON.stringify([...seen, ...fresh.map((n) => n.id)].slice(-200)));
        }
        setNotifs(list);
      } catch {}
      const status: Sent[] = await api("/api/v1/collect/submissions");
      const before: Sent[] = JSON.parse(localStorage.getItem(`suivi-${userId}`) ?? "[]");
      const changed = status.filter((s) => before.some((b) => b.id === s.id && b.status !== s.status));
      if (changed.length) setNotice({ text: `${changed.length} enquête(s) ont été examinées par votre administrateur. Voir « Suivi ».` });
      localStorage.setItem(`suivi-${userId}`, JSON.stringify(status));
      setSent(status);
      await reload();
    } catch (e) {
      if ((e as { status?: number }).status === 401) setNotice({ text: "Session expirée : reconnectez-vous. Vos enquêtes restent sur le téléphone.", bad: true });
    }
  }, [store, userId, reload]);

  useEffect(() => {
    try { setSent(JSON.parse(localStorage.getItem(`suivi-${userId}`) ?? "[]")); } catch {}
    try { setZones(JSON.parse(localStorage.getItem(`zones-${userId}`) ?? "[]")); } catch {}
    reload().then(refresh);
    const net = () => { setOnline(navigator.onLine); if (navigator.onLine) refresh(); };
    net();
    addEventListener("online", net); addEventListener("offline", net);
    const timer = setInterval(refresh, 60000);
    // met la page et ses fichiers en cache pour le travail hors ligne
    import("leaflet").then(async () => {
      if (!("serviceWorker" in navigator)) return;
      await navigator.serviceWorker.register("/sw.js");
      const ready = await navigator.serviceWorker.ready;
      const assets = performance.getEntriesByType("resource").map((r) => new URL(r.name)).filter((u) => u.pathname.startsWith("/_next/static/")).map((u) => u.pathname);
      ready.active?.postMessage({ cache: [...new Set([...assets, "/collecte", "/logo.svg"])] });
    }).catch(() => {});
    return () => { removeEventListener("online", net); removeEventListener("offline", net); clearInterval(timer); };
  }, [userId, reload, refresh]);

  const media: Files = {
    save: async (blob, filename) => {
      const item: Stored = { id: `local-${uuid()}`, clientUuid: current!.clientUuid, blob, name: filename, mime: blob.type || "application/octet-stream" };
      await store!.put("files", item);
      setFiles((f) => [...f, item]);
      return { media: item.id, name: item.name, mime: item.mime };
    },
    url: (m: Media) => {
      if (!m.media.startsWith("local-")) return `/api/v1/media/${m.media}`;
      const file = files.find((f) => f.id === m.media);
      if (file && !urls.current.has(m.media)) urls.current.set(m.media, URL.createObjectURL(file.blob));
      return urls.current.get(m.media);
    },
  };

  async function save(draft: Draft) {
    await store!.put("drafts", { ...draft, updatedAt: new Date().toISOString() });
    await reload();
  }
  function start(form: Downloaded, geometry?: Captured) {
    if (guard.blocked) { setNotice({ text: "Collecte bloquée : vous devez être dans votre zone d'intervention.", bad: true }); return; }
    const answers: Answers = {};
    for (const q of form.definition.sections.flatMap((s) => s.questions))
      if (q.type === "auto_id") answers[q.name] = `${new Date().toISOString().slice(0, 10).replace(/-/g, "")}-${uuid().slice(0, 8).toUpperCase()}`;
    const draft: Draft = { clientUuid: uuid(), formId: form.formId, versionId: form.versionId, definition: form.definition, answers, collectedAt: new Date().toISOString(), updatedAt: new Date().toISOString(), state: "draft", ...(geometry ? { geometry } : {}) };
    setCurrent(draft);
    if (geometry) store!.put("drafts", draft).then(reload).catch(() => {});
    getPosition().then((location) => {
      setCurrent((c) => (c?.clientUuid === draft.clientUuid ? { ...c, location } : c));
    }).catch(() => {});
  }
  async function readNotifs() {
    try { await api("/api/v1/collect/notifications", "POST", {}); setNotifs((l) => l.map((n) => ({ ...n, read: true }))); } catch {}
  }
  async function discard(d: Draft) {
    if (!confirm("Supprimer définitivement cette enquête non envoyée ?")) return;
    for (const f of files.filter((f) => f.clientUuid === d.clientUuid)) await store!.remove("files", f.id);
    await store!.remove("drafts", d.clientUuid);
    await reload();
  }
  async function correct(s: Sent) {
    setBusy("Ouverture…");
    try {
      const full = await api(`/api/v1/collect/submissions/${s.id}`);
      setCurrent({ clientUuid: s.clientUuid, formId: full.form_id, versionId: full.form_version_id, definition: full.definition, answers: full.answers,
        collectedAt: full.collected_at, updatedAt: new Date().toISOString(), state: "draft", correction: s.comment ?? "",
        ...(full.geometry ? { geometry: { kind: full.geometry.kind, vertices: full.geometry.vertices } } : {}) });
    } catch { setNotice({ text: "Connexion nécessaire pour ouvrir une enquête à corriger.", bad: true }); }
    setBusy("");
  }

  /** Envoi de fin de journée. Une enquête n'est effacée du téléphone qu'après confirmation du serveur. */
  async function sendAll() {
    setConfirming(false); setNotice(undefined);
    const ready = drafts.filter((d) => d.state === "ready");
    let done = 0;
    for (const [i, d] of ready.entries()) {
      setBusy(`Envoi ${i + 1} sur ${ready.length}…`);
      const own = files.filter((f) => f.clientUuid === d.clientUuid);
      try {
        const used = JSON.stringify(d.answers);
        await api("/api/v1/collect/submissions", "POST", {
          clientUuid: d.clientUuid, formId: d.formId, versionId: d.versionId, collectedAt: new Date(d.collectedAt).toISOString(), answers: d.answers, location: d.location ?? null, geometry: d.geometry ?? null,
          media: await Promise.all(own.filter((f) => used.includes(f.id)).map(async (f) => ({ id: f.id, name: f.name, mime: f.mime, data: await toBase64(f.blob) }))),
        });
        for (const f of own) await store!.remove("files", f.id);
        await store!.remove("drafts", d.clientUuid);
        done++;
      } catch (e) {
        const status = (e as { status?: number }).status;
        const text = e instanceof TypeError ? "Connexion interrompue" : (e as Error).message;
        await store!.put("drafts", { ...d, error: text });
        if (!status || status === 401) { setNotice({ text: status === 401 ? "Session expirée : reconnectez-vous puis renvoyez." : "Connexion interrompue : les enquêtes restantes sont conservées.", bad: true }); break; }
      }
    }
    await reload(); await refresh();
    setBusy("");
    if (done) setNotice({ text: `${done} enquête(s) envoyée(s) à votre administrateur.` });
  }

  if (current) return <Editor key={current.clientUuid} guard={guard} zones={zones} draft={current} files={media} onSave={save} onClose={(d) => { setCurrent(undefined); if (d?.state === "ready") setTab("day"); }} />;

  const ready = drafts.filter((d) => d.state === "ready");
  const fix = sent.filter((s) => (s.status === "to_correct" || s.status === "rejected") && !drafts.some((d) => d.clientUuid === s.clientUuid));
  const unread = notifs.filter((n) => !n.read);
  const sentOk = sent.filter((s) => s.status === "approved").length;
  const waiting = sent.filter((s) => s.status === "submitted" || s.status === "pending_review").length;
  const dayTotal = ready.length + waiting + sentOk + fix.length;
  const hour = new Date().getHours(), hello = hour < 5 || hour >= 18 ? "Bonsoir" : "Bonjour";
  const today = new Date().toLocaleDateString("fr-FR", { weekday: "long", day: "numeric", month: "long" });
  const initials = name.split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]).join("").toUpperCase();
  const myZone = guard.pos ? zoneAt(guard.pos.lat, guard.pos.lng, zones.filter((x) => x.kind === "zone")) : undefined;
  const STRIPE: Record<string, string> = { approved: "border-l-brand-500", rejected: "border-l-red-500", to_correct: "border-l-amber-500", submitted: "border-l-blue-500", pending_review: "border-l-blue-500" };
  const shown = sent.filter((s) => fSent === "all" || (fSent === "fix" && (s.status === "to_correct" || s.status === "rejected")) || (fSent === "ok" && s.status === "approved") || (fSent === "wait" && (s.status === "submitted" || s.status === "pending_review")));
  const Head = ({ title, sub }: { title: string; sub?: string }) => <div className="pt-1"><h1 className="font-display text-[1.4rem] leading-tight font-extrabold tracking-tight text-brand-950">{title}</h1>{sub && <p className="mt-0.5 text-sm text-gray-500">{sub}</p>}</div>;
  return (
    <div className="mx-auto min-h-screen max-w-lg pb-32">
      <header className="sidebar relative overflow-hidden rounded-b-[2rem] px-5 pt-5 pb-7 text-white shadow-[0_20px_40px_-24px_rgb(3_39_27/.8)]">
        <div className="flex items-center gap-3">
          <span className="grid h-12 w-12 shrink-0 place-items-center rounded-2xl bg-white/15 font-display text-base font-extrabold ring-1 ring-white/25 backdrop-blur">{initials}</span>
          <div className="mr-auto min-w-0"><p className="text-xs text-white/65">{hello}</p><p className="font-display truncate text-lg leading-tight font-extrabold">{name}</p><p className="truncate text-xs text-brand-300">{group}</p></div>
          <button aria-label="Notifications" onClick={() => setTab("me")} className="relative grid h-10 w-10 cursor-pointer place-items-center rounded-full bg-white/12 ring-1 ring-white/20 backdrop-blur"><Bell size={18} />
            {unread.length > 0 && <span className="absolute -top-1 -right-1 grid h-5 min-w-5 place-items-center rounded-full bg-sun px-1 text-[10px] font-bold text-ink">{unread.length}</span>}</button>
        </div>
        <div className="mt-5 rounded-3xl bg-white/10 p-4 ring-1 ring-white/15 backdrop-blur-md">
          <div className="mb-3 flex items-center justify-between text-xs"><span className="font-semibold tracking-wide text-white/80 uppercase first-letter:uppercase">{today}</span>
            <span className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 font-semibold ${online ? "bg-brand-400/25 text-brand-300" : "bg-sun text-ink"}`}>{online ? <Wifi size={12} /> : <WifiOff size={12} />}{online ? "En ligne" : "Hors ligne"}</span></div>
          <div className="grid grid-cols-4 divide-x divide-white/15 text-center">
            {[[ready.length, "Sous réserve"], [waiting, "En vérif."], [sentOk, "Validées"], [fix.length, "À refaire"]].map(([n, l]) => (
              <div key={l} className="px-1"><p className="stat-n font-display text-2xl font-extrabold">{n}</p><p className="text-[10.5px] leading-tight text-white/65">{l}</p></div>))}
          </div>
          <div className="mt-3 h-1.5 overflow-hidden rounded-full bg-white/15"><div className="h-full rounded-full bg-gradient-to-r from-brand-400 to-brand-300 transition-all" style={{ width: `${dayTotal ? Math.round(((sentOk + waiting) / dayTotal) * 100) : 0}%` }} /></div>
        </div>
      </header>

      <main className="space-y-4 px-4 pt-5">
        {guard.limited && (
          <div className={`flex items-center gap-2.5 rounded-2xl border px-3.5 py-2.5 text-sm font-medium ${guard.status === "inside" ? "border-brand-500/25 bg-brand-50 text-brand-900" : guard.status === "outside" ? "border-red-300 bg-red-50 text-red-800" : "border-amber-300 bg-amber-50 text-amber-900"}`}>
            {guard.status === "inside" ? <ShieldCheck size={18} className="text-brand-600" /> : <AlertTriangle size={18} />}
            <span>{guard.status === "inside" ? <>Dans votre zone{myZone ? <> · <strong>{myZone.name}</strong></> : null}</> : guard.status === "outside" ? "Hors de votre zone : collecte bloquée" : guard.status === "denied" ? "Localisation refusée : collecte bloquée" : "Localisation en cours…"}</span>
          </div>)}
        {unread.length > 0 && (
          <div role="status" className="rounded-2xl border border-amber-300/60 bg-gradient-to-b from-amber-50 to-white p-3.5 shadow-sm">
            <div className="flex items-center gap-2.5"><span className="grid h-9 w-9 place-items-center rounded-xl bg-amber-100 text-amber-700"><Bell size={17} /></span>
              <p className="mr-auto font-semibold">{unread.length === 1 ? unread[0].title : `${unread.length} nouvelles notifications`}</p>
              <button className="btn-light py-1" onClick={() => { readNotifs(); if (unread.some((n) => n.kind.startsWith("zone"))) setTab("map"); }}>{unread.some((n) => n.kind.startsWith("zone")) ? "Voir" : "OK"}</button></div>
            <ul className="mt-2 space-y-1 pl-12 text-sm text-gray-600">{unread.slice(0, 4).map((n) => <li key={n.id} className="truncate">• {n.title}</li>)}{unread.length > 4 && <li>… et {unread.length - 4} autre(s)</li>}</ul>
          </div>)}
        {notice && <p role="status" className={`rounded-2xl border p-3 text-sm ${notice.bad ? "border-red-200 bg-red-50 text-red-800" : "border-brand-500/30 bg-brand-50"}`}>{notice.text}</p>}

        {tab === "forms" && <>
          <div className="flex items-end justify-between"><Head title="Mes formulaires" sub="Touchez un formulaire pour commencer une enquête." />
            <button className="btn-light" onClick={refresh} disabled={!online}><RefreshCw size={15} />Actualiser</button></div>
          {forms.length === 0 && <Empty icon={FileText} title="Aucun formulaire disponible">Connectez-vous à Internet puis touchez « Actualiser » : les formulaires déployés par votre administrateur se téléchargent et restent utilisables hors ligne.</Empty>}
          {forms.map((f) => (
            <button key={f.formId} className="card group flex w-full cursor-pointer items-center gap-4 text-left disabled:opacity-60" onClick={() => start(f)} disabled={guard.blocked}>
              <span className="grid h-14 w-14 shrink-0 place-items-center rounded-2xl bg-gradient-to-br from-brand-400 to-brand-800 text-white shadow-[0_10px_20px_-10px_rgb(6_90_60/.8)]"><FileText size={24} /></span>
              <span className="mr-auto min-w-0"><span className="font-display block text-[1.02rem] leading-snug font-bold">{f.definition.title}</span>
                <span className="mt-1 flex flex-wrap gap-1.5 text-[11px]"><span className="rounded-full bg-gray-100 px-2 py-0.5 text-gray-600">{f.definition.sections.reduce((n, s) => n + s.questions.length, 0)} questions</span><span className="rounded-full bg-brand-50 px-2 py-0.5 text-brand-800">Hors ligne</span></span></span>
              <span className="grid h-10 w-10 place-items-center rounded-full bg-brand-700 text-white transition group-active:scale-90"><Plus size={20} /></span>
            </button>))}
          {forms.length > 0 && guard.blocked && <p className="text-center text-xs text-red-700">Collecte bloquée tant que votre position n'est pas confirmée dans votre zone.</p>}
        </>}

        {tab === "day" && <>
          <Head title="Ma journée" sub="Revoyez chaque enquête sous réserve, puis envoyez-les toutes à votre administrateur." />
          {guard.limited && guard.blocked && drafts.some((d) => d.state === "ready") && <p role="status" className="rounded-2xl border border-brand-500/30 bg-brand-50 p-3 text-sm">Vous êtes hors de votre zone : la nouvelle collecte est bloquée, mais vous pouvez <strong>envoyer vos enquêtes déjà terminées</strong>.</p>}
          {drafts.length === 0 && (
            <Empty icon={ListChecks} title="Rien en attente">
              <ol className="mx-auto mt-2 max-w-xs space-y-2 text-left">{["Collectez vos enquêtes, même sans réseau", "Revoyez-les en fin de journée", "Envoyez-les toutes d'un seul geste"].map((t, i) => <li key={t} className="flex items-center gap-3"><span className="grid h-6 w-6 shrink-0 place-items-center rounded-full bg-brand-100 text-xs font-bold text-brand-800">{i + 1}</span>{t}</li>)}</ol>
              <button className="btn mt-4" onClick={() => setTab("forms")}><Plus size={16} />Nouvelle enquête</button>
            </Empty>)}
          {drafts.map((d) => (
            <div key={d.clientUuid} className={`card border-l-4 ${d.state === "ready" ? "border-l-sun" : "border-l-gray-300"}`}>
              <div className="flex items-center gap-2"><span className={`badge ${d.state === "ready" ? "bg-sun/25 text-amber-900" : "bg-gray-100 text-gray-600"}`}>{d.state === "ready" ? "Sous réserve" : "Inachevée"}</span>
                <span className="ml-auto text-xs text-gray-500">{when(d.collectedAt)}</span></div>
              <p className="font-display mt-2 font-bold">{d.definition.title}</p><p className="truncate text-sm text-gray-500">{summary(d) || "—"}</p>
              {d.error && <p className="mt-1 text-sm text-red-700"><AlertTriangle size={14} className="mr-1 inline" />{d.error}</p>}
              <div className="mt-3 flex gap-2"><button className="btn-light flex-1" onClick={() => setCurrent(d)}>{d.state === "ready" ? "Revoir" : "Reprendre"}<ChevronRight size={15} /></button>
                <button className="btn-light text-red-700" aria-label="Supprimer" onClick={() => discard(d)}><Trash2 size={16} /></button></div>
            </div>))}
          {ready.length > 0 && <button className="btn min-h-14 w-full text-base" disabled={!online || !!busy} onClick={() => setConfirming(true)}><CloudUpload />{busy || (online ? `Tout valider et envoyer (${ready.length})` : "Envoi possible dès le retour du réseau")}</button>}
        </>}

        {tab === "map" && <>
          <Head title="Carte" sub="Votre position, vos limites, la géométrie des enquêtes et l'itinéraire." />
          {zones.length > 0 && <div className="flex flex-wrap gap-2">{zones.filter((z) => z.kind === "zone").map((z) => <span key={z.id} className="inline-flex items-center gap-1.5 rounded-full border border-line bg-white px-3 py-1 text-sm font-medium shadow-xs"><i className="h-2.5 w-2.5 rounded-full" style={{ background: z.color }} />{z.name}</span>)}</div>}
          <AgentMap zones={zones} pos={pos ?? guard.pos} forms={forms} drafts={drafts}
            onLocate={() => { getPosition().then((p) => setPos({ lat: p.lat, lng: p.lng, accuracy: p.accuracy ?? 0 })).catch((e) => setNotice({ text: (e as Error).message, bad: true })); }}
            onNewWithGeometry={(form, kind, vertices) => start(form, { kind, vertices })}
            onEditGeometry={async (d, vertices) => { const next: Draft = { ...d, geometry: { kind: d.geometry!.kind, vertices }, state: "draft", updatedAt: new Date().toISOString() }; await store!.put("drafts", next); await reload(); setCurrent(next); }}
            pins={sent.filter((s) => s.lat != null && s.lng != null).map((s) => ({ lat: s.lat!, lng: s.lng!, label: `${s.title}`, color: s.status === "approved" ? "#0c7a52" : s.status === "rejected" ? "#c0392b" : s.status === "to_correct" ? "#e6a017" : "#1d6fd0" }))} />
          <div className="flex flex-wrap gap-3 text-xs text-gray-600">{[["#1d6fd0", "En vérification"], ["#0c7a52", "Validée"], ["#e6a017", "À corriger"], ["#c0392b", "Non validée"]].map(([c, l]) => <span key={l} className="flex items-center gap-1.5"><i className="h-2.5 w-2.5 rounded-full" style={{ background: c }} />{l}</span>)}</div>
          <p className="text-xs text-gray-500">Les limites restent affichées hors connexion ; le fond de carte et l'itinéraire demandent du réseau.</p>
        </>}

        {tab === "sent" && <>
          <Head title="Suivi de mes envois" sub="La décision de votre administrateur apparaît ici." />
          <div className="no-scrollbar -mx-4 flex gap-2 overflow-x-auto px-4">{([["all", "Toutes", sent.length], ["wait", "En vérification", waiting], ["ok", "Validées", sentOk], ["fix", "À refaire", sent.filter((s) => s.status === "to_correct" || s.status === "rejected").length]] as const).map(([id, l, n]) => (
            <button key={id} onClick={() => setFSent(id)} className={`shrink-0 cursor-pointer rounded-full px-3.5 py-1.5 text-sm font-semibold transition ${fSent === id ? "bg-brand-800 text-white shadow-md" : "border border-line bg-white text-gray-600"}`}>{l} <span className="opacity-70">{n}</span></button>))}</div>
          {shown.length === 0 && <Empty icon={CheckCircle2} title="Aucune enquête ici">{sent.length === 0 ? "Vos enquêtes envoyées apparaîtront ici avec la décision de l'administrateur." : "Aucune enquête dans cette catégorie."}</Empty>}
          {shown.map((s) => (
            <div key={s.id} className={`card border-l-4 ${STRIPE[s.status] ?? ""}`}>
              <div className="flex items-center gap-2"><Status value={s.status} /><span className="ml-auto text-xs text-gray-500">{when(s.collectedAt)}</span></div>
              <p className="font-display mt-2 font-bold">{s.title}</p><p className="font-mono text-[11px] text-gray-400">N° {s.id.slice(0, 8)}</p>
              {s.comment && <p className="mt-2 rounded-xl bg-gray-50 p-2.5 text-sm"><span className="eyebrow block">Observation</span>{s.comment}</p>}
              {(s.status === "to_correct" || s.status === "rejected") && !drafts.some((d) => d.clientUuid === s.clientUuid) && <button className="btn mt-3 w-full" disabled={!!busy} onClick={() => correct(s)}>{s.status === "rejected" ? "Refaire cette enquête" : "Corriger"}</button>}
            </div>))}
        </>}

        {tab === "me" && <>
          <div className="card flex items-center gap-4"><span className="grid h-16 w-16 shrink-0 place-items-center rounded-2xl bg-gradient-to-br from-brand-400 to-brand-800 font-display text-xl font-extrabold text-white shadow-lg">{initials}</span>
            <div className="min-w-0"><p className="font-display truncate text-lg font-extrabold">{name}</p><p className="truncate text-sm text-gray-500">{group}</p><span className="badge mt-1 bg-blue-100 text-blue-800">Enquêteur</span></div></div>
          <div className="card space-y-2">
            <p className="flex items-center gap-2 font-display font-bold"><Bell size={16} className="text-brand-700" />Notifications</p>
            {notifs.length === 0 && <p className="text-sm text-gray-500">Aucune notification pour le moment.</p>}
            {notifs.slice(0, 8).map((n) => <p key={n.id} className={`rounded-xl p-2.5 text-sm ${n.read ? "bg-gray-50" : "bg-amber-50 ring-1 ring-amber-200"}`}><strong>{n.title}</strong><br /><span className="text-gray-600">{n.body}</span><br /><span className="text-xs text-gray-400">{when(n.createdAt)}</span></p>)}
            {unread.length > 0 && <button className="btn-light w-full" onClick={readNotifs}>Tout marquer comme lu</button>}
            {typeof Notification !== "undefined" && Notification.permission === "default" && <button className="btn-light w-full" onClick={() => { Notification.requestPermission(); beep(1); }}>Activer les alertes sur ce téléphone</button>}
          </div>
          <div className="card divide-y p-0 sm:p-0">
            <a className="flex items-center gap-3 px-4 py-3.5 font-medium" href="/password"><span className="grid h-9 w-9 place-items-center rounded-xl bg-brand-50 text-brand-700"><KeyRound size={17} /></span>Changer mon mot de passe<ChevronRight size={16} className="ml-auto text-gray-300" /></a>
            <button className="flex w-full cursor-pointer items-center gap-3 px-4 py-3.5 text-left font-medium text-red-700" onClick={() => (!drafts.length || confirm(`${drafts.length} enquête(s) non envoyée(s) resteront sur ce téléphone. Se déconnecter ?`)) && logout()}><span className="grid h-9 w-9 place-items-center rounded-xl bg-red-50"><LogOut size={17} /></span>Se déconnecter</button>
          </div>
        </>}
      </main>

      {confirming && (
        <div className="fixed inset-0 z-40 flex items-end justify-center bg-black/45 p-4 backdrop-blur-sm">
          <div role="dialog" aria-label="Validation de fin de journée" className="card w-full max-w-md">
            <p className="font-display flex items-center gap-2 text-lg font-extrabold"><CalendarCheck className="text-brand-700" />Validation de fin de journée</p>
            <p className="my-3 text-sm">Je confirme avoir revu les <strong>{ready.length}</strong> enquête(s) sous réserve. Après l'envoi, seul l'administrateur pourra me les renvoyer pour correction.</p>
            <div className="flex gap-2"><button className="btn-light flex-1" onClick={() => setConfirming(false)}>Revoir encore</button><button className="btn flex-1" onClick={sendAll}><CheckCircle2 size={17} />Valider et envoyer</button></div>
          </div>
        </div>
      )}

      <nav aria-label="Navigation" className="fixed inset-x-3 bottom-[max(0.75rem,env(safe-area-inset-bottom))] z-30 mx-auto grid max-w-md grid-cols-5 gap-1 rounded-[28px] border border-white/70 bg-white/60 p-1.5 shadow-[0_16px_40px_-12px_rgb(6_40_28/.45),inset_0_1px_0_rgb(255_255_255/.8)] backdrop-blur-2xl backdrop-saturate-150">
        {([["forms", "Collecter", FileText, 0], ["day", "Journée", ListChecks, drafts.length], ["map", "Carte", MapIcon, 0], ["sent", "Suivi", CheckCircle2, fix.length], ["me", "Compte", UserRound, unread.length]] as const).map(([id, label, Icon, n]) => (
          <button key={id} onClick={() => setTab(id)} aria-current={tab === id ? "page" : undefined}
            className={`relative flex cursor-pointer flex-col items-center gap-0.5 rounded-[22px] py-2 text-[11px] font-semibold transition-all duration-200 ${tab === id ? "bg-gradient-to-b from-brand-600 to-brand-800 text-white shadow-[0_8px_18px_-8px_rgb(6_90_60/.9)]" : "text-gray-500 hover:bg-white/60"}`}>
            <Icon size={21} strokeWidth={tab === id ? 2.4 : 2} />{label}
            {n > 0 && <span className="absolute top-0.5 right-2 grid h-4 min-w-4 place-items-center rounded-full bg-sun px-1 text-[10px] font-bold text-ink ring-2 ring-white/80">{n}</span>}
          </button>))}
      </nav>
    </div>
  );
}

function Editor({ guard, zones, draft: initial, files, onSave, onClose }: { guard: Guard; zones: ZoneShape[]; draft: Draft; files: Files; onSave: (d: Draft) => Promise<void>; onClose: (d?: Draft) => void }) {
  const [draft, setDraft] = useState(initial);
  const [step, setStep] = useState(0);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [touched, setTouched] = useState(false);
  const [failure, setFailure] = useState("");
  const [capturing, setCapturing] = useState(false);
  const def = draft.definition;
  const setting = def.geometry ?? undefined;
  const last = step === def.sections.length - 1;
  const onChange = useCallback((answers: Answers) => { setTouched(true); setErrors({}); setDraft((d) => ({ ...d, answers, state: "draft", error: undefined })); }, []);
  // la position initiale peut arriver après l'ouverture
  useEffect(() => { if (initial.location && !draft.location) setDraft((d) => ({ ...d, location: initial.location })); }, [initial.location, draft.location]);
  // sauvegarde automatique
  useEffect(() => {
    if (!touched) return;
    const t = setTimeout(() => onSave(draft).catch(() => setFailure("Mémoire du téléphone pleine : libérez de l'espace.")), 400);
    return () => clearTimeout(t);
  }, [draft, touched]);

  const scrollToError = () => setTimeout(() => document.querySelector("[data-error]")?.scrollIntoView({ block: "center", behavior: "smooth" }));
  function next() {
    const found = validate(def, draft.answers, step);
    setErrors(found);
    if (Object.keys(found).length) return scrollToError();
    setStep(step + 1); scrollTo(0, 0);
  }
  const saveGeometry = (vertices: Vertex[], kind: GeometryKind) => { setTouched(true); setCapturing(false); setDraft((d) => ({ ...d, geometry: { kind, vertices }, state: "draft", error: undefined })); };
  async function finish() {
    if (setting?.required && !draft.geometry) { setFailure("La géométrie d'étude est obligatoire : relevez-la avant de mettre sous réserve."); setCapturing(true); return; }
    if (draft.geometry) { const bad = check(draft.geometry, setting); if (bad) { setFailure(bad); setCapturing(true); return; } }
    setFailure("");
    for (let i = 0; i < def.sections.length; i++) {
      const found = validate(def, draft.answers, i);
      if (Object.keys(found).length) { setStep(i); setErrors(found); return scrollToError(); }
    }
    const done: Draft = { ...draft, state: "ready" };
    await onSave(done);
    onClose(done);
  }
  async function close() {
    if (touched) await onSave(draft);
    onClose();
  }

  return (
    <div className="mx-auto min-h-screen max-w-lg pb-28">
      {/* seul un travail en cours est bloqué hors zone : une enquête terminée (sous réserve) ou à corriger reste consultable et envoyable */}
      {draft.correction === undefined && initial.state !== "ready" && !capturing && <GuardOverlay guard={guard} onLeave={close} />}
      <header className="contours sticky top-0 z-10 px-4 py-3 text-white">
        <div className="flex items-center gap-3"><button aria-label="Retour" onClick={close} className="cursor-pointer"><ArrowLeft /></button>
          <p className="mr-auto truncate font-semibold">{def.title}</p><span className="text-xs">{step + 1}/{def.sections.length}</span></div>
        <div className="mt-2 h-1.5 rounded-full bg-white/20"><div className="h-1.5 rounded-full bg-sun transition-all" style={{ width: `${((step + 1) / def.sections.length) * 100}%` }} /></div>
      </header>
      <main className="space-y-3 p-4">
        {(setting || draft.geometry) && (() => { const kind = (draft.geometry?.kind ?? setting?.kind)!, m = draft.geometry ? measure(draft.geometry) : null; return (
          <div data-testid="geometry-bar" className={`flex items-center gap-3 rounded-2xl border p-3 text-sm ${draft.geometry ? "border-brand-500/30 bg-brand-50" : setting?.required ? "border-amber-300 bg-amber-50" : "border-line bg-white"}`}>
            <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-brand-700 text-white"><PenLine size={18} /></span>
            <span className="mr-auto min-w-0"><strong className="block">{KIND_LABEL[kind]}{setting?.required ? " · obligatoire" : ""}</strong>
              <span className="text-xs text-gray-600">{draft.geometry ? `${draft.geometry.vertices.length} point(s)${m?.areaM2 != null ? ` · ${fmtArea(m.areaM2)}` : ""}${m?.lengthM != null ? ` · ${fmtLen(m.lengthM)}` : ""}${m?.accuracyMean != null ? ` · ± ${m.accuracyMean} m` : ""}` : "À relever avant, pendant ou après le questionnaire"}</span></span>
            <button className="btn-light shrink-0" onClick={() => setCapturing(true)}>{draft.geometry ? "Modifier" : "Relever"}</button>
          </div>); })()}
        {draft.correction !== undefined && <p className="rounded-xl border border-amber-300 bg-amber-50 p-3 text-sm"><strong>À corriger :</strong> {draft.correction}</p>}
        {failure && <p role="alert" className="text-sm font-medium text-red-700">{failure}</p>}
        {step === 0 && def.instructions && <p className="rounded-xl bg-blue-50 p-3 text-sm whitespace-pre-line text-blue-900">{def.instructions}</p>}
        <Runner definition={def} answers={draft.answers} onChange={onChange} files={files} errors={errors} only={step} />
        {Object.keys(errors).length > 0 && <p role="alert" className="text-sm font-medium text-red-700">{Object.keys(errors).length} réponse(s) à compléter.</p>}
      </main>
      {capturing && (setting || draft.geometry) && <GeometryCapture kind={(draft.geometry?.kind ?? setting?.kind)!} initial={draft.geometry?.vertices} maxAccuracy={setting?.maxAccuracy} zones={zones} title={def.title}
        onCancel={() => setCapturing(false)} onSave={(v) => saveGeometry(v, (draft.geometry?.kind ?? setting?.kind)!)} />}
      <footer className="fixed inset-x-0 bottom-0 mx-auto flex max-w-lg gap-2 border-t border-gray-200 bg-white p-3">
        <button className="btn-light flex-1" disabled={step === 0} onClick={() => { setErrors({}); setStep(step - 1); scrollTo(0, 0); }}>Précédent</button>
        {last ? <button className="btn flex-[2]" onClick={finish}><CheckCircle2 size={17} />Mettre sous réserve</button> : <button className="btn flex-[2]" onClick={next}>Suivant<ChevronRight size={17} /></button>}
      </footer>
    </div>
  );
}
