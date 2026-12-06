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
    const input = 'Call +81-3-1234-5678 or +44 20 7946 0958 for info.';
    const result = redactText(input, { emails: false, phones: true, ids: false });
    expect(result.phoneCount).toBe(2);
    expect(result.maskedText).not.toContain('1234-5678');
    expect(result.maskedText).not.toContain('7946 0958');
  });
});
