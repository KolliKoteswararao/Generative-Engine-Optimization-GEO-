import { Delta, Panel, PanelHeader, Sparkline } from "@/components/dashboard/primitives";
import { ThreatList } from "@/components/dashboard/threat-list";
import { getCompetitorReport, getPromptMatrix } from "@/lib/data/repo";
import { cn } from "@/lib/utils";

export default async function CompetitorsPage({ params }: PageProps<"/brands/[brandId]/competitors">) {
  const { brandId } = await params;
  const [report, matrix] = await Promise.all([getCompetitorReport(brandId), getPromptMatrix(brandId)]);
  if (!report || !matrix) return null; // no completed scan yet: the layout shows scan progress

  const { rows, totalAnswers, threats, brand } = report;
  const totalMentions = rows.reduce((a, r) => a + r.mentions, 0) || 1;
  const maxShare = Math.max(...rows.map((r) => r.mentions / totalMentions));

  return (
    <div className="grid gap-3">
      <Panel aria-labelledby="sov-title" className="pb-5">
        <PanelHeader id="sov-title" title="Share of voice" description={`Share of all brand mentions across ${totalAnswers} answers in the latest scan.`} />
        {/* Ranked bars with emphasis: amber is you, grey is everyone else. Values are direct-labelled. */}
        <ol className="mt-5 grid gap-2.5 px-5">
          {[...rows]
            .sort((a, b) => b.mentions - a.mentions)
            .map((r) => {
              const share = r.mentions / totalMentions;
              return (
                <li key={r.id} className="group grid grid-cols-[minmax(0,9rem)_1fr_3.5rem] items-center gap-3 text-[13px]">
                  <span className={cn("truncate", r.isBrand ? "font-medium text-fg" : "text-muted")}>{r.name}</span>
                  <span className="relative h-2.5" title={`${r.name}: ${r.mentions} mentions, ${Math.round(share * 100)}% share`}>
                    <span
                      className={cn("absolute inset-y-0 left-0 rounded-r-[4px] transition-opacity group-hover:opacity-80", r.isBrand ? "bg-accent" : "bg-muted/50")}
                      style={{ width: `${(share / maxShare) * 100}%` }}
                    />
                  </span>
                  <span className="text-right font-mono text-fg tabular">{Math.round(share * 100)}%</span>
                </li>
              );
            })}
        </ol>
      </Panel>

      <Panel aria-labelledby="comp-table-title">
        <PanelHeader id="comp-table-title" title="Head to head" description="Visibility score uses the same formula for everyone, so the numbers compare directly." />
        <div className="mt-4 relative overflow-x-auto border-t border-line">
          <table className="w-full min-w-[760px] border-separate border-spacing-0 text-[13px]">
            <thead>
              <tr className="text-left text-subtle">
                <th scope="col" className="border-b border-line px-5 py-3 font-normal">Brand</th>
                <th scope="col" className="border-b border-line px-3 py-3 text-right font-normal">Score</th>
                <th scope="col" className="border-b border-line px-3 py-3 text-right font-normal">Change</th>
                <th scope="col" className="border-b border-line px-3 py-3 text-right font-normal">Mentions</th>
                <th scope="col" className="border-b border-line px-3 py-3 text-right font-normal">Average rank</th>
                <th scope="col" className="border-b border-line px-3 py-3 text-right font-normal">Ranks above you</th>
                <th scope="col" className="border-b border-line px-5 py-3 text-right font-normal">8 weeks</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.id} className={cn(r.isBrand && "bg-accent-soft")}>
                  <th scope="row" className="border-b border-line px-5 py-3 text-left font-normal">
                    <span className={cn("block", r.isBrand ? "font-medium text-fg" : "text-fg")}>
                      {r.name}
                      {r.isBrand && <span className="ml-2 text-xs font-normal text-accent">You</span>}
                    </span>
                    <span className="block text-xs text-subtle">{r.domain}</span>
                  </th>
                  <td className="border-b border-line px-3 py-3 text-right font-mono text-fg tabular">{r.score}</td>
                  <td className="border-b border-line px-3 py-3 text-right">
                    <Delta value={r.delta} />
                  </td>
                  <td className="border-b border-line px-3 py-3 text-right font-mono text-muted tabular">{r.mentions}</td>
                  <td className="border-b border-line px-3 py-3 text-right font-mono text-muted tabular">{r.avgPosition ? r.avgPosition.toFixed(1) : "—"}</td>
                  <td className="border-b border-line px-3 py-3 text-right font-mono tabular">
                    {r.isBrand ? <span className="text-subtle">—</span> : <span className={r.beatsYou > totalAnswers / 3 ? "text-danger" : "text-muted"}>{r.beatsYou}/{totalAnswers}</span>}
                  </td>
                  <td className="border-b border-line px-5 py-2">
                    <Sparkline
                      values={r.series}
                      width={96}
                      height={24}
                      className="ml-auto"
                      stroke={r.isBrand ? "var(--color-accent)" : "var(--color-muted)"}
                      label={`${r.name} score over 8 weeks: ${r.series.join(", ")}`}
                    />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Panel>

      <Panel aria-labelledby="threats-title">
        <PanelHeader id="threats-title" title="Answers you lost this week" description="Each lost answer is credited to the competitor that took your place." />
        <div className="mt-3 border-t border-line">
          <ThreatList threats={threats} prompts={matrix.rows.map((r) => r.prompt)} brandName={brand.name} limit={10} />
        </div>
      </Panel>
    </div>
  );
}
