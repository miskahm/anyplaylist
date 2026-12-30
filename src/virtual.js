import { convert, slash } from './formats.js'

// Merge into an in-memory copy. Existing annotations win when a cue slot is occupied.
export async function mergeVirtual(file, tracks) {
  if (file.size > 256 * 1024 * 1024) throw Error('Choose a VirtualDJ database smaller than 256 MB.')
  const text = await file.text()
  if (/<!DOCTYPE|<!ENTITY/i.test(text)) throw Error('Unsupported document declarations.')
  const dom = new DOMParser()
  const doc = dom.parseFromString(text, 'application/xml')
  const root = doc.documentElement
  if (root.tagName !== 'VirtualDJ_Database' || doc.getElementsByTagName('parsererror').length)
    throw Error('Choose a valid VirtualDJ database.xml.')
  const source = dom.parseFromString(convert('vdj', '', tracks), 'application/xml')
  const key = (n) => {
    const path = slash(n.getAttribute('FilePath') || '')
    return /^[a-z]:\//i.test(path) ? path.toLowerCase() : path
  }
  const list = (n, k) => Array.from(n.getElementsByTagName(k))
  const index = new Map(list(root, 'Song').map((s) => [key(s), s]))
  let added = 0,
    matched = 0,
    conflicts = 0
  const slot = (n) => {
    const type = (n.getAttribute('Type') || 'cue').toLowerCase()
    return type + ':' + (n.getAttribute('Num') || n.getAttribute('Pos'))
  }
  for (const song of list(source, 'Song')) {
    const dest = index.get(key(song))
    if (!dest) {
      root.appendChild(doc.importNode(song, true))
      added++
      continue
    }
    matched++
    for (const tag of ['Tags', 'Infos', 'Scan']) {
      const src = list(song, tag)[0],
        existing = list(dest, tag)[0]
      if (!src) continue
      if (!existing) {
        dest.appendChild(doc.importNode(src, true))
        continue
      }
      for (const a of Array.from(src.attributes))
        if (!existing.hasAttribute(a.name)) existing.setAttribute(a.name, a.value)
    }
    const occupied = new Set(list(dest, 'Poi').map(slot))
    for (const poi of list(song, 'Poi')) {
      if (occupied.has(slot(poi))) {
        conflicts++
        continue
      }
      dest.appendChild(doc.importNode(poi, true))
      occupied.add(slot(poi))
    }
  }
  return { xml: new XMLSerializer().serializeToString(doc), added, matched, conflicts }
}
