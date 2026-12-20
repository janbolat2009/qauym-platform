'use server';

import { act, bool, opt, str, type ActionResult } from '@/server/action';
import {
  addDepartmentMember, addDepartmentResource, cancelDepartmentEvent, commentTask, createDepartmentEvent, createDepartmentTask, createPersonalTask, createProject,
  deleteDepartmentAnnouncement, deleteDepartmentResource, deleteProject, deleteTask, publishDepartmentAnnouncement, removeDepartmentMember,
  setProjectStatus, updateTask, updateTaskStatus,
} from '@/server/domain/departments';

type Prev = ActionResult;
const base = (slug: string) => `/app/departments/${slug}`;

function taskInput(fd: FormData) {
  return {
    title: str(fd, 'title'), description: str(fd, 'description'), assigneeId: str(fd, 'assigneeId'), projectId: str(fd, 'projectId'),
    dueDate: str(fd, 'dueDate'), priority: (str(fd, 'priority') || 'normal') as 'normal',
  };
}

// ───────────── Team ─────────────
export async function addMemberAction(slug: string, _p: Prev, fd: FormData) {
  return act(({ q, actor }) => addDepartmentMember(q, actor, slug, {
    userId: str(fd, 'userId'), role: (str(fd, 'role') || 'staff') as 'staff', title: str(fd, 'title'),
  }), { success: 'Состав департамента обновлён', revalidate: base(slug) });
}

export async function removeMemberAction(slug: string, membershipId: string, _p: Prev, _fd: FormData) {
  return act(({ q, actor }) => removeDepartmentMember(q, actor, slug, membershipId), { success: 'Сотрудник выведен из департамента', revalidate: base(slug) });
}

// ───────────── Tasks ─────────────
export async function createTaskAction(slug: string, _p: Prev, fd: FormData) {
  return act(({ q, actor }) => createDepartmentTask(q, actor, slug, taskInput(fd)), {
    success: 'Задача создана', revalidate: [base(slug), '/app/tasks'],
  });
}

export async function createPersonalTaskAction(_p: Prev, fd: FormData) {
  return act(({ q, actor }) => createPersonalTask(q, actor, {
    title: str(fd, 'title'), description: str(fd, 'description'), dueDate: str(fd, 'dueDate'), priority: (str(fd, 'priority') || 'normal') as 'normal',
  }), { success: 'Задача добавлена', revalidate: ['/app/tasks', '/app'] });
}

export async function taskStatusAction(id: string, _p: Prev, fd: FormData) {
  return act(async ({ q, actor }) => updateTaskStatus(q, actor, id, str(fd, 'status')), {
    success: 'Статус обновлён', revalidate: ['/app/tasks', '/app/departments', '/app/org'],
  });
}

export async function updateTaskAction(id: string, _p: Prev, fd: FormData) {
  return act(({ q, actor }) => updateTask(q, actor, id, taskInput(fd)), { success: 'Изменения сохранены', revalidate: ['/app/tasks', '/app/departments', '/app/org'] });
}

export async function deleteTaskAction(id: string, back: string, _p: Prev, _fd: FormData) {
  return act(({ q, actor }) => deleteTask(q, actor, id), { revalidate: ['/app/departments', '/app/org', '/app/tasks'], redirectTo: () => back });
}

export async function commentTaskAction(id: string, _p: Prev, fd: FormData) {
  return act(({ q, actor }) => commentTask(q, actor, id, str(fd, 'body')), { success: 'Комментарий добавлен', revalidate: `/app/tasks/${id}` });
}

// ───────────── Projects ─────────────
export async function createProjectAction(slug: string, _p: Prev, fd: FormData) {
  return act(({ q, actor }) => createProject(q, actor, slug, {
    title: str(fd, 'title'), description: str(fd, 'description'), leadId: str(fd, 'leadId'), startsOn: str(fd, 'startsOn'), dueOn: str(fd, 'dueOn'),
    status: (str(fd, 'status') || 'planned') as 'planned',
  }), { success: 'Проект создан', revalidate: base(slug) });
}

export async function projectStatusAction(slug: string, projectId: string, _p: Prev, fd: FormData) {
  return act(({ q, actor }) => setProjectStatus(q, actor, slug, projectId, str(fd, 'status')), { success: 'Статус проекта обновлён', revalidate: base(slug) });
}

export async function deleteProjectAction(slug: string, projectId: string, _p: Prev, _fd: FormData) {
  return act(({ q, actor }) => deleteProject(q, actor, slug, projectId), { success: 'Проект удалён', revalidate: base(slug) });
}

// ───────────── Announcements ─────────────
export async function publishDeptAnnouncementAction(slug: string, _p: Prev, fd: FormData) {
  return act(({ q, actor }) => publishDepartmentAnnouncement(q, actor, slug, {
    title: str(fd, 'title'), body: str(fd, 'body'), pinned: bool(fd, 'pinned'),
  }), { success: 'Объявление опубликовано, команда получила уведомление', revalidate: base(slug) });
}

export async function deleteDeptAnnouncementAction(slug: string, id: string, _p: Prev, _fd: FormData) {
  return act(({ q, actor }) => deleteDepartmentAnnouncement(q, actor, slug, id), { success: 'Объявление удалено', revalidate: base(slug) });
}

// ───────────── Resources ─────────────
export async function addResourceAction(slug: string, _p: Prev, fd: FormData) {
  return act(({ q, actor }) => addDepartmentResource(q, actor, slug, {
    title: str(fd, 'title'), url: str(fd, 'url'), description: str(fd, 'description'),
  }), { success: 'Ресурс добавлен', revalidate: base(slug) });
}

export async function deleteResourceAction(slug: string, id: string, _p: Prev, _fd: FormData) {
  return act(({ q, actor }) => deleteDepartmentResource(q, actor, slug, id), { success: 'Ресурс удалён', revalidate: base(slug) });
}

// ───────────── Events ─────────────
export async function createDeptEventAction(slug: string, _p: Prev, fd: FormData) {
  const capacity = Number(str(fd, 'capacity'));
  return act(({ q, actor }) => createDepartmentEvent(q, actor, slug, {
    title: str(fd, 'title'), description: str(fd, 'description'), startLocal: str(fd, 'startLocal'),
    durationMin: Number(str(fd, 'durationMin')) || 0,
    audience: (str(fd, 'audience') || 'department') as 'department', format: (str(fd, 'format') || 'online') as 'online',
    location: str(fd, 'location'), meetingUrl: str(fd, 'meetingUrl'),
    capacity: Number.isFinite(capacity) && capacity > 0 ? capacity : undefined,
    requiresRegistration: bool(fd, 'requiresRegistration'),
  }), { success: 'Мероприятие создано', revalidate: [base(slug), '/app/calendar'] });
}

export async function cancelDeptEventAction(slug: string, id: string, _p: Prev, fd: FormData) {
  return act(({ q, actor }) => cancelDepartmentEvent(q, actor, slug, id, opt(fd, 'reason') ?? ''), { success: 'Мероприятие отменено, участники получили уведомление', revalidate: [base(slug), '/app/calendar'] });
}
