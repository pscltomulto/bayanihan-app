let note: 'here' | 'everywhere' | null = null;

export function leaveSignedOutNote(kind: 'here' | 'everywhere') {
  note = kind;
}

// Welcome says once how the last sign-out went.
export function takeSignedOutNote() {
  const taken = note;
  note = null;
  return taken;
}
