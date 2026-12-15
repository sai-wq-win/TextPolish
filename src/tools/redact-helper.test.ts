import { describe, expect, it } from 'vitest';
import { redactText } from './redact-helper';

describe('redactText', () => {
  it('masks emails, phone numbers, and ID patterns when enabled', () => {
    const input =
      'Contact jane.doe@uni.edu or call (555) 123-4567. Student ID: STU-987654, SSN: 123-45-6789.';
    const result = redactText(input, { emails: true, phones: true, ids: true });

    expect(result.emailCount).toBe(1);
    expect(result.phoneCount).toBe(1);
    expect(result.idCount).toBe(2);
    expect(result.maskedText).toContain('[REDACTED-EMAIL]');
    expect(result.maskedText).toContain('[REDACTED-PHONE]');
    expect(result.maskedText).toContain('[REDACTED-ID]');
    expect(result.maskedText).not.toContain('jane.doe@uni.edu');
    expect(result.maskedText).not.toContain('123-45-6789');
  });

  it('respects unchecked categories', () => {
    const input = 'Email: test@example.org, ID: 123456789';
    const result = redactText(input, { emails: false, phones: false, ids: true });
    expect(result.emailCount).toBe(0);
    expect(result.idCount).toBe(1);
    expect(result.maskedText).toContain('test@example.org');
    expect(result.maskedText).not.toContain('123456789');
  });

  it('masks international phone numbers without lookbehind crashes', () => {
    const input = 'Call +81-3-1234-5678, +44 20 7946 0958, +91 98765 43210, +33 1 42 68 55 00, or +49 30 1234567.';
    const result = redactText(input, { emails: false, phones: true, ids: false });
    expect(result.phoneCount).toBe(5);
    expect(result.maskedText).not.toContain('1234-5678');
    expect(result.maskedText).not.toContain('98765 43210');
    expect(result.maskedText).not.toContain('42 68 55 00');
  });

  it('preserves academic ORCIDs, DOIs, figure/ISO codes, and masks domain & SSN digits in samples', () => {
    const input =
      'Author: jane@harvard.edu, Mobile: 98765 43210, FR: +33 1 42 68 55 00, SSN: 123-45-6789, ORCID: 0000-0002-1825-0097, DOI: https://doi.org/10.1000/12345678, FIG 12345, ISO 27001, 123 Main St, New York, NY 10001.';
    const result = redactText(input, { emails: true, phones: true, ids: true });
    expect(result.maskedText).toContain('0000-0002-1825-0097');
    expect(result.maskedText).toContain('10.1000/12345678');
    expect(result.maskedText).toContain('FIG 12345');
    expect(result.maskedText).toContain('ISO 27001');
    expect(result.maskedText).toContain('NY 10001');
    expect(result.maskedText).not.toContain('jane@harvard.edu');
    expect(result.maskedText).not.toContain('98765 43210');
    expect(result.maskedText).not.toContain('42 68 55 00');
    expect(result.maskedText).not.toContain(' 00,');
    expect(result.maskedText).not.toContain('123-45-6789');
    expect(result.samples.join('\n')).not.toContain('harvard.edu');
    expect(result.samples.join('\n')).not.toContain('789');
    expect(result.samples.join('\n')).not.toContain('210');
  });
});

describe('redactText regressions (confirmed misses in the audited build)', () => {
  const all = { emails: true, phones: true, ids: true };

  it('masks Indian-style +91 numbers split 5+5, which the old pattern left in clear', () => {
    const r = redactText('Call +91 98765 43210 now', all);
    expect(r.maskedText).toBe('Call [REDACTED-PHONE] now');
  });

  it('masks Unicode email addresses (accented and CJK domains)', () => {
    const r = redactText('José@exämple.com and jane@例え.jp', all);
    expect(r.emailCount).toBe(2);
    expect(r.maskedText).not.toMatch(/@/);
  });

  it('masks numbers written with fullwidth, Devanagari, Odia or Arabic-Indic digits without altering other text', () => {
    const r = redactText('９８７６５４３２１０ and ९८७६५४३२१० and ୯୮୭୬୫୪୩୨୧୦ ٩٨٧٦٥٤٣٢١٠ keep ٣ here', all);
    expect(r.idCount).toBe(4);
    expect(r.maskedText).toBe('[REDACTED-ID] and [REDACTED-ID] and [REDACTED-ID] [REDACTED-ID] keep ٣ here');
  });

  it('masks card-like and IBAN numbers whole instead of leaving fragments behind', () => {
    const card = redactText('card 4111 1111 1111 1111 end', all);
    expect(card.maskedText).toBe('card [REDACTED-ID] end');
    const iban = redactText('IBAN GB82 WEST 1234 5698 7654 32 end', all);
    expect(iban.maskedText).toBe('IBAN [REDACTED-ID] end');
  });

  it('does not mask ordinary years or short counts', () => {
    const r = redactText('In 2024 we ran 350 trials across 12 sites.', all);
    expect(r.maskedText).toBe('In 2024 we ran 350 trials across 12 sites.');
  });

  it('keeps the exported text free of every masked original (no leakage through samples-independent output)', () => {
    const input = 'a@b.co +44 20 7946 0958 123-45-6789 4111111111111111';
    const r = redactText(input, all);
    for (const secret of ['a@b.co', '7946', '123-45-6789', '4111']) expect(r.maskedText).not.toContain(secret);
  });
});

describe('redactText regressions found in independent review', () => {
  const all = { emails: true, phones: true, ids: true };

  it('masks dashed 16-digit cards (ORCID exemption must not cover them) but keeps ORCIDs', () => {
    expect(redactText('Card 4111-1111-1111-1111 end', all).maskedText).toBe('Card [REDACTED-ID] end');
    const orcid = redactText('ORCID 0000-0002-1825-0097 and 0000-0001-2345-678X', all);
    expect(orcid.maskedText).toBe('ORCID 0000-0002-1825-0097 and 0000-0001-2345-678X');
  });

  it('masks Japanese phone numbers written with fullwidth hyphens', () => {
    const r = redactText('＋８１－３－１２３４－５６７８ and ０９０－１２３４－５６７８', all);
    expect(r.maskedText).toBe('[REDACTED-PHONE] and [REDACTED-PHONE]');
  });

  it('masks cards separated by ideographic spaces without leaking the last group', () => {
    const r = redactText('４１１１　１１１１　１１１１　１１１１', all);
    expect(r.maskedText).toBe('[REDACTED-ID]');
  });

  it('masks lowercase IBANs', () => {
    expect(redactText('IBAN de89 3704 0044 0532 0130 00 end', all).maskedText).toBe('IBAN [REDACTED-ID] end');
  });

  it('reports digit counts for fullwidth numbers in samples', () => {
    expect(redactText('９８７６５４３２１０', all).samples[0]).toContain('10 digits');
  });
});

