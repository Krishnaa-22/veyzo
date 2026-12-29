/* Wording for the landing page. The verdicts are examples, and the page says so. */
export const SECTIONS = [
  ['how', 'How it works'],
  ['verdicts', 'Verdicts'],
  ['questions', 'Questions'],
];

export const VERDICTS = [
  {
    name: 'Recommend',
    title: 'It fits what you asked for',
    pro: 'Several owners report full-day battery and good photos in daylight and at night.',
    con: "One owner finds it heavy. You didn't list weight as a need.",
    missing: 'Nobody has used it for more than a year.',
  },
  {
    name: 'Consider',
    title: 'Good, with one thing to weigh up',
    pro: 'Owners agree the battery lasts a full day and daylight photos are sharp.',
    con: 'Two owners say low-light photos are often blurry, and camera is one of your needs.',
    missing: 'Few details on video quality.',
  },
  {
    name: 'Not recommended',
    title: "It misses something you can't give up",
    pro: 'The battery lasts well for most owners.',
    con: 'Owners repeatedly report poor photos, and the version you want is over your budget.',
    missing: 'Nothing that would change this result.',
  },
  {
    name: 'Insufficient evidence',
    title: "We don't know enough yet",
    pro: 'One owner is happy with the battery.',
    con: 'Nothing reported so far.',
    missing: 'No first-hand camera experience for this exact version. Keep the group open or invite an owner.',
  },
];

export const RULES = [
  ['heart', 'Likes and popularity', "A popular message is still one person's experience."],
  ['star', "A reviewer's rank", "Rank thanks people for helping. It doesn't make their opinion count for more."],
  ['tag', 'Prices people share', 'Offers show who posted them and when, and stay marked as unverified.'],
  [
    'lock',
    'Reviews kept private',
    'A review stays inside its group unless the person who wrote it agrees to publish it.',
  ],
];

/* Questions people could ask, not things anybody said: there are no names beside them */
export const ASKS = [
  ['Phone', 'Does it get hot when you play games?'],
  ['Washing machine', 'How loud is it at night?'],
  ['Shoes', 'Do they last a year of daily walking?'],
  ['Laptop', 'How long does the battery really last?'],
  ['Mixer', 'Does it grind idli batter well?'],
  ['Earphones', 'Do they hurt after an hour?'],
  ['Air cooler', 'Does it help in Chennai heat?'],
  ['Scooter', 'What mileage do you get in traffic?'],
  ['Phone', 'Are the night photos clear?'],
  ['Backpack', 'Did the zip break?'],
  ['TV', 'Is it still fast after two years?'],
  ['Fridge', 'What did the repair cost?'],
];

/* Why to trust Veyzo. Every line has to stay true: the rules are in the database and on the privacy page. */
export const TRUST = [
  ["Paid reviews don't count", 'If someone got it free or was paid, their review never changes the verdict.'],
  ['One account, one voice', 'Ten reviews from the same account still count once.'],
  ["We say when we don't know", 'With too few reviews there is no verdict. We never guess one.'],
  ['We ask again', 'Owners can tell us after 1, 6 and 12 months if it is still good.'],
  ['We check ourselves', 'Buyers tell us if our advice was right. We show the wrong ones too.'],
  ['Bad reviews stay', 'We hide spam, abuse, fakes and private details, not honest bad news.'],
  ['You choose who sees it', 'Your review stays in its group unless you agree to share it.'],
  ["We don't sell your data", 'Not to brands, not to shops, not to anyone.'],
];

export const QUESTIONS = [
  ['Which products can I ask about?', 'Any product you want to buy: phones, laptops, home appliances, shoes and more.'],
  [
    'Do I need one account to ask and another to review?',
    'No. One account does both, so you can ask about a phone today and review your laptop tomorrow.',
  ],
  [
    'What happens when a group closes?',
    'The chat becomes read-only and you get a final assessment based on what people shared up to then.',
  ],
  [
    "Can I join in if I don't own the product?",
    'Yes. You can ask questions, suggest an alternative or share an offer. Only first-hand use counts as an ownership review.',
  ],
  [
    "What if there aren't enough reviews?",
    'The verdict says "Insufficient evidence" and shows what is missing. Veyzo doesn\'t guess a score.',
  ],
  [
    'What is XP?',
    'Thanks for being useful. When members mark your review as helpful, you get 5 XP, up to 30 for one review. It moves you up the ranks, but never changes a verdict.',
  ],
];
