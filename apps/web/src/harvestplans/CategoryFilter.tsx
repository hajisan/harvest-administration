import type { Category } from '../crops/cropsApi'
import { SelectButton } from '../ui/SelectButton'
import { ALL_CATEGORIES } from './plannedCategories'

interface Props {
  categories: readonly { category: Category; count: number }[]
  /** A category's id, or `ALL_CATEGORIES`. */
  value: string
  onChange(categoryId: string): void
}

/** Narrows the harvest plan to one category (US-HL-03). */
export function CategoryFilter({ categories, value, onChange }: Props) {
  return (
    <SelectButton
      label="Kategori"
      labelHidden
      value={value}
      options={[
        { value: ALL_CATEGORIES, label: 'Alle kategorier', short: 'Alle' },
        ...categories.map(({ category, count }) => ({
          value: category.id,
          label: `${category.name} (${count})`,
          short: category.name,
        })),
      ]}
      onChange={onChange}
    />
  )
}
