const ink = '#20334b', paper = '#fff9e9', mint = '#43d5bd', gold = '#ffc34e';
const font = '"Apple SD Gothic Neo", "Malgun Gothic", system-ui, sans-serif';
const globe = [
  '.....######.....',
  '...##wwbbbb##...',
  '..#wwbbggggbb#..',
  '.#wwbbggggggbb#.',
  '.#wbbgggggbbgb#.',
  '#wgbbbgggbbbbbd#',
  '#ggbbbbbbbbggbd#',
  '#gggbbbbbgggggd#',
  '#ggggbbbbgggggd#',
  '#bgggbbbbbgggdd#',
  '#bbggbbbbbggbdd#',
  '.#bgbbbbbbgbdd#.',
  '.#bbbbbbbbbddd#.',
  '..#dbbbbbdddd#..',
  '...##dddddd##...',
  '.....######.....'
];
const letter = [
  '##############',
  '#wwwwwwwwwwww#',
  '##wwwwwwwwww##',
  '#y##wwwwww##y#',
  '#yyy##ww##yyy#',
  '#yyyy####yyyy#',
  '#yyyoyyyyoyyy#',
  '#yyoyyyyyyoyy#',
  '#yoyyyyyyyyoy#',
  '##############'
];

// A single 4:3 postcard, or a 4:5 comparison. Keep both maps at the same scale.
export async function makePostcard({ x, y, day, before, after, changes }) {
  const card = document.createElement('canvas');
  card.width = 960;
  const h = card.height = before ? 1200 : 720;
  const ctx = card.getContext('2d');
  ctx.imageSmoothingEnabled = false;
  ctx.textBaseline = 'middle';
  const colors = { '#': ink, w: paper, b: mint, d: '#298ba2', g: '#bbef72', y: gold, o: '#eb883e' };
  function box(x, y, w, h, color) {
    ctx.fillStyle = color;
    ctx.fillRect(x, y, w, h);
  }
  function sprite(rows, x, y, size) {
    rows.forEach((row, j) => [...row].forEach((key, i) => {
      if (colors[key]) box(x + i * size, y + j * size, size, size, colors[key]);
    }));
  }
  function text(value, x, y, size, width, align = 'left', color = ink, mono = false) {
    ctx.font = `bold ${size}px ${mono ? 'Consolas, Menlo, monospace' : font}`;
    ctx.textAlign = align;
    ctx.fillStyle = color;
    ctx.fillText(value, x, y, width);
  }
  function panel(source, top, label, accent) {
    box(48, top, 876, 444, '#d8ceb0');
    box(42, top - 6, 876, 444, ink);
    box(48, top, 864, 432, paper);
    ctx.drawImage(source, 48, top, 864, 432);
    if (!label) return;
    box(48, top, 108, 40, ink);
    box(48, top + 40, 102, 6, ink);
    box(60, top + 13, 14, 14, accent);
    text(label, 84, top + 20, 25, 60, 'left', paper);
  }

  box(0, 0, 960, h, ink);
  box(12, 24, 936, h - 48, paper);
  box(18, 18, 924, h - 36, paper);
  box(24, 12, 912, h - 24, paper);
  sprite(globe, 42, 32, 5);
  text('지구 1섭', 138, 58, 46, 300);
  text('E A R T H   0 1', 141, 99, 20, 200, 'left', ink, true);
  text(`인류 ${day}일 차`, 918, 54, 34, 440, 'right');
  text(`X ${x}   Y ${y}`, 918, 97, 27, 440, 'right', ink, true);
  if (before) panel(before, 136, '이전', gold);
  panel(after, h - 584, before ? '현재' : '', mint);

  const caption = !before ? '벽돌 들고 놀러 와!' : changes ? '여기 원래 이랬다고?' : '아직 그대로야. 네 차례!';
  sprite(letter, 42, h - 114, 4);
  text(caption, 118, h - 94, 36, 455);
  const count = `${changes.toLocaleString('ko-KR')}번 바뀜`;
  ctx.font = `bold 32px ${font}`;
  const mark = Math.min(320, Math.ceil(ctx.measureText(count).width));
  box(912 - mark, h - 94, mark + 8, 18, gold);
  text(count, 916, h - 94, 32, mark, 'right');
  for (let i = 0; i < 22; i++) {
    for (let j = 0; j < 3; j++) box(50 + i * 40 - j * 4, h - 48 + j * 4, 28, 4, i % 2 ? mint : ink);
  }
  return new Promise((resolve, reject) => card.toBlob(blob => {
    if (blob) resolve(blob);
    else reject(new Error('엽서를 PNG로 만들지 못했어요.'));
  }, 'image/png'));
}
