import './styles/tokens.css';
import './styles/fonts.css';
import './styles/themes/light.css';
import './styles/themes/dark.css';
import './styles/themes/paper.css';
import './styles/themes/midnight.css';
import './styles/themes/high-contrast.css';
import './styles/layout.css';

import { CHANGELOG } from './data/changelog';
import { SUPPORT_DONATION_LABEL, SUPPORT_DONATION_URL } from './config/support';
import { initLanguageSwitcher, onLocaleChange, translateDocument } from './i18n';
import { initThemeToggle } from './ui/theme-toggle';
import { initServiceWorkerLifecycle } from './utils/sw-client';

const toggleBtn = document.getElementById('theme-toggle') as HTMLButtonElement | null;
initThemeToggle(toggleBtn, null);
initLanguageSwitcher(document);
translateDocument(document);
onLocaleChange(locale => translateDocument(document, locale));

const aboutDonateLink = document.getElementById('about-donate-link') as HTMLAnchorElement | null;
const aboutDonateNote = document.getElementById('about-donate-note');
if (aboutDonateLink) {
  if (SUPPORT_DONATION_URL.trim()) {
    aboutDonateLink.href = SUPPORT_DONATION_URL.trim();
    aboutDonateLink.textContent = SUPPORT_DONATION_LABEL || 'Support this project';
    aboutDonateLink.hidden = false;
    if (aboutDonateNote) aboutDonateNote.hidden = true;
  } else {
    aboutDonateLink.hidden = true;
    if (aboutDonateNote) aboutDonateNote.hidden = false;
  }
}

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
  initServiceWorkerLifecycle({
    entryUrl: import.meta.url,
    baseUrl: import.meta.env.BASE_URL,
    isIdle: () => true
  });
}
