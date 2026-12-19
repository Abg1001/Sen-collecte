import { ClipboardCheck, MapPin, WifiOff } from "lucide-react";
import { ApiForm } from "@/components/client";

export default function Login() {
  return (
    <main className="grid min-h-screen lg:grid-cols-2">
      <section className="sidebar relative flex flex-col justify-center overflow-hidden p-8 text-white lg:p-20">
        <img src="/logo.svg" alt="Logo SEN Collecte" className="h-16 w-16 drop-shadow-lg lg:h-24 lg:w-24" />
        <h1 className="mt-4 font-display text-4xl font-extrabold tracking-tight lg:text-6xl">SEN Collecte</h1>
        <p className="mt-2 max-w-md text-brand-100 lg:text-xl">Collecter, géolocaliser, contrôler et valoriser les données</p>
        <ul className="mt-10 hidden space-y-4 text-brand-100 lg:block">
          {[[MapPin, "Enquêtes géolocalisées"], [WifiOff, "Saisie même sans connexion"], [ClipboardCheck, "Chaque groupe dans son espace isolé"]].map(([Icon, t]: any) => (
            <li key={t} className="flex items-center gap-3"><span className="rounded-lg bg-white/10 p-2"><Icon size={20} /></span>{t}</li>
          ))}
        </ul>
      </section>
      <section className="flex items-start justify-center p-5 lg:items-center">
        <div className="card w-full max-w-sm p-6 sm:p-8">
          <p className="eyebrow">Espace sécurisé</p><h2 className="font-display mb-5 text-2xl font-extrabold tracking-tight">Connexion</h2>
          <ApiForm url="/api/v1/auth/login" submit="Se connecter" then="/dashboard" fields={[
            { name: "username", label: "Nom d'utilisateur", autoComplete: "username" },
            { name: "password", label: "Mot de passe", type: "password", autoComplete: "current-password" }]} />
        </div>
      </section>
    </main>
  );
}
