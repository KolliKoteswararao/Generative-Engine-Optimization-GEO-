"use client";

import { useActionState, useState } from "react";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/field";
import { cn } from "@/lib/utils";
import { createBrand, type OnboardingState } from "./actions";

interface OnboardingFormProps {
  scanId?: string;
  defaults: { name: string; website: string; keyword: string; competitors: string; prompts: string };
  limits: { prompts: number; competitors: number };
}

const count = (s: string) => s.split(/\r?\n/).filter((l) => l.trim()).length;

export function OnboardingForm({ scanId, defaults, limits }: OnboardingFormProps) {
  const [state, action, pending] = useActionState<OnboardingState, FormData>(createBrand, { status: "idle" });
  const [prompts, setPrompts] = useState(defaults.prompts);
  const [competitors, setCompetitors] = useState(defaults.competitors);
  const error = state.status === "error" ? state : null;
  const errorFor = (f: NonNullable<typeof error>["field"]) => (error && error.field === f ? error.message : undefined);

  return (
    <form action={action} className="grid gap-6">
      {scanId && <input type="hidden" name="scanId" value={scanId} />}
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Brand name" name="name" defaultValue={defaults.name} autoComplete="organization" required error={errorFor("name")} />
        <Field label="Website" name="website" defaultValue={defaults.website} placeholder="acme.com" inputMode="url" required error={errorFor("website")} />
      </div>
      <Field
        label="What you sell"
        name="keyword"
        defaultValue={defaults.keyword}
        placeholder="CRM software, dental clinic in Pune"
        hint="Written the way a buyer would describe it to an AI assistant."
        required
        error={errorFor("keyword")}
      />
      <ListField
        label="Questions to track"
        name="prompts"
        value={prompts}
        onChange={setPrompts}
        limit={limits.prompts}
        hint="One per line. We ask every engine each of these on every scan."
        rows={5}
        error={errorFor("prompts")}
      />
      <ListField
        label="Competitors"
        name="competitors"
        value={competitors}
        onChange={setCompetitors}
        limit={limits.competitors}
        hint="One per line, as “Name, website”. The website is optional."
        rows={4}
        error={errorFor("competitors")}
      />
      {error && !error.field && (
        <p role="alert" className="rounded-control border border-danger/30 bg-danger/5 px-3 py-2.5 text-sm">
          {error.message}
        </p>
      )}
      <div className="flex flex-wrap items-center gap-3">
        <Button type="submit" size="lg" disabled={pending}>
          {pending ? "Saving and starting the scan…" : "Start tracking"}
        </Button>
        <p className="text-[13px] text-subtle">Your first scan starts right away.</p>
      </div>
    </form>
  );
}

function ListField(props: { label: string; name: string; value: string; onChange: (v: string) => void; limit: number; hint: string; rows: number; error?: string }) {
  const n = count(props.value);
  const over = n > props.limit;
  const id = `field-${props.name}`;
  return (
    <div className="grid gap-1.5">
      <div className="flex items-baseline justify-between gap-3">
        <label htmlFor={id} className="text-[13px] font-medium text-muted">
          {props.label}
        </label>
        <span className={cn("font-mono text-xs tabular", over ? "text-danger" : "text-subtle")} aria-live="polite">
          {n}/{props.limit}
        </span>
      </div>
      <textarea
        id={id}
        name={props.name}
        rows={props.rows}
        value={props.value}
        onChange={(e) => props.onChange(e.target.value)}
        aria-invalid={props.error || over ? true : undefined}
        aria-describedby={`${id}-hint`}
        className={cn(
          "w-full resize-y rounded-control border border-line bg-surface-2 px-3 py-2.5 text-sm leading-6 text-fg placeholder:text-subtle",
          "transition-[border-color,background-color] duration-100 hover:border-line-strong",
          "focus-visible:border-accent/60 focus-visible:bg-surface-1 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/25",
          (props.error || over) && "border-danger/60",
        )}
      />
      <p id={`${id}-hint`} className={cn("text-xs", props.error || over ? "text-danger" : "text-subtle")}>
        {props.error ?? (over ? `Your plan tracks up to ${props.limit}. Remove ${n - props.limit} or upgrade.` : props.hint)}
      </p>
    </div>
  );
}
