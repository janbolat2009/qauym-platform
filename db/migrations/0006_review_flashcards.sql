set search_path = qauym, public;
create table mistake_reviews (
  attempt_id uuid primary key references attempts(id),
  selected_index int not null,
  is_correct boolean not null,
  attempts_count int not null default 1,
  reviewed_at timestamptz not null default now()
);
create table saved_words (
  user_id uuid not null references profiles(id),
  word_id uuid not null references vocabulary_entries(id),
  created_at timestamptz not null default now(),
  primary key (user_id, word_id)
);
alter table mistake_reviews enable row level security;
alter table saved_words enable row level security;
grant select on mistake_reviews,saved_words to qauym_user;
create policy mistake_review_read on mistake_reviews for select to qauym_user using (exists(select 1 from attempts a where a.id=attempt_id and a.user_id=qauym.uid()));
create policy saved_words_read on saved_words for select to qauym_user using (user_id=qauym.uid());
alter table vocabulary_entries add column translation text check (translation is null or char_length(translation)<=1000);
