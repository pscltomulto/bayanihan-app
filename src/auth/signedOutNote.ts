export type SignedOutNote = 'here' | 'everywhere' | 'onlyHere';

let note: SignedOutNote | null = null;

export function leaveSignedOutNote(kind: SignedOutNote) {
  note = kind;
}

// Welcome says once how the last sign-out went.
export function takeSignedOutNote() {
  const taken = note;
  note = null;
  return taken;
}
