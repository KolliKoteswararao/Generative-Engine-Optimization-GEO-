import Link from "next/link";
import { Bento, BentoItem } from "@/components/dashboard/bento";
import { Delta, EngineLabel, Panel, PanelHeader, Sparkline } from "@/components/dashboard/primitives";
import { ScoreCard } from "@/components/dashboard/score-card";
import { StreakCard } from "@/components/dashboard/streak-card";
import { ThreatList } from "@/components/dashboard/threat-list";
import { TrendChart } from "@/components/dashboard/trend-chart";
import { getFixStatuses, getPulse } from "@/lib/data/repo";
import { ENGINE_LABEL } from "@/lib/geo/types";

const ENGINE_STROKE = {
  openai: "var(--color-engine-openai)",
  perplexity: "var(--color-engine-perplexity)",
  gemini: "var(--color-engine-gemini)",
  claude: "var(--color-engine-claude)",
} as const;

export default async function PulsePage({ params }: PageProps<"/brands/[brandId]">) {
  const { brandId } = await params;
  const [data, savedStatuses] = await Promise.all([getPulse(brandId), getFixStatuses(brandId)]);
  if (!data) return null; // no completed scan yet: the layout shows scan progress

  const { brand, latestRun, previousRun, history, topCompetitor, engines, threats, streakWeeks, fixes, prompts } = data;

  return (
    <Bento>
      <BentoItem className="lg:col-span-4">
        <ScoreCard brandId={brand.id} latestRun={latestRun} previousRun={previousRun} fixes={fixes} savedStatuses={savedStatuses} />
      </BentoItem>

      <BentoItem className="lg:col-span-8">
        <Panel className="h-full pb-3" aria-labelledby="trend-title">
          <PanelHeader
            id="trend-title"
            title="Score over 8 weeks"
            description={topCompetitor ? `${brand.name} against ${topCompetitor.name}, this week's top competitor.` : undefined}
          />
          <div className="mt-3">
            <TrendChart data={history} brandName={brand.name} competitorName={topCompetitor?.name ?? null} />
          </div>
        </Panel>
      </BentoItem>

      {/* Small multiples: one engine per card, never four series on one plot. */}
      {engines.map((e) => (
        <BentoItem key={e.engine} className="sm:col-span-6 lg:col-span-3">
          <Panel className="p-5">
            <div className="flex items-center justify-between text-[13px] text-muted">
              <EngineLabel engine={e.engine} />
              {e.scanned && <Delta value={e.delta} />}
            </div>
            {e.scanned ? (
              <div className="mt-3 flex items-end justify-between gap-3">
                <p className="font-mono text-[32px] leading-none font-medium tracking-[-0.04em] tabular">{e.score}</p>
                <Sparkline values={e.series} stroke={ENGINE_STROKE[e.engine]} label={`${ENGINE_LABEL[e.engine]} score over 8 weeks: ${e.series.join(", ")}`} />
              </div>
            ) : (
              <p className="mt-3 text-sm text-subtle">
                Not scanned on your plan.{" "}
                <Link href="/settings/billing" className="text-muted underline decoration-line-strong underline-offset-4 hover:text-fg">
                  Add {ENGINE_LABEL[e.engine]}
                </Link>
              </p>
            )}
          </Panel>
        </BentoItem>
      ))}

      <BentoItem className="lg:col-span-7">
        <Panel className="h-full" aria-labelledby="threats-title">
          <PanelHeader
            id="threats-title"
            title="Competitor threats"
            description="Answers you held last week that a competitor now ranks above you in."
            action={
              <Link href={`/brands/${brand.id}/competitors`} className="shrink-0 text-[13px] text-muted hover:text-fg">
                All competitors
              </Link>
            }
          />
          <div className="mt-3 border-t border-line">
            <ThreatList threats={threats} prompts={prompts} brandName={brand.name} />
          </div>
        </Panel>
      </BentoItem>

      <BentoItem className="lg:col-span-5">
        <StreakCard brandId={brand.id} history={history} streakWeeks={streakWeeks} fixes={fixes} savedStatuses={savedStatuses} />
      </BentoItem>
    </Bento>
  );
}
