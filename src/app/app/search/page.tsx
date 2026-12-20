import type { Metadata } from 'next';
import Link from 'next/link';
import { ExternalLink, Globe, Search } from 'lucide-react';
import { pageCtx } from '@/server/page';
import { searchInternal, searchWeb } from '@/server/domain/search';
import { EmptyState, PageHeader } from '@/components/ui';

export const metadata: Metadata = { title: 'Поиск' };

export default async function SearchPage({ searchParams }: PageProps<'/app/search'>) {
  const sp = await searchParams;
  const term = (typeof sp.q === 'string' ? sp.q : '').trim().slice(0, 80);
  const scope = sp.scope === 'web' ? 'web' : 'internal';
  const { actor, db } = await pageCtx();
  const [hits, web] = await Promise.all([
    scope === 'internal' && term.length >= 2 ? searchInternal(db, actor, term, 12) : Promise.resolve([]),
    scope === 'web' ? searchWeb(term) : Promise.resolve(null),
  ]);
  const groups = hits.reduce<Record<string, typeof hits>>((acc, h) => ((acc[h.type] ??= []).push(h), acc), {});
  const tab = (s: string) => `/app/search?${new URLSearchParams({ ...(term ? { q: term } : {}), ...(s === 'web' ? { scope: 'web' } : {}) })}`;

  return (
    <div className="mx-auto max-w-3xl">
      <PageHeader title="Поиск" />
      <form role="search" className="mb-4 flex gap-2" action="/app/search">
        <label htmlFor="sq" className="sr-only">Что ищем</label>
        <input id="sq" name="q" defaultValue={term} className="input flex-1" placeholder={scope === 'web' ? 'Поиск в интернете' : 'Программы, мероприятия, люди, задачи'} autoFocus minLength={2} />
        {scope === 'web' ? <input type="hidden" name="scope" value="web" /> : null}
        <button className="btn btn-primary"><Search className="size-4" aria-hidden /> Найти</button>
      </form>
      <nav aria-label="Где искать" className="mb-6 flex gap-2">
        <Link href={tab('internal')} className="chip" aria-current={scope === 'internal' ? 'page' : undefined}>В QAUYM</Link>
        <Link href={tab('web')} className="chip" aria-current={scope === 'web' ? 'page' : undefined}><Globe className="size-3.5" aria-hidden /> В интернете</Link>
      </nav>

      {scope === 'internal' ? (
        term.length < 2 ? <p className="text-sm text-muted">Введите хотя бы 2 символа.</p>
          : hits.length === 0 ? <EmptyState icon={Search} title={`По запросу «${term}» ничего не нашлось`} text="Поиск учитывает только то, к чему у вас есть доступ. Попробуйте другое слово или поиск в интернете." />
            : (
              <div className="grid gap-6">
                {Object.entries(groups).map(([type, list]) => (
                  <section key={type} aria-labelledby={`g-${type}`}>
                    <h2 id={`g-${type}`} className="mb-2 text-sm font-semibold text-subtle">{type}</h2>
                    <ul className="card row-list overflow-hidden">
                      {list.map((h) => (
                        <li key={h.href + h.title}>
                          <Link href={h.href} className="row-link">
                            <span className="min-w-0">
                              <span className="block truncate font-semibold text-ink">{h.title}</span>
                              {h.subtitle ? <span className="block truncate text-sm text-subtle">{h.subtitle}</span> : null}
                            </span>
                          </Link>
                        </li>
                      ))}
                    </ul>
                  </section>
                ))}
              </div>
            )
      ) : web && !web.available ? (
        <EmptyState icon={Globe} title="Поиск в интернете не подключён"
          text="Администратору нужно добавить ключ Brave Search API (переменная BRAVE_SEARCH_API_KEY). До этого ищите внутри QAUYM." />
      ) : web && web.available && !web.ok ? (
        <EmptyState icon={Globe} title="Не получилось выполнить поиск" text={web.error} />
      ) : term.length < 2 ? (
        <p className="text-sm text-muted">Введите запрос. Результаты приходят из Brave Search и открываются на внешних сайтах.</p>
      ) : web && web.available && web.ok && web.results.length ? (
        <ul className="grid gap-3">
          {web.results.map((r) => (
            <li key={r.url} className="card card-pad">
              <a href={r.url} target="_blank" rel="noopener noreferrer nofollow" className="group">
                <span className="flex items-center gap-1.5 text-xs text-subtle">{r.host} <ExternalLink className="size-3" aria-hidden /></span>
                <span className="mt-1 block font-semibold text-forest group-hover:underline">{r.title}</span>
                {r.description ? <span className="mt-1 block text-sm text-muted">{r.description}</span> : null}
              </a>
            </li>
          ))}
        </ul>
      ) : <EmptyState icon={Globe} title={`В интернете ничего не нашлось по запросу «${term}»`} />}
    </div>
  );
}
