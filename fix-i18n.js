const fs = require('fs');

// Read all language files
const langs = ['en', 'es', 'fr', 'ja', 'ko', 'zh-CN', 'ar'];
const files = {};
for (const lang of langs) {
  const content = fs.readFileSync(`src/i18n/${lang}.ts`, 'utf-8');
  files[lang] = content;
}

// Keys that should only appear once (the preview headers I added)
const previewKeys = [
  'prev.dupHeader',
  'prev.dupEntries',
  'prev.dupUnique',
  'prev.dupGroups',
  'prev.dupTotal',
  'prev.dupKeyConflicts',
  'prev.dupPageRanges',
  'prev.dupPreviewHeader',
  'sum.dupFinder',
  'prev.tcbHeader',
  'prev.tcbProcessed',
  'prev.tcbChanged',
  'prev.tcbWarnings',
  'prev.tcbChangesHeader',
  'prev.tcbBraceWarnings',
  'prev.tcbPreviewHeader',
  'sum.tcbFixed',
  'prev.prfHeader',
  'prev.prfEntries',
  'prev.prfWithPages',
  'prev.prfFixed',
  'prev.prfWarnings',
  'prev.prfChangesHeader',
  'prev.prfWarningsList',
  'prev.prfPreviewHeader',
  'sum.prfFixed',
  'prev.creditHeader',
  'prev.creditAuthors',
  'prev.creditRoles',
  'sum.creditGenerated',
  'prev.affHeader',
  'prev.affAuthors',
  'prev.affAffiliations',
  'sum.affFormatted',
  'prev.anonHeader',
  'prev.anonOriginal',
  'prev.anonAnonymized',
  'prev.anonPatterns',
  'prev.anonTotal',
  'prev.anonPreviewHeader',
  'sum.anonDone',
];

function deduplicateKeys(content, keys) {
  const lines = content.split('\n');
  const seen = new Set();
  const result = [];
  
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    const match = line.match(/^\s*'([^']+)'\s*:/);
    if (match && keys.includes(match[1])) {
      if (seen.has(match[1])) {
        console.log(`Removing duplicate: ${match[1]} at line ${i + 1}`);
        continue; // Skip this duplicate
      }
      seen.add(match[1]);
    }
    result.push(line);
  }
  
  return result.join('\n');
}

// Fix all language files
for (const lang of langs) {
  console.log(`Processing ${lang}.ts...`);
  const original = files[lang];
  const fixed = deduplicateKeys(original, previewKeys);
  if (original !== fixed) {
    fs.writeFileSync(`src/i18n/${lang}.ts`, fixed);
    console.log(`  Fixed ${lang}.ts`);
  } else {
    console.log(`  No duplicates in ${lang}.ts`);
  }
}

console.log('Done!');