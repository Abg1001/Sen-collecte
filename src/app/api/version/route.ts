import { NextResponse } from "next/server";

export const dynamic = "force-dynamic";
/** Version publiée de la plateforme (publique, sans donnée sensible) : les téléphones la comparent à celle qu'ils exécutent. */
export const GET = () => NextResponse.json({ version: process.env.NEXT_PUBLIC_APP_VERSION ?? "0.0.0" }, { headers: { "cache-control": "no-store" } });
