/**
 * Urus setia contact helpers shared by the admin settings form and the public
 * registration page. Pure functions only so they can be tested in Node.
 */

import { normalizeWhatsAppNumber } from './time.js';

export const MAX_URUSETIA = 6;

/**
 * Numbers already published in the programme copy. They are used as an admin
 * prefill only when the saved list is empty and the legacy primary number is
 * still a placeholder, so existing installations are never overwritten.
 */
export const DEFAULT_URUSETIA = [
  { nama: 'Ustaz Naudi', tel: '0136930292' },
  { nama: 'Ustaz Aiman', tel: '0182150108' }
];

/** The message stays in Bahasa Melayu so the mosque secretariat can read it. */
export const URUSETIA_WA_MESSAGE =
  'Assalamualaikum, saya ingin bertanya tentang Kem Sahabat Quran 2026.';

function cleanName(value) {
  return String(value || '').replace(/\s+/g, ' ').trim().slice(0, 60);
}

function cleanPhone(value) {
  return String(value || '').trim().slice(0, 30);
}

/** Sheets sometimes drops the leading zero from a mobile number. */
function restoreLeadingZero(value) {
  const digits = String(value || '').replace(/\D/g, '');
  return /^1\d{8,9}$/.test(digits) ? '0' + digits : digits;
}

/**
 * Normalise one entry to { nama, tel, wa } or null when the number is not a
 * valid Malaysian mobile number. `tel` is the local display form (01x-...).
 */
export function normalizeUrusetiaEntry(entry) {
  const source = entry && typeof entry === 'object' ? entry : { tel: entry };
  const raw = cleanPhone(source.tel || source.phone || '');
  const wa = normalizeWhatsAppNumber(restoreLeadingZero(raw));
  if (!wa) return null;

  const local = wa.startsWith('60') ? '0' + wa.slice(2) : wa;
  if (!/^01\d{8,9}$/.test(local)) return null;

  return {
    nama: cleanName(source.nama || source.name || ''),
    tel: local,
    wa
  };
}

/**
 * Accepts a JSON array, an array from the admin form, or the legacy
 * "Nama | 013-..." line format. Invalid entries are kept so the admin can
 * correct them instead of losing data silently.
 */
export function parseUrusetiaSetting(value) {
  if (Array.isArray(value)) {
    return value.map((item) => {
      if (item && typeof item === 'object') {
        return {
          nama: cleanName(item.nama || item.name || ''),
          tel: cleanPhone(item.tel || item.phone || '')
        };
      }
      return { nama: '', tel: cleanPhone(item) };
    });
  }

  const text = String(value === null || value === undefined ? '' : value).trim();
  if (!text) return [];

  if (text.startsWith('[')) {
    try {
      const parsed = JSON.parse(text);
      if (Array.isArray(parsed)) return parseUrusetiaSetting(parsed);
    } catch (err) {
      // Fall through to the legacy line format.
    }
  }

  return text
    .split(/\r?\n|;/)
    .map((line) => line.trim())
    .filter(Boolean)
    .map((line) => {
      const parts = line.split('|');
      if (parts.length >= 2) {
        return { nama: cleanName(parts[0]), tel: cleanPhone(parts[1]) };
      }
      return { nama: '', tel: cleanPhone(line) };
    });
}

/** Serialise valid entries to the JSON string stored in the Tetapan sheet. */
export function serializeUrusetia(list) {
  const entries = (Array.isArray(list) ? list : [])
    .map(normalizeUrusetiaEntry)
    .filter(Boolean)
    .slice(0, MAX_URUSETIA);

  if (!entries.length) return '';
  return JSON.stringify(
    entries.map(({ nama, tel }) => ({ nama: nama || 'Urus Setia', tel }))
  );
}

/** Format 0136930292 as 013-693 0292 for the admin input and public card. */
export function formatLocalPhone(value) {
  const entry = normalizeUrusetiaEntry({ tel: value });
  if (!entry) return cleanPhone(value);
  const digits = entry.tel;
  if (digits.length === 10) {
    // 018 numbers are commonly written 018-2150 108 in the programme copy.
    if (digits.startsWith('018')) {
      return `${digits.slice(0, 3)}-${digits.slice(3, 7)} ${digits.slice(7)}`;
    }
    return `${digits.slice(0, 3)}-${digits.slice(3, 6)} ${digits.slice(6)}`;
  }
  if (digits.length === 11) {
    return `${digits.slice(0, 3)}-${digits.slice(3, 7)} ${digits.slice(7)}`;
  }
  return digits;
}
