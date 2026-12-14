'use client';
import { useState,useTransition } from 'react';
import { changeAvatarAction } from '@/app/actions/auth';

export function AvatarUpload(){
  const [error,setError]=useState('');
  const [pending,start]=useTransition();
  return <div className="mt-3">
    <label className="field">Фото профиля<input type="file" accept="image/jpeg,image/png,image/webp" disabled={pending} className="input" onChange={event=>{
      const file=event.target.files?.[0]; if(!file)return;
      start(async()=>{
        let bitmap:ImageBitmap|undefined;
        try{
          if(file.size>8*1024*1024)throw new Error('Размер фото не должен превышать 8 МБ');
          bitmap=await createImageBitmap(file);
          const canvas=document.createElement('canvas');
          canvas.width=canvas.height=256;
          const side=Math.min(bitmap.width,bitmap.height);
          canvas.getContext('2d')!.drawImage(bitmap,(bitmap.width-side)/2,(bitmap.height-side)/2,side,side,0,0,256,256);
          const result=await changeAvatarAction(canvas.toDataURL('image/jpeg',0.82));
          setError(result?.ok?'Фото обновлено':result?.error||'Ошибка загрузки');
        }catch(e){setError((e as Error).message)}finally{bitmap?.close();}
      });
    }}/></label>
    {error?<p role="status" className="mt-2 text-sm">{error}</p>:null}
  </div>;
}
