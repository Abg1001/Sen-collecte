import { Briefcase, ClipboardList, FileSearch, HeartPulse, MapPinned, Search, ShoppingBasket, Smile, type LucideIcon } from "lucide-react";

export const KIND_ICON: Record<string, LucideIcon> = {
  collecte: ClipboardList, etude_marche: ShoppingBasket, recensement: MapPinned, satisfaction: Smile, suivi_evaluation: FileSearch, sante: HeartPulse, autre: Briefcase,
};
export const KindIcon = ({ kind, size = 22 }: { kind: string; size?: number }) => { const I = KIND_ICON[kind] ?? Search; return <I size={size} />; };

const STATUS: Record<string, [string, string]> = {
  active: ["Actif", "bg-brand-100 text-brand-800"], suspended: ["Suspendu", "bg-red-100 text-red-700"], archived: ["Archivé", "bg-gray-200 text-gray-600"],
};
const COMPLIANCE: Record<string, [string, string]> = {
  pending: ["À examiner", "bg-amber-100 text-amber-800"], reviewing: ["En examen", "bg-blue-100 text-blue-800"],
  compliant: ["Conforme", "bg-brand-100 text-brand-800"], non_compliant: ["Non conforme", "bg-red-100 text-red-700"],
};
export const ProjectStatus = ({ value }: { value: string }) => { const [l, t] = STATUS[value] ?? [value, "bg-gray-100"]; return <span className={`badge ${t}`}>{l}</span>; };
export const Compliance = ({ value }: { value: string }) => { const [l, t] = COMPLIANCE[value] ?? [value, "bg-gray-100"]; return <span className={`badge ${t}`}>{l}</span>; };
export const SensitiveBadge = ({ personal, sensitive }: { personal: boolean; sensitive: boolean }) =>
  sensitive ? <span className="badge bg-red-50 text-red-700 ring-red-200">Données sensibles</span>
    : personal ? <span className="badge bg-amber-50 text-amber-800 ring-amber-200">Données personnelles</span>
    : <span className="badge bg-gray-100 text-gray-600">Sans donnée personnelle</span>;
