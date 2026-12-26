'use strict';
// Банк вопросов входной диагностики. По 8 вопросов на уровень: 2 аудирования, 2 чтения, 2 грамматики, 2 лексики.
// Правильный ответ всегда первый в списке: сервер перемешивает варианты для каждого студента
// и никогда не отдаёт ключ в браузер.

const LEVELS = ['A1', 'A2', 'B1', 'B2', 'C1'];

const q = (id, level, section, prompt, options, extra = {}) => ({ id, level, section, prompt, options, ...extra });

const ITEMS = [
  // ---------- A1 ----------
  q('a1l1', 'A1', 'listening', 'How old is Sara?', ['25', '15', '35', '52'], { audio: 'Hello, my name is Sara. I am twenty-five years old.' }),
  q('a1l2', 'A1', 'listening', 'When does the shop open?', ['At 9 o\'clock', 'At 7 o\'clock', 'At 11 o\'clock', 'At 1 o\'clock'], { audio: 'The shop opens at nine o\'clock in the morning.' }),
  q('a1r1', 'A1', 'reading', 'What is Max?', ['Tom\'s dog', 'Tom\'s brother', 'A city', 'A teacher'], { passage: 'Tom lives in London. He has a dog. The dog\'s name is Max.' }),
  q('a1r2', 'A1', 'reading', 'Can you go to Café Sun on Saturday?', ['No, it is closed', 'Yes, in the morning', 'Yes, in the evening', 'Only at 8:00'], { passage: 'Café Sun. Open: Monday – Friday, 8:00 – 18:00. Closed at the weekend.' }),
  q('a1g1', 'A1', 'grammar', 'She ___ a doctor.', ['is', 'am', 'are', 'be']),
  q('a1g2', 'A1', 'grammar', 'There ___ two apples on the table.', ['are', 'is', 'am', 'be']),
  q('a1v1', 'A1', 'vocabulary', 'I drink ___ in the morning.', ['coffee', 'chair', 'window', 'shoe']),
  q('a1v2', 'A1', 'vocabulary', 'The opposite of "hot" is ___.', ['cold', 'big', 'old', 'fast']),

  // ---------- A2 ----------
  q('a2l1', 'A2', 'listening', 'How did the speaker go to work today?', ['By taxi', 'By bus', 'On foot', 'By train'], { audio: 'I usually go to work by bus, but today I took a taxi because I was late.' }),
  q('a2l2', 'A2', 'listening', 'When does the train leave?', ['At 10:30', 'At 4:10', 'At 10:04', 'At 4:30'], { audio: 'The train to Samarkand leaves from platform four at half past ten.' }),
  q('a2r1', 'A2', 'reading', 'Why can\'t Dilnoza come to the party?', ['Her sister\'s wedding is that day', 'She is ill', 'She has to work', 'She forgot about it'], { passage: 'Dear Ali, I\'m sorry I can\'t come to your party on Saturday. My sister is getting married that day. Let\'s meet next week. — Dilnoza' }),
  q('a2r2', 'A2', 'reading', 'On 5 June the swimming pool is ___.', ['closed', 'open in the morning', 'open only for children', 'open until late'], { passage: 'Notice: The swimming pool will be closed for repairs from 3 to 10 June.' }),
  q('a2g1', 'A2', 'grammar', 'Yesterday we ___ to the cinema.', ['went', 'go', 'goes', 'going']),
  q('a2g2', 'A2', 'grammar', 'This book is ___ than that one.', ['more interesting', 'interesting', 'most interesting', 'the more interesting']),
  q('a2v1', 'A2', 'vocabulary', 'I\'m hungry. Let\'s have ___.', ['lunch', 'a sleep', 'a shower', 'homework']),
  q('a2v2', 'A2', 'vocabulary', 'He ___ his keys, so he couldn\'t open the door.', ['lost', 'found', 'opened', 'bought']),

  // ---------- B1 ----------
  q('b1l1', 'B1', 'listening', 'Why did the speaker choose engineering?', ['The speaker enjoys building things', 'Medicine was too expensive', 'A parent made the decision', 'There were no places in medicine'], { audio: 'I was going to study medicine, but in the end I chose engineering, because I\'ve always enjoyed building things.' }),
  q('b1l2', 'B1', 'listening', 'What should the listeners do?', ['Check their email in the morning', 'Bring an umbrella', 'Cancel the meeting', 'Come earlier than usual'], { audio: 'If it rains tomorrow, we\'ll move the meeting indoors, so please check your email in the morning.' }),
  q('b1r1', 'B1', 'reading', 'According to the text, people who work from home ___.', ['often work longer hours', 'save a lot of time', 'work fewer hours', 'stop work earlier'], { passage: 'Many people think that working from home saves time. However, a recent survey found that people who work from home often work longer hours, because it is harder to stop at the end of the day.' }),
  q('b1r2', 'B1', 'reading', 'What do guests need to do to have dinner?', ['Book it before 5 pm', 'Pay for it at breakfast', 'Walk to the beach', 'Nothing — it is included'], { passage: 'Our hotel is a ten-minute walk from the beach. Breakfast is included, but dinner must be booked by 5 pm.' }),
  q('b1g1', 'B1', 'grammar', 'I ___ here since 2020.', ['have lived', 'live', 'am living', 'lived']),
  q('b1g2', 'B1', 'grammar', 'If I ___ more time, I would learn to play the guitar.', ['had', 'have', 'will have', 'would have']),
  q('b1v1', 'B1', 'vocabulary', 'Could you ___ me a favour?', ['do', 'make', 'give', 'take']),
  q('b1v2', 'B1', 'vocabulary', 'The meeting was ___ because the manager was ill.', ['called off', 'called up', 'called in', 'called back']),

  // ---------- B2 ----------
  q('b2l1', 'B2', 'listening', 'What do critics say about the policy?', ['It has moved traffic onto residential streets', 'It has reduced traffic everywhere', 'It was never introduced', 'It made public transport cheaper'], { audio: 'Although the new policy was meant to reduce traffic, critics argue it has simply pushed cars onto smaller residential streets.' }),
  q('b2l2', 'B2', 'listening', 'What does the speaker think of the film?', ['It was not as good as people said', 'It was terrible', 'It was better than expected', 'The speaker has not seen it'], { audio: 'I wouldn\'t say the film was bad, exactly — it just didn\'t live up to all the hype.' }),
  q('b2r1', 'B2', 'reading', 'When did residents understand how important the bridge was?', ['After it was closed', 'Before the warnings', 'When it was built', 'They never understood'], { passage: 'Despite years of warnings, the town took no action until the bridge was finally closed. Only then did residents realise how much they had depended on it.' }),
  q('b2r2', 'B2', 'reading', 'If you hear nothing after two weeks, ___.', ['you were probably not chosen', 'you have got the job', 'you should apply again', 'your application was lost'], { passage: 'Applicants who have not received a reply within two weeks should assume that their application has been unsuccessful.' }),
  q('b2g1', 'B2', 'grammar', 'By the time we arrived, the film ___.', ['had already started', 'already started', 'has already started', 'was already start']),
  q('b2g2', 'B2', 'grammar', 'She suggested ___ a taxi.', ['taking', 'to take', 'take', 'us to take']),
  q('b2v1', 'B2', 'vocabulary', 'The new results were not ___ with the earlier study.', ['consistent', 'constant', 'considerate', 'conscious']),
  q('b2v2', 'B2', 'vocabulary', 'He\'s been working too hard; he needs to ___ for a while.', ['take it easy', 'take it over', 'take it up', 'take it out']),

  // ---------- C1 ----------
  q('c1l1', 'C1', 'listening', 'What is the speaker suggesting?', ['Earlier consultation might have prevented the problems', 'The committee caused the controversy', 'There was no real controversy', 'The committee was consulted early'], { audio: 'Had the committee been consulted earlier, much of the subsequent controversy could arguably have been avoided.' }),
  q('c1l2', 'C1', 'listening', 'How does the speaker see the delay?', ['As something positive', 'As a disaster', 'As unimportant', 'As someone else\'s fault'], { audio: 'Far from being a setback, the delay gave us a chance to rethink the whole approach.' }),
  q('c1r1', 'C1', 'reading', 'The writer of this sentence ___.', ['thinks the argument rests on a weak basis', 'fully agrees with the author', 'is sure that past trends will continue', 'finds the argument unconvincing even at first sight'], { passage: 'The author\'s argument, while persuasive on the surface, rests on the questionable assumption that past trends will continue indefinitely.' }),
  q('c1r2', 'C1', 'reading', 'When do readers learn that the narrator was there that night?', ['At the end of the book', 'At the start of the book', 'In the middle of the book', 'They never learn it'], { passage: 'Not until the final chapter does the narrator reveal that she herself had been present on the night in question.' }),
  q('c1g1', 'C1', 'grammar', 'Little ___ that the decision would change his life.', ['did he know', 'he knew', 'he did know', 'knew he']),
  q('c1g2', 'C1', 'grammar', 'It\'s high time we ___ a decision.', ['made', 'make', 'will make', 'are making']),
  q('c1v1', 'C1', 'vocabulary', 'Her explanation was so ___ that nobody could follow it.', ['convoluted', 'concise', 'coherent', 'candid']),
  q('c1v2', 'C1', 'vocabulary', 'Compared with what is needed, the new funding is just a drop in the ___.', ['ocean', 'sea', 'river', 'lake']),
];

const BLOCK_SIZE = 8;
const PASS_MARK = 5; // из 8 — уровень считается пройденным

function itemsFor(level) {
  return ITEMS.filter((i) => i.level === level);
}
const byId = Object.fromEntries(ITEMS.map((i) => [i.id, i]));

module.exports = { ITEMS, LEVELS, BLOCK_SIZE, PASS_MARK, itemsFor, byId };
