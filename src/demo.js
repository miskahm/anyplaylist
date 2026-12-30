import { normalize } from './formats.js'
export function demo(source) {
  const songs = [
    ['Late Checkout', 'Mira Vale', 122, '8A'],
    ['Glass Horizon', 'Otis Lane', 123, '9A'],
    ['Under Current', 'Vera Nova', 124, '9B'],
    ['Neon Garden', 'Monorail', 124, '10B'],
    ['Out of Phase', 'Kaito North', 125, '10A'],
    ['All Hours', 'Enna', 126, '11A'],
    ['Side Streets', 'Finn Wren', 126, '12A'],
    ['Afterglow', 'Sol & River', 124, '1A'],
  ]
  return {
    source,
    options: [
      {
        name: 'Midnight Session',
        tracks: songs.map(([title, artist, bpm, key], i) =>
          normalize({
            path: '/Users/DJ/Music/' + artist + ' - ' + title + '.wav',
            title,
            artist,
            bpm,
            key,
            album: 'Night Drive',
            genre: 'House',
            year: 2026,
            duration: 280 + i * 13,
            sampleRate: 96000,
            grid: [{ start: 0.32, bpm }],
            cues: ['Intro', 'Drop', 'Break', 'Outro'].slice(0, 4 - (i % 3)).map((name, slot) => ({
              name,
              slot,
              start: 0.32 + (slot * 64 * 60) / bpm,
              end: slot === 3 ? 0.32 + (200 * 60) / bpm : 0,
              color: [
                [44, 108, 255],
                [248, 92, 76],
                [112, 205, 127],
                [172, 85, 255],
              ][slot],
            })),
          }),
        ),
      },
    ],
  }
}
