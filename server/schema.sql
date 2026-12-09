-- The Snack Tab: shared trackers. Apply with: psql "$DATABASE_URL_UNPOOLED" -f schema.sql
create table if not exists trackers (
  id text primary key,
  name text not null,
  seq bigint not null default 0,          -- bumped on every change; clients pull records with seq > theirs
  created_at timestamptz not null default now()
);
create table if not exists members (
  id text primary key,
  tracker_id text not null references trackers(id) on delete cascade,
  name text not null,
  phone text not null unique,             -- one tracker per mobile number
  role text not null check (role in ('owner', 'member')),
  access_until date,                      -- last day of access (inclusive, Sydney time); null = no end
  pass_hash text,                         -- scrypt; null until they join
  invite_hash text,                       -- sha256 of a one-time invite code
  invite_expires timestamptz,
  fails int not null default 0,
  locked_until timestamptz,
  created_at timestamptz not null default now()
);
create table if not exists sessions (
  token_hash text primary key,
  member_id text not null references members(id) on delete cascade,
  created_at timestamptz not null default now(),
  last_seen timestamptz not null default now()
);
create index if not exists sessions_member on sessions(member_id);
create table if not exists records (
  tracker_id text not null references trackers(id) on delete cascade,
  kind text not null check (kind in ('drink', 'tab', 'entry')),
  id text not null,
  data jsonb,
  deleted boolean not null default false,
  seq bigint not null,
  updated_by text,
  updated_at timestamptz not null default now(),
  primary key (tracker_id, kind, id)
);
create index if not exists records_seq on records(tracker_id, seq);
