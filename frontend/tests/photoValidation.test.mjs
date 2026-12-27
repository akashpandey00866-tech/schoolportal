import { test } from 'node:test';
import assert from 'node:assert/strict';
import { File } from 'node:buffer';
import { validatePhotoFile, validatePhotoContents, MAX_FILE_SIZE } from '../src/services/photoValidation.mjs';

test('photo upload checks type, extension, size and image signatures', async () => {
  const png = new File([new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10, 1])], 'photo.png', { type: 'image/png' });
  assert.equal((await validatePhotoContents(png)).valid, true);
  const mismatch = new File(['<script>bad</script>'], 'photo.png', { type: 'image/png' });
  assert.equal((await validatePhotoContents(mismatch)).valid, false);
  assert.equal(validatePhotoFile(new File(['x'], 'photo.html', { type: 'image/png' })).valid, false);
  assert.equal(validatePhotoFile(new File([], 'photo.jpg', { type: 'image/jpeg' })).valid, false);
  assert.equal(validatePhotoFile(new File([new Uint8Array(MAX_FILE_SIZE + 1)], 'photo.jpg', { type: 'image/jpeg' })).valid, false);
});
