import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { withDb, type Db } from "./db";

export const COOKIE = "sc_session";
export type Role = "super_admin" | "group_admin" | "agent";
export type Me = {
  id: string; username: string; full_name: string; role: Role;
  tenant_id: string | null; tenant_name: string | null; commune_name: string | null;
  must_change_password: boolean;
};

export const sessionToken = async () => (await cookies()).get(COOKIE)?.value;
export const currentMe = async (db: Db): Promise<Me | undefined> => (await db.query("SELECT * FROM app.me()")).rows[0];

/** Pour les pages : redirige si non connecté, mot de passe provisoire ou rôle non autorisé. */
export async function page<T>(roles: Role[] | null, load: (db: Db, me: Me) => Promise<T>): Promise<{ me: Me; data: T }> {
  const token = await sessionToken();
  const result = await withDb(token, async (db) => {
    const me = await currentMe(db);
    if (!me) return { go: "/login" };
    if (me.must_change_password) return { go: "/password" };
    if (roles && !roles.includes(me.role)) return { go: "/dashboard" };
    return { me, data: await load(db, me) };
  });
  if ("go" in result) redirect(result.go!);
  return result as { me: Me; data: T };
}
