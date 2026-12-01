export const minPinLength = 6
export const maxPasswordLength = 128
export const pinPattern = `[0-9]{${minPinLength},${maxPasswordLength}}`

export function isPin(value: unknown): value is string {
  return typeof value === 'string'
    && value.length >= minPinLength
    && value.length <= maxPasswordLength
    && !/[^0-9]/.test(value)
}
