/** 見た目の1文字（書記素）単位で数える。絵文字も1文字 */
const seg = typeof Intl !== 'undefined' && 'Segmenter' in Intl ? new Intl.Segmenter('ja', { granularity: 'grapheme' }) : null;

export function graphemes(s: string): string[] {
  if (seg) return Array.from(seg.segment(s), (x) => x.segment);
  return Array.from(s);
}

export function countChars(s: string): number {
  return graphemes(s).length;
}

export function truncateChars(s: string, max: number): string {
  const g = graphemes(s);
  return g.length <= max ? s : g.slice(0, max).join('');
}
