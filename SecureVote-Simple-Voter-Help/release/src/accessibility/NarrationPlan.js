// Offsets describe real narration text. No synthetic speech timers or automatic clicks.
export function makeNarrationPlan(entries) {
  let text = '';
  const ranges = entries.map(([id, item]) => {
    if (text) text += ' ';
    const start = text.length;
    text += String(item.prompt || item.text || '').trim();
    if (!/[.!?।۔]$/.test(text)) text += '.';
    return { id, start, end: text.length };
  });
  return { text, ranges };
}
export function activeNarrationTarget(progress, text, ranges) {
  if (progress?.status !== 'speaking' || progress.text !== text || !Number.isInteger(progress.start)) return null;
  return ranges.find(part => progress.start >= part.start && progress.start < part.end)?.id || null;
}
