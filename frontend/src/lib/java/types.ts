export interface Diagnostic { type: 'javac' | 'teavm'; severity: string; line: number; column: number; message: string }
export interface CompileRequest { id: number; code: string; mainClass: string }
export interface CompileReply { id: number; ok: boolean; crashed?: boolean; error?: string; diagnostics: Diagnostic[]; wasm?: Int8Array<ArrayBuffer> }
export interface ProgramReply { stdout: string; stderr: string; exit: number; truncated: boolean; ms: number; timedOut?: boolean }
