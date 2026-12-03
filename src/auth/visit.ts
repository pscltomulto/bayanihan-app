type Draft = { display_name: string; bio: string };

const draftPrefix = 'bayanihan.profile-draft.';

export function readDraft(ulid: string): Partial<Draft> | null {
  try {
    const raw = sessionStorage.getItem(draftPrefix + ulid);
    return raw ? (JSON.parse(raw) as Partial<Draft>) : null;
  } catch {
    return null;
  }
}

export function writeDraft(ulid: string, values: Draft | null) {
  try {
    if (values) sessionStorage.setItem(draftPrefix + ulid, JSON.stringify(values));
    else sessionStorage.removeItem(draftPrefix + ulid);
  } catch {
    // The typed entries still live in the form for this visit.
  }
}

// Hidden for this visit only (decision 0003 #1): the card comes back on the next visit until tier 1.
let setupCardHidden = false;

export function isSetupCardHidden() {
  return setupCardHidden;
}

export function hideSetupCard() {
  setupCardHidden = true;
}

// Whatever this visit kept on the device belongs to the account that is leaving.
export function forgetVisit() {
  setupCardHidden = false;
  try {
    for (const key of Object.keys(sessionStorage)) {
      if (key.startsWith(draftPrefix)) sessionStorage.removeItem(key);
    }
  } catch {
    // Storage that cannot be read holds no drafts.
  }
}
