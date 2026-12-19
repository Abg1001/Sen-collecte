import { redirect } from "next/navigation";
import { ApiButton, ApiForm } from "@/components/client";
import { currentMe, sessionToken } from "@/lib/auth";
import { withDb } from "@/lib/db";

export default async function Password() {
  const me = await withDb(await sessionToken(), currentMe);
  if (!me) redirect("/login");
  return (
    <main className="mx-auto max-w-sm p-4 pt-10">
      <h1 className="text-2xl font-bold text-brand-900">{me.must_change_password ? "Choisissez votre mot de passe" : "Mon mot de passe"}</h1>
      <p className="mb-4 text-sm text-gray-600">Au moins 10 caractères, avec une lettre et un chiffre.</p>
      <div className="card">
        <ApiForm url="/api/v1/auth/password" submit="Enregistrer" then="/dashboard" fields={[
          { name: "current", label: me.must_change_password ? "Mot de passe provisoire" : "Mot de passe actuel", type: "password", autoComplete: "current-password" },
          { name: "password", label: "Nouveau mot de passe", type: "password", autoComplete: "new-password" }]} />
      </div>
      {!me.must_change_password && <a className="btn-light mt-4 w-full" href="/dashboard">Retour</a>}
      <div className="mt-4"><ApiButton url="/api/v1/auth/logout" method="POST" label="Se déconnecter" then="/login" /></div>
    </main>
  );
}
