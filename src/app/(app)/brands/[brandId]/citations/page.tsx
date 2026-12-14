import { CitationTable } from "@/components/dashboard/citation-table";
import { Panel, PanelHeader } from "@/components/dashboard/primitives";
import { getCitationReport, getFixes } from "@/lib/data/repo";

export default async function CitationsPage({ params }: PageProps<"/brands/[brandId]/citations">) {
  const { brandId } = await params;
  const [report, fixes] = await Promise.all([getCitationReport(brandId), getFixes(brandId)]);
  if (!report) return null; // no completed scan yet: the layout shows scan progress

  const targetDomains = fixes.flatMap((f) => (f.payload.kind === "target" ? [f.payload.target.domain] : []));
  const stats = [
    { label: "Sources the engines cited", value: report.domainsCited, note: "Last 4 weekly scans" },
    { label: "Sources that mention you", value: report.domainsMentioningYou, note: `${report.domainsCited - report.domainsMentioningYou} don’t` },
    { label: `Times ${report.brand.domain} was cited`, value: report.ownedCitations, note: `Across ${report.totalAnswers} answers` },
  ];

  return (
    <div className="grid gap-3">
      <div className="grid gap-3 sm:grid-cols-3">
        {stats.map((s) => (
          <Panel key={s.label} className="p-5">
            <p className="text-[13px] text-muted">{s.label}</p>
            <p className="mt-2 font-mono text-[32px] leading-none font-medium tracking-[-0.04em] tabular">{s.value}</p>
            <p className="mt-2 text-xs text-subtle">{s.note}</p>
          </Panel>
        ))}
      </div>

      <Panel aria-labelledby="gaps-title" className="pb-1">
        <PanelHeader
          id="gaps-title"
          title="Citation gaps"
          description="Pages the engines rely on that don’t mention you yet. Getting onto the most-cited ones moves your score fastest."
        />
        <div className="mt-4">
          <CitationTable gaps={report.gaps} competitors={report.competitors} totalAnswers={report.totalAnswers} brandId={brandId} targetDomains={targetDomains} />
        </div>
      </Panel>
    </div>
  );
}
