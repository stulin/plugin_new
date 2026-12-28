export interface FillItem {
  ref: string;
  value: string;
}

export const MAX_FILL_ITEMS = 300;
const MAX_REF_LENGTH = 128;
const MAX_VALUE_LENGTH = 20_000;

export function parseFillItems(value: unknown): FillItem[] | null {
  if (!Array.isArray(value) || value.length === 0 || value.length > MAX_FILL_ITEMS) {
    return null;
  }
  const items: FillItem[] = [];
  for (const entry of value) {
    if (
      !entry ||
      typeof entry !== "object" ||
      typeof (entry as FillItem).ref !== "string" ||
      (entry as FillItem).ref.length === 0 ||
      (entry as FillItem).ref.length > MAX_REF_LENGTH ||
      typeof (entry as FillItem).value !== "string" ||
      (entry as FillItem).value.length > MAX_VALUE_LENGTH
    ) {
      return null;
    }
    items.push({
      ref: (entry as FillItem).ref,
      value: (entry as FillItem).value,
    });
  }
  return items;
}
