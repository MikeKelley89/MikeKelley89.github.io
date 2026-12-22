import { readFile, writeFile } from 'node:fs/promises';
import { resolve, sep } from 'node:path';
import puppeteer from 'puppeteer';

// Render the local Astro output at its public URL so PDF links remain usable.
const dist = resolve('dist');
const pageURL = new URL('https://mikekelley89.github.io/training/jira-create-task/');
const browser = await puppeteer.launch(process.env.GITHUB_ACTIONS ? { channel: 'chrome' } : {});
try {
  const page = await browser.newPage();
  await page.setJavaScriptEnabled(false);
  await page.setRequestInterception(true);
  page.on('request', async request => {
    const url = new URL(request.url());
    const document = url.href === pageURL.href;
    const file = resolve(dist, '.' + url.pathname + (document ? 'index.html' : ''));
    if (url.origin !== pageURL.origin || !file.startsWith(dist + sep) ||
        !(document || file.endsWith('.css'))) {
      await request.abort();
      return;
    }
    try {
      const body = await readFile(file);
      await request.respond({ status: 200, contentType: document ? 'text/html; charset=utf-8' : 'text/css', body });
    } catch {
      await request.abort();
    }
  });
  await page.emulateMediaType('print');
  await page.goto(pageURL.href, { waitUntil: 'load' });
  const output = await page.evaluate(async () => {
    await document.fonts.ready;
    const link = document.querySelector('a[download]');
    const card = document.querySelector('.feature-card');
    if (!card || !document.querySelector('h1') || !link ||
        link.getClientRects().length || getComputedStyle(card).backgroundColor === 'rgba(0, 0, 0, 0)' ||
        !getComputedStyle(document.documentElement).getPropertyValue('--ink')) {
      throw new Error('Missing Jira guide content, portfolio styles or print rules');
    }
    return new URL(link.href).pathname;
  });
  if (!/^\/[\w-]+\.pdf$/.test(output)) throw new Error('Invalid guide download path');
  const pdf = Buffer.from(await page.pdf({ preferCSSPageSize: true, printBackground: true, tagged: true }));
  const pages = pdf.toString('latin1').match(/\/Type\s*\/Page\b/g)?.length;
  if (pages !== 2) throw new Error('Check the Jira print layout. Expected two pages, got ' + pages);
  await writeFile(resolve(dist, '.' + output), pdf);
  console.log('Printed ' + output + ' from ' + pageURL.pathname);
} finally {
  await browser.close();
}
