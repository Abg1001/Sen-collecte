/** Représentation commune à tous les formats : titres, lignes et tableaux. */
export type Block =
  | { kind: "title"; text: string }
  | { kind: "heading"; text: string }
  | { kind: "line"; text: string; list?: boolean }
  | { kind: "table"; rows: string[][] };
