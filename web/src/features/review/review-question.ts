import type { ReviewFlagEntry, ReviewResolution } from '../../api/review';
import type { components } from '../../api/schema.gen';
import { i18n } from '../../i18n/i18n';
import { formatReviewFlagSummary } from '../receipts/flag-reasons';

type ReviewFlag = components['schemas']['ReviewFlag'];

/** What every question component receives. */
export interface ReviewQuestionProps<K extends ReviewFlag['kind']> {
  flag: Extract<ReviewFlag, { kind: K }>;
  entry: ReviewFlagEntry;
  isSubmitting: boolean;
  onSubmit: (resolution: ReviewResolution) => Promise<void>;
}

/** The flag as a question, with the reason it is asked where the facts do not already say it. */
export function describeQuestion(flag: ReviewFlag): {
  heading: string;
  reason: string | null;
} {
  const { reason } = formatReviewFlagSummary(flag);
  switch (flag.kind) {
    case 'low_confidence':
      return {
        heading: i18n.t(`review.question.${flag.detail.field}`),
        reason,
      };
    case 'missing_field':
      return flag.detail.field === 'purchased_on'
        ? {
            heading: i18n.t('review.question.missingDate'),
            reason: i18n.t('review.question.missingDateReason'),
          }
        : {
            heading: i18n.t('review.question.missingTotal'),
            reason: i18n.t('review.question.missingTotalReason'),
          };
    case 'line_math':
      return { heading: i18n.t('review.question.lineMath'), reason: null };
    case 'sum_mismatch':
      return {
        heading: i18n.t('review.question.sumMismatch'),
        reason: i18n.t('review.question.sumMismatchReason'),
      };
    case 'possible_duplicate':
      return { heading: i18n.t('review.question.duplicate'), reason };
    case 'new_store':
      return { heading: i18n.t('review.question.newStore'), reason };
    case 'uncertain_match':
      return { heading: i18n.t('review.question.sameProduct'), reason };
    case 'code_conflict':
      return { heading: i18n.t('review.question.sameProduct'), reason: null };
  }
}
