-- Role pre-assignment by verified e-mail without a human author (set up by the platform owner
-- directly in the database). The person gets the role on their first sign-in with that verified
-- address; nothing is granted from an address typed into a form.
set search_path = qauym, public;

alter table invitations alter column invited_by drop not null;
alter table invitations add column invitee_name text check (invitee_name is null or char_length(invitee_name) <= 120);
