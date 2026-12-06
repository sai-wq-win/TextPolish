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
