"use client";
import { useRouter } from "next/navigation";
import { useState } from "react";

type Credentials = { username: string; password: string };

async function call(url: string, method: string, data?: unknown) {
  const res = await fetch(url, { method, headers: { "Content-Type": "application/json" }, body: JSON.stringify(data ?? {}) });
  const json = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(json.error ?? "Erreur");
  return json as { credentials?: Credentials };
}

function useAction() {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [credentials, setCredentials] = useState<Credentials>();
  async function run(url: string, method: string, data?: unknown, then?: string) {
    setBusy(true); setError(""); setCredentials(undefined);
    try {
      const json = await call(url, method, data);
      setCredentials(json.credentials);
      if (then) window.location.assign(then); else router.refresh();
      return true;
    } catch (e) {
      setError(e instanceof TypeError ? "Pas de connexion au serveur" : (e as Error).message);
      return false;
    } finally { setBusy(false); }
  }
  return { run, busy, error, credentials };
}

function Feedback({ error, credentials }: { error: string; credentials?: Credentials }) {
  return (
    <>
      {error && <p role="alert" className="text-sm font-medium text-red-700">{error}</p>}
      {credentials && (
        <div className="rounded-lg border border-brand-500 bg-brand-100 p-3 text-sm">
          <p className="font-semibold">Identifiants à transmettre (affichés une seule fois)</p>
          <p>Utilisateur : <code className="font-bold">{credentials.username}</code></p>
          <p>Mot de passe provisoire : <code className="font-bold">{credentials.password}</code></p>
        </div>
      )}
    </>
  );
}

export type Field = { name: string; label: string; type?: string; value?: string; autoComplete?: string; options?: { value: string; label: string }[] };

export function ApiForm({ url, fields, submit, then }: { url: string; fields: Field[]; submit: string; then?: string }) {
  const { run, busy, error, credentials } = useAction();
  return (
    <form className="space-y-3" onSubmit={async (e) => {
      e.preventDefault();
      const form = e.currentTarget;
      if (await run(url, "POST", Object.fromEntries(new FormData(form)), then)) form.reset();
    }}>
      {fields.map((f) => (
        <label key={f.name} className="block text-sm font-medium">
          {f.label}
          {f.options ? (
            <select name={f.name} className="input mt-1" required defaultValue="">
              <option value="" disabled>Choisir…</option>
              {f.options.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
            </select>
          ) : (
            <input name={f.name} type={f.type ?? "text"} defaultValue={f.value} className="input mt-1" required autoCapitalize="none"
              autoComplete={f.autoComplete ?? "off"} />
          )}
        </label>
      ))}
      <button className="btn w-full" disabled={busy}>{busy ? "Patientez…" : submit}</button>
      <Feedback error={error} credentials={credentials} />
    </form>
  );
}

export function ApiButton({ url, method = "PATCH", data, label, confirm, then }:
  { url: string; method?: string; data?: unknown; label: string; confirm?: string; then?: string }) {
  const { run, busy, error, credentials } = useAction();
  return (
    <span className="inline-flex flex-col gap-1">
      <button type="button" className="btn-light" disabled={busy}
        onClick={() => { if (!confirm || window.confirm(confirm)) run(url, method, data, then); }}>{label}</button>
      <Feedback error={error} credentials={credentials} />
    </span>
  );
}
