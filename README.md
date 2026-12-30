# AnyPlaylist — DJ playlist converter

[**Convert a DJ playlist online**](https://anyplaylist.vercel.app/) · [Supported file formats](#supported-dj-software-and-file-formats) · [Audio fidelity](#audio-fidelity) · [Run locally](#develop-and-deploy)

AnyPlaylist is a free browser tool for moving playlists between **rekordbox, Serato DJ, Traktor, VirtualDJ, Engine DJ and Mixxx**. Preview track order, hot cues, saved loops, BPM and musical keys before exporting. Your files stay on your device. No account or audio upload is required.

[![AnyPlaylist converting a rekordbox XML playlist to a Serato DJ crate](public/preview.png)](https://anyplaylist.vercel.app/)

## Inspect hot cues and loops

Expand a track to see its color-coded cue pads and timeline. Use **Audio files and cue tags** to match a local file by name. When your browser supports the codec, press a pad to audition a cue or repeat a saved loop. Press the active pad again to pause. Drag the playhead or focus the timeline and use the arrow keys to seek. The overview in the drop area is decorative. The track timeline shows your imported positions.

## Common playlist conversions

### rekordbox XML to Serato DJ crate

Export your rekordbox collection as XML, choose a playlist and export a `.crate` file. A Serato crate holds paths and track order. To transfer numbered hot cues and loops, use **Audio files and cue tags** to save tagged copies of matching WAV, AIFF, native FLAC or MP3 files. Keep the original music backed up.

### Serato DJ to rekordbox or Traktor

Open a legacy `.crate` file and match the original audio files to read Serato Markers2 and BeatGrid tags. Check the drive prefix and cue times, then export rekordbox `.xml` or Traktor `.nml`. The crate alone cannot supply cue points.

### Traktor NML to Engine DJ

Select a Traktor playlist or collection, choose Engine DJ and export a rekordbox XML file. Open that file in Engine DJ Desktop’s rekordbox panel. Check which cue type the importer selects.

### Mixxx and VirtualDJ playlists

For the most detail, use a copy of `mixxxdb.sqlite` or VirtualDJ’s `database.xml`. For a specific VirtualDJ playlist, select its M3U alongside the database. Plain M3U and M3U8 playlists carry track paths but no hot cues.

## Use it

1. Choose a source and destination. Drop a playlist or use **Try demo**. The app detects the source from file contents when possible.
2. Select a playlist from the library. Expand a track to inspect paths, cue times and metadata. Search filters the preview only.
3. If music moved, replace its path prefix. For instance, replace `Users/dj/Music/` with `D:/Music/`. Crate and Engine DJ paths may be relative. Check that the resulting paths point at real files.
4. Save the JSON backup to retain the selected playlist's normalized data. Reopen it later with **Choose file**. It does not contain music or replace the original library backup.
5. Export the destination file. Follow the in-app format guide. Test a few tracks in a backup library before a performance.

## Supported DJ software and file formats

| Software | Input | Output | What transfers |
| --- | --- | --- | --- |
| rekordbox | Collection XML | XML | Playlist order, track tags, numbered and memory cues, loop boundaries, colors and tempo markers |
| Serato DJ | Legacy .crate | Legacy .crate | Ordered volume-relative paths. Use matching audio for Serato Markers2 and BeatGrid. This does not edit Serato 4 SQLite libraries. |
| Traktor | .nml | .nml | Paths, tags, hot cues, loops, grid anchors. A single BPM is used across the track. |
| VirtualDJ | database.xml, optionally with M3U | XML fragment or merged copy, plus separate M3U | Song metadata and POIs in XML. Playlist order in M3U. Merge keeps existing fields and occupied cue slots. |
| Engine DJ | Database2/m.db or M3U | rekordbox XML | Engine Desktop imports XML. Database reading covers common Track and PlaylistEntity schemas with sample-based cues and loops. |
| Mixxx | mixxxdb.sqlite or M3U | Extended M3U8 | Database import reads cues. M3U8 stores paths, artists, titles and order. Use supported audio tags for cues. |

Close the DJ software before copying a database so that pending changes are written. Database readers are read-only and version dependent. They do not process WAL files, encrypted databases, vendor-specific analysis caches, streaming media, smart playlists or every beatgrid variant. One selected playlist is exported at a time. Nested folder names are flattened. Some apps change cue colors or limit slot counts. Compressed audio decoders can disagree on cue timing. Check grids and loops before use.

### Audio fidelity

Ordinary conversion works on paths and metadata alone. **Audio files and cue tags** is optional. It matches unique filenames and reads ID3 frames, native FLAC Vorbis comments, Serato Markers2 cues and Serato BeatGrid tags. If a playlist track already has numbered cues, it can create a separate copy with those cues and loops in slots 1–8. The ZIP stores audio files without compression. Extract copies before importing and point the destination playlist at their real locations.

Use **Match more files** to add tracks from another folder. A new match with the same filename replaces the previous match. For WAV, AIFF and native FLAC files, the sample rate and bit depth come from the file header. A warning appears if those values differ from your playlist. Check that you picked the correct version. **Clear matches** returns to the playlist’s original metadata and cues.

The converter can add a missing Serato BeatGrid tag for compatible 4/4 grids with whole beats between markers. Existing BeatGrid tags are preserved, including empty or unreadable tags. Check tempo changes in the destination app, which may rely on its own beat analysis. Only native FLAC streams that start with `fLaC` are supported.

During export, MP3 and FLAC frames and WAV/AIFF audio chunks are copied verbatim. No decoding, resampling, dithering, bit-depth changes or lossy encoding takes place during conversion. Preview playback uses your browser and device audio settings and has no effect on the download. Writing playlist cues replaces the cue and loop entries in the copy. A grid-only copy retains existing cues. Legacy Markers_ conflicts and unsupported tag/container variants are skipped. The archive is limited to under 4 GB. Original files are never modified.

## Compatibility checks

The [test suite](tests) covers round trips, cue timing, playlist ordering, database fixtures, malformed input, and audio preservation. Browser tests exercise file uploads and downloads at four viewport widths.

- Independent readers from [serato-connect](https://github.com/chrisle/serato-connect), [pyserato](https://github.com/laker-93/pyserato), [pyrekordbox](https://github.com/dylanljones/pyrekordbox) and [traktor-nml-utils](https://pypi.org/project/traktor-nml-utils/) opened sample exports.
- Mixxx 2.6.1 read a 125 ms hot cue and a 250–750 ms loop from tagged WAV, AIFF, MP3 and FLAC test files. FFmpeg reported identical audio-stream hashes before and after tagging, including 96 kHz 24-bit PCM and 192 kHz 32-bit float WAVs.
- pyserato read both markers in a two-tempo grid from MP3 and FLAC exports. Mixxx picked up the initial BPM in that test. Verify tempo changes manually in Mixxx. Custom cue colors are preserved as RGB values. Readers restricted to the Serato palette, including pyserato, can reject other colors.
- Mixxx can store imported loops on pads 9–16. When converting back to eight pads, AnyPlaylist maps those loops into the first bank and resolves conflicting slots. Keep the JSON backup for original numbering.
- Tested both inline and separate performance data with synthetic cue records using [libdjinterop reference schemas](https://github.com/xsco/libdjinterop/tree/main/testdata/ref/engine) for SC5000 firmware 2.0.0, 3.4.0, 4.3.4 and 5.0.1.
- These checks cover specific files and readers. Verify your own tracks in the destination software before a set.

## Develop and deploy

Use Node 22.14 or newer and npm. Run `npm ci`, then `npm run dev` and open http://localhost:5173. Run `npm test` for fixture, database, binary and audio integrity tests. Run `npm run offline` to build a standalone AnyPlaylist.html.

For browser tests install Chromium using `npx playwright install chromium` or set CHROME_PATH to an installed executable. After the offline build run `npm run test:browser`, or supply a hosted URL as `npm run test:browser -- https://anyplaylist.vercel.app/`. The suite covers four viewport sizes and the crate export and re-import flow using demo data.

Run `npm run test:advanced` for invalid files, playlist selection, path changes, backup restore, VirtualDJ merges, cue audition and tagged WAV downloads. Run `npm run test:fidelity` with FFmpeg (including libmp3lame), ffprobe and unzip installed to compare audio stream hashes, codecs, sample rates, bit depths and channels before and after a browser download. All three browser suites accept a URL and support `BROWSER=firefox` or `BROWSER=webkit` with the corresponding Playwright browser installed.

Vercel uses the **Other** preset, `npm run build` and `dist`. No environment variables are required. The deployed Content Security Policy restricts network connections to the same origin. Connect the repository's main branch for production builds.

## Format research

- [chrisle/serato-connect](https://github.com/chrisle/serato-connect), [pyserato](https://github.com/laker-93/pyserato) and [Serato Markers2 research](https://github.com/Holzhaus/serato-tags/blob/main/docs/serato_markers2.md) distinguish crate membership from embedded audio tags.
- [FLAC metadata blocks](https://www.rfc-editor.org/rfc/rfc9639.html#section-8), [Serato containers](https://github.com/Holzhaus/serato-tags/blob/main/docs/fileformats.md), [BeatGrid](https://github.com/Holzhaus/serato-tags/blob/main/docs/serato_beatgrid.md) and [cue colors](https://github.com/Holzhaus/serato-tags/blob/main/docs/colors.md) describe audio tags and timing.
- [rekordbox XML specification](https://cdn.rekordbox.com/files/20200410160904/xml_format_list.pdf) describes collection keys, tempo and position markers.
- [dj-data-converter](https://github.com/digital-dj-tools/dj-data-converter) and [Traktor cue storage](https://github.com/mixxxdj/mixxx/wiki/Traktor-Cue-Storage-Format) document timing and grid differences.
- [Mixxx schema](https://github.com/mixxxdj/mixxx/blob/main/res/schema.xml) and [cue DAO](https://github.com/mixxxdj/mixxx/blob/main/src/library/dao/cuedao.cpp) describe the stereo sample positions used by the reader.
- [VirtualDJ storage](https://github.com/mixxxdj/mixxx/wiki/Virtual%20DJ%20cue%20storage%20format) describes Song and Poi elements.
- [Engine DJ XML import](https://support.enginedj.com/support/solutions/articles/69000793756), [Engine Library format](https://github.com/mixxxdj/mixxx/wiki/Engine-Library-Format) and [dj-usb-tkit](https://github.com/haivala/dj-usb-tkit/blob/main/docs/ENGINE_DJ.md) cover the Desktop import path and database layouts.
