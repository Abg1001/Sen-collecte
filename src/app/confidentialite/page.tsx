import type { Metadata } from "next";
import { LegalShell } from "@/components/legal-shell";
import { operator } from "@/lib/legal";

export const metadata: Metadata = { title: "Politique de confidentialité · SEN Collecte", description: "Comment SEN Collecte protège les données personnelles et sensibles collectées." };

export default function Confidentialite() {
  const op = operator();
  return (
    <LegalShell title="Politique de confidentialité" other={{ href: "/conditions", label: "Conditions d'utilisation" }}
      intro="SEN Collecte permet de collecter, contrôler et analyser des enquêtes de terrain. Cette page explique quelles données sont traitées, par qui, pourquoi, et comment elles sont protégées, en particulier lorsqu'elles sont sensibles.">
      <section id="roles">
        <h2>1. Qui est responsable de quoi ?</h2>
        <ul>
          <li><strong>Le titulaire d'un espace</strong> (la personne ou l'organisation qui crée un espace et ses projets) décide pourquoi et comment les données d'enquête sont collectées : il en est le <em>responsable du traitement</em>. Il doit informer les personnes enquêtées et recueillir leur consentement.</li>
          <li><strong>{op.name}</strong> met la plateforme à disposition et agit pour le compte des titulaires comme <em>sous-traitant</em> (hébergement, sécurité, supervision). Pour les données des comptes utilisateurs, c'est lui le responsable du traitement.</li>
          <li><strong>Les enquêteurs</strong> ne traitent les données que sur instruction du titulaire de leur espace.</li>
        </ul>
      </section>
      <section>
        <h2>2. Quelles données sont traitées ?</h2>
        <ul>
          <li><strong>Compte utilisateur :</strong> nom, identifiant, rôle, mot de passe (stocké uniquement sous forme chiffrée irréversible, Argon2), dates de connexion, acceptation des conditions.</li>
          <li><strong>Données d'enquête :</strong> réponses aux questionnaires, position GPS, photos, enregistrements audio ou vidéo, signatures et fichiers joints, selon ce que le titulaire a prévu dans ses formulaires.</li>
          <li><strong>Journal d'audit :</strong> qui a fait quelle action et quand (connexion, validation d'une enquête, export, décision de supervision).</li>
          <li><strong>Données techniques :</strong> un cookie de session indispensable à la connexion ; un stockage local sur l'appareil de l'enquêteur pour travailler hors ligne. Aucun traceur publicitaire n'est utilisé.</li>
        </ul>
      </section>
      <section>
        <h2>3. Pourquoi, et sur quelle base ?</h2>
        <ul>
          <li>Fournir le service demandé : créer des formulaires, collecter, contrôler, analyser et exporter (exécution du service).</li>
          <li>Assurer la sécurité, prévenir les abus et vérifier le respect des conditions d'utilisation (intérêt légitime de l'exploitant).</li>
          <li>Pour les données d'enquête : la base légale est déterminée par le titulaire de l'espace, le plus souvent le <strong>consentement</strong> de la personne enquêtée.</li>
        </ul>
        <p className="mt-2">Les données ne sont ni vendues, ni utilisées pour de la publicité, ni cédées à des tiers à des fins commerciales.</p>
      </section>
      <section id="donnees-sensibles">
        <h2>4. Données sensibles : règles renforcées</h2>
        <p>Sont sensibles les données relatives à la santé, à l'origine raciale ou ethnique, aux opinions politiques, religieuses ou philosophiques, à la vie sexuelle, à l'appartenance syndicale, aux données génétiques ou biométriques, aux infractions et condamnations, ainsi que toute donnée concernant un mineur. Leur collecte n'est admise que si elle est nécessaire et licite.</p>
        <h3>Ce que doit faire le titulaire d'un projet qui en collecte</h3>
        <ul>
          <li>Déclarer la nature des données à la création du projet (la plateforme le demande).</li>
          <li>Recueillir le <strong>consentement explicite</strong> de chaque personne, après lui avoir expliqué l'objectif, l'usage et les destinataires ; rappeler qu'elle peut refuser ou se retirer.</li>
          <li>Pour un mineur ou une personne protégée : obtenir l'accord d'un parent ou d'un représentant légal.</li>
          <li><strong>Limiter</strong> la collecte au strict nécessaire et <strong>anonymiser ou pseudonymiser</strong> (un code plutôt que le nom, pas de numéro de téléphone si inutile).</li>
          <li>Réserver l'accès aux enquêteurs de confiance, protéger leurs téléphones par un code et ne pas partager les identifiants.</li>
          <li>Supprimer les données dès qu'elles ne sont plus utiles et exporter les résultats sous forme agrégée quand c'est possible.</li>
          <li>Accomplir les formalités prévues par la loi applicable (au Sénégal, auprès de la Commission de Protection des Données Personnelles).</li>
        </ul>
        <h3>Ce que fait la plateforme</h3>
        <ul>
          <li>Les projets déclarés sensibles sont signalés au Super Administrateur pour examen de conformité.</li>
          <li>Les modèles de formulaires sensibles incluent un consentement explicite et une identification par code.</li>
          <li>Un projet qui ne respecte pas ces règles peut être suspendu (voir les <a className="font-semibold text-brand-700 underline" href="/conditions">conditions d'utilisation</a>).</li>
        </ul>
      </section>
      <section id="acces">
        <h2>5. Qui peut voir vos données ?</h2>
        <ul>
          <li><strong>Vous</strong>, titulaire de l'espace, et les enquêteurs que vous créez (chacun pour ses propres enquêtes).</li>
          <li><strong>Le Super Administrateur de la plateforme</strong>, uniquement pour superviser le service, vérifier la conformité des projets, prévenir les abus et assister les utilisateurs. Il peut voir la liste des utilisateurs et des projets, et décider de les suspendre ou les archiver. Ses décisions sont inscrites au journal et motivées.</li>
          <li>Aucun autre espace : chaque espace est isolé des autres au niveau même de la base de données.</li>
          <li>Les autorités compétentes, uniquement sur demande légale.</li>
        </ul>
      </section>
      <section>
        <h2>6. Hébergement et prestataires</h2>
        <ul>
          <li>L'application et la base de données sont hébergées chez des prestataires d'infrastructure (hébergeur web et base de données PostgreSQL gérée). Selon la région choisie, les données peuvent être stockées <strong>hors du Sénégal</strong> ; l'exploitant choisit des prestataires appliquant des garanties de sécurité reconnues.</li>
          <li>Les fonds de carte (OpenStreetMap, Carto, Esri, et Google si activé) reçoivent les coordonnées de la zone affichée, pas les réponses aux enquêtes.</li>
          <li>L'analyse automatique de documents importés par IA n'existe que si l'exploitant l'a activée : le document importé est alors envoyé au fournisseur d'IA pour en extraire les questions. Ne l'utilisez pas avec des documents contenant des données personnelles.</li>
        </ul>
      </section>
      <section>
        <h2>7. Durée de conservation</h2>
        <p>Les données sont conservées tant que l'espace existe. Le titulaire peut les exporter à tout moment. Sur demande légitime (titulaire ou personne enquêtée), l'exploitant supprime ou anonymise les données concernées. Une enquête n'est jamais supprimée de l'appareil d'un enquêteur avant que le serveur ait confirmé sa réception.</p>
      </section>
      <section>
        <h2>8. Sécurité</h2>
        <ul>
          <li>Isolation stricte entre espaces (sécurité au niveau des lignes de la base de données).</li>
          <li>Mots de passe protégés par Argon2 ; blocage temporaire après plusieurs échecs ; sessions limitées dans le temps.</li>
          <li>Connexion chiffrée (HTTPS) ; journal de toutes les actions importantes ; rôles aux droits limités.</li>
          <li>Les données saisies hors ligne restent sur l'appareil jusqu'à l'envoi : verrouillez votre téléphone.</li>
        </ul>
        <p className="mt-2">En cas d'incident touchant des données personnelles, l'exploitant informe les titulaires concernés dans les meilleurs délais afin qu'ils puissent respecter leurs propres obligations.</p>
      </section>
      <section>
        <h2>9. Vos droits</h2>
        <p>Toute personne dont les données sont traitées peut demander l'accès, la rectification, l'effacement de ses données, s'opposer à leur traitement ou retirer son consentement. Pour des données d'enquête, adressez-vous d'abord à l'organisation ou à la personne qui vous a interrogé (titulaire de l'espace) ; à défaut, à {op.name}. Vous pouvez aussi saisir l'autorité de protection des données de votre pays (au Sénégal : la Commission de Protection des Données Personnelles, loi n° 2008-12 du 25 janvier 2008).</p>
      </section>
      <section>
        <h2>10. Évolutions</h2>
        <p>Cette politique peut évoluer. La version en vigueur est indiquée en haut de page ; les changements importants sont signalés aux utilisateurs. Ce document informe les utilisateurs et ne constitue pas un avis juridique : chaque titulaire reste responsable du respect de la loi qui lui est applicable.</p>
      </section>
    </LegalShell>
  );
}
