// Se ejecuta con: node --test tests/*.mjs
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { pickLyrics, splitWords, sungProgress } from '../src/utils/lyrics.ts';

test('separa palabras sin perder ni un carácter', () => {
  assert.deepEqual(splitWords('Hola, mi amor'), ['Hola, ', 'mi ', 'amor']);
  const japanese = '名前を呼んで、今 again';
  assert.equal(splitWords(japanese).join(''), japanese);
  assert.ok(splitWords(japanese).length > 3);
  assert.deepEqual(splitWords(''), []);
});

test('el avance va de 0 a 1 y no espera a la siguiente línea en los huecos largos', () => {
  const lines = [
    { timeSecs: 10, text: 'una dos' },
    { timeSecs: 60, text: 'tres' },
  ];
  assert.equal(sungProgress(lines, -1, 5), 0);
  assert.ok(sungProgress(lines, 0, 10) < 0.2);
  assert.equal(sungProgress(lines, 0, 13), 1);
  assert.equal(sungProgress(lines, 1, 90), 1);
});

test('solo usa letra sincronizada de la misma versión', () => {
  const live = { duration: 300, syncedLyrics: '[00:01.00] vivo', plainLyrics: 'vivo' };
  const studio = { duration: 201, syncedLyrics: '[00:01.00] estudio', plainLyrics: 'estudio' };
  assert.equal(pickLyrics([live, studio], 200), studio.syncedLyrics);
  assert.equal(pickLyrics([live], 200), 'vivo');
  assert.equal(pickLyrics([], 200), null);
});
