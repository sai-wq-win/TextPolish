const fs = require('fs');

const langs = ['ar', 'fr', 'ja', 'ko', 'zh-CN'];

// Keys that should be removed from the original location (after prev.citHeader section)
const previewKeysToRemove = [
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

function removeKeysFromSection(content, keys) {
  const lines = content.split('\n');
  const result = [];
  let inSection = false;
  let sectionDepth = 0;
  
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    const match = line.match(/^\s*'([^']+)'\s*:/);
    
    // Detect entry into the citation formatter section
    if (match && match[1] === 'prev.citHeader') {
      inSection = true;
    }
    
    // Detect exit from the section (next major section after citation formatter)
    if (inSection && match && 
        (match[1].startsWith('card.') || 
         match[1].startsWith('preview.') ||
         match[1].startsWith('panel.') ||
         match[1].startsWith('tool.') ||
         match[1].startsWith('engine.') ||
         match[1].startsWith('err.') ||
         match[1].startsWith('warn.') ||
         match[1].startsWith('val.') ||
         match[1].startsWith('sum.') && !keys.includes(match[1]))) {
      // Check if this is a new major section
      const nextLine = lines[i + 1];
      if (nextLine && nextLine.trim().startsWith('//')) {
        inSection = false;
      }
    }
    
    // If we're in the section and this line has a key to remove, skip it
    if (inSection && match && keys.includes(match[1])) {
      console.log(`Removing ${match[1]} at line ${i + 1}`);
      continue;
    }
    
    result.push(line);
  }
  
  return result.join('\n');
}

// Fix all language files
for (const lang of ['ar', 'fr', 'ja', 'ko', 'zh-CN']) {
  console.log(`Processing ${lang}.ts...`);
  const content = fs.readFileSync(`src/i18n/${lang}.ts`, 'utf-8');
  const fixed = removeKeysFromSection(content, previewKeysToRemove);
  if (content !== fixed) {
    fs.writeFileSync(`src/i18n/${lang}.ts`, fixed);
    console.log(`  Fixed ${lang}.ts`);
  } else {
    console.log(`  No changes needed for ${lang}.ts`);
  }
}

console.log('Done!');