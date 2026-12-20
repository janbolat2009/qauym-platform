'use client';

import { useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { Loader2 } from 'lucide-react';
import { changeAvatarAction } from '@/app/actions/auth';

/** Crops to a centred 512px square JPEG in the browser, then uploads it to Supabase Storage via the server. */
export function AvatarUpload() {
  const [status, setStatus] = useState<{ ok: boolean; text: string } | null>(null);
  const [pending, start] = useTransition();
  const router = useRouter();
  return (
    <div>
      <label className="field">
        <span className="label">Фото профиля</span>
        <span className="flex items-center gap-3">
          <input
            type="file"
            accept="image/jpeg,image/png,image/webp"
            disabled={pending}
            className="input file:mr-3 file:rounded-lg file:border-0 file:bg-mist-soft file:px-3 file:py-1.5 file:font-semibold file:text-forest"
            onChange={(event) => {
              const file = event.target.files?.[0];
              if (!file) return;
              start(async () => {
                let bitmap: ImageBitmap | undefined;
                try {
                  if (file.size > 10 * 1024 * 1024) throw new Error('Размер фото не должен превышать 10 МБ');
                  bitmap = await createImageBitmap(file);
                  const canvas = document.createElement('canvas');
                  canvas.width = canvas.height = 512;
                  const side = Math.min(bitmap.width, bitmap.height);
                  canvas.getContext('2d')!.drawImage(bitmap, (bitmap.width - side) / 2, (bitmap.height - side) / 2, side, side, 0, 0, 512, 512);
                  const blob = await new Promise<Blob | null>((r) => canvas.toBlob(r, 'image/jpeg', 0.85));
                  if (!blob) throw new Error('Не удалось обработать изображение');
                  const fd = new FormData();
                  fd.set('avatar', new File([blob], 'avatar.jpg', { type: 'image/jpeg' }));
                  const result = await changeAvatarAction(fd);
                  setStatus(result?.ok ? { ok: true, text: 'Фото обновлено' } : { ok: false, text: result?.error || 'Ошибка загрузки' });
                  if (result?.ok) router.refresh();
                } catch (e) {
                  setStatus({ ok: false, text: e instanceof Error ? e.message : 'Ошибка загрузки' });
                } finally {
                  bitmap?.close();
                  event.target.value = '';
                }
              });
            }}
          />
          {pending ? <Loader2 className="size-5 animate-spin text-forest" aria-label="Загружаем" /> : null}
        </span>
      </label>
      <p role="status" aria-live="polite" className={status ? `mt-2 text-sm ${status.ok ? 'text-success' : 'text-danger'}` : 'sr-only'}>
        {status?.text ?? ''}
      </p>
    </div>
  );
}
