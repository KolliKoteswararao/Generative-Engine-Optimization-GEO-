import { ExternalLink } from "lucide-react";
import type { Brand, StoredResult } from "@/lib/data/types";
import { SOURCE_LABEL } from "@/lib/geo/classify-source";
import { cn } from "@/lib/utils";

/** Escape a string for use inside a RegExp. */
const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** Renders an engine's answer with the brand highlighted, then its sources. */
export function AnswerView({ result, brand }: { result: StoredResult; brand: Brand }) {
  const names = [brand.name, ...brand.aliases].filter(Boolean).sort((a, b) => b.length - a.length);
  const re = new RegExp(`(${names.map(esc).join("|")})`, "gi");

  return (
    <div className="grid gap-6">
      <dl className="grid grid-cols-3 gap-px overflow-hidden rounded-card border border-line bg-line text-[13px]">
        <div className="bg-surface-2 px-3 py-2.5">
          <dt className="text-subtle">Rank</dt>
          <dd className="mt-0.5 font-mono text-fg tabular">{result.brandPosition ? `#${result.brandPosition}` : result.brandMentioned ? "Unranked" : "Not named"}</dd>
        </div>
        <div className="bg-surface-2 px-3 py-2.5">
          <dt className="text-subtle">Your site cited</dt>
          <dd className="mt-0.5 text-fg">{result.brandCited ? "Yes" : "No"}</dd>
        </div>
        <div className="bg-surface-2 px-3 py-2.5">
          <dt className="text-subtle">Answer score</dt>
          <dd className="mt-0.5 font-mono text-fg tabular">{Math.round(result.resultScore * 100)}</dd>
        </div>
      </dl>

      <div>
        <h3 className="text-[13px] text-subtle">Answer</h3>
        <div className="mt-2 rounded-card border border-line bg-surface-2/50 p-4 text-sm leading-relaxed whitespace-pre-wrap text-muted">
          {result.answerText.split("\n").map((line, i) => (
            <p key={i} className={cn(line.trim() === "" && "h-3")}>
              {line
                .replace(/\*\*/g, "")
                .split(re)
                .map((part, j) =>
                  names.some((n) => n.toLowerCase() === part.toLowerCase()) ? (
                    <mark key={j} className="rounded-[3px] bg-accent-soft px-0.5 text-fg underline decoration-accent decoration-2 underline-offset-4">
                      {part}
                    </mark>
                  ) : (
                    <span key={j}>{part}</span>
                  ),
                )}
            </p>
          ))}
        </div>
        <p className="mt-2 text-xs text-subtle">Model: {result.model}</p>
      </div>

      <div>
        <h3 className="text-[13px] text-subtle">Sources cited ({result.citations.length})</h3>
        <ul className="mt-2 divide-y divide-line rounded-card border border-line">
          {result.citations.map((c) => (
            <li key={c.url} className="flex items-center gap-3 px-3 py-2.5 text-[13px]">
              <span className="min-w-0 flex-1">
                <a href={c.url} target="_blank" rel="noreferrer noopener" className="inline-flex items-center gap-1 text-fg hover:underline">
                  {c.domain}
                  <ExternalLink className="size-3 text-subtle" aria-hidden="true" />
                  <span className="sr-only">(opens in a new tab)</span>
                </a>
                <span className="block truncate text-xs text-subtle">{c.title}</span>
              </span>
              <span className="shrink-0 text-xs text-subtle">{SOURCE_LABEL[c.sourceType]}</span>
              <span
                className={cn(
                  "shrink-0 rounded-full border px-2 py-0.5 text-[11px]",
                  c.mentionsBrand ? "border-positive/40 text-positive" : "border-line text-subtle",
                )}
              >
                {c.mentionsBrand ? "Mentions you" : "Doesn’t mention you"}
              </span>
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}
