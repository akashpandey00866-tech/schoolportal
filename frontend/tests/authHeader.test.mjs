import { test } from 'node:test';
import assert from 'node:assert/strict';
import { AxiosHeaders } from 'axios';
import { attachStoredToken } from '../src/services/authHeader.mjs';

test('stored credentials do not replace explicitly supplied credentials', () => {
  const headers = new AxiosHeaders({ authorization: 'Bearer fresh' });
  attachStoredToken({ headers }, 'old');
  assert.equal(headers.get('Authorization'), 'Bearer fresh');
});

test('stored credentials are attached for ordinary requests', () => {
  const headers = new AxiosHeaders();
  attachStoredToken({ headers }, 'current');
  assert.equal(headers.get('Authorization'), 'Bearer current');
  const anonymous = new AxiosHeaders();
  attachStoredToken({ headers: anonymous }, null);
  assert.equal(anonymous.get('Authorization'), undefined);
});
