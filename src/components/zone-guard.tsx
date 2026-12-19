"use client";
import { useEffect, useRef, useState } from "react";
import { checkPosition, limitsOf, type ZoneShape } from "@/lib/geo";

export type Guard = { limited: boolean; status: "free" | "locating" | "inside" | "outside" | "denied"; pos: { lat: number; lng: number; accuracy: number } | null; blocked: boolean };

let ctx: AudioContext | undefined;
/** Les navigateurs n'autorisent le son qu'après un geste : on le débloque au premier toucher. */
export function unlockSound() {
  try { ctx ??= new (window.AudioContext || (window as any).webkitAudioContext)(); if (ctx.state === "suspended") ctx.resume(); } catch {}
}
export function beep(times = 3) {
  try {
    unlockSound();
    if (!ctx) return;
    for (let i = 0; i < times; i++) {
      const o = ctx.createOscillator(), g = ctx.createGain(), t = ctx.currentTime + i * 0.35;
      o.type = "square"; o.frequency.value = i % 2 ? 660 : 880;
      g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.4, t + 0.02); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.3);
      o.connect(g).connect(ctx.destination); o.start(t); o.stop(t + 0.32);
    }
  } catch {}
}
function speak(text: string) {
  try { const u = new SpeechSynthesisUtterance(text); u.lang = "fr-FR"; speechSynthesis.cancel(); speechSynthesis.speak(u); } catch {}
}

/** Surveille la position : hors des limites attribuées, alerte sonore répétée et collecte bloquée. */
export function useZoneGuard(zones: ZoneShape[]): Guard {
  const limited = limitsOf(zones).length > 0;
  const [state, setState] = useState<Guard>({ limited, status: limited ? "locating" : "free", pos: null, blocked: limited });
  const strikes = useRef(0);
  const zonesRef = useRef(zones);
  zonesRef.current = zones;
  const statusRef = useRef(state.status);

  useEffect(() => {
    const unlock = () => unlockSound();
    addEventListener("pointerdown", unlock, { once: true });
    if (!limited) { statusRef.current = "free"; setState({ limited: false, status: "free", pos: null, blocked: false }); return () => removeEventListener("pointerdown", unlock); }
    if (!navigator.geolocation) { setState({ limited, status: "denied", pos: null, blocked: true }); return; }
    const apply = (status: Guard["status"], pos: Guard["pos"]) => {
      const was = statusRef.current;
      statusRef.current = status;
      setState({ limited: true, status, pos, blocked: status !== "inside" });
      if (status === "outside" && was !== "outside") {
        beep(); speak("Attention. Vous êtes hors de votre limite d'intervention.");
        try { navigator.vibrate?.([300, 150, 300, 150, 300]); } catch {}
        try { if (Notification.permission === "granted") new Notification("Hors limite d'intervention", { body: "La collecte est bloquée tant que vous êtes hors de votre zone." }); } catch {}
      }
    };
    const id = navigator.geolocation.watchPosition((p) => {
      const pos = { lat: p.coords.latitude, lng: p.coords.longitude, accuracy: p.coords.accuracy };
      const r = checkPosition(zonesRef.current, pos.lat, pos.lng, pos.accuracy);
      if (r === "outside") { strikes.current += 1; if (strikes.current >= 2) apply("outside", pos); else setState((s) => ({ ...s, pos })); }
      else if (r === "inside") { strikes.current = 0; apply("inside", pos); }
      else setState((s) => ({ ...s, pos })); // trop imprécis : on garde l'état précédent
    }, (e) => { if (e.code === 1) apply("denied", null); }, { enableHighAccuracy: true, maximumAge: 3000, timeout: 30000 });
    // rappel sonore toutes les 8 s tant que l'enquêteur reste dehors
    const again = setInterval(() => { if (statusRef.current === "outside") beep(2); }, 8000);
    return () => { navigator.geolocation.clearWatch(id); clearInterval(again); removeEventListener("pointerdown", unlock); };
  }, [limited, zones.map((z) => z.id + z.name).join()]);

  return state;
}

/** Bandeau (toutes pages) et écran de blocage (formulaire). */
export function GuardBanner({ guard }: { guard: Guard }) {
  if (!guard.limited || guard.status === "inside") return null;
  const text = guard.status === "outside" ? "Vous êtes hors de votre limite d'intervention. La collecte est bloquée : revenez dans votre zone."
    : guard.status === "denied" ? "La localisation est refusée. Autorisez-la dans votre navigateur pour pouvoir collecter dans votre zone."
    : "Localisation en cours… la collecte s'ouvrira dès que votre position sera confirmée dans votre zone.";
  return <p role="alert" className={`rounded-xl border p-3 text-sm font-semibold ${guard.status === "outside" ? "border-red-300 bg-red-50 text-red-800" : "border-amber-300 bg-amber-50 text-amber-900"}`}>{text}</p>;
}
export function GuardOverlay({ guard, onLeave }: { guard: Guard; onLeave: () => void }) {
  if (!guard.blocked) return null;
  return (
    <div role="alertdialog" aria-label="Collecte bloquée" className="fixed inset-0 z-30 flex items-center justify-center bg-red-950/85 p-6 text-center text-white">
      <div className="max-w-sm space-y-3">
        <p className="text-2xl font-bold">{guard.status === "outside" ? "Hors limite d'intervention" : guard.status === "denied" ? "Localisation refusée" : "Localisation en cours"}</p>
        <p>{guard.status === "outside" ? "Le formulaire est bloqué tant que vous n'êtes pas revenu dans la zone qui vous est attribuée. Vos réponses déjà saisies sont conservées."
          : guard.status === "denied" ? "Autorisez l'accès à la position pour continuer." : "Patientez, nous vérifions que vous êtes bien dans votre zone."}</p>
        <button className="btn-light w-full text-ink!" onClick={onLeave}>Enregistrer et quitter</button>
      </div>
    </div>
  );
}
