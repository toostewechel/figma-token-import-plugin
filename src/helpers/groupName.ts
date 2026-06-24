// Map a flat token key (e.g. "color-fg-muted") to its grouped Figma variable
// name (e.g. "color/fg/muted"). Role-based, 2 levels: color / <role> / <leaf>,
// where the leaf keeps its remaining dashes so multi-word leaves don't
// over-nest. Reversible: normalizeName(groupedFigmaName(x)) === x for every
// non-bare name, which is why the importer's matching needs no change.
export function groupedFigmaName(tokenName: string): string {
  const segs = tokenName.split("-");
  if (segs.length <= 2) return segs.join("/");
  return `${segs[0]}/${segs[1]}/${segs.slice(2).join("-")}`;
}
