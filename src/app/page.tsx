import type { Metadata } from "next";
import Link from "next/link";
import { cookies } from "next/headers";
import { ArrowRight, BarChart3, FolderKanban, CheckCircle2, ClipboardCheck, Download, FileInput, FileText, History, Layers, Lock, Map as MapIcon, MapPin, ShieldCheck, Smartphone, UserCog, Users, WifiOff } from "lucide-react";
import { COOKIE } from "@/lib/auth";
import { CONTACT } from "@/lib/legal";

export const metadata: Metadata = {
  title: "SEN Collecte : réalisez vos enquêtes de terrain de A à Z",
  description: "Créez votre espace, concevez vos formulaires, collectez hors ligne avec géolocalisation, validez, analysez et exportez vers QGIS.",
};

const FEATURES = [
  { icon: FolderKanban, t: "Projets et modèles prêts à l'emploi", d: "Créez un projet (enquête, étude de marché, recensement, suivi-évaluation…) : un modèle de formulaire adapté vous est proposé, ou vous créez le vôtre." },
  { icon: FileText, t: "Formulaires sur mesure", d: "Concepteur complet : Plus de 20 types de questions, groupes A., B., conditions d'affichage, calculs, sections répétables." },
  { icon: FileInput, t: "Import Word, Excel, PDF", d: "Importez un questionnaire existant, même scanné : l'application reconstitue le formulaire pour vous." },
  { icon: WifiOff, t: "Collecte hors ligne", d: "Les enquêteurs saisissent sans réseau. Chaque enquête est conservée sur le téléphone jusqu'à confirmation du serveur." },
  { icon: MapPin, t: "Géolocalisation", d: "Position GPS enregistrée avec chaque enquête, carte des points collectés." },
  { icon: MapIcon, t: "Zones d'intervention", d: "Dessinez ou importez les limites, affectez-les aux enquêteurs. Alerte sonore et formulaire bloqué hors zone." },
  { icon: ClipboardCheck, t: "Validation et contrôle", d: "Approuvez, rejetez ou corrigez. L'enquêteur voit la décision et refait l'enquête si besoin." },
  { icon: BarChart3, t: "Analyses et graphiques", d: "10 types de graphiques, croisements et cartes thématiques, avec interprétations rédigées automatiquement." },
  { icon: Download, t: "Exports pour QGIS", d: "Excel, CSV, GeoJSON, GeoPackage, Shapefile et photos en ZIP : les points s'ouvrent directement dans QGIS." },
  { icon: History, t: "Journal d'audit", d: "Chaque action est enregistrée : qui a fait quoi et quand, pour des données traçables." },
];

const STEPS = [
  { n: "1", t: "Créez votre espace", d: "Choisissez un nom et un mot de passe. Vous devenez administrateur de votre propre espace, indépendant de tout autre." },
  { n: "2", t: "Lancez un projet", d: "Choisissez le type d'étude : un modèle de formulaire est proposé. Modifiez-le, créez le vôtre ou importez un fichier Word, Excel ou PDF, puis déployez-le." },
  { n: "3", t: "Ajoutez vos enquêteurs", d: "Créez leurs comptes et affectez-leur des zones. Vous collectez seul ? Créez-vous un compte enquêteur depuis « Équipe et comptes »." },
  { n: "4", t: "Collectez, contrôlez, analysez", d: "Les enquêteurs collectent sur téléphone, vous validez, puis vous produisez graphiques, cartes et exports." },
];

const FAQ = [
  ["Faut-il installer quelque chose ?", "Non. L'application s'ouvre dans le navigateur, sur ordinateur comme sur téléphone. Sur téléphone, ajoutez-la à l'écran d'accueil pour la retrouver comme une application."],
  ["Mes données sont-elles privées ?", "Oui. Chaque espace est isolé des autres au niveau de la base de données. Seuls vous, vos enquêteurs et le Super Administrateur de la plateforme (supervision de conformité, journalisée) y ont accès. Lisez la politique de confidentialité pour le détail."],
  ["Puis-je collecter des données sensibles (santé, etc.) ?", "Seulement avec une base légale et les précautions prévues : consentement explicite, anonymisation, accès limité. Vous devez déclarer la nature des données à la création du projet ; les projets sensibles sont examinés et peuvent être suspendus s'ils ne respectent pas les conditions d'utilisation."],
  ["Puis-je collecter sans connexion internet ?", "Oui. Les enquêteurs saisissent hors ligne ; les enquêtes restent sur leur téléphone et sont envoyées dès que le réseau revient. Aucune enquête locale n'est supprimée avant la confirmation du serveur."],
  ["Je suis une commune ou une organisation avec plusieurs groupes. Comment faire ?", "Le Super Administrateur de la plateforme crée la commune et les groupes, puis remet à chaque administrateur son compte. L'inscription ci-dessus sert aux personnes qui travaillent pour leur propre compte."],
  ["J'ai oublié mon mot de passe.", "Il n'y a pas de récupération par e-mail. Notez votre mot de passe en lieu sûr. Pour un enquêteur, son administrateur peut lui en attribuer un nouveau."],
  ["Où voir les données collectées ?", "Dans votre espace : tableau de bord, carte, analyses, et exports (Excel, CSV, GeoJSON, GeoPackage, Shapefile) lisibles dans QGIS."],
];

function Shot({ src, alt, w, h, className = "" }: { src: string; alt: string; w: number; h: number; className?: string }) {
  return (
    <div className={`overflow-hidden rounded-2xl border border-white/10 bg-white shadow-[0_30px_60px_-20px_rgb(3_39_27/.5)] ring-1 ring-black/5 ${className}`}>
      <div className="flex items-center gap-1.5 border-b border-gray-100 bg-gray-50 px-3.5 py-2.5" aria-hidden="true">
        <i className="h-2.5 w-2.5 rounded-full bg-red-300" /><i className="h-2.5 w-2.5 rounded-full bg-amber-300" /><i className="h-2.5 w-2.5 rounded-full bg-green-300" />
      </div>
      <img src={src} alt={alt} width={w} height={h} loading="lazy" className="block h-auto w-full" />
    </div>
  );
}

export default async function Home() {
  const loggedIn = !!(await cookies()).get(COOKIE)?.value;
  const cta = loggedIn
    ? <Link href="/dashboard" className="btn">Ouvrir mon espace <ArrowRight size={16} /></Link>
    : <Link href="/inscription" className="btn">Créer mon espace <ArrowRight size={16} /></Link>;
  return (
    <div className="min-h-screen">
      <header className="sticky top-0 z-30 border-b border-black/5 bg-white/80 backdrop-blur-xl">
        <nav className="mx-auto flex h-16 max-w-6xl items-center gap-6 px-5" aria-label="Navigation principale">
          <Link href="/" className="flex items-center gap-2.5 font-display text-lg font-extrabold tracking-tight text-brand-900">
            <img src="/logo.svg" alt="" className="h-8 w-8" />SEN Collecte
          </Link>
          <div className="ml-6 hidden gap-6 text-sm font-medium text-gray-600 md:flex">
            <a href="#fonctionnalites" className="hover:text-brand-800">Fonctionnalités</a>
            <a href="#fonctionnement" className="hover:text-brand-800">Comment ça marche</a>
            <a href="#equipes" className="hover:text-brand-800">Équipes</a>
            <a href="#questions" className="hover:text-brand-800">Questions</a>
          </div>
          <div className="ml-auto flex items-center gap-2">
            {loggedIn ? <Link href="/dashboard" className="btn">Mon espace</Link> : <>
              <Link href="/login" className="btn-light">Se connecter</Link>
              <Link href="/inscription" className="btn hidden sm:inline-flex">Créer mon espace</Link></>}
          </div>
        </nav>
      </header>

      <section className="sidebar relative overflow-hidden text-white">
        <div className="mx-auto grid max-w-6xl items-center gap-12 px-5 py-16 lg:grid-cols-[1.05fr_1fr] lg:py-24">
          <div>
            <p className="inline-flex items-center gap-2 rounded-full bg-white/10 px-3.5 py-1.5 text-xs font-semibold tracking-wide text-brand-100 ring-1 ring-white/15"><Smartphone size={14} /> Pour ordinateur et téléphone, même hors ligne</p>
            <h1 className="mt-5 font-display text-4xl font-extrabold leading-[1.05] tracking-tight sm:text-5xl lg:text-6xl">Vos enquêtes de terrain, de la conception à l'analyse.</h1>
            <p className="mt-5 max-w-xl text-lg text-brand-100">SEN Collecte vous donne votre propre espace d'administration : concevez vos formulaires, envoyez vos enquêteurs sur le terrain, contrôlez les données et produisez cartes, graphiques et exports.</p>
            <div className="mt-8 flex flex-wrap items-center gap-3">
              {cta}
              {!loggedIn && <Link href="/login" className="inline-flex min-h-11 items-center rounded-xl border border-white/25 px-4.5 text-sm font-semibold text-white transition hover:bg-white/10">J'ai déjà un compte</Link>}
            </div>
            <ul className="mt-8 flex flex-wrap gap-x-6 gap-y-2 text-sm text-brand-100">
              {["Aucune installation", "Espace privé et isolé", "Exports lisibles dans QGIS"].map((t) => <li key={t} className="flex items-center gap-2"><CheckCircle2 size={16} className="text-brand-300" />{t}</li>)}
            </ul>
          </div>
          <div className="relative">
            <Shot src="/landing/tableau.jpg" alt="Tableau de bord d'un espace SEN Collecte : enquêtes, zones et avancement" w={2040} h={1275} />
            <img src="/landing/agent.jpg" alt="Espace enquêteur sur téléphone" width={780} height={1688} loading="lazy"
              className="absolute -bottom-8 -left-4 hidden w-32 rounded-[22px] border-4 border-brand-950 shadow-2xl sm:block lg:-left-10 lg:w-40" />
          </div>
        </div>
      </section>

      <section id="fonctionnalites" className="mx-auto max-w-6xl scroll-mt-20 px-5 py-20">
        <p className="eyebrow">Fonctionnalités</p>
        <h2 className="mt-1 max-w-2xl font-display text-3xl font-extrabold tracking-tight sm:text-4xl">Tout ce qu'il faut pour mener une étude sérieuse</h2>
        <p className="mt-3 max-w-2xl text-gray-600">Les mêmes outils que ceux utilisés par les équipes des communes, disponibles dans votre espace dès la création.</p>
        <div className="mt-10 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {FEATURES.map(({ icon: Icon, t, d }) => (
            <article key={t} className="card p-6">
              <span className="flex h-11 w-11 items-center justify-center rounded-xl bg-brand-50 text-brand-700 ring-1 ring-brand-100"><Icon size={22} /></span>
              <h3 className="mt-4 font-display text-lg font-bold">{t}</h3>
              <p className="mt-1.5 text-sm leading-relaxed text-gray-600">{d}</p>
            </article>
          ))}
        </div>
      </section>

      <section id="fonctionnement" className="border-y border-black/5 bg-white py-20">
        <div className="mx-auto max-w-6xl px-5">
          <p className="eyebrow">Comment ça marche</p>
          <h2 className="mt-1 max-w-2xl font-display text-3xl font-extrabold tracking-tight sm:text-4xl">De l'inscription aux résultats en quatre étapes</h2>
          <ol className="mt-10 grid gap-5 md:grid-cols-2 lg:grid-cols-4">
            {STEPS.map((s) => (
              <li key={s.n} className="relative rounded-2xl border border-line bg-canvas p-6">
                <span className="flex h-10 w-10 items-center justify-center rounded-full bg-brand-700 font-display text-lg font-extrabold text-white">{s.n}</span>
                <h3 className="mt-4 font-display text-lg font-bold">{s.t}</h3>
                <p className="mt-1.5 text-sm leading-relaxed text-gray-600">{s.d}</p>
              </li>
            ))}
          </ol>
          <div className="mt-14 grid items-center gap-10 lg:grid-cols-2">
            <Shot src="/landing/constructeur.jpg" alt="Concepteur de formulaires avec groupes, types de questions et choix" w={2040} h={1275} />
            <div>
              <h3 className="font-display text-2xl font-extrabold tracking-tight">Un concepteur de formulaires complet</h3>
              <ul className="mt-4 space-y-3 text-gray-600">
                {["Groupes de questions (A., B., C.) et sélection multiple pour déplacer des questions", "Choix uniques ou multiples, nombres, dates, photos, signature, position GPS", "Conditions d'affichage, valeurs calculées, sections répétables", "Aperçu avant déploiement, puis versions : les données déjà collectées restent intactes"].map((t) => (
                  <li key={t} className="flex items-start gap-3"><CheckCircle2 size={20} className="mt-0.5 shrink-0 text-brand-600" />{t}</li>
                ))}
              </ul>
            </div>
          </div>
          <div className="mt-16 grid items-center gap-10 lg:grid-cols-2">
            <div className="lg:order-2"><Shot src="/landing/analyses.jpg" alt="Page Analyses : graphiques et interprétations" w={2040} h={1275} /></div>
            <div>
              <h3 className="font-display text-2xl font-extrabold tracking-tight">Des analyses prêtes à présenter</h3>
              <ul className="mt-4 space-y-3 text-gray-600">
                {["Barres, secteurs, courbes, histogrammes, nuages de points et plus", "Croisements entre deux questions, avec une interprétation rédigée", "Cartes thématiques : points, symboles proportionnels, densité, zones", "Export des graphiques en image et rapport imprimable"].map((t) => (
                  <li key={t} className="flex items-start gap-3"><CheckCircle2 size={20} className="mt-0.5 shrink-0 text-brand-600" />{t}</li>
                ))}
              </ul>
            </div>
          </div>
        </div>
      </section>

      <section id="equipes" className="mx-auto max-w-6xl scroll-mt-20 px-5 py-20">
        <p className="eyebrow">Équipes et communes</p>
        <h2 className="mt-1 max-w-3xl font-display text-3xl font-extrabold tracking-tight sm:text-4xl">Trois espaces, chacun avec son rôle</h2>
        <p className="mt-3 max-w-2xl text-gray-600">Que vous travailliez seul ou pour une commune, la même organisation s'applique.</p>
        <div className="mt-10 grid gap-4 md:grid-cols-3">
          {[
            { icon: ShieldCheck, t: "Super administrateur", d: "Supervise la plateforme : voit les utilisateurs et les projets, vérifie leur conformité et décide des suites (suspension, archivage). Crée aussi les communes et les groupes." },
            { icon: UserCog, t: "Administrateur de groupe", d: "C'est votre rôle en créant un espace : formulaires, zones, comptes enquêteurs, vérification, analyses et exports." },
            { icon: Users, t: "Agent enquêteur", d: "Se connecte avec le compte reçu de son administrateur, voit sa zone, collecte sur téléphone et suit le sort de ses enquêtes." },
          ].map(({ icon: Icon, t, d }) => (
            <article key={t} className="card p-6">
              <span className="flex h-11 w-11 items-center justify-center rounded-xl bg-brand-900 text-brand-300"><Icon size={22} /></span>
              <h3 className="mt-4 font-display text-lg font-bold">{t}</h3>
              <p className="mt-1.5 text-sm leading-relaxed text-gray-600">{d}</p>
            </article>
          ))}
        </div>
        <div className="mt-6 rounded-2xl border border-brand-100 bg-brand-50 p-6 text-sm leading-relaxed text-brand-900">
          <p className="flex items-start gap-3"><Layers size={20} className="mt-0.5 shrink-0" /><span><strong>Espace personnel ou espace de commune ?</strong> Si vous menez votre propre étude, créez simplement votre espace : vous êtes votre administrateur et vos données ne sont visibles de personne d'autre. Si vous appartenez à une commune ou une organisation, demandez votre compte à l'administrateur de votre groupe.</span></p>
        </div>
      </section>

      <section className="sidebar text-white">
        <div className="mx-auto grid max-w-6xl items-center gap-10 px-5 py-16 lg:grid-cols-[1fr_auto]">
          <div>
            <h2 className="font-display text-3xl font-extrabold tracking-tight">Vos données restent les vôtres</h2>
            <ul className="mt-5 grid gap-x-8 gap-y-3 text-brand-100 sm:grid-cols-2">
              {["Espaces isolés au niveau de la base de données", "Mots de passe protégés par Argon2", "Journal de chaque action et de chaque décision de supervision", "Règles renforcées pour les données personnelles et sensibles", "Rien n'est supprimé du téléphone avant confirmation du serveur", "Droits limités selon le rôle", "Exports quand vous voulez, dans des formats ouverts"].map((t) => (
                <li key={t} className="flex items-start gap-2.5"><Lock size={16} className="mt-1 shrink-0 text-brand-300" />{t}</li>
              ))}
            </ul>
          </div>
          <div className="flex flex-wrap gap-3 lg:flex-col">{cta}{!loggedIn && <Link href="/login" className="inline-flex min-h-11 items-center justify-center rounded-xl border border-white/25 px-4.5 text-sm font-semibold hover:bg-white/10">Se connecter</Link>}</div>
        </div>
      </section>

      <section id="questions" className="mx-auto max-w-3xl scroll-mt-20 px-5 py-20">
        <p className="eyebrow">Questions fréquentes</p>
        <h2 className="mt-1 font-display text-3xl font-extrabold tracking-tight">Bon à savoir</h2>
        <div className="mt-8 space-y-3">
          {FAQ.map(([q, a]) => (
            <details key={q} className="card group p-5 open:shadow-md">
              <summary className="cursor-pointer list-none font-display font-bold marker:hidden [&::-webkit-details-marker]:hidden"><span className="flex items-center justify-between gap-4">{q}<span className="text-brand-700 transition group-open:rotate-45" aria-hidden="true">+</span></span></summary>
              <p className="mt-3 text-sm leading-relaxed text-gray-600">{a}</p>
            </details>
          ))}
        </div>
      </section>

      <section id="contact" className="mx-auto max-w-3xl scroll-mt-20 px-5 pb-20">
        <div className="card p-6 text-center sm:p-8">
          <p className="eyebrow">Contact</p>
          <h2 className="mt-1 font-display text-2xl font-extrabold tracking-tight">Une question, un besoin particulier ?</h2>
          <p className="mx-auto mt-2 max-w-xl text-sm leading-relaxed text-gray-600">Pour toute information complémentaire (accompagnement, formation, déploiement pour votre commune, ONG ou projet), contactez le concepteur de la plateforme : <strong>{CONTACT.name}</strong>.</p>
          <div className="mt-5 flex flex-wrap justify-center gap-3">
            <a href={`https://wa.me/${CONTACT.phoneRaw}`} target="_blank" rel="noopener noreferrer" className="btn">WhatsApp : {CONTACT.phone}</a>
            <a href={`tel:+${CONTACT.phoneRaw}`} className="btn-light">Appeler</a>
            <a href={`mailto:${CONTACT.email}`} className="btn-light">{CONTACT.email}</a>
          </div>
        </div>
      </section>

      <footer className="border-t border-black/5 bg-white">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-4 px-5 py-8 text-sm text-gray-600">
          <span className="flex items-center gap-2 font-display font-bold text-brand-900"><img src="/logo.svg" alt="" className="h-6 w-6" />SEN Collecte</span>
          <span className="text-center">Développé par <strong>{CONTACT.name}</strong> · <a className="hover:underline" href={`https://wa.me/${CONTACT.phoneRaw}`}>{CONTACT.phone}</a> · <a className="hover:underline" href={`mailto:${CONTACT.email}`}>{CONTACT.email}</a></span>
          <span className="flex flex-wrap gap-4"><Link href="/confidentialite" className="hover:underline">Confidentialité</Link><Link href="/conditions" className="hover:underline">Conditions</Link><Link href="/login" className="font-semibold text-brand-700 hover:underline">Connexion</Link><Link href="/inscription" className="font-semibold text-brand-700 hover:underline">Créer mon espace</Link></span>
        </div>
      </footer>
    </div>
  );
}
