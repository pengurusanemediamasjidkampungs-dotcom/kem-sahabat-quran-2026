/* push-local.js — snapshot dan sandaran projek ke repo git SETEMPAT.
   Tidak memerlukan token, tidak memerlukan internet.

   Guna (melalui git-push_local.bat):
     git-push_local.bat                  -> snapshot + hantar ke repo setempat
     git-push_local.bat "mesej"          -> sama, dengan mesej commit sendiri
     git-push_local.bat --list           -> senarai versi yang tersimpan
     git-push_local.bat --restore ID     -> pulihkan fail kepada versi ID
     git-push_local.bat --status         -> versi semasa
     git-push_local.bat --help           -> bantuan

   Lokasi repo sandaran (lalai): folder setara di sebelah projek,
   contohnya ..\ksq-sistem-backup.git
   Boleh ubah dalam .env.local:  LOCAL_REPO_PATH=D:\sandaran\ksq.git */

import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.dirname(fileURLToPath(import.meta.url));
process.chdir(ROOT);

const BRANCH = 'main';
const REMOTE = 'local';
const TAG_PREFIX = 'snapshot-';

/* ---------- pembantu ---------- */
function die(m) {
  console.error('\n❌ ' + m);
  process.exit(1);
}

function git(args, { soft = false } = {}) {
  try {
    return execFileSync('git', args, {
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'pipe']
    }).trim();
  } catch (e) {
    if (soft) return null;
    const err = ((e.stderr || '') + (e.stdout || '') || e.message).trim();
    const x = new Error(err);
    x.stderr = err;
    throw x;
  }
}

function stamp(d = new Date()) {
  const p = n => String(n).padStart(2, '0');
  return (
    `${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}` +
    `-${p(d.getHours())}${p(d.getMinutes())}${p(d.getSeconds())}`
  );
}

function readEnvLocal() {
  const f = path.join(ROOT, '.env.local');
  if (!fs.existsSync(f)) return {};

  const o = {};
  for (const line of fs.readFileSync(f, 'utf8').split(/\r?\n/)) {
    const s = line.trim();
    if (!s || s.startsWith('#')) continue;

    const m = s.match(/^([A-Z0-9_]+)\s*=\s*(.*)$/);
    if (!m) continue;

    let v = m[2].trim();
    if (
      (v.startsWith('"') && v.endsWith('"')) ||
      (v.startsWith("'") && v.endsWith("'"))
    ) {
      v = v.slice(1, -1);
    }
    o[m[1]] = v;
  }
  return o;
}

/* ---------- argumen ---------- */
const argv = process.argv.slice(2);
const flag = argv[0] && argv[0].startsWith('--') ? argv[0] : null;
const rest = flag ? argv.slice(1) : argv;
const message = rest.join(' ').trim();

if (flag === '--help' || flag === '-h') {
  console.log(`
📦 push-local — sandaran dan versi projek (tanpa internet)

  git-push_local.bat                 Snapshot + hantar ke repo setempat
  git-push_local.bat "mesej"         Sama, dengan mesej commit sendiri
  git-push_local.bat --list          Senarai versi tersimpan
  git-push_local.bat --restore ID    Pulihkan fail kepada versi ID
  git-push_local.bat --status        Versi semasa
`);
  process.exit(0);
}

/* ---------- 1. Semak git dan identiti ---------- */
try {
  git(['--version']);
} catch {
  die('Git tidak dipasang. Muat turun di https://git-scm.com');
}

if (!fs.existsSync(path.join(ROOT, '.git'))) {
  git(['init']);
  console.log('📁 Repo git dicipta');
}

const GIT_DIR = path.resolve(ROOT, git(['rev-parse', '--git-dir']));

/* Elak MENULIS semasa operasi git separuh siap.
   Arahan baca (--status, --list) tetap dibenarkan. */
function assertNoGitOperation() {
  const blockers = [
    ['rebase-merge', 'rebase'],
    ['rebase-apply', 'rebase'],
    ['MERGE_HEAD', 'merge'],
    ['CHERRY_PICK_HEAD', 'cherry-pick'],
    ['REVERT_HEAD', 'revert']
  ];

  for (const [marker, label] of blockers) {
    if (fs.existsSync(path.join(GIT_DIR, marker))) {
      die(
        `Operasi git (${label}) sedang berjalan dan belum selesai.\n` +
          '   Selesaikan dahulu, contohnya:  git rebase --continue  atau  git rebase --abort\n' +
          '   Skrip ini berhenti supaya tidak merosakkan keadaan separuh siap itu.'
      );
    }
  }
}

/* ---------- 2. Lokasi repo sandaran ---------- */
const ENV = readEnvLocal();
const BACKUP = ENV.LOCAL_REPO_PATH
  ? path.resolve(ROOT, ENV.LOCAL_REPO_PATH)
  : path.join(path.dirname(ROOT), path.basename(ROOT) + '-backup.git');

function ensureIdentity() {
  if (
    !git(['config', 'user.name'], { soft: true }) ||
    !git(['config', 'user.email'], { soft: true })
  ) {
    die(
      'Nama dan emel git belum ditetapkan.\n' +
        '   Jalankan sekali:\n' +
        '     git config --global user.name "Nama Anda"\n' +
        '     git config --global user.email "emel@contoh.com"'
    );
  }
}

function ensureBackup() {
  if (!fs.existsSync(BACKUP)) {
    fs.mkdirSync(path.dirname(BACKUP), { recursive: true });
    git(['init', '--bare', BACKUP]);
    console.log('📦 Repo sandaran dicipta:', BACKUP);
  }

  git(['remote', 'remove', REMOTE], { soft: true });
  git(['remote', 'add', REMOTE, BACKUP]);
}

function currentVersion() {
  const head = git(['rev-parse', '--verify', 'HEAD'], { soft: true });
  if (!head) return { head: null, short: null, tag: null, subject: null };

  const short = git(['rev-parse', '--short', 'HEAD'], { soft: true });
  const tag = git(
    ['describe', '--tags', '--abbrev=0', '--match', TAG_PREFIX + '*'],
    { soft: true }
  );
  const subject = git(['log', '-1', '--format=%s'], { soft: true });
  return { head, short, tag, subject };
}

function showStatus() {
  const v = currentVersion();
  console.log('\n📌 Versi semasa');
  if (!v.head) {
    console.log('   Belum ada commit.');
    return;
  }
  console.log('   Commit :', v.short);
  console.log('   Mesej  :', v.subject);
  console.log('   Snapshot terakhir:', v.tag || '(belum ada)');
  console.log('   Repo sandaran    :', BACKUP);
  console.log('   Wujud            :', fs.existsSync(BACKUP) ? 'ya' : 'belum dicipta');
}

function listVersions() {
  const fmt = '%(refname:short)|%(creatordate:format:%d/%m/%Y %H:%M)|%(subject)';
  const out =
    git(
      [
        'for-each-ref',
        '--sort=-creatordate',
        '--format=' + fmt,
        'refs/tags/' + TAG_PREFIX + '*'
      ],
      { soft: true }
    ) || '';

  const rows = out.split('\n').filter(Boolean).map(l => l.split('|'));
  if (!rows.length) {
    console.log('\nℹ️  Belum ada versi tersimpan. Jalankan git-push_local.bat dahulu.');
    return;
  }

  console.log(`\n🗂  ${rows.length} versi tersimpan (terbaru di atas)\n`);
  rows.forEach(([tag, date, subject], i) => {
    const mark = i === 0 ? ' ← terbaru' : '';
    console.log(`   ${tag.padEnd(30)} ${date}  ${subject}${mark}`);
  });
  console.log('\n   Pulihkan:  git-push_local.bat --restore <ID>');
}

/* ---------- 3. Mod arahan ---------- */
if (flag === '--status') {
  showStatus();
  process.exit(0);
}

if (flag === '--list') {
  listVersions();
  process.exit(0);
}

if (flag === '--restore') {
  const tag = rest[0];
  if (!tag) die('Sebut ID versi. Lihat senarai dengan: git-push_local.bat --list');

  const full = tag.startsWith(TAG_PREFIX) ? tag : TAG_PREFIX + tag;
  if (!git(['rev-parse', '--verify', 'refs/tags/' + full], { soft: true })) {
    die(`Versi tidak dijumpai: ${full}\n   Lihat senarai dengan: git-push_local.bat --list`);
  }

  assertNoGitOperation();
  ensureIdentity();

  const before = git(['rev-parse', 'HEAD'], { soft: true });
  if (!before) die('Belum ada commit untuk dipulihkan.');

  // Simpan keadaan semasa dahulu supaya pemulihan boleh dibatalkan.
  git(['add', '-A']);
  if (git(['diff', '--cached', '--name-only'])) {
    git(['commit', '-m', `Keadaan sebelum pulih ke ${full}`]);
  }

  const safety = TAG_PREFIX + stamp() + '-sebelum-pulih';
  git(['tag', '-a', safety, '-m', `Keadaan sebelum pulih ke ${full}`]);

  const keep = git(['rev-parse', 'HEAD']);

  // Jadikan kandungan kerja sama tepat dengan versi itu,
  // kemudian rekod sebagai commit BAHARU (sejarah kekal, boleh dibatalkan).
  git(['reset', '--hard', full]);
  git(['reset', '--soft', keep]);
  git(['commit', '-m', `Pulih kepada ${full}`]);

  console.log(`\n✅ Fail dipulihkan kepada ${full}`);
  console.log(`   Keadaan sebelum ini disimpan sebagai: ${safety}`);
  console.log('   Pemulihan ini direkod sebagai commit baharu — sejarah tidak hilang.');
  console.log('   Untuk batalkan: git-push_local.bat --restore ' + safety);

  ensureBackup();
  try {
    git(['push', REMOTE, BRANCH]);
    git(['push', REMOTE, '--tags']);
    console.log('📦 Sandaran setempat dikemas kini.');
  } catch (e) {
    console.log('⚠️  Sandaran setempat tidak dikemas kini: ' + e.stderr.split('\n')[0]);
  }
  process.exit(0);
}

if (flag) die(`Arahan tidak dikenali: ${flag}\n   Cuba: git-push_local.bat --help`);

/* ---------- 4. Aliran biasa: snapshot + hantar ---------- */
assertNoGitOperation();
ensureIdentity();
ensureBackup();

git(['checkout', '-B', BRANCH], { soft: true });

git(['add', '-A']);

const staged = git(['diff', '--cached', '--name-only']);
const hasHead = !!git(['rev-parse', '--verify', 'HEAD'], { soft: true });
let committed = false;

if (staged) {
  const msg = message || 'Sandaran ' + stamp();
  git(['commit', '-m', msg]);
  committed = true;
  console.log('📝 Commit:', msg);
  console.log('   Fail berubah:\n   ' + staged.split('\n').join('\n   '));
} else if (!hasHead) {
  die('Tiada fail untuk di-commit. Pastikan projek mempunyai fail selain .gitignore.');
} else {
  console.log('ℹ️  Tiada perubahan baharu untuk di-commit.');
}

/* Tag versi: cipta jika ada commit baharu, atau jika commit semasa
   belum ada tag langsung — supaya setiap keadaan ada titik pemulihan. */
const tagged = git(['tag', '--points-at', 'HEAD', '-l', TAG_PREFIX + '*'], {
  soft: true
});
if (committed || !tagged) {
  const tag = TAG_PREFIX + stamp();
  git(['tag', '-a', tag, '-m', message || 'Sandaran ' + stamp()]);
  console.log('🏷  Versi ditanda:', tag);
}

/* ---------- 5. Hantar ke repo setempat ---------- */
try {
  git(['push', REMOTE, BRANCH]);
  git(['push', REMOTE, '--tags']);
} catch (e) {
  const err = e.stderr || '';
  if (/rejected|fetch first|non-fast-forward/i.test(err)) {
    die(
      'Repo sandaran menolak kerana sejarah berbeza.\n' +
        '   Ini biasa berlaku selepas rebase atau reset.\n' +
        '   Semak dahulu:  git-push_local.bat --list\n' +
        '   Jika pasti, kosongkan sandaran lama dan jalankan semula.'
    );
  }
  die(err);
}

const v = currentVersion();
console.log(`\n🚀 Sandaran berjaya: ${BACKUP}`);
console.log(`   Branch : ${BRANCH}`);
console.log(`   Commit : ${v.short}  ${v.subject || ''}`);
console.log(`   Versi  : ${v.tag || '(tiada tag baharu)'}`);
console.log('\n   Lihat semua versi : git-push_local.bat --list');
