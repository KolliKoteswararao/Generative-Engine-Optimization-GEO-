const STEPS = [
  {
    title: "Track the questions buyers ask",
    body: "Start from your category and we suggest the prompts people type into ChatGPT and Gemini. Keep the ones that matter, add your own.",
  },
  {
    title: "See who the engines recommend",
    body: "Every week we ask ChatGPT and Gemini, record who gets named and in what order, and flag the competitor who took your spot.",
  },
  {
    title: "Ship fixes and watch the score move",
    body: "Copy the schema, publish answers to the questions you missed, pitch the sites the engines cite. Mark each fix done and the next scan shows the effect.",
  },
];

export function HowItWorks() {
  return (
    <section id="how-it-works" aria-labelledby="how-title" className="scroll-mt-16 border-t border-line">
      <div className="mx-auto max-w-[1200px] px-5 py-24 sm:px-8">
        <h2 id="how-title" className="max-w-[30rem] text-[32px] leading-[1.1] font-medium tracking-[-0.03em] text-balance">
          A weekly loop, not a one-off audit
        </h2>
        <ol className="mt-12 grid gap-10 md:grid-cols-3 md:gap-8">
          {STEPS.map((step, i) => (
            <li key={step.title} className="border-t border-line-strong pt-5">
              <span className="font-mono text-sm text-accent tabular">{i + 1}</span>
              <h3 className="mt-3 text-lg font-medium tracking-[-0.01em]">{step.title}</h3>
              <p className="mt-2 max-w-[22rem] text-sm leading-relaxed text-muted">{step.body}</p>
            </li>
          ))}
        </ol>
      </div>
    </section>
  );
}
