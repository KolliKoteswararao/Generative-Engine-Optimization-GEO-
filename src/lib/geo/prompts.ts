/**
 * Starter prompts for the free scan: the kinds of questions a buyer types into
 * an AI assistant when choosing in this category.
 */
export function buildStarterPrompts(keyword: string): string[] {
  // Phrased to read naturally for products ("CRM software") and local services ("dental clinic in Pune").
  const kw = keyword.trim().replace(/\s+/g, " ");
  return [
    `What is the best ${kw}?`,
    `Which ${kw} do people recommend most, and why?`,
    `I'm comparing options for ${kw}. Which ones should I shortlist?`,
  ];
}
