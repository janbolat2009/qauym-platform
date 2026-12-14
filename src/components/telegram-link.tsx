'use client';

import { useActionState } from 'react';
import { useRouter } from 'next/navigation';
import { startTelegramLinkAction } from '@/app/actions/telegram';
import { FormMessage, SubmitButton } from './forms';

export function TelegramLinkForm() {
  const [state, action] = useActionState(startTelegramLinkAction, null);
  const router = useRouter();
  const url = typeof state?.data?.url === 'string' ? state.data.url : null;
  return <div className="grid gap-3">
    <form action={action}>
      <SubmitButton className="btn btn-secondary">Connect Telegram</SubmitButton>
      <FormMessage state={state}/>
    </form>
    {url && <div className="rounded-xl bg-mist-soft p-3 text-sm">
      <p>Open the bot, press Start, and return here to confirm the account within 10 minutes.</p>
      <div className="mt-3 flex flex-wrap gap-2">
        <a href={url} target="_blank" rel="noreferrer noopener" className="btn btn-primary">Open Telegram</a>
        <button className="btn btn-secondary" type="button" onClick={() => router.refresh()}>Check connection</button>
      </div>
    </div>}
    <button className="link w-fit text-sm" type="button" onClick={() => router.refresh()}>Refresh connection status</button>
  </div>;
}
