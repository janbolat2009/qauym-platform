'use client';

import Link from 'next/link';
import { useEffect, useId, useRef, useState, type CSSProperties, type PointerEvent } from 'react';
import { Logo } from './brand';
import { ThemeToggle } from './theme-toggle';
import { ArrowDownRight, ArrowLeft, ArrowRight, BookOpen, CalendarDays, Check, ChevronDown, ClipboardList, Clock, FileText, Megaphone, MessagesSquare, Play, Target, Users } from 'lucide-react';
import styles from './landing-content.module.css';

const data = {
  ru: {
    nav:['Как это работает','Почему QAUYM?','Возможности','FAQ'], login:'Войти', cabinet:'Открыть кабинет', join:'Присоединиться', how:'Как это работает?',
    title:'Большие цели. Сильное окружение.', lead:'Найди свою учебную группу, готовься к экзаменам вместе с участниками и получай поддержку ментора.',
    steps:[['Выберите экзамен','Укажите, к чему готовитесь.'],['Присоединитесь к Study Pod','Команда поможет найти группу с похожей целью.'],['Договоритесь о плане','Вместе определите расписание встреч, задачи и цели.'],['Занимайтесь вместе','Обсуждайте сложные темы и обращайтесь к ментору.'],['Следите за прогрессом','Проверяйте задания, практику и активность.']],
    benefits:[['Материалы для подготовки','Учебные ресурсы и задания для вашего экзамена.'],['Мотивированное сообщество','Занимайтесь с людьми, которые разделяют ваши цели.'],['Совместная подготовка','Разбирайте задания и делитесь знаниями.'],['Регулярность','Договаривайтесь о встречах и поддерживайте темп.']],
    features:[['Встречи и календарь','Расписание и сроки группы.'],['Задания','Задачи, сроки и статус сдачи.'],['Материалы и записи','Учебные ресурсы и записи встреч.'],['Практика','Вопросы дня и задания по темам.'],['Помощь ментора','Запросите помощь в кабинете.'],['Объявления','Новости и важные обновления.']],
    demo:'Пример кабинета', demoRows:[['Ближайшая встреча','Разбор задач · 18:00','Четверг, 19:00'],['Задания группы','Решить задачи к пятнице','В процессе'],['Материалы','Конспект встречи','Запись занятия'],['Практика','Вопрос дня','Выбрать тему'],['Помощь','Запрос ментору','Обсуждение задачи'],['Объявления','Расписание группы','Новая встреча']],
    faqTitle:'Часто задаваемые вопросы',faq:[['Что такое Study Pod?','Учебная группа, в которой участники вместе готовятся к экзамену.'],['Как присоединиться?','Вступите в Discord-сервер QAUYM, затем войдите в кабинет через Discord.'],['Как распределяют по группам?','Выберите экзамен после входа. Команда поможет подобрать подходящий Pod.'],['Зачем Discord?','Discord нужен для входа и общения в сообществе.'],['Как связаться с ментором?','Откройте страницу своей группы и отправьте запрос о помощи.'],['Кто составляет план?','Участники сами договариваются о целях, заданиях и встречах.'],['Как проходят встречи?','Группа согласовывает время и формат встреч.'],['Где найти материалы и записи?','На странице вашего Pod и в разделе уроков.'],['Как обратиться в поддержку?','Создайте обращение в разделе «Поддержка».']],
    cta:'Начните подготовку вместе', privacy:'Конфиденциальность', terms:'Условия',
  },
  en: {
    nav:['How it works','Why QAUYM?','Features','FAQ'], login:'Sign in', cabinet:'Open dashboard', join:'Join us', how:'How it works',
    title:'Big goals. A strong community.',lead:'Find a study group, prepare for exams together and get support from a mentor.',
    steps:[['Choose your exam','Tell us what you are preparing for.'],['Join a Study Pod','Our team helps match you with a group.'],['Agree on a plan','Set meeting times, tasks and goals together.'],['Study together','Discuss hard topics and ask your mentor for help.'],['Track your progress','See tasks, practice and group activity.']],
    benefits:[['Study materials','Resources and practice for your exam.'],['Motivated peers','Study with people who share your goals.'],['Study together','Work through questions and share knowledge.'],['Consistency','Arrange meetings and keep a steady pace.']],
    features:[['Meetings and calendar','Group schedule and deadlines.'],['Assignments','Tasks, due dates and submission status.'],['Resources and recordings','Study resources and meeting recordings.'],['Practice','Daily questions and topic-based exercises.'],['Mentor support','Ask for help in your dashboard.'],['Announcements','Group news and updates.']],
    demo:'Dashboard preview',demoRows:[['Next meeting','Problem review · 18:00','Thursday, 19:00'],['Group assignments','Solve problems by Friday','In progress'],['Resources','Meeting notes','Meeting recording'],['Practice','Daily question','Choose a topic'],['Support','Ask your mentor','Discuss a problem'],['Announcements','Group schedule','New meeting']],
    faqTitle:'Frequently asked questions',faq:[['What is a Study Pod?','A group that prepares for an exam together.'],['How do I join?','Join the QAUYM Discord server and sign in with Discord.'],['How are groups assigned?','Choose your exam after signing in. Our team helps match you with a Pod.'],['Why Discord?','Discord is used for signing in and community conversations.'],['How do I contact my mentor?','Open your Pod page and send a help request.'],['Who makes the plan?','Group members agree on goals, tasks and meetings together.'],['How do meetings work?','The group agrees on time and format.'],['Where are recordings and resources?','On your Pod page and in Lessons.'],['How do I contact support?','Create a ticket in the Support section.']],
    cta:'Start preparing together',privacy:'Privacy',terms:'Terms',
  },
  kz: {
    nav:['Қалай жұмыс істейді','Неге QAUYM?','Мүмкіндіктер','FAQ'],login:'Кіру',cabinet:'Жеке кабинет',join:'Қосылу',how:'Қалай жұмыс істейді?',
    title:'Үлкен мақсат. Мықты орта.',lead:'Өз оқу тобыңды тауып, емтиханға бірге дайындал және ментордан қолдау ал.',
    steps:[['Емтиханды таңдау','Қай емтиханға дайындалатыныңды көрсет.'],['Study Pod тобына қосылу','Команда мақсатың ортақ топты табуға көмектеседі.'],['Жоспарды келісу','Кездесу кестесін, тапсырмаларды және мақсаттарды бірге белгілеңдер.'],['Бірге оқу','Күрделі тақырыптарды талқылап, ментордан көмек сұра.'],['Өзгерісті бақылау','Тапсырмалар мен оқу белсенділігін бақыла.']],
    benefits:[['Оқу материалдары','Емтиханға арналған ресурстар мен тапсырмалар.'],['Ынталы орта','Мақсаты ортақ адамдармен бірге дайындал.'],['Бірлесіп дайындалу','Тапсырмаларды талқылап, біліммен бөліс.'],['Тұрақтылық','Кездесу уақытын келісіп, оқу қарқынын сақта.']],
    features:[['Кездесулер мен күнтізбе','Топ кестесі және мерзімдер.'],['Тапсырмалар','Тапсырмалар мен орындалу күйі.'],['Материалдар мен жазбалар','Оқу ресурстары және кездесу жазбалары.'],['Жаттығу','Күнделікті сұрақтар және тақырыптық тапсырмалар.'],['Ментор көмегі','Кабинет арқылы көмек сұра.'],['Хабарландырулар','Топ жаңалықтары.']],
    demo:'Кабинет үлгісі',demoRows:[['Келесі кездесу','Есептерді талдау · 18:00','Бейсенбі, 19:00'],['Топ тапсырмалары','Жұмаға дейін есеп шығару','Орындалуда'],['Материалдар','Кездесу конспектісі','Кездесу жазбасы'],['Жаттығу','Күн сұрағы','Тақырыпты таңдау'],['Көмек','Менторға сұрақ','Тапсырманы талқылау'],['Хабарландырулар','Топ кестесі','Жаңа кездесу']],
    faqTitle:'Жиі қойылатын сұрақтар',faq:[['Study Pod деген не?','Емтиханға бірге дайындалатын оқу тобы.'],['Қалай қосыламын?','QAUYM Discord серверіне қосылып, Discord арқылы кіріңіз.'],['Топқа қалай бөледі?','Кірген соң емтиханды таңдаңыз. Команда сәйкес Pod табуға көмектеседі.'],['Discord не үшін керек?','Discord жүйеге кіру және қауымдастықпен байланысу үшін қолданылады.'],['Ментормен қалай байланысамын?','Топ бетін ашып, көмек сұрауын жіберіңіз.'],['Жоспарды кім жасайды?','Қатысушылар мақсаттарды, тапсырмаларды және кездесулерді бірге келіседі.'],['Кездесулер қалай өтеді?','Топ кездесу уақытын және форматын келіседі.'],['Жазбалар мен материалдар қайда?','Pod бетінде және сабақтар бөлімінде.'],['Қолдау қызметіне қалай жүгінемін?','Қолдау бөлімінде өтінім жасаңыз.']],
    cta:'Бірге дайындалуды баста',privacy:'Құпиялылық',terms:'Шарттар',
  }
};

type Lang = keyof typeof data;
const LANGS: Lang[] = ['en','ru','kz'];
/** The white "paint" of the sign-in button spreads from wherever the pointer touched it. */
function paintFrom(e: PointerEvent<HTMLElement>) {
  const box = e.currentTarget.getBoundingClientRect();
  e.currentTarget.style.setProperty('--x', (e.clientX - box.left) + 'px');
  e.currentTarget.style.setProperty('--y', (e.clientY - box.top) + 'px');
}
function persistLanguage(next: Lang) {
  document.cookie='kaum_language='+next+'; path=/; max-age=31536000; SameSite=Lax';
}
const icons = [CalendarDays, ClipboardList, BookOpen, Target, MessagesSquare, Megaphone];
const stepIcons = [Target, Users, CalendarDays, MessagesSquare, ClipboardList];
const ui = {
  ru: { how: 'Как работает Study Pod?', why: 'Почему QAUYM?', features: 'Всё для подготовки в одном месте', demo: 'Пример кабинета', week: 'Эта неделя', next: 'Встреча группы', completed: 'Выполнено', task: 'Задание', practice: 'Практика', group: 'Твоя группа', exam:'Экзамен', plan:'План группы', topic:'Разбор темы', record:'Запись встречи', review:'Разбор ошибок', mentor:'Ментор', ready:'Готово', previous:'Предыдущая возможность', following:'Следующая возможность', show:'Показать возможность', choose:'Выбрать', day:'Чт', time:'19:00', progress:'Прогресс', days:['Пн','Вт','Ср','Чт','Пт','Сб','Вс'], notes:'Материалы встречи', example:'Пример данных', members:'Участники Study Pod', lesson:'Встреча и разбор заданий', answer:'Проверить ответ', announcement:'Новая встреча', language:'Язык' },
  en: { how:'How Study Pod works', why:'Why QAUYM?', features:'Everything you need to prepare', demo:'Dashboard example', week:'This week', next:'Group meeting', completed:'Completed', task:'Assignment', practice:'Practice', group:'Your group', exam:'Exam', plan:'Group plan', topic:'Topic review', record:'Meeting recording', review:'Review mistakes', mentor:'Mentor', ready:'Done', previous:'Previous feature', following:'Next feature', show:'Show feature', choose:'Choose', day:'Thu', time:'19:00', progress:'Progress', days:['Mon','Tue','Wed','Thu','Fri','Sat','Sun'], notes:'Meeting notes', example:'Sample data', members:'Study Pod members', lesson:'Meeting and problem review', answer:'Check answer', announcement:'New meeting', language:'Language' },
  kz: { how:'Study Pod қалай жұмыс істейді?', why:'Неге QAUYM?', features:'Дайындыққа қажетті құралдар', demo:'Кабинет үлгісі', week:'Осы апта', next:'Топ кездесуі', completed:'Орындалды', task:'Тапсырма', practice:'Жаттығу', group:'Сенің тобың', exam:'Емтихан', plan:'Топ жоспары', topic:'Тақырыпты талдау', record:'Кездесу жазбасы', review:'Қателерді талдау', mentor:'Ментор', ready:'Дайын', previous:'Алдыңғы мүмкіндік', following:'Келесі мүмкіндік', show:'Мүмкіндікті көрсету', choose:'Таңдау', day:'Бс', time:'19:00', progress:'Прогресс', days:['Дс','Сс','Ср','Бс','Жм','Сб','Жс'], notes:'Кездесу материалдары', example:'Деректер үлгісі', members:'Study Pod қатысушылары', lesson:'Кездесу және тапсырмаларды талдау', answer:'Жауапты тексеру', announcement:'Жаңа кездесу', language:'Тіл' },
};
type Labels = typeof ui[Lang];

function MiniChart({ t }: { t: Labels }) {
  const gradientId = useId();
  return <div className={styles.chart}>
    <div className={styles.chartHead}><div><small>{t.progress}</small><strong>75<span>%</span></strong></div><span className={styles.sample}>{t.example}</span></div>
    <svg className={styles.chartSvg} viewBox="0 0 320 100" preserveAspectRatio="none" aria-hidden="true">
      <defs><linearGradient id={gradientId} x1="0" x2="0" y1="0" y2="1"><stop stopColor="#a6d7b5" stopOpacity=".65"/><stop offset="1" stopColor="#a6d7b5" stopOpacity="0"/></linearGradient></defs>
      <path d="M0 25H320 M0 50H320 M0 75H320" stroke="#dce6de" strokeDasharray="3 5" fill="none"/>
      <path d="M0 83 C25 83 29 70 52 72 S84 86 105 60 S141 64 161 47 S193 58 215 34 S251 43 269 20 S299 24 320 8 L320 100 L0 100Z" fill={`url(#${gradientId})`} />
      <path className={styles.chartLine} d="M0 83 C25 83 29 70 52 72 S84 86 105 60 S141 64 161 47 S193 58 215 34 S251 43 269 20 S299 24 320 8" stroke="#245945" strokeWidth="3" strokeLinecap="round" fill="none" pathLength="1"/>
      <circle cx="320" cy="8" r="4" fill="#245945"/>
    </svg>
    <div className={styles.dayLabels}>{t.days.map(day=><span key={day}>{day}</span>)}</div>
  </div>;
}

function CalendarPreview({t}:{t:Labels}) {
  return <div className={styles.mockCalendar}>
    <div className={styles.mockTitle}><CalendarDays size={17}/>{t.week}</div>
    <div className={styles.calendarDays}>{t.days.map((day,i)=><div key={day} className={i===3?styles.calendarActive:''}><span>{day}</span><strong>{14+i}</strong>{[1,3,5].includes(i)&&<i/>}</div>)}</div>
    <div className={styles.meeting}><span className={styles.meetingMarker}/><div><strong>{t.next}</strong><small>{t.time} · 60 min</small></div><Clock size={18}/></div>
  </div>;
}

function TaskPreview({t}:{t:Labels}) {
  return <div className={styles.mockPanel}><div className={styles.mockTitle}><ClipboardList size={17}/>{t.plan}</div>{[t.lesson,t.topic,t.review].map((task,i)=><div key={task} className={styles.taskRow}><span className={i<2?styles.checked:styles.unchecked}>{i<2&&<Check size={15}/>}</span><span>{task}</span>{i<2&&<small>{t.ready}</small>}</div>)}<div className={styles.progressTrack}><span style={{width:'66%'}}/></div></div>;
}

function Avatars({large=false}:{large?:boolean}) {
  return <div className={large?styles.avatarsLarge:styles.avatars} aria-hidden="true">{['A','D','S','M'].map((letter,i)=><span key={letter} style={{background:['#d5e7d9','#eedfc1','#b7cfc4','#d8d9ee'][i],color:'#245945'}}>{letter}</span>)}</div>;
}

function FeatureVisual({index,t}:{index:number;t:Labels}) {
  switch(index) {
    case 0:return <CalendarPreview t={t}/>;
    case 1:return <TaskPreview t={t}/>;
    case 2:return <div className={styles.mockPanel}><div className={styles.video}><div className={styles.videoGrid}/><span><Play size={24} fill="currentColor"/></span><small>24:18</small></div><div className={styles.taskRow}><FileText size={19}/><span>{t.notes}</span><small>PDF</small></div></div>;
    case 3:return <div className={styles.mockPanel}><div className={styles.mockTitle}><Target size={17}/>{t.practice}</div><strong className={styles.math}>2x + 8 = 20</strong><div className={styles.answers}>{['4','6','8'].map((n,i)=><span className={i===1?styles.correct:''} key={n}>{n}{i===1&&<Check size={15}/>}</span>)}</div><div className={styles.practiceAction}>{t.answer}<ArrowRight size={15}/></div></div>;
    case 4:return <div className={styles.mockPanel}><div className={styles.mockTitle}><span className={styles.avatarMini}>M</span>{t.mentor}<span className={styles.statusDot}/></div><div className={styles.bubble}>{t.topic}?</div><div className={styles.bubbleRight}>{t.lesson} <Check size={13}/></div><div className={styles.bubble}><span className={styles.typing}><i/><i/><i/></span></div></div>;
    default:return <div className={styles.mockPanel}><div className={styles.mockTitle}><Megaphone size={17}/>{t.group}</div><div className={styles.notification}><CalendarDays size={20}/><span><strong>{t.announcement}</strong><small>{t.day} · {t.time}</small></span></div><div className={styles.notification}><BookOpen size={20}/><span><strong>{t.notes}</strong><small>PDF</small></span></div></div>;
  }
}

function StepVisual({step,t}:{step:number;t:Labels}) {
  if(step===0)return <div className={styles.stepIllustration}><Target size={46} strokeWidth={1.4}/><strong>{t.exam}</strong><div className={styles.examOption}><span>{t.choose}</span><ChevronDown size={19}/></div><div className={styles.examButton}>{t.choose}<ArrowRight size={19}/></div></div>;
  if(step===1)return <div className={styles.stepIllustration}><Avatars large/><strong>{t.group}</strong><span>{t.members}</span><div className={styles.joined}><Check size={19}/> Study Pod</div></div>;
  if(step===2)return <TaskPreview t={t}/>;
  if(step===3)return <FeatureVisual index={4} t={t}/>;
  return <MiniChart t={t}/>;
}

export function LandingContent({signedIn,inviteUrl,initialLanguage}:{signedIn:boolean;inviteUrl:string;initialLanguage:Lang}) {
  const [lang,setLang] = useState<Lang>(initialLanguage);
  const [step,setStep] = useState(0);
  const [feature,setFeature] = useState(0);
  const [atEnd,setAtEnd] = useState(false);
  const [maxStart,setMaxStart] = useState(5);
  const rail=useRef<HTMLDivElement>(null);
  const main=useRef<HTMLElement>(null);
  const paused=useRef(false);
  const firstRender=useRef(true);
  const d=data[lang];
  const t=ui[lang];
  const login=signedIn?'/app':'/login';
  const titleParts=d.title.split('. ');
  const join=signedIn?'/app':inviteUrl||'/login';
  function changeLanguage(next:Lang) {setLang(next);persistLanguage(next);}
  function moveTo(index:number) {
    const track=rail.current;
    if(!track)return;
    const cards=Array.from(track.children) as HTMLElement[];
    const target=cards[Math.max(0,Math.min(index,cards.length-1))];
    if(!target)return;
    track.scrollTo({left:target.getBoundingClientRect().left-track.getBoundingClientRect().left+track.scrollLeft,behavior:window.matchMedia('(prefers-reduced-motion: reduce)').matches?'instant':'smooth'});
  }
  function syncFeature() {
    const track=rail.current;
    if(!track)return;
    const end=track.scrollLeft>=track.scrollWidth-track.clientWidth-4;
    setAtEnd(end);
    const first=Array.from(track.children).reduce((best,el,i,all)=>Math.abs(el.getBoundingClientRect().left-track.getBoundingClientRect().left)<Math.abs(all[best].getBoundingClientRect().left-track.getBoundingClientRect().left)?i:best,0);
    setFeature(first);
  }
  useEffect(()=>{
    // the page content eases in when the language changes
    if(firstRender.current){firstRender.current=false;return;}
    if(window.matchMedia('(prefers-reduced-motion: reduce)').matches)return;
    const fade=main.current?.animate([{opacity:.35,transform:'translateY(6px)'},{opacity:1,transform:'none'}],{duration:340,easing:'cubic-bezier(.22,1,.36,1)'});
    return()=>fade?.cancel();
  },[lang]);
  useEffect(()=>{
    // "Everything you need" turns by itself, one card at a time, and loops back to the start
    const track=rail.current;
    if(!track||window.matchMedia('(prefers-reduced-motion: reduce)').matches)return;
    let visible=false;
    const seen=new IntersectionObserver(([entry])=>{visible=entry.isIntersecting},{threshold:.35});
    seen.observe(track);
    const timer=window.setInterval(()=>{
      if(paused.current||!visible||document.hidden)return;
      const base=track.getBoundingClientRect().left;
      if(track.scrollLeft>=track.scrollWidth-track.clientWidth-4){track.scrollTo({left:0,behavior:'smooth'});return;}
      const cards=Array.from(track.children) as HTMLElement[];
      const current=cards.reduce((best,el,i)=>Math.abs(el.getBoundingClientRect().left-base)<Math.abs(cards[best].getBoundingClientRect().left-base)?i:best,0);
      const next=cards[Math.min(current+1,cards.length-1)];
      track.scrollTo({left:next.getBoundingClientRect().left-base+track.scrollLeft,behavior:'smooth'});
    },3600);
    return()=>{window.clearInterval(timer);seen.disconnect();};
  },[]);
  useEffect(()=>{
    const track=rail.current;
    if(!track)return;
    const observer=new ResizeObserver(()=>{
      const maxScroll=track.scrollWidth-track.clientWidth;
      const last=Array.from(track.children).findIndex(el=>el.getBoundingClientRect().left-track.getBoundingClientRect().left+track.scrollLeft>=maxScroll-4);
      setMaxStart(last<0?track.children.length-1:last);
      syncFeature();
    });
    observer.observe(track);
    return ()=>observer.disconnect();
  },[]);
  return <div className={styles.landing} lang={lang==="kz"?"kk":lang}><a href="#main" className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-50 focus:rounded-full focus:bg-forest focus:px-4 focus:py-2 focus:text-white">{lang==="ru"?"К содержанию":lang==="kz"?"Мазмұнға өту":"Skip to content"}</a>
    <header className={styles.header}><div className={styles.wrap+' '+styles.nav}><Link href="/" aria-label="QAUYM"><Logo size="sm"/></Link><nav className={styles.navLinks}>{d.nav.map((n,i)=><a key={n} href={'#'+['how','why','features','faq'][i]}>{n}</a>)}</nav><div className={styles.navActions}><ThemeToggle language={lang}/><div role="group" aria-label={t.language} className={styles.language} style={{'--i':LANGS.indexOf(lang)} as CSSProperties}><span className={styles.langThumb} aria-hidden="true"/>{LANGS.map(l=><button key={l} type="button" aria-pressed={lang===l} onClick={()=>changeLanguage(l)}>{l.toUpperCase()}</button>)}</div><Link className={'btn btn-primary btn-sm '+styles.signIn} href={login} onPointerEnter={paintFrom} onPointerLeave={paintFrom}><span>{signedIn?d.cabinet:d.login}</span></Link></div></div></header>
    <main id="main" ref={main}>
      <section className={styles.wrap+' '+styles.hero}>
        <div className={styles.heroCopy}><h1><span className={styles.titleLine}>{titleParts[0]}{titleParts.length>1?'.':''}</span>{titleParts.length>1?<span className={styles.titleAccent}>{titleParts.slice(1).join('. ')}</span>:null}</h1><p>{d.lead}</p><div className={styles.heroActions}><Link href={join} className={'btn btn-primary btn-lg '+styles.joinBtn}><span>{d.join}</span><ArrowRight size={19}/></Link><a href="#how" className="btn btn-secondary btn-lg">{d.how}</a></div></div>
        <div className={styles.heroVisual}><div className={styles.halo}/><div className={styles.dashboard}><div className={styles.dashboardTop}><div><span className={styles.sample}>{t.demo}</span><h2>Study Pod</h2></div><Avatars/></div><div className={styles.dashboardBody}><CalendarPreview t={t}/><MiniChart t={t}/></div><div className={styles.taskStrip}><div className={styles.checked}><Check size={18}/></div><div><strong>{t.task}: {t.topic}</strong><small>{t.completed}</small></div><ArrowDownRight size={20}/></div></div></div>
      </section>
      <section id="how" className={styles.section+' '+styles.howSection}><div className={styles.wrap}><h2 className={styles.sectionTitle}>{t.how}</h2><div className={styles.howGrid}><div className={styles.steps}>{d.steps.map(([title,body],i)=>{const Icon=stepIcons[i];return <button key={i} type="button" onClick={()=>setStep(i)} aria-pressed={step===i} className={styles.step}><span className={styles.stepIcon}><Icon size={23}/></span><span><strong>{title}</strong><small>{body}</small></span><ArrowRight size={19} className={styles.stepArrow}/></button>})}</div><div className={styles.stepStage}><div className={styles.stageGrid}/><div className={styles.stageProgress}>{d.steps.map((_,i)=><span key={i} className={i<=step?styles.stageActive:''}/>)}</div><div className={styles.stepScene} key={step}><StepVisual step={step} t={t}/></div><div className={styles.stageBottom}><span>{d.steps[step][0]}</span><div className={styles.stageArrows}><button type="button" aria-label={lang==="ru"?"Предыдущий шаг":lang==="kz"?"Алдыңғы қадам":"Previous step"} disabled={step===0} onClick={()=>setStep(s=>s-1)}><ArrowLeft size={19}/></button><button type="button" aria-label={lang==="ru"?"Следующий шаг":lang==="kz"?"Келесі қадам":"Next step"} disabled={step===4} onClick={()=>setStep(s=>s+1)}><ArrowRight size={19}/></button></div></div></div></div></div></section>
      <section id="why" className={styles.wrap+' '+styles.section}><h2 className={styles.sectionTitle}>{t.why}</h2><div className={styles.benefitsGrid}>{d.benefits.map(([title,body],i)=><article key={i} className={styles.benefit}><div className={styles.benefitArt} aria-hidden="true">{i===0?<div className={styles.bookStack}><BookOpen size={50}/><FileText size={36}/></div>:i===1?<Avatars large/>:i===2?<div className={styles.communityVisual}><MessagesSquare size={48}/><Check size={24}/></div>:<div className={styles.rhythm}>{[35,52,43,70,62,86,100].map((h,j)=><i key={j} style={{height:h+'%','--delay':j*75+'ms'} as React.CSSProperties}/>)}</div>}</div><div><h3>{title}</h3><p>{body}</p></div></article>)}</div></section>
      <section id="features" className={styles.featuresSection+' '+styles.section}><div className={styles.wrap}><div className={styles.featureHeader}><h2 className={styles.sectionTitle}>{t.features}</h2><div className={styles.carouselArrows}><button type="button" aria-label={t.previous} disabled={feature===0} onClick={()=>moveTo(feature-1)}><ArrowLeft size={22}/></button><button type="button" aria-label={t.following} disabled={atEnd} onClick={()=>moveTo(feature+1)}><ArrowRight size={22}/></button></div></div><div className={styles.featureRail} ref={rail} onScroll={syncFeature} tabIndex={0} role="region" aria-label={t.features} onPointerEnter={()=>{paused.current=true}} onPointerLeave={()=>{paused.current=false}} onFocus={()=>{paused.current=true}} onBlur={()=>{paused.current=false}}>{d.features.map(([title,body],i)=>{const Icon=icons[i];return <article key={i} className={styles.featureCard}><div className={styles.featureArt}><FeatureVisual index={i} t={t}/></div><div className={styles.featureText}><Icon size={22}/><h3>{title}</h3><p>{body}</p></div></article>})}</div><div className={styles.dots}>{d.features.slice(0,maxStart+1).map((_,i)=><button key={i} type="button" aria-label={t.show+' '+(i+1)} aria-current={feature===i?'true':undefined} onClick={()=>moveTo(i)}/>)}</div></div></section>
      <section id="faq" className={styles.wrap+' '+styles.section+' '+styles.faq}><h2 className={styles.sectionTitle}>{d.faqTitle}</h2><div className={styles.faqList}>{d.faq.map(([q,a])=><details key={q}><summary>{q}<ChevronDown size={20}/></summary><p>{a}</p></details>)}</div></section>
      <section className={styles.wrap}><div className={styles.cta}><span className={styles.ctaRing} aria-hidden="true"/><span className={styles.ctaRingInner} aria-hidden="true"/><div className={styles.ctaCopy}><h2>{d.cta}</h2><Link href={join} className={'btn btn-mint btn-lg '+styles.ctaBtn}><span>{d.join}</span><ArrowRight size={19}/></Link></div><div className={styles.ctaStage} aria-hidden="true"><span className={styles.ctaChip+' '+styles.chipA}><CalendarDays size={16}/>{t.next}</span><div className={styles.ctaCard}><Avatars large/></div><span className={styles.ctaChip+' '+styles.chipB}><Check size={16}/>Study Pod</span></div></div></section>
    </main>
    <footer className={styles.wrap+' '+styles.footer}><Logo size="sm"/><nav><a href="https://instagram.com/qauym_kz" target="_blank" rel="noopener noreferrer">Instagram</a><a href="https://tiktok.com/@qauym.kz" target="_blank" rel="noopener noreferrer">TikTok</a>{inviteUrl?<a href={inviteUrl} target="_blank" rel="noopener noreferrer">Discord</a>:null}<Link href="/privacy">{d.privacy}</Link><Link href="/terms">{d.terms}</Link></nav></footer>
  </div>;
}
