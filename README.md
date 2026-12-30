# AnyPlaylist

Local-first DJ playlist converter for rekordbox, Serato DJ, Traktor, VirtualDJ, Engine DJ and Mixxx.

## Run

Use Node.js 22.14+ and npm. Run `npm ci`, then `npm run dev` and open http://localhost:5173. Run `npm test` for the format and audio tests, `npm run build` for the Vercel static site in dist, or `npm run offline` to build a single self-contained AnyPlaylist.html.

## Deploy

Import this repository into Vercel as an Other project. vercel.json sets the build command and output directory. No environment variables or database are needed. For a direct deployment upload the contents of dist via Vercel Drop.

## Audio

Playlist conversion only reads and writes track references and metadata. Optional MP3, WAV and AIFF cue tagging makes separate copies. No resampling, quantization or encoding of audio takes place. Keep your original files and test copies before using them in a library. See the in-app Format guide for import instructions.
