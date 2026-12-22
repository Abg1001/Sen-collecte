/** Itinéraire routier : service compatible OSRM (par défaut le service public d'OpenStreetMap France/FOSSGIS). */
export type Mode = "car" | "foot" | "bike";
export type Step = { text: string; distance: number; duration: number; at: [number, number] };
export type Itinerary = { distance: number; duration: number; line: [number, number][]; steps: Step[]; source: string };

const FOSSGIS: Record<Mode, string> = { car: "routed-car", foot: "routed-foot", bike: "routed-bike" };
const OSRM_PROFILE: Record<Mode, string> = { car: "driving", foot: "walking", bike: "cycling" };

export function routeUrl(mode: Mode, from: { lat: number; lng: number }, to: { lat: number; lng: number }, base = process.env.ROUTING_URL) {
  const coords = `${from.lng},${from.lat};${to.lng},${to.lat}`;
  const q = "overview=full&geometries=geojson&steps=true&alternatives=false";
  if (base) return `${base.replace(/\/$/, "")}/route/v1/${OSRM_PROFILE[mode]}/${coords}?${q}`;
  return `https://routing.openstreetmap.de/${FOSSGIS[mode]}/route/v1/driving/${coords}?${q}`;
}

const TURN: Record<string, string> = { left: "Tournez à gauche", right: "Tournez à droite", "slight left": "Serrez légèrement à gauche", "slight right": "Serrez légèrement à droite",
  "sharp left": "Tournez franchement à gauche", "sharp right": "Tournez franchement à droite", straight: "Continuez tout droit", uturn: "Faites demi-tour" };

/** Phrase française pour une manœuvre OSRM. */
export function instruction(m: { type?: string; modifier?: string }, name?: string): string {
  const way = name ? ` sur ${name}` : "";
  const turn = TURN[m.modifier ?? "straight"] ?? "Continuez";
  switch (m.type) {
    case "depart": return `Départ${way}`;
    case "arrive": return "Vous êtes arrivé à destination";
    case "roundabout": case "rotary": case "roundabout turn": return `Au rond-point, prenez la sortie${way}`;
    case "merge": return `Insérez-vous${way}`;
    case "on ramp": case "off ramp": return `Prenez la bretelle${way}`;
    case "fork": return `${m.modifier?.includes("left") ? "Restez à gauche" : "Restez à droite"} à la bifurcation${way}`;
    case "end of road": return `${turn} au bout de la route${way}`;
    case "continue": case "new name": return `Continuez${way}`;
    default: return `${turn}${way}`;
  }
}

/** Transforme la réponse OSRM en itinéraire lisible ; lève une erreur si aucune route n'existe. */
export function parseItinerary(json: any, source: string): Itinerary {
  const r = json?.routes?.[0];
  if (json?.code !== "Ok" || !r) throw new Error(json?.code === "NoRoute" ? "Aucune route trouvée entre ces deux points" : "Itinéraire indisponible");
  const steps: Step[] = (r.legs ?? []).flatMap((l: any) => (l.steps ?? []).map((s: any): Step => ({
    text: instruction(s.maneuver ?? {}, s.name), distance: Math.round(s.distance ?? 0), duration: Math.round(s.duration ?? 0), at: [s.maneuver?.location?.[1], s.maneuver?.location?.[0]] })));
  return { distance: Math.round(r.distance), duration: Math.round(r.duration), line: (r.geometry?.coordinates ?? []).map((c: number[]) => [c[1], c[0]] as [number, number]), steps, source };
}

export async function fetchItinerary(mode: Mode, from: { lat: number; lng: number }, to: { lat: number; lng: number }, doFetch: typeof fetch = fetch): Promise<Itinerary> {
  const url = routeUrl(mode, from, to);
  const res = await doFetch(url, { signal: AbortSignal.timeout(12000), headers: { "User-Agent": "SEN-Collecte/1.2 (itineraire)" } });
  if (!res.ok && res.status !== 400) throw new Error("Service d'itinéraire indisponible");
  return parseItinerary(await res.json(), new URL(url).host);
}
