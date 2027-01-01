// Die Tiere auf der Insel (js/insel.js) als kleine Pixelbilder. Jeder Buchstabe ist ein Bildpunkt, Punkt = durchsichtig.
// Alle schauen nach rechts. Je zwei Bilder: still und in Bewegung.

const INK = {
  w: '#F7F9FB', k: '#2B2620', K: '#4A423A', y: '#F2C744', Y: '#FBE07A', o: '#E9853F', O: '#C9642A', r: '#D24B3E', R: '#A9372F',
  n: '#7A5C40', d: '#4B3626', s: '#E3BF95', b: '#B8804C', B: '#93612F', g: '#B5DB62', G: '#47752B', a: '#DCEBF5', u: '#5F87A8', U: '#3F617F', p: '#E58FA0',
};

export const ART = {
  marienkaefer: [
    ['..rrrr..', '.rkrrkrk', 'rrrkrrkk', 'rkrrrkkk', '.k..k.k.'],
    ['..rrrr..', '.rkrrkrk', 'rrrkrrkk', 'rkrrrkkk', 'k..k.k..'],
  ],
  grashuepfer: [
    ['...G......k..', '..GgG....k.k.', '..G.gG..ggg..', '.G.ggggggkgg.', 'G.GGggggggg..', 'G..g..G..g...', 'GG.g..g..g...'],
    ['..........k..', '.........k.k.', 'GG......ggg..', '..GGggggggkgg', '..gGGgggggg..', 'GG....g..g...', '.......g..g..'],
  ],
  biene: [
    ['..aa.aa...', '..aawaa...', '...aaa....', '.ykykykk..', 'kykykykyk.', '.ykykykk..'],
    ['..........', '..........', '.aaawaa...', 'aykykykk..', 'kykykykyk.', '.ykykykk..'],
  ],
  schmetterling: [
    ['kkk...kkk', 'kook.kook', 'koYokoYok', '.kookook.', '..kOkOk..', '.kOkkkOk.', '.kk.k.kk.'],
    ['.........', '..kk.kk..', '..kokok..', '..kYkYk..', '...okO...', '..kOkOk..', '...kkk...'],
  ],
  meise: [
    ['.....kkk..', '....kkwkk.', '....kwwkKK', '...UUkkk..', '.uUUUyyk..', 'uuUUyyyy..', 'U..uyyyy..', '....yyy...', '....k.k...'],
    ['..UU......', '..UUU.kkk.', '...UUkkwkk', 'u..uUkwwkK', 'uuuUUUkkk.', '.uuyyyyyk.', '...yyyyy..', '....yyy...', '..........'],
  ],
  igel: [
    ['....d.d.d....', '..dndndndn...', '.dndndndndn..', 'dndndndndndss', 'ndndndndndsks', 'dndndndnsssskk', '.ssssssssss..', '..s.s...s.s..'].map((r) => r.padEnd(14, '.')),
    ['....d.d.d....', '..dndndndn...', '.dndndndndn..', 'dndndndndndss', 'ndndndndndsks', 'dndndndnsssskk', '.ssssssssss..', '.s.s...s.s...'].map((r) => r.padEnd(14, '.')),
  ],
  eichhoernchen: [
    ['..OO..........', '.OooO.....O.O.', 'OoooO....OoooO', 'OooO.....ookoo', 'Ooo......ooook', 'OooO...ooooo..', '.OooO.oooosw..', '..OooooOoows..', '...oooooowwO..', '...ooOOoo.....', '...OO..OO.....'],
    ['..............', '.OOO......O.O.', 'OoooO....OoooO', 'OoooO....ookoo', '.OooO....ooook', '..OooOooooo...', '...OooooooowO.', '....ooooowww..', '...oo....oo...', '..O........O..', '..............'],
  ],
  reh: [
    ['..........d.d.', '..........d.d.', '.........Bd.dB', '..........bbb.', '..........bkbb', '..........bbsk', '.bbbbbbb.bbb..', 'wbwbbwbbbbb...', 'wbbwbbwbbbb...', '.bbbbbbbbbs...', '.bbssssssbb...', '.bB....bB.....', '.b.B...b.B....', '.b.B...b.B....', '.k.k...k.k....'],
    ['..........d.d.', '..........d.d.', '.........Bd.dB', '..........bbb.', '..........bkbb', '..........bbsk', '.bbbbbbb.bbb..', 'wbwbbwbbbbb...', 'wbbwbbwbbbb...', '.bbbbbbbbbs...', '.bbssssssbb...', '.Bb....Bb.....', 'B..b..B..b....', 'B...b.B...b...', 'k...k.k...k...'],
  ],
};

const cache = new Map();
/** Tierbild als Leinwand, `flip` = schaut nach links */
export function animal(id, frame = 0, flip = false) {
  const key = `${id}${frame}${flip}`;
  if (cache.has(key)) return cache.get(key);
  const rows = ART[id][frame], c = document.createElement('canvas'), g = c.getContext('2d');
  c.width = Math.max(...rows.map((r) => r.length)); c.height = rows.length;
  rows.forEach((row, y) => [...row].forEach((ch, x) => { if (ch !== '.') { g.fillStyle = INK[ch]; g.fillRect(flip ? c.width - 1 - x : x, y, 1, 1); } }));
  cache.set(key, c);
  return c;
}

const urls = new Map();
/** Tierbild für <img> */
export function animalUrl(id) {
  if (!urls.has(id)) urls.set(id, animal(id).toDataURL());
  return urls.get(id);
}
