import { ArrowUpRight, Camera, MessagesSquare, Music2, Send } from 'lucide-react';
import { COMMUNITY_LINKS, TAGLINE, type CommunityLink } from '@/lib/community';

const ICON: Record<CommunityLink['key'], typeof Send> = { discord: MessagesSquare, instagram: Camera, tiktok: Music2, telegram: Send };

/** QAUYM Project Hall: every public channel of the community in one place. */
export function CommunityLinks() {
  return (
    <div className="card overflow-hidden">
      <div className="border-b border-line px-5 py-4">
        <p className="font-display text-base font-semibold text-ink">QAUYM Project Hall</p>
        <p className="mt-0.5 text-sm text-subtle">{TAGLINE}</p>
      </div>
      <ul className="row-list">
        {COMMUNITY_LINKS.map((l) => {
          const Icon = ICON[l.key];
          return (
            <li key={l.key}>
              <a href={l.href} target="_blank" rel="noopener noreferrer" className="row-link">
                <span className="grid size-9 shrink-0 place-items-center rounded-lg bg-mist-soft text-forest"><Icon className="size-[18px]" aria-hidden /></span>
                <span className="min-w-0 flex-1">
                  <span className="block font-semibold text-ink">{l.label}</span>
                  <span className="block truncate text-sm text-subtle">{l.hint}</span>
                </span>
                <ArrowUpRight className="size-4 shrink-0 text-subtle" aria-hidden />
                <span className="sr-only">(откроется в новой вкладке)</span>
              </a>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
