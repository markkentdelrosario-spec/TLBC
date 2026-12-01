import test from 'node:test';
import assert from 'node:assert/strict';
import { createCustomEventReport } from '../src/utils/customEventReport.js';

test('custom event report includes event metadata and populated attendee details', () => {
  const report = createCustomEventReport(
    {
      _id: 'event-12345678',
      name: 'Spring Seminar',
      category: 'Seminars',
      createdAt: '2026-11-16T08:30:00.000Z',
    },
    [{
      user: { displayName: 'Alex Member', email: 'alex@example.test' },
      scannedAt: '2026-11-16T09:00:00.000Z',
      scannedBy: { displayName: 'Jordan Coach' },
    }],
    1
  );

  assert.deepEqual(report.rows[0], [
    'Event',
    'Category',
    'Created at',
    'Total check-ins',
    'Member',
    'Email',
    'Checked in at',
    'Scanned by',
  ]);
  assert.deepEqual(report.rows[1], [
    'Spring Seminar',
    'Seminars',
    '2026-11-16T08:30:00.000Z',
    1,
    'Alex Member',
    'alex@example.test',
    '2026-11-16T09:00:00.000Z',
    'Jordan Coach',
  ]);
  assert.equal(report.filenameBase, 'tlbc-custom-event-spring-seminar-12345678-attendance');
});

test('empty custom event reports still show event information and zero check-ins', () => {
  const report = createCustomEventReport(
    { name: 'Community Event', category: 'Other', createdAt: 'invalid' },
    []
  );

  assert.deepEqual(report.rows[1], [
    'Community Event',
    'Other',
    '',
    0,
    '',
    '',
    '',
    '',
  ]);
});
