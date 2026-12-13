import './env';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { test } from 'node:test';
import { noteImageFile, saveNoteImage } from '../shared/notes';

const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==', 'base64');

test('note images: the kind comes from the bytes, the name from the content, and only such names are served', () => {
  const name = saveNoteImage(PNG);
  assert.match(name, /^[a-f0-9]{16}\.png$/);
  assert.equal(saveNoteImage(PNG), name); // the same picture twice is one file
  assert.deepEqual(fs.readFileSync(noteImageFile(name)!), PNG);
  assert.throws(() => saveNoteImage(Buffer.from('<svg onload="alert(1)"></svg>')), /Only PNG, JPEG, GIF and WebP/);
  assert.throws(() => saveNoteImage(Buffer.alloc(0)), /Only PNG/);
  for (const bad of ['../config.json', `../${name}`, 'x.png', `${name}/..`, name.replace('.png', '.svg')]) assert.equal(noteImageFile(bad), null);
});
