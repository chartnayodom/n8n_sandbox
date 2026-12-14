// Self-check for mailbox.js findBodyPart & fetchMailBody. Run: node sheets-app/server/mailbox.check.js
const assert = require('node:assert/strict');
const { Readable } = require('node:stream');

process.env.IMAP_USER = 'check@example.com';
process.env.IMAP_PASSWORD = 'abcd efgh ijkl mnop';

let scenario = null;
const calls = { released: 0, loggedOut: 0, downloaded: [] };

class FakeImapFlow {
  async connect() {}
  async list() {
    return [{ path: '[Gmail]/All Mail', specialUse: '\\All' }, { path: 'INBOX' }];
  }
  async getMailboxLock(path) {
    assert.strictEqual(path, '[Gmail]/All Mail');
    return { release() { calls.released++; } };
  }
  async search() { return scenario.uids ?? [42]; }
  async fetchOne() { return { bodyStructure: scenario.bodyStructure }; }
  async download(uid, part) {
    calls.downloaded.push({ uid, part });
    const data = scenario.parts?.[part];
    if (data instanceof Error) throw data;
    const chunks = Array.isArray(data) ? data : [data];
    return { content: Readable.from(chunks) };
  }
  async logout() { calls.loggedOut++; }
}

require.cache[require.resolve('imapflow')] = { exports: { ImapFlow: FakeImapFlow } };
const { findBodyPart, fetchMailBody } = require('./mailbox');

(async () => {
  // 1. multipart/alternative: prefers text/html over text/plain
  const altTree = {
    type: 'multipart/alternative',
    childNodes: [
      { part: '1.1', type: 'text/plain', parameters: { charset: 'utf-8' } },
      { part: '1.2', type: 'text/html', parameters: { charset: 'utf-8' } }
    ]
  };
  assert.deepStrictEqual(findBodyPart(altTree), { part: '1.2', mimeType: 'text/html', charset: 'utf-8' });
  scenario = { bodyStructure: altTree, parts: { '1.2': Buffer.from('<p>สวัสดี</p>', 'utf-8') } };
  assert.deepStrictEqual(await fetchMailBody('<msg-1@test>'), { html: '<p>สวัสดี</p>', mimeType: 'text/html' });
  assert.deepStrictEqual(calls.downloaded.at(-1), { uid: '42', part: '1.2' });

  // 2. multipart/mixed with text/html attachment: skips attachment, falls back to text/plain
  const mixedTree = {
    type: 'multipart/mixed',
    childNodes: [
      { part: '1', type: 'text/plain', parameters: { charset: 'utf-8' } },
      { part: '2', type: 'text/html', disposition: 'attachment', dispositionParameters: { filename: 'report.html' } }
    ]
  };
  assert.deepStrictEqual(findBodyPart(mixedTree), { part: '1', mimeType: 'text/plain', charset: 'utf-8' });

  // 3. text/plain only: escapes <, >, &, " (including <script>) and wraps in <pre>
  scenario = {
    bodyStructure: mixedTree,
    parts: { '1': Buffer.from('A & B <script>alert("x")</script>', 'utf-8') }
  };
  assert.deepStrictEqual(await fetchMailBody('<msg-2@test>'), {
    html: '<pre>A &amp; B &lt;script&gt;alert(&quot;x&quot;)&lt;/script&gt;</pre>',
    mimeType: 'text/plain'
  });

  // 4. single-part message (no childNodes, no part property -> defaults to '1') + unknown charset fallback
  const singlePart = { type: 'text/html', parameters: { charset: 'x-invalid-charset' } };
  assert.deepStrictEqual(findBodyPart(singlePart), { part: '1', mimeType: 'text/html', charset: 'x-invalid-charset' });
  scenario = { bodyStructure: singlePart, parts: { '1': Buffer.from('<b>เดี่ยว</b>', 'utf-8') } };
  assert.deepStrictEqual(await fetchMailBody('<msg-3@test>'), { html: '<b>เดี่ยว</b>', mimeType: 'text/html' });
  assert.deepStrictEqual(calls.downloaded.at(-1), { uid: '42', part: '1' });

  // 5. no text part (only PDF attachment) -> html: '', connection still closed
  const noTextTree = {
    type: 'multipart/mixed',
    childNodes: [
      { part: '1', type: 'application/pdf', disposition: 'attachment', dispositionParameters: { filename: 'doc.pdf' } }
    ]
  };
  assert.strictEqual(findBodyPart(noTextTree), null);
  const beforeClose = calls.loggedOut;
  scenario = { bodyStructure: noTextTree };
  assert.deepStrictEqual(await fetchMailBody('<msg-4@test>'), { html: '', mimeType: '' });
  assert.strictEqual(calls.loggedOut, beforeClose + 1);

  // 6. 512KB download cap + connection closed even on download error
  const bigChunk = Buffer.alloc(300 * 1024, 'a');
  scenario = { bodyStructure: { type: 'text/html' }, parts: { '1': [bigChunk, bigChunk] } };
  const capped = await fetchMailBody('<msg-5@test>');
  assert.strictEqual(capped.html.length, 512 * 1024);

  const beforeErr = calls.loggedOut;
  scenario = { bodyStructure: { type: 'text/html' }, parts: { '1': new Error('IMAP boom') } };
  await assert.rejects(fetchMailBody('<msg-6@test>'), /IMAP boom/);
  assert.strictEqual(calls.loggedOut, beforeErr + 1);
  assert.strictEqual(calls.released, calls.loggedOut);

  console.log('mailbox.check: all passed');
})().catch(e => { console.error(e); process.exit(1); });
