/* The words of the privacy page. They describe what the app does today: change them when the app changes. */

/* Where people can write about their data, for example 'privacy@yourdomain.in'. Fill this in before going public. */
export const CONTACT = 'krizzz2408@gmail.com';

/* The company whose AI writes the summaries, for example 'OpenAI'. Fill this in when the AI is switched on. */
export const AI_COMPANY = 'Groq';

export const UPDATED = '31 December 2026';

/* [title, [points]] */
export const PRIVACY = [
  [
    'What we keep',
    [
      'Your account: your email address, your name, and a protected form of your password. If you use Google to sign in, Google gives us your name, email address and account picture link, and never your password.',
      'Your profile, only if you fill it in: phone number, city and profile photo.',
      'Your requests: the product, budget, what matters to you, and any note you add.',
      'What you do in communities: messages, reviews, photos, links, prices, reactions, helpful votes and reports.',
      'A photo of a bill, only if you add one to a review, and only until we have looked at it. After that we keep just the answer: checked, or not clear.',
      'Details you add to a review, if you want to: what you use the product for, how much, and whether you are, for example, a student. Also whether something went wrong with it, and whether you got it free or were paid.',
      'What we advised when your request closed, whether you saw that it changed later, and what you answer when we ask later whether you bought it and whether we were right. Others see only how many people gave each answer.',
      'Whether you asked us to email you about a product or a request later, and which of these emails were sent. They go to the address you sign in with, through Google\u2019s Gmail. Every one has a link that stops them.',
      'Whether you tapped “Same here” or “Not for me” on a problem somebody else named. Others see only the numbers.',
      'What you answer when we ask you about a product again after 1, 6 and 12 months. And, only if you tick it, that you wrote a review from the phone it is about: we keep the name of the phone, not what your browser sent.',
      'Email addresses you type to invite somebody, until that request or their account is deleted. We do not write to them, and do not tell you whether they have an account.',
      'Your choices, such as whether your first name is shown.',
    ],
  ],
  [
    'Why we keep it',
    [
      'To sign you in, show you your own requests, run the communities, count XP and deal with reports.',
      'Your phone number and city are not used for anything yet. You can leave them empty.',
      'Veyzo shows no ads, has no tracking tools and does not sell your data.',
    ],
  ],
  [
    'Who can see it',
    [
      'Only you, in the app: your email address, phone number, city, full name and profile photo.',
      'Members of a community you are in: your messages, reviews, photos and reactions there. They see you as “Member” and four characters, or by your first name if you turn that on in Settings.',
      'Everyone signed in: your public requests, without your name. Also the reviews you let anyone read and your later check-ins on them, with the same name as in communities but without their photos. They also count when two products are compared. You can take that back at any time.',
      'Anyone on the internet, also without an account: the same reviews and check-ins, on the page of the product. That page shows no name and no photos, and only the month you wrote it. Reviews you shared before 31 December 2026 are not on it, unless you share them again.',
      'Anyone with the link: a public or link-only request, until 30 days after it closes. They do not need an account to read the request, but they need one to read the chat.',
      'A photo of your bill: you, and the people who run Veyzo. They compare it with your review and then delete the photo. Other people only see “Bill checked”. We do not send it to an AI. You can take it back while it waits.',
      'Invite-only requests: you, and the people who accepted your invitation. People you invite see the request before they answer.',
      'The people who run Veyzo can open what is stored when they need to, for example to look at a report or to fix a fault.',
    ],
  ],
  [
    'Who helps us store it',
    [
      'Supabase runs our database, sign-in and photo storage. Its servers may be outside India.',
      `${AI_COMPANY || 'An AI company'} writes the AI summaries. When a member opens a summary, we send it the product, the budget, the priorities of the request and the words and details of the reviews that count, without names or accounts. That includes reviews that only your community can read. So do not write anything private in a review.`,
      `When you add a photo or a screenshot so that we can read the name of a product, we send a small copy of it to ${AI_COMPANY || 'an AI company'}, which reads the product name from it. We do not save the picture. We only count, for two days, that you did this. So leave out faces, addresses and order numbers.`,
      'Google handles sign-in if you choose it. Our pages also load their lettering from Google Fonts, so Google sees your internet address when you open Veyzo.',
    ],
  ],
  [
    'What stays in your browser',
    [
      'Your sign-in, a copy of your profile and requests, starred messages and unfinished drafts, so that pages open quickly. A product photo you add while asking is not saved by us.',
    ],
  ],
  [
    'How long we keep it',
    [
      'We keep your data until you delete it or ask us to.',
      'Deleting a request also deletes its community, with everyone’s messages in it. Photo files from it may stay in storage, where members can no longer open them, until we clear them.',
      'You can delete a review of yours at any time, also after its community has closed. It then goes everywhere, with its check-ins. A check-in cannot be changed by itself. If somebody deletes a community you wrote a review in, the review stays saved for you to use again; ask us if you want such a one removed.',
      'You can delete a message while its community is open. After a community closes, its chat stays readable for its members.',
      'When something is reported, we keep a copy of its words, even if it is deleted later.',
      'Deleting your account removes your profile, photos and requests. Messages and reviews you wrote in other people’s communities stay, shown as “Former member”. They can no longer be found outside those communities.',
    ],
  ],
  [
    'What you can do',
    [
      'See and correct your details in My Profile.',
      'Empty your name, phone number, city and photo with “Delete my profile details” in Settings. The name you signed up with also stays in your sign-in record until your account is deleted.',
      'Hide or show your first name in Settings.',
      'Delete your account in Settings. This also takes back your consent.',
      'Ask us for a copy of your data.',
      'If we do not solve your problem, you can complain to the Data Protection Board of India.',
    ],
  ],
  ['Age', ['If you are under 18, use Veyzo together with a parent or guardian.']],
];
