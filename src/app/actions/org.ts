'use server';

import { act, bool, opt, str, type ActionResult } from '@/server/action';
import { createCrossTask, createInvitation, grantOrgRole, publishAnnouncement, revokeInvitation, revokeOrgRole } from '@/server/domain/organization';
import type { OrgRole } from '@/server/authz';

type Prev = ActionResult;

export async function crossTaskAction(_p: Prev, fd: FormData) {
  return act(({ q, actor }) => createCrossTask(q, actor, {
    title: str(fd, 'title'), description: str(fd, 'description'), assigneeId: str(fd, 'assigneeId'), dueDate: str(fd, 'dueDate'),
    priority: (str(fd, 'priority') || 'normal') as 'normal',
  }), { redirectTo: (id) => `/app/tasks/${id}`, revalidate: ['/app/org', '/app/tasks'] });
}

export async function grantRoleAction(_p: Prev, fd: FormData) {
  return act(({ q, actor }) => grantOrgRole(q, actor, {
    userId: str(fd, 'userId'), role: str(fd, 'role') as OrgRole & 'ceo', permissions: fd.getAll('permissions').map(String), note: str(fd, 'note'),
  }), { success: 'Роль назначена, человек получил уведомление', revalidate: '/app/org/people' });
}

export async function revokeRoleAction(id: string, _p: Prev, _fd: FormData) {
  return act(({ q, actor }) => revokeOrgRole(q, actor, id), { success: 'Роль снята', revalidate: '/app/org/people' });
}

export async function inviteAction(_p: Prev, fd: FormData) {
  return act(({ q, actor }) => createInvitation(q, actor, {
    email: str(fd, 'email'), orgRole: str(fd, 'orgRole') as '', permissions: fd.getAll('permissions').map(String),
    departmentSlug: str(fd, 'departmentSlug'), departmentRole: str(fd, 'departmentRole') as '', title: str(fd, 'title'), note: str(fd, 'note'),
  }), { success: 'Приглашение создано. Роль применится, когда человек войдёт с этим подтверждённым email.', revalidate: '/app/org/invitations' });
}

export async function revokeInvitationAction(id: string, _p: Prev, _fd: FormData) {
  return act(({ q, actor }) => revokeInvitation(q, actor, id), { success: 'Приглашение отозвано', revalidate: '/app/org/invitations' });
}

export async function announcementAction(_p: Prev, fd: FormData) {
  return act(({ q, actor }) => publishAnnouncement(q, actor, {
    title: str(fd, 'title'), body: str(fd, 'body'), audience: (str(fd, 'audience') || 'all') as 'all',
    exam: opt(fd, 'exam') as 'SAT' | undefined, podId: str(fd, 'podId'), pinned: bool(fd, 'pinned'),
  }), { success: 'Объявление опубликовано', revalidate: ['/app', '/app/announcements'] });
}
