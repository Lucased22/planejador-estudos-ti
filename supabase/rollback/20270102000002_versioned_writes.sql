-- Desfaz 20270102000002_versioned_writes.sql. Volte o front antes.
drop function public.save_user_profile(uuid, text, integer);
drop function public.update_study_plan(uuid, integer, text, date);
drop function public.create_subject(uuid, uuid, text, integer, integer);
drop function public.update_subject(uuid, integer, text, integer, integer, boolean);
drop function public.create_topic(uuid, uuid, text);
drop function public.update_topic(uuid, integer, text);
drop function public.save_weekly_availability(uuid, integer[], integer, integer, integer);

drop index public.subjects_plan_position_idx;
create index reviews_pending_idx on public.reviews (plan_id, due_on) where status = 'pending';
drop index public.reviews_pending_page_idx;
create index study_sessions_plan_idx on public.study_sessions (plan_id, studied_on desc, created_at desc);
drop index public.study_sessions_page_idx;
