"use client";
import { useState } from "react";
import { ApiButton } from "./client";

export function RenameForm({ id, name, base = "/api/v1/communes" }: { id: string; name: string; base?: string }) {
  const [value, setValue] = useState(name);
  return (
    <div className="mt-2 flex flex-wrap items-start gap-2">
      <input className="input max-w-xs" value={value} onChange={(e) => setValue(e.target.value)} aria-label="Nouveau nom" />
      <ApiButton url={`${base}/${id}`} data={{ name: value }} label="Renommer" />
    </div>
  );
}
