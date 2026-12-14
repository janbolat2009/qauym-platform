import Link from 'next/link';
import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { Download, FileSpreadsheet, Search, Upload } from 'lucide-react';
import { staffCtx, isUuid, orNotFound } from '@/server/page';
import { can, EXAMS } from '@/server/authz';
import { BANK_KINDS, bankByKind, columnsFor, getBatch, listBatches, listEntries, type BankKind, type ImportRow } from '@/server/domain/banks';
import {
  addEntryAction, batchRowAction, clearBankAction, commitBatchAction, deleteEntryAction, discardBatchAction, editQuestionAction, uploadBankAction,
} from '@/app/actions/banks';
import { OpsTabs } from '@/components/ops-tabs';
import { ActionForm, ConfirmSubmit, SubmitButton } from '@/components/forms';
import { Dialog } from '@/components/client';
import { Badge, Card, EmptyState, ExamBadge, PageHeader, TextArea, TextField } from '@/components/ui';
import { Notice } from '@/components/staff-ui';
import { formatDate, formatDateTime } from '@/lib/time';

export const metadata: Metadata = { title: 'Банк · Operations' };
export const dynamic = 'force-dynamic';

const LETTERS = ['A', 'B', 'C', 'D', 'E', 'F'];
const LONG = new Set(['question', 'explanation', 'definition', 'example','translation']);
const BATCH_STATUS: Record<string, string> = { preview: 'Предпросмотр', committed: 'Импортирован', discarded: 'Отменён', deleted: 'Удалён' };

function EntryFields({ kind, values = {} }: { kind: BankKind; values?: Record<string, string> }) {
  return (
    <div className="grid gap-3 sm:grid-cols-2">
      {columnsFor(kind).map((c) => LONG.has(c)
        ? <TextArea key={c} className="sm:col-span-2" label={c} name={c} rows={c === 'question' ? 4 : 2} defaultValue={values[c] ?? ''} />
        : <TextField key={c} label={c} name={c} defaultValue={values[c] ?? ''} type={c === 'publish_date' ? 'date' : 'text'}
            hint={c === 'correct' ? 'Буква A–F' : c === 'exam' ? EXAMS.join(' / ') : undefined} />)}
    </div>
  );
}

export default async function BankPage({ params, searchParams }: PageProps<'/app/ops/banks/[kind]'>) {
  const { kind: raw } = await params;
  if (!BANK_KINDS.includes(raw as BankKind)) notFound();
  const kind = raw as BankKind;
  const sp = await searchParams;
  const { actor, db } = await staffCtx((a) => can(a, 'ops.banks.manage'));
  const bank = await bankByKind(db, kind);
  const path = `/app/ops/banks/${kind}`;
  const batchId = typeof sp.batch === 'string' && isUuid(sp.batch) ? sp.batch : null;

  const header = (
    <>
      <PageHeader title={bank.title} back={{ href: '/app/ops/banks', label: 'Все банки' }}
        actions={
          <div className="flex flex-wrap gap-2">
            <a className="btn btn-secondary" href={`/api/ops/banks/${kind}/template`}><FileSpreadsheet className="size-4" aria-hidden /> Шаблон Excel</a>
            <a className="btn btn-secondary" href={`/api/ops/banks/${kind}/export`}><Download className="size-4" aria-hidden /> Экспорт</a>
          </div>
        } />
      <OpsTabs />
    </>
  );

  if (batchId) {
    const b = await orNotFound(getBatch(db, actor, batchId));
    if (b.kind !== kind) notFound();
    const rows = b.rows as ImportRow[];
    const errors = rows.filter((r) => !r.excluded && r.errors.length);
    const excluded = rows.filter((r) => r.excluded);
    const ready = rows.filter((r) => !r.excluded && !r.errors.length);
    const preview = b.status === 'preview';
    return (
      <>
        {header}
        <section aria-labelledby="batch">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 id="batch" className="text-xl">Загрузка «{b.filename}»</h2>
              <p className="text-sm text-muted">{BATCH_STATUS[b.status]} · загрузил(а) {String(b.uploader ?? '—')} {formatDateTime(b.uploaded_at as Date)}</p>
            </div>
            <Link href={path} className="btn btn-ghost">← К банку</Link>
          </div>
          <dl className="mt-4 grid grid-cols-3 gap-3">
            <div className="card card-pad"><dt className="text-xs font-semibold uppercase text-subtle">Готово к импорту</dt><dd className="tabular font-display text-3xl font-extrabold text-success">{ready.length}</dd></div>
            <div className="card card-pad"><dt className="text-xs font-semibold uppercase text-subtle">С ошибками</dt><dd className="tabular font-display text-3xl font-extrabold text-danger">{errors.length}</dd></div>
            <div className="card card-pad"><dt className="text-xs font-semibold uppercase text-subtle">Исключено</dt><dd className="tabular font-display text-3xl font-extrabold">{excluded.length}</dd></div>
          </dl>
          {preview ? (
            <div className="mt-4 flex flex-wrap items-center gap-2">
              <ActionForm action={commitBatchAction.bind(null, kind, batchId)}>
                <SubmitButton disabled={errors.length > 0 || ready.length === 0} pendingLabel="Импортируем…"><Upload className="size-4" aria-hidden /> Импортировать {ready.length}</SubmitButton>
              </ActionForm>
              <ActionForm action={discardBatchAction.bind(null, kind, batchId)}><ConfirmSubmit className="btn btn-ghost" confirmLabel="Отменить загрузку">Отменить загрузку</ConfirmSubmit></ActionForm>
              {errors.length ? <p className="text-sm text-danger">Исправьте или исключите строки с ошибками — после этого импорт станет доступен.</p> : null}
            </div>
          ) : null}
        </section>

        {preview && errors.length ? (
          <section aria-labelledby="errs" className="mt-8">
            <h3 id="errs" className="text-lg">Строки с ошибками</h3>
            <ul className="mt-3 grid gap-4">
              {errors.map((r) => (
                <li key={r.row} className="card card-pad border-danger/40">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <p className="font-semibold">Строка {r.row}</p>
                    <ActionForm action={batchRowAction.bind(null, kind, batchId, r.row)}><SubmitButton name="intent" value="exclude" className="btn btn-ghost btn-sm">Исключить строку</SubmitButton></ActionForm>
                  </div>
                  <ul className="mt-2 list-disc pl-5 text-sm text-danger">{r.errors.map((e, i) => <li key={i}>{e}</li>)}</ul>
                  <ActionForm action={batchRowAction.bind(null, kind, batchId, r.row)} className="mt-4 grid gap-3">
                    <EntryFields kind={kind} values={r.data} />
                    <SubmitButton name="intent" value="save" className="btn btn-secondary justify-self-start">Сохранить исправление</SubmitButton>
                  </ActionForm>
                </li>
              ))}
            </ul>
          </section>
        ) : null}

        <section aria-labelledby="rows" className="mt-8">
          <h3 id="rows" className="text-lg">Все строки</h3>
          <div className="card mt-3 overflow-x-auto !p-0">
            <table className="table">
              <thead><tr><th scope="col">№</th><th scope="col">{kind === 'vocabulary' ? 'Слово' : 'Вопрос'}</th><th scope="col">Состояние</th><th scope="col"><span className="sr-only">Действие</span></th></tr></thead>
              <tbody>{rows.slice(0, 300).map((r) => (
                <tr key={r.row} className={r.excluded ? 'opacity-60' : undefined}>
                  <td className="tabular">{r.row}</td>
                  <td className="max-w-md text-sm">{kind === 'vocabulary' ? r.data.word : <><span className="mr-1 text-xs text-subtle">{r.data.exam} · {r.data.section}</span>{(r.data.question ?? '').slice(0, 140)}</>}</td>
                  <td>{r.excluded ? <Badge tone="neutral">Исключена</Badge> : r.errors.length ? <Badge tone="danger">Ошибок: {r.errors.length}</Badge> : <Badge tone="success">Готова</Badge>}</td>
                  <td className="text-right">{preview ? (
                    <ActionForm action={batchRowAction.bind(null, kind, batchId, r.row)}>
                      <SubmitButton name="intent" value={r.excluded ? 'include' : 'exclude'} className="btn btn-ghost btn-sm">{r.excluded ? 'Вернуть' : 'Исключить'}</SubmitButton>
                    </ActionForm>
                  ) : null}</td>
                </tr>
              ))}</tbody>
            </table>
          </div>
          {rows.length > 300 ? <p className="mt-2 text-sm text-muted">Показаны первые 300 строк из {rows.length}.</p> : null}
        </section>
      </>
    );
  }

  const search = typeof sp.q === 'string' ? sp.q : '';
  const exam = typeof sp.exam === 'string' && EXAMS.includes(sp.exam as never) ? sp.exam : '';
  const page = Math.max(0, Number(sp.page) || 0);
  const [entries, batches] = await Promise.all([listEntries(db, actor, kind, { search, exam, page }), listBatches(db, actor, kind)]);
  const qs = (p: number) => `${path}?${new URLSearchParams({ ...(search ? { q: search } : {}), ...(exam ? { exam } : {}), page: String(p) })}`;

  return (
    <>
      {header}
      {sp.imported ? <div className="mb-4"><Notice>Импорт завершён. Новые записи уже доступны.</Notice></div> : null}
      <div className="grid gap-5 lg:grid-cols-[1fr_1fr]">
        <Card as="section" aria-labelledby="upload">
          <h2 id="upload" className="text-lg">Импорт из Excel</h2>
          <p className="mt-1 text-sm text-muted">Скачайте шаблон, заполните лист «Данные» и загрузите файл .xlsx (до 2 МБ, до 1000 строк). Вы увидите предпросмотр с ошибками до записи в банк.</p>
          <ActionForm action={uploadBankAction.bind(null, kind)} className="mt-4 grid gap-3">
            <label className="grid gap-1.5 text-sm font-medium" htmlFor="file">Файл
              <input id="file" name="file" type="file" required accept=".xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" className="input file:mr-3 file:rounded-full file:border-0 file:bg-mist file:px-3 file:py-1.5 file:text-sm file:font-semibold" />
            </label>
            <SubmitButton pendingLabel="Проверяем файл…"><Upload className="size-4" aria-hidden /> Загрузить и проверить</SubmitButton>
          </ActionForm>
        </Card>
        <Card as="section" aria-labelledby="batches" className="!p-0 overflow-hidden">
          <h2 id="batches" className="px-5 pt-5 text-lg">Загрузки</h2>
          {batches.length ? (
            <ul className="mt-2 divide-y divide-line">
              {batches.map((bt) => (
                <li key={bt.id} className="flex flex-wrap items-center justify-between gap-2 px-5 py-2.5 text-sm">
                  <Link href={`${path}?batch=${bt.id}`} className="min-w-0 hover:text-forest"><span className="block truncate font-medium">{bt.filename}</span><span className="text-xs text-subtle">{formatDateTime(bt.uploaded_at)} · {bt.uploader} · строк {bt.total_rows}{bt.status === 'committed' ? `, импортировано ${bt.imported_rows}` : ''}</span></Link>
                  <span className="flex items-center gap-2">
                    <Badge tone={bt.status === 'committed' ? 'success' : bt.status === 'preview' ? 'warning' : 'neutral'}>{BATCH_STATUS[bt.status]}</Badge>
                    {bt.status === 'committed' ? (
                      <ActionForm action={discardBatchAction.bind(null, kind, bt.id)}><ConfirmSubmit className="btn btn-ghost btn-sm" confirmLabel="Удалить записи">Удалить</ConfirmSubmit></ActionForm>
                    ) : null}
                  </span>
                </li>
              ))}
            </ul>
          ) : <p className="px-5 pb-5 pt-2 text-sm text-muted">Загрузок ещё не было.</p>}
        </Card>
      </div>

      <section aria-labelledby="entries" className="mt-8">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
          <h2 id="entries" className="text-xl">Записи</h2>
          <Dialog trigger="Добавить вручную" triggerClassName="btn btn-secondary" title="Новая запись" wide>
            <ActionForm action={addEntryAction.bind(null, kind)} resetOnSuccess className="grid gap-4">
              <EntryFields kind={kind} />
              <SubmitButton>Добавить</SubmitButton>
            </ActionForm>
          </Dialog>
        </div>
        <form method="get" role="search" className="mb-4 flex flex-wrap gap-2">
          <label className="sr-only" htmlFor="bq">Поиск</label>
          <input id="bq" name="q" defaultValue={search} placeholder={kind === 'vocabulary' ? 'Поиск по слову' : 'Поиск по тексту вопроса'} className="input min-w-0 flex-1" />
          {kind !== 'vocabulary' ? (
            <>
              <label className="sr-only" htmlFor="bexam">Экзамен</label>
              <select id="bexam" name="exam" defaultValue={exam} className="input w-auto"><option value="">Все экзамены</option>{EXAMS.map((e) => <option key={e}>{e}</option>)}</select>
            </>
          ) : null}
          <button className="btn btn-secondary" type="submit"><Search className="size-4" aria-hidden /> Найти</button>
        </form>
        {entries.length ? (
          <ul className="grid gap-3">
            {entries.map((e) => kind === 'vocabulary' ? (
              <li key={e.id} className="card card-pad flex flex-wrap items-start justify-between gap-3">
                <div className="min-w-0">
                  <p className="font-display text-lg font-bold">{e.word} {e.pronunciation ? <span className="font-sans text-sm font-normal text-subtle">{e.pronunciation}</span> : null}</p>
                  <p className="text-sm">{e.definition}</p>{e.translation?<p className="text-sm">{e.translation}</p>:null}
                  <p className="mt-1 text-xs text-subtle">{e.publish_date ? `Слово дня ${formatDate(e.publish_date)}` : 'Без даты публикации'}</p>
                </div>
                <ActionForm action={deleteEntryAction.bind(null, kind, e.id)}><ConfirmSubmit className="btn btn-ghost btn-sm" confirmLabel="Удалить">Удалить</ConfirmSubmit></ActionForm>
              </li>
            ) : (
              <li key={e.id} className="card card-pad">
                <div className="flex flex-wrap items-center gap-2 text-xs text-subtle"><ExamBadge exam={e.exam} /><span>{e.section}{e.topic ? ` · ${e.topic}` : ''}</span><span>· версия {e.current_version}</span><span>· ответов {e.attempts}</span>{e.is_demo ? <Badge tone="neutral">демо</Badge> : null}</div>
                <p className="prose-plain mt-2 text-sm">{e.stem}</p>
                <ol className="mt-2 grid gap-1 text-sm sm:grid-cols-2">{(e.choices as string[]).map((c, i) => (
                  <li key={i} className={i === e.correct_index ? 'font-semibold text-success' : 'text-muted'}>{LETTERS[i]}. {c}</li>
                ))}</ol>
                <div className="mt-3 flex flex-wrap gap-2">
                  <Dialog trigger="Изменить" triggerClassName="btn btn-secondary btn-sm" title="Изменить вопрос" description="Сохранится новая версия. Ответы на прежнюю версию не меняются." wide>
                    <ActionForm action={editQuestionAction.bind(null, kind, e.id)} className="grid gap-4">
                      <EntryFields kind={kind} values={{
                        exam: e.exam, section: e.section, topic: e.topic ?? '', difficulty:e.difficulty??'', question: e.stem, explanation: e.explanation ?? '', correct: LETTERS[e.correct_index],
                        ...Object.fromEntries(LETTERS.map((l, i) => [`option_${l.toLowerCase()}`, (e.choices as string[])[i] ?? ''])),
                      }} />
                      <SubmitButton>Сохранить новую версию</SubmitButton>
                    </ActionForm>
                  </Dialog>
                  <ActionForm action={deleteEntryAction.bind(null, kind, e.id)}><ConfirmSubmit className="btn btn-ghost btn-sm" confirmLabel="Удалить из банка">Удалить</ConfirmSubmit></ActionForm>
                </div>
              </li>
            ))}
          </ul>
        ) : <EmptyState title="Записей нет" text={search || exam ? 'Ничего не найдено — измените фильтр.' : 'Загрузите Excel или добавьте запись вручную.'} />}
        <nav className="mt-4 flex justify-between" aria-label="Страницы">
          {page > 0 ? <Link className="btn btn-ghost" href={qs(page - 1)}>← Назад</Link> : <span />}
          {entries.length === 50 ? <Link className="btn btn-ghost" href={qs(page + 1)}>Дальше →</Link> : null}
        </nav>
      </section>

      <Card as="section" aria-labelledby="clear" className="mt-10 border-danger/30">
        <h2 id="clear" className="text-lg text-danger">Очистить банк</h2>
        <p className="mt-1 text-sm text-muted">Все записи будут убраны из использования. Ответы, дуэли и рейтинги сохранят свои вопросы. Будущие вопросы дня без ответов снимаются с расписания.</p>
        <ActionForm action={clearBankAction.bind(null, kind)} className="mt-3 flex flex-wrap items-end gap-3">
          <TextField label="Введите ОЧИСТИТЬ" name="confirm" required autoComplete="off" />
          <ConfirmSubmit confirmLabel="Очистить банк">Очистить</ConfirmSubmit>
        </ActionForm>
      </Card>
    </>
  );
}
