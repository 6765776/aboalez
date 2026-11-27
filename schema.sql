-- شغّله مرة واحدة في Supabase > SQL Editor
create table if not exists settings(id int primary key default 1, avg_minutes int default 10);
insert into settings(id) values(1) on conflict do nothing;
create table if not exists guests(
  id uuid primary key default gen_random_uuid(),
  name text not null, phone text not null, people int default 1,
  kind text default 'waiting',            -- waiting | booking
  status text default 'waiting',          -- waiting | seated | done | cancelled
  booking_at timestamptz, room_id int,
  created_at timestamptz default now(), seated_at timestamptz, left_at timestamptz);
create table if not exists rooms(
  id int primary key, name text, status text default 'free',
  guest_id uuid references guests(id) on delete set null, since timestamptz);
insert into rooms(id,name) select i,'غرفة '||i from generate_series(1,15) i on conflict do nothing;

alter table settings enable row level security;
alter table guests enable row level security;
alter table rooms enable row level security;
create policy staff_all on settings for all to authenticated using(true) with check(true);
create policy staff_all on guests  for all to authenticated using(true) with check(true);
create policy staff_all on rooms   for all to authenticated using(true) with check(true);

create or replace function seat_guest(p_guest uuid,p_room int) returns void language plpgsql as $$
begin
  update rooms set status='busy',guest_id=p_guest,since=now() where id=p_room and status='free';
  if not found then raise exception 'الغرفة غير متاحة'; end if;
  update guests set status='seated',room_id=p_room,seated_at=now() where id=p_guest;
end$$;

create or replace function release_room(p_room int) returns void language plpgsql as $$
declare g uuid;
begin
  select guest_id into g from rooms where id=p_room;
  update guests set status='done',left_at=now() where id=g;
  update rooms set status='free',guest_id=null,since=null where id=p_room;
end$$;

-- العميل يستعلم برقمه فقط ولا يرى أي بيانات لغيره
create or replace function customer_status(p_phone text) returns json
language plpgsql security definer set search_path=public as $$
declare g guests; ahead int; m int; nm text;
begin
  select * into g from guests
   where phone=p_phone and status in('waiting','seated')
     and (created_at>now()-interval '1 day' or booking_at>now()-interval '1 day')
   order by created_at desc limit 1;
  if not found then return json_build_object('found',false); end if;
  nm:=split_part(g.name,' ',1);
  select avg_minutes into m from settings where id=1;
  if g.status='seated' then
    return json_build_object('found',true,'status','seated','name',nm,'room',(select name from rooms where id=g.room_id));
  elsif g.kind='booking' then
    return json_build_object('found',true,'status','booking','name',nm,'booking_at',g.booking_at);
  end if;
  select count(*) into ahead from guests where status='waiting' and kind='waiting' and created_at<g.created_at;
  return json_build_object('found',true,'status','waiting','name',nm,'ahead',ahead,'eta',ahead*m);
end$$;
grant execute on function customer_status(text) to anon;

alter publication supabase_realtime add table guests, rooms;
-- ثم: Authentication > Users > Add user (حساب موظف الاستقبال)
