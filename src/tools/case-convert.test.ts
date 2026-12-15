import { describe, expect, it } from 'vitest';
import { caseConvertTool, convertTextCase } from './case-convert';

const opts = (values: Record<string, string | boolean>) => ({
  values,
  onProgress: () => {},
  signal: new AbortController().signal
});

describe('caseConvertTool', () => {
  it('converts across all 9 case modes cleanly', () => {
    expect(convertTextCase('hello world', 'upper')).toBe('HELLO WORLD');
    expect(convertTextCase('HELLO WORLD', 'lower')).toBe('hello world');
    expect(convertTextCase('the lord of the rings', 'title')).toBe('The Lord of the Rings');
    expect(convertTextCase('HELLO. this is a test!\nsecond line.', 'sentence')).toBe(
      'HELLO. This is a test!\nSecond line.'
    );
    expect(convertTextCase('user_profile_id', 'camel')).toBe('userProfileId');
    expect(convertTextCase('user_profile_id', 'pascal')).toBe('UserProfileId');
    expect(convertTextCase('userProfileID', 'snake')).toBe('user_profile_id');
    expect(convertTextCase('UserProfileId', 'kebab')).toBe('user-profile-id');
    expect(convertTextCase('userProfileId', 'constant')).toBe('USER_PROFILE_ID');
  });

  it('preserves acronyms and Unicode characters without corrupting non-Latin scripts', () => {
    expect(convertTextCase('nasa and API guide', 'title')).toBe('Nasa and API Guide');
    expect(convertTextCase('café naïve résumé', 'upper')).toBe('CAFÉ NAÏVE RÉSUMÉ');
    expect(convertTextCase('CAFÉ NAÏVE', 'lower')).toBe('café naïve');
    expect(convertTextCase('東京とhello world', 'title')).toBe('東京とhello World');
    expect(convertTextCase('donnee_et_résumé', 'camel')).toBe('donneeEtRésumé');
  });

  it('preserves precomposed and decomposed Unicode combining marks in identifier conversions', () => {
    const precomposed = 'café_crème';
    const decomposed = 'cafe\u0301_cre\u0300me';

    expect(convertTextCase(decomposed, 'snake')).toBe(convertTextCase(precomposed, 'snake'));
    expect(convertTextCase(decomposed, 'camel')).toBe('caféCrème');
    expect(convertTextCase(decomposed, 'pascal')).toBe('CaféCrème');
    expect(convertTextCase(decomposed, 'kebab')).toBe('café-crème');
    expect(convertTextCase(decomposed, 'constant')).toBe('CAFÉ_CRÈME');

    // Non-Latin combining marks (Devanagari matras + anusvara) must remain intact
    const devanagari = 'किताब_लेखन';
    expect(convertTextCase(devanagari, 'kebab')).toBe('किताब-लेखन');
    expect(convertTextCase(devanagari, 'snake')).toBe('किताब_लेखन');
  });

  it('preserves line boundaries and handles mixed separators', () => {
    const multi = 'first_line\r\nsecond-line\nthird line';
    expect(convertTextCase(multi, 'kebab')).toBe('first-line\nsecond-line\nthird-line');
    expect(convertTextCase('  mixed--sep__case  ', 'snake')).toBe('mixed_sep_case');
  });

  it('throws localized error on empty input and exports .txt via run()', async () => {
    await expect(caseConvertTool.run([], opts({ mode: 'upper', textInput: '   ' }))).rejects.toThrow();

    const res = await caseConvertTool.run([], opts({ mode: 'snake', textInput: 'Hello World' }));
    expect(res.outputs).toHaveLength(1);
    expect(res.outputs[0].name).toBe('case-snake.txt');
    expect(await res.outputs[0].blob.text()).toBe('hello_world');
    expect(res.copyableItems?.[0]).toBe('hello_world');
  });
});

