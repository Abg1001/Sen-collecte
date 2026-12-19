import type { Metadata } from "next";
import Link from "next/link";
import { cookies } from "next/headers";
import { ArrowLeft, CheckCircle2 } from "lucide-react";
import { RegisterForm } from "@/components/register-form";
import { COOKIE } from "@/lib/auth";

export const metadata: Metadata = { title: "Créer mon espace · SEN Collecte" };

export default async function Inscription() {
  const closed = process.env.REGISTRATION_OPEN === "false";
  const has = !!(await cookies()).get(COOKIE)?.value;
  return (
    <main className="grid min-h-screen lg:grid-cols-2">
      <section className="sidebar relative flex flex-col justify-center overflow-hidden p-8 text-white lg:p-20">
        <Link href="/" className="mb-8 inline-flex items-center gap-2 text-sm text-brand-100 hover:text-white"><ArrowLeft size={16} /> Accueil</Link>
        <img src="/logo.svg" alt="Logo SEN Collecte" className="h-14 w-14 drop-shadow-lg lg:h-20 lg:w-20" />
        <h1 className="mt-4 font-display text-3xl font-extrabold tracking-tight lg:text-5xl">Créez votre espace d'étude</h1>
        <p className="mt-3 max-w-md text-brand-100 lg:text-lg">En une minute, vous obtenez votre propre espace administrateur avec toutes les fonctionnalités.</p>
        <ul className="mt-8 hidden max-w-md space-y-3 text-brand-100 lg:block">
          {["Formulaires sur mesure ou importés (Word, Excel, PDF)", "Collecte hors ligne sur téléphone", "Zones, cartes et alertes hors limite", "Validation, analyses et exports QGIS"].map((t) => (
            <li key={t} className="flex items-start gap-3"><CheckCircle2 size={20} className="mt-0.5 shrink-0 text-brand-300" />{t}</li>
          ))}
        </ul>
      </section>
      <section className="flex items-start justify-center p-5 lg:items-center">
        <div className="card w-full max-w-md p-6 sm:p-8">
          <p className="eyebrow">Nouvel espace</p>
          <h2 className="font-display mb-5 text-2xl font-extrabold tracking-tight">Inscription</h2>
          {closed ? <p className="text-sm text-gray-600">La création d'espace est fermée sur ce serveur. Demandez un compte à votre administrateur.</p> : <RegisterForm />}
          <p className="mt-5 text-center text-sm text-gray-600">
            {has ? <>Vous êtes déjà connecté. <Link className="font-semibold text-brand-700 hover:underline" href="/dashboard">Ouvrir mon espace</Link></>
              : <>Déjà un compte ? <Link className="font-semibold text-brand-700 hover:underline" href="/login">Se connecter</Link></>}
          </p>
        </div>
      </section>
    </main>
  );
}
