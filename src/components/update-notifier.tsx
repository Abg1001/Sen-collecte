"use client";
import { RefreshCw, Sparkles, X } from "lucide-react";
import { usePathname } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import { CHANGELOG, compareVersions, releasesBetween } from "@/lib/changelog";

const RUNNING = process.env.NEXT_PUBLIC_APP_VERSION ?? "0.0.0";
const SEEN = "sen-version-vue";
const PUBLIC = ["/", "/login", "/inscription", "/conditions", "/confidentialite"];
const read = (k: string) => { try { return localStorage.getItem(k); } catch { return null; } };
const write = (k: string, v: string) => { try { localStorage.setItem(k, v); } catch {} };

/**
 * 1) Prévient dès qu'une version plus récente est publiée et la fait installer d'un geste (les enquêtes du téléphone ne sont pas touchées).
 * 2) Après la mise à jour, affiche ce qui a été ajouté ou corrigé.
 */
export function UpdateNotifier() {
  const path = usePathname();
  const [latest, setLatest] = useState<string | null>(null);
  const [dismissed, setDismissed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [news, setNews] = useState<ReturnType<typeof releasesBetween>>([]);
  const inApp = !PUBLIC.includes(path);

  // nouveautés à montrer après une mise à jour
  useEffect(() => {
    if (!inApp) return;
    let seen = read(SEEN);
    // utilisateur déjà installé avant ce système : on part de la version 1.0.1 pour lui montrer ce qui a changé depuis
    if (!seen) {
      let used = false;
      try { used = Object.keys(localStorage).some((k) => /^(suivi-|zones-|fond-carte)/.test(k)); } catch {}
      seen = used ? "1.0.1" : RUNNING;
      write(SEEN, seen);
    }
    const list = releasesBetween(seen, RUNNING);
    if (list.length) setNews(list);
  }, [inApp]);

  const check = useCallback(async () => {
    if (!navigator.onLine) return;
    try {
      const r = await fetch("/api/version", { cache: "no-store" });
      if (!r.ok) return;
      const { version } = (await r.json()) as { version: string };
      setLatest(compareVersions(version, RUNNING) > 0 ? version : null);
      if (compareVersions(version, RUNNING) > 0 && "serviceWorker" in navigator) (await navigator.serviceWorker.getRegistration())?.update().catch(() => {});
    } catch {}
  }, []);
  useEffect(() => {
    check();
    const t = setInterval(check, 5 * 60 * 1000);
    const wake = () => { if (document.visibilityState === "visible") check(); };
    addEventListener("online", check); document.addEventListener("visibilitychange", wake);
    return () => { clearInterval(t); removeEventListener("online", check); document.removeEventListener("visibilitychange", wake); };
  }, [check]);

  async function update() {
    setBusy(true);
    try {
      if ("serviceWorker" in navigator) { const reg = await navigator.serviceWorker.getRegistration(); await reg?.update(); reg?.waiting?.postMessage({ skip: true }); }
      // l'ancien cache des pages est vidé ; il se remplit de nouveau au rechargement. IndexedDB (enquêtes non envoyées) n'est jamais touchée.
      if ("caches" in window) for (const k of await caches.keys()) if (k.startsWith("sen-collecte")) await caches.delete(k);
    } catch {}
    location.reload();
  }
  function closeNews() { write(SEEN, RUNNING); setNews([]); }

  if (!inApp) return null;
  return (
    <>
      {latest && !dismissed && (
        <div role="status" data-testid="update-banner" className="fixed inset-x-3 top-3 z-[60] mx-auto flex max-w-xl items-center gap-3 rounded-2xl border border-white/20 bg-brand-900/95 p-3 text-sm text-white shadow-2xl backdrop-blur">
          <span className="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-white/15"><Sparkles size={18} /></span>
          <span className="mr-auto min-w-0"><strong className="block">Nouvelle version {latest} disponible</strong><span className="text-white/75">Vos enquêtes non envoyées sont conservées.</span></span>
          <button className="btn-light py-1.5 text-ink!" disabled={busy} onClick={update}><RefreshCw size={15} className={busy ? "animate-spin" : ""} />{busy ? "Mise à jour…" : "Mettre à jour"}</button>
          <button aria-label="Plus tard" className="cursor-pointer text-white/70" onClick={() => setDismissed(true)}><X size={18} /></button>
        </div>)}
      {news.length > 0 && (
        <div className="fixed inset-0 z-[70] flex items-end justify-center bg-black/50 p-4 backdrop-blur-sm sm:items-center">
          <div role="dialog" aria-label="Nouveautés" data-testid="news-dialog" className="card max-h-[85vh] w-full max-w-md space-y-3 overflow-y-auto">
            <div className="flex items-center gap-2"><span className="grid h-10 w-10 place-items-center rounded-xl bg-brand-100 text-brand-700"><Sparkles size={20} /></span>
              <p className="mr-auto font-display text-lg font-extrabold">Mise à jour effectuée · version {RUNNING}</p></div>
            {news.map((r) => (
              <section key={r.version}>
                <p className="font-semibold text-brand-900">{r.title} <span className="text-xs font-normal text-gray-500">v{r.version}</span></p>
                <ul className="mt-1 list-disc space-y-1 pl-5 text-sm text-gray-700">{r.items.map((t) => <li key={t}>{t}</li>)}</ul>
              </section>))}
            <button className="btn w-full" onClick={closeNews}>Compris</button>
          </div>
        </div>)}
    </>
  );
}
export const LATEST = CHANGELOG[0]?.version;
