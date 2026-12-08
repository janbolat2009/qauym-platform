'use server';

import { act, str, type ActionResult } from '@/server/action';
import { invalid } from '@/server/errors';
import {
  BANK_KINDS, MAX_IMPORT_BYTES, addQuestion, addVocab, clearBank, columnsFor, commitBatch, createImportPreview, deleteEntry, discardBatch,
  editQuestion, publishNearestNow, scheduleDaily, unscheduleDaily, updateBatchRow, type BankKind,
} from '@/server/domain/banks';

type Prev = ActionResult;

function kindOf(k: string): BankKind {
  if (!BANK_KINDS.includes(k as BankKind)) throw invalid('Неизвестный банк');
  return k as BankKind;
}

function rowData(kind: BankKind, fd: FormData) {
  const d: Record<string, string> = {};
  for (const c of columnsFor(kind)) if (fd.has(c)) d[c] = str(fd, c);
  return d;
}

const bankPath = (kind: string) => `/app/ops/banks/${kind}`;

export async function uploadBankAction(kind: string, _p: Prev, fd: FormData) {
  return act(async ({ q, actor }) => {
    const k = kindOf(kind);
    const file = fd.get('file');
    if (!(file instanceof File) || file.size === 0) throw invalid('Выберите файл .xlsx');
    if (!/\.xlsx$/i.test(file.name)) throw invalid('Нужен файл Excel в формате .xlsx');
    if (file.size > MAX_IMPORT_BYTES) throw invalid('Файл больше 2 МБ — разделите его на части');
    const id = await createImportPreview(q, actor, k, file.name, await file.arrayBuffer());
    return { id, kind: k };
  }, { redirectTo: (r) => `${bankPath(r.kind)}?batch=${r.id}`, revalidate: bankPath(kind) });
}

export async function batchRowAction(kind: string, batchId: string, row: number, _p: Prev, fd: FormData) {
  const intent = str(fd, 'intent');
  return act(async ({ q, actor }) => {
    const k = kindOf(kind);
    if (intent === 'exclude') await updateBatchRow(q, actor, batchId, row, { excluded: true });
    else if (intent === 'include') await updateBatchRow(q, actor, batchId, row, { excluded: false });
    else await updateBatchRow(q, actor, batchId, row, { data: rowData(k, fd) });
  }, { success: intent === 'exclude' ? `Строка ${row} исключена` : intent === 'include' ? `Строка ${row} возвращена` : `Строка ${row} обновлена`, revalidate: bankPath(kind) });
}

export async function commitBatchAction(kind: string, batchId: string, _p: Prev, _fd: FormData) {
  return act(({ q, actor }) => commitBatch(q, actor, batchId), {
    redirectTo: () => `${bankPath(kind)}?imported=1`, revalidate: bankPath(kind),
  });
}

export async function discardBatchAction(kind: string, batchId: string, _p: Prev, _fd: FormData) {
  return act(({ q, actor }) => discardBatch(q, actor, batchId), { success: 'Загрузка удалена', revalidate: bankPath(kind) });
}

export async function addEntryAction(kind: string, _p: Prev, fd: FormData) {
  return act(async ({ q, actor }) => {
    const k = kindOf(kind);
    if (k === 'vocabulary') await addVocab(q, actor, rowData(k, fd));
    else await addQuestion(q, actor, k, rowData(k, fd));
  }, { success: 'Запись добавлена', revalidate: bankPath(kind) });
}

export async function editQuestionAction(kind: string, questionId: string, _p: Prev, fd: FormData) {
  return act(({ q, actor }) => editQuestion(q, actor, questionId, rowData(kindOf(kind), fd)), {
    success: 'Сохранено как новая версия. Прошлые ответы остались привязаны к старой.', revalidate: bankPath(kind),
  });
}

export async function deleteEntryAction(kind: string, id: string, _p: Prev, _fd: FormData) {
  return act(({ q, actor }) => deleteEntry(q, actor, kindOf(kind), id), { success: 'Запись удалена из банка', revalidate: bankPath(kind) });
}

export async function clearBankAction(kind: string, _p: Prev, fd: FormData) {
  return act(({ q, actor }) => clearBank(q, actor, kindOf(kind), str(fd, 'confirm')), {
    success: 'Банк очищен. История ответов и дуэлей сохранена.', revalidate: bankPath(kind),
  });
}

export async function scheduleDailyAction(_p: Prev, fd: FormData) {
  return act(({ q, actor }) => scheduleDaily(q, actor, str(fd, 'exam'), str(fd, 'date'), str(fd, 'questionId')), {
    success: 'Вопрос дня запланирован', revalidate: '/app/ops/schedule',
  });
}

export async function publishNowAction(exam: string, _p: Prev, _fd: FormData) {
  return act(({ q, actor }) => publishNearestNow(q, actor, exam), { success: `Ближайший вопрос ${exam} опубликован на сегодня`, revalidate: ['/app/ops/schedule', '/app'] });
}

export async function unscheduleDailyAction(slotId: string, _p: Prev, _fd: FormData) {
  return act(({ q, actor }) => unscheduleDaily(q, actor, slotId), { success: 'Вопрос снят с расписания', revalidate: '/app/ops/schedule' });
}
