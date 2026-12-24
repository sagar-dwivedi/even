const format = new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR' })

export const formatPaise = (paise: number) => format.format(paise / 100)

/** "12.5" -> 1250. Null unless it's a positive amount with at most two decimals. */
export function parseRupees(input: string): number | null {
  const match = /^(\d*)(?:\.(\d{0,2}))?$/.exec(input.trim().replaceAll(',', ''))
  if (!match) return null
  const paise = Number(match[1] || 0) * 100 + Number((match[2] ?? '').padEnd(2, '0'))
  return paise > 0 ? paise : null
}
