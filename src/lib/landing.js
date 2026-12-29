/* Wording for the landing page. The verdicts are examples, and the page says so. */
export const SECTIONS = [
  ['how', 'How it works'],
  ['verdicts', 'Verdicts'],
  ['xp', 'XP'],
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

export const XP = [
  'Original review',
  'About the right product',
  'Useful detail',
  'First-hand use',
  'Helped the person asking',
  'Helped the community',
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

/* What reviews look like: product, used for, rating, words, who should not buy it. Made up, and the page says so. */
export const REVIEWS = [
  ['Phone', '8 months', 4, 'Battery lasts all day and photos are sharp in daylight.', 'you play games for hours'],
  ['Mixer', '2 years', 5, 'Grinds idli batter smooth. I use it almost every day.', 'you want a quiet one'],
  ['Shoes', '6 months', 3, 'Light and comfortable, but the sole wears out quickly.', 'you walk a lot'],
  ['Laptop', '1 year', 4, 'Quick for office work and the keyboard is nice.', 'you edit videos'],
  ['Washing machine', '3 years', 4, 'Cleans well. It needed one repair in the second year.', 'you have low water pressure'],
  ['Earphones', '4 months', 2, 'Good sound, but the left side stopped working.', 'you want them to last'],
  ['Backpack', '1 year', 5, 'Survived the rainy season and the zips are still fine.', 'you carry a big laptop'],
  ['Air cooler', '1 summer', 3, 'Nice on dry days, not much help when it is humid.', 'you live near the sea'],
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
];
