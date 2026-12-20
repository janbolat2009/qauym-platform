'use client';

import { useRouter } from 'next/navigation';
import { AlertCircle } from 'lucide-react';
import { EmptyState } from '@/components/ui';

export default function QuestionsError({ reset }: { reset: () => void }) {
  const router = useRouter();
  return <EmptyState icon={AlertCircle} title="Не удалось загрузить вопросы"
    text="Попробуйте снова. Несохранённый ответ может потребоваться ввести заново."
    action={<button type="button" className="btn btn-secondary" onClick={() => { router.refresh(); reset(); }}>Повторить</button>} />;
}
