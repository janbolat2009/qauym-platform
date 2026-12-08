'use client';

import { ActionForm, SubmitButton } from '@/components/forms';
import { demoLoginAction } from '@/app/actions/auth';

export function DemoForm({ personas }: { personas: { key: string; name: string; blurb: string }[] }) {
  return (
    <ActionForm action={demoLoginAction} aria-label="Демонстрационный вход">
      <ul className="grid gap-2">
        {personas.map((p) => (
          <li key={p.key}>
            <SubmitButton name="persona" value={p.key} className="flex min-h-14 w-full items-center justify-between gap-3 rounded-2xl border border-line bg-surface px-4 py-3 text-left transition-colors hover:border-forest hover:bg-mist-soft">
              <span>
                <span className="block text-sm font-semibold text-ink">{p.name}</span>
                <span className="block text-xs text-muted">{p.blurb}</span>
              </span>
              <span aria-hidden className="text-forest">→</span>
            </SubmitButton>
          </li>
        ))}
      </ul>
    </ActionForm>
  );
}
