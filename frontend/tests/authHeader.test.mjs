import { test } from 'node:test';
import assert from 'node:assert/strict';
import { AxiosHeaders } from 'axios';
import { attachStoredToken, assertApiOrigin } from '../src/services/authHeader.mjs';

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

test('API client allows the configured origin and rejects other destinations',()=>{
  const page='https://school.example/dashboard';
  const api='https://api.school.example/api';
  assert.doesNotThrow(()=>assertApiOrigin(api+'/attendance',api,page));
  assert.doesNotThrow(()=>assertApiOrigin('/api/students','/api',page));
  assert.throws(()=>assertApiOrigin('https://other.example/api',api,page));
  assert.throws(()=>assertApiOrigin('//other.example/api',api,page));
  assert.throws(()=>assertApiOrigin('http://api.school.example/api',api,page));
});
