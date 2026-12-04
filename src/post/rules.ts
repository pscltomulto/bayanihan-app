// The API's own rules for a task (StoreTaskRequest), mirrored once here for the form.
export const rules = {
  titleMin: 5,
  titleMax: 60,
  descriptionMin: 20,
  descriptionMax: 1000,
  photosMax: 4,
  landmarkMax: 120,
  addressMax: 200,
  // The documented limits.task_min until the API sends it (deviation D10).
  pointsMin: 50,
  deadlineMinHours: 1,
  deadlineMaxDays: 30,
  // A fix counts as found when the browser is this sure of it.
  accuracyGood: 100,
} as const;
