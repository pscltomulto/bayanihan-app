import type { ReportType } from './types';

// The "You reported this" chip lasts for this visit only: nothing about a report is stored on the phone.
const reportedThisVisit = new Map<string, string>();

export const reportedAt = (type: ReportType, target: string) =>
  reportedThisVisit.get(`${type}:${target}`);

export const rememberReport = (type: ReportType, target: string, at: string) =>
  reportedThisVisit.set(`${type}:${target}`, at);

export const forgetReports = () => reportedThisVisit.clear();
