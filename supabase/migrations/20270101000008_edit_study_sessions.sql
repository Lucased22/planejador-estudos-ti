-- Edição e exclusão de Sessões de estudo sem alterar o Bloco vinculado (RF12, RN07, RN09, RNF07)
create function public.update_study_session(
  p_id uuid,
  p_version integer,
  p_topic_id uuid,
  p_type text,
  p_studied_on date,
  p_duration_minutes integer,
  p_questions_answered integer,
  p_questions_correct integer
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_session public.study_sessions;
begin
  select s.* into v_session
  from public.study_sessions s
  join public.study_plans p on p.id = s.plan_id
  where s.id = p_id and s.user_id = auth.uid() and p.archived_at is null
  for update of s;

  if not found then
    raise exception 'Sessão não encontrada.' using errcode = 'P0002';
  end if;

  if (v_session.topic_id, v_session.type, v_session.studied_on, v_session.duration_minutes::integer,
      v_session.questions_answered, v_session.questions_correct)
    is not distinct from
     (p_topic_id, p_type, p_studied_on, p_duration_minutes, p_questions_answered, p_questions_correct)
  then
    return;
  end if;

  if v_session.version is distinct from p_version then
    raise exception 'A Sessão mudou.' using errcode = 'PT409';
  end if;

  update public.study_sessions set
    topic_id = p_topic_id,
    type = p_type,
    studied_on = p_studied_on,
    duration_minutes = p_duration_minutes,
    questions_answered = p_questions_answered,
    questions_correct = p_questions_correct
  where id = p_id;
end;
$$;

create function public.delete_study_session(p_id uuid, p_version integer)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_session public.study_sessions;
begin
  select s.* into v_session
  from public.study_sessions s
  join public.study_plans p on p.id = s.plan_id
  where s.id = p_id and s.user_id = auth.uid() and p.archived_at is null
  for update of s;

  if not found then
    if exists (select 1 from public.study_sessions where id = p_id and user_id = auth.uid()) then
      raise exception 'Plano não encontrado.' using errcode = 'P0002';
    end if;
    return;
  end if;

  if v_session.version is distinct from p_version then
    raise exception 'A Sessão mudou.' using errcode = 'PT409';
  end if;

  delete from public.study_sessions where id = p_id;
end;
$$;

revoke all on function public.update_study_session(
  uuid, integer, uuid, text, date, integer, integer, integer
) from public, anon;
grant execute on function public.update_study_session(
  uuid, integer, uuid, text, date, integer, integer, integer
) to authenticated;
revoke all on function public.delete_study_session(uuid, integer) from public, anon;
grant execute on function public.delete_study_session(uuid, integer) to authenticated;
