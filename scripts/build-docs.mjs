// Builds the public website in docs/ (served by GitHub Pages) from PRIVACY.md and SUPPORT.md,
// so the App Store privacy policy and support pages never drift from the Markdown.
// Run with `npm run docs`. Handles only the Markdown these files use.
import { readFileSync, writeFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');

const escape = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

function inline(text) {
  return escape(text)
    .replace(/`([^`]+)`/g, '<code>$1</code>')
    .replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>')
    .replace(/(^|[\s(])_([^_]+)_(?=[\s).,;:]|$)/g, '$1<em>$2</em>')
    .replace(/\[([^\]]+)\]\(([^)]+)\)/g, (_, label, href) => {
      const target = href.replace(/^\.\/(PRIVACY|SUPPORT)\.md$/, (m, name) => `${name.toLowerCase()}.html`);
      return `<a href="${target}">${label}</a>`;
    })
    .replace(/\b([\w.+-]+@[\w-]+\.[\w.]+)\b/g, '<a href="mailto:$1">$1</a>');
}

function markdownToHtml(md) {
  const out = [];
  let list = null;
  let paragraph = [];
  const flush = () => {
    if (paragraph.length) out.push(`<p>${inline(paragraph.join(' '))}</p>`);
    paragraph = [];
    if (list) out.push(`</${list}>`);
    list = null;
  };
  for (const line of md.split('\n')) {
    const heading = /^(#{1,3}) (.*)$/.exec(line);
    const bullet = /^- (.*)$/.exec(line);
    const numbered = /^\d+\. (.*)$/.exec(line);
    if (heading) {
      flush();
      out.push(`<h${heading[1].length}>${inline(heading[2])}</h${heading[1].length}>`);
    } else if (bullet || numbered) {
      if (paragraph.length) flush();
      const kind = bullet ? 'ul' : 'ol';
      if (list !== kind) {
        flush();
        out.push(`<${kind}>`);
        list = kind;
      }
      out.push(`<li>${inline((bullet ?? numbered)[1])}</li>`);
    } else if (line.trim() === '') {
      flush();
    } else {
      if (list) flush();
      paragraph.push(line.trim());
    }
  }
  flush();
  return out.join('\n');
}

const style = `
  :root { --bg: #FAF7F2; --text: #1C1C1F; --muted: #5F5F66; --accent: #C2643A; --rule: #E6E0D8; --card: #FFFFFF; }
  @media (prefers-color-scheme: dark) {
    :root { --bg: #121214; --text: #F2F2F4; --muted: #A1A1A8; --accent: #E08A5F; --rule: #2C2C30; --card: #1C1C1F; }
  }
  * { box-sizing: border-box; }
  body { margin: 0; background: var(--bg); color: var(--text); font: 17px/1.6 -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif; }
  main { max-width: 680px; margin: 0 auto; padding: 40px 20px 64px; }
  nav { display: flex; gap: 20px; font-size: 15px; margin-bottom: 32px; flex-wrap: wrap; }
  nav a { color: var(--muted); text-decoration: none; }
  nav a[aria-current] { color: var(--text); font-weight: 600; }
  h1 { font-size: 34px; line-height: 1.2; margin: 0 0 8px; letter-spacing: -0.01em; }
  h2 { font-size: 22px; margin: 36px 0 8px; padding-top: 20px; border-top: 1px solid var(--rule); }
  h3 { font-size: 18px; margin: 24px 0 4px; }
  p, li { color: var(--text); }
  ul, ol { padding-left: 22px; }
  li { margin: 4px 0; }
  a { color: var(--accent); }
  code { font-size: 15px; background: var(--card); border: 1px solid var(--rule); border-radius: 6px; padding: 1px 6px; }
  em { color: var(--muted); }
  footer { margin-top: 48px; font-size: 14px; color: var(--muted); }
`;

function page({ title, current, body }) {
  const link = (href, label) => `<a href="${href}"${href === current ? ' aria-current="page"' : ''}>${label}</a>`;
  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>${title}</title>
  <style>${style}</style>
</head>
<body>
  <main>
    <nav>${link('index.html', 'Budget Buddy')}${link('support.html', 'Support')}${link('privacy.html', 'Privacy')}</nav>
${body}
    <footer>Generated from the Budget Buddy repository. No cookies, no analytics.</footer>
  </main>
</body>
</html>
`;
}

for (const [source, target, title] of [
  ['PRIVACY.md', 'privacy.html', 'Budget Buddy Privacy Policy'],
  ['SUPPORT.md', 'support.html', 'Budget Buddy Support'],
]) {
  const body = markdownToHtml(readFileSync(join(root, source), 'utf8'));
  writeFileSync(join(root, 'docs', target), page({ title, current: target, body }));
}

const home = `<h1>Budget Buddy</h1>
<p>A calm budget planner for iPhone. Plan your month with the 50/30/20 rule, give trips and events their own budget in any currency, and log spending in a few taps.</p>
<ul>
  <li>Monthly and trip budgets side by side, each in its own currency</li>
  <li>Categories, subcategories and savings goals that fill up as you go</li>
  <li>Repeating bills, budget alerts, trends and a daily reminder</li>
  <li>Optional iCloud sync between your own iPhone and iPad</li>
  <li>English, Deutsch, Español, Français, Português and हिन्दी</li>
  <li>No account, no ads, no tracking. Face ID lock, backups and CSV export</li>
</ul>
<p><a href="support.html">Support and FAQ</a> · <a href="privacy.html">Privacy policy</a></p>`;
writeFileSync(join(root, 'docs', 'index.html'), page({ title: 'Budget Buddy', current: 'index.html', body: home }));

console.log('docs/index.html, docs/privacy.html, docs/support.html written');
