import { route } from "@/lib/api";
export const GET = route(["super_admin", "group_admin"], async ({ db }) =>
  (await db.query("SELECT created_at, username, action, target FROM audit_logs ORDER BY id DESC LIMIT 200")).rows);
