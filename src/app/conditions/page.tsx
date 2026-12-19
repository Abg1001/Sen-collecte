import type { Metadata } from "next";
import { LegalShell } from "@/components/legal-shell";
import { operator } from "@/lib/legal";

export const metadata: Metadata = { title: "Conditions d'utilisation · SEN Collecte", description: "Règles d'utilisation de SEN Collecte, supervision et conformité des projets." };

export default function Conditions() {
  const op = operator();
  return (
    <LegalShell title="Conditions d'utilisation" other={{ href: "/confidentialite", label: "Politique de confidentialité" }}
      intro="En créant un espace ou en utilisant SEN Collecte, vous acceptez les règles ci-dessous. Elles protègent les personnes enquêtées, les utilisateurs et la plateforme.">
      <section>
        <h2>1. Objet</h2>
        <p>SEN Collecte est une plateforme de collecte et d'analyse de données d'enquêtes. {op.name} la met à disposition ; chaque titulaire d'espace l'utilise pour ses propres études.</p>
      </section>
      <section>
        <h2>2. Votre espace et vos comptes</h2>
        <ul>
          <li>Vous donnez des informations exactes et protégez votre mot de passe : il n'existe pas de récupération par e-mail.</li>
          <li>Vous êtes responsable des comptes d'enquêteurs que vous créez et de ce qu'ils font dans votre espace.</li>
          <li>Les identifiants sont personnels ; ne partagez jamais un mot de passe.</li>
        </ul>
      </section>
      <section>
        <h2>3. Usages interdits</h2>
        <ul>
          <li>Collecter des données à l'insu des personnes ou sans leur consentement lorsqu'il est requis.</li>
          <li>Collecter des données sensibles ou concernant des mineurs sans base légale et sans les garanties prévues par la <a className="font-semibold text-brand-700 underline" href="/confidentialite#donnees-sensibles">politique de confidentialité</a>.</li>
          <li>Surveiller, identifier ou cibler des personnes dans le but de leur nuire, de les discriminer ou de porter atteinte à leur vie privée.</li>
          <li>Usurper une identité, tromper les personnes enquêtées sur l'objet de l'enquête, ou collecter des données de paiement ou d'authentification.</li>
          <li>Tenter de contourner l'isolation entre espaces, d'accéder aux données d'autrui, ou de perturber le service.</li>
          <li>Importer ou diffuser des contenus illicites ou des programmes malveillants.</li>
        </ul>
      </section>
      <section id="supervision">
        <h2>4. Supervision et décisions de l'exploitant</h2>
        <p>Pour garantir le respect de ces conditions, le Super Administrateur de la plateforme peut consulter la liste des utilisateurs, des espaces et des projets, examiner la conformité d'un projet, puis décider de :</p>
        <ul>
          <li>le marquer <strong>conforme</strong>, ou le mettre <strong>en examen</strong> ;</li>
          <li>le <strong>suspendre</strong> ou l'<strong>archiver</strong> : ses formulaires cessent de recevoir des enquêtes, sans perte de données ;</li>
          <li>suspendre un compte ou un espace en cas de manquement grave ou répété.</li>
        </ul>
        <p className="mt-2">Toute suspension ou archivage est motivé et visible du titulaire. Chaque décision est inscrite au journal. Un projet suspendu peut être réactivé une fois les corrections faites. En cas de risque immédiat pour des personnes, l'exploitant peut agir sans préavis et coopérer avec les autorités compétentes.</p>
      </section>
      <section>
        <h2>5. Vos données</h2>
        <p>Les données collectées restent celles du titulaire de l'espace. Il accorde à l'exploitant le droit limité de les héberger et de les traiter pour faire fonctionner le service, selon la <a className="font-semibold text-brand-700 underline" href="/confidentialite">politique de confidentialité</a>. Le titulaire peut les exporter à tout moment ; il est invité à conserver ses propres sauvegardes.</p>
      </section>
      <section>
        <h2>6. Disponibilité et responsabilité</h2>
        <p>Le service est fourni en l'état, sans garantie de disponibilité continue, et peut être interrompu pour maintenance. L'exploitant met en œuvre des moyens raisonnables de sécurité mais ne peut être tenu responsable de l'usage que fait un titulaire des données qu'il collecte, ni de la perte de données résultant d'une faute de l'utilisateur (identifiants partagés, appareil non protégé).</p>
      </section>
      <section>
        <h2>7. Suspension, résiliation, évolution</h2>
        <p>Vous pouvez demander la suppression de votre espace à tout moment. Ces conditions peuvent évoluer ; la version en vigueur est indiquée en haut de page et l'acceptation à l'inscription est enregistrée avec son numéro de version.</p>
      </section>
    </LegalShell>
  );
}
