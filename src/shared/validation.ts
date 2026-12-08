import { HttpError } from "./http-error";

export const recordId =
  /^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/i;

export function optionalDate(value: unknown, field: string) {
  if (value === undefined || value === null) return value;
  if (typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value)) {
    const date = new Date(value + "T00:00:00Z");
    if (
      Number.isFinite(+date) &&
      date.toISOString().slice(0, 10) === value &&
      !value.startsWith("0000")
    )
      return value;
  }
  throw new HttpError(422, "INVALID_TASK", field);
}

export function requiredText(
  value: unknown,
  field: string,
  code = "INVALID_TASK",
) {
  if (typeof value !== "string" || !value.trim())
    throw new HttpError(422, code, field);
  return value;
}

export function positiveInteger(value: unknown, field: string) {
  if (typeof value !== "number" || !Number.isSafeInteger(value) || value < 1)
    throw new HttpError(422, "INVALID_VERSION", field);
  return value;
}
