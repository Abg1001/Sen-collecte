import { FolderPlus } from "lucide-react";
import { NewProjectWizard } from "@/components/project-client";
import { Title } from "@/components/ui";
import { page } from "@/lib/auth";
import { KINDS, TEMPLATES } from "@/lib/templates";

export default async function Nouveau() {
  await page(["group_admin"], async () => null);
  const kinds = Object.entries(KINDS).map(([id, k]) => ({ id, ...k }));
  const templates = TEMPLATES.map((t) => ({ id: t.id, title: t.title, description: t.description, kinds: t.kinds, sensitive: t.sensitive, questions: t.sections.reduce((a, s) => a + s.questions.length, 0) }));
  return (
    <>
      <Title icon={FolderPlus} sub="En trois étapes : décrivez votre étude, choisissez un modèle de formulaire, puis précisez la nature des données.">Nouveau projet</Title>
      <NewProjectWizard kinds={kinds} templates={templates} />
    </>
  );
}
