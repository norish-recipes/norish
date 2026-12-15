import { foldName } from "./fold-name";

/** Whether a GTIN's last digit is the check digit of the others (weights 3, 1 from the right). */
function hasCheckDigit(digits: string): boolean {
  let sum = 0;

  for (let i = digits.length - 2, weight = 3; i >= 0; i--, weight = 4 - weight) {
    sum += Number(digits[i]) * weight;
  }

  return (10 - (sum % 10)) % 10 === Number(digits.at(-1));
}

/** A UPC-E code written out as the UPC-A it stands for. */
function upcEToUpcA(code: string): string {
  const [system, d1, d2, d3, d4, d5, d6, check] = code;
  const middle =
    d6 === "0" || d6 === "1" || d6 === "2"
      ? `${d1}${d2}${d6}0000${d3}${d4}${d5}`
      : d6 === "3"
        ? `${d1}${d2}${d3}00000${d4}${d5}`
        : d6 === "4"
          ? `${d1}${d2}${d3}${d4}00000${d5}`
          : `${d1}${d2}${d3}${d4}${d5}0000${d6}`;

  return `${system}${middle}${check}`;
}

/**
 * A pack's code as Norish keys it, or null where it is no EAN-13, EAN-8, UPC-A or UPC-E: a UPC-A or
 * UPC-E is the EAN-13 it reads as elsewhere (a leading zero), so one pack is one code.
 */
export function barcodeKey(text: string): string | null {
  const digits = text.trim();

  if (!/^\d+$/.test(digits)) return null;
  if (digits.length === 13) return hasCheckDigit(digits) ? digits : null;
  if (digits.length === 12) return hasCheckDigit(digits) ? `0${digits}` : null;
  if (digits.length !== 8) return null;
  const upcA = digits[0] === "0" || digits[0] === "1" ? upcEToUpcA(digits) : null;
  const upcE = upcA !== null && hasCheckDigit(upcA) ? `0${upcA}` : null;

  // An EAN-8 starting with 0 is a shop's own, so a valid UPC-E there is the UPC-E.
  if (upcE && digits[0] === "0") return upcE;

  return hasCheckDigit(digits) ? digits : upcE;
}

/** A seeded food an answer's ingredient tags name, with its ancestors' ids. */
export interface TaggedFood {
  id: string;
  ancestorIds: readonly string[];
}

/**
 * The food an Open Food Facts answer names: of the seeded foods its tags name, the most specific
 * where they lie on one line of kinds ("semi-skimmed milk" over "milk"); else its product name, to
 * resolve as a typed name is; else null.
 */
export function barcodeAnswerFood<T extends TaggedFood>(
  tagged: readonly T[],
  productName: string | null
): { food: T } | { name: string } | null {
  const ids = new Set(tagged.map((food) => food.id));
  const deepest = tagged.find((food) =>
    [...ids].every((id) => id === food.id || food.ancestorIds.includes(id))
  );

  if (deepest) return { food: deepest };
  const name = productName?.trim() ?? "";

  return name !== "" && foldName(name) !== "" ? { name } : null;
}
