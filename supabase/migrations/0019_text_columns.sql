-- Columns without a figure. A column has either a whole figure and its source, or no figure at all; then a source is optional.
-- Safe to run twice.
alter table columns alter column source_url drop not null, alter column kind drop not null, alter column chart_spec drop not null, alter column data drop not null;
alter table columns drop constraint if exists columns_whole_figure;
alter table columns add constraint columns_whole_figure check (
  (kind is not null and chart_spec is not null and data is not null and source_url is not null)
  or (kind is null and chart_spec is null and data is null and not is_prediction));

create or replace function public.column_json(c columns, p_full boolean)
returns jsonb language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'id', c.id, 'title', c.title, 'source_url', c.source_url, 'published_at', c.published_at, 'revision', c.revision,
    'body', case when p_full then c.body end,
    'intro', left(trim(regexp_replace(regexp_replace(c.body, '(^|\n)## [^\n]*', ' ', 'g'), '\s+', ' ', 'g')), 260),
    'figure', case when c.kind is not null then
      jsonb_build_object('id', c.id, 'kind', c.kind, 'chart_spec', c.chart_spec, 'data', c.data, 'is_prediction', c.is_prediction) end,
    'writer', (select jsonb_build_object('handle', p.handle, 'name', p.display_name, 'bio', p.bio) from profiles p where p.id = c.author_id));
$$;

-- As before, and p_kind, p_spec and p_data may be null together for a column in plain text.
create or replace function public.submit_column(
  p_title text, p_body text, p_url text, p_kind figure_kind, p_spec jsonb, p_data jsonb,
  p_prediction boolean default false, p_column bigint default null
) returns bigint language plpgsql security definer set search_path = public as $$
declare
  result bigint;
  free_on timestamptz;
  link text := nullif(trim(p_url), '');
  -- JSON's own null, which some callers send, counts as none.
  spec jsonb := nullif(p_spec, 'null'::jsonb);
  points jsonb := nullif(p_data, 'null'::jsonb);
  forecast boolean := p_kind is not null and (coalesce(p_prediction, false) or p_kind = 'forecast');
begin
  if not is_columnist() then
    raise exception 'Only invited writers can submit columns' using errcode = 'insufficient_privilege';
  end if;
  if p_kind is not null and (spec is null or points is null) or p_kind is null and (spec is not null or points is not null) then
    raise exception 'The figure is not complete';
  end if;
  if p_kind is not null and link is null then
    raise exception 'A figure needs a link to its source';
  end if;
  -- One at a time for each writer, so two quick clicks can't pass the weekly limit.
  perform pg_advisory_xact_lock(hashtext('piebook.column.' || auth.uid()));
  if p_column is not null then
    update columns
       set title = trim(p_title), body = trim(p_body), source_url = link, kind = p_kind, chart_spec = spec, data = points,
           is_prediction = forecast, status = 'pending_review', revision = revision + 1, check_note = null
     where id = p_column and author_id = auth.uid() and status = 'changes_requested'
    returning id into result;
    if result is null then
      raise exception 'This column is not waiting for your changes' using errcode = 'insufficient_privilege';
    end if;
    return result;
  end if;

  select max(created_at) + interval '7 days' into free_on from columns
   where author_id = auth.uid() and status <> 'rejected' and created_at > now() - interval '7 days';
  if free_on is not null then
    raise exception 'You can submit one column a week. Your next is possible from %.', to_char(free_on at time zone 'UTC', 'FMDD FMMonth YYYY, HH24:MI "UTC"');
  end if;
  if (select count(*) from columns where author_id = auth.uid() and created_at > now() - interval '7 days') >= 3 then
    raise exception 'You have reached this week''s limit. Try again in a few days.';
  end if;
  insert into columns (author_id, title, body, source_url, kind, chart_spec, data, is_prediction)
  values (auth.uid(), trim(p_title), trim(p_body), link, p_kind, spec, points, forecast)
  returning id into result;
  return result;
end $$;
