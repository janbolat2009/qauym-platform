'use server';

import { act, bool, num, opt, str, type ActionResult } from '@/server/action';
import { kzWeekStart } from '@/lib/time';
import { closeAssignment, issueAssignment, savePlan } from '@/server/domain/assignments';
import { addEventResource, cancelEvent, createEvent, markAttendance, rescheduleEvent, setMeetingUrl, completeMeeting } from '@/server/domain/events';
import { createLesson } from '@/server/domain/lessons';
import { createCycle, submitReport } from '@/server/domain/reports';
import { awardPodPoints } from '@/server/domain/pod-points';
import { addMember, archivePod, assignMentor, createPod, endMentor, removeMember, transferMember } from '@/server/domain/pods';
import { archiveFeedback } from '@/server/domain/support';
import {
  assignOrgRole, commentTask, createTask, publishAnnouncement, removeDepartmentMember, revokeOrgRole, setDepartmentMember, updateTaskStatus,
} from '@/server/domain/org';
import type { DeptSlug, OrgRole } from '@/server/authz';

type Prev = ActionResult;

function materials(fd: FormData) {
  const labels = fd.getAll('matLabel').map(String);
  const urls = fd.getAll('matUrl').map(String);
  return urls.map((url, i) => ({ label: labels[i]?.trim() || 'Материал', url: url.trim() })).filter((m) => m.url);
}

// ───────────── Mentor: plans, assignments, meetings, reports ─────────────
export async function savePlanAction(podId: string, _p: Prev, fd: FormData) {
  const publish = str(fd, 'intent') === 'publish';
  return act(({ q, actor }) => savePlan(q, actor, {
    podId, weekStart: kzWeekStart(str(fd, 'weekStart') || undefined), title: str(fd, 'title'), body: str(fd, 'body'), publish,
  }), { success: publish ? 'План опубликован — участники получили уведомление' : 'Черновик сохранён', revalidate: `/app/mentor/${podId}` });
}

export async function issueAssignmentAction(podId: string, _p: Prev, fd: FormData) {
  return act(({ q, actor }) => issueAssignment(q, actor, {
    podId, title: str(fd, 'title'), description: str(fd, 'description'), dueLocal: str(fd, 'dueLocal'), materials: materials(fd),
  }), { success: (r) => `Задание выдано ${r.recipientCount} участникам`, revalidate: `/app/mentor/${podId}` });
}

export async function closeAssignmentAction(id: string, path: string, _p: Prev, _fd: FormData) {
  return act(({ q, actor }) => closeAssignment(q, actor, id), { success: 'Приём работ закрыт', revalidate: path });
}

export async function createMeetingAction(podId: string | null, _p: Prev, fd: FormData) {
  return act(({ q, actor }) => createEvent(q, actor, {
    kind: (str(fd, 'kind') || (podId ? 'pod_meeting' : 'general')) as 'pod_meeting',
    title: str(fd, 'title'), description: str(fd, 'description'),
    podId: podId ?? undefined, exam: (opt(fd, 'exam') as 'SAT' | undefined),
    audience: podId ? 'pod' : ((str(fd, 'audience') || 'all') as 'all'),
    startLocal: str(fd, 'startLocal'), durationMin: num(fd, 'durationMin'),
    meetingUrl: opt(fd, 'meetingUrl'), requiresRegistration: bool(fd, 'requiresRegistration'),
    meetingFormat: opt(fd,'meetingFormat') as 'online'|'offline'|undefined,location:opt(fd,'location'),
  }), { success: 'Событие создано, участники получили уведомление', revalidate: podId ? `/app/mentor/${podId}` : '/app/org/events' });
}
export async function completeMeetingAction(id:string,_p:Prev,_fd:FormData) {
  return act(({q,actor})=>completeMeeting(q,actor,id),{success:'Встреча отмечена проведённой',revalidate:['/app/mentor','/app/calendar','/app']});
}

export async function meetingUrlAction(eventId: string, path: string, _p: Prev, fd: FormData) {
  return act(({ q, actor }) => setMeetingUrl(q, actor, eventId, str(fd, 'meetingUrl')), { success: 'Ссылка сохранена', revalidate: path });
}

export async function cancelMeetingAction(eventId: string, path: string, _p: Prev, fd: FormData) {
  return act(({ q, actor }) => cancelEvent(q, actor, eventId, str(fd, 'reason')), { success: 'Событие отменено, напоминания остановлены', revalidate: path });
}

export async function rescheduleMeetingAction(eventId: string, _p: Prev, fd: FormData) {
  return act(({ q, actor }) => rescheduleEvent(q, actor, eventId, str(fd, 'startLocal'), num(fd, 'durationMin')), {
    redirectTo: (ev) => (ev.pod_id ? `/app/mentor/${ev.pod_id}/meetings/${ev.id}` : `/app/calendar/${ev.id}`), revalidate: '/app',
  });
}

export async function attendanceAction(eventId: string, path: string, _p: Prev, fd: FormData) {
  const marks = fd.getAll('userId').map(String).map((userId) => ({ userId, status: str(fd, `status-${userId}`) || 'unmarked' }));
  return act(({ q, actor }) => markAttendance(q, actor, eventId, marks), { success: 'Посещаемость сохранена', revalidate: path });
}

export async function resourceAction(eventId: string, path: string, _p: Prev, fd: FormData) {
  return act(({ q, actor }) => addEventResource(q, actor, eventId, str(fd, 'title'), str(fd, 'url')), { success: 'Материал добавлен', revalidate: path });
}

export async function lessonAction(_p: Prev, fd: FormData) {
  return act(({ q, actor }) => createLesson(q, actor, {
    title: str(fd, 'title'), description: str(fd, 'description'), exam: str(fd, 'exam') as 'SAT', section: str(fd, 'section'), topic: str(fd, 'topic'),
    kind: (str(fd, 'kind') || 'recording') as 'recording', videoUrl: opt(fd, 'videoUrl'), audience: str(fd, 'audience') as 'pod',
    podId: str(fd, 'podId'), eventId: str(fd, 'eventId'), durationMin: opt(fd, 'durationMin') as unknown as number | undefined,
    resources: materials(fd).map((m) => ({ title: m.label, url: m.url })),
  }), { redirectTo: (id) => `/app/lessons/${id}`, revalidate: '/app/lessons' });
}

export async function reportAction(cycleId: string, podId: string, _p: Prev, fd: FormData) {
  return act(({ q, actor }) => submitReport(q, actor, cycleId, podId, {
    done: str(fd, 'done'), meetings: str(fd, 'meetings'), attendanceNotes: str(fd, 'attendanceNotes'), problems: str(fd, 'problems'), helpNeeded: str(fd, 'helpNeeded'),
  }), { success: (r) => (r.is_late ? `Отчёт сохранён (версия ${r.version}), отмечен как поздний` : `Отчёт сохранён (версия ${r.version})`), revalidate: `/app/mentor/${podId}` });
}

export async function awardPodPointsAction(podId: string, _p: Prev, fd: FormData) {
  return act(({q,actor}) => awardPodPoints(q,actor,podId,{id:str(fd,'requestId'),userId:str(fd,'userId'),points:num(fd,'points'),reason:str(fd,'reason')}),{success:'Баллы начислены',revalidate:['/app/mentor/'+podId,'/app/leaderboard','/app/pods/'+podId]});
}

// ───────────── Operations ─────────────
export async function createPodAction(_p: Prev, fd: FormData) {
  return act(({ q, actor }) => createPod(q, actor, { exam: str(fd, 'exam'), number: num(fd, 'number'), description: str(fd, 'description') }), {
    redirectTo: (p) => `/app/ops/pods/${p.id}`, revalidate: '/app/ops',
  });
}

export async function archivePodAction(podId: string, _p: Prev, fd: FormData) {
  return act(({ q, actor }) => archivePod(q, actor, podId, str(fd, 'reason')), { success: 'Pod перенесён в архив', revalidate: '/app/ops' });
}

export async function addMemberAction(podId: string, _p: Prev, fd: FormData) {
  return act(({ q, actor }) => addMember(q, actor, podId, str(fd, 'userId'), str(fd, 'reason')), { success: 'Участник добавлен', revalidate: `/app/ops/pods/${podId}` });
}

export async function assignParticipantAction(userId: string, _p: Prev, fd: FormData) {
  return act(({q,actor}) => addMember(q, actor, str(fd, 'podId'), userId, str(fd, 'reason')), {
    success: 'Участник добавлен в Pod', revalidate: ['/app/ops/people','/app/ops/pods','/app/ops'],
  });
}

export async function removeMemberAction(podId: string, userId: string, _p: Prev, fd: FormData) {
  return act(({ q, actor }) => removeMember(q, actor, podId, userId, str(fd, 'reason') || 'Исключён Operations'), { success: 'Участник выведен из Pod', revalidate: `/app/ops/pods/${podId}` });
}

export async function transferAction(fromPodId: string, _p: Prev, fd: FormData) {
  return act(({ q, actor }) => transferMember(q, actor, fromPodId, str(fd, 'toPodId'), str(fd, 'userId'), str(fd, 'reason')), {
    success: 'Перевод выполнен. История в прежнем Pod сохранена.', revalidate: '/app/ops',
  });
}

export async function assignMentorAction(podId: string, _p: Prev, fd: FormData) {
  return act(({ q, actor }) => assignMentor(q, actor, podId, str(fd, 'mentorId'), str(fd, 'reason')), { success: 'Ментор назначен', revalidate: '/app/ops' });
}

export async function endMentorAction(podId: string, _p: Prev, fd: FormData) {
  return act(({ q, actor }) => endMentor(q, actor, podId, str(fd, 'reason') || 'Снят Operations'), { success: 'Ментор снят', revalidate: '/app/ops' });
}

export async function createCycleAction(_p: Prev, fd: FormData) {
  return act(({ q, actor }) => createCycle(q, actor, str(fd, 'startsOn')), { success: 'Сбор отчётов открыт, менторы получили уведомление', revalidate: '/app/ops/reports' });
}

export async function archiveFeedbackAction(id: string, _p: Prev, _fd: FormData) {
  return act(({ q, actor }) => archiveFeedback(q, actor, id), { success: 'Отзыв в архиве', revalidate: '/app/ops/feedback' });
}


// ───────────── Organisation ─────────────
export async function createTaskAction(_p: Prev, fd: FormData) {
  return act(({ q, actor }) => createTask(q, actor, {
    departmentSlug: str(fd, 'departmentSlug'), title: str(fd, 'title'), description: str(fd, 'description'), assigneeId: str(fd, 'assigneeId'), dueDate: str(fd, 'dueDate'),
  }), { redirectTo: (id) => `/app/org/tasks/${id}`, revalidate: '/app/org' });
}

export async function taskStatusAction(id: string, _p: Prev, fd: FormData) {
  return act(({ q, actor }) => updateTaskStatus(q, actor, id, str(fd, 'status')), { success: 'Статус обновлён', revalidate: '/app/org' });
}

export async function taskCommentAction(id: string, _p: Prev, fd: FormData) {
  return act(({ q, actor }) => commentTask(q, actor, id, str(fd, 'body')), { success: 'Комментарий добавлен', revalidate: `/app/org/tasks/${id}` });
}

export async function announcementAction(_p: Prev, fd: FormData) {
  return act(({ q, actor }) => publishAnnouncement(q, actor, {
    title: str(fd, 'title'), body: str(fd, 'body'), audience: (str(fd, 'audience') || 'all') as 'all', exam: opt(fd, 'exam') as 'SAT' | undefined, podId: str(fd, 'podId'),
  }), { success: 'Объявление опубликовано', revalidate: '/app' });
}

export async function assignRoleAction(_p: Prev, fd: FormData) {
  return act(({ q, actor }) => assignOrgRole(q, actor, str(fd, 'userId'), str(fd, 'role') as OrgRole, str(fd, 'note')), { success: 'Роль назначена', revalidate: '/app/org/roles' });
}

export async function revokeRoleAction(id: string, _p: Prev, _fd: FormData) {
  return act(({ q, actor }) => revokeOrgRole(q, actor, id), { success: 'Роль снята', revalidate: '/app/org/roles' });
}

export async function deptMemberAction(slug: string, _p: Prev, fd: FormData) {
  return act(({ q, actor }) => setDepartmentMember(q, actor, slug as DeptSlug, str(fd, 'userId'), (str(fd, 'role') || 'staff') as 'staff', str(fd, 'title')), {
    success: 'Состав отдела обновлён', revalidate: `/app/org/departments/${slug}`,
  });
}

export async function removeDeptMemberAction(slug: string, membershipId: string, _p: Prev, _fd: FormData) {
  return act(({ q, actor }) => removeDepartmentMember(q, actor, membershipId), { success: 'Сотрудник выведен из отдела', revalidate: `/app/org/departments/${slug}` });
}
