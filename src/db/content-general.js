'use strict';
// Курс «Общий английский»: 10 тем, у каждой варианты A1–C1 и два набора (вторая зачётная попытка — набор 2).
// Задание в каждой теме одно, требования растут с уровнем. Методист может редактировать всё через интерфейс.

const L = (uz, ru, en) => ({ uz, ru, en });
const LEVELS = ['A1', 'A2', 'B1', 'B2', 'C1'];

const course = {
  slug: 'general-english',
  title: L('Umumiy ingliz tili', 'Общий английский', 'General English'),
  domain: 'general',
};

// ---------- требования уровня: устно и письменно ----------
const DEMAND = {
  speak: {
    A1: L("2–4 ta oddiy gap ayting. Ibora boshlanishlari va soʻzlar roʻyxatidan foydalanish mumkin.", 'Скажите 2–4 простые фразы. Можно пользоваться началами фраз и списком слов.', 'Say 2–4 simple sentences. You may use sentence starters and the word list.'),
    A2: L("5–6 ta gap ayting va ularni and, but, because bilan bogʻlang.", 'Скажите 5–6 фраз и свяжите их словами and, but, because.', 'Say 5–6 sentences and link them with and, but, because.'),
    B1: L("Tayyor iboralarsiz taxminan bir daqiqa izchil gapiring: misol va sabab keltiring.", 'Без готовых фраз говорите связно около минуты: приведите пример и причину.', 'Without ready-made phrases, speak for about a minute: give an example and a reason.'),
    B2: L("Tayanchlarsiz 1–2 daqiqa gapiring: taqqoslang va fikringizni dalillar bilan asoslang.", 'Без опор говорите 1–2 минуты: сравните и обоснуйте своё мнение доводами.', 'Without supports, speak for 1–2 minutes: compare, and back up your opinion with arguments.'),
    C1: L("Tayanchlarsiz batafsil va erkin gapiring: nozik farqlarni yetkazing, tinglovchiga moslashing va xulosa qiling.", 'Без опор говорите развёрнуто и свободно: передайте оттенки, подстройтесь под слушателя и подведите итог.', 'Without supports, speak at length and fluently: convey nuance, adapt to your listener and draw a conclusion.'),
  },
  write: {
    A1: L("2–4 ta oddiy gap yozing. Ibora boshlanishlari va soʻzlar roʻyxatidan foydalanish mumkin.", 'Напишите 2–4 простых предложения. Можно пользоваться началами фраз и списком слов.', 'Write 2–4 simple sentences. You may use sentence starters and the word list.'),
    A2: L("5–6 ta gap yozing va ularni and, but, because bilan bogʻlang.", 'Напишите 5–6 предложений и свяжите их словами and, but, because.', 'Write 5–6 sentences and link them with and, but, because.'),
    B1: L("Tayyor iboralarsiz 80–100 soʻzli izchil matn yozing: misol va sabab keltiring.", 'Без готовых фраз напишите связный текст на 80–100 слов: приведите пример и причину.', 'Without ready-made phrases, write a connected text of 80–100 words: give an example and a reason.'),
    B2: L("Tayanchlarsiz 120–150 soʻz yozing: xatboshilarga ajrating va fikringizni dalillar bilan asoslang.", 'Без опор напишите 120–150 слов: разделите на абзацы и обоснуйте мнение доводами.', 'Without supports, write 120–150 words: use paragraphs and back up your opinion with arguments.'),
    C1: L("Tayanchlarsiz 180–220 soʻz yozing: uslubni oʻquvchiga moslang, nozik farqlarni yetkazing va xulosa qiling.", 'Без опор напишите 180–220 слов: подберите стиль под читателя, передайте оттенки и подведите итог.', 'Without supports, write 180–220 words: match the style to the reader, convey nuance and draw a conclusion.'),
  },
};

const SUPPORTS = {
  A1: [L('Ibora boshlanishlari', 'Начала фраз', 'Sentence starters'), L("Soʻzlar roʻyxati", 'Список слов', 'Word list')],
  A2: [L("Soʻzlar roʻyxati", 'Список слов', 'Word list')],
  B1: [], B2: [], C1: [],
};

// ---------- критерии уровня (общие для всех тем курса) ----------
const CRIT = {
  task: L('Vazifani bajarish', 'Решение задачи', 'Task achievement'),
  range: L("Soʻz boyligi", 'Словарный запас', 'Range of vocabulary'),
  coherence: L("Izchillik", 'Связность', 'Coherence'),
  accuracy: L('Grammatik aniqlik', 'Грамматическая точность', 'Grammatical accuracy'),
};
const DESCR = {
  A1: [
    L("Asosiy maʼlumotni oddiy soʻzlar bilan beradi.", 'Сообщает основную информацию простыми словами.', 'Gives the basic information in simple words.'),
    L("Kundalik soʻz va iboralarni toʻgʻri qoʻllaydi.", 'Правильно использует бытовые слова и фразы.', 'Uses everyday words and phrases correctly.'),
    L("Gaplar alohida, lekin tushunarli.", 'Фразы отдельные, но понятные.', 'Sentences are separate but understandable.'),
    L("Xatolar boʻlsa ham maʼno saqlanadi.", 'Смысл сохраняется, даже если есть ошибки.', 'The meaning survives despite mistakes.'),
  ],
  A2: [
    L("Vazifaning barcha qismlarini qisqa bajaradi.", 'Коротко выполняет все части задания.', 'Covers every part of the task briefly.'),
    L("Mavzuga oid soʻzlarni yetarli darajada biladi.", 'Достаточно слов по теме.', 'Has enough words for the topic.'),
    L("Gaplarni and, but, because bilan bogʻlaydi.", 'Связывает фразы словами and, but, because.', 'Links sentences with and, but, because.'),
    L("Oddiy zamonlarni asosan toʻgʻri qoʻllaydi.", 'В основном верно использует простые времена.', 'Mostly uses simple tenses correctly.'),
  ],
  B1: [
    L("Fikrni misol va sabab bilan toʻliq yetkazadi.", 'Полно передаёт мысль с примером и причиной.', 'Gets the point across fully, with an example and a reason.'),
    L("Soʻz yetmaganda boshqacha tushuntiradi.", 'Если не хватает слова, объясняет иначе.', 'Explains another way when a word is missing.'),
    L("Hikoya tartibli, boshlanishi va oxiri bor.", 'Рассказ по порядку, есть начало и конец.', 'The account is in order, with a beginning and an end.'),
    L("Oʻtgan va kelasi zamonni chalkashtirmaydi.", 'Не путает прошедшее и будущее время.', 'Keeps past and future tenses apart.'),
  ],
  B2: [
    L("Taqqoslaydi va fikrini dalillar bilan asoslaydi.", 'Сравнивает и обосновывает мнение доводами.', 'Compares and supports an opinion with arguments.'),
    L("Takrorlamasdan xilma-xil soʻzlar ishlatadi.", 'Использует разнообразную лексику без повторов.', 'Uses varied vocabulary without repeating itself.'),
    L("Bogʻlovchi soʻzlar bilan mantiqiy oʻtishlar qiladi.", 'Делает логичные переходы с помощью связок.', 'Moves logically between points using linking words.'),
    L("Murakkab gaplarda ham xatolar kam.", 'Мало ошибок даже в сложных фразах.', 'Few errors even in complex sentences.'),
  ],
  C1: [
    L("Nozik farqlarni yetkazadi va tinglovchiga moslashadi.", 'Передаёт оттенки и подстраивается под слушателя.', 'Conveys nuance and adapts to the listener.'),
    L("Idiomatik va aniq iboralarni erkin qoʻllaydi.", 'Свободно использует точные и идиоматичные выражения.', 'Uses precise and idiomatic expressions with ease.'),
    L("Fikrlar silliq bogʻlangan, aniq xulosa bor.", 'Мысли связаны плавно, есть чёткий итог.', 'Ideas flow smoothly to a clear conclusion.'),
    L("Murakkab tuzilmalarni deyarli xatosiz ishlatadi.", 'Почти без ошибок использует сложные конструкции.', 'Uses complex structures almost without error.'),
  ],
};
const criteriaFor = (level) => Object.keys(CRIT).map((key, i) => ({ key, title: CRIT[key], descriptor: DESCR[level][i] }));

const NONE = L('Bajarilmadi.', 'Не выполнено.', 'Not done.');
const act = (key, title, full, partial, keywords) => ({ key, title, full, partial, none: NONE, keywords });

// ---------- темы ----------
const topics = [
  {
    title: L("Oʻzim haqimda", 'Рассказ о себе', 'About me'),
    skill: 'explanation', mode: 'speak',
    sets: [
      L("Yangi guruhda oʻzingizni tanishtiring.", 'Представьтесь в новой группе.', 'Introduce yourself to a new group.'),
      L("Xorijlik hamkasbga oʻzingiz haqingizda gapirib bering.", 'Расскажите о себе иностранному коллеге.', 'Tell a colleague from abroad about yourself.'),
    ],
    actions: [
      act('greet', L("Salomlashish va ismni aytish", 'Поздороваться и назвать имя', 'Greet and give your name'), L("Salomlashdi va ismini aytdi.", 'Поздоровался и назвал имя.', 'Greeted and gave a name.'), L("Faqat bittasini bajardi.", 'Сделал только одно из двух.', 'Did only one of the two.'), ['hello', 'hi', 'my name', "i'm", 'i am', 'good morning']),
      act('origin', L("Qayerdanligini aytish", 'Сказать, откуда вы', 'Say where you are from'), L("Shahar yoki mamlakatni aytdi.", 'Назвал город или страну.', 'Named a city or country.'), L("Noaniq aytdi.", 'Сказал неясно.', 'Said it unclearly.'), ['from', 'live in', 'born', 'tashkent', 'uzbekistan']),
      act('occupation', L("Ish yoki oʻqish", 'Работа или учёба', 'Work or study'), L("Kim boʻlib ishlashi yoki nima oʻqishini aytdi.", 'Сказал, кем работает или что изучает.', 'Said what they do or study.'), L("Faqat «ishlayman» yoki «oʻqiyman» dedi.", 'Сказал только «работаю» или «учусь».', 'Only said "I work" or "I study".'), ['work', 'job', 'student', 'study', 'doctor', 'teacher']),
      act('interests', L("Qiziqishlar", 'Интересы', 'Interests'), L("Qiziqishini va nima uchun yoqishini aytdi.", 'Назвал интерес и почему он нравится.', 'Named an interest and why they like it.'), L("Qiziqishni sababsiz aytdi.", 'Назвал интерес без причины.', 'Named an interest without a reason.'), ['like', 'love', 'hobby', 'enjoy', 'free time', 'because']),
      act('close', L("Yakunlash yoki savol berish", 'Завершить или задать вопрос', 'Close or ask a question'), L("Tinglovchiga savol berdi yoki odob bilan yakunladi.", 'Задал вопрос слушателю или вежливо завершил.', 'Asked the listener a question or closed politely.'), L("Toʻsatdan tugatdi.", 'Оборвал рассказ.', 'Stopped abruptly.'), ['and you', 'nice to meet', 'thank you', 'what about you', 'thanks']),
    ],
    examples: {
      A1: '"Hello! My name is … I am from … I am a … I like …"',
      A2: '"I live in Tashkent with my family. I work at … and I like it because …"',
      B1: '"In my free time I usually … because it helps me …"',
      B2: '"What I enjoy most about my job is …, although it can be …"',
      C1: '"If I had to sum myself up in a word, I\'d probably say curious — and here\'s why …"',
    },
  },
  {
    title: L('Oilam', 'Моя семья', 'My family'),
    skill: 'explanation', mode: 'speak',
    sets: [
      L("Oilangiz rasmini koʻrsatayotgandek oila aʼzolaringiz haqida gapiring.", 'Расскажите о своей семье, как будто показываете фотографию.', 'Talk about your family as if you were showing a photo.'),
      L("Doʻstingizga eng yaqin qarindoshingiz haqida gapirib bering.", 'Расскажите другу о самом близком родственнике.', 'Tell a friend about the relative you are closest to.'),
    ],
    actions: [
      act('members', L("Oila aʼzolarini aytish", 'Назвать членов семьи', 'Name family members'), L("Kamida uch kishini aytdi.", 'Назвал не меньше трёх человек.', 'Named at least three people.'), L("Bir-ikki kishini aytdi.", 'Назвал одного-двух.', 'Named one or two.'), ['mother', 'father', 'brother', 'sister', 'wife', 'husband', 'son', 'daughter', 'parents']),
      act('describe', L("Tashqi koʻrinish yoki feʼl-atvor", 'Внешность или характер', 'Appearance or character'), L("Kimnidir tasvirlab berdi.", 'Описал кого-то из семьи.', 'Described someone.'), L("Bitta soʻz bilan tasvirladi.", 'Описал одним словом.', 'Described them in one word.'), ['tall', 'kind', 'funny', 'friendly', 'quiet', 'looks', 'is very']),
      act('activities', L("Nima bilan shugʻullanadi", 'Кто чем занимается', 'What they do'), L("Kim nima bilan shugʻullanishini aytdi.", 'Сказал, кто чем занимается.', 'Said what people do.'), L("Bitta kishi uchun aytdi.", 'Сказал только про одного.', 'Only said it for one person.'), ['works', 'studies', 'school', 'retired', 'job', 'goes to']),
      act('together', L("Birga vaqt oʻtkazish", 'Как проводите время вместе', 'Time together'), L("Oila birga nima qilishini aytdi.", 'Сказал, что семья делает вместе.', 'Said what the family does together.'), L("Juda umumiy aytdi.", 'Сказал слишком общо.', 'Too general.'), ['together', 'weekend', 'dinner', 'visit', 'holiday', 'every']),
      act('feeling', L("Munosabat", 'Отношение', 'Feelings'), L("Oilaga munosabatini sababi bilan aytdi.", 'Сказал, как относится к семье и почему.', 'Said how they feel about the family and why.'), L("Sababsiz aytdi.", 'Без причины.', 'No reason given.'), ['love', 'proud', 'important', 'close', 'miss', 'because']),
    ],
    examples: {
      A1: '"This is my mother. She is a teacher. I have one brother …"',
      A2: '"My father is a driver and my sister studies at school. We have dinner together every evening."',
      B1: '"My grandmother is the person I talk to most, because she always …"',
      B2: '"Compared with my parents\' generation, we spend less time together, but …"',
      C1: '"What holds our family together, I think, isn\'t so much tradition as …"',
    },
  },
  {
    title: L("Mening kunim", 'Мой день', 'My day'),
    skill: 'explanation', mode: 'speak',
    sets: [
      L("Odatiy ish yoki oʻqish kuningiz haqida gapiring.", 'Расскажите о своём обычном рабочем или учебном дне.', 'Describe a typical working or study day.'),
      L("Dam olish kuningiz qanday oʻtishini gapirib bering.", 'Расскажите, как проходит ваш выходной.', 'Describe a typical day off.'),
    ],
    actions: [
      act('morning', L("Ertalab", 'Утро', 'Morning'), L("Necha da turishini va nima qilishini aytdi.", 'Сказал, во сколько встаёт и что делает.', 'Said when they get up and what they do.'), L("Vaqtsiz aytdi.", 'Без времени.', 'No time given.'), ['get up', 'wake up', 'breakfast', 'morning', "o'clock", 'shower']),
      act('main', L("Kunning asosiy qismi", 'Основная часть дня', 'Main part of the day'), L("Kunduzi nima qilishini aytdi.", 'Сказал, чем занят днём.', 'Said what they do during the day.'), L("Juda qisqa aytdi.", 'Слишком коротко.', 'Too short.'), ['work', 'study', 'lunch', 'afternoon', 'go to', 'office', 'university']),
      act('evening', L("Kechqurun", 'Вечер', 'Evening'), L("Kechqurun nima qilishini aytdi.", 'Сказал, что делает вечером.', 'Said what they do in the evening.'), L("Faqat «uyga boraman» dedi.", 'Сказал только «иду домой».', 'Only said "I go home".'), ['evening', 'dinner', 'watch', 'read', 'home', 'bed']),
      act('times', L("Vaqtni aytish", 'Назвать время', 'Give times'), L("Kamida ikki marta aniq vaqt aytdi.", 'Минимум дважды назвал точное время.', 'Gave exact times at least twice.'), L("Bir marta aytdi.", 'Назвал один раз.', 'Gave a time once.'), ["o'clock", 'at 7', 'at 8', 'half past', 'am', 'pm', 'at ']),
      act('opinion', L("Kunga baho", 'Оценка дня', 'Opinion of the day'), L("Kunining yoqadigan yoki qiyin qismini sababi bilan aytdi.", 'Назвал любимую или трудную часть дня и почему.', 'Said which part they like or find hard, and why.'), L("Sababsiz.", 'Без причины.', 'No reason.'), ['favourite', 'favorite', 'best', 'busy', 'tired', 'because', 'difficult']),
    ],
    examples: {
      A1: '"I get up at seven. I go to work at eight. In the evening I …"',
      A2: '"After work I usually cook dinner, but on Fridays I meet my friends because …"',
      B1: '"My favourite part of the day is the early morning, because the city is still quiet and …"',
      B2: '"On paper my day looks routine, yet no two days are really the same, since …"',
      C1: '"I\'ve learned the hard way that how I spend the first hour sets the tone for everything else …"',
    },
  },
  {
    title: L('Mening shahrim', 'Мой город', 'My city'),
    skill: 'explanation', mode: 'speak',
    sets: [
      L("Shahringizga kelayotgan mehmonga shahar haqida gapirib bering.", 'Расскажите о своём городе гостю, который скоро приедет.', 'Tell a visitor about your city before they arrive.'),
      L("Oʻzingiz yashaydigan mahalla yoki tuman haqida gapiring.", 'Расскажите о районе, где вы живёте.', 'Describe the neighbourhood where you live.'),
    ],
    actions: [
      act('where', L("Joylashuv va kattaligi", 'Где и какой величины', 'Location and size'), L("Qayerda joylashganini va kattaligini aytdi.", 'Сказал, где находится и какого он размера.', 'Said where it is and how big it is.'), L("Faqat nomini aytdi.", 'Назвал только имя.', 'Only gave the name.'), ['big', 'small', 'capital', 'city', 'people', 'north', 'south', 'centre', 'center']),
      act('places', L("Diqqatga sazovor joylar", 'Интересные места', 'Places to see'), L("Kamida ikki joyni aytdi.", 'Назвал не меньше двух мест.', 'Named at least two places.'), L("Bitta joyni aytdi.", 'Назвал одно место.', 'Named one place.'), ['park', 'museum', 'market', 'square', 'mosque', 'bazaar', 'restaurant']),
      act('transport', L("Transport", 'Транспорт', 'Getting around'), L("Qanday yurish mumkinligini aytdi.", 'Сказал, как удобно передвигаться.', 'Said how to get around.'), L("Juda umumiy.", 'Слишком общо.', 'Too general.'), ['metro', 'bus', 'taxi', 'walk', 'car', 'transport']),
      act('pros_cons', L("Yaxshi va yomon tomonlari", 'Плюсы и минусы', 'Good and bad sides'), L("Yaxshi va yomon tomonini aytdi.", 'Назвал и плюс, и минус.', 'Gave a good and a bad side.'), L("Faqat bittasini.", 'Только одно.', 'Only one side.'), ['but', 'however', 'traffic', 'expensive', 'beautiful', 'noisy', 'clean']),
      act('recommend', L("Maslahat", 'Совет гостю', 'Recommendation'), L("Mehmonga aniq maslahat berdi.", 'Дал гостю конкретный совет.', 'Gave the visitor a concrete tip.'), L("Noaniq maslahat.", 'Совет расплывчатый.', 'Vague advice.'), ['should', 'must', 'recommend', 'try', "don't miss", 'visit']),
    ],
    examples: {
      A1: '"My city is Tashkent. It is big. There is a big park and a market."',
      A2: '"You can go by metro, because it is cheap and fast, but it is busy in the morning."',
      B1: '"If you only have one day, you should start at Chorsu bazaar, because …"',
      B2: '"The old city and the new districts feel like two different places: while one …"',
      C1: '"What guidebooks rarely capture is the rhythm of the city — the way it slows down after …"',
    },
  },
  {
    title: L('Kafeda', 'В кафе', 'At a café'),
    partner: [
      L("Siz ofitsiantsiz. Menyu: tovuqli palov, pomidor shoʻrva (achchiq), salat; choy, qahva. Hisob soʻralsa: 85 000 soʻm.", 'Вы официант. Меню: плов с курицей, томатный суп (острый), салат; чай, кофе. Если просят счёт: 85 000 сумов.', 'You are the waiter. Menu: chicken plov, tomato soup (spicy), salad; tea, coffee. If asked for the bill: 85,000 sum.'),
      L("Siz ofitsiantsiz. Faqat deraza yonida stol boʻsh. Baliq tugagan — boshqa taom taklif qiling.", 'Вы официант. Свободен только столик у окна. Рыба закончилась — предложите другое блюдо.', 'You are the waiter. Only the table by the window is free. The fish has run out — suggest another dish.'),
    ],
    skill: 'dialogue', mode: 'speak',
    sets: [
      L("Siz kafedasiz. Ofitsiantga taom buyurtma qiling (ofitsiant rolini hamkor yoki oʻqituvchi oʻynaydi).", 'Вы в кафе. Закажите еду у официанта (официанта играет партнёр или преподаватель).', 'You are in a café. Order food from the waiter (a partner or the teacher plays the waiter).'),
      L("Siz doʻstlaringiz bilan restorandasiz. Uch kishilik stol band qiling va buyurtma bering.", 'Вы с друзьями в ресторане. Попросите столик на троих и сделайте заказ.', 'You are at a restaurant with friends. Ask for a table for three and order.'),
    ],
    actions: [
      act('polite', L("Odob bilan murojaat", 'Вежливое обращение', 'Polite opening'), L("Salomlashdi va odob bilan murojaat qildi.", 'Поздоровался и вежливо обратился.', 'Greeted and asked politely.'), L("Odob soʻzlarisiz.", 'Без вежливых слов.', 'No polite words.'), ['hello', 'excuse me', 'please', 'could i', 'can i', 'good evening']),
      act('order', L("Buyurtma", 'Заказ', 'Ordering'), L("Taom va ichimlikni buyurtma qildi.", 'Заказал еду и напиток.', 'Ordered food and a drink.'), L("Faqat bittasini.", 'Только одно.', 'Only one of them.'), ["i'd like", 'i would like', 'i will have', "i'll have", 'can i have', 'tea', 'coffee', 'soup']),
      act('ask', L("Savol berish", 'Задать вопрос о меню', 'Ask about the menu'), L("Taom haqida aniq savol berdi.", 'Задал конкретный вопрос о блюде.', 'Asked a specific question about a dish.'), L("Savol noaniq.", 'Вопрос неясный.', 'Unclear question.'), ['what is', 'is it', 'does it', 'spicy', 'vegetarian', 'recommend', 'how much']),
      act('problem', L("Muammo yoki oʻzgartirish", 'Проблема или изменение', 'Problem or change'), L("Buyurtmani oʻzgartirdi yoki muammoni odob bilan aytdi.", 'Изменил заказ или вежливо сообщил о проблеме.', 'Changed the order or politely raised a problem.'), L("Qoʻpol yoki tushunarsiz.", 'Грубо или непонятно.', 'Rude or unclear.'), ['sorry', 'instead', 'without', 'wrong', 'cold', 'change', 'could you']),
      act('bill', L("Hisob va xayrlashuv", 'Счёт и прощание', 'Bill and goodbye'), L("Hisobni soʻradi va minnatdorchilik bildirdi.", 'Попросил счёт и поблагодарил.', 'Asked for the bill and said thank you.'), L("Faqat bittasini.", 'Только одно.', 'Only one of them.'), ['bill', 'check', 'pay', 'card', 'cash', 'thank you', 'thanks']),
    ],
    examples: {
      A1: '"Hello. A tea, please. And soup, please. Thank you."',
      A2: '"Excuse me, can I have the chicken, please? Is it spicy?"',
      B1: '"Could I have the salad without onions, please? I\'m not very keen on them."',
      B2: '"I\'m sorry, but I think there\'s been a mix-up — I ordered the fish, not the beef."',
      C1: '"Would you mind if we swapped the dessert for something lighter? We\'re rather full already."',
    },
  },
  {
    title: L('Xarid', 'Покупки', 'Shopping'),
    partner: [
      L("Siz sotuvchisiz. Kurtkalar qora va koʻk, oʻlchamlar S–L. Narxi 450 000 soʻm; naqd toʻlansa 10% chegirma.", 'Вы продавец. Куртки чёрные и синие, размеры S–L. Цена 450 000 сумов; при оплате наличными скидка 10%.', 'You are the shop assistant. Jackets in black and blue, sizes S–L. Price 450,000 sum; 10% off for cash.'),
      L("Siz sotuvchisiz. Pulni qaytarish uchun chek kerak. Chek boʻlmasa, almashtirishni taklif qiling.", 'Вы продавец. Для возврата денег нужен чек. Если чека нет, предложите обмен.', 'You are the shop assistant. A receipt is needed for a refund. Without one, offer an exchange.'),
    ],
    skill: 'dialogue', mode: 'speak',
    sets: [
      L("Siz kiyim doʻkonidasiz. Kurtka sotib oling (sotuvchi rolini hamkor yoki oʻqituvchi oʻynaydi).", 'Вы в магазине одежды. Купите куртку (продавца играет партнёр или преподаватель).', 'You are in a clothes shop. Buy a jacket (a partner or the teacher plays the shop assistant).'),
      L("Kecha sotib olgan narsangiz buzuq chiqdi. Doʻkonga qaytarib bering.", 'Вчерашняя покупка оказалась с браком. Верните её в магазин.', 'Something you bought yesterday is faulty. Take it back to the shop.'),
    ],
    actions: [
      act('need', L("Nima kerakligini aytish", 'Сказать, что нужно', 'Say what you need'), L("Nima kerakligini aniq aytdi.", 'Ясно сказал, что ему нужно.', 'Said clearly what they need.'), L("Noaniq.", 'Неясно.', 'Unclear.'), ["i'm looking for", 'i need', 'i want', 'do you have', 'i bought']),
      act('details', L("Tafsilotlar", 'Детали: размер, цвет', 'Details: size, colour'), L("Oʻlcham yoki rangni aytdi.", 'Назвал размер или цвет.', 'Gave a size or colour.'), L("Faqat «katta» yoki «kichik».", 'Только «большой» или «маленький».', 'Only "big" or "small".'), ['size', 'medium', 'large', 'small', 'colour', 'color', 'black', 'blue']),
      act('price', L("Narx", 'Цена', 'Price'), L("Narxni soʻradi yoki muhokama qildi.", 'Спросил или обсудил цену.', 'Asked about or discussed the price.'), L("Narxni eshitdi, lekin javob bermadi.", 'Услышал цену, но не отреагировал.', 'Heard the price but did not react.'), ['how much', 'price', 'cost', 'expensive', 'cheaper', 'discount', 'refund']),
      act('decide', L("Qaror", 'Решение', 'Decision'), L("Olish yoki olmaslik qarorini sababi bilan aytdi.", 'Принял решение и объяснил почему.', 'Made a decision and said why.'), L("Sababsiz.", 'Без причины.', 'No reason.'), ["i'll take", 'i will take', "i'd like to", 'because', "i'll think", 'exchange']),
      act('pay', L("Toʻlov va xayrlashuv", 'Оплата и прощание', 'Paying and goodbye'), L("Toʻlov usulini aytdi va xayrlashdi.", 'Назвал способ оплаты и попрощался.', 'Said how they will pay and said goodbye.'), L("Faqat bittasini.", 'Только одно.', 'Only one of them.'), ['card', 'cash', 'pay', 'receipt', 'thank you', 'bye']),
    ],
    examples: {
      A1: '"Hello. I need a jacket. Medium, please. How much is it?"',
      A2: '"Do you have this jacket in blue? This one is a bit small for me."',
      B1: '"I bought this kettle yesterday, but it doesn\'t switch on. Could I get a refund, please?"',
      B2: '"I\'d rather exchange it than get my money back, as long as the new one is the same model."',
      C1: '"I appreciate it\'s past the return date, but given that it never worked, I\'d hope you could make an exception."',
    },
  },
  {
    title: L("Yoʻl soʻrash va koʻrsatish", 'Как пройти', 'Asking for and giving directions'),
    partner: [
      L("Siz turistsiz. Metroga yoʻlni soʻrang. Bir marta takrorlashni soʻrang. Oxirida soʻrang: \"Is it far?\"", 'Вы турист. Спросите дорогу к метро. Один раз попросите повторить. В конце спросите: "Is it far?"', 'You are a tourist. Ask the way to the metro. Ask once for something to be repeated. At the end ask: "Is it far?"'),
      L("Siz mehmonsiz. Dorixonaga yoʻlni soʻrang. Oxirida soʻrang: \"Is it open now?\"", 'Вы гость. Спросите дорогу к аптеке. В конце спросите: "Is it open now?"', 'You are a guest. Ask the way to the pharmacy. At the end ask: "Is it open now?"'),
    ],
    skill: 'dialogue', mode: 'speak',
    sets: [
      L("Turist sizdan eng yaqin metro bekatiga qanday borishni soʻrayapti. Yoʻlni tushuntiring.", 'Турист спрашивает, как дойти до ближайшего метро. Объясните дорогу.', 'A tourist asks you the way to the nearest metro station. Give directions.'),
      L("Mehmon sizdan uyingizdan eng yaqin dorixonaga qanday borishni soʻrayapti.", 'Гость спрашивает, как дойти от вашего дома до ближайшей аптеки.', 'A guest asks how to get from your home to the nearest pharmacy.'),
    ],
    actions: [
      act('start', L("Boshlanish nuqtasi", 'Откуда начать', 'Starting point'), L("Qayerdan va qaysi tomonga yurishni aytdi.", 'Сказал, откуда и в какую сторону идти.', 'Said where to start and which way to go.'), L("Noaniq.", 'Неясно.', 'Unclear.'), ['go straight', 'from here', 'leave', 'out of', 'go down', 'go up']),
      act('turns', L("Burilishlar", 'Повороты', 'Turns'), L("Kamida ikki burilishni toʻgʻri aytdi.", 'Правильно назвал минимум два поворота.', 'Gave at least two turns correctly.'), L("Bitta burilish.", 'Один поворот.', 'One turn only.'), ['turn left', 'turn right', 'left', 'right', 'corner', 'crossroads']),
      act('landmarks', L("Moʻljallar", 'Ориентиры', 'Landmarks'), L("Moʻljal joylarni aytdi.", 'Назвал ориентиры по пути.', 'Mentioned landmarks on the way.'), L("Bitta moʻljal.", 'Один ориентир.', 'One landmark.'), ['next to', 'opposite', 'near', 'behind', 'past the', 'traffic lights', 'bank']),
      act('distance', L("Masofa yoki vaqt", 'Расстояние или время', 'Distance or time'), L("Qancha yurishini aytdi.", 'Сказал, сколько идти.', 'Said how far or how long.'), L("Taxminiy ham aytmadi.", 'Даже примерно не сказал.', 'Not even roughly.'), ['minutes', 'metres', 'meters', 'far', 'close', 'about', 'walk']),
      act('check', L("Tushunganini tekshirish", 'Проверить, понял ли гость', 'Check understanding'), L("Tushunganini soʻradi yoki qisqa takrorladi.", 'Спросил, понятно ли, или кратко повторил.', 'Checked understanding or summed up.'), L("Tekshirmadi.", 'Не проверил.', 'Did not check.'), ['ok?', 'is that clear', 'got it', 'so first', 'any questions', "can't miss"]),
    ],
    examples: {
      A1: '"Go straight. Turn left. The metro is there. Five minutes."',
      A2: '"Go straight and turn right at the bank. The station is next to the park."',
      B1: '"Keep going until you see the traffic lights, then turn left — it\'s about five minutes from there."',
      B2: '"The quickest way is through the park, but if it\'s dark I\'d take the main road instead, since …"',
      C1: '"It\'s easier than it sounds — once you\'ve passed the mosque, just follow the crowd and you can\'t miss it."',
    },
  },
  {
    title: L('Sayohat', 'Путешествие', 'A trip'),
    skill: 'explanation', mode: 'speak',
    sets: [
      L("Eng yaxshi eslab qolgan sayohatingiz haqida gapirib bering.", 'Расскажите о поездке, которая вам запомнилась больше всего.', 'Tell the story of the trip you remember best.'),
      L("Qachondir borishni orzu qilgan joyingiz haqida gapiring.", 'Расскажите о месте, куда вы мечтаете поехать.', 'Talk about a place you dream of visiting.'),
    ],
    actions: [
      act('where_when', L("Qayer va qachon", 'Куда и когда', 'Where and when'), L("Joy va vaqtni aytdi.", 'Назвал место и время.', 'Gave the place and the time.'), L("Faqat bittasini.", 'Только одно.', 'Only one of them.'), ['went to', 'go to', 'last year', 'summer', 'ago', 'visited', 'want to']),
      act('who_how', L("Kim bilan va qanday", 'С кем и как', 'Who with and how'), L("Kim bilan va qanday transportda borganini aytdi.", 'Сказал, с кем и на чём ехал.', 'Said who they went with and how they travelled.'), L("Faqat bittasini.", 'Только одно.', 'Only one of them.'), ['with my', 'by plane', 'by train', 'by car', 'flew', 'drove', 'alone']),
      act('events', L("Nima qildi", 'Что делали', 'What happened'), L("Kamida ikki voqeani tartib bilan aytdi.", 'Рассказал не меньше двух событий по порядку.', 'Told at least two events in order.'), L("Bitta voqea.", 'Одно событие.', 'One event.'), ['first', 'then', 'after that', 'we saw', 'we visited', 'went', 'finally']),
      act('impression', L("Taassurot", 'Впечатления', 'Impressions'), L("Nima yoqqani yoki yoqmaganini sababi bilan aytdi.", 'Сказал, что понравилось или нет и почему.', 'Said what they liked or disliked, and why.'), L("Sababsiz.", 'Без причины.', 'No reason.'), ['amazing', 'beautiful', 'liked', 'loved', "didn't like", 'because', 'best']),
      act('future', L("Keyingi safar", 'В следующий раз', 'Next time'), L("Kelajakdagi reja yoki tavsiya aytdi.", 'Назвал план или совет на будущее.', 'Gave a plan or advice for next time.'), L("Juda umumiy.", 'Слишком общо.', 'Too general.'), ['next time', 'will', 'going to', 'would like', 'want to', 'recommend']),
    ],
    examples: {
      A1: '"Last summer I went to Samarkand. I went with my family. It was beautiful."',
      A2: '"We went by train and then we visited the Registan. I liked it because it was very old."',
      B1: '"The first day went wrong because we missed the train, but in the end it turned out to be …"',
      B2: '"Looking back, the trip changed the way I think about travelling, mainly because …"',
      C1: '"I\'d been warned it would be overwhelming, but nothing quite prepared me for …"',
    },
  },
  {
    title: L("Rejalarim", 'Мои планы', 'My plans'),
    skill: 'explanation', mode: 'speak',
    sets: [
      L("Keyingi bir yilga rejalaringiz haqida gapiring.", 'Расскажите о планах на ближайший год.', 'Talk about your plans for the next year.'),
      L("Besh yildan keyin oʻzingizni qayerda koʻrishingizni gapirib bering.", 'Расскажите, где вы видите себя через пять лет.', 'Say where you see yourself in five years.'),
    ],
    actions: [
      act('plan', L("Asosiy reja", 'Главный план', 'Main plan'), L("Asosiy rejasini aniq aytdi.", 'Ясно назвал главный план.', 'Stated the main plan clearly.'), L("Noaniq.", 'Неясно.', 'Unclear.'), ['going to', 'will', 'plan', 'want to', 'hope to', 'would like']),
      act('reason', L("Sabab", 'Зачем', 'Reason'), L("Nima uchun shu reja muhimligini aytdi.", 'Объяснил, почему план важен.', 'Explained why the plan matters.'), L("Sabab juda qisqa.", 'Причина слишком короткая.', 'Reason too short.'), ['because', 'so that', 'reason', 'important', 'want to be']),
      act('steps', L("Qadamlar", 'Шаги', 'Steps'), L("Kamida ikki aniq qadamni aytdi.", 'Назвал минимум два конкретных шага.', 'Gave at least two concrete steps.'), L("Bitta qadam.", 'Один шаг.', 'One step.'), ['first', 'then', 'need to', 'have to', 'start', 'next']),
      act('difficulty', L("Qiyinchilik", 'Трудности', 'Difficulties'), L("Mumkin boʻlgan qiyinchilik va yechimni aytdi.", 'Назвал возможную трудность и как её решить.', 'Named a possible difficulty and how to deal with it.'), L("Faqat qiyinchilikni aytdi.", 'Назвал трудность без решения.', 'Named a difficulty without a solution.'), ['difficult', 'problem', 'hard', 'but', 'if', 'might']),
      act('feeling', L("His-tuygʻu", 'Ожидания', 'Feelings about it'), L("Rejaga munosabatini aytdi.", 'Сказал, что чувствует по поводу плана.', 'Said how they feel about it.'), L("Juda umumiy.", 'Слишком общо.', 'Too general.'), ['excited', 'nervous', 'happy', 'worried', 'looking forward', 'hope']),
    ],
    examples: {
      A1: '"Next year I want to learn English. I want to travel."',
      A2: '"I\'m going to start a new course in September because I want a better job."',
      B1: '"First I need to pass the exam, and then I\'m hoping to find a place where …"',
      B2: '"If everything goes to plan, I\'ll have finished my degree by then, although I\'m aware that …"',
      C1: '"I try not to plan too rigidly — what matters more to me is keeping certain doors open, such as …"',
    },
  },
  {
    title: L("Doʻstga xat", 'Письмо другу', 'A letter to a friend'),
    skill: 'writing', mode: 'write',
    sets: [
      L("Uzoq vaqt koʻrishmagan doʻstingizga xat yozing: yangiliklaringizni aytib bering va uni mehmonga taklif qiling.", 'Напишите другу, которого давно не видели: расскажите новости и пригласите в гости.', 'Write to a friend you have not seen for a long time: share your news and invite them to visit.'),
      L("Doʻstingiz yaqinda yangi ishga kirdi. Uni tabriklab xat yozing va oʻz yangiliklaringizni aytib bering.", 'Друг недавно устроился на новую работу. Поздравьте его письмом и расскажите свои новости.', 'Your friend has just started a new job. Write to congratulate them and share your own news.'),
    ],
    actions: [
      act('opening', L("Murojaat", 'Приветствие', 'Opening'), L("Doʻstona murojaat bilan boshladi.", 'Начал с дружеского приветствия.', 'Opened with a friendly greeting.'), L("Murojaat yoʻq yoki rasmiy.", 'Без приветствия или слишком официально.', 'No greeting, or too formal.'), ['dear', 'hi', 'hello', 'how are you', 'hope you']),
      act('news', L("Yangiliklar", 'Новости', 'News'), L("Kamida ikki yangilikni aytdi.", 'Рассказал минимум две новости.', 'Shared at least two pieces of news.'), L("Bitta yangilik.", 'Одна новость.', 'One piece of news.'), ['i have', "i've", 'recently', 'last month', 'now i', 'new']),
      act('question', L("Doʻst haqida savol", 'Вопрос о друге', 'Question to the friend'), L("Doʻstining hayoti haqida soʻradi.", 'Спросил о жизни друга.', 'Asked about the friend\'s life.'), L("Savol umumiy.", 'Вопрос слишком общий.', 'Very general question.'), ['how is', 'how are', 'what about', 'do you', 'are you', '?']),
      act('purpose', L("Taklif yoki tabrik", 'Приглашение или поздравление', 'Invitation or congratulations'), L("Maqsadni aniq aytdi (sana yoki tafsilot bilan).", 'Ясно сказал цель письма, с датой или деталями.', 'Stated the purpose clearly, with a date or details.'), L("Tafsilotsiz.", 'Без деталей.', 'No details.'), ['come', 'visit', 'invite', 'congratulations', 'well done', 'would you like']),
      act('closing', L("Yakun", 'Завершение', 'Closing'), L("Odatiy yakunlovchi ibora va ism bilan tugatdi.", 'Закончил прощальной фразой и подписью.', 'Ended with a closing phrase and a name.'), L("Faqat bittasini.", 'Только одно.', 'Only one of them.'), ['best wishes', 'see you', 'love', 'take care', 'write soon', 'regards']),
    ],
    examples: {
      A1: '"Hi Anna, How are you? I am fine. I have a new job. Come to my house on Sunday! Best wishes, …"',
      A2: '"I moved to a new flat last month and it is really nice, but it is far from my work."',
      B1: '"It\'s been ages since we last spoke — so much has happened! The biggest news is that …"',
      B2: '"I was thrilled to hear about your new job; it sounds like exactly the kind of challenge you\'d been looking for."',
      C1: '"I\'ve been meaning to write for weeks, but life has a way of getting in the way, as you know only too well …"',
    },
  },
];

// ---------- сборка вариантов ----------
function build(tp) {
  const variants = [];
  for (const set of [1, 2]) {
    for (const level of LEVELS) {
      const s = tp.sets[set - 1];
      const d = DEMAND[tp.mode][level];
      variants.push({
        level,
        set_no: set,
        instruction: L(`${s.uz} ${d.uz}`, `${s.ru} ${d.ru}`, `${s.en} ${d.en}`),
        partner_card: tp.partner ? tp.partner[set - 1] : null,
        facts: [],
        supports: SUPPORTS[level],
        example: tp.examples[level],
        criteria: criteriaFor(level),
      });
    }
  }
  return {
    topic: { title: tp.title, skill: tp.skill, task_type: 'open', actions: tp.actions },
    variants,
  };
}

module.exports = { course, topics: topics.map(build) };
