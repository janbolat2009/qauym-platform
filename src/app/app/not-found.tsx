import Link from 'next/link';
import { requestLanguage } from '@/server/page';
import { translate } from '@/lib/interface-language';
import { Card, PageHeader } from '@/components/ui';

export default async function WorkspaceNotFound() {
  const language = await requestLanguage();
  const t = (value: string) => translate(language, value);
  return (
    <Card as="section" className="mx-auto max-w-lg">
      <PageHeader title={t('Страница недоступна')} description={t('Проверьте адрес или вернитесь к обзору кабинета.')} />
      <Link href="/app" className="btn btn-secondary">{t('К обзору')}</Link>
    </Card>
  );
}
