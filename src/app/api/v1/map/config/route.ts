import { route } from "@/lib/api";
import { googleEnabled } from "@/lib/google-tiles";

/** Fonds de carte disponibles pour l'utilisateur connecté. */
export const GET = route(["super_admin", "group_admin", "agent"], async () => ({ google: googleEnabled() }));
