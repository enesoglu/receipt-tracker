import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import type { ReceiptChain } from '../../api/receipts';
import { Button } from '../../components/ui/Button';
import { Card } from '../../components/ui/Card';

interface EArchivePanelProps {
  chain: ReceiptChain | null;
}

function portalHost(url: string): string {
  try {
    return new URL(url).host;
  } catch {
    return url;
  }
}

/** Portal link and paste-ready values for a known chain; nothing otherwise. */
export function EArchivePanel({ chain }: EArchivePanelProps) {
  const { t } = useTranslation();
  const [copied, setCopied] = useState<string | null>(null);
  const [failed, setFailed] = useState<string | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(
    () => () => {
      if (timer.current !== null) clearTimeout(timer.current);
    },
    [],
  );

  if (chain === null) return null;

  const missing = chain.fields.filter((field) => field.value === null);
  if (missing.length > 0) {
    return (
      <p className="text-small text-muted">
        {t('receipts.eArchive.missing', {
          chain: chain.name,
          fields: missing.map((field) => field.description).join(', '),
        })}
      </p>
    );
  }

  async function copyValue(name: string, value: string) {
    if (timer.current !== null) {
      clearTimeout(timer.current);
      timer.current = null;
    }
    setCopied(null);
    setFailed(null);
    if (typeof navigator === 'undefined' || !navigator.clipboard) {
      setFailed(name);
      return;
    }
    try {
      await navigator.clipboard.writeText(value);
      setCopied(name);
      timer.current = setTimeout(() => {
        setCopied(null);
        timer.current = null;
      }, 2000);
    } catch {
      setFailed(name);
    }
  }

  const captchaNote =
    chain.captcha === 'none'
      ? null
      : t(`receipts.eArchive.captcha.${chain.captcha}`);

  return (
    <Card
      title={t('receipts.eArchive.title', { chain: chain.name })}
      description={t('receipts.eArchive.description')}
    >
      <div className="flex flex-col gap-4">
        <a
          href={chain.portalUrl}
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex min-h-11 items-center self-start font-medium text-accent underline underline-offset-2"
        >
          {t('receipts.eArchive.open', { host: portalHost(chain.portalUrl) })}
        </a>
        {chain.fields.map((field) => {
          const label =
            failed === field.name
              ? t('receipts.eArchive.copyFailed')
              : copied === field.name
                ? t('receipts.eArchive.copied')
                : t('receipts.eArchive.copy');
          return (
            <div key={field.name} className="flex flex-col gap-1">
              <span className="text-caption font-medium text-muted">
                {field.description}
              </span>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-body text-ink">{field.value ?? ''}</span>
                <Button
                  variant="secondary"
                  size="sm"
                  aria-label={t('receipts.eArchive.copyLabel', {
                    field: field.description,
                  })}
                  onClick={() => void copyValue(field.name, field.value ?? '')}
                >
                  {label}
                </Button>
              </div>
            </div>
          );
        })}
        {chain.fields.length === 0 ? (
          <p className="text-small text-muted">
            {t('receipts.eArchive.unknownFields')}
          </p>
        ) : null}
        {captchaNote ? (
          <p className="text-small text-muted">{captchaNote}</p>
        ) : null}
      </div>
    </Card>
  );
}
