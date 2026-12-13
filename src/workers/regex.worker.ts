import { executeRegexMatches, type RegexTestReport } from '../utils/regex-exec';

export interface RegexWorkerRequest {
  id: number;
  pattern: string;
  flags: string;
  input: string;
}

export type RegexWorkerResponse =
  | { id: number; ok: true; report: RegexTestReport }
  | { id: number; ok: false; error: string; isCompileError: boolean };

self.onmessage = (event: MessageEvent<RegexWorkerRequest>) => {
  const { id, pattern, flags, input } = event.data;
  try {
    new RegExp(pattern, flags);
  } catch (err) {
    const response: RegexWorkerResponse = {
      id,
      ok: false,
      error: err instanceof Error ? err.message : String(err),
      isCompileError: true
    };
    self.postMessage(response);
    return;
  }

  try {
    const report = executeRegexMatches(pattern, flags, input);
    const response: RegexWorkerResponse = { id, ok: true, report };
    self.postMessage(response);
  } catch (err) {
    const response: RegexWorkerResponse = {
      id,
      ok: false,
      error: err instanceof Error ? err.message : String(err),
      isCompileError: false
    };
    self.postMessage(response);
  }
};
