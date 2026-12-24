import type { ReviewFlagEntry, ReviewResolution } from '../../api/review';
import type { components } from '../../api/schema.gen';
import { formatReviewFlagSummary } from '../receipts/flag-reasons';

type ReviewFlag = components['schemas']['ReviewFlag'];

/** What every question component receives. */
export interface ReviewQuestionProps<K extends ReviewFlag['kind']> {
  flag: Extract<ReviewFlag, { kind: K }>;
  entry: ReviewFlagEntry;
  isSubmitting: boolean;
  onSubmit: (resolution: ReviewResolution) => Promise<void>;
}

const FIELD_QUESTIONS: Record<components['schemas']['FlaggedField'], string> = {
  store: 'Is this the right store?',
  purchased_on: 'Is this the right date?',
  total: 'Is this the right total?',
  line_item: 'Is this line right?',
};

/** The flag as a question, with the reason it is asked where the facts do not already say it. */
export function describeQuestion(flag: ReviewFlag): {
  heading: string;
  reason: string | null;
} {
  const { reason } = formatReviewFlagSummary(flag);
  switch (flag.kind) {
    case 'low_confidence':
      return { heading: FIELD_QUESTIONS[flag.detail.field], reason };
    case 'missing_field':
      return flag.detail.field === 'purchased_on'
        ? {
            heading: 'When was this?',
            reason: 'The date could not be read from the photo.',
          }
        : {
            heading: 'What was the total?',
            reason: 'The total could not be read from the photo.',
          };
    case 'line_math':
      return { heading: 'Is this line total right?', reason: null };
    case 'sum_mismatch':
      return {
        heading: 'Is one of these lines wrong?',
        reason: 'The lines do not add up to the total.',
      };
    case 'possible_duplicate':
      return { heading: 'Is this the same receipt twice?', reason };
    case 'new_store':
      return { heading: 'Is this a new store?', reason };
    case 'uncertain_match':
      return { heading: 'Same product as before?', reason };
    case 'code_conflict':
      return { heading: 'Same product as before?', reason: null };
  }
}
