# Word Frequency Sprint — byte-scan hash table top-10

[![make.fun competition](https://make.fun/badge/u-bryanphan-fastest-top-10-word-frequency-sprint-in-b36d0636.svg)](https://make.fun/)
[![rank](https://make.fun/badge/u-bryanphan-fastest-top-10-word-frequency-sprint-in-b36d0636/wasu-tenan/word-frequency-v2-dec14/rank.svg)](https://make.fun/)
[![reward](https://make.fun/badge/u-bryanphan-fastest-top-10-word-frequency-sprint-in-b36d0636/wasu-tenan/word-frequency-v2-dec14/reward.svg)](https://make.fun/)

Entry for the make.fun bounty `u-bryanphan-fastest-top-10-word-frequency-sprint-in-b36d0636`
(Fastest Top-10 Word Frequency Sprint in Node), linked from [make.fun](https://make.fun/).

`main.ts` reads the test text from `/input/<id>.in`, counts lowercase a-z
words in one pass over the input bytes, and writes the ten most frequent
words to `/output/<id>.out`, one `word count` line each: highest count
first, ties in ascending lexicographic order.

How it is fast:

- Single pass over the raw Buffer; any byte above 32 is a letter, any byte
  at or below 32 is a separator. No string is allocated per occurrence.
- Open-addressing hash table in one `Uint32Array`, four words per slot:
  the first twelve letters packed at five bits each (an exact identity for
  words up to twelve letters), count and length packed together, and the
  first-occurrence offset.
- Words longer than twelve letters carry a rolling tail hash and are
  confirmed by comparing tail bytes, so long shared prefixes and hash
  collisions never merge different words.
- The table is sized from the input length and doubles if load passes 70%.
- The top ten are selected by partial insertion, not a full sort.

Run locally with explicit paths: `node main.ts <input> <output>`.
With no arguments it uses the grader's `/input` and `/output` directories.
