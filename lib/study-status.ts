"use client";

import { backend } from "./backend";
import type { StudyStatus } from "./study";

/** Whether the study is open, for anyone; null when it can't be read. */
export async function readStudyStatus(): Promise<StudyStatus | null> {
  try {
    const { data, error } = await backend().rpc("study_status");
    return error ? null : (data as StudyStatus);
  } catch {
    return null;
  }
}
