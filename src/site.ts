import './styles/tokens.css';
import './styles/fonts.css';
import './styles/themes/light.css';
import './styles/themes/dark.css';
import './styles/themes/paper.css';
import './styles/themes/midnight.css';
import './styles/themes/high-contrast.css';
import './styles/layout.css';

import { CHANGELOG } from './data/changelog';
import { initThemeToggle } from './ui/theme-toggle';

const toggleBtn = document.getElementById('theme-toggle') as HTMLButtonElement | null;
initThemeToggle(toggleBtn, null);

const changelogRoot = document.getElementById('changelog-root');
if (changelogRoot) {
  changelogRoot.innerHTML = '';
  for (const release of CHANGELOG) {
    const article = document.createElement('article');
    article.className = 'changelog-entry';

    const heading = document.createElement('h2');
    heading.textContent = `v${release.version} — ${release.date}`;

    const summary = document.createElement('p');
    summary.textContent = release.summary;

    const ul = document.createElement('ul');
    for (const item of release.items) {
      const li = document.createElement('li');
      li.textContent = item;
      ul.appendChild(li);
    }

    article.append(heading, summary, ul);
    changelogRoot.appendChild(article);
  }
}

if (import.meta.env.PROD && 'serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register(`${import.meta.env.BASE_URL}sw.js`).catch(() => {
      // Ignore registration failures
    });
  });
}
