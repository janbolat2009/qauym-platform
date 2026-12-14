export type Language = 'ru'|'en'|'kz';
export const languageOf=(v:string|undefined):Language=>v==='en'||v==='kz'?v:'ru';

const ui:Record<string,[string,string]> = {
  'Учёба':['Study','Оқу'],'Обзор':['Overview','Шолу'],'Мои Pod':['My Pods','Менің Pod топтарым'],'Календарь':['Calendar','Күнтізбе'],
  'Задания':['Assignments','Тапсырмалар'],'Уроки':['Lessons','Сабақтар'],'Практика':['Practice','Жаттығу'],'Прогресс':['Progress','Үлгерім'],
  'Общение':['Community','Қарым-қатынас'],'Сообщество':['Community','Қауымдастық'],'Вопросы и ответы':['Questions and answers','Сұрақтар мен жауаптар'],
  'Кабинет ментора':['Mentor dashboard','Ментор кабинеті'],'Организация':['Organisation','Ұйым'],'Очередь поддержки':['Support queue','Қолдау кезегі'],
  'Администрирование':['Administration','Әкімшілік'],'Рабочее пространство':['Workspace','Жұмыс кеңістігі'],'Помощь и поддержка':['Help and support','Көмек және қолдау'],
  'Настройки':['Settings','Баптаулар'],'Главная':['Home','Басты бет'],'Подготовка':['Preparation','Дайындық'],
  'Вход в QAUYM':['Sign in to QAUYM','QAUYM жүйесіне кіру'],'Войти через Google':['Continue with Google','Google арқылы кіру'],
  'Войти через Discord':['Continue with Discord','Discord арқылы кіру'],'Выйти':['Sign out','Шығу'],
  'Поиск по урокам и вопросам':['Search lessons and questions','Сабақтар мен сұрақтарды іздеу'],'Поиск':['Search','Іздеу'],
  'Уведомления':['Notifications','Хабарландырулар'],'К содержанию':['Skip to content','Мазмұнға өту'],
  'Мои группы':['My groups','Менің топтарым'],'Участник':['Member','Қатысушы'],'Ментор':['Mentor','Ментор'],
  'Личный кабинет участника':['Member dashboard','Қатысушы кабинеті'],
  'Как вас называть':['Your name','Атыңыз'],'Направления подготовки':['Exam tracks','Дайындық бағыттары'],
  'Это поможет Operations назначить вас в подходящий Pod. Изменить можно в настройках.':['This helps the team find the right Pod. You can change it in settings.','Команда сәйкес Pod тобын таңдауға көмектеседі. Баптауларда өзгерте аласыз.'],
  'Ваша цель':['Your goal','Мақсатыңыз'],'(необязательно)':['(optional)','(міндетті емес)'],
  'Перейти в кабинет':['Open dashboard','Кабинетке өту'],'Сохраняем…':['Saving…','Сақталуда…'],
  'Ближайшая встреча':['Next meeting','Келесі кездесу'],'Присоединиться':['Join','Қосылу'],
  'Подробнее':['Details','Толығырақ'],'Нет заданий.':['No assignments.','Тапсырма жоқ.'],
  'К выполнению':['To do','Орындалатын'],'Просрочено':['Overdue','Мерзімі өткен'],
  'Все задания':['All assignments','Барлық тапсырмалар'],'Объявления':['Announcements','Хабарландырулар'],
  'Новых объявлений нет.':['No new announcements.','Жаңа хабарландыру жоқ.'],'Прогресс за неделю':['Weekly progress','Апталық үлгерім'],
  'Мой прогресс':['My progress','Менің үлгерімім'],'Начать практику':['Start practice','Жаттығуды бастау'],
  'Встреч пока нет.':['No upcoming meetings.','Алдағы кездесу жоқ.'],'Открыть календарь':['Open calendar','Күнтізбені ашу'],
  'Формат уточнит группа':['The group will confirm the format','Форматты топ нақтылайды'],'Онлайн':['Online','Онлайн'],'Офлайн':['In person','Офлайн'],
};
export function translate(lang:Language,value:string) {
  return lang==='ru'?value:ui[value]?.[lang==='en'?0:1]??value;
}
