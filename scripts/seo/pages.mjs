// Everything search engines and AI assistants read about Dibbs lives here.
// scripts/seo/build.mjs turns it into plain HTML files after `expo export`.
//
// Rules for this file (see CLAUDE.md "Rules the code must keep"):
// - Say only what the product does today. No invented numbers, reviews or activity.
// - Never imply payment protection, escrow or identity verification.
// - When you change a page, change its `updated` date. It feeds the sitemap
//   and the "Last updated" line, and assistants prefer dated pages.

import { readFileSync } from 'node:fs';

export const SITE = 'https://trydibbs.com';
export const CONTACT_EMAIL = 'hello@trydibbs.com';

// IndexNow key (Bing, and through Bing, ChatGPT search and Copilot). It is not
// a secret: it is served at https://trydibbs.com/<key>.txt to prove ownership.
export const INDEXNOW_KEY = '7d3f9a1c5b2e4860a9c4e1f7b3d25a68';

export const ONE_LINE =
  'Dibbs is a free campus marketplace for University of Arizona students in Tucson. Students list used items for 24 hours at an asking price, a buyer books a 15-minute slot at a public campus meetup spot, and the two meet, pay each other directly and confirm the handoff.';

// ---------------------------------------------------------------------------
// App screens. The app still renders these; we only give each its own title,
// description, canonical link and a readable fallback for crawlers that do not
// run JavaScript. Keep the text in step with the screens in app/.
// ---------------------------------------------------------------------------

// ---------------------------------------------------------------------------
// Browse pages (docs/superpowers/specs/2026-12-09-url-map-design.md). These are
// a pre-rendered shell: the app then loads the real listings, which change
// every day. So the copy here must stay true when a category is empty: it
// describes what the category covers and how Dibbs works, never what is for
// sale right now, and never counts, prices or stock.
// ---------------------------------------------------------------------------

const browseHowItWorks = `
      <h2>How buying works on Dibbs</h2>
      <p>
        Listings come from University of Arizona students and stay in Browse for 24 hours. When
        you see something you want, you book a 15-minute slot at a public campus meetup spot,
        meet in person, check the item, and pay the seller directly. Dibbs does not ship items,
        hold money or offer payment protection. Messaging, making an offer and booking a meetup
        ask you to join first.
      </p>`;

const browseNav = `
      <p><a href="/browse">All categories</a> &middot; <a href="/">Open Dibbs</a> &middot; <a href="/about">How Dibbs works</a> &middot; <a href="/faq">FAQ</a></p>`;

const browseCategoryLinks = [
  ['clothing', 'Clothing'],
  ['shoes', 'Shoes'],
  ['jewelry', 'Jewelry'],
  ['accessories', 'Accessories'],
  ['dorm', 'Dorm'],
  ['books', 'Books'],
  ['tech', 'Tech'],
  ['other', 'Other'],
]
  .map(([slug, label]) => `<li><a href="/browse/${slug}">${label}</a></li>`)
  .join('\n        ');

// Title and description of /browse and each /browse/<category> live in
// lib/browse-meta.json, which the app (hooks/usePageMeta in BrowseScreen) reads
// too, so the pre-rendered page and the live app say the same thing. Edit them
// there, not here.
const browseMeta = JSON.parse(readFileSync(new URL('../../lib/browse-meta.json', import.meta.url), 'utf8'));

const browseCategories = [
  {
    slug: 'clothing',
    h1: 'Clothing on Dibbs',
    intro:
      'Tops, jeans, jackets, game day outfits and more, listed by University of Arizona students. Listings can show a size, so you can filter by it in Browse.',
  },
  {
    slug: 'shoes',
    h1: 'Shoes on Dibbs',
    intro:
      'Sneakers, boots, sandals and other shoes from students on campus. You meet in person, so you can try them on before you pay.',
  },
  {
    slug: 'jewelry',
    h1: 'Jewelry on Dibbs',
    intro:
      'Necklaces, rings, bracelets, earrings and other pieces from students on campus. Look closely at each piece when you meet, and pay the seller directly only if you are happy with it.',
  },
  {
    slug: 'accessories',
    h1: 'Accessories on Dibbs',
    intro:
      'Bags, hats, belts, sunglasses and other small extras, listed by University of Arizona students at an asking price.',
  },
  {
    slug: 'dorm',
    h1: 'Dorm and apartment items on Dibbs',
    intro:
      'Mini fridges, desk chairs, lamps, storage and other things for a dorm or apartment, listed by students who are moving in, moving out or upgrading.',
  },
  {
    slug: 'books',
    h1: 'Books and textbooks on Dibbs',
    intro:
      'Used textbooks, course books and other reads from students who are done with them. Check that the edition matches your syllabus before you book a time.',
  },
  {
    slug: 'tech',
    h1: 'Tech and electronics on Dibbs',
    intro:
      'Laptops, tablets, monitors, headphones, chargers and other electronics, listed by University of Arizona students. You meet in person, so you can check that it works before you pay the seller.',
  },
  {
    slug: 'other',
    h1: 'Everything else on Dibbs',
    intro:
      'Bikes, sports gear, game day items and anything else that does not fit another category, listed by University of Arizona students.',
  },
].map((c) => ({
  path: `/browse/${c.slug}`,
  updated: '2026-12-09',
  title: browseMeta[c.slug].title,
  description: browseMeta[c.slug].description,
  body: `
      <h1>${c.h1}</h1>
      <p>${c.intro}</p>
      <p>
        Dibbs is a free campus marketplace for University of Arizona students in Tucson. What is
        for sale changes every day, so the live listings load once the app opens. If nothing is
        listed here right now, check back soon.
      </p>${browseHowItWorks}${browseNav}`,
}));

export const appRoutes = [
  {
    path: '/',
    updated: '2026-11-17',
    title: 'Dibbs | Buy and sell used stuff at the University of Arizona',
    description:
      'Dibbs is the free campus marketplace for University of Arizona students. Sell dorm furniture, textbooks, bikes and more in 24 hours, then meet the buyer at a campus spot.',
    ogDescription:
      'List it for 24 hours, a student books a time and a campus spot, you meet and hand it off.',
    body: `
      <h1>Dibbs: buy and sell used stuff at the University of Arizona</h1>
      <p>
        Dibbs is a free campus marketplace for University of Arizona students in Tucson. Sell the
        mini fridge, desk chair, textbooks or bike you don't need, or pick up what you do, from
        students nearby. Dibbs is independent and is not run by the university.
      </p>
      <h2>How it works</h2>
      <ol>
        <li>List an item with a photo, an asking price and the times you can meet. It stays in Browse for 24 hours.</li>
        <li>A buyer who likes the price books a 15-minute slot at a public campus meetup spot.</li>
        <li>You meet, check the item together, the buyer pays the seller directly, and you both confirm the handoff.</li>
      </ol>
      <h2>What it costs</h2>
      <p>
        Nothing. Dibbs has no listing fees and no transaction fees, and sellers keep everything
        they ask for. Dibbs never holds your money and does not offer payment protection.
      </p>
      <h2>Good for</h2>
      <p>
        Move-in and move-out, dorm and apartment furniture, used textbooks, bikes and scooters,
        electronics, clothes, and game day gear around Tucson.
      </p>
      <h2>Read more</h2>
      <ul>
        <li><a href="/about">How Dibbs works</a></li>
        <li><a href="/why-dibbs">Why use Dibbs</a></li>
        <li><a href="/faq">Dibbs FAQ</a></li>
        <li><a href="/guides">Guides for University of Arizona students</a></li>
        <li><a href="/compare/dibbs-vs-facebook-marketplace-vs-offerup">Dibbs vs Facebook Marketplace vs OfferUp</a></li>
        <li><a href="/legal/terms">Terms</a> and <a href="/legal/privacy">Privacy</a></li>
      </ul>`,
  },
  {
    path: '/about',
    updated: '2026-11-17',
    title: 'How Dibbs works | Campus marketplace for University of Arizona students',
    description:
      'List an item for 24 hours, a buyer books a 15-minute slot at a public campus meetup spot, then you meet, pay the seller directly and confirm the handoff.',
    body: `
      <h1>How Dibbs works</h1>
      <p>
        Dibbs is an independent marketplace starting with the University of Arizona campus
        community. Buy and sell used goods nearby, with a clear plan for meeting up.
      </p>
      <h2>1. List it for 24 hours</h2>
      <p>
        Add a photo, a price, and when you can meet. Your listing stays up for a day. If it does
        not sell, repost it at a lower price.
      </p>
      <h2>2. A buyer books a time and spot</h2>
      <p>
        A buyer who likes the price picks a 15-minute slot at a public campus meetup spot from
        the times you offered.
      </p>
      <h2>3. Meet, check it, hand it over</h2>
      <p>
        Meet in public on campus. Check the item together, pay the seller directly however you
        agree, and confirm the handoff in Dibbs. Dibbs never holds your money.
      </p>
      <p><a href="/">Open Dibbs</a> &middot; <a href="/why-dibbs">Why use Dibbs</a> &middot; <a href="/faq">FAQ</a> &middot; <a href="/guides">Guides</a></p>`,
  },
  {
    path: '/why-dibbs',
    updated: '2026-11-17',
    title: 'Why Dibbs | A free campus marketplace with no fees and no haggling',
    description:
      'Dibbs is built around a campus handoff: the item, the price, the place and the time. No fees, listings that run for 24 hours, and meetups at public campus spots.',
    body: `
      <h1>Why use Dibbs</h1>
      <p>
        Dibbs is built around a campus handoff: the item, the price, the place, and the time.
      </p>
      <h2>Quick, with no haggling</h2>
      <p>The price is the price. Buyers decide if it is right and agree to a time and place.</p>
      <h2>Sell the same day</h2>
      <p>Listings run for 24 hours. If one does not sell, repost it lower.</p>
      <h2>Free, and you keep 100%</h2>
      <p>Dibbs has no fees or transaction costs. Sellers keep everything they ask for.</p>
      <h2>Public meetups</h2>
      <p>
        Meetups are at public spots on campus, at a time you both agreed to and get a reminder
        for. You can report or block anyone. A verified campus email shows someone controls that
        address, not who they are, so use your own judgment.
      </p>
      <p><a href="/">Open Dibbs</a> &middot; <a href="/about">How Dibbs works</a> &middot; <a href="/faq">FAQ</a> &middot; <a href="/guides">Guides</a></p>`,
  },
  {
    path: '/browse',
    updated: '2026-12-09',
    title: browseMeta.all.title,
    description: browseMeta.all.description,
    ogDescription:
      'Used items from University of Arizona students. Listings last 24 hours, and you meet at a public campus spot.',
    body: `
      <h1>Browse used items on Dibbs</h1>
      <p>
        Dibbs is a free campus marketplace for University of Arizona students in Tucson. Browse
        items listed by students on campus, then book a time at a public meetup spot to see one in
        person. What is for sale changes every day, so the live listings load once the app opens.
      </p>
      <h2>Browse by category</h2>
      <ul>
        ${browseCategoryLinks}
      </ul>${browseHowItWorks}${browseNav}`,
  },
  ...browseCategories,
  {
    path: '/legal/terms',
    updated: '2026-11-17',
    title: 'Terms of Use | Dibbs',
    description: 'The terms for using Dibbs, the campus marketplace for University of Arizona students.',
    body: `
      <h1>Dibbs Terms of Use</h1>
      <p>The full terms load with the app. Questions: <a href="mailto:${CONTACT_EMAIL}">${CONTACT_EMAIL}</a>.</p>
      <p><a href="/">Open Dibbs</a> &middot; <a href="/legal/privacy">Privacy Policy</a> &middot; <a href="/faq">FAQ</a></p>`,
  },
  {
    path: '/legal/privacy',
    updated: '2026-11-17',
    title: 'Privacy Policy | Dibbs',
    description: 'How Dibbs, the campus marketplace for University of Arizona students, handles your information.',
    body: `
      <h1>Dibbs Privacy Policy</h1>
      <p>The full policy loads with the app. Questions: <a href="mailto:${CONTACT_EMAIL}">${CONTACT_EMAIL}</a>.</p>
      <p><a href="/">Open Dibbs</a> &middot; <a href="/legal/terms">Terms of Use</a> &middot; <a href="/faq">FAQ</a></p>`,
  },
];

// ---------------------------------------------------------------------------
// FAQ. Each answer should make sense on its own, because assistants quote one
// answer at a time. Plain sentences, 40 to 70 words where possible.
// ---------------------------------------------------------------------------

export const faq = [
  {
    q: 'What is Dibbs?',
    a: `Dibbs is a free campus marketplace for University of Arizona students in Tucson. Students list used items such as furniture, textbooks, bikes and electronics for 24 hours at an asking price. A buyer books a 15-minute slot at a public campus meetup spot, and the two meet in person to hand the item over.`,
  },
  {
    q: 'Is Dibbs free?',
    a: `Yes. Dibbs has no listing fees and no transaction fees, and sellers keep 100% of their asking price. Buyers pay sellers directly at the meetup, so no money passes through Dibbs.`,
  },
  {
    q: 'Is Dibbs run by the University of Arizona?',
    a: `No. Dibbs is an independent marketplace built for the University of Arizona campus community. It is not operated, sponsored or endorsed by the university.`,
  },
  {
    q: 'Who can use Dibbs?',
    a: `Dibbs is built for University of Arizona students. You sign in with an email address, and verifying a University of Arizona email adds a "Campus email verified" badge to your profile. The badge shows that someone controls that email address. It is not an identity check.`,
  },
  {
    q: 'How do I sell something on Dibbs?',
    a: `Add a photo, an asking price and the times you can meet. The listing stays in Browse for 24 hours. When a buyer books one of your times at a campus meetup spot, you meet, they check the item and pay you directly, and you both confirm the handoff in Dibbs.`,
  },
  {
    q: 'Why do listings only last 24 hours?',
    a: `A short window keeps the feed current, so what you see is still for sale and sellers hear back quickly. After 24 hours an unsold listing moves to the Archive, where buyers can still propose a time and place. Sellers can repost at a lower price.`,
  },
  {
    q: 'How do meetups work?',
    a: `The seller offers times. The buyer picks a 15-minute slot and a public campus meetup spot, such as the Student Union Memorial Center or the Main Library. Both people get an email reminder, meet, check the item together and confirm the handoff in Dibbs.`,
  },
  {
    q: 'How do I pay on Dibbs?',
    a: `You pay the seller directly at the meetup, with cash or a payment app you both agree on. Dibbs does not process payments, never holds your money and does not offer buyer or seller payment protection. Check the item before you pay.`,
  },
  {
    q: 'Is Dibbs safe?',
    a: `Dibbs is designed around meeting in public: handoffs happen at public campus spots at a time both people agreed to, and you can report or block anyone. No marketplace can guarantee safety. A verified campus email is not identity verification, so use your own judgment, meet in daylight and bring a friend for expensive items.`,
  },
  {
    q: 'What is a Dibbs offer?',
    a: `Instead of listing publicly, you can send Dibbs photos of an item and ask Dibbs to buy it. A person on the Dibbs team reviews each request by hand and replies by email. There is no automatic pricing, and you decide whether to accept.`,
  },
  {
    q: 'What can I sell on Dibbs?',
    a: `Everyday used goods: dorm and apartment furniture, mini fridges, textbooks, bikes and scooters, electronics, clothes, kitchen gear and game day gear. Items must be legal to sell and yours to sell. The <a href="/legal/terms">Terms of Use</a> have the full rules.`,
  },
  {
    q: 'Does Dibbs ship items?',
    a: `No. Dibbs is for in-person handoffs on or near the University of Arizona campus. There is no shipping and no delivery service.`,
  },
  {
    q: 'Is there a Dibbs app?',
    a: `Dibbs runs in your phone or laptop browser at <a href="/">trydibbs.com</a>, so you can use it without installing anything.`,
  },
  {
    q: 'How is Dibbs different from Facebook Marketplace?',
    a: `Facebook Marketplace is open to anyone nearby and leaves the price, time and place to a chat thread. Dibbs is limited to one campus, uses a fixed asking price, and has the buyer book a specific 15-minute slot at a public campus spot. Facebook Marketplace has far more listings; Dibbs is narrower and quicker for student-to-student sales. See the <a href="/compare/dibbs-vs-facebook-marketplace-vs-offerup">full comparison</a>.`,
  },
  {
    q: 'How do I contact Dibbs?',
    a: `Email <a href="mailto:${CONTACT_EMAIL}">${CONTACT_EMAIL}</a>.`,
  },
];

// ---------------------------------------------------------------------------
// Standalone pages (plain HTML, no app code). `kind` picks the structured data.
// ---------------------------------------------------------------------------

export const contentPages = [
  {
    path: '/faq',
    kind: 'faq',
    updated: '2026-11-17',
    title: 'Dibbs FAQ | Fees, meetups, payments and who can use it',
    h1: 'Dibbs FAQ',
    description:
      'Straight answers about Dibbs, the free campus marketplace for University of Arizona students: what it costs, who can use it, how meetups and payment work, and what a Dibbs offer is.',
    llms: 'Short answers on fees, eligibility, meetups, payment and safety',
    lead: ONE_LINE,
  },
  {
    path: '/guides',
    kind: 'hub',
    updated: '2026-11-17',
    title: 'Guides for buying and selling at the University of Arizona | Dibbs',
    h1: 'Guides for University of Arizona students',
    description:
      'Practical guides from Dibbs on selling used stuff at the University of Arizona, clearing out at move-out, and meeting a buyer or seller safely on campus.',
    llms: 'Index of all guides',
    lead: 'Short, practical guides for buying and selling used stuff around the University of Arizona campus in Tucson.',
  },
  {
    path: '/guides/sell-used-stuff-university-of-arizona',
    kind: 'howto',
    updated: '2026-11-17',
    title: 'How to sell used stuff at the University of Arizona | Dibbs',
    h1: 'How to sell used stuff at the University of Arizona',
    description:
      'Where University of Arizona students sell furniture, textbooks, bikes and electronics, how to price them, and a five-step way to sell on campus in a day.',
    llms: 'Where UArizona students sell used items, pricing, and a five-step method',
    card: 'Where to list, how to price, and how to get it sold in a day.',
    lead: 'The fastest way to sell used stuff at the University of Arizona is to sell to another student on campus: price it to move, post clear photos, and agree on a specific time and public place to hand it over. Here is where students sell and how to do it well.',
    steps: [
      { name: 'Pick what is worth selling', text: 'Furniture, mini fridges, bikes, monitors, textbooks for current courses and game day gear sell quickly. Worn-out basics are usually better donated.' },
      { name: 'Take three clear photos', text: 'Shoot in daylight: the whole item, a close-up of any wear, and the brand or model label. Honest photos save a wasted meetup.' },
      { name: 'Set a price that sells today', text: 'Look up what the item costs new, then ask roughly a third to a half of that for something in good shape. Price lower if you need it gone before move-out.' },
      { name: 'Offer specific meetup times', text: 'List two or three windows when you are already on campus, such as between classes. A specific time gets a faster yes than "when are you free?"' },
      { name: 'Meet in public and confirm', text: 'Hand off at a busy campus spot. Let the buyer check the item, take payment before you let go of it, and mark the sale done.' },
    ],
    body: `
      <h2>Where University of Arizona students sell used stuff</h2>
      <table>
        <thead><tr><th>Option</th><th>Best for</th><th>Trade-off</th></tr></thead>
        <tbody>
          <tr><td><a href="/">Dibbs</a></td><td>Quick student-to-student sales with a booked campus meetup</td><td>University of Arizona only, and a smaller audience than the big apps</td></tr>
          <tr><td>Facebook Marketplace</td><td>Reaching all of Tucson, including large furniture</td><td>Open to anyone nearby; expect haggling and no-shows</td></tr>
          <tr><td>OfferUp</td><td>Local buyers who are not students</td><td>Same open-audience trade-offs</td></tr>
          <tr><td>Class and dorm group chats</td><td>Selling to people you already know</td><td>Small reach, and posts get buried fast</td></tr>
          <tr><td>Textbook buyback</td><td>Getting rid of textbooks in one trip</td><td>Usually pays less than selling to a student taking the course</td></tr>
        </tbody>
      </table>

      <h2>Five steps to sell on campus in a day</h2>
      {{steps}}

      <h2>What sells fastest on campus</h2>
      <ul>
        <li><strong>Start of semester (August and January):</strong> desks, chairs, mini fridges, microwaves, bikes, textbooks.</li>
        <li><strong>Football and basketball season:</strong> Arizona gear and tailgate equipment.</li>
        <li><strong>End of spring (late April and May):</strong> everything, but prices drop because everyone is selling at once. List a week or two before finals instead of the last day.</li>
      </ul>

      <h2>Selling on Dibbs</h2>
      <p>
        On Dibbs you add a photo, an asking price and the times you can meet. The listing runs for
        24 hours. A buyer who likes the price books a 15-minute slot at a public campus meetup
        spot, you meet, and they pay you directly. Dibbs is free and takes no cut. It does not
        hold money or offer payment protection, so take payment in person before you hand the
        item over. <a href="/about">See how Dibbs works</a>.
      </p>`,
  },
  {
    path: '/guides/university-of-arizona-move-out-sale',
    kind: 'article',
    updated: '2026-11-17',
    title: 'University of Arizona move-out: what to sell, donate or toss | Dibbs',
    h1: 'University of Arizona move-out: what to sell, what to donate, and when to list',
    description:
      'A move-out plan for University of Arizona students: which dorm and apartment items are worth selling, what to donate, and when to list so you are not giving things away on the last day.',
    llms: 'Move-out plan: what to sell, donate or toss, and when to list',
    card: 'A two-week plan so you are not giving things away on the last day.',
    lead: 'At University of Arizona move-out, sell the bulky things other students will need in August (mini fridges, furniture, bikes, monitors), donate usable basics, and start listing about two weeks before your last final. Waiting until the last day means competing with everyone else and usually giving things away.',
    body: `
      <h2>Sell, donate or toss</h2>
      <table>
        <thead><tr><th>Sell</th><th>Donate</th><th>Toss or recycle</th></tr></thead>
        <tbody>
          <tr>
            <td>Mini fridge, microwave, desk, desk chair, shelves, futon, bike, scooter, monitor, TV, speakers, current-edition textbooks</td>
            <td>Clean clothes, bedding, kitchenware, hangers, storage bins, lamps, unopened food</td>
            <td>Broken furniture, used mattress toppers and pillows, opened toiletries, anything stained or damaged</td>
          </tr>
        </tbody>
      </table>

      <h2>A two-week move-out timeline</h2>
      <ol>
        <li><strong>Two weeks out:</strong> list anything you can live without now, such as the bike, extra monitor, TV and textbooks from finished courses.</li>
        <li><strong>One week out:</strong> list furniture and the mini fridge, with the handoff set for your last couple of days so you can keep using them.</li>
        <li><strong>Last three days:</strong> drop prices on what is left. Something is better than hauling it to the dumpster.</li>
        <li><strong>Last day:</strong> donate what did not sell. Check whether Housing &amp; Residential Life is running a move-out donation drive, or take it to a Tucson thrift store.</li>
      </ol>

      <h2>Tips that save time</h2>
      <ul>
        <li>Residence halls close shortly after spring finals in May. Confirm your exact checkout date with Housing &amp; Residential Life and work backward from it.</li>
        <li>Buyers who are staying in Tucson for the summer or arriving early in August are your best market for furniture.</li>
        <li>Bundle small things ("everything in this photo for $20") instead of listing ten separate items.</li>
        <li>Set handoff times when you are already on campus, and keep them in public places.</li>
      </ul>

      <h2>Using Dibbs at move-out</h2>
      <p>
        Dibbs listings run for 24 hours, which suits move-out: post in the morning, hand off that
        afternoon. Buyers book a 15-minute slot at a public campus meetup spot, and there are no
        fees. If you would rather not list at all, you can ask for a
        <a href="/faq">Dibbs offer</a>: send photos and a person on the Dibbs team reviews the
        request and replies by email.
      </p>`,
  },
  {
    path: '/guides/safe-campus-meetups',
    kind: 'article',
    updated: '2026-11-17',
    title: 'How to meet a buyer or seller safely on campus | Dibbs',
    h1: 'How to meet a buyer or seller safely on campus',
    description:
      'A short checklist for in-person marketplace handoffs on a college campus: where to meet, when, how to pay, and the warning signs of a scam.',
    llms: 'Checklist for in-person handoffs: place, time, payment, scam signs',
    card: 'Where to meet, how to pay, and the scam signs to walk away from.',
    lead: 'The safest way to complete a marketplace sale on campus is to meet in a busy public place during the day, inspect the item before any money changes hands, and pay in person. Never send a deposit or a payment before you have seen the item.',
    body: `
      <h2>Meetup checklist</h2>
      <ol>
        <li><strong>Pick a busy public place.</strong> A student union, a library entrance or another spot with people and cameras around. Not a dorm room, apartment or parking garage.</li>
        <li><strong>Meet in daylight</strong> and agree on an exact time, not "sometime this afternoon".</li>
        <li><strong>Tell a friend</strong> where you are going, or bring one for expensive items.</li>
        <li><strong>Check the item first.</strong> Plug in electronics, ride the bike, flip through the textbook.</li>
        <li><strong>Pay in person, after you have checked it.</strong> If you use a payment app, the seller should see the money arrive before handing the item over.</li>
        <li><strong>Trust the off feeling.</strong> If the plan keeps changing or the person pushes you to hurry, walk away.</li>
      </ol>

      <h2>Common scam signs</h2>
      <ul>
        <li>They want a deposit to "hold" the item before you have seen it.</li>
        <li>They offer more than your asking price and ask you to refund the difference.</li>
        <li>They send a screenshot of a payment instead of the payment.</li>
        <li>They ask for a verification code that was texted or emailed to you.</li>
        <li>They want to move the conversation to another app right away or send someone else to collect.</li>
      </ul>

      <h2>How Dibbs handles meetups</h2>
      <p>
        On Dibbs the meetup is part of the listing: the seller offers times, and the buyer books a
        15-minute slot at a public campus meetup spot. Both people get an email reminder, and you
        can report or block anyone. Dibbs cannot guarantee anyone's safety. A "Campus email
        verified" badge shows that someone controls a University of Arizona email address, not
        who they are, and Dibbs does not hold money or offer payment protection. In an emergency
        call 911.
      </p>`,
  },
  {
    path: '/compare/dibbs-vs-facebook-marketplace-vs-offerup',
    kind: 'article',
    updated: '2026-11-17',
    title: 'Dibbs vs Facebook Marketplace vs OfferUp for college students',
    h1: 'Dibbs vs Facebook Marketplace vs OfferUp for college students',
    description:
      'A plain comparison of Dibbs, Facebook Marketplace and OfferUp for University of Arizona students: audience, fees, pricing, meetups, shipping and payment.',
    llms: 'Side-by-side comparison for student sellers and buyers',
    lead: 'Facebook Marketplace and OfferUp reach far more people and work in any city. Dibbs is smaller and limited to the University of Arizona, but it is built for student-to-student sales: a fixed asking price, listings that last 24 hours, and a booked 15-minute handoff at a public campus spot. All three are free for local sales.',
    body: `
      <h2>Side by side</h2>
      <table>
        <thead><tr><th></th><th>Dibbs</th><th>Facebook Marketplace</th><th>OfferUp</th></tr></thead>
        <tbody>
          <tr><th>Who is on it</th><td>The University of Arizona campus community</td><td>Anyone nearby with a Facebook account</td><td>Anyone nearby with the app</td></tr>
          <tr><th>Where it works</th><td>University of Arizona, Tucson</td><td>Most cities worldwide</td><td>Most US cities</td></tr>
          <tr><th>Cost for a local sale</th><td>Free, no fees</td><td>Free</td><td>Free; paid promotion is optional</td></tr>
          <tr><th>Price</th><td>Fixed asking price</td><td>Usually negotiated in Messenger</td><td>Offers and chat in the app</td></tr>
          <tr><th>Setting up the meetup</th><td>Buyer books a 15-minute slot at a public campus spot; email reminder</td><td>Arranged by the two of you in chat</td><td>Arranged in chat; the app suggests public meetup spots</td></tr>
          <tr><th>How long a listing lasts</th><td>24 hours in Browse, then the Archive</td><td>Until sold or removed</td><td>Until sold or removed</td></tr>
          <tr><th>Shipping</th><td>No</td><td>On some items</td><td>On some items</td></tr>
          <tr><th>Payment</th><td>Directly to the seller at the meetup. No payment protection.</td><td>Directly for local sales; checkout on shipped items</td><td>Directly for local sales; in-app on shipped items</td></tr>
          <tr><th>Number of listings</th><td>Small: one campus</td><td>Very large</td><td>Large</td></tr>
        </tbody>
      </table>
      <p class="note">Details for Facebook Marketplace and OfferUp are as of November 2026 and can change. Check each service for current terms.</p>

      <h2>When Facebook Marketplace or OfferUp is the better choice</h2>
      <ul>
        <li>You are selling something large or expensive and want the biggest possible audience.</li>
        <li>You want to ship the item or sell outside Tucson.</li>
        <li>You are not at the University of Arizona.</li>
        <li>You want the purchase protection those services offer on some shipped orders.</li>
      </ul>

      <h2>When Dibbs is the better choice</h2>
      <ul>
        <li>You want to sell to another student between classes without a long chat thread.</li>
        <li>You want the time and place settled when the buyer commits, not negotiated afterward.</li>
        <li>You need it gone today: listings run for 24 hours.</li>
        <li>You would rather not meet a stranger off campus.</li>
      </ul>

      <h2>Can you use more than one?</h2>
      <p>
        Yes. Nothing stops you from listing the same item on Dibbs and elsewhere. If it sells in
        one place, take the other listings down so nobody shows up for something that is gone.
      </p>`,
  },
];
