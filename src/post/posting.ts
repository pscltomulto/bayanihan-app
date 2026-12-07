import { deadlineAt } from './deadline';
import type { Draft } from './draft';

// The posting answer: no answer in 10 s says so; none in 30 s stops waiting and keeps the key.
// The draft save before sending gets 2 s; a stuck save must not hold the post back.
export const timing = { slow: 10_000, giveUp: 30_000, flush: 2_000 };

export function taskBody(draft: Draft) {
  return {
    title: draft.title.trim(),
    description: draft.description.trim(),
    category: draft.category,
    points: draft.points,
    deadline_at: deadlineAt(draft.deadline),
    lat: draft.spot?.lat,
    lng: draft.spot?.lng,
    location_source: 'gps',
    landmark: draft.landmark.trim() || null,
    address_text: draft.address.trim() || null,
    proof_photos_required: draft.proof,
  };
}

// The fields of a draft that make up the post; changing any of them needs a new Idempotency-Key.
export const postedFields = [
  'category',
  'title',
  'description',
  'spot',
  'landmark',
  'address',
  'deadline',
  'points',
  'proof',
] as const satisfies readonly (keyof Draft)[];

export function changesPost(patch: Partial<Draft>) {
  return postedFields.some((key) => key in patch);
}
