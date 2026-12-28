import type { ReactNode } from "react";
import type { Id } from "../projects/types";
import { LoaderCircle } from "lucide-react";
import "../projects/projects.css";
import "./workbench.css";
export type Kind = Id | "assistant";
export const kinds: Record<Kind, string> = {
  assistant: "Custom assistant",
  support: "Support desk",
  invoice: "Invoice extraction",
  devops: "GitHub build analysis",
};
export type Template = {
  source: string;
  values: Record<string, string | number>;
};
export type Definition = import("../projects/Profiles").Profile & {
  name: string;
  prompt: string;
  template?: Template;
  project: Kind;
  fields: string[];
  documents: number[];
  tools: string[];
  judge: boolean;
  note: string;
};
export type Revision = Definition & {
  agent: number;
  version: number;
  id: number;
  created: string;
};
export type Agent = {
  id: number;
  name: string;
  project: Kind;
  head: number;
  published: number | null;
  versions: Revision[];
};
export type Registry = {
  agents: Agent[];
  models: string[];
  tools: Record<string, string>;
  prompts: Record<Kind, string>;
};
export type Source = {
  id: number;
  title: string;
  chunks: number;
  length: number;
  created: string;
  archived: boolean;
};
export type Knowledge = { documents: Source[] };
export function Frame({
  category,
  title,
  description,
  tools,
  error,
  busy,
  children,
}: {
  category: string;
  title: string;
  description?: ReactNode;
  tools?: ReactNode;
  error?: string;
  busy?: boolean;
  children: ReactNode;
}) {
  return (
    <div className="workspace-page wb">
      <div className="wb-main">
        <header className="wb-title">
          <div>
            <small>{category}</small>
            <h2>{title}</h2>
            {description && <p>{description}</p>}
          </div>
          <div className="wb-row">
            {busy && <LoaderCircle className="spin" />}
            {tools}
          </div>
        </header>
        {error && <div role="alert">{error}</div>}
        {children}
      </div>
    </div>
  );
}
export function Tabs<T extends string>({
  tabs,
  value,
  onChange,
}: {
  tabs: readonly T[];
  value: T;
  onChange: (v: T) => void;
}) {
  return (
    <nav className="wb-tabs">
      {tabs.map((v) => (
        <button key={v} aria-pressed={v === value} onClick={() => onChange(v)}>
          {v}
        </button>
      ))}
    </nav>
  );
}
export function saveFile(name: string, value: unknown) {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(
    new Blob([JSON.stringify(value, null, 2)], { type: "application/json" }),
  );
  a.download = name + ".json";
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}
