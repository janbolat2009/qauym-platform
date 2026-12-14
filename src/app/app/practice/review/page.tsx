import { pageCtx } from '@/server/page';
import { mistakes } from '@/server/domain/practice';
import { PageHeader,Card,EmptyState } from '@/components/ui';
import { ReviewQuestion } from '@/components/review-question';

export default async function ReviewPage() {
  const {actor,db}=await pageCtx();
  const rows=await mistakes(db,actor);
  return <><PageHeader title="Повторение ошибок" description="Повторите задания, в которых ошиблись. Повторение не расходует дневной лимит." back={{href:'/app/practice',label:'Практика'}} />
    {rows.length?<div className="grid gap-4">{rows.map(r=><Card key={r.attempt_id}><ReviewQuestion question={{versionId:r.attempt_id,stem:r.stem,choices:r.choices,exam:r.exam,section:r.section,topic:r.topic}} previous={r.selected_index}/></Card>)}</div>:<EmptyState title="Нет вопросов для повторения"/>}</>;
}
