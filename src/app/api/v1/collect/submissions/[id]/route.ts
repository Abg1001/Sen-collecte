import { route } from "@/lib/api";
import { loadSubmission } from "@/lib/submissions";

export const GET = route(["agent"], async ({ db, id }) => loadSubmission(db, id));
