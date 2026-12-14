'use client';
import { useState,useTransition } from 'react';
import { QuestionCard,type PublicQuestion,type Reveal } from './practice';
import { reviewMistakeAction } from '@/app/actions/study';

export function ReviewQuestion({question,previous}:{question:PublicQuestion;previous:number}) {
  const [result,setResult]=useState<Reveal|null>(null);
  const [error,setError]=useState('');
  const [pending,start]=useTransition();
  return <><p className="mb-3 text-sm text-muted">Прошлый ответ: {question.choices[previous]}</p>
    <QuestionCard question={question} name={question.versionId} reveal={result} pending={pending} onAnswer={i=>start(async()=>{const r=await reviewMistakeAction(question.versionId,i);if(r?.ok)setResult(r.data?.reveal as Reveal);else setError(r?.error||'Ошибка');})}/>
    {error?<p role="alert">{error}</p>:null}</>;
}
