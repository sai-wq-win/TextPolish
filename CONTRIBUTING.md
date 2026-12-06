# Contributing to TextPolish

Thanks for helping improve TextPolish. Reports about bugs, confusing workflows, accessibility barriers, and documentation are especially useful.

## Before opening an issue

- Search existing issues to avoid duplicates.
- Use the Bug report or Feature request form where possible.
- Describe the browser, operating system, and steps needed to reproduce the issue.
- Use synthetic files and sample text. Never attach private documents, student records, research data, passwords, tokens, or other secrets.

## Development setup

Requirements: Node.js 20.19+ (Node 22 recommended).

```bash
git clone https://github.com/sai-wq-win/TextPolish.git
cd TextPolish
npm install
npm run dev
```

## Checks before a pull request

Run the relevant checks and include their actual results in your pull request:

```bash
npm run test
npm run build
npx playwright install chromium
npm run test:e2e
```

Do not report a check as passing unless you ran it. If a browser test cannot run in your environment, say so.

## Project guardrails

Please preserve these project requirements:

- Keep document processing client-side. Do not add a backend or upload flow for document contents.
- Do not add analytics, tracking, ads, external fonts, third-party CDNs, or runtime network dependencies.
- Preserve the restrictive Content Security Policy and offline/service-worker behavior.
- Keep GitHub Pages project-site paths working under `/TextPolish/`.
- Avoid adding dependencies unless there is a clear need; explain bundle-size and security implications.
- Preserve existing tool IDs, routes, selectors, data attributes, and public behavior unless a change is deliberate and tested.
- Make accessibility part of the implementation: keyboard operation, visible focus, semantic labels, useful error messages, and sufficient contrast.
- Be clear about approximate results and unsupported formats.

## Pull request checklist

- [ ] The change solves one focused problem.
- [ ] No document contents or private data are sent over the network.
- [ ] Existing routes, IDs, and tool handoffs still work.
- [ ] Keyboard and narrow-screen behavior have been considered.
- [ ] Unit tests and relevant browser tests were run.
- [ ] Documentation and known limitations are updated.
