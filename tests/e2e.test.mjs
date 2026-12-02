// End-to-end tests in real Chromium. The shared database is mocked (see harness.mjs).
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { loadPlaywright, openPage } from './harness.mjs';

const { chromium } = loadPlaywright();
let browser;
before(async () => { browser = await chromium.launch(); });
after(async () => { await browser.close(); });

const H = (h, m = 0) => h * 60 + m;
const doc = (rows, o = {}) => ({ 'tracker/list': { v: 1, times: false, chain: true, rows, ...o } });
const R = (id, name, mins, o = {}) => ({ id, name, mins, status: 0, start: null, ...o });
const D = (id, name, mins, o = {}) => R(id, name, mins, { status: 2, ...o }); // a done row: the only kind a save keeps

async function withPage(opts, fn) {
  const { ctx, page, errors } = await openPage(browser, opts);
  try { await fn(page); assert.deepEqual(errors, [], 'no console or page errors'); } finally { await ctx.close(); }
}
const rowsText = (page, sel) => page.$$eval('.row', (els, s) => els.map((e) => e.querySelector(s).textContent.trim()), sel);
const names = (page) => page.$$eval('.row .nmi', (els) => els.map((e) => e.value));
const saved = (page) => page.evaluate(() => window.__db.store['tracker/list']);
const settle = (page) => page.waitForTimeout(650); // debounce + write
const setNow = (page, h, m) => page.evaluate(([a, b]) => window.__setNow(a, b), [h, m]);
const pct = (page) => page.textContent('#pct');
const openMenu = async (page) => { if (await page.locator('#menuPop').isHidden()) await page.click('#menu'); };
const toggle = async (page, sel) => { await openMenu(page); await page.click(sel); };

async function addRow(page, name, h, m) {
  await page.click('#add');
  await page.keyboard.type(name);
  await page.keyboard.press('Enter');
  if (h) await page.keyboard.type(String(h));
  await page.keyboard.press('Tab');
  if (m) await page.keyboard.type(String(m));
  await page.keyboard.press('Enter'); // the row is done: Enter starts the next one
  await page.keyboard.press('Escape'); // ...which, left empty, goes away
}

test('opens empty: 0% bar, add button, no rows', async () => {
  await withPage({}, async (page) => {
    assert.equal(await pct(page), '0%');
    assert.equal(await page.locator('.row').count(), 0);
    assert.equal(await page.locator('#add').isVisible(), true);
    assert.equal(await page.locator('#menu').isVisible(), true);
    assert.equal(await page.locator('#menuPop').isVisible(), false, 'the menu starts closed');
    for (const id of ['#times', '#chain', '#colSubject', '#colDue', '#colType']) assert.equal(await page.locator(id).isVisible(), false, `${id} lives in the menu`);
  });
});

test('while the list is being read a loading screen shows, then the rows (or the empty list) replace it', async () => {
  for (const [initial, rows] of [[doc([R('a', 'Essay', 60)]), 1], [{}, 0], [{ 'tracker/list': null }, 0]]) {
    await withPage({ initial, init: 'window.__db.delay = 900;' }, async (page) => {
      assert.equal(await page.locator('#loader').isVisible(), true, 'the drawing logo shows while reading');
      assert.equal(await page.locator('#list').isVisible(), false);
      assert.equal(await page.locator('#add').isVisible(), false);
      assert.equal(await page.getAttribute('#app', 'aria-busy'), 'true');
      await page.waitForTimeout(1100);
      assert.equal(await page.locator('#loader').isVisible(), false, 'the read ended');
      assert.equal(await page.locator('.row').count(), rows);
      assert.equal(await page.locator('#add').isVisible(), true);
      assert.equal(await page.getAttribute('#app', 'aria-busy'), null);
    });
  }
});

test('a list that cannot be read ends the loading screen too', async () => {
  await withPage({ init: 'window.__db.failGet = "unavailable";' }, async (page) => {
    await page.waitForTimeout(900); // one retry first
    assert.equal(await page.locator('#loader').isVisible(), false);
    assert.equal(await page.locator('#add').isVisible(), true);
  });
});

test('+ adds a row at the bottom; Enter moves name -> duration; row shows formatted duration', async () => {
  await withPage({ initial: doc([R('a', 'First', 30)]) }, async (page) => {
    await page.click('#add');
    assert.equal(await page.locator('.row').count(), 2);
    assert.equal(await page.evaluate(() => document.activeElement.className), 'nmi');
    assert.equal(await page.getAttribute('.row:last-child .nmi', 'placeholder'), 'Assignment');
    await page.keyboard.type('Second');
    await page.keyboard.press('Enter');
    assert.equal(await page.evaluate(() => document.activeElement.className), 'dh', 'focus moves to hours');
    await page.keyboard.type('2');
    await page.keyboard.press('Tab');
    await page.keyboard.type('30');
    await page.keyboard.press('Enter');
    assert.equal(await page.locator('.row').count(), 3, 'Enter on the last field starts the next assignment');
    assert.equal(await page.evaluate(() => document.activeElement === document.querySelector('.row:last-child .nmi')), true);
    await page.keyboard.press('Escape'); // left empty, the new row goes away
    assert.deepEqual(await rowsText(page, '.dv'), ['30 min', '2 hrs 30 min']);
    assert.deepEqual(await names(page), ['First', 'Second']);
    await settle(page);
    const s = await saved(page);
    assert.deepEqual(s.rows.map((r) => [r.name, r.mins]), [['First', 30], ['Second', 150]]);
  });
});

test('Enter walks name -> shown columns -> duration, then starts the next assignment; Enter on that empty one ends', async () => {
  await withPage({}, async (page) => {
    const active = () => page.evaluate(() => { const a = document.activeElement; return [[...document.querySelectorAll('.row')].indexOf(a.closest('.row')), ['nmi', 'sbi', 'ddi', 'tyi', 'dh'].find((c) => a.classList.contains(c)) || a.className]; });
    for (const id of ['#colSubject', '#colDue', '#colType']) await toggle(page, id);
    await page.click('#add');
    await page.keyboard.type('Essay');
    await page.keyboard.press('Enter');
    assert.deepEqual(await active(), [0, 'sbi'], 'name -> subject');
    await page.keyboard.type('English');
    await page.keyboard.press('Enter');
    assert.deepEqual(await active(), [0, 'ddi'], 'subject -> due date');
    await page.keyboard.press('Enter'); // no date: optional, moves on
    assert.deepEqual(await active(), [0, 'tyi'], 'due date -> type');
    await page.keyboard.type('Homework');
    await page.keyboard.press('Enter');
    assert.deepEqual(await active(), [0, 'dh'], 'type -> duration');
    await page.keyboard.type('1');
    await page.keyboard.press('Enter');
    assert.deepEqual(await active(), [1, 'nmi'], 'done: a new assignment starts');
    await page.keyboard.type('Quiz');
    await page.keyboard.press('Enter');
    await page.keyboard.press('Enter');
    await page.keyboard.press('Enter');
    await page.keyboard.press('Enter');
    assert.deepEqual(await active(), [1, 'dh'], 'optional fields can be passed with Enter');
    await page.keyboard.press('Enter'); // no hours: on to the minutes
    assert.deepEqual(await active(), [1, 'dm']);
    await page.keyboard.press('Enter'); // no minutes either: the duration is still needed
    assert.deepEqual(await active(), [1, 'dh']);
    await page.keyboard.press('ArrowRight'); // right at the end of the hours -> minutes
    assert.deepEqual(await active(), [1, 'dm']);
    await page.keyboard.press('ArrowLeft'); // left at the start of the minutes -> hours
    assert.deepEqual(await active(), [1, 'dh']);
    await page.keyboard.type('2');
    await page.keyboard.press('Enter');
    assert.deepEqual(await active(), [2, 'nmi']);
    await page.keyboard.press('Enter'); // Enter on the empty new one ends the run
    assert.equal(await page.locator('.row').count(), 2, 'the empty row goes away');
    assert.deepEqual(await names(page), ['Essay', 'Quiz']);
    await settle(page);
    assert.deepEqual((await saved(page)).rows.map((r) => [r.name, r.subject, r.type, r.mins]), [['Essay', 'English', 'Homework', 60], ['Quiz', '', '', 120]]);
    // an existing row: Enter goes to its next empty field, and lets go when there is none
    await page.click('.row:nth-child(2) .nm');
    await page.keyboard.press('Enter');
    assert.deepEqual(await active(), [1, 'sbi']);
    await page.keyboard.type('Math');
    await page.keyboard.press('Enter');
    assert.deepEqual(await active(), [1, 'ddi']);
    await page.click('.row:nth-child(1) .nm');
    await page.keyboard.press('Enter');
    assert.deepEqual(await active(), [0, 'ddi'], 'filled fields are passed');
    await page.click('.row:nth-child(1) .ct');
    await page.keyboard.press('Enter');
    assert.equal(await page.evaluate(() => document.activeElement === document.body), true, 'nothing left to fill: Enter lets go');
    assert.equal(await page.locator('.row').count(), 2, 'an existing row does not start a new one');
  });
});

test('a row needs both name and duration: unfinished rows are not saved or counted', async () => {
  await withPage({ initial: doc([R('a', 'First', 60)]) }, async (page) => {
    await page.click('#add');
    await page.keyboard.type('No duration yet');
    await page.keyboard.press('Enter');
    await page.keyboard.press('Escape'); // leave hours empty
    await settle(page);
    assert.equal(await page.locator('.row').count(), 2, 'draft row stays so it can be finished');
    assert.deepEqual((await saved(page)).rows.map((r) => r.id), ['a'], 'draft is not stored');
    await page.click('.row:last-child .st');
    await page.click('.row:last-child .st'); // done
    assert.equal(await pct(page), '0%', 'draft is not counted');
    await page.click('#add'); // does not pile up a second draft
    assert.equal(await page.locator('.row').count(), 2);
    assert.equal(await page.evaluate(() => document.activeElement.className), 'dh');
    await page.keyboard.type('1');
    await page.keyboard.press('Enter');
    await settle(page);
    assert.deepEqual((await saved(page)).rows.map((r) => [r.name, r.mins, r.status]), [['First', 60, 0], ['No duration yet', 60, 2]]);
  });
});

test('a finished row cannot lose its name or duration', async () => {
  await withPage({ initial: doc([R('a', 'Keep me', 45)]) }, async (page) => {
    await page.click('.row .nm');
    await page.keyboard.press('Control+A');
    await page.keyboard.press('Delete');
    await page.keyboard.press('Enter');
    assert.deepEqual(await names(page), ['Keep me']);
    await page.click('.row .dv');
    await page.fill('.row .dh', '');
    await page.fill('.row .dm', '');
    await page.keyboard.press('Enter');
    assert.deepEqual(await rowsText(page, '.dv'), ['45 min']);
  });
});

test('name: click edits inline, Esc cancels, Enter commits', async () => {
  await withPage({ initial: doc([R('a', 'Alpha', 30)]) }, async (page) => {
    await page.click('.row .nm');
    await page.keyboard.press('End');
    await page.keyboard.type(' beta');
    await page.keyboard.press('Escape');
    assert.deepEqual(await names(page), ['Alpha']);
    await page.click('.row .nm');
    await page.keyboard.press('End');
    await page.keyboard.type(' beta');
    await page.keyboard.press('Enter');
    assert.deepEqual(await names(page), ['Alpha beta']);
    await settle(page);
    assert.equal((await saved(page)).rows[0].name, 'Alpha beta');
  });
});

test('duration: both fields while editing, the empty one disappears after commit, Esc cancels', async () => {
  await withPage({ initial: doc([R('a', 'Alpha', 150)]) }, async (page) => {
    await page.click('.row .dv');
    assert.equal(await page.locator('.row .dh').isVisible(), true);
    assert.equal(await page.locator('.row .dm').isVisible(), true);
    assert.equal(await page.inputValue('.row .dh'), '2');
    assert.equal(await page.inputValue('.row .dm'), '30');
    assert.equal(await page.locator('.row .dv').isVisible(), false);
    await page.fill('.row .dh', '9');
    await page.keyboard.press('Escape');
    assert.deepEqual(await rowsText(page, '.dv'), ['2 hrs 30 min']);
    const cases = [['1', '0', '1 hr'], ['2', '', '2 hrs'], ['', '30', '30 min'], ['', '45', '45 min'], ['', '90', '1 hr 30 min'], ['0', '120', '2 hrs']];
    for (const [h, m, want] of cases) {
      await page.click('.row .dv');
      await page.fill('.row .dh', h);
      await page.fill('.row .dm', m);
      await page.keyboard.press('Enter');
      assert.deepEqual(await rowsText(page, '.dv'), [want], `${h}/${m}`);
      assert.equal(await page.locator('.row .dh').isVisible(), false, 'editor closed');
    }
    await settle(page);
    assert.equal((await saved(page)).rows[0].mins, 120);
  });
});

test('duration commits when focus leaves both fields, not when moving between them', async () => {
  await withPage({ initial: doc([R('a', 'Alpha', 30)]) }, async (page) => {
    await page.click('.row .dv');
    await page.fill('.row .dh', '1');
    await page.keyboard.press('Tab');
    assert.equal(await page.locator('.row .dm').isVisible(), true, 'still editing');
    await page.mouse.click(600, 500);
    assert.deepEqual(await rowsText(page, '.dv'), ['1 hr 30 min']);
  });
});

test('status: click cycles not started -> in progress -> done -> not started with colors', async () => {
  await withPage({ initial: doc([R('a', 'Alpha', 30)]) }, async (page) => {
    const color = () => page.$eval('.row .st', (e) => getComputedStyle(e).color);
    const tip = () => page.getAttribute('.row .st', 'data-tip');
    assert.equal(await tip(), 'Not started');
    assert.equal(await color(), 'rgb(138, 146, 160)');
    await page.click('.row .st');
    assert.equal(await tip(), 'In progress');
    assert.equal(await color(), 'rgb(242, 201, 76)');
    await page.click('.row .st');
    assert.equal(await tip(), 'Done');
    assert.equal(await color(), 'rgb(76, 195, 138)');
    await page.keyboard.press('Escape'); // the only row is done: close the all-done popup
    await page.click('.row .st');
    assert.equal(await tip(), 'Not started');
    await settle(page);
    assert.equal((await saved(page)).rows[0].status, 0);
  });
});

test('done rows are dimmed with a green tint, no strikethrough, and stay in place', async () => {
  await withPage({ initial: doc([R('a', 'One', 30), R('b', 'Two', 30, { status: 2 }), R('c', 'Three', 30)]) }, async (page) => {
    const info = await page.$eval('.row:nth-child(2)', (e) => {
      const cs = getComputedStyle(e), nm = getComputedStyle(e.querySelector('.nmi'));
      return { bg: cs.backgroundColor, deco: nm.textDecorationLine, color: nm.color };
    });
    assert.match(info.bg, /rgba\(76, 195, 138, 0\.07/);
    assert.equal(info.deco, 'none');
    assert.notEqual(info.color, await page.$eval('.row:nth-child(1) .nmi', (e) => getComputedStyle(e).color), 'text is dimmed');
    assert.deepEqual(await names(page), ['One', 'Two', 'Three']);
    await page.click('.row:nth-child(1) .st');
    await page.click('.row:nth-child(1) .st');
    assert.deepEqual(await names(page), ['One', 'Two', 'Three'], 'order unchanged after marking done');
  });
});

test('delete: x only shows on hover and removes the row', async () => {
  await withPage({ initial: doc([R('a', 'One', 30), R('b', 'Two', 30)]) }, async (page) => {
    const op = () => page.$eval('.row:nth-child(1) .rm', (e) => getComputedStyle(e).opacity);
    await page.mouse.move(600, 400);
    assert.equal(await op(), '0');
    await page.hover('.row:nth-child(1)');
    assert.equal(await op(), '1');
    await page.click('.row:nth-child(1) .rm');
    assert.deepEqual(await names(page), ['Two']);
    await settle(page);
    assert.deepEqual((await saved(page)).rows.map((r) => r.id), ['b']);
  });
});

test('progress: half of done-rows share plus half of done-minutes share, inside the bar', async () => {
  const rows = [R('a', 'a', 90, { status: 2 }), R('b', 'b', 150, { status: 1 }), R('c', 'c', 45), R('d', 'd', 30)];
  await withPage({ initial: doc(rows) }, async (page) => {
    assert.equal(await pct(page), '27%');
    const w = await page.$eval('#fill', (e) => e.style.width);
    assert.equal(w, '27%');
    const inside = await page.evaluate(() => {
      const b = document.querySelector('#bar').getBoundingClientRect(), p = document.querySelector('#pct').getBoundingClientRect();
      return p.top >= b.top && p.bottom <= b.bottom && p.left >= b.left && p.right <= b.right && b.height >= 20;
    });
    assert.equal(inside, true);
    await page.click('.row:nth-child(2) .st'); // in progress -> done
    assert.equal(await pct(page), '(0.5 + 240/315)/2'.length ? await pct(page) : '');
    assert.equal(await pct(page), `${Math.round(((2 / 4 + 240 / 315) / 2) * 100)}%`);
  });
});

test('times are hidden by default and shown on toggle; start/end/12-hour', async () => {
  const rows = [R('a', 'a', 30, { start: H(15, 30) }), R('b', 'b', 90), R('c', 'c', 150)];
  await withPage({ initial: doc(rows) }, async (page) => {
    const visibleTimes = () => page.evaluate(() => {
      const text = [...document.querySelectorAll('.row')].map((r) => r.innerText).join(' ') + [...document.querySelectorAll('.row input')].map((i) => (i.offsetParent ? i.value : '')).join(' ');
      return /\d+:\d\d/.test(text) || /(AM|PM)/.test(text);
    });
    assert.equal(await visibleTimes(), false, 'no times anywhere while off');
    assert.equal(await page.getAttribute('#times', 'aria-pressed'), 'false');
    await toggle(page, '#times');
    assert.deepEqual(await rowsText(page, '.sv'), ['3:30 PM', '4:00 PM', '5:30 PM']);
    assert.deepEqual(await rowsText(page, '.ev'), ['4:00 PM', '5:30 PM', '8:00 PM']);
    await toggle(page, '#times');
    assert.equal(await visibleTimes(), false);
    await toggle(page, '#times');
    assert.deepEqual(await rowsText(page, '.sv'), ['3:30 PM', '4:00 PM', '5:30 PM'], 'entered start survives off and on');
  });
});

test('chained: end past midnight is plain clock time', async () => {
  await withPage({ initial: doc([R('a', 'a', 180, { start: H(22, 15) }), R('b', 'b', 60)], { times: true }) }, async (page) => {
    assert.deepEqual(await rowsText(page, '.ev'), ['1:15 AM', '2:15 AM']);
    assert.deepEqual(await rowsText(page, '.sv'), ['10:15 PM', '1:15 AM']);
  });
});

test('chained, no first start: every start and end is blank; first start fills the rest', async () => {
  await withPage({ initial: doc([R('a', 'a', 30), R('b', 'b', 60)], { times: true }) }, async (page) => {
    assert.deepEqual(await rowsText(page, '.ev'), ['', '']);
    assert.deepEqual(await rowsText(page, '.sv'), ['', '']);
    assert.equal(await page.getAttribute('.row:nth-child(1) .sg', 'placeholder'), '--:-- --');
    await page.click('.row:nth-child(1) .sc');
    await page.keyboard.type('9');
    await page.keyboard.press('Tab');     // Tab moves hour -> minutes
    await page.keyboard.type('15');
    await page.keyboard.press('Enter');
    assert.deepEqual(await rowsText(page, '.sv'), ['9:15 AM', '9:45 AM']);
    assert.deepEqual(await rowsText(page, '.ev'), ['9:45 AM', '10:45 AM']);
    await settle(page);
    assert.equal((await saved(page)).rows[0].start, H(9, 15));
  });
});

test('start editor: AM/PM toggle, 24-hour entry, Esc cancels, clearing removes the start', async () => {
  await withPage({ initial: doc([R('a', 'a', 30, { start: H(9) })], { times: true }) }, async (page) => {
    const sv = () => rowsText(page, '.sv');
    await page.click('.row .sc');
    assert.equal(await page.inputValue('.row .sh'), '9');
    assert.equal(await page.inputValue('.row .sn'), '00');
    assert.equal(await page.textContent('.row .sa'), 'AM');
    await page.click('.row .sa');
    assert.equal(await page.textContent('.row .sa'), 'PM');
    await page.keyboard.press('Escape');
    assert.deepEqual(await sv(), ['9:00 AM']);
    await page.click('.row .sc');
    await page.keyboard.type('4:05');      // colon jumps to minutes
    await page.keyboard.press('p');
    await page.keyboard.press('Enter');
    assert.deepEqual(await sv(), ['4:05 PM']);
    await page.click('.row .sc');
    await page.keyboard.type('18');        // 24-hour; two digits move on to minutes
    await page.keyboard.type('30');
    await page.keyboard.press('Enter');
    assert.deepEqual(await sv(), ['6:30 PM']);
    await page.click('.row .sc');
    await page.fill('.row .sh', '');
    await page.fill('.row .sn', '');
    await page.keyboard.press('Enter');
    assert.deepEqual(await sv(), ['']);
    assert.deepEqual(await rowsText(page, '.ev'), ['']);
  });
});

test('start editor: arrows move between hour and minute only at the edges', async () => {
  await withPage({ initial: doc([R('a', 'a', 30, { start: H(9) })], { times: true }) }, async (page) => {
    const cls = () => page.evaluate(() => document.activeElement.className);
    await page.click('.row .sc');
    assert.equal(await cls(), 'sh');
    await page.keyboard.press('ArrowRight'); // "9" is all selected: the caret is at the end
    assert.equal(await cls(), 'sn');
    await page.keyboard.press('ArrowRight'); // nowhere further right
    assert.equal(await cls(), 'sn');
    await page.keyboard.press('End');
    await page.keyboard.press('ArrowLeft'); // "00", caret at the end: two lefts reach the start, the field stays
    await page.keyboard.press('ArrowLeft');
    assert.equal(await cls(), 'sn');
    await page.keyboard.press('ArrowLeft'); // at the start: back to the hour
    assert.equal(await cls(), 'sh');
    await page.keyboard.press('Enter');
    assert.deepEqual(await rowsText(page, '.sv'), ['9:00 AM'], 'nothing changed');
  });
});

const editLowerStart = async (page, n, text, ap) => {
  await page.click(`.row:nth-child(${n}) .sc`);
  await page.keyboard.type(text);
  if (ap) await page.keyboard.press(ap);
  await page.keyboard.press('Enter');
};

test('chained: editing a following row start opens a popup with two choices and a cancel', async () => {
  const rows = [R('a', 'a', 30, { start: H(9) }), R('b', 'b', 60), R('c', 'c', 30)];
  await withPage({ initial: doc(rows, { times: true }) }, async (page) => {
    const popVisible = () => page.locator('.row:nth-child(2) .pop').isVisible();
    assert.equal(await page.locator('#chain').getAttribute('aria-pressed'), 'true');
    await editLowerStart(page, 2, '2:00', 'p');
    assert.equal(await popVisible(), true);
    assert.deepEqual(await page.$$eval('.row:nth-child(2) .pop button', (b) => b.map((x) => x.dataset.tip)), ['Cut and continue', 'Disable chaining', 'Cancel']);
    assert.equal(await page.evaluate(() => document.activeElement.className), 'pc', 'the choice that keeps chaining is focused first');
    assert.equal(await page.getAttribute('.row:nth-child(2) .pop', 'role'), 'alertdialog');
    // cancel
    await page.click('.row:nth-child(2) .px');
    assert.equal(await popVisible(), false);
    assert.deepEqual(await rowsText(page, '.sv'), ['9:00 AM', '9:30 AM', '10:30 AM']);
    assert.equal(await page.locator('#chain').getAttribute('aria-pressed'), 'true');
  });
});

test('popup choice 1, cut and continue: the new start cuts the chain, chaining stays on, the rest follow', async () => {
  const rows = [R('a', 'a', 30, { start: H(9) }), R('b', 'b', 60), R('c', 'c', 30), R('d', 'd', 30)];
  await withPage({ initial: doc(rows, { times: true }) }, async (page) => {
    await editLowerStart(page, 2, '2:00', 'p');
    await page.click('.row:nth-child(2) .pc');
    assert.equal(await page.locator('.pop:visible').count(), 0);
    assert.equal(await page.locator('#chain').getAttribute('aria-pressed'), 'true', 'chaining stays on');
    assert.deepEqual(await rowsText(page, '.sv'), ['9:00 AM', '2:00 PM', '3:00 PM', '3:30 PM']);
    assert.deepEqual(await rowsText(page, '.ev'), ['9:30 AM', '3:00 PM', '3:30 PM', '4:00 PM']);
    await settle(page);
    const s = await saved(page);
    assert.equal(s.chain, true);
    assert.deepEqual(s.rows.map((r) => r.start), [H(9), H(14), null, null]);
  });
});

test('popup choice 2, disable chaining: chaining turns off and only entered starts remain', async () => {
  const rows = [R('a', 'a', 30, { start: H(9) }), R('b', 'b', 60), R('c', 'c', 30)];
  await withPage({ initial: doc(rows, { times: true }) }, async (page) => {
    await editLowerStart(page, 2, '2:00', 'p');
    await page.click('.row:nth-child(2) .pd');
    assert.equal(await page.locator('.pop:visible').count(), 0);
    assert.equal(await page.locator('#chain').getAttribute('aria-pressed'), 'false');
    assert.deepEqual(await rowsText(page, '.sv'), ['9:00 AM', '2:00 PM', '']);
    assert.deepEqual(await rowsText(page, '.ev'), ['9:30 AM', '3:00 PM', '']);
    await settle(page);
    const s = await saved(page);
    assert.equal(s.chain, false);
    assert.deepEqual(s.rows.map((r) => r.start), [H(9), H(14), null]);
  });
});

test('popup by keyboard: Enter picks the focused choice, Tab reaches the others, Esc cancels', async () => {
  const rows = [R('a', 'a', 30, { start: H(9) }), R('b', 'b', 60), R('c', 'c', 30)];
  await withPage({ initial: doc(rows, { times: true }) }, async (page) => {
    await editLowerStart(page, 2, '2:00', 'p');
    await page.waitForTimeout(30);
    await page.keyboard.press('Enter'); // the focused choice is cut and continue
    assert.equal(await page.locator('#chain').getAttribute('aria-pressed'), 'true');
    assert.deepEqual(await rowsText(page, '.sv'), ['9:00 AM', '2:00 PM', '3:00 PM']);
    await editLowerStart(page, 3, '5:00', 'p');
    await page.waitForTimeout(30);
    await page.keyboard.press('Tab');
    assert.equal(await page.evaluate(() => document.activeElement.className), 'pd');
    await page.keyboard.press('Enter');
    assert.equal(await page.locator('#chain').getAttribute('aria-pressed'), 'false');
    assert.deepEqual(await rowsText(page, '.sv'), ['9:00 AM', '2:00 PM', '5:00 PM']);
  });
});

test('popup with an emptied start: cutting is unavailable, disabling chaining is not', async () => {
  const rows = [R('a', 'a', 30, { start: H(9) }), R('b', 'b', 60), R('c', 'c', 30)];
  await withPage({ initial: doc(rows, { times: true }) }, async (page) => {
    await page.click('.row:nth-child(2) .sc');
    await page.fill('.row:nth-child(2) .sh', '');
    await page.fill('.row:nth-child(2) .sn', '');
    await page.keyboard.press('Enter');
    assert.equal(await page.locator('.row:nth-child(2) .pop').isVisible(), true);
    assert.equal(await page.$eval('.row:nth-child(2) .pc', (b) => b.disabled), true);
    assert.equal(await page.$eval('.row:nth-child(2) .pd', (b) => b.disabled), false);
    assert.equal(await page.evaluate(() => document.activeElement.className), 'pd' );
    await page.click('.row:nth-child(2) .px');
    assert.deepEqual(await rowsText(page, '.sv'), ['9:00 AM', '9:30 AM', '10:30 AM']);
  });
});

test('popup also resolves on Esc and on a click elsewhere (both cancel)', async () => {
  const rows = [R('a', 'a', 30, { start: H(9) }), R('b', 'b', 60)];
  await withPage({ initial: doc(rows, { times: true }) }, async (page) => {
    for (const how of ['esc', 'outside']) {
      await page.click('.row:nth-child(2) .sc');
      await page.keyboard.type('5:00');
      await page.keyboard.press('Enter');
      assert.equal(await page.locator('.row:nth-child(2) .pop').isVisible(), true, how);
      if (how === 'esc') await page.keyboard.press('Escape'); else await page.mouse.click(600, 500);
      assert.equal(await page.locator('.row:nth-child(2) .pop').isVisible(), false, how);
      assert.equal(await page.locator('#chain').getAttribute('aria-pressed'), 'true');
      assert.deepEqual(await rowsText(page, '.sv'), ['9:00 AM', '9:30 AM']);
    }
  });
});

test('unchained: every row has its own start, blank start means blank end, own starts only', async () => {
  const rows = [R('a', 'a', 30, { start: H(9) }), R('b', 'b', 60), R('c', 'c', 45, { start: H(14) })];
  await withPage({ initial: doc(rows, { times: true, chain: false }) }, async (page) => {
    assert.deepEqual(await rowsText(page, '.sv'), ['9:00 AM', '', '2:00 PM']);
    assert.deepEqual(await rowsText(page, '.ev'), ['9:30 AM', '', '2:45 PM']);
    assert.equal(await page.getAttribute('.row:nth-child(2) .sg', 'placeholder'), '--:-- --');
    await page.click('.row:nth-child(2) .sc'); // no popup when unchained
    await page.keyboard.type('11');
    await page.keyboard.type('30');
    await page.keyboard.press('Enter');
    assert.equal(await page.locator('.pop:visible').count(), 0);
    assert.deepEqual(await rowsText(page, '.ev'), ['9:30 AM', '12:30 PM', '2:45 PM']);
  });
});

test('turning chaining on discards lower starts and recomputes from the first row', async () => {
  const rows = [R('a', 'a', 30, { start: H(9) }), R('b', 'b', 60, { start: H(13) }), R('c', 'c', 45, { start: H(14) })];
  await withPage({ initial: doc(rows, { times: true, chain: false }) }, async (page) => {
    await toggle(page, '#chain');
    assert.deepEqual(await rowsText(page, '.sv'), ['9:00 AM', '9:30 AM', '10:30 AM']);
    await toggle(page, '#chain'); // off again: the discarded starts do not come back
    assert.deepEqual(await rowsText(page, '.sv'), ['9:00 AM', '', '']);
    await settle(page);
    assert.deepEqual((await saved(page)).rows.map((r) => r.start), [H(9), null, null]);
  });
});

test('duration edit and reorder recalculate chained times', async () => {
  const rows = [R('a', 'a', 30, { start: H(9) }), R('b', 'b', 60), R('c', 'c', 45)];
  await withPage({ initial: doc(rows, { times: true }) }, async (page) => {
    await page.click('.row:nth-child(1) .dv');
    await page.fill('.row:nth-child(1) .dh', '1');
    await page.fill('.row:nth-child(1) .dm', '30');
    await page.keyboard.press('Enter');
    assert.deepEqual(await rowsText(page, '.sv'), ['9:00 AM', '10:30 AM', '11:30 AM']);
    const b = await page.locator('.row:nth-child(3)').boundingBox();
    const a = await page.locator('.row:nth-child(1)').boundingBox();
    await page.mouse.move(b.x + 300, b.y + b.height / 2);
    await page.mouse.down();
    await page.mouse.move(b.x + 300, b.y - 12, { steps: 6 });
    await page.mouse.move(a.x + 300, a.y + 4, { steps: 10 });
    await page.mouse.up();
    await page.waitForTimeout(250);
    assert.deepEqual(await names(page), ['c', 'a', 'b']);
    assert.deepEqual(await rowsText(page, '.sv'), ['9:00 AM', '9:45 AM', '11:15 AM'], 'start stays with the first slot');
    assert.deepEqual(await rowsText(page, '.ev'), ['9:45 AM', '11:15 AM', '12:15 PM']);
  });
});

test('drag reorders any row, from the name area too, without editing or toggling anything', async () => {
  await withPage({ initial: doc([R('a', 'One', 30), R('b', 'Two', 30), R('c', 'Three', 30), R('d', 'Four', 30)]) }, async (page) => {
    const box = (n) => page.locator(`.row:nth-child(${n})`).boundingBox();
    const first = await box(1), third = await box(3);
    await page.mouse.move(first.x + 200, first.y + first.height / 2);
    await page.mouse.down();
    await page.mouse.move(first.x + 200, first.y + 20, { steps: 4 });
    await page.mouse.move(first.x + 200, third.y + third.height / 2, { steps: 10 });
    assert.equal(await page.locator('.row.drag').count(), 1, 'dragging state');
    await page.mouse.up();
    await page.waitForTimeout(250);
    assert.deepEqual(await names(page), ['Two', 'Three', 'One', 'Four']);
    assert.equal(await page.evaluate(() => document.activeElement === document.body || !document.activeElement.matches('input')), true, 'drag did not start an edit');
    assert.deepEqual(await page.$$eval('.row', (r) => r.map((e) => e.className.includes('s0'))), [true, true, true, true]);
    await settle(page);
    assert.deepEqual((await saved(page)).rows.map((r) => r.name), ['Two', 'Three', 'One', 'Four']);
    // dragging from the status icon moves the row and does not cycle it
    const f = await box(1), l = await box(4);
    const st = await page.locator('.row:nth-child(1) .st').boundingBox();
    await page.mouse.move(st.x + 10, st.y + 10);
    await page.mouse.down();
    await page.mouse.move(st.x + 10, st.y + 30, { steps: 4 });
    await page.mouse.move(st.x + 10, l.y + l.height / 2, { steps: 10 });
    await page.mouse.up();
    await page.waitForTimeout(250);
    assert.deepEqual(await names(page), ['Three', 'One', 'Four', 'Two']);
    assert.equal(await page.getAttribute('.row:nth-child(4) .st', 'data-tip'), 'Not started');
    assert.ok(f);
  });
});

test('a plain click on a row is not a drag', async () => {
  await withPage({ initial: doc([R('a', 'One', 30), R('b', 'Two', 30)]) }, async (page) => {
    await page.click('.row:nth-child(1) .nm');
    assert.equal(await page.evaluate(() => document.activeElement.className), 'nmi');
    assert.deepEqual(await names(page), ['One', 'Two']);
  });
});

test('clear: first click arms, second click clears for everyone; arming expires on outside click and Esc', async () => {
  await withPage({ initial: doc([R('a', 'One', 30), R('b', 'Two', 30, { status: 2 })]) }, async (page) => {
    assert.equal(await page.getAttribute('#clear', 'data-tip'), 'Clear all');
    await page.click('#clear');
    assert.equal(await page.locator('#clear.armed').count(), 1);
    assert.equal(await page.locator('.row').count(), 2, 'first click only arms');
    await page.mouse.click(600, 500);
    assert.equal(await page.locator('#clear.armed').count(), 0, 'outside click disarms');
    await page.click('#clear');
    await page.keyboard.press('Escape');
    assert.equal(await page.locator('#clear.armed').count(), 0, 'Esc disarms');
    await page.click('#clear');
    await page.click('#clear');
    assert.equal(await page.locator('.row').count(), 0);
    assert.equal(await pct(page), '0%');
    await settle(page);
    assert.deepEqual((await saved(page)).rows, []);
    // the trash sits in the bottom-right corner
    const b = await page.locator('#clear').boundingBox(), vp = page.viewportSize();
    assert.ok(vp.width - (b.x + b.width) < 24 && vp.height - (b.y + b.height) < 24);
  });
});

const HEAD = 'Saved,Assignment,Subject,Due,Type,Minutes,Start,End,ID\n';
const saves = (page) => page.evaluate(() => Object.keys(window.__db.store).filter((k) => k.startsWith('saves/')).sort().map((k) => window.__db.store[k]));
const fileText = (page, n) => page.evaluate((k) => window.__db.downloads[k].data.text(), n); // text() drops a leading byte order mark
const fileBom = (page, n) => page.evaluate(async (k) => Array.from(new Uint8Array(await window.__db.downloads[k].data.slice(0, 3).arrayBuffer())), n);
const saveTip = (page) => page.evaluate(() => { const t = document.querySelector('#tip'); return t.classList.contains('show') ? t.textContent : null; });
const saveLook = (page) => page.$eval('#save', (b) => [b.classList.contains('ok'), b.classList.contains('bad')]);
const clickSave = async (page, modifiers) => { await page.click('#save', { modifiers, force: true }); await page.waitForTimeout(200); }; // force: Playwright will not click an aria-disabled button
const shiftSave = (page) => clickSave(page, ['Shift']);
const downloads = (page) => page.evaluate(() => window.__db.downloads.length);
const asking = (page) => page.locator('#again').isVisible();
const highlighted = (page) => page.$$eval('.row.again .nmi', (els) => els.map((e) => e.value));
const pastSave = (k, at, rows) => ({ [`saves/${k}`]: { v: 1, k, at, rows } });
const srow = (id, name, o = {}) => ({ id, name, subject: '', type: '', due: null, status: 2, mins: 30, start: null, end: null, ...o });
const saveRows = [D('a', 'Read ch. 4', 45, { start: H(15, 30), subject: 'Biology', due: '2026-10-09', type: 'Homework' }), D('b', 'Essay, "final"', 90)];
const KEY = /^\d{15}-[a-z0-9]+$/;

test('save: an icon-only button sits left of the trash, greyed until a row is finished', async () => {
  await withPage({}, async (page) => {
    assert.equal(await page.getAttribute('#save', 'data-tip'), 'Save');
    assert.equal(await page.getAttribute('#save', 'aria-label'), 'Save');
    assert.equal(await page.textContent('#save'), '', 'an icon, no words');
    assert.equal(await page.locator('#save svg').count(), 1);
    const s = await page.locator('#save').boundingBox(), c = await page.locator('#clear').boundingBox();
    assert.ok(s.x + s.width < c.x && c.x - (s.x + s.width) < 16, 'right beside the trash');
    assert.ok(Math.abs(s.y - c.y) < 1 && s.width === c.width && s.height === c.height, 'same row, same size');
    const off = () => page.$eval('#save', (b) => [b.classList.contains('off'), b.getAttribute('aria-disabled'), getComputedStyle(b).opacity]);
    assert.deepEqual(await off(), [true, 'true', '0.35'], 'nothing to save');
    await clickSave(page);
    assert.deepEqual(await saves(page), [], 'a click on the greyed button does nothing');
    assert.equal(await saveTip(page), null);
    await page.click('#add');
    assert.equal((await off())[0], true, 'an unfinished row is not a save');
    await page.keyboard.type('Essay');
    await page.keyboard.press('Enter');
    await page.keyboard.type('1');
    await page.keyboard.press('Enter');
    assert.equal((await off())[0], true, 'finished but not done: still nothing to save');
    await page.click('.row .st');
    await page.click('.row .st'); // done
    await page.keyboard.press('Escape'); // the all-done popup
    assert.deepEqual(await off(), [false, 'false', '1']);
  });
});

test('save: adds the finished rows to the database as one save, downloads nothing, and leaves the list alone', async () => {
  await withPage({ initial: doc(saveRows), now: [22, 15] }, async (page) => {
    await page.click('#add'); // an unfinished row is left out
    await page.keyboard.press('Escape');
    await clickSave(page);
    const [one, ...more] = await saves(page);
    assert.equal(more.length, 0, 'one save');
    assert.match(one.k, KEY);
    assert.equal(await page.evaluate((k) => !!window.__db.store['saves/' + k], one.k), true, 'stored under its own key');
    assert.deepEqual(one, {
      v: 1, k: one.k, at: '2026-10-05 22:15:20',
      rows: [
        { id: 'a', name: 'Read ch. 4', subject: 'Biology', type: 'Homework', due: '2026-10-09', status: 2, mins: 45, start: H(15, 30), end: H(16, 15) },
        { id: 'b', name: 'Essay, "final"', subject: '', type: '', due: null, status: 2, mins: 90, start: H(16, 15), end: H(17, 45) },
      ],
    });
    assert.equal(Number(one.k.slice(0, 15)), new Date(2026, 9, 5, 22, 15, 20).getTime(), 'the key starts with the time');
    assert.equal(await downloads(page), 0, 'no file');
    assert.equal(await asking(page), false, 'nothing to ask the first time');
    assert.equal(await saveTip(page), 'Saved');
    assert.deepEqual(await saveLook(page), [true, false]);
    await page.waitForTimeout(2400);
    assert.equal(await page.getAttribute('#save', 'data-tip'), 'Save', 'the icon goes back after a moment');
    assert.equal(await saveTip(page), null);
    await settle(page);
    assert.deepEqual((await saved(page)).rows.map((r) => r.id), ['a', 'b'], 'the list is untouched by saving');
  });
});

const seen = { ...doc([...saveRows, D('c', 'Lab notes', 20)]), ...pastSave('001791000000000-old', '2026-10-04 21:00:00', [srow('a', 'Read ch. 4'), srow('b', 'Essay')]) };

test('save: assignments saved before are highlighted and the popup asks; the check saves them again', async () => {
  await withPage({ initial: seen, now: [22, 0] }, async (page) => {
    await clickSave(page);
    assert.equal(await asking(page), true);
    assert.equal(await page.textContent('#againQ'), 'Would you like to save these again?');
    assert.deepEqual(await highlighted(page), ['Read ch. 4', 'Essay, "final"'], 'only the repeats light up');
    assert.equal(await page.evaluate(() => document.activeElement.id), 'againYes', 'focus starts on the check');
    assert.equal(await page.getAttribute('#againYes', 'data-tip'), 'Save them again');
    assert.equal(await page.getAttribute('#againNo', 'data-tip'), 'Skip them');
    assert.equal((await saves(page)).length, 1, 'nothing is written while it asks');
    const p = await page.locator('#again').boundingBox(), s = await page.locator('#save').boundingBox();
    assert.ok(p.y + p.height <= s.y && p.x < s.x + s.width && p.x + p.width > s.x, 'just above the save button');
    await page.keyboard.press('Tab');
    assert.equal(await page.evaluate(() => document.activeElement.id), 'againNo');
    await page.keyboard.press('Tab');
    assert.equal(await page.evaluate(() => document.activeElement.id), 'againYes', 'Tab cycles between the two');
    await page.click('#againYes');
    await page.waitForTimeout(200);
    assert.equal(await asking(page), false);
    assert.deepEqual(await highlighted(page), [], 'the highlight goes with the popup');
    const all = await saves(page);
    assert.equal(all.length, 2);
    assert.deepEqual(all[1].rows.map((r) => r.id), ['a', 'b', 'c'], 'every row, repeats included');
    assert.equal(await saveTip(page), 'Saved');
  });
});

test('save: the x saves only the new assignments, and with nothing new it says so and writes nothing', async () => {
  await withPage({ initial: seen, now: [22, 0] }, async (page) => {
    await clickSave(page);
    await page.click('#againNo');
    await page.waitForTimeout(200);
    let all = await saves(page);
    assert.equal(all.length, 2);
    assert.deepEqual(all[1].rows, [{ id: 'c', name: 'Lab notes', subject: '', type: '', due: null, status: 2, mins: 20, start: H(17, 45), end: H(18, 5) }],
      'the new row keeps the times worked out with the whole list');
    assert.equal(await saveTip(page), 'Saved');
    await page.waitForTimeout(2400);
    await clickSave(page);
    assert.deepEqual(await highlighted(page), ['Read ch. 4', 'Essay, "final"', 'Lab notes'], 'now every row is a repeat');
    await page.click('#againNo');
    await page.waitForTimeout(200);
    assert.equal(await saveTip(page), 'Nothing new to save');
    assert.deepEqual(await saveLook(page), [false, false], 'not an error');
    all = await saves(page);
    assert.equal(all.length, 2, 'nothing written');
  });
});

test('save: Esc, a click elsewhere, or a second click on save cancels the whole save', async () => {
  await withPage({ initial: seen }, async (page) => {
    await clickSave(page);
    assert.equal(await asking(page), true);
    await page.keyboard.press('Escape');
    assert.equal(await asking(page), false);
    assert.deepEqual(await highlighted(page), []);
    assert.equal(await page.evaluate(() => document.activeElement.id), 'save', 'focus goes back to the save button');
    await clickSave(page);
    assert.equal(await asking(page), true);
    await page.click('#bar');
    assert.equal(await asking(page), false);
    assert.deepEqual(await highlighted(page), []);
    await clickSave(page);
    assert.equal(await asking(page), true);
    await clickSave(page);
    assert.equal(await asking(page), false, 'the second click closes it and does not ask again');
    assert.deepEqual(await highlighted(page), []);
    assert.equal((await saves(page)).length, 1, 'nothing written');
    assert.equal(await saveTip(page), null);
  });
});

const history = {
  ...pastSave('001791100000000-b', '2026-10-05 21:30:00', [srow('a', 'Read ch. 4', { subject: 'Biology', type: 'Homework', mins: 50, start: H(15, 30), end: H(16, 20) })]),
  ...pastSave('001791000000000-a', '2026-10-04 22:15:03', [
    srow('a', 'Read ch. 4', { subject: 'Biology', type: 'Homework', due: '2026-10-09', mins: 45, start: H(15, 30), end: H(16, 15) }),
    srow('b', 'Essay, "final"', { mins: 90 }),
    srow('p', 'Saved before only done rows were kept', { status: 1, mins: 10 }),
    srow('n', 'Same, not started', { status: 0, mins: 10 }),
  ]),
};
const HISTORY_CSV = HEAD
  + '2026-10-04 22:15:03,Read ch. 4,Biology,2026-10-09,Homework,45,3:30 PM,4:15 PM,a\n'
  + '2026-10-04 22:15:03,"Essay, ""final""",,,,90,,,b\n'
  + '2026-10-05 21:30:00,Read ch. 4,Biology,,Homework,50,3:30 PM,4:20 PM,a\n';
const HISTORY_STATS = '2 days, 2 assignments, and 1 assignment type'; // days 10-04 and 10-05; a (twice) and b; Homework
const popupText = (page) => page.$eval('#dlDone', (e) => (e.hidden ? null : e.textContent.replace(/\s+/g, ' ').trim()));

test('save: Shift-click downloads every save as one file, oldest first, and saves nothing', async () => {
  await withPage({ initial: { ...doc([D('x', 'Tonight', 30)]), ...history }, now: [23, 0] }, async (page) => {
    await page.focus('#save'); // a Shift-click does not move the focus, so this is where it goes back to
    await shiftSave(page);
    assert.equal(await downloads(page), 1);
    assert.equal(await page.evaluate(() => window.__db.downloads[0].filename), 'assignment-saves-2026-10-05.csv');
    assert.equal(await fileText(page, 0), HISTORY_CSV);
    assert.deepEqual(await fileBom(page, 0), [0xEF, 0xBB, 0xBF], 'with a UTF-8 byte order mark, so Excel reads accents');
    assert.equal(await page.evaluate(() => window.__db.downloads[0].data.type), 'text/csv;charset=utf-8');
    assert.equal((await saves(page)).length, 2, 'nothing saved');
    assert.equal(await asking(page), false);
    assert.equal(await page.getAttribute('#save', 'data-tip'), 'Downloaded'); // the popup hides the tooltip, the button still says it
    assert.deepEqual(await saveLook(page), [true, false]);
    assert.equal(await page.evaluate(() => window.getSelection().toString()), '', 'Shift-click selects no text');
    assert.equal(await popupText(page), 'Downloaded ' + HISTORY_STATS, 'the popup says what the file holds');
    assert.equal(await page.evaluate(() => document.activeElement.id), 'dlClose', 'focus starts on the close button');
    await page.keyboard.press('Tab');
    assert.equal(await page.evaluate(() => document.activeElement.id), 'dlClose', 'Tab stays on it');
    await page.keyboard.press('Escape');
    assert.equal(await popupText(page), null, 'Esc closes it');
    assert.equal(await page.evaluate(() => document.activeElement.id), 'save', 'focus goes back');
  });
});

test('save: Shift-click works with an empty list, while the button is greyed', async () => {
  await withPage({ initial: { ...doc([]), ...history } }, async (page) => {
    assert.equal(await page.$eval('#save', (b) => b.classList.contains('off')), true);
    await shiftSave(page);
    assert.equal(await downloads(page), 1);
    assert.equal(await fileText(page, 0), HISTORY_CSV);
    assert.equal(await popupText(page), 'Downloaded ' + HISTORY_STATS);
    await page.click('#dlClose');
    assert.equal(await popupText(page), null, 'the close button closes it');
  });
});

test('save: the downloaded popup closes with a click outside it, and shows nothing when nothing was downloaded', async () => {
  await withPage({ initial: { ...doc([]), ...history } }, async (page) => {
    await shiftSave(page);
    assert.equal(await popupText(page), 'Downloaded ' + HISTORY_STATS);
    await page.mouse.click(5, 5);
    assert.equal(await popupText(page), null);
  });
  await withPage({ initial: doc([]) }, async (page) => {
    await shiftSave(page);
    assert.equal(await downloads(page), 0);
    assert.equal(await popupText(page), null, 'nothing saved yet');
  });
  await withPage({ initial: { ...doc([]), ...history } }, async (page) => {
    await page.evaluate(() => { window.__db.noDownloads = true; });
    await shiftSave(page);
    assert.equal(await saveTip(page), 'Could not download');
    assert.equal(await popupText(page), null, 'a failed download');
  });
});

test('save: only done rows are saved; one in progress or not started is left out', async () => {
  await withPage({ initial: doc([D('a', 'Done one', 30), R('p', 'Going', 20, { status: 1 }), R('n', 'Waiting', 10)]) }, async (page) => {
    await clickSave(page);
    const [one] = await saves(page);
    assert.deepEqual(one.rows.map((r) => r.id), ['a']);
  });
  await withPage({ initial: doc([R('p', 'Going', 20, { status: 1 }), R('n', 'Waiting', 10)]) }, async (page) => {
    assert.equal(await page.$eval('#save', (b) => b.classList.contains('off')), true, 'greyed until a row is done');
    await clickSave(page);
    assert.deepEqual(await saves(page), []);
  });
});

test('save: Shift-click with nothing saved says so; a history that cannot be read, or no downloads, says it could not download', async () => {
  await withPage({ initial: doc([D('a', 'One', 30)]) }, async (page) => {
    await shiftSave(page);
    assert.equal(await saveTip(page), 'Nothing saved yet');
    assert.deepEqual(await saveLook(page), [false, false]);
    assert.equal(await downloads(page), 0);
    await page.waitForTimeout(2400);
    await page.evaluate(() => { window.__db.failQuery = 'failed'; });
    await shiftSave(page);
    assert.equal(await saveTip(page), 'Could not download');
    assert.deepEqual(await saveLook(page), [false, true]);
    await page.waitForTimeout(2400);
    await page.evaluate(() => { window.__db.failQuery = null; window.__db.noDownloads = true; });
    await clickSave(page); // a plain click saves, so there is something to download
    await page.waitForTimeout(2400);
    await shiftSave(page);
    assert.equal(await saveTip(page), 'Could not download');
    assert.equal((await saves(page)).length, 1);
  });
});

test('save: a declined download shows nothing and the button works again', async () => {
  await withPage({ initial: { ...doc([D('a', 'One', 30)]), ...history } }, async (page) => {
    await page.evaluate(() => { window.__db.downloadFail = 'declined'; });
    await shiftSave(page);
    assert.equal(await saveTip(page), null);
    assert.equal(await page.getAttribute('#save', 'data-tip'), 'Save');
    await page.evaluate(() => { window.__db.downloadFail = null; });
    await shiftSave(page);
    assert.equal(await downloads(page), 1);
  });
});

// While Shift is held outside a text box the save icon is a download arrow ('M12 15V3' is in its path), and the button is never greyed.
const dlLook = (page) => page.$eval('#save', (b) => ({
  arrow: b.innerHTML.includes('M12 15V3'), check: b.innerHTML.includes('M8 12.5l3 3 5-6'),
  tip: b.dataset.tip, label: b.getAttribute('aria-label'),
  grey: [b.classList.contains('off'), b.getAttribute('aria-disabled'), getComputedStyle(b).opacity],
}));
const SAVE_LOOK = { arrow: false, check: false, tip: 'Save', label: 'Save' };
const DL_LOOK = { arrow: true, check: false, tip: 'Download saves', label: 'Download saves' };
const dlIcon = async (page) => { const { grey, ...rest } = await dlLook(page); return rest; };

test('save: holding Shift turns the icon into a download arrow, letting go turns it back', async () => {
  await withPage({ initial: doc([D('a', 'One', 30)]) }, async (page) => {
    const floppy = await page.$eval('#save', (b) => b.innerHTML);
    assert.deepEqual(await dlIcon(page), SAVE_LOOK);
    await page.keyboard.down('Shift');
    assert.deepEqual(await dlIcon(page), DL_LOOK);
    await page.keyboard.up('Shift');
    assert.deepEqual(await dlIcon(page), SAVE_LOOK);
    assert.equal(await page.$eval('#save', (b) => b.innerHTML), floppy, 'the same floppy disk comes back');
    assert.equal(await downloads(page), 0, 'only the icon changed');
  });
});

test('save: the download arrow is not greyed with an empty list, the floppy disk is', async () => {
  await withPage({}, async (page) => {
    assert.deepEqual((await dlLook(page)).grey, [true, 'true', '0.35']);
    await page.keyboard.down('Shift');
    assert.deepEqual((await dlLook(page)).grey, [true, 'false', '1'], 'Shift-click works with an empty list, so it does not look disabled');
    await page.keyboard.up('Shift');
    assert.deepEqual((await dlLook(page)).grey, [true, 'true', '0.35']);
  });
});

test('save: Shift in a text box leaves the icon alone, unless the pointer is on the button', async () => {
  await withPage({ initial: doc([D('a', 'One', 30)]) }, async (page) => {
    await page.click('.row .nm');
    await page.keyboard.down('Shift');
    await page.keyboard.press('x'); // a capital
    assert.deepEqual(await dlIcon(page), SAVE_LOOK, 'typing capitals');
    await page.hover('#save');
    assert.deepEqual(await dlIcon(page), DL_LOOK, 'Shift with the pointer on the button: a click would download');
    await page.mouse.move(2, 2);
    assert.deepEqual(await dlIcon(page), SAVE_LOOK, 'pointer gone, still typing');
    await page.keyboard.up('Shift');
    await page.keyboard.press('Escape');
    await page.keyboard.down('Shift');
    assert.equal(await page.evaluate(() => /^(INPUT|TEXTAREA)$/.test(document.activeElement.tagName)), false);
    assert.deepEqual(await dlIcon(page), DL_LOOK, 'not typing any more');
    await page.keyboard.up('Shift');
    assert.deepEqual(await dlIcon(page), SAVE_LOOK);
  });
});

test('save: Shift held while the focus leaves a text box turns the icon into the arrow', async () => {
  await withPage({ initial: doc([D('a', 'One', 30)]) }, async (page) => {
    await page.click('.row .nm');
    await page.keyboard.down('Shift');
    assert.deepEqual(await dlIcon(page), SAVE_LOOK);
    await page.keyboard.press('Tab'); // Shift+Tab, backwards out of the name
    assert.equal(await page.evaluate(() => /^(INPUT|TEXTAREA)$/.test(document.activeElement.tagName)), false);
    assert.deepEqual(await dlIcon(page), DL_LOOK);
    await page.keyboard.up('Shift');
    assert.deepEqual(await dlIcon(page), SAVE_LOOK);
  });
});

test('save: losing the window while Shift is held brings the floppy disk back', async () => {
  await withPage({ initial: doc([D('a', 'One', 30)]) }, async (page) => {
    await page.keyboard.down('Shift');
    assert.deepEqual(await dlIcon(page), DL_LOOK);
    await page.evaluate(() => window.dispatchEvent(new Event('blur'))); // Shift is let go over another window: no keyup arrives
    assert.deepEqual(await dlIcon(page), SAVE_LOOK);
    await page.keyboard.up('Shift');
  });
});

test('save: a result is never replaced by the arrow, and the icon then follows the Shift key', async () => {
  await withPage({ initial: { ...doc([D('x', 'Tonight', 30)]), ...history }, now: [23, 0] }, async (page) => {
    await shiftSave(page);
    assert.deepEqual(await dlIcon(page), { arrow: false, check: true, tip: 'Downloaded', label: 'Downloaded' });
    await page.keyboard.down('Shift');
    assert.equal((await dlLook(page)).tip, 'Downloaded', 'Shift while the result shows');
    assert.equal((await dlLook(page)).arrow, false);
    await page.waitForTimeout(2400);
    assert.deepEqual(await dlIcon(page), DL_LOOK, 'Shift is still down when the result goes');
    await page.keyboard.up('Shift');
    assert.deepEqual(await dlIcon(page), SAVE_LOOK);
  });
});

test('save: a history that cannot be read writes nothing, a failed write says so, and the button works again', async () => {
  await withPage({ initial: doc([D('a', 'One', 30)]) }, async (page) => {
    await page.evaluate(() => { window.__db.failQuery = 'failed'; });
    await clickSave(page);
    assert.equal(await saveTip(page), 'Could not save');
    assert.deepEqual(await saveLook(page), [false, true]);
    assert.deepEqual(await saves(page), [], 'repeats could not be checked, so nothing was written');
    await page.evaluate(() => { window.__db.failQuery = null; window.__db.failWith = 'quota_exceeded'; });
    await page.waitForTimeout(2400);
    await clickSave(page);
    assert.equal(await saveTip(page), 'Could not save');
    assert.deepEqual(await saves(page), []);
    await page.evaluate(() => { window.__db.failWith = null; });
    await page.waitForTimeout(2400);
    await clickSave(page);
    assert.equal(await saveTip(page), 'Saved');
    assert.equal((await saves(page)).length, 1);
  });
});

test('save: a double click saves once', async () => {
  await withPage({ initial: doc([D('a', 'One', 30)]) }, async (page) => {
    await page.evaluate(() => { window.__db.delay = 150; });
    await page.dblclick('#save');
    await page.waitForTimeout(700);
    assert.equal((await saves(page)).length, 1);
    assert.equal(await asking(page), false);
  });
});

test('save: a long history is read a page at a time, both to find repeats and to download', async () => {
  const many = {};
  for (let i = 0; i < 1203; i++) Object.assign(many, pastSave(String(1791000000000 + i * 1000).padStart(15, '0') + '-r', '2026-01-01 00:00:00', [srow('old' + i, 'Old ' + i)]));
  Object.assign(many, pastSave('001791999999999-z', '2026-10-04 22:00:00', [srow('a', 'Last night')]));
  await withPage({ initial: { ...doc([D('a', 'Last night', 30)]), ...many } }, async (page) => {
    await clickSave(page);
    await page.waitForTimeout(300);
    assert.equal(await asking(page), true, 'the repeat is in the last page');
    assert.equal(await page.evaluate(() => window.__db.queries), 3, '500 + 500 + 204');
    await page.keyboard.press('Escape');
    await shiftSave(page);
    await page.waitForTimeout(300);
    const lines = (await fileText(page, 0)).trim().split('\n');
    assert.equal(lines.length, 1 + 1204);
    assert.equal(lines[1].endsWith(',old0'), true);
    assert.equal(lines[1204].endsWith(',a'), true, 'every save, in order');
  });
});

test('persistence: list loads on open; toggles persist; a second viewer sees the same list', async () => {
  const rows = [R('a', 'Shared one', 60, { status: 1, start: H(8) }), R('b', 'Shared two', 30)];
  await withPage({ initial: doc(rows, { times: true, chain: true }) }, async (page) => {
    assert.deepEqual(await names(page), ['Shared one', 'Shared two']);
    assert.deepEqual(await rowsText(page, '.sv'), ['8:00 AM', '9:00 AM']);
    assert.equal(await page.getAttribute('#times', 'aria-pressed'), 'true');
    assert.equal(await page.locator('#warn').isVisible(), false, 'no save warning while healthy');
    await toggle(page, '#chain');
    await settle(page);
    const stored = await saved(page);
    assert.equal(stored.chain, false);
    const { ctx, page: other } = await openPage(browser, { initial: { 'tracker/list': stored } });
    try {
      assert.deepEqual(await names(other), ['Shared one', 'Shared two']);
      assert.equal(await other.getAttribute('#chain', 'aria-pressed'), 'false');
    } finally { await ctx.close(); }
  });
});

test('writes only when something changed, one document, finished rows only', async () => {
  await withPage({ initial: doc([R('a', 'One', 30)]) }, async (page) => {
    await settle(page);
    assert.equal(await page.evaluate(() => window.__db.writes.length), 0, 'loading does not write');
    await page.click('.row .st');
    await page.click('.row .st');
    await page.keyboard.press('Escape'); // all-done popup
    await page.click('.row .st'); // back to the original within the debounce window
    await settle(page);
    assert.equal(await page.evaluate(() => window.__db.writes.length), 0, 'no net change, no write');
    await page.click('.row .st');
    await settle(page);
    assert.equal(await page.evaluate(() => window.__db.writes.length), 1);
  });
});

test('no live sync: later changes in the store do not appear until reopened', async () => {
  await withPage({ initial: doc([R('a', 'One', 30)]) }, async (page) => {
    await page.evaluate(() => { window.__db.store['tracker/list'].rows.push({ id: 'z', name: 'Late', mins: 5, status: 0, start: null }); });
    await page.waitForTimeout(500);
    assert.deepEqual(await names(page), ['One']);
  });
});

test('reload: an icon-only button ends the header and reloads the page, sending a waiting save first', async () => {
  await withPage({ initial: doc([R('a', 'One', 30)]) }, async (page) => {
    assert.equal((await page.textContent('#reload')).trim(), '', 'an icon, no words');
    assert.equal(await page.locator('#reload svg').count(), 1);
    assert.equal(await page.getAttribute('#reload', 'aria-label'), 'Reload');
    assert.equal(await page.getAttribute('#reload', 'data-tip'), 'Reload');
    assert.equal(await page.$eval('.hd', (h) => h.lastElementChild.id), 'reload', 'last in the header, so it stays put when the chain toggle comes and goes');
    await page.evaluate(() => {
      window.__alive = true;
      // the mock database starts over with the page, so note what had been written when the old page went away
      window.addEventListener('pagehide', () => sessionStorage.setItem('writes', JSON.stringify(window.__db.writes)));
    });
    await page.click('.row .st'); // a save is now waiting on its 400 ms delay
    const navigated = page.waitForNavigation();
    await page.click('#reload');
    const spin = await page.evaluate(() => {
      const a = document.querySelector('#reload svg').getAnimations();
      return { count: a.length, to: a[0] && a[0].effect.getKeyframes().at(-1).transform, ms: a[0] && a[0].effect.getTiming().duration };
    });
    assert.deepEqual(spin, { count: 1, to: 'rotate(360deg)', ms: 450 }, 'the icon turns one full circle while the page reloads');
    await page.click('#reload', { force: true }); // a second click mid-spin must not restart or stack the turn
    assert.equal(await page.evaluate(() => document.querySelector('#reload svg').getAnimations().length), 1);
    await navigated;
    await page.waitForTimeout(80);
    assert.equal(await page.evaluate(() => window.__alive), undefined, 'a new page, not the old one');
    const writes = JSON.parse(await page.evaluate(() => sessionStorage.getItem('writes')));
    assert.deepEqual(writes.map((w) => w.rows.map((r) => r.status)), [[1]], 'the waiting change was sent before the reload');
    assert.deepEqual(await names(page), ['One'], 'the list is read again');
  });
});

test('reload: no spin when the system asks for reduced motion, and the page still reloads', async () => {
  await withPage({ initial: doc([R('a', 'One', 30)]) }, async (page) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.evaluate(() => { window.__alive = true; });
    const navigated = page.waitForNavigation();
    await page.click('#reload');
    assert.equal(await page.evaluate(() => document.querySelector('#reload svg').getAnimations().length), 0);
    await navigated;
    assert.equal(await page.evaluate(() => window.__alive), undefined, 'a new page, not the old one');
  });
});

test('save problems show an icon; a list that could not be read is never overwritten', async () => {
  await withPage({ initial: doc([R('a', 'One', 30)]) }, async (page) => {
    await page.evaluate(() => { window.__db.failWith = 'invalid_argument'; });
    await page.click('.row .st');
    await settle(page);
    assert.equal(await page.locator('#warn').isVisible(), true);
    assert.equal(await page.getAttribute('#warn', 'data-tip'), 'Not saved');
    await page.evaluate(() => { window.__db.failWith = null; });
    await page.click('.row .st');
    await settle(page);
    assert.equal(await page.locator('#warn').isVisible(), false, 'clears after a good save');
  });
  await withPage({ missing: true }, async (page) => {
    assert.equal(await page.locator('#warn').isVisible(), true, 'no database: still usable, flagged');
    await addRow(page, 'Offline', 1, 0);
    assert.deepEqual(await names(page), ['Offline']);
  });
  const { ctx, page, errors } = await openPage(browser, { initial: doc([R('a', 'Precious', 30)]) });
  await ctx.close();
  assert.deepEqual(errors, []);
  const c2 = await browser.newContext();
  const p2 = await c2.newPage();
  await p2.addInitScript(`window.__pre = true;`);
  await c2.close();
});

test('load failure: nothing is written back over the stored list', async () => {
  const { ctx, page } = await (async () => {
    const o = await openPage(browser, { initial: doc([R('a', 'Precious', 30)]) });
    return o;
  })();
  try {
    // open a second page whose reads fail
    const c2 = await browser.newContext({ viewport: { width: 1100, height: 700 } });
    const p2 = await c2.newPage();
    const { mockDbScript, wrappedPage } = await import('./harness.mjs');
    await p2.addInitScript(mockDbScript(doc([R('a', 'Precious', 30)])));
    await p2.addInitScript('window.__db.failGet = "invalid_argument";');
    await p2.route('https://tracker.test/', (r) => r.fulfill({ contentType: 'text/html', body: wrappedPage() }));
    await p2.goto('https://tracker.test/');
    await p2.waitForTimeout(150);
    assert.equal(await p2.locator('#warn').isVisible(), true);
    await addRow(p2, 'Typed anyway', 1, 0);
    await p2.waitForTimeout(700);
    assert.equal(await p2.evaluate(() => window.__db.writes.length), 0, 'never writes without a successful read');
    await c2.close();
  } finally { await ctx.close(); }
});

test('edits made before the stored list arrives are merged, not lost', async () => {
  const { ctx, page } = await (async () => {
    const ctx = await browser.newContext({ viewport: { width: 1100, height: 700 } });
    const page = await ctx.newPage();
    const { mockDbScript, wrappedPage } = await import('./harness.mjs');
    await page.addInitScript(mockDbScript(doc([R('a', 'Stored', 30)])));
    await page.addInitScript('window.__db.delay = 400;');
    await page.route('https://tracker.test/', (r) => r.fulfill({ contentType: 'text/html', body: wrappedPage() }));
    await page.goto('https://tracker.test/');
    return { ctx, page };
  })();
  try {
    await page.waitForTimeout(50);
    await addRow(page, 'Early bird', 1, 0);
    await page.waitForTimeout(1500);
    assert.deepEqual(await names(page), ['Stored', 'Early bird']);
    assert.deepEqual((await saved(page)).rows.map((r) => r.name), ['Stored', 'Early bird']);
  } finally { await ctx.close(); }
});

test('tooltips: nothing on a quick hover, short text after a long hover, every icon has one', async () => {
  const rows = [R('a', 'a', 30, { start: H(9) }), R('b', 'b', 30)];
  await withPage({ initial: doc(rows, { times: true }) }, async (page) => {
    const tipText = () => page.evaluate(() => { const t = document.querySelector('#tip'); return t.classList.contains('show') ? t.textContent : null; });
    await openMenu(page);
    await page.hover('#times');
    await page.waitForTimeout(350);
    assert.equal(await tipText(), null, 'not yet');
    await page.waitForTimeout(700);
    assert.equal(await tipText(), 'Hide times');
    await page.mouse.move(600, 500);
    assert.equal(await tipText(), null, 'gone on leave');
    await page.hover('.row .st');
    await page.waitForTimeout(1100);
    assert.equal(await tipText(), 'Not started');
    await page.hover('#add');
    await page.waitForTimeout(1100);
    assert.equal(await tipText(), 'Add');
    await page.hover('#clear');
    await page.waitForTimeout(1100);
    assert.equal(await tipText(), 'Clear all');
    // every icon-only control carries a tip
    const missing = await page.$$eval('button, [role=img]', (els) => els.filter((e) => e.offsetParent && !e.dataset.tip && !e.classList.contains('dv') && !e.classList.contains('sv') && !e.classList.contains('sa') && !e.classList.contains('ea') && !e.classList.contains('ev')).map((e) => e.className));
    assert.deepEqual(missing, []);
    assert.equal(await page.$$eval('[title]', (e) => e.length), 0, 'no native title tooltips');
  });
});

test('only allowed text is visible: placeholders, units, clock text, percent, the menu version, tooltips', async () => {
  const rows = [R('a', 'Essay', 150, { start: H(9) }), R('b', 'Quiz', 60, { status: 2 }), R('c', 'Lab', 45)];
  await withPage({ initial: doc(rows, { times: true }) }, async (page) => {
    await page.click('.row:nth-child(2) .sc');
    await page.keyboard.type('5:00');
    await page.keyboard.press('Enter'); // opens the popup
    await page.click('#add');
    for (const id of ['#colSubject', '#colDue', '#colType']) await toggle(page, id); // the menu stays open, every column shows
    const stray = await page.evaluate(() => {
      const user = new Set([...document.querySelectorAll('.nmi')].map((i) => i.value).filter(Boolean));
      const out = [];
      const w = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
      for (let n; (n = w.nextNode()); ) {
        const t = n.textContent.trim();
        const p = n.parentElement;
        if (!t || p.closest('script, style')) continue;
        const vis = p.getClientRects().length > 0 && getComputedStyle(p).visibility !== 'hidden';
        if (!vis) continue;
        if (/^(\d+ (hrs?|min)( \d+ min)?|\d{1,2}:\d\d (AM|PM)|AM|PM|hr|min|:|\d+%|v\d+\.\d+\.\d+)$/.test(t)) continue;
        out.push(t);
      }
      return out;
    });
    assert.deepEqual(stray, [], 'unexpected visible text');
    const ph = await page.$$eval('input', (i) => i.filter((x) => x.offsetParent).map((x) => x.placeholder).filter(Boolean));
    for (const p of ph) assert.match(p, /^(Assignment|Subject|Assignment type|0|--|--:-- --)$/);
  });
});

test('dark theme: page background and text are explicit and readable', async () => {
  await withPage({ initial: doc([R('a', 'Readable', 30, { start: H(9) })], { times: true }) }, async (page) => {
    const ratio = await page.evaluate(() => {
      const lum = (c) => { const [r, g, b] = c.match(/\d+(\.\d+)?/g).slice(0, 3).map(Number).map((v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
      const bg = getComputedStyle(document.body).backgroundColor;
      const pairs = ['.row .nmi', '.row .dv', '.row .sv', '.row .ev', '.u'].map((s) => document.querySelector(s)).filter(Boolean).map((e) => getComputedStyle(e).color);
      const L = lum(bg);
      return { bg, scheme: getComputedStyle(document.documentElement).colorScheme, min: Math.min(...pairs.map((c) => { const a = lum(c); return (Math.max(a, L) + 0.05) / (Math.min(a, L) + 0.05); })) };
    });
    assert.equal(ratio.bg, 'rgb(19, 21, 26)');
    assert.equal(ratio.scheme, 'dark');
    assert.ok(ratio.min >= 4.5, `contrast ${ratio.min}`);
  });
});

test('subject banner: each class gets its schedule color on the left edge, anything else grey', async () => {
  const subjects = ['Math', 'History', 'English', 'Physics', 'French', 'AICS', 'Philosophy', 'Research', 'Maths', 'Gym', ''];
  const want = [
    'rgb(145, 193, 243)', 'rgb(251, 222, 113)', 'rgb(238, 137, 156)', 'rgb(107, 246, 175)',
    'rgb(249, 169, 92)', 'rgb(101, 242, 238)', 'rgb(230, 179, 28)', 'rgb(196, 164, 132)',
    'rgb(145, 193, 243)', 'rgb(74, 81, 96)', 'rgb(74, 81, 96)',
  ];
  const rows = subjects.map((s, i) => R('r' + i, 'Task ' + i, 30, { subject: s, due: null, type: '' }));
  await withPage({ initial: doc(rows) }, async (page) => {
    const banner = () => page.$$eval('.row', (els) => els.map((e) => {
      const b = getComputedStyle(e, '::before'), r = e.getBoundingClientRect();
      return { color: b.backgroundColor, width: b.width, side: b.left, x: e.querySelector('.st').getBoundingClientRect().left - r.left };
    }));
    const got = await banner();
    assert.deepEqual(got.map((g) => g.color), want);
    assert.ok(got.every((g) => g.width === '5px' && g.side === '0px'), 'a 5px strip on the left edge');
    assert.ok(got.every((g) => g.x >= 8), 'the status icon clears the banner');
    assert.notEqual(got[1].color, got[6].color, 'History and Philosophy are different yellows');
    // shown with the Subject column hidden, and follows an inline edit
    await toggle(page, '#colSubject');
    await page.click('.row:nth-child(10) .cs');
    await page.keyboard.press('Control+A');
    await page.keyboard.type('pre-calculus');
    await page.keyboard.press('Enter');
    assert.equal((await banner())[9].color, 'rgb(145, 193, 243)');
    await settle(page);
    assert.equal((await saved(page)).rows[9].subject, 'pre-calculus');
  });
});

test('keyboard: tab reaches status, name, duration and delete; Enter on duration button edits', async () => {
  await withPage({ initial: doc([R('a', 'One', 30)]) }, async (page) => {
    await page.focus('.row .st');
    await page.keyboard.press('Tab');
    assert.equal(await page.evaluate(() => document.activeElement.className), 'nmi');
    await page.keyboard.press('Tab');
    assert.equal(await page.evaluate(() => document.activeElement.className), 'dv');
    await page.keyboard.press('Enter');
    assert.equal(await page.evaluate(() => document.activeElement.className), 'dh');
    await page.keyboard.type('1');
    await page.keyboard.press('Enter');
    assert.deepEqual(await rowsText(page, '.dv'), ['1 hr 30 min']);
  });
});

test('keyboard: Tab passes an empty start without opening it; Enter opens the editor', async () => {
  await withPage({ initial: doc([R('a', 'One', 30)], { times: true }) }, async (page) => {
    await page.focus('.row .dv');
    await page.keyboard.press('Tab');
    assert.equal(await page.evaluate(() => document.activeElement.className), 'sg');
    assert.equal(await page.locator('.row .sh').isVisible(), false, 'focus alone does not open it');
    await page.keyboard.press('Enter');
    assert.equal(await page.evaluate(() => document.activeElement.className), 'sh');
    await page.keyboard.type('7:45');
    await page.keyboard.press('p');
    await page.keyboard.press('Enter');
    assert.deepEqual(await rowsText(page, '.sv'), ['7:45 PM']);
  });
});

test('end time: read-only until the row is done, then editable', async () => {
  const rows = [R('a', 'a', 60, { start: H(9) }), R('b', 'b', 30)];
  await withPage({ initial: doc(rows, { times: true }) }, async (page) => {
    const disabled = () => page.$$eval('.row .ev', (b) => b.map((x) => x.disabled));
    assert.deepEqual(await disabled(), [true, true], 'not done: not editable');
    await page.click('.row:nth-child(1) .ev', { force: true });
    assert.equal(await page.locator('.row:nth-child(1) .eh').isVisible(), false);
    await page.click('.row:nth-child(1) .st');
    assert.deepEqual(await disabled(), [true, true], 'in progress: still not editable');
    await page.click('.row:nth-child(1) .st'); // done
    assert.deepEqual(await disabled(), [false, true]);
    await page.click('.row:nth-child(1) .st'); // not started again
    assert.deepEqual(await disabled(), [true, true], 'editing is only for done rows');
  });
});

test('end time: editing a done row sets its real duration; chained rows, progress and storage follow', async () => {
  const rows = [R('a', 'a', 60, { start: H(9), status: 2 }), R('b', 'b', 30), R('c', 'c', 90, { status: 2 })];
  await withPage({ initial: doc(rows, { times: true }) }, async (page) => {
    assert.deepEqual(await rowsText(page, '.ev'), ['10:00 AM', '10:30 AM', '12:00 PM']);
    assert.equal(await pct(page), '75%');
    await page.click('.row:nth-child(1) .ev');
    assert.equal(await page.inputValue('.row:nth-child(1) .eh'), '10');
    assert.equal(await page.inputValue('.row:nth-child(1) .en'), '00');
    assert.equal(await page.textContent('.row:nth-child(1) .ea'), 'AM');
    assert.equal(await page.locator('.row:nth-child(1) .ev').isVisible(), false, 'editor replaces the value');
    await page.keyboard.type('10:45');
    await page.keyboard.press('Enter');
    assert.deepEqual(await rowsText(page, '.dv'), ['1 hr 45 min', '30 min', '1 hr 30 min']);
    assert.deepEqual(await rowsText(page, '.sv'), ['9:00 AM', '10:45 AM', '11:15 AM'], 'chained starts recalculated');
    assert.deepEqual(await rowsText(page, '.ev'), ['10:45 AM', '11:15 AM', '12:45 PM']);
    assert.equal(await pct(page), `${Math.round(((2 / 3 + 195 / 225) / 2) * 100)}%`, 'minutes weight uses the new duration');
    await settle(page);
    assert.deepEqual((await saved(page)).rows.map((r) => r.mins), [105, 30, 90]);
  });
});

test('end time: Esc cancels, unchanged or equal-to-start is ignored, PM and past-midnight work', async () => {
  const rows = [R('a', 'a', 60, { start: H(22, 30), status: 2 }), R('b', 'b', 30)];
  await withPage({ initial: doc(rows, { times: true }) }, async (page) => {
    const open = () => page.click('.row:nth-child(1) .ev');
    await open();
    await page.keyboard.type('11:45');
    await page.keyboard.press('Escape');
    assert.deepEqual(await rowsText(page, '.dv'), ['1 hr', '30 min']);
    assert.equal(await page.evaluate(() => document.activeElement.className), 'ev', 'focus returns to the end');
    await open();
    await page.keyboard.press('Enter'); // unchanged
    assert.deepEqual(await rowsText(page, '.dv'), ['1 hr', '30 min']);
    await open();
    await page.keyboard.type('10:30');
    await page.keyboard.press('p'); // same as the start: zero minutes, rejected
    await page.keyboard.press('Enter');
    assert.deepEqual(await rowsText(page, '.dv'), ['1 hr', '30 min']);
    await open();
    await page.keyboard.type('1:15'); // 1:15 AM, past midnight
    await page.keyboard.press('a');
    await page.keyboard.press('Enter');
    assert.deepEqual(await rowsText(page, '.dv'), ['2 hrs 45 min', '30 min']);
    assert.deepEqual(await rowsText(page, '.ev'), ['1:15 AM', '1:45 AM']);
    await open();
    await page.fill('.row:nth-child(1) .eh', '');
    await page.fill('.row:nth-child(1) .en', '');
    await page.keyboard.press('Enter'); // empty: ignored
    assert.deepEqual(await rowsText(page, '.dv'), ['2 hrs 45 min', '30 min']);
  });
});

test('end time: commits on blur, AM/PM button toggles, works unchained, and needs a start', async () => {
  const rows = [R('a', 'a', 60, { start: H(9), status: 2 }), R('b', 'b', 30, { status: 2 }), R('c', 'c', 45, { start: H(14), status: 2 })];
  await withPage({ initial: doc(rows, { times: true, chain: false }) }, async (page) => {
    assert.deepEqual(await page.$$eval('.row .ev', (b) => b.map((x) => x.disabled)), [false, true, false], 'a row with no start has no end to edit');
    await page.click('.row:nth-child(3) .ev');
    await page.keyboard.type('3:00');
    assert.equal(await page.textContent('.row:nth-child(3) .ea'), 'PM', 'opens on the current period');
    await page.click('.row:nth-child(3) .ea');
    assert.equal(await page.textContent('.row:nth-child(3) .ea'), 'AM');
    await page.click('.row:nth-child(3) .ea');
    assert.equal(await page.textContent('.row:nth-child(3) .ea'), 'PM');
    assert.equal(await page.locator('.row:nth-child(3) .eh').isVisible(), true, 'still editing after the toggle');
    await page.mouse.click(600, 500); // click away commits
    assert.deepEqual(await rowsText(page, '.dv'), ['1 hr', '30 min', '1 hr']);
    assert.deepEqual(await rowsText(page, '.ev'), ['10:00 AM', '', '3:00 PM']);
    assert.deepEqual(await rowsText(page, '.sv'), ['9:00 AM', '', '2:00 PM'], 'starts are untouched');
  });
});

test('end time: keyboard reaches a done row end; no popup, chaining stays on', async () => {
  const rows = [R('a', 'a', 30, { start: H(9), status: 2 }), R('b', 'b', 30)];
  await withPage({ initial: doc(rows, { times: true }) }, async (page) => {
    await page.focus('.row:nth-child(1) .sv');
    await page.keyboard.press('Tab');
    assert.equal(await page.evaluate(() => document.activeElement.className), 'ev');
    await page.keyboard.press('Enter');
    assert.equal(await page.evaluate(() => document.activeElement.className), 'eh');
    await page.keyboard.type('9:50');
    await page.keyboard.press('Enter');
    assert.deepEqual(await rowsText(page, '.dv'), ['50 min', '30 min']);
    assert.equal(await page.locator('.pop:visible').count(), 0);
    assert.equal(await page.getAttribute('#chain', 'aria-pressed'), 'true');
    assert.deepEqual(await rowsText(page, '.sv'), ['9:00 AM', '9:50 AM']);
  });
});

test('end time: a done row end keeps the dimmed look and stays out of drag', async () => {
  const rows = [R('a', 'a', 30, { start: H(9), status: 2 }), R('b', 'b', 30), R('c', 'c', 30)];
  await withPage({ initial: doc(rows, { times: true }) }, async (page) => {
    const same = await page.$eval('.row:nth-child(1)', (r) => getComputedStyle(r.querySelector('.ev')).color === getComputedStyle(r.querySelector('.sv')).color);
    assert.equal(same, true, 'end value matches the dimmed row text');
    // a drag that starts on the end value moves the row and does not open the editor
    const ev = await page.locator('.row:nth-child(1) .ev').boundingBox();
    const last = await page.locator('.row:nth-child(3)').boundingBox();
    await page.mouse.move(ev.x + 20, ev.y + 10);
    await page.mouse.down();
    await page.mouse.move(ev.x + 20, ev.y + 30, { steps: 4 });
    await page.mouse.move(ev.x + 20, last.y + 12, { steps: 8 });
    await page.mouse.up();
    await page.waitForTimeout(250);
    assert.deepEqual(await names(page), ['b', 'c', 'a']);
    assert.equal(await page.locator('.row .eh:visible').count(), 0);
  });
});

test('done: the end time fills in with the current time and stays editable', async () => {
  const rows = [R('a', 'a', 60, { start: H(9) }), R('b', 'b', 30), R('c', 'c', 45)];
  await withPage({ initial: doc(rows, { times: true }), now: [9, 0] }, async (page) => {
    await page.click('.row:nth-child(1) .st'); // in progress at 9:00 AM: nothing else changes
    assert.deepEqual(await rowsText(page, '.ev'), ['10:00 AM', '10:30 AM', '11:15 AM']);
    await setNow(page, 9, 40);
    await page.click('.row:nth-child(1) .st'); // done at 9:40 AM
    assert.deepEqual(await rowsText(page, '.ev'), ['9:40 AM', '10:10 AM', '10:55 AM']);
    assert.deepEqual(await rowsText(page, '.dv'), ['40 min', '30 min', '45 min']);
    assert.deepEqual(await rowsText(page, '.sv'), ['9:00 AM', '9:40 AM', '10:10 AM'], 'chained rows follow');
    assert.equal(await pct(page), `${Math.round(((1 / 3 + 40 / 115) / 2) * 100)}%`);
    await settle(page);
    assert.deepEqual((await saved(page)).rows.map((r) => [r.mins, r.status]), [[40, 2], [30, 0], [45, 0]]);
    // still editable afterwards
    await page.click('.row:nth-child(1) .ev');
    await page.keyboard.type('9:55');
    await page.keyboard.press('Enter');
    assert.deepEqual(await rowsText(page, '.ev'), ['9:55 AM', '10:25 AM', '11:10 AM']);
    assert.deepEqual(await rowsText(page, '.dv'), ['55 min', '30 min', '45 min']);
  });
});

test('done: a chained lower row records its finish from its start', async () => {
  const rows = [R('a', 'a', 60, { start: H(9) }), R('b', 'b', 60), R('c', 'c', 30)];
  await withPage({ initial: doc(rows, { times: true }), now: [10, 0] }, async (page) => {
    await page.click('.row:nth-child(2) .st'); // in progress at 10:00 AM
    await setNow(page, 10, 25);
    await page.click('.row:nth-child(2) .st'); // done at 10:25 AM
    assert.deepEqual(await rowsText(page, '.dv'), ['1 hr', '25 min', '30 min']);
    assert.deepEqual(await rowsText(page, '.ev'), ['10:00 AM', '10:25 AM', '10:55 AM']);
    assert.equal(await page.getAttribute('#chain', 'aria-pressed'), 'true');
  });
});

test('done: unchained rows use their own start; past midnight works', async () => {
  const rows = [R('a', 'a', 60, { start: H(23, 30) }), R('b', 'b', 30)];
  await withPage({ initial: doc(rows, { times: true, chain: false }), now: [23, 30] }, async (page) => {
    await page.click('.row:nth-child(1) .st'); // in progress 11:30 PM
    await setNow(page, 0, 10);
    await page.click('.row:nth-child(1) .st'); // done 12:10 AM
    assert.deepEqual(await rowsText(page, '.dv'), ['40 min', '30 min']);
    assert.deepEqual(await rowsText(page, '.ev'), ['12:10 AM', '']);
    // row b has no start until it is started; finishing it records from that start
    await page.click('.row:nth-child(2) .st'); // in progress 12:10 AM
    assert.deepEqual(await rowsText(page, '.sv'), ['11:30 PM', '12:10 AM']);
    await setNow(page, 0, 25);
    await page.click('.row:nth-child(2) .st'); // done 12:25 AM
    assert.deepEqual(await rowsText(page, '.dv'), ['40 min', '15 min']);
    assert.deepEqual(await rowsText(page, '.ev'), ['12:10 AM', '12:25 AM']);
  });
});

test('done: times hidden, finished early, or finished in the same minute leave the duration alone', async () => {
  await withPage({ initial: doc([R('a', 'a', 60, { start: H(9) })], { times: false }), now: [9, 40] }, async (page) => {
    await page.click('.row .st');
    await page.click('.row .st');
    assert.deepEqual(await rowsText(page, '.dv'), ['1 hr'], 'times off: nothing hidden is rewritten');
    await page.keyboard.press('Escape'); // all-done popup
    await toggle(page, '#times');
    assert.deepEqual(await rowsText(page, '.ev'), ['10:00 AM']);
  });
  await withPage({ initial: doc([R('a', 'a', 60)], { times: true }), now: [13, 0] }, async (page) => {
    await page.click('.row .st'); // in progress 1:00 PM
    await page.click('.row .sc'); // then the start is moved to later today
    await page.keyboard.type('3:00');
    await page.keyboard.press('p');
    await page.keyboard.press('Enter');
    await page.click('.row .st'); // done at 1:00 PM, before that start
    assert.deepEqual(await rowsText(page, '.dv'), ['1 hr'], 'start is later today: keep the plan');
    assert.deepEqual(await rowsText(page, '.ev'), ['4:00 PM']);
  });
  await withPage({ initial: doc([R('a', 'a', 60, { start: H(9, 40) })], { times: true }), now: [9, 40] }, async (page) => {
    await page.click('.row .st');
    await page.click('.row .st'); // same minute as the start
    assert.deepEqual(await rowsText(page, '.dv'), ['1 hr']);
  });
});

test('done: cycling back and finishing again records the new time', async () => {
  await withPage({ initial: doc([R('a', 'a', 60, { start: H(9) })], { times: true }), now: [9, 0] }, async (page) => {
    await page.click('.row .st');
    await setNow(page, 9, 30);
    await page.click('.row .st');
    assert.deepEqual(await rowsText(page, '.ev'), ['9:30 AM']);
    await page.keyboard.press('Escape'); // all-done popup
    await page.click('.row .st'); // back to not started: the recorded times stay
    assert.deepEqual(await rowsText(page, '.dv'), ['30 min']);
    assert.equal(await page.$eval('.row .ev', (b) => b.disabled), true);
    await setNow(page, 10, 0);
    await page.click('.row .st'); // in progress again: new start
    assert.deepEqual(await rowsText(page, '.sv'), ['10:00 AM']);
    await setNow(page, 10, 20);
    await page.click('.row .st'); // done again: new end
    assert.deepEqual(await rowsText(page, '.dv'), ['20 min']);
    assert.deepEqual(await rowsText(page, '.ev'), ['10:20 AM']);
    assert.equal(await page.$eval('.row .ev', (b) => b.disabled), false);
  });
});

test('in progress: the start fills in with the current time and stays editable', async () => {
  const rows = [R('a', 'a', 60, { start: H(8) }), R('b', 'b', 30), R('c', 'c', 45)];
  await withPage({ initial: doc(rows, { times: true }), now: [9, 10] }, async (page) => {
    await page.click('.row:nth-child(1) .st'); // in progress at 9:10 AM
    assert.deepEqual(await rowsText(page, '.sv'), ['9:10 AM', '10:10 AM', '10:40 AM'], 'chained rows follow');
    assert.deepEqual(await rowsText(page, '.ev'), ['10:10 AM', '10:40 AM', '11:25 AM']);
    assert.deepEqual(await rowsText(page, '.dv'), ['1 hr', '30 min', '45 min'], 'durations untouched');
    await settle(page);
    assert.equal((await saved(page)).rows[0].start, H(9, 10));
    assert.equal((await saved(page)).rows[0].status, 1);
    // still editable afterwards, with no chaining popup for the first row
    await page.click('.row:nth-child(1) .sc');
    await page.keyboard.type('9:00');
    await page.keyboard.press('Enter');
    assert.deepEqual(await rowsText(page, '.sv'), ['9:00 AM', '10:00 AM', '10:30 AM']);
    assert.equal(await page.locator('.pop:visible').count(), 0);
  });
});

test('in progress: a blank first start gets filled and the whole chain appears', async () => {
  await withPage({ initial: doc([R('a', 'a', 30), R('b', 'b', 30)], { times: true }), now: [14, 5] }, async (page) => {
    assert.deepEqual(await rowsText(page, '.ev'), ['', '']);
    await page.click('.row:nth-child(1) .st');
    assert.deepEqual(await rowsText(page, '.sv'), ['2:05 PM', '2:35 PM']);
    assert.deepEqual(await rowsText(page, '.ev'), ['2:35 PM', '3:05 PM']);
  });
});

test('in progress with chaining: the row cuts the chain before it and the rows after continue from it', async () => {
  const rows = [R('a', 'a', 60, { start: H(9) }), R('b', 'b', 60), R('c', 'c', 30), R('d', 'd', 30)];
  await withPage({ initial: doc(rows, { times: true }), now: [10, 35] }, async (page) => {
    assert.deepEqual(await rowsText(page, '.sv'), ['9:00 AM', '10:00 AM', '11:00 AM', '11:30 AM']);
    await page.click('.row:nth-child(2) .st'); // in progress at 10:35 AM
    assert.deepEqual(await rowsText(page, '.sv'), ['9:00 AM', '10:35 AM', '11:35 AM', '12:05 PM'], 'rows after follow the new start');
    assert.deepEqual(await rowsText(page, '.ev'), ['10:00 AM', '11:35 AM', '12:05 PM', '12:35 PM'], 'the row before keeps its own end');
    assert.deepEqual(await rowsText(page, '.dv'), ['1 hr', '1 hr', '30 min', '30 min']);
    assert.equal(await page.getAttribute('#chain', 'aria-pressed'), 'true', 'chaining stays on');
    assert.equal(await page.locator('.pop:visible').count(), 0, 'no warning popup');
    // the stamped start reads as an entered value, the rest as followed values
    const muted = await page.$$eval('.row .sv', (b) => b.map((x) => getComputedStyle(x).color));
    assert.equal(muted[1], muted[0]);
    assert.notEqual(muted[2], muted[1]);
    await settle(page);
    const s = await saved(page);
    assert.equal(s.chain, true);
    assert.deepEqual(s.rows.map((r) => r.start), [H(9), H(10, 35), null, null]);
  });
});

test('in progress with chaining: finishing it then records the real time and the chain keeps going', async () => {
  const rows = [R('a', 'a', 60, { start: H(9) }), R('b', 'b', 60), R('c', 'c', 30)];
  await withPage({ initial: doc(rows, { times: true }), now: [10, 35] }, async (page) => {
    await page.click('.row:nth-child(2) .st');
    await setNow(page, 11, 5);
    await page.click('.row:nth-child(2) .st'); // done at 11:05 AM
    assert.deepEqual(await rowsText(page, '.dv'), ['1 hr', '30 min', '30 min']);
    assert.deepEqual(await rowsText(page, '.sv'), ['9:00 AM', '10:35 AM', '11:05 AM']);
    assert.deepEqual(await rowsText(page, '.ev'), ['10:00 AM', '11:05 AM', '11:35 AM']);
  });
});

test('in progress with chaining: works with no first start, and the first row can be cut too', async () => {
  await withPage({ initial: doc([R('a', 'a', 30), R('b', 'b', 30), R('c', 'c', 30)], { times: true }), now: [14, 0] }, async (page) => {
    await page.click('.row:nth-child(2) .st');
    assert.deepEqual(await rowsText(page, '.sv'), ['', '2:00 PM', '2:30 PM']);
    assert.deepEqual(await rowsText(page, '.ev'), ['', '2:30 PM', '3:00 PM']);
    await setNow(page, 14, 40);
    await page.click('.row:nth-child(3) .st');
    assert.deepEqual(await rowsText(page, '.sv'), ['', '2:00 PM', '2:40 PM']);
  });
});

test('a stamped start can be edited directly while chained (no popup); clearing it rejoins the chain', async () => {
  const rows = [R('a', 'a', 60, { start: H(9) }), R('b', 'b', 60), R('c', 'c', 30)];
  await withPage({ initial: doc(rows, { times: true }), now: [10, 35] }, async (page) => {
    await page.click('.row:nth-child(2) .st');
    await page.click('.row:nth-child(2) .sc');
    await page.keyboard.type('10:30');
    await page.keyboard.press('Enter');
    assert.equal(await page.locator('.pop:visible').count(), 0);
    assert.equal(await page.getAttribute('#chain', 'aria-pressed'), 'true');
    assert.deepEqual(await rowsText(page, '.sv'), ['9:00 AM', '10:30 AM', '11:30 AM']);
    await page.click('.row:nth-child(2) .sc');
    await page.fill('.row:nth-child(2) .sh', '');
    await page.fill('.row:nth-child(2) .sn', '');
    await page.keyboard.press('Enter');
    assert.deepEqual(await rowsText(page, '.sv'), ['9:00 AM', '10:00 AM', '11:00 AM'], 'no own start: follows the row above again');
    // a row that follows still asks before it is edited
    await page.click('.row:nth-child(3) .sc');
    await page.keyboard.type('5:00');
    await page.keyboard.press('Enter');
    assert.equal(await page.locator('.row:nth-child(3) .pop').isVisible(), true);
  });
});

test('cuts survive a reload, and turning chaining off and on again discards them', async () => {
  const rows = [R('a', 'a', 60, { start: H(9) }), R('b', 'b', 60), R('c', 'c', 30)];
  await withPage({ initial: doc(rows, { times: true }), now: [10, 35] }, async (page) => {
    await page.click('.row:nth-child(2) .st');
    await settle(page);
    const stored = await saved(page);
    const { ctx, page: other } = await openPage(browser, { initial: { 'tracker/list': stored } });
    try {
      assert.deepEqual(await rowsText(other, '.sv'), ['9:00 AM', '10:35 AM', '11:35 AM']);
    } finally { await ctx.close(); }
    await toggle(page, '#chain'); // off: every row has only its own start
    assert.deepEqual(await rowsText(page, '.sv'), ['9:00 AM', '10:35 AM', '']);
    await toggle(page, '#chain'); // on: lower starts discarded, recomputed from the first row
    assert.deepEqual(await rowsText(page, '.sv'), ['9:00 AM', '10:00 AM', '11:00 AM']);
  });
});

test('reordering keeps a started row\'s start; an unstarted plan stays in the first slot', async () => {
  const dragTo = async (page, from, to) => {
    const a = await page.locator(`.row:nth-child(${from})`).boundingBox();
    const b = await page.locator(`.row:nth-child(${to})`).boundingBox();
    await page.mouse.move(a.x + 300, a.y + a.height / 2);
    await page.mouse.down();
    await page.mouse.move(a.x + 300, a.y + (to < from ? -14 : 14), { steps: 4 });
    await page.mouse.move(a.x + 300, b.y + b.height / 2, { steps: 10 });
    await page.mouse.up();
    await page.waitForTimeout(250);
  };
  const started = [R('a', 'a', 30, { start: H(9, 10), status: 1 }), R('b', 'b', 30), R('c', 'c', 30)];
  await withPage({ initial: doc(started, { times: true }) }, async (page) => {
    await dragTo(page, 3, 1);
    assert.deepEqual(await names(page), ['c', 'a', 'b']);
    assert.deepEqual(await rowsText(page, '.sv'), ['', '9:10 AM', '9:40 AM'], 'the started row keeps 9:10; the new top row has none');
  });
  const plan = [R('a', 'a', 30, { start: H(9) }), R('b', 'b', 30), R('c', 'c', 30)];
  await withPage({ initial: doc(plan, { times: true }) }, async (page) => {
    await dragTo(page, 3, 1);
    assert.deepEqual(await names(page), ['c', 'a', 'b']);
    assert.deepEqual(await rowsText(page, '.sv'), ['9:00 AM', '9:30 AM', '10:00 AM'], 'the plan stays in the first slot');
  });
});

test('deleting a cut row lets the rows after it follow the row before', async () => {
  const rows = [R('a', 'a', 60, { start: H(9) }), R('b', 'b', 60, { start: H(10, 35), status: 1 }), R('c', 'c', 30)];
  await withPage({ initial: doc(rows, { times: true }) }, async (page) => {
    await page.hover('.row:nth-child(2)');
    await page.click('.row:nth-child(2) .rm');
    assert.deepEqual(await rowsText(page, '.sv'), ['9:00 AM', '10:00 AM']);
  });
});

test('in progress: unchained rows each get their own start', async () => {
  const rows = [R('a', 'a', 60, { start: H(9) }), R('b', 'b', 30), R('c', 'c', 30, { start: H(15) })];
  await withPage({ initial: doc(rows, { times: true, chain: false }), now: [11, 45] }, async (page) => {
    await page.click('.row:nth-child(2) .st');
    assert.deepEqual(await rowsText(page, '.sv'), ['9:00 AM', '11:45 AM', '3:00 PM']);
    assert.deepEqual(await rowsText(page, '.ev'), ['10:00 AM', '12:15 PM', '3:30 PM']);
    await settle(page);
    assert.deepEqual((await saved(page)).rows.map((r) => r.start), [H(9), H(11, 45), H(15)]);
    assert.equal((await saved(page)).chain, false);
  });
});

test('in progress: nothing is recorded while times are hidden', async () => {
  await withPage({ initial: doc([R('a', 'a', 60, { start: H(8) })], { times: false }), now: [9, 10] }, async (page) => {
    await page.click('.row .st');
    await toggle(page, '#times');
    assert.deepEqual(await rowsText(page, '.sv'), ['8:00 AM']);
  });
});

test('start then finish: start stamps on in progress, end stamps on done, duration is the real time spent', async () => {
  await withPage({ initial: doc([R('a', 'a', 60), R('b', 'b', 30)], { times: true }), now: [9, 10] }, async (page) => {
    await page.click('.row:nth-child(1) .st');             // in progress, 9:10 AM
    await setNow(page, 9, 55);
    await page.click('.row:nth-child(1) .st');             // done, 9:55 AM
    assert.deepEqual(await rowsText(page, '.sv'), ['9:10 AM', '9:55 AM']);
    assert.deepEqual(await rowsText(page, '.ev'), ['9:55 AM', '10:25 AM']);
    assert.deepEqual(await rowsText(page, '.dv'), ['45 min', '30 min']);
    await page.click('.row:nth-child(1) .st');             // back to not started: times stay
    assert.deepEqual(await rowsText(page, '.sv'), ['9:10 AM', '9:55 AM']);
    await setNow(page, 11, 0);
    await page.click('.row:nth-child(1) .st');             // in progress again: new start
    assert.deepEqual(await rowsText(page, '.sv'), ['11:00 AM', '11:45 AM']);
    await settle(page);
    assert.deepEqual((await saved(page)).rows.map((r) => [r.status, r.start, r.mins]), [[1, H(11), 45], [0, null, 30]]);
  });
});

/* ---------- all-done popup ---------- */
const popup = (page) => page.evaluate(() => {
  const o = document.querySelector('#done');
  return o.hidden ? null : o.querySelector('#doneMsg').textContent.trim();
});
const doneAll = async (page, n) => { for (let i = 1; i <= n; i++) { await page.click(`.row:nth-child(${i}) .st`); await page.click(`.row:nth-child(${i}) .st`); } };

test('all done: checking off the last row shows how long it all took', async () => {
  const rows = [R('a', 'a', 90), R('b', 'b', 60)];
  await withPage({ initial: doc(rows) }, async (page) => {
    assert.equal(await popup(page), null, 'nothing on open');
    await page.click('.row:nth-child(1) .st');
    await page.click('.row:nth-child(1) .st'); // first row done, second still open
    assert.equal(await popup(page), null, 'not while a row is left');
    await page.click('.row:nth-child(2) .st');
    assert.equal(await popup(page), null, 'in progress is not done');
    await page.click('.row:nth-child(2) .st');
    assert.equal(await popup(page), 'Peter finished all of his assignments in 2 hours and 30 minutes');
    assert.equal(await pct(page), '100%');
    assert.equal(await page.locator('#done').isVisible(), true);
  });
});

test('all done: the time is worded as minutes only, hours only, or both, with singular units', async () => {
  const cases = [[[45], '45 minutes'], [[1], '1 minute'], [[60], '1 hour'], [[120, 60], '3 hours'], [[60, 1], '1 hour and 1 minute'], [[30, 30, 45], '1 hour and 45 minutes']];
  for (const [mins, want] of cases) {
    await withPage({ initial: doc(mins.map((m, i) => R('r' + i, 'r' + i, m))) }, async (page) => {
      await doneAll(page, mins.length);
      assert.equal(await popup(page), `Peter finished all of his assignments in ${want}`, mins.join('+'));
    });
  }
});

test('all done: only a click that finishes the list opens it; loading, deleting and edits do not', async () => {
  await withPage({ initial: doc([R('a', 'a', 30, { status: 2 }), R('b', 'b', 30, { status: 2 })]) }, async (page) => {
    assert.equal(await popup(page), null, 'a finished list does not announce itself on open');
  });
  const rows = [R('a', 'a', 30, { status: 2 }), R('b', 'b', 30, { status: 1 })];
  await withPage({ initial: doc(rows) }, async (page) => {
    await page.hover('.row:nth-child(2)');
    await page.click('.row:nth-child(2) .rm'); // the only open row goes away: everything left is done, nobody checked it off
    assert.equal(await pct(page), '100%');
    assert.equal(await popup(page), null, 'deleting is not checking off');
    await page.click('.row .dv');
    await page.fill('.row .dh', '1');
    await page.keyboard.press('Enter');
    assert.equal(await popup(page), null, 'editing is not checking off');
  });
});

test('all done: it comes back each time the last row is finished again, and counts the new duration', async () => {
  await withPage({ initial: doc([R('a', 'a', 30), R('b', 'b', 30)]) }, async (page) => {
    await doneAll(page, 2);
    assert.equal(await popup(page), 'Peter finished all of his assignments in 1 hour');
    await page.keyboard.press('Escape');
    await page.click('.row:nth-child(2) .st'); // back to not started
    assert.equal(await popup(page), null);
    await page.click('.row .dv');
    await page.fill('.row .dm', '45'); // first row edited to 45 min
    await page.keyboard.press('Enter');
    await page.click('.row:nth-child(2) .st');
    await page.click('.row:nth-child(2) .st');
    assert.equal(await popup(page), 'Peter finished all of his assignments in 1 hour and 15 minutes');
  });
});

test('all done: an unfinished draft row does not hold the popup back or add time', async () => {
  await withPage({ initial: doc([R('a', 'a', 25)]) }, async (page) => {
    await page.click('#add');
    await page.keyboard.type('Draft');
    await page.keyboard.press('Enter');
    await page.keyboard.press('Escape'); // draft stays, with no duration
    await page.click('.row:nth-child(1) .st');
    await page.click('.row:nth-child(1) .st');
    assert.equal(await popup(page), 'Peter finished all of his assignments in 25 minutes');
  });
});

test('all done: with times on, the total is the time really spent', async () => {
  await withPage({ initial: doc([R('a', 'a', 60), R('b', 'b', 60)], { times: true }), now: [9, 0] }, async (page) => {
    await page.click('.row:nth-child(1) .st');   // in progress at 9:00
    await setNow(page, 9, 40);
    await page.click('.row:nth-child(1) .st');   // done at 9:40: 40 min, planned 60
    await page.click('.row:nth-child(2) .st');   // in progress at 9:40
    await setNow(page, 10, 25);
    await page.click('.row:nth-child(2) .st');   // done at 10:25: 45 min
    assert.equal(await popup(page), 'Peter finished all of his assignments in 1 hour and 25 minutes');
  });
});

test('all done: closes with the X, Esc, or a click outside, but not a click on the message', async () => {
  const finish = async (page) => { await doneAll(page, 1); assert.notEqual(await popup(page), null); };
  const one = { initial: doc([R('a', 'a', 30)]) };
  await withPage(one, async (page) => {
    await finish(page);
    await page.click('#doneClose');
    assert.equal(await popup(page), null, 'X');
    assert.equal(await page.locator('#done').isVisible(), false);
  });
  await withPage(one, async (page) => {
    await finish(page);
    await page.keyboard.press('Escape');
    assert.equal(await popup(page), null, 'Esc');
  });
  await withPage(one, async (page) => {
    await finish(page);
    await page.click('#doneMsg');
    assert.notEqual(await popup(page), null, 'a click on the message keeps it open');
    await page.mouse.click(40, 400);
    assert.equal(await popup(page), null, 'a click outside');
    assert.equal(await page.$eval('.row .st', (e) => e.dataset.tip), 'Done', 'the closing click did not change the row');
  });
});

test('all done: keyboard focus starts on the close button, cycles between the two buttons, and returns to the row on close', async () => {
  await withPage({ initial: doc([R('a', 'a', 30)]) }, async (page) => {
    const active = () => page.evaluate(() => document.activeElement.id);
    await page.click('.row .st');
    await page.focus('.row .st');
    await page.keyboard.press('Enter'); // done, via the keyboard
    assert.notEqual(await popup(page), null);
    assert.equal(await active(), 'doneClose', 'the safe button first: Enter must not share anything');
    await page.keyboard.press('Tab');
    assert.equal(await active(), 'doneShare');
    await page.keyboard.press('Tab');
    assert.equal(await active(), 'doneClose', 'wraps around, never leaves the popup');
    await page.keyboard.press('Shift+Tab');
    assert.equal(await active(), 'doneShare');
    await page.keyboard.press('Shift+Tab');
    assert.equal(await active(), 'doneClose');
    await page.keyboard.press('Escape');
    assert.equal(await page.evaluate(() => document.activeElement.className.includes('st')), true, 'focus is back on the status button');
  });
});

test('all done: the popup sits over the page and its text is readable', async () => {
  await withPage({ initial: doc([R('a', 'a', 30)]) }, async (page) => {
    await doneAll(page, 1);
    await page.waitForTimeout(350); // let the pop-in animation finish before measuring
    const info = await page.evaluate(() => {
      const top = document.elementFromPoint(window.innerWidth / 2, 20);
      const dlg = document.querySelector('.dlg').getBoundingClientRect();
      const m = document.querySelector('#doneMsg');
      return { overlay: top.id === 'done', centered: Math.abs(dlg.left + dlg.width / 2 - window.innerWidth / 2) < 2 && Math.abs(dlg.top + dlg.height / 2 - window.innerHeight / 2) < 2, color: getComputedStyle(m).color, role: document.querySelector('#done').getAttribute('role') };
    });
    assert.equal(info.overlay, true, 'covers the page, including the progress bar');
    assert.equal(info.centered, true);
    assert.equal(info.role, 'dialog');
    assert.equal(info.color, 'rgb(231, 233, 238)');
    await settle(page);
    assert.equal((await saved(page)).rows[0].status, 2, 'the list is still saved');
  });
});

/* ---------- sharing the result as a picture ---------- */
// Init scripts that stand in for the browser's share sheet and clipboard, and record what the card draws.
const SPY = `(() => {
  window.__s = { texts: [], shares: [], clips: [], clipFail: false, shareFail: null, shareDelay: 0 };
  const ft = CanvasRenderingContext2D.prototype.fillText;
  CanvasRenderingContext2D.prototype.fillText = function (t, ...a) { window.__s.texts.push(String(t)); return ft.call(this, t, ...a); };
  for (const k of ['canShare', 'share', 'clipboard']) Object.defineProperty(navigator, k, { value: undefined, configurable: true });
})();`;
const WITH_SHARE = `(() => {
  Object.defineProperty(navigator, 'canShare', { value: (d) => !!(d && d.files && d.files.length), configurable: true });
  Object.defineProperty(navigator, 'share', { value: async (d) => {
    await new Promise((r) => setTimeout(r, window.__s.shareDelay));
    if (window.__s.shareFail) throw new DOMException('refused', window.__s.shareFail);
    window.__s.shares.push({ files: d.files, text: d.text });
  }, configurable: true });
})();`;
const WITH_CLIPBOARD = `(() => {
  Object.defineProperty(navigator, 'clipboard', { value: { write: async (items) => {
    const f = window.__s.clipFail;
    if (f === true || (f === 'multi' && items[0].types.length > 1)) throw new DOMException('refused', 'NotAllowedError');
    window.__s.clips.push(items);
  } }, configurable: true });
})();`;
const two = [R('a', 'Chemistry lab report', 50), R('b', 'Secret essay', 40)];
const finishTwo = async (page) => { await doneAll(page, 2); await page.waitForTimeout(150); }; // the card is drawn as the popup opens
const clickShare = async (page) => { await page.click('#doneShare'); await page.waitForTimeout(200); };
const shareTip = (page) => page.evaluate(() => { const t = document.querySelector('#tip'); return t.classList.contains('show') ? t.textContent : null; });
const shareState = (page) => page.$eval('#doneShare', (b) => ({ tip: b.dataset.tip, label: b.getAttribute('aria-label'), ok: b.classList.contains('ok'), bad: b.classList.contains('bad') }));
const counts = (page) => page.evaluate(() => ({ shares: window.__s.shares.length, clips: window.__s.clips.length, downloads: window.__db.downloads.length }));
// Decode the picture that went out by one route, in the page, and report what it is.
const picture = (page, via) => page.evaluate(async (v) => {
  const s = window.__s;
  const blob = v === 'share' ? s.shares[0].files[0] : v === 'clip' ? await s.clips[0][0].getType('image/png') : window.__db.downloads[0].data;
  const bmp = await createImageBitmap(blob);
  const c = document.createElement('canvas');
  c.width = bmp.width; c.height = bmp.height;
  const x = c.getContext('2d');
  x.drawImage(bmp, 0, 0);
  const d = x.getImageData(0, 0, c.width, c.height).data;
  let green = 0;
  for (let i = 0; i < d.length; i += 4 * 97) if (d[i + 1] > 150 && d[i] < 120 && d[i + 1] > d[i] + 50) green++;
  return { w: bmp.width, h: bmp.height, type: blob.type, size: blob.size, corner: Array.from(x.getImageData(4, 4, 1, 1).data), green, name: blob.name };
}, via);

test('share: a small icon-only button sits beside the close button, with a tooltip', async () => {
  await withPage({ initial: doc(two), init: SPY }, async (page) => {
    await finishTwo(page);
    const info = await page.evaluate(() => {
      const s = document.querySelector('#doneShare'), c = document.querySelector('#doneClose');
      const a = s.getBoundingClientRect(), b = c.getBoundingClientRect();
      return { w: a.width, h: a.height, left: a.right <= b.left, sameRow: Math.abs(a.top - b.top) < 1, text: s.textContent.trim(), svg: !!s.querySelector('svg'), tip: s.dataset.tip, label: s.getAttribute('aria-label'), closeTip: c.dataset.tip };
    });
    assert.ok(info.w <= 28 && info.h <= 28, `small: ${info.w}x${info.h}`);
    assert.equal(info.left, true, 'left of the close button');
    assert.equal(info.sameRow, true);
    assert.equal(info.text, '', 'an icon, no words');
    assert.equal(info.svg, true);
    assert.deepEqual([info.tip, info.label, info.closeTip], ['Share', 'Share', 'Close']);
    await page.hover('#doneShare');
    await page.waitForTimeout(1100);
    assert.equal(await shareTip(page), 'Share');
  });
});

test('share: where the page may use the share sheet, the picture goes there with the sentence', async () => {
  await withPage({ initial: doc(two), init: SPY + WITH_SHARE + WITH_CLIPBOARD }, async (page) => {
    await finishTwo(page);
    await clickShare(page);
    assert.deepEqual(await counts(page), { shares: 1, clips: 0, downloads: 0 }, 'the share sheet only');
    const sent = await page.evaluate(() => ({ text: window.__s.shares[0].text, n: window.__s.shares[0].files.length }));
    assert.equal(sent.n, 1);
    assert.equal(sent.text, 'Peter finished all of his assignments in 1 hour and 30 minutes');
    const pic = await picture(page, 'share');
    assert.deepEqual([pic.name, pic.type], ['assignments-done.png', 'image/png']);
    assert.deepEqual([pic.w, pic.h], [2400, 1260]);
    assert.equal(await shareTip(page), 'Shared', 'the result shows on the button');
    assert.deepEqual(await shareState(page), { tip: 'Shared', label: 'Shared', ok: true, bad: false });
    assert.equal(await page.$eval('#shareStatus', (e) => e.textContent), 'Shared', 'and is announced');
    await page.waitForTimeout(2400);
    assert.deepEqual(await shareState(page), { tip: 'Share', label: 'Share', ok: false, bad: false }, 'the button goes back');
    assert.equal(await shareTip(page), null);
  });
});

test('share: closing the share sheet changes nothing and falls back to nothing', async () => {
  await withPage({ initial: doc(two), init: SPY + WITH_SHARE + WITH_CLIPBOARD }, async (page) => {
    await finishTwo(page);
    await page.evaluate(() => { window.__s.shareFail = 'AbortError'; });
    await clickShare(page);
    assert.deepEqual(await counts(page), { shares: 0, clips: 0, downloads: 0 });
    assert.equal(await shareTip(page), null, 'backing out is not an error');
    assert.equal((await shareState(page)).tip, 'Share');
  });
});

test('share: a share sheet that refuses the page falls through to the clipboard', async () => {
  await withPage({ initial: doc(two), init: SPY + WITH_SHARE + WITH_CLIPBOARD }, async (page) => {
    await finishTwo(page);
    await page.evaluate(() => { window.__s.shareFail = 'NotAllowedError'; });
    await clickShare(page);
    assert.deepEqual(await counts(page), { shares: 0, clips: 1, downloads: 0 });
  });
});

test('share: without a share sheet the picture and the sentence are copied to the clipboard', async () => {
  await withPage({ initial: doc(two), init: SPY + WITH_CLIPBOARD, now: [14, 5] }, async (page) => {
    await finishTwo(page);
    await clickShare(page);
    assert.deepEqual(await counts(page), { shares: 0, clips: 1, downloads: 0 });
    const types = await page.evaluate(() => Array.from(window.__s.clips[0][0].types).sort());
    assert.deepEqual(types, ['image/png', 'text/plain']);
    const line = await page.evaluate(async () => (await (await window.__s.clips[0][0].getType('text/plain')).text()));
    assert.equal(line, 'Peter finished all of his assignments in 1 hour and 30 minutes');
    const pic = await picture(page, 'clip');
    assert.deepEqual([pic.type, pic.w, pic.h], ['image/png', 2400, 1260]);
    assert.deepEqual(pic.corner.slice(0, 3), [19, 21, 26], "the app's own background");
    assert.ok(pic.green > 40, `the green badge, time and bar are drawn (${pic.green})`);
    assert.ok(pic.size < 600 * 1024, `light enough to paste (${pic.size} bytes)`);
    assert.equal(await shareTip(page), 'Image copied');
    assert.equal((await shareState(page)).ok, true);
  });
});

test('share: a clipboard that takes only the picture still gets it', async () => {
  await withPage({ initial: doc(two), init: SPY + WITH_CLIPBOARD }, async (page) => {
    await finishTwo(page);
    await page.evaluate(() => { window.__s.clipFail = 'multi'; });
    await clickShare(page);
    assert.deepEqual(await counts(page), { shares: 0, clips: 1, downloads: 0 });
    assert.deepEqual(await page.evaluate(() => Array.from(window.__s.clips[0][0].types)), ['image/png']);
    assert.equal(await shareTip(page), 'Image copied');
  });
});

test('share: when the clipboard refuses, the picture is offered as a PNG download', async () => {
  await withPage({ initial: doc(two), init: SPY + WITH_CLIPBOARD }, async (page) => {
    await finishTwo(page);
    await page.evaluate(() => { window.__s.clipFail = true; });
    await clickShare(page);
    assert.deepEqual(await counts(page), { shares: 0, clips: 0, downloads: 1 });
    assert.equal(await page.evaluate(() => window.__db.downloads[0].filename), 'assignments-done.png');
    const pic = await picture(page, 'download');
    assert.deepEqual([pic.w, pic.h], [2400, 1260]);
    assert.equal(await shareTip(page), 'Image saved');
  });
});

test('share: with no share sheet and no clipboard it saves the picture', async () => {
  await withPage({ initial: doc(two), init: SPY }, async (page) => {
    await finishTwo(page);
    await clickShare(page);
    assert.deepEqual(await counts(page), { shares: 0, clips: 0, downloads: 1 });
  });
});

test('share: a declined save is quiet, a busy one says to retry, and a dead end says so and recovers', async () => {
  await withPage({ initial: doc(two), init: SPY }, async (page) => {
    await finishTwo(page);
    await page.evaluate(() => { window.__db.downloadFail = 'declined'; });
    await clickShare(page);
    assert.equal(await shareTip(page), null, 'declining the confirmation is not an error');
    assert.equal((await shareState(page)).bad, false);
    await page.evaluate(() => { window.__db.downloadFail = 'rate_limited'; });
    await clickShare(page);
    assert.equal(await shareTip(page), 'Try again in a moment');
    await page.waitForTimeout(2400);
    await page.evaluate(() => { window.__db.downloadFail = null; window.__db.noDownloads = true; });
    await clickShare(page);
    assert.equal(await shareTip(page), 'Could not share');
    assert.deepEqual(await shareState(page), { tip: 'Could not share', label: 'Could not share', ok: false, bad: true });
    await page.evaluate(() => { window.__db.noDownloads = false; });
    await page.waitForTimeout(2400);
    await clickShare(page);
    assert.equal(await shareTip(page), 'Image saved', 'the button still works afterwards');
    assert.equal(await page.evaluate(() => window.__db.downloads.length), 1);
  });
});

test('share: a double click sends the picture once', async () => {
  await withPage({ initial: doc(two), init: SPY + WITH_SHARE }, async (page) => {
    await finishTwo(page);
    await page.evaluate(() => { window.__s.shareDelay = 400; });
    await page.dblclick('#doneShare');
    await page.waitForTimeout(800);
    assert.equal((await counts(page)).shares, 1);
  });
});

test('share: the picture says how long, how many and when, and never names an assignment', async () => {
  await withPage({ initial: doc(two), init: SPY + WITH_CLIPBOARD, now: [14, 5] }, async (page) => {
    await finishTwo(page);
    const texts = await page.evaluate(() => window.__s.texts);
    assert.deepEqual(texts.slice(0, 3), ['Peter finished all of his assignments in', '1 hour and 30 minutes', texts[2]]);
    assert.match(texts[2], /^2 assignments · .*October.*5.*2026$/);
    assert.equal(texts[3], '100%');
    assert.doesNotMatch(texts.join(' | '), /Chemistry|Secret|lab report|essay/i);
  });
  await withPage({ initial: doc([R('a', 'Only one', 45)]), init: SPY }, async (page) => {
    await doneAll(page, 1);
    await page.waitForTimeout(150);
    const texts = await page.evaluate(() => window.__s.texts);
    assert.equal(texts[1], '45 minutes');
    assert.match(texts[2], /^1 assignment · /, 'singular for one');
  });
});

test('share: the button works from the keyboard', async () => {
  await withPage({ initial: doc(two), init: SPY + WITH_CLIPBOARD }, async (page) => {
    await finishTwo(page);
    await page.keyboard.press('Tab'); // close -> share
    assert.equal(await page.evaluate(() => document.activeElement.id), 'doneShare');
    await page.keyboard.press('Enter');
    await page.waitForTimeout(200);
    assert.equal((await counts(page)).clips, 1);
    assert.notEqual(await popup(page), null, 'sharing leaves the popup open');
    await page.keyboard.press('Escape');
    assert.equal(await popup(page), null);
    assert.deepEqual(await shareState(page), { tip: 'Share', label: 'Share', ok: false, bad: false }, 'closing resets the button');
  });
});

const ALL_COLS = { cols: { subject: true, due: true, type: true } };

test('menu: the hamburger opens a drop-down that closes on a second click, an outside click, Esc, or tabbing away', async () => {
  await withPage({}, async (page) => {
    const open = () => page.locator('#menuPop').isVisible();
    assert.equal(await page.getAttribute('#menu', 'aria-expanded'), 'false');
    await page.click('#menu');
    assert.equal(await open(), true);
    assert.equal(await page.getAttribute('#menu', 'aria-expanded'), 'true');
    await page.click('#menu');
    assert.equal(await open(), false, 'the hamburger closes it again');
    await page.click('#menu');
    await page.mouse.click(500, 400);
    assert.equal(await open(), false, 'an outside click closes it');
    await page.click('#menu');
    await page.keyboard.press('Escape');
    assert.equal(await open(), false, 'Esc closes it');
    assert.equal(await page.evaluate(() => document.activeElement.id), 'menu', 'and focus returns to the hamburger');
    await page.click('#menu');
    await page.click('#colSubject');
    await page.click('#colDue');
    assert.equal(await open(), true, 'it stays open while several toggles are changed');
    await page.focus('#times'); // the last item while chaining is hidden
    await page.keyboard.press('Tab');
    assert.equal(await open(), false, 'tabbing out of it closes it');
  });
});

test('menu: five icon-only toggles, each with a tip; chaining only while times are on; reload stays last in the header', async () => {
  await withPage({}, async (page) => {
    await page.click('#menu');
    for (const [id, tip] of [['#colSubject', 'subject'], ['#colDue', 'due date'], ['#colType', 'assignment type']]) {
      assert.equal((await page.textContent(id)).trim(), '', 'an icon, no words');
      assert.equal(await page.locator(`${id} svg`).count(), 1);
      assert.equal(await page.getAttribute(id, 'data-tip'), `Show ${tip}`);
      assert.equal(await page.getAttribute(id, 'aria-pressed'), 'false');
      await page.click(id);
      assert.equal(await page.getAttribute(id, 'data-tip'), `Hide ${tip}`);
      assert.equal(await page.getAttribute(id, 'aria-label'), `Hide ${tip}`);
      assert.equal(await page.getAttribute(id, 'aria-pressed'), 'true');
    }
    assert.equal(await page.locator('#chain').isVisible(), false, 'chaining only matters while times are shown');
    await page.click('#times');
    assert.equal(await page.locator('#chain').isVisible(), true);
    assert.equal(await page.$eval('.hd', (h) => h.lastElementChild.id), 'reload');
    const box = async (sel) => (await page.locator(sel).boundingBox());
    const hb = await box('#menu'), pb = await box('#menuPop');
    assert.ok(pb.y > hb.y + hb.height - 1, 'the drop-down sits under the hamburger');
    assert.ok(Math.abs((pb.x + pb.width) - (hb.x + hb.width)) <= 6, 'and lines up with its right edge');
  });
});

test('menu: the version sits quietly at its foot', async () => {
  await withPage({}, async (page) => {
    await page.click('#menu');
    assert.equal(await page.locator('#ver').isVisible(), true);
    assert.match((await page.textContent('#ver')).trim(), /^v\d+\.\d+\.\d+$/);
    assert.equal(await page.$eval('#menuPop', (m) => m.lastElementChild.id), 'ver', 'last in the menu');
  });
});

test('columns: hidden until switched on, then shown left to right as subject, due date, type after the name', async () => {
  const rows = [R('a', 'One', 30, { subject: 'Math', due: '2026-10-14', type: 'Quiz' })];
  await withPage({ initial: doc(rows) }, async (page) => {
    for (const c of ['.cs', '.cd', '.ct']) assert.equal(await page.locator(`.row ${c}`).isVisible(), false, `${c} is hidden by default`);
    await toggle(page, '#colSubject');
    assert.equal(await page.locator('.row .cs').isVisible(), true);
    assert.equal(await page.locator('.row .cd').isVisible(), false);
    assert.equal(await page.inputValue('.row .sbi'), 'Math');
    await toggle(page, '#colDue');
    assert.equal(await page.inputValue('.row .ddi'), '2026-10-14');
    await toggle(page, '#colType');
    assert.equal(await page.inputValue('.row .tyi'), 'Quiz');
    const lefts = await page.$$eval('.row .nm, .row .cs, .row .cd, .row .ct, .row .du', (els) => els.map((e) => e.getBoundingClientRect().left));
    assert.deepEqual([...lefts].sort((a, b) => a - b), lefts, 'name, subject, due date, type, duration');
    await toggle(page, '#colSubject');
    assert.equal(await page.locator('.row .cs').isVisible(), false, 'switching off hides it again');
    await settle(page);
    assert.deepEqual((await saved(page)).cols, { subject: false, due: true, type: true });
  });
});

test('columns: subject and type are edited in place, the due date with its date input, and all of it is saved', async () => {
  await withPage({ initial: doc([R('a', 'One', 30), R('b', 'Two', 20)], ALL_COLS) }, async (page) => {
    await page.click('.row:nth-child(1) .cs');
    await page.keyboard.type('  Math ');
    await page.keyboard.press('Enter');
    await page.click('.row:nth-child(1) .ct');
    await page.keyboard.type('Quiz');
    await page.keyboard.press('Tab');
    await page.fill('.row:nth-child(1) .ddi', '2026-10-14');
    await settle(page);
    let d = await saved(page);
    assert.deepEqual(d.rows.map((r) => [r.subject, r.due, r.type]), [['Math', '2026-10-14', 'Quiz'], ['', null, '']], 'text is trimmed; rows without values stay empty');
    assert.deepEqual(d.cols, { subject: true, due: true, type: true });
    assert.equal(await page.inputValue('.row:nth-child(1) .sbi'), 'Math');

    await page.click('.row:nth-child(1) .cs');
    await page.keyboard.type('zzz');
    await page.keyboard.press('Escape');
    assert.equal(await page.inputValue('.row:nth-child(1) .sbi'), 'Math', 'Esc cancels the edit');
    await page.click('.row:nth-child(1) .cs');
    await page.keyboard.press('Control+A');
    await page.keyboard.press('Backspace');
    await page.keyboard.press('Enter');
    await page.fill('.row:nth-child(1) .ddi', '');
    await settle(page);
    d = await saved(page);
    assert.deepEqual([d.rows[0].subject, d.rows[0].due, d.rows[0].type], ['', null, 'Quiz'], 'text and date can be emptied again');
    assert.equal(await page.locator('.row:nth-child(1) .ddi.empty').count(), 1);
  });
});

test('columns: a second viewer sees the same choices and values; an old document opens with every column hidden', async () => {
  const rows = [R('a', 'One', 30, { subject: 'Math', due: '2026-10-14', type: 'Quiz' })];
  await withPage({ initial: doc(rows, { cols: { subject: true, due: false, type: true } }) }, async (page) => {
    assert.deepEqual(await page.$$eval('.row .cs, .row .cd, .row .ct', (els) => els.map((e) => e.offsetParent !== null)), [true, false, true]);
    await toggle(page, '#colDue');
    await settle(page);
    const stored = await saved(page);
    const { ctx, page: other } = await openPage(browser, { initial: { 'tracker/list': stored } });
    try {
      assert.deepEqual(await other.$$eval('.row .cs, .row .cd, .row .ct', (els) => els.map((e) => e.offsetParent !== null)), [true, true, true]);
      assert.deepEqual(await other.$$eval('.row .sbi, .row .ddi, .row .tyi', (els) => els.map((e) => e.value)), ['Math', '2026-10-14', 'Quiz']);
    } finally { await ctx.close(); }
  });
  const old = { 'tracker/list': { v: 1, times: false, chain: true, rows: [{ id: 'a', name: 'Old', mins: 30, status: 1, start: null }] } };
  await withPage({ initial: old }, async (page) => {
    assert.deepEqual(await names(page), ['Old']);
    for (const c of ['.cs', '.cd', '.ct']) assert.equal(await page.locator(`.row ${c}`).isVisible(), false);
    await toggle(page, '#colType');
    await settle(page);
    const d = await saved(page);
    assert.deepEqual([d.rows[0].subject, d.rows[0].due, d.rows[0].type], ['', null, ''], 'the old row gains empty fields');
    assert.deepEqual(d.cols, { subject: false, due: false, type: true });
  });
});

test('columns: a new row starts empty; subject and type do not make a row finished, and an unfinished row is not saved', async () => {
  await withPage({ initial: doc([R('a', 'One', 30)], ALL_COLS) }, async (page) => {
    await page.click('#add');
    assert.deepEqual(await page.$$eval('.row:nth-child(2) .sbi, .row:nth-child(2) .ddi, .row:nth-child(2) .tyi', (els) => els.map((e) => e.value)), ['', '', '']);
    await page.click('.row:nth-child(2) .cs');
    await page.keyboard.type('Math');
    await page.keyboard.press('Enter');
    await settle(page);
    assert.equal((await saved(page)).rows.length, 1, 'no name and duration yet: not saved');
  });
});

test('columns: a row can still be dragged from the subject cell, without editing it', async () => {
  const rows = [R('a', 'a', 30, { subject: 'x' }), R('b', 'b', 30), R('c', 'c', 30)];
  await withPage({ initial: doc(rows, { cols: { subject: true, due: false, type: false } }) }, async (page) => {
    const a = await page.locator('.row:nth-child(1) .cs').boundingBox();
    const c = await page.locator('.row:nth-child(3)').boundingBox();
    await page.mouse.move(a.x + a.width / 2, a.y + a.height / 2);
    await page.mouse.down();
    await page.mouse.move(a.x + a.width / 2, a.y + 14, { steps: 4 });
    await page.mouse.move(a.x + a.width / 2, c.y + c.height / 2, { steps: 10 });
    await page.mouse.up();
    await page.waitForTimeout(250);
    assert.deepEqual(await names(page), ['b', 'c', 'a']);
    assert.equal(await page.evaluate(() => document.activeElement.tagName), 'BODY', 'nothing is being edited');
  });
});

test('columns: empty subject and type show the grey placeholders "Subject" and "Assignment type", which fit and go away once typed', async () => {
  await withPage({ initial: doc([R('a', 'One', 30)], ALL_COLS) }, async (page) => {
    assert.equal(await page.getAttribute('.row .sbi', 'placeholder'), 'Subject');
    assert.equal(await page.getAttribute('.row .tyi', 'placeholder'), 'Assignment type');
    const ph = await page.$$eval('.row .sbi, .row .tyi, .row .nmi', (els) => els.map((i) => {
      const cs = getComputedStyle(i), c = document.createElement('span');
      c.style.cssText = `position:absolute;visibility:hidden;white-space:nowrap;font:${cs.font}`;
      c.textContent = i.placeholder;
      document.body.appendChild(c);
      const need = c.getBoundingClientRect().width;
      c.remove();
      return { need: Math.ceil(need), have: Math.floor(i.getBoundingClientRect().width), color: getComputedStyle(i, '::placeholder').color };
    }));
    for (const p of ph) assert.ok(p.have >= p.need, `placeholder fits (${p.need}px in ${p.have}px)`);
    assert.equal(ph[0].color, ph[2].color, 'subject has the same grey as the assignment name');
    assert.equal(ph[1].color, ph[2].color, 'type has the same grey as the assignment name');
    await page.click('.row .cs');
    await page.keyboard.type('Math');
    assert.equal(await page.$eval('.row .sbi', (i) => i.matches(':placeholder-shown')), false, 'typing replaces it');
    await page.keyboard.press('Enter');
    await page.click('.row .cs');
    await page.keyboard.press('Control+A');
    await page.keyboard.press('Backspace');
    await page.keyboard.press('Enter');
    assert.equal(await page.$eval('.row .sbi', (i) => i.matches(':placeholder-shown')), true, 'and it comes back when emptied');
  });
});

/* ---------- subtasks ---------- */
const S = (id, name, status = 0) => ({ id, name, status });
const subNames = (page, n = 1) => page.$$eval(`.row:nth-child(${n}) .sni`, (els) => els.map((e) => e.value));
const subTips = (page, n = 1) => page.$$eval(`.row:nth-child(${n}) .sst`, (els) => els.map((e) => e.dataset.tip));
const opacity = (page, sel) => page.$eval(sel, (e) => getComputedStyle(e).opacity);
const rowTip = (page, n = 1) => page.getAttribute(`.row:nth-child(${n}) .st`, 'data-tip');

test('subtasks: a caret beside the x on hover opens the subtasks; Enter adds the next, Enter on an empty one ends', async () => {
  await withPage({ initial: doc([R('a', 'Essay', 60), R('b', 'Other', 30)]) }, async (page) => {
    assert.equal(await page.$eval('.row:nth-child(1) .ln', (e) => e.lastElementChild.className), 'ex', 'the caret ends the task line');
    const [exBox, rmBox] = [await page.locator('.row:nth-child(1) .ex').boundingBox(), await page.locator('.row:nth-child(1) .rm').boundingBox()];
    assert.ok(rmBox.x > exBox.x && rmBox.x - (exBox.x + exBox.width) < 12, 'the x comes right after the caret');
    assert.equal(await opacity(page, '.row:nth-child(1) .ex'), '0', 'hidden until hover');
    await page.hover('.row:nth-child(1) .nm');
    assert.equal(await opacity(page, '.row:nth-child(1) .ex'), '1');
    assert.equal(await page.getAttribute('.row:nth-child(1) .ex', 'aria-expanded'), 'false');
    assert.equal(await page.locator('.row:nth-child(1) .subs').isVisible(), false);
    await page.click('.row:nth-child(1) .ex');
    assert.equal(await page.locator('.row:nth-child(1) .subs').isVisible(), true);
    assert.equal(await page.getAttribute('.row:nth-child(1) .ex', 'aria-expanded'), 'true');
    assert.equal(await page.evaluate(() => document.activeElement.className), 'sni', 'a first subtask is ready to type');
    assert.equal(await page.getAttribute('.row:nth-child(1) .sni', 'placeholder'), 'Subtask');
    await page.keyboard.type('Outline');
    await page.keyboard.press('Enter');
    await page.keyboard.type('Draft');
    await page.keyboard.press('Enter');
    assert.deepEqual(await subNames(page), ['Outline', 'Draft', '']);
    await page.keyboard.press('Enter'); // empty: ends the list
    assert.deepEqual(await subNames(page), ['Outline', 'Draft']);
    assert.equal(await page.evaluate(() => document.activeElement.matches('input')), false);
    assert.equal(await page.locator('.row:nth-child(2) .subs').isVisible(), false, 'other tasks stay closed');
    // an unfinished task with subtasks always shows them: no caret
    assert.equal(await page.locator('.row:nth-child(1) .ex').isVisible(), false);
    assert.equal(await rowTip(page), 'Not started', 'adding subtasks starts nothing');
    await settle(page);
    const s = await saved(page);
    assert.deepEqual(s.rows[0].subs, [{ id: s.rows[0].subs[0].id, name: 'Outline', status: 0 }, { id: s.rows[0].subs[1].id, name: 'Draft', status: 0 }]);
    assert.equal('subs' in s.rows[1], false);
    // Enter in the middle adds right below; the + adds at the end
    await page.click('.row:nth-child(1) .sub:nth-child(1) .snm');
    await page.keyboard.press('Enter');
    await page.keyboard.type('Sources');
    await page.keyboard.press('Escape');
    assert.deepEqual(await subNames(page), ['Outline', 'Draft'], 'Esc drops a draft');
    await page.click('.row:nth-child(1) .sub:nth-child(1) .snm');
    await page.keyboard.press('Enter');
    await page.keyboard.type('Sources');
    await page.keyboard.press('Tab');
    assert.deepEqual(await subNames(page), ['Outline', 'Sources', 'Draft']);
    assert.equal(await page.locator('.row:nth-child(1) .sadd').isVisible(), true, 'shown while the keyboard is in the task');
    await page.evaluate(() => document.activeElement.blur());
    await page.mouse.move(1000, 690); // off the task: the add bar takes no room
    assert.equal(await page.locator('.row:nth-child(1) .sadd').isVisible(), false);
    await page.click('.row:nth-child(1) .sub:nth-child(1) .sst');
    await page.click('.row:nth-child(1) .sub:nth-child(1) .sst');
    await page.click('.row:nth-child(1) .sub:nth-child(1) .sst');
    await page.mouse.move(1000, 690);
    assert.equal(await page.locator('.row:nth-child(1) .sadd').isVisible(), false, 'a clicked button does not hold it open');
    const [rowBox, lastSub] = [await page.locator('.row:nth-child(1)').boundingBox(), await page.locator('.row:nth-child(1) .sub:last-child').boundingBox()];
    assert.ok(rowBox.y + rowBox.height - (lastSub.y + lastSub.height) <= 4, 'not hovered: the task ends at its last subtask');
    await page.hover('.row:nth-child(1) .nm');
    assert.equal(await page.locator('.row:nth-child(1) .sadd').isVisible(), true, 'the add bar shows while the task is hovered');
    const [bar, list] = [await page.locator('.row:nth-child(1) .sadd').boundingBox(), await page.locator('.row:nth-child(1) .sbl').boundingBox()];
    assert.ok(Math.abs(bar.width - list.width) < 1 && bar.height === 22, 'a small full-width bar, like the one under the list');
    assert.equal(await page.$eval('.row:nth-child(1) .sadd', (e) => getComputedStyle(e).borderTopStyle), 'dashed');
    await page.click('.row:nth-child(1) .sadd');
    await page.keyboard.type('Proofread');
    await page.keyboard.press('Enter');
    await page.keyboard.press('Escape');
    assert.deepEqual(await subNames(page), ['Outline', 'Sources', 'Draft', 'Proofread']);
  });
});

test('subtasks: a named subtask keeps its name, Esc undoes an edit, the x deletes one', async () => {
  await withPage({ initial: doc([R('a', 'Essay', 60, { subs: [S('x', 'Outline'), S('y', 'Draft')] })]) }, async (page) => {
    await page.click('.sub:nth-child(1) .snm');
    await page.keyboard.press('Control+A');
    await page.keyboard.press('Backspace');
    await page.keyboard.press('Tab');
    assert.deepEqual(await subNames(page), ['Outline', 'Draft']);
    await page.click('.sub:nth-child(2) .snm');
    await page.keyboard.type(' two');
    await page.keyboard.press('Escape');
    assert.deepEqual(await subNames(page), ['Outline', 'Draft']);
    assert.equal(await opacity(page, '.sub:nth-child(1) .srm'), '0');
    await page.hover('.sub:nth-child(1) .snm');
    assert.equal(await opacity(page, '.sub:nth-child(1) .srm'), '1');
    assert.equal(await opacity(page, '.row > .rm'), '1', 'the task x shows while anywhere on the task is hovered');
    const [row, rm] = [await page.locator('.row').boundingBox(), await page.locator('.row > .rm').boundingBox()];
    assert.ok(rm.height > 70 && Math.abs(row.y + row.height / 2 - (rm.y + rm.height / 2)) < 1, 'the x box spans the task and its subtasks');
    await page.click('.sub:nth-child(1) .srm');
    assert.deepEqual(await subNames(page), ['Draft']);
    await settle(page);
    assert.deepEqual((await saved(page)).rows[0].subs.map((x) => x.name), ['Draft']);
  });
});

test('subtasks drive the task: one started starts it, the last one done finishes it and folds them away', async () => {
  const initial = doc([R('a', 'Essay', 60, { subs: [S('x', 'Outline'), S('y', 'Draft')] })], { times: true });
  await withPage({ initial, now: [20, 0] }, async (page) => {
    assert.equal(await page.locator('.subs').isVisible(), true);
    await page.click('.sub:nth-child(1) .sst');
    assert.deepEqual(await subTips(page), ['In progress', 'Not started']);
    assert.equal(await rowTip(page), 'In progress');
    assert.equal(await page.textContent('.row .sv'), '8:00 PM', 'the task start is recorded as for a status click');
    await setNow(page, 20, 45);
    await page.click('.sub:nth-child(1) .sst');
    assert.equal(await rowTip(page), 'In progress');
    await page.click('.sub:nth-child(2) .sst');
    await page.click('.sub:nth-child(2) .sst');
    assert.equal(await rowTip(page), 'Done');
    assert.equal(await page.textContent('.row .dv'), '45 min', 'the end is recorded as for a status click');
    assert.equal(await page.locator('#done').isVisible(), true, 'finishing the list through a subtask shows the popup');
    await page.keyboard.press('Escape');
    assert.equal(await page.locator('.subs').isVisible(), false, 'a done task folds its subtasks away');
    await settle(page);
    const r = (await saved(page)).rows[0];
    assert.deepEqual([r.status, r.start, r.mins, r.subs.map((x) => x.status)], [2, H(20), 45, [2, 2]]);
  });
});

test('subtasks: the caret reopens a done task; reopening a subtask puts the task back in progress', async () => {
  await withPage({ initial: doc([R('a', 'Essay', 60, { status: 2, subs: [S('x', 'Outline', 2), S('y', 'Draft', 2)] })]) }, async (page) => {
    assert.equal(await page.locator('.subs').isVisible(), false);
    await page.hover('.row .nm');
    assert.equal(await page.getAttribute('.row .ex', 'data-tip'), 'Show subtasks');
    await page.click('.row .ex');
    assert.equal(await page.locator('.subs').isVisible(), true);
    assert.deepEqual(await subNames(page), ['Outline', 'Draft'], 'no draft when there are subtasks to show');
    assert.equal(await page.getAttribute('.row .ex', 'data-tip'), 'Hide subtasks');
    await page.click('.row .ex');
    assert.equal(await page.locator('.subs').isVisible(), false, 'the caret hides them again');
    await page.click('.row .ex');
    await page.click('.sub:nth-child(2) .sst'); // done -> not started
    assert.equal(await rowTip(page), 'In progress');
    assert.equal(await page.locator('.subs').isVisible(), true);
    assert.equal(await page.locator('.row .ex').isVisible(), false, 'an unfinished task with subtasks has no caret');
    assert.equal(await page.locator('#done').isVisible(), false);
  });
});

test('subtasks: finishing the task by hand finishes them all; un-marking it leaves them alone', async () => {
  await withPage({ initial: doc([R('a', 'Essay', 60, { status: 1, subs: [S('x', 'Outline', 1), S('y', 'Draft')] })]) }, async (page) => {
    await page.click('.row .st');
    assert.equal(await rowTip(page), 'Done');
    assert.equal(await page.locator('.subs').isVisible(), false);
    await page.keyboard.press('Escape'); // the all-done popup
    await page.click('.row .st');
    assert.equal(await rowTip(page), 'Not started');
    assert.equal(await page.locator('.subs').isVisible(), true, 'not done again: the subtasks show');
    assert.deepEqual(await subTips(page), ['Done', 'Done']);
  });
});

test('subtasks: deleting the last open one finishes the task without the popup', async () => {
  await withPage({ initial: doc([R('a', 'Essay', 60, { status: 1, subs: [S('x', 'Outline', 2), S('y', 'Draft')] })]) }, async (page) => {
    await page.hover('.sub:nth-child(2) .snm');
    await page.click('.sub:nth-child(2) .srm');
    assert.equal(await rowTip(page), 'Done');
    assert.equal(await page.locator('#done').isVisible(), false);
  });
});

test('subtasks: which tasks are opened with the caret is remembered on this device', async () => {
  await withPage({ initial: doc([R('a', 'One', 30, { status: 2, subs: [S('x', 'Sub', 2)] }), R('b', 'Two', 30, { status: 2 })]) }, async (page) => {
    await page.hover('.row:nth-child(1) .nm');
    await page.click('.row:nth-child(1) .ex');
    await page.reload();
    await page.waitForTimeout(120);
    assert.equal(await page.locator('.row:nth-child(1) .subs').isVisible(), true);
    assert.equal(await page.locator('.row:nth-child(2) .subs').isVisible(), false);
    assert.deepEqual(JSON.parse(await page.evaluate(() => localStorage.getItem('subsOpen'))), ['a']);
    const doc1 = await saved(page);
    assert.equal(JSON.stringify(doc1).includes('open'), false, 'the open state is not shared');
  });
});

test('subtasks: drag reorders them inside their task', async () => {
  await withPage({ initial: doc([R('a', 'Essay', 60, { subs: [S('x', 'One'), S('y', 'Two'), S('z', 'Three')] }), R('b', 'Other', 30)]) }, async (page) => {
    const one = await page.locator('.sub:nth-child(1) .snm').boundingBox(), three = await page.locator('.sub:nth-child(3)').boundingBox();
    await page.mouse.move(one.x + 40, one.y + one.height / 2);
    await page.mouse.down();
    await page.mouse.move(one.x + 40, one.y + 15, { steps: 4 });
    await page.mouse.move(one.x + 40, three.y + three.height / 2 + 4, { steps: 10 });
    assert.equal(await page.locator('.sub.drag').count(), 1);
    assert.equal(await page.locator('.row.drag').count(), 0, 'the task stays put');
    await page.mouse.up();
    await page.waitForTimeout(250);
    assert.deepEqual(await subNames(page), ['Two', 'Three', 'One']);
    assert.deepEqual(await names(page), ['Essay', 'Other']);
    assert.equal(await page.evaluate(() => document.activeElement.matches('input')), false, 'drag did not start an edit');
    await settle(page);
    assert.deepEqual((await saved(page)).rows[0].subs.map((x) => x.name), ['Two', 'Three', 'One']);
  });
});

test('subtasks: a task with its subtasks open drags as one, and other tasks drag past it', async () => {
  await withPage({ initial: doc([R('a', 'Tall', 60, { subs: [S('x', 'One'), S('y', 'Two'), S('z', 'Three')] }), R('b', 'Two', 30), R('c', 'Three', 30)]) }, async (page) => {
    const line = (n) => page.locator(`.row:nth-child(${n}) .ln`).boundingBox();
    // the last task up over the tall one
    let from = await line(3), to = await line(1);
    await page.mouse.move(from.x + 300, from.y + from.height / 2);
    await page.mouse.down();
    await page.mouse.move(from.x + 300, from.y, { steps: 4 });
    await page.mouse.move(from.x + 300, to.y + 4, { steps: 12 });
    await page.mouse.up();
    await page.waitForTimeout(250);
    assert.deepEqual(await names(page), ['Three', 'Tall', 'Two']);
    // the tall task, by its own line, down past the last one
    from = await line(2);
    const last = await page.locator('.row:nth-child(3)').boundingBox();
    await page.mouse.move(from.x + 300, from.y + from.height / 2);
    await page.mouse.down();
    await page.mouse.move(from.x + 300, from.y + 25, { steps: 4 });
    await page.mouse.move(from.x + 300, last.y + last.height + 60, { steps: 12 });
    await page.mouse.up();
    await page.waitForTimeout(250);
    assert.deepEqual(await names(page), ['Three', 'Two', 'Tall']);
    assert.deepEqual(await subNames(page, 3), ['One', 'Two', 'Three'], 'the subtasks came along');
  });
});
