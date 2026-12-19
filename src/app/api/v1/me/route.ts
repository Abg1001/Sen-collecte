import { route } from "@/lib/api";
export const GET = route(["super_admin", "group_admin", "agent"], async ({ me }) => me);
