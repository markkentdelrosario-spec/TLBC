import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createReportPdf } from '../src/utils/createReportPdf.js';

test('PDF reports embed the progressive church logo', async () => {
  const logo = await readFile(new URL('../public/images/logo/Logo.jpg', import.meta.url));
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async () => new Response(logo, {
    headers: { 'Content-Type': 'image/jpeg' },
  });

  try {
    const pdf = await createReportPdf('Custom event attendance', [
      ['Event', 'Member'],
      ['Community Event', 'Alex Member'],
    ]);
    const bytes = new Uint8Array(await pdf.arrayBuffer());
    const pdfText = new TextDecoder().decode(bytes);

    assert.equal(pdf.type, 'application/pdf');
    assert.match(pdfText, /\/Width 2048 \/Height 2048/);
    assert.match(pdfText, /\/Subtype \/Image/);
  } finally {
    globalThis.fetch = originalFetch;
  }
});
