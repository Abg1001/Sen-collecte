import { redirect } from "next/navigation";
import { Collect } from "@/components/collect";
import { page } from "@/lib/auth";

export default async function CollectPage() {
  const { me } = await page(null, async () => null);
  if (me.role !== "agent") redirect("/dashboard");
  return <Collect userId={me.id} name={me.full_name} group={`${me.tenant_name} · ${me.commune_name}`} />;
}
