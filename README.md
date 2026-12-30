# AnyPlaylist

[Open the converter](https://anyplaylist.vercel.app/)

AnyPlaylist converts DJ playlists in the browser. Files stay in memory. There is no upload service, account, database server or analytics dependency.

## Use it

1. Choose a source and destination. Drop a playlist or use **Try demo**. The app detects the source from file contents when possible.
2. Select a playlist from the library. Expand a track to inspect paths, cue times and metadata. Search filters the preview only.
3. If music moved, replace its path prefix. For instance, replace `Users/dj/Music/` with `D:/Music/`. Crate and Engine DJ paths may be relative. Check that the resulting paths point at real files.
4. Save the JSON backup to retain the selected playlist's normalized data. Reopen it later with **Choose file**. It does not contain music or replace the original library backup.
5. Export the destination file. Follow the in-app format guide. Test a few tracks in a backup library before a performance.

| Software | Input | Output | What transfers |
| --- | --- | --- | --- |
| rekordbox | Collection XML | XML | Playlist order, track tags, numbered and memory cues, loop boundaries, colors and tempo markers |
| Serato DJ | Legacy .crate | Legacy .crate | Ordered volume-relative paths. Use matching audio for Serato Markers2. This does not edit Serato 4 SQLite libraries. |
| Traktor | .nml | .nml | Paths, tags, hot cues, loops, grid anchors. A single BPM is used across the track. |
| VirtualDJ | database.xml, optionally with M3U | XML fragment or merged copy, plus separate M3U | Song metadata and POIs in XML. Playlist order in M3U. Merge keeps existing fields and occupied cue slots. |
| Engine DJ | Database2/m.db or M3U | rekordbox XML | Engine Desktop imports XML. Database reading covers common Track and PlaylistEntity schemas with sample-based cues and loops. |
| Mixxx | mixxxdb.sqlite or M3U | Extended M3U8 | Database import reads cues. M3U8 stores paths, artists, titles and order. Use supported audio tags for cues. |

Close the DJ software before copying a database so that pending changes are written. Database readers are read-only and version dependent. They do not process WAL files, encrypted databases, vendor-specific analysis caches, streaming media, smart playlists or every beatgrid variant. One selected playlist is exported at a time. Nested folder names are flattened. Some apps change cue colors or limit slot counts. Compressed audio decoders can disagree on cue timing. Check grids and loops before use.

### Audio fidelity

Ordinary conversion works on paths and metadata alone. **Audio files and cue tags** is optional. It matches unique filenames and reads existing ID3 text and Serato Markers2. If a playlist track already has numbered cues, it can create a separate copy with those cues and loops in slots 1–8. The ZIP stores audio files without compression. Extract copies before importing and point the destination playlist at their real locations.

MP3 audio frames and WAV/AIFF audio chunks are copied verbatim. No decoding, resampling, dithering, bit-depth changes or lossy encoding takes place. Existing cue and loop entries in the tagged copy are replaced. Legacy Markers_ conflicts and unsupported tag/container variants are skipped. The archive is limited to under 4 GB. Original files are never modified.

## Develop and deploy

Use Node 22.14 or newer and npm. Run `npm ci`, then `npm run dev` and open http://localhost:5173. Run `npm test` for fixture, database, binary and audio integrity tests. Run `npm run offline` to build a standalone AnyPlaylist.html.

For browser tests install Chromium using `npx playwright install chromium` or set CHROME_PATH to an installed executable. After the offline build run `npm run test:browser`, or supply a hosted URL as `npm run test:browser -- https://anyplaylist.vercel.app/`. The suite covers four viewport sizes and the crate export and re-import flow using demo data.

Vercel uses the **Other** preset, `npm run build` and `dist`. No environment variables are required. The deployed Content Security Policy disallows outbound connections. Connect the repository's main branch for production builds.

## Format research

- [chrisle/serato-connect](https://github.com/chrisle/serato-connect), [pyserato](https://github.com/laker-93/pyserato) and [Serato Markers2 research](https://github.com/Holzhaus/serato-tags/blob/main/docs/serato_markers2.md) distinguish crate membership from embedded audio tags.
- [rekordbox XML specification](https://cdn.rekordbox.com/files/20200410160904/xml_format_list.pdf) describes collection keys, tempo and position markers.
- [dj-data-converter](https://github.com/digital-dj-tools/dj-data-converter) and [Traktor cue storage](https://github.com/mixxxdj/mixxx/wiki/Traktor-Cue-Storage-Format) document timing and grid differences.
- [Mixxx schema](https://github.com/mixxxdj/mixxx/blob/main/res/schema.xml) and [cue DAO](https://github.com/mixxxdj/mixxx/blob/main/src/library/dao/cuedao.cpp) describe the stereo sample positions used by the reader.
- [VirtualDJ storage](https://github.com/mixxxdj/mixxx/wiki/Virtual%20DJ%20cue%20storage%20format) describes Song and Poi elements.
- [Engine DJ XML import](https://support.enginedj.com/support/solutions/articles/69000793756), [Engine Library format](https://github.com/mixxxdj/mixxx/wiki/Engine-Library-Format) and [dj-usb-tkit](https://github.com/haivala/dj-usb-tkit/blob/main/docs/ENGINE_DJ.md) cover the Desktop import path and database layouts.
