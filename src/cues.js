// Mixxx imports Serato saved loops in the second bank of eight pads.
// Keep the original indices in previews and backups. Remap only on export.
export function exportCues(cues, separateLoops = false) {
  const claimed = new Set()
  const reserved = new Set(
    cues
      .filter((c) => c.slot >= 0 && c.slot < 8)
      .map((c) => (separateLoops && c.end ? 'loop' : 'cue') + c.slot),
  )
  const key = (cue, slot) => (separateLoops && cue.end ? 'loop' : 'cue') + slot
  const mapped = cues.slice()
  // Keep the first eight native slots. In a shared bank a hot cue takes
  // precedence over a loop that happens to have the same number.
  const order = cues
    .map((cue, i) => ({ cue, i }))
    .sort(
      (a, b) =>
        Number(a.cue.slot >= 8) - Number(b.cue.slot >= 8) ||
        Number(!!a.cue.end) - Number(!!b.cue.end),
    )
  for (const { cue, i } of order) {
    if (cue.slot < 0) continue
    let slot = cue.end && cue.slot >= 8 && cue.slot < 16 ? cue.slot - 8 : cue.slot
    if (claimed.has(key(cue, slot))) {
      slot = 0
      while (slot < 8 && (claimed.has(key(cue, slot)) || reserved.has(key(cue, slot)))) slot++
      if (slot === 8) slot = -1
    }
    if (slot >= 0) claimed.add(key(cue, slot))
    if (slot !== cue.slot) mapped[i] = { ...cue, slot }
  }
  return mapped
}
