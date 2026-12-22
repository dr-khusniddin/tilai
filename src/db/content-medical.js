'use strict';
// Стартовый контент: курс «Medical English», тема «Первичный опрос» (разделы 4–6 ТЗ).
// Методист может редактировать всё через интерфейс.

const L = (uz, ru, en) => ({ uz, ru, en });

const course = {
  slug: 'medical-english',
  title: L('Tibbiy ingliz tili', 'Медицинский английский', 'Medical English'),
  domain: 'medical',
};

const actions = [
  {
    key: 'intro',
    title: L("Oʻzini tanishtirish va ismni aniqlash", 'Представиться и уточнить имя', 'Introduce yourself and confirm the name'),
    full: L("Oʻzini va rolini aytdi, bemor ismini aniqladi.", 'Назвал себя и свою роль, уточнил имя пациента.', 'Gave own name and role and confirmed the patient\'s name.'),
    partial: L('Ikkisidan faqat birini bajardi.', 'Выполнил только одно из двух.', 'Did only one of the two.'),
    none: L("Hech birini bajarmadi yoki ismni notoʻgʻri aytdi.", 'Не выполнил ни одного или назвал неверное имя.', 'Did neither, or used the wrong name.'),
    keywords: ['my name', "i'm", 'i am', 'your name', 'doctor'],
  },
  {
    key: 'complaint',
    title: L('Asosiy shikoyatni aniqlash', 'Выяснить основную жалобу', 'Find out the main complaint'),
    full: L("Shikoyat va ogʻriq joyini aniqladi.", 'Выяснил жалобу и место боли.', 'Found out the complaint and where it hurts.'),
    partial: L("Shikoyatni ogʻriq joyisiz aniqladi.", 'Выяснил жалобу без места боли.', 'Found out the complaint but not where it hurts.'),
    none: L("Shikoyatni aniqlamadi yoki buzib koʻrsatdi.", 'Не выяснил жалобу или исказил её.', 'Did not find out the complaint, or distorted it.'),
    keywords: ['hurt', 'pain', 'problem', 'wrong', 'bother'],
  },
  {
    key: 'onset',
    title: L('Boshlanish vaqtini aniqlash', 'Уточнить время начала', 'Establish when it started'),
    full: L("Kun va kun qismi yoki aniq vaqt (bemor kartasi boʻyicha).", 'Точный день и время суток или час (по карточке пациента).', 'Exact day and part of day or hour (as on the patient card).'),
    partial: L("Kun aytildi, lekin kun qismi aytilmadi.", 'Назван день без времени суток.', 'Day given without the part of the day.'),
    none: L("Soʻramadi yoki kunni notoʻgʻri koʻrsatdi.", 'Не спросил или указал неверный день.', 'Did not ask, or got the day wrong.'),
    keywords: ['when', 'start', 'began', 'yesterday', 'time'],
  },
  {
    key: 'intensity',
    title: L('Intensivlikni aniqlash', 'Определить интенсивность', 'Establish the intensity'),
    full: L("Shkala boʻyicha son oldi (masalan, 10 dan 6).", 'Получил число по шкале (например, 6 из 10).', 'Got a number on a scale (e.g. 6 out of 10).'),
    partial: L("Faqat sifat bahosi, sonsiz.", 'Только качественная оценка без числа.', 'Only a description, no number.'),
    none: L("Soʻramadi yoki javobni buzdi.", 'Не спросил или исказил ответ.', 'Did not ask, or distorted the answer.'),
    keywords: ['scale', 'out of ten', 'out of 10', 'how bad', 'how strong', 'ten'],
  },
  {
    key: 'summary',
    title: L("Qisqa qayta aytish bilan tushunishni tekshirish", 'Проверить понимание кратким пересказом', 'Check understanding with a short summary'),
    full: L("Asosiy faktlarni qayta aytdi va bemorga tuzatish imkonini berdi.", 'Пересказал ключевые факты и дал пациенту возможность поправить.', 'Summarised the key facts and let the patient correct them.'),
    partial: L("Qayta aytish toʻliq emas yoki toʻgʻriligi soʻralmadi.", 'Пересказ неполный или без вопроса о верности.', 'Summary incomplete, or did not check it was correct.'),
    none: L("Qayta aytish yoʻq yoki buzilgan fakt tuzatilmadi.", 'Нет пересказа или искажённый факт не исправлен.', 'No summary, or a distorted fact left uncorrected.'),
    keywords: ['you said', 'so ', 'let me check', 'right?', 'correct?', 'understood'],
  },
];

const CRIT = {
  interaction: L("Oʻzaro muloqot", 'Взаимодействие', 'Interaction'),
  vocabulary: L("Leksika", 'Лексика', 'Vocabulary'),
  clarity: L('Tushunarlilik', 'Понятность', 'Clarity'),
  accuracy: L("Nutq aniqligi", 'Точность речи', 'Accuracy'),
};

const descriptors = {
  A1: [
    L("Maʼno boʻyicha javob beradi, kerak boʻlsa takrorlashni soʻraydi.", 'Отвечает по смыслу, при необходимости просит повторить.', 'Responds to the meaning; asks for repetition when needed.'),
    L("Ogʻriq joyi, son va vaqtni oddiy soʻzlar bilan aytadi.", 'Называет место боли, число и время простыми словами.', 'Names the place of pain, a number and the time in simple words.'),
    L("Namuna boʻyicha qisqa tushunarli savol beradi.", 'Задаёт короткий понятный вопрос по образцу.', 'Asks a short, clear question following a model.'),
    L("Artikl tushib qolsa ham oddiy ibora maʼnoni saqlaydi.", 'Простая фраза сохраняет смысл, даже если пропущен артикль.', 'A simple phrase keeps its meaning even if an article is missing.'),
  ],
  A2: [
    L("Javobga bogʻliq qoʻshimcha savol beradi.", 'Задаёт связанный с ответом дополнительный вопрос.', 'Asks a follow-up question linked to the answer.'),
    L("Kun qismlarini va ogʻriqni tasvirlovchi soʻzlarni farqlaydi.", 'Различает части суток и слова для описания боли.', 'Distinguishes parts of the day and words describing pain.'),
    L("Savolni qisqa tushunarli qismlarga boʻladi.", 'Делит вопрос на короткие понятные части.', 'Breaks a question into short, clear parts.'),
    L("Savollarda «hozir» va «kecha»ni farqlaydi.", 'Различает «сейчас» и «вчера» в вопросах.', 'Distinguishes "now" and "yesterday" in questions.'),
  ],
  B1: [
    L("Tafsilotni mustaqil aniqlaydi va bemorga xulosani tuzatish imkonini beradi.", 'Самостоятельно уточняет деталь и даёт пациенту возможность исправить итог.', 'Clarifies a detail independently and lets the patient correct the summary.'),
    L("Shikoyatni oʻz soʻzlari bilan tasvirlaydi.", 'Описывает жалобу своими словами.', 'Describes the complaint in own words.'),
    L("Savollarni bogʻlaydi va qisqa xulosa qiladi.", 'Связывает вопросы и кратко подводит итог.', 'Links questions together and briefly sums up.'),
    L("Voqealar tartibi va davomiyligini chalkashtirmay yetkazadi.", 'Передаёт порядок событий и длительность без путаницы.', 'Conveys the order of events and duration without confusion.'),
  ],
  B2: [
    L("Ikki xil talqinni sezadi va kerakligini tekshiradi.", 'Замечает две возможные трактовки и проверяет нужную.', 'Notices two possible readings and checks the right one.'),
    L("Tushunarsiz atamani maishiy ibora bilan almashtiradi.", 'Заменяет непонятный термин бытовым выражением.', 'Replaces an unclear term with an everyday expression.'),
    L("Tushunmovchilikda savol shaklini oʻzgartiradi.", 'Меняет форму вопроса при непонимании.', 'Rephrases a question when it is not understood.'),
    L("Boshidagi va suhbat paytidagi intensivlikni farqlaydi.", 'Различает интенсивность в начале и в момент беседы.', 'Distinguishes intensity at onset and at the time of the conversation.'),
  ],
  C1: [
    L("Xavotirni tan oladi, savolga qaytadi va xulosani kelishadi.", 'Признаёт тревогу, возвращается к вопросу и согласует итог.', 'Acknowledges worry, returns to the question and agrees the summary.'),
    L("Shikoyat nozikliklarini tushunarli soʻzlar bilan aniq yetkazadi.", 'Точно передаёт оттенки жалобы понятными словами.', 'Conveys the nuances of the complaint precisely in plain words.'),
    L("Tafsilotlarni bosimsiz, odob bilan aniqlaydi.", 'Тактично уточняет детали без давления.', 'Tactfully clarifies details without pressure.'),
    L("Tasdiqlangan faktni taxmindan ajratadi.", 'Отделяет подтверждённый факт от предположения.', 'Separates confirmed facts from assumptions.'),
  ],
};

const criteriaFor = (level) =>
  Object.keys(CRIT).map((key, i) => ({ key, title: CRIT[key], descriptor: descriptors[level][i] }));

const instructions = {
  A1: L("Karta boʻyicha soʻrov oʻtkazing: ibora boshlanishlari, rasm va ogʻriq shkalasidan foydalaning. Takrorlashni soʻrash mumkin.",
        'Проведите опрос по карточке с началами фраз, рисунком и шкалой боли. Разрешён повтор реплики.', 'Interview the patient using the card with sentence starters, a picture and a pain scale. You may ask for repetition.'),
  A2: L("Kalit soʻzlar roʻyxatidan foydalaning. Vaqt haqida oddiy qoʻshimcha savol bering.",
        'Используйте список ключевых слов. Задайте простой дополнительный вопрос о времени.', 'Use the keyword list. Ask a simple follow-up question about the time.'),
  B1: L("Tayyor iboralarsiz savollarni javoblar bilan bogʻlang va bitta tafsilotni mustaqil aniqlang.",
        'Без готовых фраз свяжите вопросы с ответами и самостоятельно уточните одну деталь.', 'Without ready-made phrases, link your questions to the answers and clarify one detail on your own.'),
  B2: L("Tayanchlarsiz noaniq gapni aniqlang va javobni tushunarli soʻzlar bilan qayta ifodalang.",
        'Без опор уточните неоднозначное высказывание и перефразируйте ответ понятными словами.', 'Without supports, clarify an ambiguous statement and rephrase the answer in plain words.'),
  C1: L("Tayanchlarsiz bemor xavotiriga javob bering, suhbatni maqsadga odob bilan qaytaring va xulosani kelishing.",
        'Без опор отреагируйте на тревогу пациента, тактично верните разговор к цели и согласуйте итог.', 'Without supports, respond to the patient\'s worry, tactfully bring the conversation back to its goal and agree a summary.'),
};

const supports = {
  A1: [L('Ibora boshlanishlari', 'Начала фраз', 'Sentence starters'), L("Rasm va ogʻriq shkalasi", 'Рисунок и шкала боли', 'Picture and pain scale'), L('Takrorlashni soʻrash', 'Повтор реплики', 'Asking for repetition')],
  A2: [L("Kalit soʻzlar roʻyxati", 'Список ключевых слов', 'Keyword list')],
  B1: [], B2: [], C1: [],
};

const examples = {
  A1: '"Where does it hurt? ... Six out of ten? ... It started yesterday, right?"',
  A2: '"Did it start in the morning or in the evening?"',
  B1: '"You said it started after dinner. Do you remember what time it was?"',
  B2: '"When you say six, do you mean how it feels now or how it felt last night?"',
  C1: '"I can hear how worrying this is. Before we go on, may I check that I\'ve understood you correctly?"',
};

function partnerCard(set, level) {
  if (set === 1) {
    const base = L(
      "Alex Morgan, 24 yosh. Kecha kechqurundan beri boshi ogʻriydi. Ogʻriq peshona sohasida, 10 dan 6. Vaqt soʻralsa: \"After dinner, around eight.\" Notoʻgʻri qayta aytilsa, bir marta tuzating.",
      'Alex Morgan, 24 года. Болит голова со вчерашнего вечера. Боль в области лба, 6 из 10. Если уточняют время: "After dinner, around eight." При неверном пересказе один раз поправьте собеседника.',
      'Alex Morgan, 24. Headache since yesterday evening. Pain in the forehead, 6 out of 10. If asked about the time: "After dinner, around eight." If retold incorrectly, correct once.'
    );
    if (level === 'C1') {
      for (const k of ['uz', 'ru', 'en']) base[k] += ' + "I\'m worried this might be serious."';
    }
    return base;
  }
  const base = L(
    "Sam Lee, 31 yosh. Bugun ertalabdan beri qorni ogʻriydi. Ogʻriq qorinning pastki qismida, 10 dan 5. Vaqt soʻralsa: \"Before breakfast, around seven.\" Notoʻgʻri qayta aytilsa, bir marta tuzating.",
    'Sam Lee, 31 год. Болит живот с сегодняшнего утра. Боль внизу живота, 5 из 10. Если уточняют время: "Before breakfast, around seven." При неверном пересказе один раз поправьте собеседника.',
    'Sam Lee, 31. Stomach ache since this morning. Pain in the lower abdomen, 5 out of 10. If asked about the time: "Before breakfast, around seven." If retold incorrectly, correct once.'
  );
  if (level === 'C1') for (const k of ['uz', 'ru', 'en']) base[k] += ' + "I\'m worried this might be serious."';
  return base;
}

function facts(set) {
  return set === 1
    ? [L('Ism: Alex Morgan', 'Имя: Alex Morgan', 'Name: Alex Morgan'), L("Shikoyat: bosh ogʻrigʻi, peshona", 'Жалоба: головная боль, лоб', 'Complaint: headache, forehead'), L('Boshlanishi: kecha, soat 8 atrofida', 'Начало: вчера, около 8 вечера', 'Onset: yesterday, around 8 pm'), L('Intensivlik: 6/10', 'Интенсивность: 6/10', 'Intensity: 6/10')]
    : [L('Ism: Sam Lee', 'Имя: Sam Lee', 'Name: Sam Lee'), L("Shikoyat: qorin ogʻrigʻi, pastki qism", 'Жалоба: боль внизу живота', 'Complaint: lower abdominal pain'), L('Boshlanishi: bugun, soat 7 atrofida', 'Начало: сегодня, около 7 утра', 'Onset: today, around 7 am'), L('Intensivlik: 5/10', 'Интенсивность: 5/10', 'Intensity: 5/10')];
}

const topic = {
  title: L("Birlamchi soʻrov", 'Первичный опрос', 'Initial patient interview'),
  skill: 'dialogue',
  task_type: 'open',
  actions,
};

const variants = [];
for (const set of [1, 2]) {
  for (const level of ['A1', 'A2', 'B1', 'B2', 'C1']) {
    variants.push({
      level,
      set_no: set,
      instruction: instructions[level],
      partner_card: partnerCard(set, level),
      facts: facts(set),
      supports: supports[level],
      example: examples[level],
      criteria: criteriaFor(level),
    });
  }
}

module.exports = { course, topic, variants };
