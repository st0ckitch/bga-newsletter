const test = require('node:test');
const assert = require('node:assert');
const { renderNewsletter, renderReminderEmail, escapeHtml, textToHtml, WIDTHS } = require('../src/newsletter');
const { palette } = require('../src/brand');

const baseData = {
  newsletterName: 'BGA Newsletter',
  schoolName: 'British-Georgian Academy',
  issueDate: '2026-08-28',
  quote: { text: 'Dream big', author: 'Someone' },
  events: [
    { title: 'Sports Day', event_date: '2026-08-31', end_date: null, time_note: 'All Day', location: 'Big Pitch' },
    { title: 'Overnight Trip', event_date: '2026-09-03', end_date: '2026-09-04', time_note: null, location: null },
  ],
  principalMessage: { body: 'Dear Parents,\n\nWelcome back.' },
  articles: [
    {
      title: 'Tennis <win>',
      body: 'We won & celebrated.',
      slot: 'D',
      sectionLabel: 'Whole School',
      photos: ['http://x/a.jpg', 'http://x/b.jpg', 'http://x/c.jpg'],
    },
    { title: 'Khachapuri Baking', body: 'Foundation students baked.', slot: 'E', sectionLabel: 'Primary', photos: [] },
  ],
  footerNote: 'Nino Beridze - Principal\nSimon Rooney - Head of Primary',
  calendarUrl: 'https://bga.ge/calendar',
};

test('renderNewsletter includes all template sections', () => {
  const html = renderNewsletter(baseData);
  assert.match(html, /BGA NEWSLETTER/);
  assert.match(html, /FiraGO/);
  assert.match(html, /font-weight:800/);
  assert.match(html, /font-weight:300/);
  assert.ok(!html.includes('ბიულეტენს გამოსცემს'), 'no "newsletter by" line');
  assert.match(html, /British-Georgian Academy/);
  assert.match(html, /Dream big/);
  assert.match(html, /ღონისძიებების კალენდარი/);
  assert.match(html, /Sports Day/);
  assert.match(html, /დირექტორის მიმართვა/);
  assert.match(html, /Welcome back\./);
  assert.match(html, /Khachapuri Baking/);
  assert.match(html, /28 აგვისტო, 2026/);
  assert.match(html, /bga\.ge\/calendar/);
});

test('layout order: calendar and principal fixed on top, then the article columns', () => {
  const html = renderNewsletter(baseData);
  const events = html.indexOf('ღონისძიებების კალენდარი');
  // The desktop copy of the principal block (the mobile-only copy legitimately
  // renders earlier in the source, before the fixed top block).
  const principal = html.indexOf('დირექტორის მიმართვა', html.indexOf('class="desk-principal"'));
  const slotD = html.indexOf('Tennis &lt;win&gt;');
  const slotE = html.indexOf('Khachapuri Baking');
  assert.ok(events !== -1 && slotD !== -1 && principal !== -1 && slotE !== -1);
  assert.ok(events < principal, 'the calendar sits beside (before) the principal in the top block');
  assert.ok(principal < slotD, 'the fixed top block renders before any article column');
  assert.ok(slotD < slotE, 'left column (D) renders before the right column (E)');
});

test('principal portrait renders beside the message when provided', () => {
  const html = renderNewsletter({
    ...baseData,
    principalMessage: { body: 'Dear Parents', photoUrl: 'http://x/principal.jpg' },
  });
  assert.match(html, /alt="დირექტორი"/);
  assert.match(html, /principal\.jpg/);
  const without = renderNewsletter(baseData);
  assert.ok(!/alt="დირექტორი"/.test(without));
});

test('footer staff directory renders names and titles', () => {
  const html = renderNewsletter(baseData);
  assert.match(html, /Nino Beridze/);
  assert.match(html, /Principal</);
  assert.match(html, /Head of Primary/);
});

test('renderNewsletter escapes user content', () => {
  const html = renderNewsletter(baseData);
  assert.ok(!html.includes('<win>'), 'raw HTML from user content must not appear');
  assert.ok(html.includes('Tennis &lt;win&gt;'));
  assert.ok(html.includes('We won &amp; celebrated.'));
});

test('photos render as one full-width photo + a pair at column widths', () => {
  const html = renderNewsletter(baseData);
  const imgs = html.match(/<img (?![^>]*bga-logo)/g) || []; // story photos (not the Circle news logo)
  assert.strictEqual(imgs.length, 3);
  assert.ok(html.indexOf('a.jpg') < html.indexOf('b.jpg'));
  // Sizes unknown here, so they count as 4:3 landscape: the lone photo fills
  // the column and the pair splits it.
  assert.match(html, new RegExp(`class="ph-one" width="${WIDTHS.CARD_TEXT_W}"`));
  assert.match(html, new RegExp(`class="ph-two" width="${WIDTHS.PAIR_W}"`));
});

test('photos keep their whole frame: pairs share a height, tall photos shrink', () => {
  const render = (photos, slot = 'D') =>
    renderNewsletter({ ...baseData, articles: [{ title: 'Shapes', body: 'x', slot, sectionLabel: 'Primary', photos }] });
  const imgs = (html) =>
    [...html.matchAll(/class="ph-(?:one|two)" width="(\d+)" height="(\d+)"/g)].map((m) => ({ w: +m[1], h: +m[2] }));

  // A landscape beside a portrait: one shared height, widths follow the
  // shapes and fill the column (288 = 2 photos + 8px gap).
  const mixed = imgs(render([{ url: 'http://x/l.jpg', w: 1200, h: 900 }, { url: 'http://x/p.jpg', w: 900, h: 1200 }]));
  assert.strictEqual(mixed.length, 2);
  assert.ok(Math.abs(mixed[0].h - mixed[1].h) <= 1, `same height (${mixed[0].h} vs ${mixed[1].h})`);
  assert.ok(mixed[0].w > mixed[1].w, 'the landscape photo is the wider one');
  assert.strictEqual(mixed[0].w + mixed[1].w + 8, 288);

  // A lone portrait is not cropped and not stretched to full width: it keeps
  // its 3:4 shape, at most 300px tall in a column, centred.
  const [tall] = imgs(render([{ url: 'http://x/p.jpg', w: 900, h: 1200 }]));
  assert.deepStrictEqual(tall, { w: 225, h: 300 });
  assert.match(render([{ url: 'http://x/p.jpg', w: 900, h: 1200 }]), /class="ph-row" align="center" width="225"/);
  // A full-width band allows up to the height of a 4:3 photo filling it.
  const [bandTall] = imgs(render([{ url: 'http://x/p.jpg', w: 900, h: 1200 }], 'W'));
  assert.deepStrictEqual(bandTall, { w: 350, h: 467 });
  const [bandWide] = imgs(render([{ url: 'http://x/l.jpg', w: 1200, h: 900 }], 'W'));
  assert.deepStrictEqual(bandWide, { w: 622, h: 467 });

  // Phones: rows stretch to the screen, a lone photo stays at most 400px tall.
  const html = render([{ url: 'http://x/p.jpg', w: 900, h: 1200 }]);
  assert.match(html, /\.ph-row \{ width: 100% !important; \}/);
  assert.match(html, /\.ph-one \{[^}]*max-height: 400px !important;/);
});

test('empty data renders without placeholders by default', () => {
  const html = renderNewsletter({
    newsletterName: 'BGA Newsletter',
    schoolName: 'BGA',
    issueDate: '2026-08-28',
    quote: null,
    events: [],
    principalMessage: null,
    articles: [],
  });
  assert.match(html, /BGA NEWSLETTER/);
  assert.ok(!/ღონისძიებების კალენდარი/.test(html));
  assert.ok(!/SECTION [A-I]/.test(html));
});

test('placeholder mode keeps every empty template section visible', () => {
  const html = renderNewsletter({
    newsletterName: 'BGA Newsletter',
    schoolName: 'BGA',
    issueDate: '2026-08-28',
    quote: null,
    events: [],
    principalMessage: null,
    articles: [],
    placeholders: true,
  });
  for (const letter of ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H', 'I']) {
    assert.match(html, new RegExp(`SECTION ${letter}`), `placeholder for section ${letter}`);
  }
});

test('placeholder mode fills a slot once an article is assigned to it', () => {
  const html = renderNewsletter({
    ...baseData,
    placeholders: true,
  });
  assert.ok(!/SECTION D/.test(html), 'slot D is filled');
  assert.ok(!/SECTION E/.test(html), 'slot E is filled');
  assert.match(html, /SECTION F/);
  assert.ok(!/SECTION B/.test(html), 'events present');
  assert.ok(!/SECTION C/.test(html), 'principal present');
});

test('multi-day events show a range and always spell out the end date', () => {
  const html = renderNewsletter(baseData);
  assert.match(html, /&ndash; 4 სექ</, 'the end date in the date tile');
  assert.match(html, /4 სექტემბრის ჩათვლით/, 'the end date is spelled out under the title too');
  const cross = renderNewsletter({
    ...baseData,
    events: [{ title: 'Book Fair', event_date: '2026-08-31', end_date: '2026-09-02', time_note: null, location: null }],
  });
  assert.match(cross, /&ndash; 2 სექ</);
  assert.match(cross, /2 სექტემბრის ჩათვლით/);
});

test('escapeHtml covers the special characters', () => {
  assert.strictEqual(escapeHtml(`<a href="x">&'`), '&lt;a href=&quot;x&quot;&gt;&amp;&#39;');
});

test('textToHtml splits paragraphs and line breaks', () => {
  const html = textToHtml('One\n\nTwo\nthree');
  assert.strictEqual((html.match(/<p /g) || []).length, 2);
  assert.match(html, /Two<br>three/);
});

test('renderReminderEmail renders heading, button and school name', () => {
  const html = renderReminderEmail({
    heading: 'Hard deadline: today',
    headingColor: '#C4432E',
    bodyHtml: '<p>Submit now</p>',
    buttonUrl: 'https://example.com',
    buttonLabel: 'Open panel',
    schoolName: 'BGA',
  });
  assert.match(html, /Hard deadline: today/);
  assert.match(html, /https:\/\/example\.com/);
  assert.match(html, /Open panel/);
  assert.match(html, /BGA/);
});

test('mobile: media query stacks the columns and stretches photo rows to the screen', () => {
  const html = renderNewsletter(baseData);
  // The stylesheet rules phones get (<=640px)...
  assert.match(html, /@media only screen and \(max-width: 640px\)/);
  assert.match(html, /\.col \{ display: block !important; width: 100% !important; \}/);
  assert.match(html, /\.gutter \{ display: none !important; \}/);
  assert.match(html, /\.ph-row \{ width: 100% !important; \}/);
  assert.match(html, /\.atext p \{ font-size: 16px !important;/);
  assert.match(html, /\.mast-title \{ font-size: 34px !important;/);
  // ...and the class hooks those rules target.
  assert.match(html, /class="sheet"/);
  assert.match(html, /class="ph-row"/);
  assert.match(html, /class="ph-one"/);
  assert.match(html, /class="ph-two"/);
  assert.match(html, /class="atext"/);
  assert.match(html, /class="mast-title"/);
  assert.match(html, /class="dir-cell"/);
  // Email-client mobile hardening.
  assert.match(html, /x-apple-disable-message-reformatting/);
  assert.match(html, /-webkit-text-size-adjust:100%/);
});

test('mobile: desktop/tablet keeps the fixed two-column geometry', () => {
  const html = renderNewsletter(baseData);
  assert.match(html, /class="col" width="318"/);
  assert.match(html, /class="gutter" width="16"/);
  assert.match(html, /width="680"/);
});

test('mobile: reminder email carries the fluid sheet rules too', () => {
  const html = renderReminderEmail({
    heading: 'Reminder',
    headingColor: '#3E7CB1',
    bodyHtml: '<p>Hi</p>',
    buttonUrl: 'https://example.com',
    buttonLabel: 'Open',
    schoolName: 'BGA',
  });
  assert.match(html, /@media only screen and \(max-width: 640px\)/);
  assert.match(html, /class="sheet"/);
});

test('masthead background image renders email-safe with the brand-colour fallback', () => {
  const withBg = renderNewsletter({ ...baseData, mastheadUrl: 'http://x/mast.png' });
  assert.match(withBg, /class="mast-pad" background="http:\/\/x\/mast\.png"/);
  assert.match(withBg, /background-image:url\('http:\/\/x\/mast\.png'\)/);
  assert.match(withBg, /background-size:cover/);
  assert.ok(withBg.includes(`background-color:${palette.brandDeep}`), 'brand colour shows while the image loads');

  const plain = renderNewsletter(baseData);
  assert.ok(!plain.includes('background-image:url'), 'no background image when none is set');
  assert.ok(!plain.includes('data-masthead'), 'no editor annotation outside edit mode');

  const editable = renderNewsletter({ ...baseData, mastheadUrl: 'http://x/mast.png', editable: true });
  assert.match(editable, /data-masthead="1"/);
  assert.ok(!editable.includes('data-no-bg'), 'has a background, so no empty-state flag');
  const editableEmpty = renderNewsletter({ ...baseData, editable: true });
  assert.match(editableEmpty, /data-masthead="1" data-no-bg="1"/);
});

test('top block: events and the principal message end on the same line', () => {
  const html = renderNewsletter(baseData);
  // Both columns are framed by their own table cells, which share the row's
  // height - so neither card can end above the other.
  const cells = html.match(/<td class="col[^"]*" width="318" valign="top" style="box-sizing:border-box;[^"]*border-radius:10px[^"]*">/g) || [];
  assert.strictEqual(cells.length, 2, 'events and principal cells both framed');
  assert.match(html, /border-collapse:separate;border-spacing:0/);
  // The cards inside no longer draw their own outline or bottom gap.
  assert.ok(!/border-top:none;border-radius:0 0 10px 10px;padding:16px 14px 6px 14px/.test(html.slice(html.indexOf('class="desk-principal"'))));
});

test('mobile: principal message stacks first, before events; desktop keeps it in the right column', () => {
  const html = renderNewsletter(baseData);
  const mob = html.indexOf('class="mob-principal"');
  const events = html.indexOf('ღონისძიებების კალენდარი');
  const desk = html.indexOf('class="desk-principal"');
  assert.ok(mob !== -1 && desk !== -1, 'both principal copies present');
  assert.ok(mob < events, 'mobile principal copy comes before the events block in source order');
  // Hidden everywhere by default (incl. mso-hide for Outlook); the media query flips visibility.
  // (The finished email drops the spaces inside inline styles.)
  assert.match(html, /class="mob-principal" style="display:none;max-height:0;overflow:hidden;mso-hide:all"/);
  assert.match(html, /\.mob-principal \{ display: block !important;/);
  // On phones the desktop copy hides together with the framed cell around it.
  assert.match(html, /\.desk-principal, \.desk-principal-cell \{ display: none !important; \}/);
  assert.match(html, /class="col desk-principal-cell"/);
  // No principal message and no placeholders -> neither copy renders (the
  // CSS rules stay in the stylesheet; only the class= usages disappear).
  const none = renderNewsletter({ ...baseData, principalMessage: null });
  assert.ok(!none.includes('class="mob-principal"') && !none.includes('class="desk-principal"'));
});

test('article text: bare URLs and [text](url) become safe styled links', () => {
  const html = textToHtml('See [our site](https://bga.ge/news) and https://example.com/page?a=1&b=2. Also [x](javascript:alert(1))');
  assert.match(html, /<a href="https:\/\/bga\.ge\/news"[^>]*>our site<\/a>/);
  assert.match(html, /<a href="https:\/\/example\.com\/page\?a=1&amp;b=2"[^>]*>[^<]+<\/a>\./);
  assert.ok(!/href="javascript/.test(html), 'non-http schemes never become links');
  assert.match(html, /text-decoration:underline/);
  const plain = textToHtml('No links here.');
  assert.ok(!plain.includes('<a '), 'plain text stays plain');
});

test('drag-and-drop annotations only in editable previews', () => {
  const withIds = baseData.articles.map((a, i) => ({ ...a, id: i + 1 }));
  const editable = renderNewsletter({ ...baseData, articles: withIds, placeholders: true, editable: true });
  assert.match(editable, /data-slot-block="D"/);
  assert.match(editable, /data-drag-bar="/);
  const draft = renderNewsletter(baseData);
  assert.ok(!draft.includes('data-slot-block') && !draft.includes('data-drag-bar'), 'drafts carry no drag markup');
});

test('renderArticlePreview renders the draft article and filters photo sources', () => {
  const { renderArticlePreview } = require('../src/newsletter');
  const html = renderArticlePreview({
    title: 'Preview <Test>',
    body: 'Read [more](https://bga.ge) now',
    photos: ['data:image/png;base64,AAAA', 'javascript:alert(1)', '/uploads/x.png'],
  });
  assert.match(html, /Preview &lt;Test&gt;/);
  assert.match(html, /<a href="https:\/\/bga\.ge"/);
  assert.match(html, /data:image\/png;base64,AAAA/);
  assert.match(html, /\/uploads\/x\.png/);
  assert.ok(!html.includes('javascript:alert'), 'unsafe photo sources dropped');
});

test('partner grid on phones: the phone rules reach the grid only, two tiles to a row for long words', () => {
  const partners = (badge) => ({
    site: 'https://circle.example',
    total: 2,
    list: [
      { partner: 'A', badge, logo: 'https://circle.example/a.png', w: 100, h: 100 },
      { partner: 'B', badge: '-10%', logo: 'https://circle.example/b.png', w: 100, h: 100 },
    ],
  });
  const short = renderNewsletter({ ...baseData, partners: partners('Up to -46%') });
  const long = renderNewsletter({ ...baseData, partners: partners('პრიორიტეტული წვდომა') });
  assert.ok(short.includes('class="pt-table"') && !short.includes('class="pt-table pt-two"'), 'three to a row');
  assert.ok(/class="pt-table pt-two"/.test(long), 'two to a row when a badge has a long word');
  // The grid's own body and rows carry the phone classes; the table inside each tile keeps its layout.
  assert.match(long, /<tbody class="pt-body"><tr class="pt-row"><td class="pt-cell"/);
  assert.ok(!/\.pt-table (tr|tbody)/.test(long));
});

test('the email stays small: light partner tiles, no comments, compact inline styles', () => {
  const tile = (i) => ({ partner: `Partner ${i}`, badge: '-20%', logo: `https://circle.example/logos/partner-${i}.png`, w: 640, h: 320 });
  const issue = (n) => renderNewsletter({ ...baseData, partners: { site: 'https://circle.example', total: n, list: Array.from({ length: n }, (_, i) => tile(i)) } });
  // Every partner costs about half a KB (it was over 1 KB), so all of them fit in an issue Gmail shows in full.
  const perTile = (Buffer.byteLength(issue(34)) - Buffer.byteLength(issue(1))) / 33;
  assert.ok(perTile < 600, `a partner tile costs ${Math.round(perTile)} bytes`);
  const html = issue(34);
  assert.ok(!html.includes('<!--'), 'no HTML comments');
  assert.ok(!/ style="[^"]*[;:] /.test(html), 'no spaces inside inline styles');
  assert.ok(!/\n[ \t]+</.test(html), 'no indentation');
  assert.match(html, /\.pt-badge \{ display: inline-block;/, 'the tile styles are written once, in <style>');
  assert.ok(html.includes(`<span class="pt-badge" style="background:${palette.accent};color:${palette.brandDeep}">-20%</span>`), 'badges keep their colours inline');
});

test('Join Circle: in Georgian and BGA colours, after the calendar and the principal message', () => {
  const partners = { site: 'https://circle.bga.ge', total: 34, list: [{ partner: 'A', badge: '-10%', logo: 'https://circle.bga.ge/a.png', w: 100, h: 100 }] };
  const html = renderNewsletter({ ...baseData, partners });
  const join = html.indexOf('შემოუერთდით Circle-ს');
  assert.ok(join > html.indexOf('class="desk-principal"') && join > html.indexOf('Sports Day'), 'after the events and the principal message');
  assert.ok(join < html.indexOf('Tennis &lt;win&gt;'), 'before the stories');
  assert.match(html, /სპეციალურ შეთავაზებებს 40-მდე პარტნიორ კომპანიაში/);
  assert.match(html, /ეწვიეთ <a href="https:\/\/circle\.bga\.ge\/\?join=1"[^>]*>circle\.bga\.ge<\/a>-ს და მონიშნეთ თქვენი სტატუსი/);
  assert.match(html, /<a href="https:\/\/circle\.bga\.ge\/\?join=1"[^>]*>დარეგისტრირდით &rsaquo;<\/a>/);
  assert.match(html, /<a href="https:\/\/circle\.bga\.ge\/\?login=1"[^>]*>შედით სისტემაში<\/a> და ნახეთ ყველა შეთავაზება/);
  // The brand book's two colours: BGA blue behind, a white button with blue text.
  assert.match(html, new RegExp(`background:${palette.brand}; ?border-top:3px solid ${palette.accent}`));
  assert.match(html, new RegExp(`background:#ffffff; ?border-radius:999px; ?padding:11px 24px;? ?"><a href="https://circle\\.bga\\.ge/\\?join=1"[^>]*color:${palette.brand}`));
  // Without the feed yet it still invites people, to circle.bga.ge.
  assert.match(renderNewsletter(baseData), /href="https:\/\/circle\.bga\.ge\/\?join=1"/);
  // Switched off in Settings: gone from the email, a labelled box in the preview.
  assert.ok(!renderNewsletter({ ...baseData, joinCircleHidden: true }).includes('შემოუერთდით'));
  assert.match(renderNewsletter({ ...baseData, joinCircleHidden: true, placeholders: true }), /Join Circle - hidden/);
});

test('a long principal message pulls the next sections up under the events; a short one leaves them below', () => {
  const { estimate } = require('../src/newsletter');
  const para =
    'ნოემბერში ასევე გაიმართა შეხვედრები მე-10 კლასის მოსწავლეებთან და მათ მშობლებთან სადიპლომო პროგრამის შესახებ. '.repeat(3);
  const houses = ['Ilia', 'Rustaveli', 'Tamar Mepe', 'Pirosmani'].map((name, i) => ({ name, points: 90 - i * 10, color: '#22694c' }));
  const menus = [{ title: '0-2 კლასი', url: 'https://example.com/m1' }];
  const rich = { ...baseData, houses, menus };
  const cellOf = (html) => html.indexOf('class="col desk-principal-cell"');

  // Short message: the top block is just events | message, the rest follows.
  const short = renderNewsletter(rich);
  assert.ok(short.indexOf('შემოუერთდით Circle-ს') > cellOf(short), 'Join Circle below the top block');
  assert.ok(short.indexOf('სახლების ქულები') > cellOf(short));

  // Long message: Join Circle and House Points move into the events column,
  // in order, before the message's cell; House Points switches to small tiles.
  const long = renderNewsletter({ ...rich, principalMessage: { body: Array(7).fill(para).join('\n\n') } });
  const join = long.indexOf('შემოუერთდით Circle-ს');
  const housesAt = long.indexOf('სახლების ქულები');
  assert.ok(join > long.indexOf('Sports Day') && join < cellOf(long), 'Join Circle under the events');
  assert.ok(housesAt > join && housesAt < cellOf(long), 'House Points next, still beside the message');
  assert.match(long, /width="64" style="width:64px;height:64px|font-size:40px;font-weight:800/, 'compact house tiles');
  // Each section appears once.
  assert.strictEqual(long.split('შემოუერთდით Circle-ს').length, 2);
  assert.strictEqual(long.split('სახლების ქულები').length, 2);

  // The estimate follows the message's length.
  assert.ok(estimate.principal({ body: para }) < estimate.principal({ body: `${para}\n\n${para}` }));
});

test('Circle news: the 3 topics after the stories, before the awards; switched off in Settings', () => {
  const awards = [{ award: 'Kindness', grade_stage: 'Year 3', student_name: 'Nino' }];
  const html = renderNewsletter({ ...baseData, awards, awardTopic: 'Kindness', fontBase: 'https://news.example' });
  const news = html.indexOf('ცნობილია 3 ყველაზე საინტერესო თემა');
  assert.ok(news > html.indexOf('Tennis &lt;win&gt;'), 'after the stories');
  assert.ok(news < html.indexOf('დაწყებითი საფეხურის სიგელები'), 'before the awards');
  for (const topic of ['AI და მომავლის უნარები', 'სტრესის მართვა და ფსიქოლოგიური კეთილდღეობა', 'ტექნოლოგიები და ციფრული კეთილდღეობა']) {
    assert.ok(html.includes(topic), topic);
  }
  // The AI masterclass has been held: a tick instead of its number; the other two say when their date comes.
  const block = html.slice(news, html.indexOf('ჯერ არ დარეგისტრირებულხართ?'));
  assert.equal((block.match(/&#10003;/g) || []).length, 1);
  assert.ok(block.indexOf('&#10003;') < block.indexOf('AI და მომავლის უნარები'));
  assert.equal(block.split('ტრენინგის თარიღი დაანონსდება 2027 წლის იანვრიდან').length - 1, 2);
  assert.ok(block.indexOf('ტრენინგის თარიღი') > block.indexOf('სტრესის მართვა'));
  assert.ok(!html.includes('უახლოეს დღეებში გაცნობებთ'));
  assert.match(html, /<b style="font-weight:700;?">ზრდისა და განვითარების<\/b>/);
  assert.match(html, /src="https:\/\/news\.example\/img\/bga-logo-ka-white\.png" alt="ბრიტანულ-ქართული აკადემია"/);
  assert.match(html, /<a href="https:\/\/circle\.bga\.ge\/\?join=1"[^>]*>დარეგისტრირდით &rarr;<\/a>/);
  assert.ok(!html.includes('<svg'), 'no SVG - email apps drop it');
  const off = renderNewsletter({ ...baseData, circleNewsHidden: true });
  assert.ok(!off.includes('ცნობილია 3 ყველაზე'));
  assert.match(renderNewsletter({ ...baseData, circleNewsHidden: true, placeholders: true }), /Circle news - hidden/);
});

test('the month under the masthead is the month the issue covers', () => {
  const { issueMonth } = require('../src/newsletter-text');
  assert.strictEqual(issueMonth('2026-11-26'), 'ნოემბერი 2026', 'end of the month: that month');
  assert.strictEqual(issueMonth('2026-12-03'), 'ნოემბერი 2026', 'first days of December: the November issue');
  assert.strictEqual(issueMonth('2027-01-07'), 'დეკემბერი 2026', 'early January: the December issue');
  assert.strictEqual(issueMonth('2026-12-08'), 'დეკემბერი 2026');
  const html = renderNewsletter({ ...baseData, issueDate: '2026-12-03' });
  assert.match(html, /ყოველთვიური &bull; ნოემბერი 2026/);
});
