import { Panel, PanelHeader } from "@/components/dashboard/primitives";
import { PromptMatrix } from "@/components/dashboard/prompt-matrix";
import { getPromptMatrix } from "@/lib/data/repo";
import { shortDate } from "@/lib/format";

export default async function PromptsPage({ params }: PageProps<"/brands/[brandId]/prompts">) {
  const { brandId } = await params;
  const data = await getPromptMatrix(brandId);
  if (!data) return null; // no completed scan yet: the layout shows scan progress

  const named = data.rows.reduce((a, r) => a + Object.values(r.cells).filter((c) => c?.brandMentioned).length, 0);
  const total = data.rows.length * 4;

  return (
    <Panel aria-labelledby="prompts-title">
      <PanelHeader
        id="prompts-title"
        title={`${data.rows.length} tracked prompts`}
        description={`Scan of ${shortDate(data.runAt)}. You were named in ${named} of ${total} answers. Select any cell to read the full answer.`}
      />
      <div className="mt-4 border-t border-line">
        <PromptMatrix rows={data.rows} brand={data.brand} />
      </div>
    </Panel>
  );
}
