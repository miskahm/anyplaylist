// Serato BeatGrid v1.0 stores an integer beat count between anchors and a
// floating-point tempo on the last one. Times are seconds, not samples.
export function readBeatGrid(bytes) {
  if (!bytes || bytes.length < 7 || bytes[0] !== 1 || bytes[1] !== 0) return []
  const data = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
  const count = data.getUint32(2)
  if (count > 100000 || bytes.length !== 7 + count * 8) return []
  const grid = []
  let beat = 1
  for (let i = 0; i < count; i++) {
    const pos = 6 + i * 8
    const start = data.getFloat32(pos)
    const last = i === count - 1
    const beats = last ? 0 : data.getUint32(pos + 4)
    const bpm = last ? data.getFloat32(pos + 4) : (60 * beats) / (data.getFloat32(pos + 8) - start)
    if (!Number.isFinite(start) || !Number.isFinite(bpm) || bpm <= 0) return []
    grid.push({ start, bpm, beat, meter: '4/4' })
    beat = ((beat - 1 + beats) % 4) + 1
  }
  return grid
}

// Only add representable grids. Never move an anchor to force a whole beat.
export function writeBeatGrid(grid) {
  if (!grid?.length || grid.length > 100000) return
  const bytes = new Uint8Array(7 + 8 * grid.length)
  const data = new DataView(bytes.buffer)
  bytes[0] = 1
  data.setUint32(2, grid.length)
  let beat = 1
  for (const [i, point] of grid.entries()) {
    if (
      !Number.isFinite(Math.fround(point.start)) ||
      !(point.bpm > 0) ||
      !Number.isFinite(Math.fround(point.bpm)) ||
      (point.meter && point.meter !== '4/4') ||
      (point.beat && point.beat !== beat)
    )
      return
    const pos = 6 + 8 * i
    data.setFloat32(pos, point.start)
    if (i === grid.length - 1) {
      data.setFloat32(pos + 4, point.bpm)
    } else {
      const next = grid[i + 1].start
      if (Math.fround(next) <= Math.fround(point.start)) return
      const exact = ((next - point.start) * point.bpm) / 60
      const beats = Math.round(exact)
      // Tolerate rounding of decimal timestamps in XML.
      if (beats <= 0 || beats > 0xffffffff || Math.abs(exact - beats) > 0.01) return
      data.setUint32(pos + 4, beats)
      beat = ((beat - 1 + beats) % 4) + 1
    }
  }
  return bytes
}
