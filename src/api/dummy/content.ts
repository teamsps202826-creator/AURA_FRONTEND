/*
 * Seed content for the dummy backend.
 *
 * Written by hand rather than generated, because the screens in Design Spec §10 are
 * judged on how they read: a feed of lorem ipsum cannot show whether the card
 * hierarchy in §10.4 works, and a leaderboard of "User 7" cannot show whether
 * reputation feels like contribution. Everything here is fictional.
 *
 * Numbers are deliberately absent. Aura totals, follower counts and comment counts
 * are all derived in `world.ts` from the ledger, so no two figures on screen can
 * disagree with each other.
 */

export interface SeedUser {
  username: string;
  displayName: string;
  bio: string;
  topics: string[];
  /** Months ago the account was created — turned into a date at build time. */
  joinedMonthsAgo: number;
}

export interface SeedPost {
  /** Index into `USERS`. 0 is the signed-in demo account. */
  author: number;
  topic: string;
  text: string;
  /** Hours ago it was published. */
  hoursAgo: number;
  media?: { kind: 'image' | 'video'; alt: string; aspect: '1:1' | '4:5' | '16:9'; seconds?: number };
  /** §12 states worth being able to see without breaking anything. */
  moderation?: 'processing' | 'restricted';
  /** §10.4 item 5 — why this landed in the viewer's feed. */
  reason?: string;
}

export interface SeedComment {
  /** Index into `POSTS`. */
  post: number;
  author: number;
  text: string;
  hoursAgo: number;
  /** Replies are one level deep, which is what §10.6 lays out. */
  replies?: { author: number; text: string; hoursAgo: number }[];
}

/** The signed-in account is index 0 and exists in the same shape as everyone else. */
export const USERS: SeedUser[] = [
  {
    username: 'demo',
    displayName: 'Demo User',
    bio: 'Prototype account. Everything you do here stays in your browser.',
    topics: ['design', 'code', 'music'],
    joinedMonthsAgo: 7,
  },
  {
    username: 'maya',
    displayName: 'Maya Okonkwo',
    bio: 'Product designer. Mostly interested in the boring parts — empty states, error copy, the second screen.',
    topics: ['design', 'typography', 'accessibility'],
    joinedMonthsAgo: 19,
  },
  {
    username: 'theo',
    displayName: 'Theo Lindqvist',
    bio: 'Making things in a very small room. Ask me about compression.',
    topics: ['music', 'audio', 'gear'],
    joinedMonthsAgo: 14,
  },
  {
    username: 'priya',
    displayName: 'Priya Raman',
    bio: 'Second year. Notes, mock papers, and unsolicited advice about sleep.',
    topics: ['study', 'career', 'productivity'],
    joinedMonthsAgo: 11,
  },
  {
    username: 'jonas',
    displayName: 'Jonas Weber',
    bio: 'Backend. I like databases more than is reasonable.',
    topics: ['code', 'databases', 'career'],
    joinedMonthsAgo: 25,
  },
  {
    username: 'amara',
    displayName: 'Amara Diallo',
    bio: 'Illustration, mostly ink. Slow work on purpose.',
    topics: ['art', 'illustration', 'process'],
    joinedMonthsAgo: 16,
  },
  {
    username: 'kit',
    displayName: 'Kit Sullivan',
    bio: 'I finish games. All of them. Even the bad ones.',
    topics: ['gaming', 'design', 'writing'],
    joinedMonthsAgo: 9,
  },
  {
    username: 'noor',
    displayName: 'Noor Hassan',
    bio: 'Talking about the unglamorous middle of getting better.',
    topics: ['mentalhealth', 'study', 'habits'],
    joinedMonthsAgo: 21,
  },
  {
    username: 'dev',
    displayName: 'Dev Sharma',
    bio: 'Lifting, running, and being wrong about both in public.',
    topics: ['fitness', 'habits', 'food'],
    joinedMonthsAgo: 6,
  },
  {
    username: 'lin',
    displayName: 'Lin Zhou',
    bio: 'Film photography. One roll a week, no exceptions.',
    topics: ['photography', 'art', 'gear'],
    joinedMonthsAgo: 13,
  },
  {
    username: 'sam',
    displayName: 'Sam Adeyemi',
    bio: 'Cooking for people who are tired. Recipes under 30 minutes.',
    topics: ['food', 'habits'],
    joinedMonthsAgo: 4,
  },
  {
    username: 'iris',
    displayName: 'Iris Kovač',
    bio: 'Reading through the backlist. Currently somewhere in 1974.',
    topics: ['books', 'writing'],
    joinedMonthsAgo: 30,
  },
  {
    username: 'rafa',
    displayName: 'Rafa Duarte',
    bio: 'Editor. I will talk about a cut for an hour if you let me.',
    topics: ['film', 'writing', 'process'],
    joinedMonthsAgo: 18,
  },
];

export const POSTS: SeedPost[] = [
  {
    author: 1,
    topic: 'design',
    text: "Spent the whole week on an empty state nobody will screenshot. It's the screen people see on their first day, when they've earned nothing and done nothing, and it decides whether there is a second day. Worth the week.",
    hoursAgo: 3,
    reason: 'Because you follow Maya',
  },
  {
    author: 4,
    topic: 'code',
    text: 'The bug was not in the retry logic. The bug was that the retry logic was correct and the request was not idempotent. Four hours. Two lines.',
    hoursAgo: 5,
    reason: 'Popular in #code',
  },
  {
    author: 7,
    topic: 'mentalhealth',
    text: "Reminder that a streak breaking is not the same as a habit ending. I've restarted the same routine eleven times this year. It's still the routine.",
    hoursAgo: 7,
  },
  {
    author: 5,
    topic: 'art',
    text: 'Six hours of ink on one panel. Posting the unfinished version because the finished one always looks like it arrived that way.',
    hoursAgo: 9,
    media: { kind: 'image', alt: 'Unfinished ink illustration of a figure sitting by a window, background still blank', aspect: '4:5' },
    reason: 'Rising in #art',
  },
  {
    author: 3,
    topic: 'study',
    text: "Genuine advice: stop rereading. Close the book and write down what you remember, badly. The gap between what you wrote and what's on the page is the only thing worth studying.",
    hoursAgo: 11,
  },
  {
    author: 2,
    topic: 'music',
    text: "Mixed this at 2am on headphones and it sounded enormous. Played it in the car this morning and there is simply no bass. Every time. I never learn.",
    hoursAgo: 13,
    media: { kind: 'video', alt: 'Screen recording of a mixing session, waveform scrolling', aspect: '16:9', seconds: 47 },
  },
  {
    author: 9,
    topic: 'photography',
    text: 'One roll a week for a year. Most of it is bad. But I can tell you exactly why each bad one is bad now, which I could not do in January.',
    hoursAgo: 16,
    media: { kind: 'image', alt: 'Contact sheet of 36 black and white frames, several crossed out in red', aspect: '1:1' },
  },
  {
    author: 6,
    topic: 'gaming',
    text: "Finished a game I'd bounced off three times. The thing that got me through was turning the difficulty down, which I resisted for two years for no reason I can now defend.",
    hoursAgo: 19,
  },
  {
    author: 10,
    topic: 'food',
    text: 'Twenty minute dinner, one pan: chickpeas, whatever green is dying in the fridge, lemon, far more olive oil than feels correct. It is the olive oil. It was always the olive oil.',
    hoursAgo: 22,
    reason: 'Because you follow Sam',
  },
  {
    author: 8,
    topic: 'fitness',
    text: "Took eight weeks off and came back to half the weight I left at. Zero drama about it. The version of me who'd have quit over this is the reason I took eight weeks off.",
    hoursAgo: 26,
  },
  {
    author: 11,
    topic: 'books',
    text: 'Abandoned a novel at page 200 for the first time in years and felt genuinely free. Finishing things you dislike is a habit, not a virtue.',
    hoursAgo: 30,
  },
  {
    author: 12,
    topic: 'film',
    text: "The cut everyone praises in that scene is not clever. It's just three frames later than you expect, and your body notices before you do.",
    hoursAgo: 34,
    reason: 'Popular with people you follow',
  },
  {
    author: 1,
    topic: 'accessibility',
    text: "Focus outlines are not ugly. Your focus outlines are ugly. Those are different problems and only one of them is solved by removing them.",
    hoursAgo: 38,
  },
  {
    author: 4,
    topic: 'databases',
    text: "Every 'we don't need a migration for this' has ended, for me personally, in a migration written at an hour I would rather not name.",
    hoursAgo: 44,
  },
  {
    author: 0,
    topic: 'design',
    text: "Started collecting screens that handle failure well. Almost none of them apologise. They just tell you what happened and give you the button back.",
    hoursAgo: 50,
  },
  {
    author: 3,
    topic: 'career',
    text: 'Sent 40 applications, got 3 replies, 1 interview, 0 offers. Posting the actual numbers because everyone posts the offer and nobody posts the denominator.',
    hoursAgo: 55,
  },
  {
    author: 7,
    topic: 'habits',
    text: "The trick that finally worked was making the smallest version non-negotiable. Two pages. Not twenty. Twenty is a mood; two is a floor.",
    hoursAgo: 61,
  },
  {
    author: 5,
    topic: 'process',
    text: "Someone asked how long the piece took. Nine hours, or four years, depending on whether you count the ones where I couldn't draw hands.",
    hoursAgo: 68,
    media: { kind: 'image', alt: 'Side by side of the same drawing attempted in 2021 and again this year', aspect: '16:9' },
  },
  {
    author: 2,
    topic: 'gear',
    text: 'Sold most of my pedals. Kept two. Wrote more in the last month than in the year I spent buying the other nine.',
    hoursAgo: 74,
  },
  {
    author: 9,
    topic: 'art',
    text: "Shot an entire roll with the lens cap on. Thirty-six frames of pure confidence. I'm posting this so it happens to me publicly and I stop doing it.",
    hoursAgo: 80,
  },
  {
    author: 6,
    topic: 'writing',
    text: 'Wrote 4000 words of a review, cut it to 600, and the 600 says more. The 3400 were not wasted, they were just the part I had to say to myself first.',
    hoursAgo: 88,
  },
  {
    author: 11,
    topic: 'writing',
    text: "Keeping a list of sentences I wish I'd written. It's more useful than any craft book, because it's a list of things that actually worked on me.",
    hoursAgo: 96,
  },
  {
    author: 12,
    topic: 'process',
    text: 'Deleted the first ninety seconds of the edit. It was context nobody asked for. The film starts where the problem starts.',
    hoursAgo: 104,
  },
  {
    author: 8,
    topic: 'food',
    text: "Ate the same breakfast for 60 days to remove one decision from the morning. Would recommend, right up until day 61.",
    hoursAgo: 113,
  },
  {
    author: 10,
    topic: 'food',
    text: "Cooking for one is not a sad version of cooking for four. Different recipes entirely. Stop scaling down and start using a smaller pan.",
    hoursAgo: 122,
    media: { kind: 'image', alt: 'Single portion of pasta in a small cast iron pan, shot from above', aspect: '1:1' },
  },
  {
    author: 1,
    topic: 'typography',
    text: "Line length before font choice. Every time. A beautiful typeface at 140 characters a line is still unreadable, and a plain one at 65 is fine forever.",
    hoursAgo: 130,
  },
  {
    author: 4,
    topic: 'code',
    text: 'Code review comment of the week, on my own PR, from me, three months ago: "why". No further context. He was right though.',
    hoursAgo: 141,
  },
  {
    author: 3,
    topic: 'study',
    text: "Timed myself honestly for a week. Six hours 'studying' was two hours studying and four hours near a book. Fixing that was worth more than any technique.",
    hoursAgo: 150,
  },
  {
    author: 0,
    topic: 'code',
    text: "Reading other people's error messages as a way to learn a codebase. You find out what they were afraid of.",
    hoursAgo: 160,
  },
  {
    author: 7,
    topic: 'mentalhealth',
    text: "Told someone I was struggling and they said 'yeah, me too' and that was the whole intervention. That was it. That was the thing that worked.",
    hoursAgo: 172,
  },
  {
    author: 5,
    topic: 'illustration',
    text: 'Working in one colour for a month. Turns out most of my problems were composition problems wearing a costume.',
    hoursAgo: 186,
    media: { kind: 'image', alt: 'Three monochrome studies in deep blue, pinned to a wall', aspect: '4:5' },
  },
  {
    author: 2,
    topic: 'music',
    text: "Uploading the demo before I talk myself out of it again. It's not finished. Nothing is. That's the post.",
    hoursAgo: 200,
    moderation: 'processing',
  },
  {
    author: 6,
    topic: 'gaming',
    text: "Accessibility options are not difficulty options and conflating them costs you players who wanted to give you money.",
    hoursAgo: 214,
  },
  {
    author: 9,
    topic: 'photography',
    text: 'Stopped chasing golden hour. Overcast light is forgiving, consistent, and available for approximately nine months of the year where I live.',
    hoursAgo: 230,
  },
  {
    author: 12,
    topic: 'film',
    text: "Watched a scene forty times to find why it dragged. It was one line of dialogue that explained something the audience already knew.",
    hoursAgo: 246,
  },
  {
    author: 11,
    topic: 'books',
    text: "Started writing in margins after twenty years of refusing to. The books are worth less now and mean considerably more.",
    hoursAgo: 264,
  },
  {
    author: 6,
    topic: 'gaming',
    text: 'This one is hidden behind a moderation notice so the restricted state has something real to render.',
    hoursAgo: 280,
    moderation: 'restricted',
  },
  {
    author: 0,
    topic: 'design',
    text: "Spent an afternoon reading the error copy of apps I use daily. The good ones tell you what happened, what it means for you, and what to press. Almost nobody does all three.",
    hoursAgo: 20,
  },
  {
    author: 0,
    topic: 'music',
    text: "Learning an instrument as an adult means being visibly bad at something in front of people for the first time in years. That is the actual difficulty setting.",
    hoursAgo: 76,
    media: { kind: 'image', alt: 'Practice notebook open on a desk beside a metronome', aspect: '4:5' },
  },
  {
    author: 0,
    topic: 'code',
    text: "Rewrote a function three times and ended up back at version one. Not wasted — I now know why it has to be that way, which is the part I could not have read off the page.",
    hoursAgo: 118,
  },
];

export const COMMENTS: SeedComment[] = [
  {
    post: 0,
    author: 3,
    text: "The first-day screen being the one nobody screenshots is exactly why it's underdesigned everywhere. Good week's work.",
    hoursAgo: 2,
    replies: [{ author: 1, text: 'It also has to survive being the screen you see again after you delete everything.', hoursAgo: 1 }],
  },
  { post: 0, author: 6, text: 'Do you write the copy first or lay it out first?', hoursAgo: 2 },
  {
    post: 1,
    author: 0,
    text: "The correct-but-not-idempotent category is brutal because every test passes. Nothing tells you until the retry fires in production.",
    hoursAgo: 4,
    replies: [{ author: 4, text: 'And it fires exactly once, at 3am, on the one endpoint that moves money.', hoursAgo: 3 }],
  },
  { post: 1, author: 1, text: 'Two lines is the correct amount of code to spend four hours on.', hoursAgo: 4 },
  {
    post: 2,
    author: 8,
    text: 'Eleven restarts is eleven times you decided it still mattered. That is a better number than a streak.',
    hoursAgo: 6,
  },
  { post: 2, author: 10, text: 'Needed this one specifically today.', hoursAgo: 5 },
  {
    post: 3,
    author: 9,
    text: "The unfinished version is better. The blank background is doing work that filling it in would undo.",
    hoursAgo: 8,
    replies: [{ author: 5, text: "I keep having to be told this by other people before I believe it.", hoursAgo: 7 }],
  },
  {
    post: 4,
    author: 7,
    text: 'Writing down what you remember badly is the entire technique and it feels so bad to do that almost nobody does it.',
    hoursAgo: 10,
  },
  { post: 4, author: 0, text: 'Adding "close the book" to the top of my notes as an instruction to myself.', hoursAgo: 9 },
  { post: 5, author: 2, text: 'Check it on one earbud in a noisy room. If it survives that it survives anything.', hoursAgo: 12 },
  { post: 6, author: 5, text: 'A year of contact sheets is a better portfolio than the twelve good frames, and nobody wants to hear it.', hoursAgo: 15 },
  { post: 7, author: 3, text: 'Two years of not enjoying a game to protect a setting nobody can see. We have all done it.', hoursAgo: 18 },
  { post: 8, author: 8, text: 'It is always more olive oil than feels correct. Every single time.', hoursAgo: 21 },
  {
    post: 9,
    author: 7,
    text: "Coming back at half is still coming back. The eight weeks were the point, not the interruption.",
    hoursAgo: 25,
  },
  { post: 10, author: 12, text: 'Page 200 is the most expensive place to quit and the most honest.', hoursAgo: 29 },
  { post: 11, author: 6, text: 'Three frames later. I am going to be unable to unsee this now, thank you.', hoursAgo: 33 },
  { post: 12, author: 4, text: 'Every codebase I inherit has one CSS file whose only job is removing outlines.', hoursAgo: 37 },
  { post: 14, author: 1, text: "Not apologising is the part people skip. An apology is not a recovery path.", hoursAgo: 49 },
  { post: 15, author: 4, text: 'Posting the denominator should be normal. Thank you for this one.', hoursAgo: 54 },
  { post: 15, author: 7, text: '40 applications is data, not a verdict.', hoursAgo: 53 },
  { post: 16, author: 3, text: 'Two pages as a floor rather than twenty as a mood is going in my notes verbatim.', hoursAgo: 60 },
  { post: 20, author: 11, text: 'The 3400 words are the draft you owed yourself. The 600 are the one you owed the reader.', hoursAgo: 87 },
  { post: 25, author: 0, text: '65 characters and then stop worrying is advice I wish someone had given me four years ago.', hoursAgo: 129 },
  { post: 28, author: 4, text: 'Reading error messages to learn a codebase is genuinely the best trick in here.', hoursAgo: 159 },
  { post: 29, author: 5, text: 'That being the whole intervention is the most true thing on this app today.', hoursAgo: 171 },
  {
    post: 37,
    author: 1,
    text: 'What happened, what it means, what to press. I am writing that on a sticky note and putting it on the monitor.',
    hoursAgo: 18,
    replies: [{ author: 0, text: 'The third one is where most of them stop. A dead end with good grammar is still a dead end.', hoursAgo: 16 }],
  },
  { post: 37, author: 12, text: 'The best one I ever saw just said what the app had already done about it. Nothing left to press.', hoursAgo: 17 },
  { post: 38, author: 2, text: 'Being visibly bad in front of people is the whole tuition fee. Everything after that is free.', hoursAgo: 71 },
  { post: 38, author: 7, text: 'Adults quit hobbies at exactly the point a child would still be having fun. Worth knowing about yourself.', hoursAgo: 70 },
  { post: 39, author: 4, text: 'Arriving back at version one with reasons is a different function than the one you started with.', hoursAgo: 112 },
];

/** Trending topics on Explore, in the order §10.11 shows them. */
export const TRENDING = ['design', 'code', 'study', 'mentalhealth', 'art', 'food', 'photography', 'books'];
