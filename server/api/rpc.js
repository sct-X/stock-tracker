// The Snack Tab API: one endpoint, POST {action, ...}. Shared trackers stored in Neon Postgres.
import { neon } from '@neondatabase/serverless';
import { createHash, randomBytes, scrypt as scryptCb, timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';

const sql = neon(process.env.DATABASE_URL);
const scrypt = promisify(scryptCb);

const ORIGINS = new Set(['https://sct-x.github.io', 'http://localhost:8765', 'http://127.0.0.1:8765']);
// sha256('snacktab|' + owner code): the same owner code that sets up a phone-only copy.
const OWNER_CODE_HASH = '567d8d488b5439c8f38ce0de95444e33b506df3f1f91264a43f7eb3149d8ec9c';
const INVITE_DAYS = 14;
const KINDS = new Set(['drink', 'tab', 'entry']);

class Fail extends Error { constructor(status, code, msg, extra) { super(msg); Object.assign(this, { status, code, extra }); } }
const sha = (s) => createHash('sha256').update(s).digest('hex');
const normCode = (c) => String(c || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
const normPhone = (s) => { let d = String(s || '').replace(/\D/g, ''); if (d.startsWith('61') && d.length === 11) d = '0' + d.slice(2); return d; };
const newId = () => randomBytes(9).toString('base64url');
const str = (v, max) => typeof v === 'string' ? v.trim().replace(/\s+/g, ' ').slice(0, max) : '';
const isDate = (v) => v === null || (typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v) && !Number.isNaN(Date.parse(v + 'T00:00:00Z')));
function inviteCode() {
  const A = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789'; const b = randomBytes(8);
  let s = ''; for (let i = 0; i < 8; i++) s += A[b[i] % A.length];
  return s.slice(0, 4) + '-' + s.slice(4);
}
async function hashPass(p) { const salt = randomBytes(16); const k = await scrypt(p, salt, 32); return 's1$' + salt.toString('base64') + '$' + k.toString('base64'); }
async function checkPass(p, stored) {
  if (!stored) return false;
  const [, salt, hash] = stored.split('$');
  const k = await scrypt(p, Buffer.from(salt, 'base64'), 32);
  return timingSafeEqual(k, Buffer.from(hash, 'base64'));
}
function validPass(p) { if (typeof p !== 'string' || p.length < 6 || p.length > 64) throw new Fail(400, 'bad_input', 'Passcode needs at least 6 digits.'); return p; }
function validPhone(p) { const n = normPhone(p); if (n.length < 8 || n.length > 15) throw new Fail(400, 'bad_input', 'Enter a mobile number.'); return n; }

async function newSession(memberId) {
  const token = randomBytes(32).toString('base64url');
  await sql`insert into sessions (token_hash, member_id) values (${sha(token)}, ${memberId})`;
  return token;
}
const day = (v) => v == null ? null : v instanceof Date ? v.toISOString().slice(0, 10) : String(v).slice(0, 10);
const meOf = (m, t) => ({ id: m.id, name: m.name, phone: m.phone, role: m.role, until: day(m.access_until), tracker: { id: t.id, name: t.name } });

// Lockout shared by sign-in and join: 5 wrong tries, then 30 s doubling up to 1 hour.
async function failed(m) {
  const fails = m.fails + 1;
  const wait = fails >= 5 ? Math.min(3600, 30 * 2 ** (fails - 5)) : 0;
  await sql`update members set fails = ${fails}, locked_until = ${wait ? new Date(Date.now() + wait * 1000) : null} where id = ${m.id}`;
}
function checkLock(m) {
  if (m.locked_until && new Date(m.locked_until) > new Date()) {
    const s = Math.ceil((new Date(m.locked_until) - Date.now()) / 1000);
    throw new Fail(429, 'locked', 'Too many wrong tries. Try again in ' + (s >= 60 ? Math.ceil(s / 60) + ' min' : s + 's') + '.');
  }
}
async function findMember(phone) {
  const rows = await sql`select m.*, t.name as tracker_name, (m.access_until is not null and (now() at time zone 'Australia/Sydney')::date > m.access_until) as ended
    from members m join trackers t on t.id = m.tracker_id where m.phone = ${phone}`;
  return rows[0] || null;
}
const endedFail = (m) => new Fail(403, 'ended', 'Access ended on ' + day(m.access_until) + '.', { until: day(m.access_until) });

async function auth(req) {
  const h = req.headers.authorization || '';
  const token = h.startsWith('Bearer ') ? h.slice(7) : '';
  if (!token) throw new Fail(401, 'signed_out', 'Signed out.');
  const rows = await sql`update sessions s set last_seen = now() from members m join trackers t on t.id = m.tracker_id
    where s.token_hash = ${sha(token)} and m.id = s.member_id
    returning m.*, t.name as tracker_name, (m.access_until is not null and (now() at time zone 'Australia/Sydney')::date > m.access_until) as ended`;
  const m = rows[0];
  if (!m) throw new Fail(401, 'signed_out', 'You’ve been signed out of the shared tracker.');
  if (m.ended) throw endedFail(m);
  return m;
}
const tOf = (m) => ({ id: m.tracker_id, name: m.tracker_name });
function ownerOnly(m) { if (m.role !== 'owner') throw new Fail(403, 'not_owner', 'Only the owner can do that.'); }

const actions = {
  async create(b) {
    if (sha('snacktab|' + normCode(b.ownerCode)) !== OWNER_CODE_HASH) throw new Fail(403, 'bad_code', 'That owner code isn’t right.');
    const phone = validPhone(b.phone); const pass = validPass(b.passcode);
    const name = str(b.name, 40) || 'Owner'; const tname = str(b.trackerName, 40) || 'The Snack Tab';
    if (await findMember(phone)) throw new Fail(409, 'taken', 'That mobile number is already in a shared tracker. Sign in instead.');
    const tid = newId(), mid = newId();
    await sql.transaction([
      sql`insert into trackers (id, name) values (${tid}, ${tname})`,
      sql`insert into members (id, tracker_id, name, phone, role, pass_hash) values (${mid}, ${tid}, ${name}, ${phone}, 'owner', ${await hashPass(pass)})`,
    ]);
    const m = { id: mid, name, phone, role: 'owner', access_until: null };
    return { token: await newSession(mid), me: meOf(m, { id: tid, name: tname }) };
  },

  async login(b) {
    const phone = validPhone(b.phone);
    const m = await findMember(phone);
    if (!m || !m.pass_hash) throw new Fail(401, 'bad_login', 'That mobile number + passcode didn’t match.');
    checkLock(m);
    if (!(await checkPass(String(b.passcode || ''), m.pass_hash))) { await failed(m); throw new Fail(401, 'bad_login', 'That mobile number + passcode didn’t match.'); }
    if (m.ended) throw endedFail(m);
    await sql`update members set fails = 0, locked_until = null where id = ${m.id}`;
    return { token: await newSession(m.id), me: meOf(m, tOf(m)) };
  },

  async join(b) {
    const phone = validPhone(b.phone); const pass = validPass(b.passcode);
    const m = await findMember(phone);
    const bad = new Fail(401, 'bad_invite', 'That mobile number + invite code didn’t match. Ask the owner for a new code.');
    if (!m || !m.invite_hash) throw bad;
    checkLock(m);
    if (sha(normCode(b.invite)) !== m.invite_hash) { await failed(m); throw bad; }
    if (new Date(m.invite_expires) < new Date()) throw new Fail(401, 'bad_invite', 'That invite code has expired. Ask the owner for a new one.');
    if (m.ended) throw endedFail(m);
    // Joining again (new phone, forgotten passcode) replaces the passcode and signs out other phones.
    await sql.transaction([
      sql`update members set pass_hash = ${await hashPass(pass)}, invite_hash = null, invite_expires = null, fails = 0, locked_until = null where id = ${m.id}`,
      sql`delete from sessions where member_id = ${m.id}`,
    ]);
    return { token: await newSession(m.id), me: meOf(m, tOf(m)) };
  },

  async sync(b, req) {
    const m = await auth(req);
    const since = Number.isSafeInteger(b.since) && b.since >= 0 ? b.since : 0;
    const changes = Array.isArray(b.changes) ? b.changes : [];
    if (changes.length > 1000) throw new Fail(413, 'too_big', 'Too many changes at once.');
    const seen = new Map();
    for (const c of changes) {
      if (!c || !KINDS.has(c.kind) || typeof c.id !== 'string' || !c.id || c.id.length > 40) throw new Fail(400, 'bad_input', 'Bad change.');
      const deleted = c.deleted === true;
      const data = deleted ? null : c.data;
      if (!deleted && (!data || typeof data !== 'object' || Array.isArray(data) || JSON.stringify(data).length > 4000)) throw new Fail(400, 'bad_input', 'Bad change.');
      seen.set(c.kind + ':' + c.id, { kind: c.kind, id: c.id, data, deleted });
    }
    if (seen.size) {
      // One statement: the tracker row lock orders pushes, so a seq is never seen before an earlier one commits.
      await sql`with bump as (update trackers set seq = seq + 1 where id = ${m.tracker_id} returning seq)
        insert into records (tracker_id, kind, id, data, deleted, seq, updated_by, updated_at)
        select ${m.tracker_id}, r.kind, r.id, r.data, r.deleted, bump.seq, ${m.id}, now()
        from jsonb_to_recordset(${JSON.stringify([...seen.values()])}::jsonb) as r(kind text, id text, data jsonb, deleted boolean), bump
        on conflict (tracker_id, kind, id) do update set data = excluded.data, deleted = excluded.deleted, seq = excluded.seq,
          updated_by = excluded.updated_by, updated_at = excluded.updated_at`;
    }
    const rows = await sql`select kind, id, data, deleted, seq from records where tracker_id = ${m.tracker_id} and seq > ${since} order by seq`;
    const top = rows.length ? Number(rows[rows.length - 1].seq) : since;
    return { seq: top, records: rows.map((r) => ({ kind: r.kind, id: r.id, data: r.data, deleted: r.deleted })), me: meOf(m, tOf(m)) };
  },

  async logout(b, req) {
    const h = req.headers.authorization || '';
    if (h.startsWith('Bearer ')) await sql`delete from sessions where token_hash = ${sha(h.slice(7))}`;
    return {};
  },

  async passcode(b, req) {
    const m = await auth(req);
    checkLock(m);
    if (!(await checkPass(String(b.old || ''), m.pass_hash))) { await failed(m); throw new Fail(401, 'bad_login', 'Current passcode is wrong.'); }
    const h = req.headers.authorization.slice(7);
    await sql.transaction([
      sql`update members set pass_hash = ${await hashPass(validPass(b.new))}, fails = 0, locked_until = null where id = ${m.id}`,
      sql`delete from sessions where member_id = ${m.id} and token_hash <> ${sha(h)}`,
    ]);
    return {};
  },

  async members(b, req) {
    const m = await auth(req); ownerOnly(m);
    const rows = await sql`select m.id, m.name, m.phone, m.role, m.access_until, m.pass_hash is not null as joined, m.invite_expires,
      (select max(last_seen) from sessions s where s.member_id = m.id) as last_seen
      from members m where tracker_id = ${m.tracker_id} order by m.role desc, lower(m.name)`;
    return { members: rows.map((r) => ({ id: r.id, name: r.name, phone: r.phone, role: r.role, until: day(r.access_until), joined: r.joined, inviteExpires: r.invite_expires, lastSeen: r.last_seen })) };
  },

  async addMember(b, req) {
    const m = await auth(req); ownerOnly(m);
    const name = str(b.name, 40); if (!name) throw new Fail(400, 'bad_input', 'Give them a name.');
    const phone = validPhone(b.phone);
    const until = b.until || null; if (!isDate(until)) throw new Fail(400, 'bad_input', 'Pick a valid end date.');
    if (await findMember(phone)) throw new Fail(409, 'taken', 'That mobile number is already in a shared tracker.');
    const code = inviteCode();
    await sql`insert into members (id, tracker_id, name, phone, role, access_until, invite_hash, invite_expires)
      values (${newId()}, ${m.tracker_id}, ${name}, ${phone}, 'member', ${until}, ${sha(normCode(code))}, ${new Date(Date.now() + INVITE_DAYS * 86400000)})`;
    return { invite: code, days: INVITE_DAYS };
  },

  async invite(b, req) {
    const m = await auth(req); ownerOnly(m);
    const code = inviteCode();
    const rows = await sql`update members set invite_hash = ${sha(normCode(code))}, invite_expires = ${new Date(Date.now() + INVITE_DAYS * 86400000)}, fails = 0, locked_until = null
      where id = ${String(b.id || '')} and tracker_id = ${m.tracker_id} returning id`;
    if (!rows.length) throw new Fail(404, 'not_found', 'Not found.');
    return { invite: code, days: INVITE_DAYS };
  },

  async updateMember(b, req) {
    const m = await auth(req); ownerOnly(m);
    const name = str(b.name, 40); if (!name) throw new Fail(400, 'bad_input', 'Give them a name.');
    const until = b.until || null; if (!isDate(until)) throw new Fail(400, 'bad_input', 'Pick a valid end date.');
    const rows = await sql`update members set name = ${name}, access_until = case when role = 'owner' then null else ${until}::date end
      where id = ${String(b.id || '')} and tracker_id = ${m.tracker_id} returning id`;
    if (!rows.length) throw new Fail(404, 'not_found', 'Not found.');
    return {};
  },

  async removeMember(b, req) {
    const m = await auth(req); ownerOnly(m);
    const rows = await sql`delete from members where id = ${String(b.id || '')} and tracker_id = ${m.tracker_id} and role <> 'owner' returning id`;
    if (!rows.length) throw new Fail(404, 'not_found', 'Not found.');
    return {};
  },
};

export default async function handler(req, res) {
  const origin = req.headers.origin;
  if (origin && ORIGINS.has(origin)) {
    res.setHeader('Access-Control-Allow-Origin', origin);
    res.setHeader('Vary', 'Origin');
    res.setHeader('Access-Control-Allow-Methods', 'POST, OPTIONS');
    res.setHeader('Access-Control-Allow-Headers', 'Authorization, Content-Type');
    res.setHeader('Access-Control-Max-Age', '86400');
  }
  res.setHeader('Cache-Control', 'no-store');
  if (req.method === 'OPTIONS') return res.status(204).end();
  if (req.method !== 'POST') return res.status(405).json({ error: 'method', message: 'POST only.' });
  if (origin && !ORIGINS.has(origin)) return res.status(403).json({ error: 'origin', message: 'Not allowed.' });
  const b = req.body && typeof req.body === 'object' ? req.body : {};
  const fn = Object.prototype.hasOwnProperty.call(actions, b.action) ? actions[b.action] : null;
  if (!fn) return res.status(400).json({ error: 'bad_action', message: 'Unknown action.' });
  try {
    res.status(200).json(await fn(b, req));
  } catch (e) {
    if (e instanceof Fail) return res.status(e.status).json({ error: e.code, message: e.message, ...(e.extra || {}) });
    console.error(e);
    res.status(500).json({ error: 'server', message: 'Something went wrong on the server. Try again.' });
  }
}
