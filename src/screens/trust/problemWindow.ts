import type { TaskDetail } from '@/tasks/types';

// The poster can report a problem from the pick until the release time; before the proof there is no release time yet.
export function problemUntil(task: TaskDetail, now: number): string | null | false {
  if (task.my_role !== 'poster') return false;
  if (task.status === 'assigned' || task.status === 'in_progress') return null;
  if (task.status !== 'proof_submitted' || !task.auto_release_at) return false;
  return Date.parse(task.auto_release_at) > now ? task.auto_release_at : false;
}
