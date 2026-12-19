"use client";
import { BarChart3, Building2, ClipboardCheck, Download, FileText, FolderKanban, History, KeyRound, LayoutDashboard, LogOut, Map, MapPinned, Menu, UserSquare2, Users, UsersRound, X } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState } from "react";
import type { Role } from "@/lib/auth";

const ALL: Role[] = ["super_admin", "group_admin"];
const SECTIONS = [
  { title: "Pilotage", items: [
    { href: "/dashboard", label: "Tableau de bord", icon: LayoutDashboard, roles: ALL },
    { href: "/carte", label: "Carte", icon: Map, roles: ALL },
    { href: "/analyses", label: "Analyses", icon: BarChart3, roles: ALL },
  ] },
  { title: "Collecte", items: [
    { href: "/projets", label: "Projets", icon: FolderKanban, roles: ALL },
    { href: "/formulaires", label: "Formulaires", icon: FileText, roles: ALL },
    { href: "/zones", label: "Zones", icon: MapPinned, roles: ALL },
    { href: "/enquetes", label: "Vérification", icon: ClipboardCheck, roles: ALL },
    { href: "/exports", label: "Exports", icon: Download, roles: ALL },
  ] },
  { title: "Administration", items: [
    { href: "/communes", label: "Communes", icon: Building2, roles: ["super_admin"] as Role[] },
    { href: "/groups", label: "Groupes", icon: UsersRound, roles: ["super_admin"] as Role[] },
    { href: "/espaces", label: "Espaces personnels", icon: UserSquare2, roles: ["super_admin"] as Role[] },
    { href: "/users", label: "Équipe et comptes", icon: Users, roles: ALL },
    { href: "/journal", label: "Journal", icon: History, roles: ALL },
    { href: "/password", label: "Mon mot de passe", icon: KeyRound, roles: ALL },
  ] },
];

export async function logout() {
  await fetch("/api/v1/auth/logout", { method: "POST", headers: { "Content-Type": "application/json" }, body: "{}" });
  await globalThis.caches?.delete("sen-collecte-v1");
  window.location.assign("/login");
}

const initials = (n: string) => n.split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]).join("").toUpperCase();

export function Shell({ role, name, place, children }: { role: Role; name: string; place: string; children: React.ReactNode }) {
  const path = usePathname();
  const [open, setOpen] = useState(false);
  const current = SECTIONS.flatMap((s) => s.items.map((i) => ({ ...i, section: s.title }))).find((n) => path.startsWith(n.href));
  const today = new Date().toLocaleDateString("fr-FR", { weekday: "long", day: "numeric", month: "long", year: "numeric" });
  return (
    <div className="min-h-screen lg:flex">
      <header className="sidebar sticky top-0 z-30 flex h-[60px] items-center gap-3 px-4 text-white lg:hidden">
        <img src="/logo.svg" alt="" className="h-9 w-9" /><p className="font-display mr-auto font-bold">SEN Collecte</p>
        <button aria-label="Menu" onClick={() => setOpen(!open)}>{open ? <X /> : <Menu />}</button>
      </header>
      <aside className={`sidebar fixed inset-x-0 top-[60px] bottom-0 z-20 flex-col overflow-y-auto p-4 text-white lg:sticky lg:top-0 lg:flex lg:h-screen lg:w-[17rem] lg:shrink-0 ${open ? "flex" : "hidden"}`}>
        <div className="mb-6 hidden items-center gap-3 px-2 pt-2 lg:flex"><img src="/logo.svg" alt="" className="h-11 w-11 drop-shadow-lg" />
          <div><p className="font-display text-lg leading-tight font-extrabold tracking-tight">SEN Collecte</p><p className="text-[11px] tracking-wide text-brand-300/90">Données de terrain</p></div></div>
        <nav className="space-y-5">
          {SECTIONS.map((sec) => {
            const items = sec.items.filter((n) => n.roles.includes(role));
            return items.length > 0 && (
              <div key={sec.title}>
                <p className="mb-1.5 px-3 text-[10px] font-semibold tracking-[.14em] text-white/45 uppercase">{sec.title}</p>
                <div className="space-y-0.5">{items.map((n) => {
                  const on = path.startsWith(n.href);
                  return (
                    <Link key={n.href} href={n.href} onClick={() => setOpen(false)} aria-current={on ? "page" : undefined}
                      className={`group relative flex items-center gap-3 rounded-xl px-3 py-2.5 text-[13.5px] font-medium transition ${on ? "bg-white/12 text-white shadow-[inset_0_0_0_1px_rgb(255_255_255/.1)]" : "text-white/70 hover:bg-white/8 hover:text-white"}`}>
                      {on && <span className="absolute top-2 bottom-2 -left-4 w-1 rounded-r-full bg-brand-400" />}
                      <span className={`grid h-7 w-7 place-items-center rounded-lg transition ${on ? "bg-brand-500 text-white shadow-md" : "bg-white/6 text-white/75 group-hover:bg-white/12"}`}><n.icon size={16} /></span>{n.label}
                    </Link>);
                })}</div>
              </div>);
          })}
        </nav>
        <div className="mt-auto pt-6">
          <div className="flex items-center gap-3 rounded-2xl bg-black/20 p-3 ring-1 ring-white/10">
            <span className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-gradient-to-br from-brand-400 to-brand-700 text-sm font-bold">{initials(name)}</span>
            <div className="min-w-0 text-xs"><p className="truncate text-sm font-semibold">{name}</p><p className="truncate text-white/60">{place}</p></div>
          </div>
          <button onClick={logout} className="mt-2 flex w-full cursor-pointer items-center gap-3 rounded-xl px-3 py-2 text-sm text-white/70 transition hover:bg-white/8 hover:text-white"><LogOut size={17} />Déconnexion</button>
        </div>
      </aside>
      <div className="min-w-0 flex-1">
        <div className="sticky top-0 z-10 hidden h-14 items-center gap-3 border-b border-line bg-white/80 px-8 backdrop-blur-md lg:flex">
          <p className="text-sm text-gray-500">{current?.section ?? "SEN Collecte"} <span className="mx-1 text-gray-300">/</span> <strong className="font-display text-ink">{current?.label ?? ""}</strong></p>
          <p className="ml-auto text-xs text-gray-500 first-letter:uppercase">{today}</p>
          <span className={`badge ${role === "super_admin" ? "bg-amber-100 text-amber-800" : "bg-brand-100 text-brand-800"}`}>{role === "super_admin" ? "Super Administrateur" : "Administrateur"}</span>
        </div>
        <main className="mx-auto w-full max-w-[84rem] p-4 sm:p-6 lg:p-8">{children}</main>
      </div>
    </div>
  );
}
