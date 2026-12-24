import { expect, test } from 'bun:test'
import { parseRupees } from './money'

test('reads rupees as whole paise', () => {
  expect(parseRupees('450')).toBe(45000)
  expect(parseRupees(' 1,234.5 ')).toBe(123450)
  expect(parseRupees('0.29')).toBe(29)
  expect(parseRupees('.5')).toBe(50)
})

test('rejects anything else', () => {
  for (const bad of ['', '.', '0', '-5', '1.234', '1e3', 'abc']) expect(parseRupees(bad)).toBeNull()
})
