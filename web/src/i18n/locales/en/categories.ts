/** Texts of the category screen. */
export const categories = {
  title: 'Categories',
  description:
    'Used to group spending. A product can have at most one category.',
  nameRequired: 'Category name is required.',
  nameTooLong: 'Category name must be 100 characters or fewer.',
  created: 'Category "{{name}}" created.',
  renamed: 'Category renamed to "{{name}}".',
  deleted: 'Category "{{name}}" deleted.',
  createFailed: 'Could not create category',
  name: 'Category name',
  namePlaceholder: 'New category, for example Pets',
  nameHint:
    'Category names are unique (case-insensitive) and up to 100 characters.',
  add: 'Add',
  loading: 'Loading categories…',
  failed: 'Could not load categories',
  emptyTitle: 'No categories yet',
  emptyDescription:
    'Create your first category above to organize products across receipts.',
  list: 'Category list',
  renameLabel: 'Rename {{name}}',
  newName: 'New name',
  renameFailed: 'Could not rename category',
  deleteLabel: 'Delete {{name}}',
  deleteTitle: 'Delete "{{name}}"?',
  delete: 'Delete category',
  deleteFailed: 'Could not delete category',
  inUse_one: 'Category currently in use by {{count}} product',
  inUse_other: 'Category currently in use by {{count}} products',
  inUseWarning_one:
    'Deleting “{{name}}” will not delete any products. Instead, {{count}} product will stay in your catalog as uncategorised.',
  inUseWarning_other:
    'Deleting “{{name}}” will not delete any products. Instead, {{count}} products will stay in your catalog as uncategorised.',
  unusedWarning:
    'No products currently use “{{name}}”. Deleting this category cannot be undone.',
} as const;
