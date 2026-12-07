#!/usr/bin/env bash
# Runs schema.sql in a throwaway Postgres (with stand-ins for Supabase's auth/storage) and checks the access rules.
# Usage: bash supabase/test.sh   (needs docker)
set -euo pipefail
cd "$(dirname "$0")"
c=agbi-rules-test
docker rm -f $c >/dev/null 2>&1 || true
docker run -d --name $c -e POSTGRES_PASSWORD=test postgres:16-alpine >/dev/null
trap 'docker rm -f $c >/dev/null' EXIT
until docker exec $c pg_isready -h 127.0.0.1 -U postgres >/dev/null 2>&1; do sleep 0.5; done
run() { docker exec -i $c psql -h 127.0.0.1 -U postgres -v ON_ERROR_STOP=1 -q "$@"; }

run <<'SQL'
create role anon nologin;
create role authenticated nologin;
create schema auth;
create table auth.users (id uuid primary key);
create function auth.uid() returns uuid language sql stable as
  $$ select nullif(current_setting('test.uid', true), '')::uuid $$;
create schema storage;
create table storage.buckets (id text primary key, name text, public bool, file_size_limit int, allowed_mime_types text[]);
create table storage.objects (bucket_id text);
alter table storage.objects enable row level security;
grant usage on schema storage to anon, authenticated;
grant insert on storage.objects to anon, authenticated;
grant usage on schema public, auth to anon, authenticated;
-- Supabase grants everything by default; the schema must take it back.
alter default privileges in schema public grant all on tables to anon, authenticated;
SQL

run < schema.sql

run <<'SQL'
insert into auth.users values ('00000000-0000-0000-0000-00000000000a'), ('00000000-0000-0000-0000-00000000000b');
insert into public.admins values ('00000000-0000-0000-0000-00000000000a');
insert into public.programs (id, title, published, fields) values
 ('10000000-0000-0000-0000-000000000001', 'Open', true,
  '[{"id":"q1","type":"choice","label":"Year","required":true,"options":["1","2"]},
    {"id":"q2","type":"checkboxes","label":"Tracks","options":["AI","IoT"]},
    {"id":"t","type":"text","label":"Just a note"}]'),
 ('10000000-0000-0000-0000-000000000002', 'Draft', false, '[]');
insert into public.programs (id, title, published, starts_on) values
 ('10000000-0000-0000-0000-000000000003', 'Past', true, '2000-01-01');

-- expect(sql): the statement must fail
create function public.expect(q text) returns void language plpgsql as $$
begin
  begin execute q; exception when others then raise notice 'ok  blocked: %', sqlerrm; return; end;
  raise exception 'FAIL, was allowed: %', q;
end $$;
create function public.same(got bigint, want bigint, what text) returns void language plpgsql as $$
begin
  if got is distinct from want then raise exception 'FAIL %: got %, want %', what, got, want; end if;
  raise notice 'ok  %', what;
end $$;

set role anon;
insert into public.registrations (program_id, name, email, phone, answers) values
 ('10000000-0000-0000-0000-000000000001', 'Asha', 'Asha@Example.com', '9999999999', '{"q1":"2","q2":["AI"],"junk":"x"}');
select expect($q$select * from public.registrations$q$);
select expect($q$select * from public.admins$q$);
select same((select count(*) from public.programs), 2, 'anon sees only published programs');
select expect($q$insert into public.programs (title) values ('x')$q$);
select expect($q$insert into public.registrations (program_id,name,email,phone,answers) values ('10000000-0000-0000-0000-000000000002','a','a@b.co','9999999999','{}')$q$);
select expect($q$insert into public.registrations (program_id,name,email,phone,answers) values ('10000000-0000-0000-0000-000000000003','a','a@b.co','9999999999','{}')$q$);
select expect($q$insert into public.registrations (program_id,name,email,phone,answers) values ('10000000-0000-0000-0000-000000000001','a','b@b.co','9999999999','{}')$q$);
select expect($q$insert into public.registrations (program_id,name,email,phone,answers) values ('10000000-0000-0000-0000-000000000001','a','b@b.co','9999999999','{"q1":"7"}')$q$);
select expect($q$insert into public.registrations (program_id,name,email,phone,answers) values ('10000000-0000-0000-0000-000000000001','a','b@b.co','9999999999','{"q1":"1","q2":["Hack"]}')$q$);
select expect($q$insert into public.registrations (program_id,name,email,phone,answers) values ('10000000-0000-0000-0000-000000000001','a','asha@example.com','9999999999','{"q1":"1"}')$q$);
select expect($q$insert into public.registrations (id,program_id,name,email,phone) values (gen_random_uuid(),'10000000-0000-0000-0000-000000000001','a','c@b.co','9999999999')$q$);

set role authenticated;
set test.uid = '00000000-0000-0000-0000-00000000000b';  -- signed up, but not an admin
select same((select count(*) from public.registrations), 0, 'non-admin reads no registrations');
select same((select count(*) from public.programs), 2, 'non-admin sees no drafts');
select expect($q$insert into public.programs (title) values ('x')$q$);
select expect($q$insert into public.admins values ('00000000-0000-0000-0000-00000000000b')$q$);
select expect($q$insert into storage.objects values ('posters')$q$);

set test.uid = '00000000-0000-0000-0000-00000000000a';  -- admin
select same((select count(*) from public.registrations), 1, 'admin reads registrations');
insert into storage.objects values ('posters');  -- admin may upload
select same((select count(*) from public.programs), 3, 'admin sees drafts');
insert into public.programs (title) values ('New');
select same((select count(*) from public.registrations where email = 'asha@example.com'
  and answers = '[{"label":"Year","value":"2"},{"label":"Tracks","value":["AI"]}]'), 1, 'answers stored with labels, junk dropped');
select expect($q$delete from public.programs where id = '10000000-0000-0000-0000-000000000001'$q$);
SQL
echo "ALL RULE CHECKS PASSED"
