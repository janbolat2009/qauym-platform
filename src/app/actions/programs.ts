'use server';

import { act, bool, str, type ActionResult } from '@/server/action';
import { applyToProgram, createProgram, decideApplication, updateProgram, withdrawApplication } from '@/server/domain/programs';

type Prev = ActionResult;

function programInput(fd: FormData) {
  const capacity = Number(str(fd, 'capacity'));
  return {
    title: str(fd, 'title'), summary: str(fd, 'summary'), description: str(fd, 'description'), exam: str(fd, 'exam') as '',
    status: (str(fd, 'status') || 'draft') as 'draft', startsOn: str(fd, 'startsOn'), endsOn: str(fd, 'endsOn'),
    capacity: Number.isFinite(capacity) && capacity > 0 ? capacity : undefined, acceptsApplications: bool(fd, 'acceptsApplications'),
  };
}

export async function createProgramAction(_p: Prev, fd: FormData) {
  return act(({ q, actor }) => createProgram(q, actor, programInput(fd)), { redirectTo: (id) => `/app/programs/${id}`, revalidate: '/app/programs' });
}

export async function updateProgramAction(id: string, _p: Prev, fd: FormData) {
  return act(({ q, actor }) => updateProgram(q, actor, id, programInput(fd)), { success: 'Программа сохранена', revalidate: '/app/programs' });
}

export async function applyAction(programId: string, _p: Prev, fd: FormData) {
  return act(({ q, actor }) => applyToProgram(q, actor, programId, str(fd, 'motivation')), {
    success: 'Заявка отправлена. Решение придёт в уведомлениях.', revalidate: `/app/programs/${programId}`,
  });
}

export async function withdrawAction(applicationId: string, programId: string, _p: Prev, _fd: FormData) {
  return act(({ q, actor }) => withdrawApplication(q, actor, applicationId), { success: 'Заявка отозвана', revalidate: `/app/programs/${programId}` });
}

export async function decideAction(applicationId: string, programId: string, _p: Prev, fd: FormData) {
  return act(({ q, actor }) => decideApplication(q, actor, applicationId, str(fd, 'decision'), str(fd, 'note')), {
    success: 'Решение сохранено, человек получил уведомление', revalidate: `/app/programs/${programId}`,
  });
}
