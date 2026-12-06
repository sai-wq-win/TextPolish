import './site';
import { TOOL_METADATA, type ToolAudience } from './tools/metadata';

const AUDIENCE_LABELS: Array<{ key: ToolAudience; title: string }> = [
  { key: 'students', title: 'For Students' },
  { key: 'teachers', title: 'For Teachers' },
  { key: 'researchers', title: 'For Researchers' }
];

const root = document.getElementById('landing-tools-root');
if (root) {
  root.innerHTML = '';

  for (const group of AUDIENCE_LABELS) {
    const tools = TOOL_METADATA.filter(t => t.audience === group.key);
    if (tools.length === 0) continue;

    const section = document.createElement('div');
    section.className = 'audience-group';

    const heading = document.createElement('h3');
    heading.textContent = group.title;

    const grid = document.createElement('div');
    grid.className = 'tool-link-grid';

    for (const tool of tools) {
      const card = document.createElement('a');
      card.className = 'tool-link-card';
      card.href = `${import.meta.env.BASE_URL}tools/${tool.slug}/`;

      const title = document.createElement('strong');
      title.textContent = tool.name;

      const desc = document.createElement('p');
      desc.textContent = tool.shortDesc;

      card.append(title, desc);
      grid.appendChild(card);
    }

    section.append(heading, grid);
    root.appendChild(section);
  }
}
