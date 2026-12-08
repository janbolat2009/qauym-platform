'use client';

import { useEffect, useRef, useState, useTransition, type FormEvent, type KeyboardEvent } from 'react';
import { Loader2, SendHorizontal, Trash2, AlertCircle } from 'lucide-react';
import clsx from 'clsx';
import { deleteMessageAction, sendMessageAction } from '@/app/actions/study';

export interface Msg { id: string; clientId: string; authorId: string; authorName: string; avatarUrl: string | null; body: string; createdAt: string; pending?: boolean; failed?: boolean }

const time = (iso: string) => new Date(new Date(iso).getTime() + 5 * 3600_000).toISOString().slice(11, 16);
const day = (iso: string) => new Date(new Date(iso).getTime() + 5 * 3600_000).toISOString().slice(0, 10);

export function Chat({ channelId, meId, initial, canModerate }: { channelId: string; meId: string; initial: Msg[]; canModerate: boolean }) {
  const [msgs, setMsgs] = useState<Msg[]>(initial);
  const [text, setText] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [, start] = useTransition();
  const listRef = useRef<HTMLOListElement>(null);
  const lastAt = useRef<string>(initial.at(-1)?.createdAt ?? '');
  const atBottom = useRef(true);

  const merge = (incoming: Msg[]) => setMsgs((cur) => {
    const byClient = new Map(cur.map((m) => [m.clientId, m]));
    for (const m of incoming) byClient.set(m.clientId, m);
    return [...byClient.values()].sort((a, b) => a.createdAt.localeCompare(b.createdAt));
  });

  useEffect(() => {
    let stop = false;
    const tick = async () => {
      if (document.hidden) return;
      try {
        const r = await fetch(`/api/chat/${channelId}?after=${encodeURIComponent(lastAt.current || new Date(Date.now() - 60_000).toISOString())}`, { cache: 'no-store' });
        if (!r.ok) return;
        const { messages } = (await r.json()) as { messages: Msg[] };
        if (!stop && messages.length) {
          lastAt.current = messages.at(-1)!.createdAt;
          merge(messages);
        }
      } catch { /* offline: next tick retries */ }
    };
    const t = setInterval(tick, 4000);
    return () => { stop = true; clearInterval(t); };
  }, [channelId]);

  useEffect(() => {
    const el = listRef.current;
    if (el && atBottom.current) el.scrollTop = el.scrollHeight;
  }, [msgs]);

  const send = (body: string, clientId = crypto.randomUUID()) => {
    const optimistic: Msg = { id: clientId, clientId, authorId: meId, authorName: 'Вы', avatarUrl: null, body, createdAt: new Date().toISOString(), pending: true };
    merge([optimistic]);
    atBottom.current = true;
    start(async () => {
      const r = await sendMessageAction(channelId, clientId, body);
      if (r?.ok && r.data?.message) {
        const m = r.data.message as Msg;
        merge([m]);
        if (m.createdAt > lastAt.current) lastAt.current = m.createdAt;
        setError(null);
      } else {
        merge([{ ...optimistic, pending: false, failed: true }]);
        setError(r?.error ?? 'Сообщение не отправлено');
      }
    });
  };

  const onSubmit = (e: FormEvent) => {
    e.preventDefault();
    const body = text.trim();
    if (!body) return;
    setText('');
    send(body);
  };
  const onKey = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); onSubmit(e); }
  };

  return (
    <div className="card flex h-[calc(100dvh-15rem)] min-h-[26rem] flex-col overflow-hidden">
      <ol ref={listRef} className="flex-1 space-y-1 overflow-y-auto p-4" aria-live="polite" aria-relevant="additions" aria-label="Сообщения"
        onScroll={(e) => { const el = e.currentTarget; atBottom.current = el.scrollHeight - el.scrollTop - el.clientHeight < 80; }}>
        {msgs.length === 0 ? <li className="py-10 text-center text-sm text-muted">Сообщений пока нет. Начните разговор!</li> : null}
        {msgs.map((m, i) => {
          const mine = m.authorId === meId;
          const prev = msgs[i - 1];
          const newDay = !prev || day(prev.createdAt) !== day(m.createdAt);
          const grouped = prev && !newDay && prev.authorId === m.authorId;
          return (
            <li key={m.clientId}>
              {newDay ? <p className="my-3 text-center text-xs font-semibold text-subtle">{day(m.createdAt).split('-').reverse().join('.')}</p> : null}
              <div className={clsx('group flex', mine ? 'justify-end' : 'justify-start', !grouped && 'mt-3')}>
                <div className={clsx('max-w-[85%] rounded-2xl px-3.5 py-2 text-sm sm:max-w-[70%]', mine ? 'bg-forest text-white' : 'bg-mist-soft text-ink', m.failed && 'ring-2 ring-danger')}>
                  {!grouped && !mine ? <p className="mb-0.5 text-xs font-semibold text-forest">{m.authorName}</p> : null}
                  <p className="prose-plain">{m.body}</p>
                  <p className={clsx('mt-0.5 flex items-center justify-end gap-1.5 text-[0.68rem]', mine ? 'text-white/70' : 'text-subtle')}>
                    {m.pending ? 'отправляется…' : m.failed ? 'не отправлено' : time(m.createdAt)}
                    {!m.pending && !m.failed && (mine || canModerate) ? (
                      <button type="button" className="opacity-0 transition-opacity focus:opacity-100 group-hover:opacity-100" aria-label="Удалить сообщение"
                        onClick={() => start(async () => { const r = await deleteMessageAction(m.id); if (r?.ok) setMsgs((cur) => cur.filter((x) => x.id !== m.id)); })}>
                        <Trash2 className="size-3.5" aria-hidden />
                      </button>
                    ) : null}
                  </p>
                  {m.failed ? <button type="button" className="mt-1 text-xs font-semibold underline" onClick={() => { setMsgs((cur) => cur.filter((x) => x.clientId !== m.clientId)); send(m.body, m.clientId); }}>Повторить</button> : null}
                </div>
              </div>
            </li>
          );
        })}
      </ol>
      {error ? <p role="alert" className="flex items-center gap-2 border-t border-line px-4 py-2 text-sm text-danger"><AlertCircle className="size-4" aria-hidden />{error}</p> : null}
      <form onSubmit={onSubmit} className="flex items-end gap-2 border-t border-line p-3">
        <label htmlFor="chat-input" className="sr-only">Сообщение</label>
        <textarea id="chat-input" value={text} onChange={(e) => setText(e.target.value)} onKeyDown={onKey} rows={1} maxLength={2000}
          placeholder="Сообщение… (Enter — отправить, Shift+Enter — новая строка)" className="input max-h-32 min-h-11 flex-1 resize-none" />
        <button type="submit" className="btn btn-primary !px-3" aria-label="Отправить" disabled={!text.trim()}><SendHorizontal className="size-5" aria-hidden /></button>
      </form>
    </div>
  );
}
void Loader2;
