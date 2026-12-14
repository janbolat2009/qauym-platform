import { pageCtx } from '@/server/page';
import { flashcards } from '@/server/domain/practice';
import { PageHeader,Card,EmptyState } from '@/components/ui';
import { ActionForm, SubmitButton } from '@/components/forms';
import { saveWordAction } from '@/app/actions/study';
import { BookA, RotateCcw } from 'lucide-react';

export default async function FlashcardsPage(){
  const {actor,db}=await pageCtx();
  const words=await flashcards(db,actor);
  return <><PageHeader title="Флеш-карты" description={`Сохранённые слова: ${words.length}`} back={{href:'/app/practice',label:'Практика'}}/>
    {words.length?<div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">{words.map(w=><Card key={w.id}><div className="workspace-thumbnail flex min-h-32 flex-col justify-center rounded-xl px-4 py-5"><BookA className="mb-2 size-4 text-forest" aria-hidden/><h2 className="text-3xl">{w.word}</h2><p className="text-sm text-muted">{w.pronunciation}</p></div>
      <details className="mt-4 rounded-lg border border-line p-3"><summary className="flex cursor-pointer items-center gap-2 font-semibold text-forest"><RotateCcw className="size-4" aria-hidden/> Показать значение</summary><p className="mt-3 font-semibold">{w.translation}</p><p className="mt-1 text-sm">{w.definition}</p><p className="mt-2 text-sm italic text-muted">{w.example}</p></details>
      <ActionForm className="mt-4" action={saveWordAction.bind(null,w.id,false)}><SubmitButton className="btn btn-secondary btn-sm">Убрать из словаря</SubmitButton></ActionForm>
    </Card>)}</div>:<EmptyState title="Сохранённых слов пока нет"/>}</>;
}
