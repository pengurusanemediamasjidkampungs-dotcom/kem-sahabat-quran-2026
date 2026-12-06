import test from 'node:test';
import assert from 'node:assert/strict';

import {
  DEFAULT_URUSETIA,
  MAX_URUSETIA,
  formatLocalPhone,
  normalizeUrusetiaEntry,
  parseUrusetiaSetting,
  serializeUrusetia
} from '../web/js/urusetia.js';

test('default urus setia entries are valid Malaysian mobile numbers', () => {
  assert.equal(DEFAULT_URUSETIA.length, 2);
  DEFAULT_URUSETIA.forEach((entry) => {
    const normalized = normalizeUrusetiaEntry(entry);
    assert.ok(normalized, `${entry.nama} should be valid`);
    assert.match(normalized.tel, /^01\d{8,9}$/);
    assert.match(normalized.wa, /^60\d{9,10}$/);
  });
});

test('normalizes local, spaced and international numbers', () => {
  assert.deepEqual(
    normalizeUrusetiaEntry({ nama: 'Ustaz Naudi', tel: '013-693 0292' }),
    { nama: 'Ustaz Naudi', tel: '0136930292', wa: '60136930292' }
  );
  assert.deepEqual(
    normalizeUrusetiaEntry({ nama: 'Ustaz Aiman', tel: '+60 18-2150 108' }),
    { nama: 'Ustaz Aiman', tel: '0182150108', wa: '60182150108' }
  );
  // Sheets can store 136930292 when the leading zero is lost.
  assert.deepEqual(
    normalizeUrusetiaEntry({ nama: 'Ustaz Naudi', tel: '136930292' }),
    { nama: 'Ustaz Naudi', tel: '0136930292', wa: '60136930292' }
  );
});

test('rejects landlines, short numbers and empty values', () => {
  assert.equal(normalizeUrusetiaEntry({ tel: '03-5519 0050' }), null);
  assert.equal(normalizeUrusetiaEntry({ tel: '12345' }), null);
  assert.equal(normalizeUrusetiaEntry({ tel: '' }), null);
  assert.equal(normalizeUrusetiaEntry(null), null);
});

test('parses the JSON setting and the admin array shape', () => {
  const fromJson = parseUrusetiaSetting(
    '[{"nama":"Ustaz Naudi","tel":"0136930292"},{"nama":"Ustaz Aiman","tel":"0182150108"}]'
  );
  assert.deepEqual(fromJson, [
    { nama: 'Ustaz Naudi', tel: '0136930292' },
    { nama: 'Ustaz Aiman', tel: '0182150108' }
  ]);

  const fromArray = parseUrusetiaSetting([
    { nama: 'Ustaz Naudi', tel: '013-693 0292' }
  ]);
  assert.deepEqual(fromArray, [{ nama: 'Ustaz Naudi', tel: '013-693 0292' }]);
});

test('parses the legacy line format and a single number', () => {
  const lines = parseUrusetiaSetting(
    'Ustaz Naudi | 013-693 0292\nUstaz Aiman | 018-2150 108'
  );
  assert.deepEqual(lines, [
    { nama: 'Ustaz Naudi', tel: '013-693 0292' },
    { nama: 'Ustaz Aiman', tel: '018-2150 108' }
  ]);

  assert.deepEqual(parseUrusetiaSetting('0136930292'), [
    { nama: '', tel: '0136930292' }
  ]);
  assert.deepEqual(parseUrusetiaSetting(''), []);
});

test('serializes valid entries with local digits and drops invalid rows', () => {
  const raw = serializeUrusetia([
    { nama: 'Ustaz Naudi', tel: '013-693 0292' },
    { nama: 'Tidak sah', tel: '123' },
    { nama: 'Ustaz Aiman', tel: '0182150108' }
  ]);
  const parsed = JSON.parse(raw);
  assert.deepEqual(parsed, [
    { nama: 'Ustaz Naudi', tel: '0136930292' },
    { nama: 'Ustaz Aiman', tel: '0182150108' }
  ]);
});

test('serialization caps the list at the maximum', () => {
  const list = Array.from({ length: MAX_URUSETIA + 2 }, (_, index) => ({
    nama: `Urus Setia ${index + 1}`,
    tel: `01${String(index + 1).padStart(8, '0')}`
  }));
  const parsed = JSON.parse(serializeUrusetia(list));
  assert.equal(parsed.length, MAX_URUSETIA);
});

test('formats local phone numbers for the admin input', () => {
  assert.equal(formatLocalPhone('60136930292'), '013-693 0292');
  assert.equal(formatLocalPhone('60182150108'), '018-2150 108');
  assert.equal(formatLocalPhone('0136930292'), '013-693 0292');
  assert.equal(formatLocalPhone('bukan nombor'), 'bukan nombor');
});
