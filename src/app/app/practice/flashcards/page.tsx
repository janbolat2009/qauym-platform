import { pageCtx } from '@/server/page';
import { flashcards } from '@/server/domain/practice';
import { PageHeader,Card,EmptyState } from '@/components/ui';
import { ActionForm, SubmitButton } from '@/components/forms';
import { saveWordAction } from '@/app/actions/study';

export default async function FlashcardsPage(){
  const {actor,db}=await pageCtx();
  const words=await flashcards(db,actor);
  return <><PageHeader title="Флеш-карты" back={{href:'/app/practice',label:'Практика'}}/>
    {words.length?<div className="grid gap-4 sm:grid-cols-2">{words.map(w=><Card key={w.id}><h2 className="text-2xl">{w.word}</h2><p className="text-muted">{w.pronunciation}</p>
      <details className="mt-4"><summary className="cursor-pointer font-semibold">Показать значение</summary><p className="mt-2">{w.translation}</p><p>{w.definition}</p><p className="mt-2 italic">{w.example}</p></details>
      <ActionForm className="mt-4" action={saveWordAction.bind(null,w.id,false)}><SubmitButton className="btn btn-secondary">Убрать</SubmitButton></ActionForm>
    </Card>)}</div>:<EmptyState title="Сохранённых слов пока нет"/>}</>;
}
