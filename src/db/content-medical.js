'use strict';
// Стартовый контент: курс «Medical English», тема «Первичный опрос» (разделы 4–6 ТЗ).
// Методист может редактировать всё через интерфейс.

const L = (uz, ru, en) => ({ uz, ru, en: en || ru });

const course = {
  slug: 'medical-english',
  title: L('Tibbiy ingliz tili', 'Медицинский английский', 'Medical English'),
  domain: 'medical',
};

const actions = [
  {
    key: 'intro',
    title: L("O'zini tanishtirish va ismni aniqlash", 'Представиться и уточнить имя'),
    full: L("O'zini va rolini aytdi, bemor ismini aniqladi.", 'Назвал себя и свою роль, уточнил имя пациента.'),
    partial: L('Ikkisidan faqat birini bajardi.', 'Выполнил только одно из двух.'),
    none: L("Hech birini bajarmadi yoki ismni noto'g'ri aytdi.", 'Не выполнил ни одного или назвал неверное имя.'),
    keywords: ['my name', "i'm", 'i am', 'your name', 'doctor'],
  },
  {
    key: 'complaint',
    title: L('Asosiy shikoyatni aniqlash', 'Выяснить основную жалобу'),
    full: L("Shikoyat va og'riq joyini aniqladi.", 'Выяснил жалобу и место боли.'),
    partial: L("Shikoyatni og'riq joyisiz aniqladi.", 'Выяснил жалобу без места боли.'),
    none: L("Shikoyatni aniqlamadi yoki buzib ko'rsatdi.", 'Не выяснил жалобу или исказил её.'),
    keywords: ['hurt', 'pain', 'problem', 'wrong', 'bother'],
  },
  {
    key: 'onset',
    title: L('Boshlanish vaqtini aniqlash', 'Уточнить время начала'),
    full: L("Kun va kun qismi yoki aniq vaqt (bemor kartasi bo'yicha).", 'Точный день и время суток или час (по карточке пациента).'),
    partial: L("Kun aytildi, lekin kun qismi aytilmadi.", 'Назван день без времени суток.'),
    none: L("So'ramadi yoki kunni noto'g'ri ko'rsatdi.", 'Не спросил или указал неверный день.'),
    keywords: ['when', 'start', 'began', 'yesterday', 'time'],
  },
  {
    key: 'intensity',
    title: L('Intensivlikni aniqlash', 'Определить интенсивность'),
    full: L("Shkala bo'yicha son oldi (masalan, 10 dan 6).", 'Получил число по шкале (например, 6 из 10).'),
    partial: L("Faqat sifat bahosi, sonsiz.", 'Только качественная оценка без числа.'),
    none: L("So'ramadi yoki javobni buzdi.", 'Не спросил или исказил ответ.'),
    keywords: ['scale', 'out of ten', 'out of 10', 'how bad', 'how strong', 'ten'],
  },
  {
    key: 'summary',
    title: L("Qisqa qayta aytish bilan tushunishni tekshirish", 'Проверить понимание кратким пересказом'),
    full: L("Asosiy faktlarni qayta aytdi va bemorga tuzatish imkonini berdi.", 'Пересказал ключевые факты и дал пациенту возможность поправить.'),
    partial: L("Qayta aytish to'liq emas yoki to'g'riligi so'ralmadi.", 'Пересказ неполный или без вопроса о верности.'),
    none: L("Qayta aytish yo'q yoki buzilgan fakt tuzatilmadi.", 'Нет пересказа или искажённый факт не исправлен.'),
    keywords: ['you said', 'so ', 'let me check', 'right?', 'correct?', 'understood'],
  },
];

const CRIT = {
  interaction: L("O'zaro muloqot", 'Взаимодействие', 'Interaction'),
  vocabulary: L("Leksika", 'Лексика', 'Vocabulary'),
  clarity: L('Tushunarlilik', 'Понятность', 'Clarity'),
  accuracy: L("Nutq aniqligi", 'Точность речи', 'Accuracy'),
};

const descriptors = {
  A1: [
    L("Ma'no bo'yicha javob beradi, kerak bo'lsa takrorlashni so'raydi.", 'Отвечает по смыслу, при необходимости просит повторить.'),
    L("Og'riq joyi, son va vaqtni oddiy so'zlar bilan aytadi.", 'Называет место боли, число и время простыми словами.'),
    L("Namuna bo'yicha qisqa tushunarli savol beradi.", 'Задаёт короткий понятный вопрос по образцу.'),
    L("Artikl tushib qolsa ham oddiy ibora ma'noni saqlaydi.", 'Простая фраза сохраняет смысл, даже если пропущен артикль.'),
  ],
  A2: [
    L("Javobga bog'liq qo'shimcha savol beradi.", 'Задаёт связанный с ответом дополнительный вопрос.'),
    L("Kun qismlarini va og'riqni tasvirlovchi so'zlarni farqlaydi.", 'Различает части суток и слова для описания боли.'),
    L("Savolni qisqa tushunarli qismlarga bo'ladi.", 'Делит вопрос на короткие понятные части.'),
    L("Savollarda «hozir» va «kecha»ni farqlaydi.", 'Различает «сейчас» и «вчера» в вопросах.'),
  ],
  B1: [
    L("Tafsilotni mustaqil aniqlaydi va bemorga xulosani tuzatish imkonini beradi.", 'Самостоятельно уточняет деталь и даёт пациенту возможность исправить итог.'),
    L("Shikoyatni o'z so'zlari bilan tasvirlaydi.", 'Описывает жалобу своими словами.'),
    L("Savollarni bog'laydi va qisqa xulosa qiladi.", 'Связывает вопросы и кратко подводит итог.'),
    L("Voqealar tartibi va davomiyligini chalkashtirmay yetkazadi.", 'Передаёт порядок событий и длительность без путаницы.'),
  ],
  B2: [
    L("Ikki xil talqinni sezadi va kerakligini tekshiradi.", 'Замечает две возможные трактовки и проверяет нужную.'),
    L("Tushunarsiz atamani maishiy ibora bilan almashtiradi.", 'Заменяет непонятный термин бытовым выражением.'),
    L("Tushunmovchilikda savol shaklini o'zgartiradi.", 'Меняет форму вопроса при непонимании.'),
    L("Boshidagi va suhbat paytidagi intensivlikni farqlaydi.", 'Различает интенсивность в начале и в момент беседы.'),
  ],
  C1: [
    L("Xavotirni tan oladi, savolga qaytadi va xulosani kelishadi.", 'Признаёт тревогу, возвращается к вопросу и согласует итог.'),
    L("Shikoyat nozikliklarini tushunarli so'zlar bilan aniq yetkazadi.", 'Точно передаёт оттенки жалобы понятными словами.'),
    L("Tafsilotlarni bosimsiz, odob bilan aniqlaydi.", 'Тактично уточняет детали без давления.'),
    L("Tasdiqlangan faktni taxmindan ajratadi.", 'Отделяет подтверждённый факт от предположения.'),
  ],
};

const criteriaFor = (level) =>
  Object.keys(CRIT).map((key, i) => ({ key, title: CRIT[key], descriptor: descriptors[level][i] }));

const instructions = {
  A1: L("Karta bo'yicha so'rov o'tkazing: ibora boshlanishlari, rasm va og'riq shkalasidan foydalaning. Takrorlashni so'rash mumkin.",
        'Проведите опрос по карточке с началами фраз, рисунком и шкалой боли. Разрешён повтор реплики.'),
  A2: L("Kalit so'zlar ro'yxatidan foydalaning. Vaqt haqida oddiy qo'shimcha savol bering.",
        'Используйте список ключевых слов. Задайте простой дополнительный вопрос о времени.'),
  B1: L("Tayyor iboralarsiz savollarni javoblar bilan bog'lang va bitta tafsilotni mustaqil aniqlang.",
        'Без готовых фраз свяжите вопросы с ответами и самостоятельно уточните одну деталь.'),
  B2: L("Tayanchlarsiz noaniq gapni aniqlang va javobni tushunarli so'zlar bilan qayta ifodalang.",
        'Без опор уточните неоднозначное высказывание и перефразируйте ответ понятными словами.'),
  C1: L("Tayanchlarsiz bemor xavotiriga javob bering, suhbatni maqsadga odob bilan qaytaring va xulosani kelishing.",
        'Без опор отреагируйте на тревогу пациента, тактично верните разговор к цели и согласуйте итог.'),
};

const supports = {
  A1: [L('Ibora boshlanishlari', 'Начала фраз'), L("Rasm va og'riq shkalasi", 'Рисунок и шкала боли'), L('Takrorlashni so‘rash', 'Повтор реплики')],
  A2: [L("Kalit so'zlar ro'yxati", 'Список ключевых слов')],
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
      "Alex Morgan, 24 yosh. Kecha kechqurundan beri boshi og'riydi. Og'riq peshona sohasida, 10 dan 6. Vaqt so'ralsa: \"After dinner, around eight.\" Noto'g'ri qayta aytilsa, bir marta tuzating.",
      'Alex Morgan, 24 года. Болит голова со вчерашнего вечера. Боль в области лба, 6 из 10. Если уточняют время: "After dinner, around eight." При неверном пересказе один раз поправьте собеседника.',
      'Alex Morgan, 24. Headache since yesterday evening. Pain in the forehead, 6 out of 10. If asked about the time: "After dinner, around eight." If retold incorrectly, correct once.'
    );
    if (level === 'C1') {
      for (const k of ['uz', 'ru', 'en']) base[k] += ' + "I\'m worried this might be serious."';
    }
    return base;
  }
  const base = L(
    "Sam Lee, 31 yosh. Bugun ertalabdan beri qorni og'riydi. Og'riq qorinning pastki qismida, 10 dan 5. Vaqt so'ralsa: \"Before breakfast, around seven.\" Noto'g'ri qayta aytilsa, bir marta tuzating.",
    'Sam Lee, 31 год. Болит живот с сегодняшнего утра. Боль внизу живота, 5 из 10. Если уточняют время: "Before breakfast, around seven." При неверном пересказе один раз поправьте собеседника.',
    'Sam Lee, 31. Stomach ache since this morning. Pain in the lower abdomen, 5 out of 10. If asked about the time: "Before breakfast, around seven." If retold incorrectly, correct once.'
  );
  if (level === 'C1') for (const k of ['uz', 'ru', 'en']) base[k] += ' + "I\'m worried this might be serious."';
  return base;
}

function facts(set) {
  return set === 1
    ? [L('Ism: Alex Morgan', 'Имя: Alex Morgan'), L("Shikoyat: bosh og'rig'i, peshona", 'Жалоба: головная боль, лоб'), L('Boshlanishi: kecha, soat 8 atrofida', 'Начало: вчера, около 8 вечера'), L('Intensivlik: 6/10', 'Интенсивность: 6/10')]
    : [L('Ism: Sam Lee', 'Имя: Sam Lee'), L("Shikoyat: qorin og'rig'i, pastki qism", 'Жалоба: боль внизу живота'), L('Boshlanishi: bugun, soat 7 atrofida', 'Начало: сегодня, около 7 утра'), L('Intensivlik: 5/10', 'Интенсивность: 5/10')];
}

const topic = {
  title: L("Birlamchi so'rov", 'Первичный опрос', 'Initial patient interview'),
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
