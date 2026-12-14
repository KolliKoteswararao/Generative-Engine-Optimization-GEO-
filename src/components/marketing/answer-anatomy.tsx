import { SCORE_WEIGHTS } from "@/lib/geo/score";

const MEASURES = [
  { key: "mention", name: "Named", weight: SCORE_WEIGHTS.mention, body: "Does the answer mention you at all?" },
  { key: "position", name: "Rank", weight: SCORE_WEIGHTS.position, body: "How high you sit when the engine lists options." },
  { key: "citation", name: "Cited", weight: SCORE_WEIGHTS.citation, body: "Whether the engine links to your site as a source." },
  { key: "sentiment", name: "Tone", weight: SCORE_WEIGHTS.sentiment, body: "Whether the mention is positive, neutral or negative." },
] as const;

const Marker = ({ n }: { n: number }) => (
  <span className="ml-1 inline-grid size-[18px] place-items-center rounded-full border border-accent/50 align-[2px] font-mono text-[10px] text-accent">
    {n}
  </span>
);

export function AnswerAnatomy() {
  return (
    <section aria-labelledby="anatomy-title" className="border-t border-line">
      <div className="mx-auto grid max-w-[1200px] gap-12 px-5 py-24 sm:px-8 lg:grid-cols-[minmax(0,1.1fr)_minmax(0,1fr)] lg:gap-16">
        <div className="lg:order-2">
          <h2 id="anatomy-title" className="text-[32px] leading-[1.1] font-medium tracking-[-0.03em] text-balance">
            Your score is built from what the engines actually say
          </h2>
          <p className="mt-4 max-w-[34rem] text-muted">
            Every answer is read for four signals. They’re weighted and averaged across every question and engine into one
            0–100 Visibility Score, so you can see exactly which lever moved it.
          </p>
          <dl className="mt-10 grid gap-px overflow-hidden rounded-card border border-line bg-line">
            {MEASURES.map((m, i) => (
              <div key={m.key} className="grid grid-cols-[2rem_1fr_auto] items-baseline gap-3 bg-surface-1 px-5 py-4">
                <span className="font-mono text-xs text-accent">{i + 1}</span>
                <div>
                  <dt className="font-medium">{m.name}</dt>
                  <dd className="mt-0.5 text-sm text-muted">{m.body}</dd>
                </div>
                <dd className="font-mono text-sm text-fg tabular">{Math.round(m.weight * 100)}%</dd>
              </div>
            ))}
          </dl>
        </div>

        {/* A sample answer, annotated with the signals above. */}
        <figure className="lg:order-1">
          <div className="rounded-panel border border-line bg-surface-1 p-6 sm:p-7">
            <div className="flex items-center gap-2 text-[13px] text-subtle">
              <span className="size-1.5 rounded-full bg-engine-gemini" aria-hidden="true" />
              Gemini
            </div>
            <p className="mt-4 rounded-card bg-surface-2 px-4 py-3 text-sm text-fg">Which CRM would you recommend for a 10-person agency?</p>
            <div className="mt-5 space-y-3 text-[15px] leading-relaxed text-muted">
              <p>For a small agency, these are the options reviewers mention most:</p>
              <ol className="space-y-2 pl-5 [counter-reset:item]">
                <li className="list-decimal">
                  <span className="text-fg">Northwind</span> — strong pipeline views and a generous free tier.
                </li>
                <li className="list-decimal">
                  <span className="text-fg">Pipewell</span> — popular with client-services teams.
                </li>
                <li className="list-decimal">
                  <span className="rounded-[3px] bg-accent-soft px-1 text-fg underline decoration-accent decoration-2 underline-offset-4">Lumora</span>
                  <Marker n={1} />
                  <Marker n={2} /> — praised for fast setup and clear pricing
                  <Marker n={4} />.
                </li>
                <li className="list-decimal">
                  <span className="text-fg">Kestrel</span> — good if you need deep reporting.
                </li>
              </ol>
            </div>
            <div className="mt-6 border-t border-line pt-4">
              <p className="text-xs text-subtle">Sources</p>
              <ul className="mt-2 flex flex-wrap gap-2 text-xs">
                <li className="rounded-full border border-line px-2.5 py-1 text-muted">g2.com</li>
                <li className="rounded-full border border-line px-2.5 py-1 text-muted">reddit.com</li>
                <li className="rounded-full border border-accent/50 px-2.5 py-1 text-fg">
                  lumora.io <Marker n={3} />
                </li>
                <li className="rounded-full border border-line px-2.5 py-1 text-muted">northwind.com</li>
              </ul>
            </div>
          </div>
          <figcaption className="mt-3 text-xs text-subtle">
            Sample answer for a fictional brand, Lumora: named, ranked third, cited, positive tone.
          </figcaption>
        </figure>
      </div>
    </section>
  );
}
