export interface FormState { ok?: boolean; message?: string; error?: string; fields?: Record<string, string>; nonce?: number }
export const initialState: FormState = {};
