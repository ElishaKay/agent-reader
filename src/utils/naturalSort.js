const collator = new Intl.Collator(undefined, {
  numeric: true,
  sensitivity: 'base',
});

export function naturalCompare(a, b) {
  return collator.compare(a, b);
}

export function naturalSort(values) {
  return [...values].sort(naturalCompare);
}
