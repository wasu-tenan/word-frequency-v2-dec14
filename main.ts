// Fastest Top-10 Word Frequency Sprint in Node.
//
// One pass over the input bytes. Words are lowercase a-z runs separated by
// whitespace bytes (space, tab, LF, CR), so any byte above 32 is a letter
// and any byte at or below 32 is a separator.
//
// Counting uses an open-addressing hash table in a single Uint32Array,
// four words per slot: [pack0, pack1, count|length<<20, firstOffset].
// pack0/pack1 hold the first twelve letters at five bits each (a=1..z=26),
// which identifies any word of up to twelve letters exactly, so a repeat
// occurrence needs no string allocation and no byte comparison. Longer
// words also carry a rolling hash of their tail (letters past the twelfth)
// in a side array, and are confirmed by comparing the tail bytes, so words
// that share a long prefix or collide under any hash are never merged.
// The table doubles and rehashes if it fills past 70% load.
//
// The answer is the ten highest counts, ties broken by ascending
// lexicographic word order; a partial insertion into a ten-entry list
// selects them without sorting every distinct word.
//
// Bounds from the brief: longest word 3,000 letters (fits length<<20) and
// largest count 131,074 (fits the low 20 bits beside it).

import { readFileSync, writeFileSync, readdirSync } from 'node:fs';

// The grader runs `node main.ts` with the test in /input/<id>.in (the only
// file there) and expects /output/<id>.out; grade-local's process driver
// hands those directories over as MAKEFUN_INPUT_DIR and MAKEFUN_OUTPUT_DIR
// instead. Explicit paths may be given as arguments, which is how this is
// benchmarked locally.
let inPath = process.argv[2];
let outPath = process.argv[3];
if (!inPath) {
  const inDir = process.env.MAKEFUN_INPUT_DIR || '/input';
  const outDir = process.env.MAKEFUN_OUTPUT_DIR || '/output';
  const name = readdirSync(inDir).find((f) => f.endsWith('.in'));
  inPath = inDir + '/' + name;
  outPath = outDir + '/' + name.slice(0, -3) + '.out';
}

const buf = readFileSync(inPath);
const n = buf.length;

// Size the table for the corpus: distinct words run at roughly one per
// 68 bytes in the practice text, so one slot per 42 bytes keeps the load
// near a third to a half. The grow path below covers denser vocabularies.
let cap = 1024;
while (cap * 42 < n) cap *= 2;
let mask = cap - 1;
let tab = new Uint32Array(cap * 4);
let occ = new Uint32Array(cap); // occupied slot indices, for the top-10 scan
let tail = null; // tail hashes for words over twelve letters, made on demand
let distinct = 0;

function slotHash(p0, p1, th) {
  let h = Math.imul(p0, 2654435761) ^ Math.imul(p1, 2246822519) ^ th;
  h ^= h >>> 13;
  return h;
}

function grow() {
  const oldTab = tab;
  const oldOcc = occ;
  const oldTail = tail;
  cap *= 2;
  mask = cap - 1;
  tab = new Uint32Array(cap * 4);
  occ = new Uint32Array(cap);
  tail = oldTail ? new Uint32Array(cap) : null;
  for (let j = 0; j < distinct; j++) {
    const oldSlot = oldOcc[j];
    const ob = oldSlot * 4;
    const p0 = oldTab[ob];
    const p1 = oldTab[ob + 1];
    const th = oldTail ? oldTail[oldSlot] : 0;
    let slot = slotHash(p0, p1, th) & mask;
    while (tab[slot * 4] !== 0) slot = (slot + 1) & mask;
    const base = slot * 4;
    tab[base] = p0;
    tab[base + 1] = p1;
    tab[base + 2] = oldTab[ob + 2];
    tab[base + 3] = oldTab[ob + 3];
    if (tail) tail[slot] = th;
    occ[j] = slot;
  }
}

let i = 0;
while (i < n) {
  let b = buf[i];
  if (b <= 32) {
    i++;
    continue;
  }
  const start = i;
  let p0 = 0;
  let p1 = 0;
  let th = 0;
  let s = 0; // five bits per letter: 0..25 into p0, 30..55 into p1, then tail
  while (i < n && (b = buf[i]) > 32) {
    if (s < 30) p0 |= (b - 96) << s;
    else if (s < 60) p1 |= (b - 96) << (s - 30);
    else th = Math.imul(th ^ b, 16777619);
    s += 5;
    i++;
  }
  const len = i - start;
  p0 >>>= 0;
  p1 >>>= 0;
  th >>>= 0;
  if (len > 12 && tail === null) tail = new Uint32Array(cap);

  // slotHash inlined: this runs once per word occurrence.
  let h = Math.imul(p0, 2654435761) ^ Math.imul(p1, 2246822519) ^ th;
  h ^= h >>> 13;
  let slot = h & mask;
  for (;;) {
    const base = slot * 4;
    const q0 = tab[base];
    if (q0 === 0) {
      tab[base] = p0;
      tab[base + 1] = p1;
      tab[base + 2] = 1 | (len << 20);
      tab[base + 3] = start;
      if (tail !== null) tail[slot] = th;
      occ[distinct++] = slot;
      if (distinct * 10 > cap * 7) grow();
      break;
    }
    if (q0 === p0 && tab[base + 1] === p1 && (tab[base + 2] >>> 20) === len) {
      if (len <= 12) {
        tab[base + 2]++;
        break;
      }
      // Long word: same first twelve letters and length. The tail hash
      // rejects different tails quickly; equal hashes still get a full
      // byte comparison of the tail before counting as the same word.
      if (tail[slot] === th) {
        const o = tab[base + 3];
        let same = true;
        for (let k = 12; k < len; k++) {
          if (buf[o + k] !== buf[start + k]) {
            same = false;
            break;
          }
        }
        if (same) {
          tab[base + 2]++;
          break;
        }
      }
    }
    slot = (slot + 1) & mask;
  }
}

// Partial top-10: count descending, then word ascending byte by byte
// (a word that is a prefix of another comes first).
function wordCmp(aOff, aLen, bOff, bLen) {
  const m = aLen < bLen ? aLen : bLen;
  for (let k = 0; k < m; k++) {
    const d = buf[aOff + k] - buf[bOff + k];
    if (d !== 0) return d;
  }
  return aLen - bLen;
}

const tOff = [];
const tLen = [];
const tCnt = [];
for (let j = 0; j < distinct; j++) {
  const base = occ[j] * 4;
  const packed = tab[base + 2];
  const c = packed & 1048575;
  const o = tab[base + 3];
  const l = packed >>> 20;
  if (tCnt.length === 10) {
    if (c < tCnt[9]) continue;
    if (c === tCnt[9] && wordCmp(o, l, tOff[9], tLen[9]) >= 0) continue;
  }
  let k = tCnt.length;
  tOff.push(o);
  tLen.push(l);
  tCnt.push(c);
  while (
    k > 0 &&
    (tCnt[k - 1] < c ||
      (tCnt[k - 1] === c && wordCmp(tOff[k - 1], tLen[k - 1], o, l) > 0))
  ) {
    tOff[k] = tOff[k - 1];
    tLen[k] = tLen[k - 1];
    tCnt[k] = tCnt[k - 1];
    k--;
  }
  tOff[k] = o;
  tLen[k] = l;
  tCnt[k] = c;
  if (tCnt.length > 10) {
    tOff.pop();
    tLen.pop();
    tCnt.pop();
  }
}

let out = '';
for (let k = 0; k < tCnt.length; k++) {
  out += buf.toString('latin1', tOff[k], tOff[k] + tLen[k]) + ' ' + tCnt[k] + '\n';
}
writeFileSync(outPath, out);
