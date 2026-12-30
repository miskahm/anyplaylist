import { test } from 'node:test'
import assert from 'node:assert/strict'
import { DatabaseSync } from 'node:sqlite'
import { readFileSync, mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { deflateSync } from 'node:zlib'
import { readFile } from '../src/formats.js'
function fixture(init) {
  const dir = mkdtempSync(join(tmpdir(), 'anyplaylist-')),
    path = join(dir, 'library.db')
  const db = new DatabaseSync(path)
  try {
    db.exec('PRAGMA page_size=512;')
    init(db)
  } finally {
    db.close()
  }
  const file = new File([readFileSync(path)], 'library.db')
  rmSync(dir, { recursive: true })
  return file
}
test('Mixxx database uses actual track rates, stereo sample offsets, overflow pages and playlist positions', async () => {
  const file = fixture((db) => {
    db.exec(`
 CREATE TABLE track_locations (id INTEGER PRIMARY KEY,location TEXT);
 CREATE TABLE library (id INTEGER PRIMARY KEY,location INTEGER,artist TEXT,title TEXT,samplerate INTEGER,mixxx_deleted INTEGER,comment TEXT);
 CREATE TABLE cues(id INTEGER PRIMARY KEY,track_id INTEGER,type INTEGER,position REAL,length REAL,hotcue INTEGER,label TEXT,color INTEGER);
 CREATE TABLE Playlists(id INTEGER PRIMARY KEY,name TEXT,hidden INTEGER);
 CREATE TABLE PlaylistTracks(playlist_id INTEGER,track_id INTEGER,position INTEGER);
 INSERT INTO Playlists VALUES(7,'Example',0);
 INSERT INTO PlaylistTracks VALUES(7,22,2),(7,400,1);
 INSERT INTO cues VALUES(1,400,1,288000.0,0.0,0,'Intro',16711680),(2,22,4,48000.0,96000.0,12,'Loop',255),(3,22,4,48000.0,96000.0,-1,'Memory loop',255);
 `)
    const l = db.prepare('INSERT INTO track_locations VALUES (?,?)'),
      t = db.prepare('INSERT INTO library VALUES (?, ?, ?, ?, ?, 0, ?)')
    for (let i = 1; i <= 500; i++) {
      l.run(i, '/music/' + i + '.wav')
      t.run(
        i,
        i,
        'Artist',
        'Title ' + i,
        i === 400 ? 96000 : 48000,
        i === 400 ? '🌙'.repeat(5000) : '',
      )
    }
  })
  const result = await readFile(file)
  assert.equal(result.source, 'mixxx')
  assert.equal(result.options.at(-1).tracks.length, 500)
  const [a, b] = result.options[0].tracks
  assert.equal(a.title, 'Title 400')
  assert.equal(a.cues[0].start, 1.5)
  assert.equal(a.comments, '🌙'.repeat(5000))
  assert.equal(b.cues[0].end, 1.5)
  assert.deepEqual(
    b.cues.map((c) => c.slot),
    [12, -1],
  )
})
function compressed(data) {
  const length = Buffer.alloc(4)
  length.writeUInt32BE(data.length)
  return Buffer.concat([length, deflateSync(data)])
}
test('Engine DJ qCompress, hot cues, loops, variable sample rate and linked playlist order', async () => {
  const file = fixture((db) => {
    db.exec(`
 CREATE TABLE Track(id INTEGER PRIMARY KEY,path TEXT,title TEXT,trackData BLOB,quickCues BLOB,loops BLOB);
 CREATE TABLE Playlist(id INTEGER PRIMARY KEY,title TEXT);
 CREATE TABLE PlaylistEntity(id INTEGER PRIMARY KEY,listId INTEGER,trackId INTEGER,nextEntityId INTEGER, UNIQUE(listId,trackId));
 INSERT INTO Playlist VALUES(8,'Warmup');
 INSERT INTO PlaylistEntity VALUES(1,8,1,0),(2,8,3,1),(3,8,2,2);
 `)
    const track = Buffer.alloc(44)
    track.writeDoubleBE(96000)
    track.writeBigInt64BE(9600000n, 8)
    const cue = Buffer.alloc(8 + 16)
    cue.writeBigInt64BE(1n)
    cue[8] = 3
    cue.write('Cue', 9)
    cue.writeDoubleBE(144000, 12)
    cue.writeUInt32BE(0xff010203, 20)
    const loops = Buffer.alloc(31)
    loops.writeBigInt64LE(1n)
    loops.writeDoubleLE(240000, 9)
    loops.writeDoubleLE(480000, 17)
    loops[25] = loops[26] = 1
    for (let id = 1; id <= 3; id++)
      db.prepare('INSERT INTO Track VALUES(?,?,?,?,?,?)').run(
        id,
        '../Contents/' + id + '.wav',
        'Title ' + id,
        compressed(track),
        compressed(cue),
        loops,
      )
  })
  const result = await readFile(file),
    tracks = result.options[0].tracks
  assert.equal(result.source, 'engine')
  assert.deepEqual(
    tracks.map((t) => t.title),
    ['Title 2', 'Title 3', 'Title 1'],
  )
  assert.equal(tracks[0].duration, 100)
  assert.equal(tracks[0].cues[0].start, 1.5)
  assert.deepEqual(tracks[0].cues[0].color, [1, 2, 3])
  assert.equal(tracks[0].cues[1].end, 5)
})
test('unrelated databases cannot trigger SQL', async () => {
  const file = fixture((db) => db.exec('CREATE TABLE unrelated(a int);'))
  await assert.rejects(readFile(file), /Mixxx/)
})
test('Engine DJ separate PerformanceData table resolves SQLite row IDs and analyzed metadata', async () => {
  const file = fixture((db) => {
    db.exec(`CREATE TABLE Track(id INTEGER PRIMARY KEY, path TEXT, title TEXT, bpm INTEGER, bpmAnalyzed REAL, rating INTEGER, key INTEGER);
 CREATE TABLE PerformanceData(trackId INTEGER PRIMARY KEY,trackData BLOB,quickCues BLOB);
 INSERT INTO Track VALUES(18,'../Contents/A.wav','A',125,125.35,80,19);`)
    const track = Buffer.alloc(68)
    track.writeDoubleBE(96000)
    track.writeBigInt64BE(9600000n, 8)
    const cue = Buffer.alloc(8 + 16)
    cue.writeBigInt64BE(1n)
    cue[8] = 3
    cue.write('Cue', 9)
    cue.writeDoubleBE(144000, 12)
    cue.writeUInt32BE(0xff010203, 20)
    db.prepare('INSERT INTO PerformanceData VALUES(?,?,?)').run(
      18,
      compressed(track),
      compressed(cue),
    )
  })
  const result = await readFile(file)
  const t = result.options[0].tracks[0]
  assert.equal(t.cues[0].start, 1.5)
  assert.equal(t.key, 'Cm')
  assert.equal(t.rating, 204)
  assert.equal(t.bpm, 125.35)
  assert.equal(t.sampleRate, 96000)
})
