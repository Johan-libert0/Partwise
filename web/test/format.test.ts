import { expect, test } from 'vitest'
import { ago, num, plain, short, signedUsd, span, toUnits, usd } from '../src/lib/format.ts'

test('reads typed amounts exactly and refuses anything unclear', () => {
  expect(toUnits('1.5', 18)).toBe(1_500_000_000_000_000_000n)
  expect(toUnits('1,000.25', 6)).toBe(1_000_250_000n)
  expect(toUnits('.5', 6)).toBe(500_000n)
  expect(toUnits('0.1234567899', 6)).toBe(123_456n) // never rounds up
  for (const bad of ['', '.', '0', '0.0000001', '-1', 'abc', '1e5', '1.2.3']) expect(toUnits(bad, 6)).toBeNull()
  expect(toUnits(plain(123_456_789_012_345_678_901n, 18), 18)).toBe(123_456_789_012_345_678_901n)
})
test('shows money clearly', () => {
  expect(usd(1234.5)).toBe('$1,234.50')
  expect(usd(0.1234)).toBe('$0.1234')
  expect(usd(0.00012345)).toBe('$0.000123')
  expect(usd(2_500_000)).toBe('$2.5M')
  expect(usd(null)).toBe('–')
  expect(signedUsd(0.031)).toBe('+$0.03')
  expect(signedUsd(-6.392)).toBe('-$6.39')
  expect(signedUsd(-0.001)).toBe('$0.00')
  expect(num(0.00001234)).toBe('0.0000123')
})
test('shows time clearly', () => {
  expect(span(172_800)).toBe('2 d 0 h')
  expect(span(3_700)).toBe('1 h 1 min')
  expect(span(-5)).toBe('0 s')
  expect(ago(0, 7_200_000)).toBe('2 h ago')
  expect(short('0x1234567890abcdef1234567890abcdef12345678')).toBe('0x1234…5678')
})
