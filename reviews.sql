-- شغّله بعد schema.sql (مرة واحدة، آمن للإعادة)
create table if not exists reviews(
  id uuid primary key default gen_random_uuid(),
  customer_id uuid not null, visit_id uuid unique,
  food int, service int, clean int, comment text,
  status text default 'published', reply text, created_at timestamptz default now());
alter table reviews enable row level security;
drop policy if exists ae_staff_read on reviews;
create policy ae_staff_read on reviews for select to authenticated using (is_staff());

create or replace function submit_review(p_phone text,p_food int,p_service int,p_clean int,p_comment text) returns json
language plpgsql security definer set search_path=public as $$
declare c uuid; v uuid;
begin
  if least(p_food,p_service,p_clean)<1 or greatest(p_food,p_service,p_clean)>5 then return json_build_object('ok',false,'msg','اختر النجوم لكل بند'); end if;
  select id into c from customers where regexp_replace(phone,'\D','','g')=p_phone limit 1;
  select id into v from visits where customer_id=c and check_in>now()-interval '3 days'
    and not exists(select 1 from reviews r where r.visit_id=visits.id) order by check_in desc limit 1;
  if v is null then return json_build_object('ok',false,'msg','التقييم متاح لمن زارنا فعلاً (آخر ٣ أيام) ولمرة لكل زيارة 🤍'); end if;
  insert into reviews(customer_id,visit_id,food,service,clean,comment) values(c,v,p_food,p_service,p_clean,left(coalesce(p_comment,''),500));
  return json_build_object('ok',true);
end$$;

create or replace function public_reviews() returns json language sql security definer set search_path=public as $$
  select json_build_object('count',count(*),'food',round(avg(food),1),'service',round(avg(service),1),'clean',round(avg(clean),1),
   'items',(select coalesce(json_agg(t),'[]'::json) from (
      select split_part(c.full_name,' ',1) as name, round((r.food+r.service+r.clean)/3.0,1) as overall, r.comment, r.reply, r.created_at as at
      from reviews r join customers c on c.id=r.customer_id where r.status='published' order by r.created_at desc limit 20) t))
  from reviews where status='published'
$$;
grant execute on function submit_review(text,int,int,int,text), public_reviews() to anon, authenticated;

create or replace function staff_reviews() returns json language plpgsql security definer set search_path=public as $$
begin
  perform chk(true);
  return (select coalesce(json_agg(t),'[]'::json) from (
    select r.id,c.full_name as name,c.phone,r.food,r.service,r.clean,r.comment,r.status,r.reply,r.created_at
    from reviews r join customers c on c.id=r.customer_id order by r.created_at desc limit 100) t);
end$$;
create or replace function hide_review(p uuid,p_hide boolean) returns void language plpgsql security definer set search_path=public as $$
begin perform chk(true); update reviews set status=case when p_hide then 'hidden' else 'published' end where id=p; end$$;
create or replace function reply_review(p uuid,p_text text) returns void language plpgsql security definer set search_path=public as $$
begin perform chk(true); update reviews set reply=left(p_text,300) where id=p; end$$;
notify pgrst, 'reload schema';
