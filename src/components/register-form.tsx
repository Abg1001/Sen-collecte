"use client";
import { Eye, EyeOff } from "lucide-react";
import Link from "next/link";
import { useState } from "react";

/** Création d'un espace personnel : l'utilisateur devient administrateur de son propre groupe indépendant. */
export function RegisterForm() {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [show, setShow] = useState(false);
  const [pwd, setPwd] = useState("");
  const rules = [[pwd.length >= 10, "10 caractères"], [/[a-zA-Z]/.test(pwd), "une lettre"], [/[0-9]/.test(pwd), "un chiffre"]] as const;

  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const d = Object.fromEntries(new FormData(e.currentTarget)) as Record<string, string>;
    if (d.password !== d.confirm) { setError("Les deux mots de passe sont différents"); return; }
    setBusy(true); setError("");
    try {
      const res = await fetch("/api/v1/auth/register", { method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ fullName: d.fullName, space: d.space, username: d.username, password: d.password, website: d.website, accept: d.accept === "on" }) });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(json.error ?? "Erreur");
      window.location.assign("/dashboard");
    } catch (err) {
      setError(err instanceof TypeError ? "Pas de connexion au serveur" : (err as Error).message);
      setBusy(false);
    }
  }

  return (
    <form className="space-y-3.5" onSubmit={submit}>
      <label className="block text-sm font-medium">Votre nom complet
        <input name="fullName" className="input mt-1" required minLength={2} autoComplete="name" placeholder="Awa Diop" />
      </label>
      <label className="block text-sm font-medium">Nom de votre espace
        <input name="space" className="input mt-1" required minLength={2} autoComplete="organization" placeholder="Étude sur l'accès à l'eau" />
      </label>
      <label className="block text-sm font-medium">Identifiant de connexion
        <input name="username" className="input mt-1" required autoCapitalize="none" autoComplete="username" placeholder="awa.diop" pattern="[A-Za-z0-9_.\-]{3,50}" title="3 à 50 caractères : lettres sans accent, chiffres, _ . -" />
      </label>
      <label className="block text-sm font-medium">Mot de passe
        <span className="relative mt-1 block">
          <input name="password" type={show ? "text" : "password"} className="input pr-11" required minLength={10} autoComplete="new-password" value={pwd} onChange={(e) => setPwd(e.target.value)} />
          <button type="button" onClick={() => setShow(!show)} className="absolute inset-y-0 right-0 flex w-11 items-center justify-center text-gray-500 hover:text-ink" aria-label={show ? "Masquer le mot de passe" : "Afficher le mot de passe"}>
            {show ? <EyeOff size={18} /> : <Eye size={18} />}
          </button>
        </span>
        <span className="mt-1.5 flex flex-wrap gap-1.5 text-xs">
          {rules.map(([ok, t]) => <span key={t} className={`badge ${ok ? "bg-brand-100 text-brand-800" : "bg-gray-100 text-gray-500"}`}>{ok ? "✓" : "•"} {t}</span>)}
        </span>
      </label>
      <label className="block text-sm font-medium">Confirmer le mot de passe
        <input name="confirm" type={show ? "text" : "password"} className="input mt-1" required autoComplete="new-password" />
      </label>
      <label className="option items-start text-sm"><input name="accept" type="checkbox" required className="mt-0.5" /><span>J'ai lu et j'accepte les <Link href="/conditions" target="_blank" className="font-semibold text-brand-700 underline">conditions d'utilisation</Link> et la <Link href="/confidentialite" target="_blank" className="font-semibold text-brand-700 underline">politique de confidentialité</Link>. Je comprends que l'exploitant peut superviser les projets (données sensibles comprises) pour vérifier leur conformité.</span></label>
      <input name="website" tabIndex={-1} autoComplete="off" aria-hidden="true" className="hidden" />
      <button className="btn w-full" disabled={busy}>{busy ? "Création en cours…" : "Créer mon espace"}</button>
      {error && <p role="alert" className="text-sm font-medium text-red-700">{error}</p>}
      <p className="text-xs leading-relaxed text-gray-500">Notez bien votre mot de passe : il n'y a pas d'e-mail de récupération. Votre espace est privé : personne d'autre que vous (et les enquêteurs que vous ajoutez) n'y accède.</p>
    </form>
  );
}
