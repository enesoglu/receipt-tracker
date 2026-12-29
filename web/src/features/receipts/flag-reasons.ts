import type { components } from '../../api/schema.gen';
import type { BadgeVariant } from '../../components/ui/Badge';
import {
  formatPercent,
  formatQuantity,
  localDecimal,
} from '../../components/ui/format';
import { i18n } from '../../i18n/i18n';

export type ReceiptStatus = components['schemas']['ReceiptStatus'];
export type ReviewFlag = components['schemas']['ReviewFlag'];
export type ReviewFlagKind = components['schemas']['ReviewFlagKind'];
export type FlaggedField = components['schemas']['FlaggedField'];

const STATUS_VARIANTS: Record<ReceiptStatus, BadgeVariant> = {
  queued: 'neutral',
  processing: 'accent',
  waiting_quota: 'warning',
  needs_review: 'warning',
  ready: 'success',
  failed: 'danger',
};

const UNCERTAIN_MATCH_REASONS = [
  'size_conflict',
  'code_name_mismatch',
  'similar_name',
  'ambiguous_code',
] as const;

/** Returns badge label and visual tone for any receipt status. */
export function formatReceiptStatus(status: ReceiptStatus): {
  label: string;
  variant: BadgeVariant;
} {
  return {
    label: i18n.t(`receipts.status.${status}`),
    variant: STATUS_VARIANTS[status],
  };
}

/** Formats uncertain-match reason codes by string with a safe fallback for future codes. */
export function formatUncertainMatchReason(reason: string): string {
  const known = UNCERTAIN_MATCH_REASONS.find((value) => value === reason);
  return i18n.t(`receipts.flags.uncertainMatchReason.${known ?? 'other'}`);
}

/** Returns a short badge label and a plain explanation for any review flag. */
export function formatReviewFlagSummary(flag: ReviewFlag): {
  label: string;
  reason: string;
} {
  switch (flag.kind) {
    case 'low_confidence':
      return {
        label: i18n.t('receipts.flags.lowConfidence'),
        reason: i18n.t(
          `receipts.flags.lowConfidenceReason.${flag.detail.field}`,
          {
            percent: formatPercent(Math.round(flag.detail.confidence * 100)),
          },
        ),
      };
    case 'missing_field':
      return {
        label: i18n.t('receipts.flags.missingField'),
        reason: i18n.t(
          `receipts.flags.missingFieldReason.${flag.detail.field}`,
        ),
      };
    case 'line_math':
      return {
        label: i18n.t('receipts.flags.lineMath'),
        reason: i18n.t('receipts.flags.lineMathReason', {
          quantity: formatQuantity(flag.detail.quantity),
          unitPrice: localDecimal(flag.detail.unitPrice),
          expected: localDecimal(flag.detail.expectedTotal),
          total: localDecimal(flag.detail.lineTotal),
        }),
      };
    case 'sum_mismatch':
      return {
        label: i18n.t('receipts.flags.sumMismatch'),
        reason: i18n.t('receipts.flags.sumMismatchReason', {
          sum: localDecimal(flag.detail.lineSum),
          total: localDecimal(flag.detail.total),
          difference: localDecimal(flag.detail.difference),
        }),
      };
    case 'uncertain_match':
      return {
        label: i18n.t('receipts.flags.uncertainMatch'),
        reason: formatUncertainMatchReason(flag.detail.reason),
      };
    case 'code_conflict':
      return {
        label: i18n.t('receipts.flags.codeConflict'),
        reason: i18n.t('receipts.flags.codeConflictReason', {
          code: flag.detail.code,
          codeProduct: flag.detail.codeProduct.canonicalName,
          nameProduct: flag.detail.nameProduct.canonicalName,
        }),
      };
    case 'possible_duplicate':
      return {
        label: i18n.t('receipts.flags.possibleDuplicate'),
        reason: i18n.t('receipts.flags.possibleDuplicateReason'),
      };
    case 'new_store':
      return {
        label: i18n.t('receipts.flags.newStore'),
        reason: i18n.t('receipts.flags.newStoreReason', {
          name: flag.detail.name,
        }),
      };
  }
}

/** Returns open receipt-level flags associated with a header field. */
export function getOpenFlagsForField(
  flags: readonly ReviewFlag[],
  field: Exclude<FlaggedField, 'line_item'>,
): ReviewFlag[] {
  return flags.filter((flag) => {
    if (flag.resolvedAt !== null) return false;
    if (flag.kind === 'low_confidence' || flag.kind === 'missing_field') {
      return flag.detail.field === field;
    }
    if (flag.kind === 'sum_mismatch' && field === 'total') {
      return true;
    }
    return false;
  });
}

/** Returns open flags attached directly to a specific line item. */
export function getOpenFlagsForLineItem(
  flags: readonly ReviewFlag[],
  lineItemId: string,
): ReviewFlag[] {
  return flags.filter(
    (flag) => flag.resolvedAt === null && flag.lineItemId === lineItemId,
  );
}
