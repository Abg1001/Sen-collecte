import { redirect } from "next/navigation";
import { Shell } from "@/components/shell";
import { page } from "@/lib/auth";

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const { me } = await page(null, async () => null);
  if (me.role === "agent") redirect("/collecte");
  return <Shell role={me.role} name={me.full_name} place={me.tenant_name ? `${me.tenant_name} · ${me.commune_name}` : "Super Administrateur"}>{children}</Shell>;
}
