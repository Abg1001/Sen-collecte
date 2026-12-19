import { ArrowLeft } from "lucide-react";
import Link from "next/link";
import { operator, TERMS_DATE, TERMS_VERSION } from "@/lib/legal";

export function LegalShell({ title, intro, children, other }: { title: string; intro: string; children: React.ReactNode; other: { href: string; label: string } }) {
  const op = operator();
  return (
    <div className="min-h-screen">
      <header className="sidebar text-white">
        <div className="mx-auto max-w-3xl px-5 py-10">
          <Link href="/" className="mb-6 inline-flex items-center gap-2 text-sm text-brand-100 hover:text-white"><ArrowLeft size={16} />Retour à l'accueil</Link>
          <h1 className="font-display text-3xl font-extrabold tracking-tight sm:text-4xl">{title}</h1>
          <p className="mt-3 max-w-2xl text-brand-100">{intro}</p>
          <p className="mt-4 text-xs text-brand-300">Version {TERMS_VERSION} · en vigueur depuis le {TERMS_DATE}</p>
        </div>
      </header>
      <main className="mx-auto max-w-3xl px-5 py-10">
        <div className="space-y-8 text-[15px] leading-relaxed text-gray-700 [&_h2]:mb-2 [&_h2]:font-display [&_h2]:text-xl [&_h2]:font-bold [&_h2]:text-brand-900 [&_h3]:mt-3 [&_h3]:font-semibold [&_h3]:text-ink [&_li]:mt-1 [&_ul]:mt-2 [&_ul]:list-disc [&_ul]:pl-5">
          {children}
          <section>
            <h2>Contact</h2>
            <p>Pour toute question ou pour exercer vos droits, adressez-vous à {op.name}
              {op.email ? <> : <a className="font-semibold text-brand-700 underline" href={`mailto:${op.email}`}>{op.email}</a></> : "."}{op.address ? <> · {op.address}</> : null}</p>
            {!op.email && <p className="mt-2 rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900">Les coordonnées de l'exploitant ne sont pas encore renseignées sur ce serveur (variables LEGAL_OPERATOR, LEGAL_EMAIL, LEGAL_ADDRESS).</p>}
          </section>
        </div>
        <div className="mt-10 flex flex-wrap gap-3 border-t pt-6 text-sm">
          <Link href={other.href} className="font-semibold text-brand-700 hover:underline">{other.label}</Link>
          <Link href="/inscription" className="font-semibold text-brand-700 hover:underline">Créer mon espace</Link>
          <Link href="/login" className="font-semibold text-brand-700 hover:underline">Connexion</Link>
        </div>
      </main>
    </div>
  );
}
