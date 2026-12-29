import { useState, type FormEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { formatApiError } from '../../api/errors';
import { useUpdateProduct, type Product } from '../../api/products';
import { Button } from '../../components/ui/Button';
import { ErrorState } from '../../components/ui/ErrorState';
import { Input } from '../../components/ui/Input';
import { Select } from '../../components/ui/Select';
import { normaliseDecimal, validateDecimal } from '../../components/ui/decimal';
import { formatQuantity } from '../../components/ui/format';

interface ProductEditFormProps {
  product: Product;
  categoryOptions: { value: string; label: string }[];
  onSaveNotice: (message: string) => void;
}

export function ProductEditForm({
  product,
  categoryOptions,
  onSaveNotice,
}: ProductEditFormProps) {
  const { t } = useTranslation();
  const [canonicalName, setCanonicalName] = useState(product.canonicalName);
  const [categoryId, setCategoryId] = useState(product.category?.id ?? '');
  const [sizeValue, setSizeValue] = useState(
    formatQuantity(product.sizeValue, ''),
  );
  const [sizeUnit, setSizeUnit] = useState(product.sizeUnit ?? '');
  const [validationError, setValidationError] = useState<string | null>(null);
  const [serverError, setServerError] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});

  const updateMutation = useUpdateProduct(product.id);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setValidationError(null);
    setServerError(null);
    setFieldErrors({});

    const errors: Record<string, string> = {};
    const trimmedName = canonicalName.trim();
    if (!trimmedName) {
      errors.canonicalName = t('products.edit.nameRequired');
    }

    const trimmedSizeValue = sizeValue.trim();
    const trimmedSizeUnit = sizeUnit.trim();
    if (
      (trimmedSizeValue !== '' && trimmedSizeUnit === '') ||
      (trimmedSizeValue === '' && trimmedSizeUnit !== '')
    ) {
      setValidationError(t('products.edit.sizeIncomplete'));
      return;
    }
    if (trimmedSizeValue !== '') {
      const problem = validateDecimal(trimmedSizeValue, 'quantity');
      if (problem) {
        errors.sizeValue = problem;
      }
    }

    if (Object.keys(errors).length > 0) {
      setFieldErrors(errors);
      setValidationError(t('common.checkFields'));
      return;
    }

    try {
      await updateMutation.mutateAsync({
        canonicalName: trimmedName,
        categoryId: categoryId || null,
        sizeValue: trimmedSizeValue ? normaliseDecimal(trimmedSizeValue) : null,
        sizeUnit: trimmedSizeUnit || null,
        priceBasis: product.priceBasis,
      });
      onSaveNotice(t('products.edit.saved'));
    } catch (error) {
      const formatted = formatApiError(error);
      setServerError(formatted.message);
      setFieldErrors(formatted.fieldErrors);
    }
  }

  function clearErrors() {
    setValidationError(null);
    setServerError(null);
    setFieldErrors({});
  }

  return (
    <form
      onSubmit={(event) => {
        void handleSubmit(event);
      }}
      className="flex flex-col gap-4"
    >
      {validationError ? (
        <ErrorState
          title={t('products.edit.check')}
          message={validationError}
        />
      ) : null}
      {serverError ? (
        <ErrorState title={t('products.edit.failed')} message={serverError} />
      ) : null}

      <Input
        label={t('products.edit.name')}
        value={canonicalName}
        required
        maxLength={200}
        error={fieldErrors.canonicalName}
        onChange={(event) => {
          setCanonicalName(event.target.value);
          clearErrors();
        }}
      />

      <Select
        label={t('common.category')}
        value={categoryId}
        placeholder={t('common.uncategorised')}
        options={categoryOptions}
        onChange={(event) => {
          setCategoryId(event.target.value);
          clearErrors();
        }}
      />

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <Input
          label={t('products.edit.size')}
          placeholder={t('products.edit.sizeHint')}
          value={sizeValue}
          error={fieldErrors.sizeValue}
          onChange={(event) => {
            setSizeValue(event.target.value);
            clearErrors();
          }}
        />
        <Input
          label={t('products.edit.sizeUnit')}
          placeholder={t('products.edit.sizeUnitHint')}
          maxLength={20}
          value={sizeUnit}
          error={fieldErrors.sizeUnit}
          onChange={(event) => {
            setSizeUnit(event.target.value);
            clearErrors();
          }}
        />
      </div>

      <div className="flex justify-end pt-1">
        <Button type="submit" loading={updateMutation.isPending}>
          {t('products.edit.submit')}
        </Button>
      </div>
    </form>
  );
}
