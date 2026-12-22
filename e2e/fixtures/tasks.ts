// Fake Dumaguete data for the stubbed specs, in the openapi shapes (src/test/msw/tasks.ts holds the unit-test copy).
export const categories = [
  { key: 'house_cleaning', label: 'House cleaning', icon: 'cleaning_services' },
  { key: 'laundry', label: 'Laundry', icon: 'local_laundry_service' },
  { key: 'gardening', label: 'Gardening', icon: 'yard' },
  { key: 'car_wash', label: 'Car wash', icon: 'local_car_wash' },
  { key: 'plumbing', label: 'Plumbing', icon: 'plumbing' },
  { key: 'repairs', label: 'Repairs', icon: 'handyman' },
  { key: 'errands_delivery', label: 'Errands and delivery', icon: 'delivery_dining' },
  { key: 'tutoring', label: 'Tutoring', icon: 'school' },
  { key: 'others', label: 'Others', icon: 'more_horiz' },
];

export const barangays = [
  { key: 'bantayan', name: 'Bantayan' },
  { key: 'calindagan', name: 'Calindagan' },
  { key: 'daro', name: 'Daro' },
  { key: 'piapi', name: 'Piapi' },
];

const category = (key: string) => categories.find((item) => item.key === key)!;

const poster = (ulid: string, name: string, verified: boolean, avg: string, count: number) => ({
  ulid,
  display_name: name,
  photo_url: null,
  verified,
  rating_avg: avg,
  rating_count: count,
});

export const ana = poster('01JB3X5V8Y2K4M6N8P0Q2R4S6A', 'Ana R.', true, '4.8', 12);
export const ben = poster('01JB3X5V8Y2K4M6N8P0Q2R4S6B', 'Ben S.', false, '4.6', 7);

function task(
  ulid: string,
  title: string,
  key: string,
  points: number,
  barangay: { key: string; name: string },
  lat: number,
  lng: number,
  deadline: string,
  who: ReturnType<typeof poster>,
) {
  return {
    ulid,
    title,
    category: category(key),
    points,
    barangay,
    approx_location: { lat, lng, radius_m: 350 },
    distance_km: null as number | null,
    deadline_at: deadline,
    applicant_count: 0,
    applications_open: true,
    cover_photo_url: null,
    poster: who,
    is_mine: false,
    created_at: '2026-11-25T01:00:00Z',
  };
}

export const feed = [
  task(
    '01JBF6Q2M8R4T6V8X0Z2B4D6F1',
    'Carry groceries from Lee Plaza to my house',
    'errands_delivery',
    250,
    { key: 'piapi', name: 'Piapi' },
    9.3368,
    123.3054,
    '2027-01-14T09:00:00Z',
    ana,
  ),
  task(
    '01JBF6Q2M8R4T6V8X0Z2B4D6F2',
    'Fix a leaking kitchen faucet',
    'plumbing',
    600,
    { key: 'daro', name: 'Daro' },
    9.2768,
    123.3054,
    '2027-01-15T01:00:00Z',
    ben,
  ),
  task(
    '01JBF6Q2M8R4T6V8X0Z2B4D6F8',
    'Hugas ng kotse sa Rizal Boulevard',
    'car_wash',
    300,
    { key: 'daro', name: 'Daro' },
    9.3088,
    123.307,
    '2027-01-18T09:00:00Z',
    ana,
  ),
];

export function detailOf(item: (typeof feed)[number]) {
  const fee = Math.max(Math.floor((item.points * 5) / 100), 10);
  return {
    ...item,
    description:
      'The faucet under the kitchen sink drips all day. Bring your own tools if you can; I have a new washer ready.',
    fee,
    worker_receives: item.points - fee,
    status: 'open',
    photos: [] as { url: string; sort: number }[],
    my_role: null as string | null,
    my_application: null,
    proof_photos_required: true,
  };
}

export const profile = {
  ulid: '01JB3X5V8Y2K4M6N8P0Q2R4S6G',
  display_name: 'Grace L.',
  photo_url: null,
  bio: 'Teacher on weekdays. I help with tutoring, errands and laundry around Taclobo and Piapi.',
  barangay: { key: 'taclobo', name: 'Taclobo' },
  verified: true,
  rating_avg: '4.9',
  rating_count: 21,
  tasks_done: 18,
  tasks_posted: 5,
  member_since: '2026-10-23T05:12:00Z',
};

export const wallet = {
  available: 1250,
  locked: 0,
  pending_cash_out: 0,
  payments_live: false,
  cash_in: {
    allowed: false,
    blocked_reason: 'payments_not_live',
    min: 50,
    max: 10000,
    left_today: 0,
  },
  cash_out: {
    allowed: false,
    blocked_reason: 'payments_not_live',
    min: 100,
    max: 10000,
    fee: 15,
    left_today: 1,
  },
};

// The poster's own copy, with the exact pin; its digits differ from the approximate area's.
export const myTask = {
  ...detailOf(feed[1]!),
  ulid: '01JBF6Q2M8R4T6V8X0Z2B4D6P1',
  title: 'Clean the roof gutter before the rains',
  points: 400,
  fee: 20,
  worker_receives: 380,
  my_role: 'poster',
  moderation: 'clean',
  location: {
    lat: 9.27913,
    lng: 123.30871,
    landmark: 'Green gate across the chapel',
    address_text: 'Purok 2',
  },
};
