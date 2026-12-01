export const pinLength = 6
export const pinPattern = '[0-9]{6}'

export function isPin(value: unknown): value is string {
  return typeof value === 'string' && value.length === pinLength && new RegExp(pinPattern).test(value)
}
