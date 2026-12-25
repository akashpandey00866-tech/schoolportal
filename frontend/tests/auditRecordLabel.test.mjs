import { test } from 'node:test';
import assert from 'node:assert/strict';
import { auditRecordLabel } from '../src/attendance/utils/auditRecordLabel.mjs';

test('resolves an attendance audit record from its actual class and section', () => {
  const item = { entityId: 'record', recordReference: 'class:2026-12-25', newValues: { classId: 'class', sectionId: 'section' } };
  const documents = [{ id: 'record', classId: 'class', sectionId: 'section', className: 'Class 10', sectionName: 'A', date: '2026-12-25' }];
  assert.equal(auditRecordLabel(item, documents, [{ id: 'class', name: 'Class 10' }]), 'Class 10 / A · 25 Dec 2026');
});

test('does not invent names or expose identifiers when a record is unavailable', () => {
  assert.equal(auditRecordLabel({ recordReference: 'unknown:2026-12-25' }), 'Class unavailable · 25 Dec 2026');
  assert.equal(auditRecordLabel({}), 'Class unavailable · Date unavailable');
});
