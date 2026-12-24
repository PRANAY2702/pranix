const fs = require('fs');
const path = require('path');

const dir = path.resolve(__dirname, 'public', 'assets', 'posters');
fs.mkdirSync(dir, { recursive: true });

const items = [
  ['inception', 'Inception', '#0f2027', '#2c5364'],
  ['interstellar', 'Interstellar', '#0b132b', '#3a506b'],
  ['dark-knight', 'The Dark Knight', '#111111', '#434343'],
  ['dune', 'Dune', '#6f4e37', '#c29b61'],
  ['spider-verse', 'Spider-Verse', '#6a040f', '#0077b6'],
  ['parasite', 'Parasite', '#1b4332', '#52796f'],
  ['breaking-bad', 'Breaking Bad', '#1b4332', '#70e000'],
  ['stranger-things', 'Stranger Things', '#3c096c', '#9d0208'],
  ['last-of-us', 'The Last of Us', '#283618', '#606c38'],
  ['severance', 'Severance', '#003049', '#669bbc'],
  ['arcane', 'Arcane', '#3c1642', '#086375'],
  ['dark', 'Dark', '#2b2d42', '#5c677d']
];

for (const [slug, title, c1, c2] of items) {
  const svg = [
    '<svg xmlns="http://www.w3.org/2000/svg" width="420" height="248" viewBox="0 0 420 248">',
    '  <defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1">',
    `    <stop offset="0%" stop-color="${c1}"/>`,
    `    <stop offset="100%" stop-color="${c2}"/>`,
    '  </linearGradient></defs>',
    '  <rect width="420" height="248" fill="url(#g)"/>',
    `  <text x="24" y="196" fill="#ffffff" font-family="Arial, sans-serif" font-size="25" font-weight="bold">${title}</text>`,
    '  <text x="24" y="224" fill="#dddddd" font-family="Arial, sans-serif" font-size="13">PRANIX STREAM</text>',
    '</svg>'
  ].join('\n');
  fs.writeFileSync(path.join(dir, slug + '.svg'), svg);
}
console.log('Generated BingeAPI posters:', items.length);

