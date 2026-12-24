'use strict';

const fs = require('fs');
const path = require('path');
const acorn = require('acorn');

const jsDir = path.resolve(__dirname, '..', 'public', 'js');
const files = fs.readdirSync(jsDir).filter(function (f) {
  return f.endsWith('.js');
});

let failed = false;

for (let i = 0; i < files.length; i++) {
  const filePath = path.join(jsDir, files[i]);
  const code = fs.readFileSync(filePath, 'utf8');
  try {
    acorn.parse(code, { ecmaVersion: 5, sourceType: 'script' });
    console.log('ES5 OK:', files[i]);
  } catch (err) {
    failed = true;
    console.error('ES5 FAIL:', files[i], '-', err.message);
  }
}

if (failed) {
  process.exit(1);
}
console.log('All', files.length, 'frontend JS files passed strict ES5 parsing.');

