export function sanitizePreviewHtml(html: string): string {
  const allowedTags = new Set([
    'div',
    'section',
    'h3',
    'h4',
    'p',
    'strong',
    'em',
    'span',
    'ul',
    'ol',
    'li',
    'table',
    'thead',
    'tbody',
    'tr',
    'th',
    'td',
    'del',
    'ins',
    'br'
  ]);
  const removedSubtrees = new Set([
    'script',
    'style',
    'iframe',
    'frame',
    'frameset',
    'object',
    'embed',
    'applet',
    'svg',
    'math',
    'template',
    'noscript',
    'base',
    'meta',
    'link',
    'form',
    'input',
    'button',
    'textarea',
    'select',
    'option',
    'video',
    'audio',
    'source',
    'img',
    'picture',
    'canvas'
  ]);
  const allowedClasses = new Set([
    'studio-preview',
    'studio-disclaimer',
    'studio-check-list',
    'studio-check',
    'is-pass',
    'is-warn',
    'studio-block',
    'studio-sheet',
    'cv-head',
    'cv-sub',
    'cv-sec',
    'cv-role',
    'studio-table-wrap',
    'studio-table',
    'studio-badge',
    'diff-truncated'
  ]);
  const template = document.createElement('template');
  // Template contents are inert until sanitized and never attached to the live document raw.
  template.innerHTML = html;

  const sanitizeChildren = (parent: ParentNode): void => {
    for (const node of Array.from(parent.childNodes)) {
      if (node.nodeType === 8) {
        node.remove();
        continue;
      }
      if (node.nodeType !== 1) continue;

      const element = node as Element;
      const tagName = element.localName.toLowerCase();
      if (removedSubtrees.has(tagName)) {
        element.remove();
        continue;
      }
      if (!allowedTags.has(tagName)) {
        sanitizeChildren(element);
        element.replaceWith(...Array.from(element.childNodes));
        continue;
      }

      for (const attribute of Array.from(element.attributes)) {
        if (attribute.name.toLowerCase() !== 'class') {
          element.removeAttribute(attribute.name);
          continue;
        }

        const safeClasses = attribute.value
          .split(/\s+/)
          .filter(className => allowedClasses.has(className));
        if (safeClasses.length > 0) element.setAttribute('class', safeClasses.join(' '));
        else element.removeAttribute('class');
      }

      sanitizeChildren(element);
    }
  };

  sanitizeChildren(template.content);
  const container = document.createElement('div');
  container.append(template.content.cloneNode(true));
  return container.innerHTML;
}
