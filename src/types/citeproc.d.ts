declare module 'citeproc' {
  export interface CslName {
    family?: string;
    given?: string;
    suffix?: string;
    literal?: string;
  }

  export interface CslDate {
    'date-parts'?: Array<Array<number | string>>;
    literal?: string;
  }

  export interface CslItem {
    id: string;
    type: string;
    title?: string;
    author?: CslName[];
    editor?: CslName[];
    issued?: CslDate;
    'container-title'?: string;
    publisher?: string;
    'publisher-place'?: string;
    volume?: string;
    issue?: string;
    page?: string;
    DOI?: string;
    URL?: string;
  }

  export interface CslSys {
    retrieveLocale(lang: string): string;
    retrieveItem(id: string): CslItem;
  }

  export interface BibliographyMeta {
    bibstart?: string;
    bibend?: string;
  }

  export class Engine {
    constructor(sys: CslSys, styleXml: string, lang?: string);
    updateItems(ids: string[]): void;
    makeBibliography(): [BibliographyMeta, string[]] | false;
  }

  const CSL: {
    Engine: typeof Engine;
  };

  export default CSL;
}
