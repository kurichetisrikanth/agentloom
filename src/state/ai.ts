import { nanoid } from 'nanoid';
import { create } from 'zustand';
import type { Request } from '@/core/ai/message';
import { type Answer, readAnswer } from '@/core/ai/read';
import { type Review, reviewChanges, safeKeys } from '@/core/ai/review';
import type { At } from '@/core/edit/fields';
import type { Project } from '@/core/model/project';
import { shownProject, useProject } from './project';

type AiState = {
  kind: Request['kind'];
  text: string;
  /** The item whose text should be improved. */
  at: At | null;
  /** Send only the selected steps in full. */
  onlySelection: boolean;
  /** Leave out lines that look like a secret or an internal address. */
  hide: boolean;
  /** What was pasted. */
  pasted: string;
  problem: string;
  answer: Answer | null;
  review: Review | null;
  chosen: ReadonlySet<string>;
};

const empty: AiState = {
  kind: 'own',
  text: '',
  at: null,
  onlySelection: false,
  hide: true,
  pasted: '',
  problem: '',
  answer: null,
  review: null,
  chosen: new Set(),
};

/** What is asked and what came back. Never saved, and never part of the project. */
export const useAi = create<AiState>()(() => empty);
export const setAi = (change: Partial<AiState>) => useAi.setState(change);
export const leaveReview = () => setAi({ review: null, answer: null, chosen: new Set() });
export const forgetAi = () => setAi(empty);

function reviewOf(answer: Answer, project: Project) {
  // The IDs of new items stay the same while the user chooses.
  const prefix = nanoid(8);
  return reviewChanges(project, answer.changes, (key) => {
    let n = 0;
    return () => `${prefix}-${key}-${n++}`;
  });
}

/** Works out the changes in the pasted answer. The project stays as it is. */
export function readPasted() {
  const result = readAnswer(useAi.getState().pasted);
  if (!result.ok) return setAi({ problem: result.problem });
  const review = reviewOf(result.answer, shownProject());
  setAi({ problem: '', answer: result.answer, review, chosen: safeKeys(review) });
}

/** Whether the review still fits the project. If not, it is worked out again. */
export function isReviewCurrent() {
  const { review, answer } = useAi.getState();
  if (!review || !answer || review.base === shownProject()) return true;
  const next = reviewOf(answer, shownProject());
  setAi({ review: next, chosen: safeKeys(next) });
  return false;
}

// An answer belongs to one project.
useProject.subscribe((now, before) => {
  if (now.project.id !== before.project.id) forgetAi();
});
