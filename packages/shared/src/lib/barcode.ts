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

/** A UPC-A's 10 middle digits as UPC-E's six, or null where no rule compresses them. */
function compressUpcA(middle: string): string | null {
  const [m1, m2, m3, m4, m5, p1, p2, p3, p4, p5] = middle;

  if (Number(m3) <= 2 && `${m4}${m5}${p1}${p2}` === "0000") return `${m1}${m2}${p3}${p4}${p5}${m3}`;
  if (`${m4}${m5}${p1}${p2}${p3}` === "00000") return `${m1}${m2}${m3}${p4}${p5}3`;
  if (`${m5}${p1}${p2}${p3}${p4}` === "00000") return `${m1}${m2}${m3}${m4}${p5}4`;
  if (`${p1}${p2}${p3}${p4}` === "0000" && Number(p5) >= 5) return `${m1}${m2}${m3}${m4}${m5}${p5}`;

  return null;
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
  // Well-formed only where its UPC-A compresses back to it: a shorter rule's forms are no UPC-E.
  const wellFormed = upcA !== null && compressUpcA(upcA.slice(1, 11)) === digits.slice(1, 7);
  const upcE = wellFormed && hasCheckDigit(upcA) ? `0${upcA}` : null;

  // An EAN-8 starting with 0 is a shop's own, so a valid UPC-E there is the UPC-E.
  if (upcE && digits[0] === "0") return upcE;

  return hasCheckDigit(digits) ? digits : upcE;
}

/** A seeded food an answer's ingredient tags name, with its ancestors' ids. */
export interface TaggedFood {
  id: string;
  ancestorIds: readonly string[];
}

/** An Open Food Facts answer's food: the most specific seeded food its tags name where they lie on
 * one line of kinds, else its product name to resolve as typed, else null. */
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

/** How long a code is out of sight before it counts as a new pack. */
export const BARCODE_GONE_MS = 1_000;

/**
 * The scanner's rule, as a camera reports codes many times a second: a code in view counts once,
 * and again only once it was out of sight for `BARCODE_GONE_MS`. `seen` takes one frame's texts and
 * gives the codes that count, keyed; texts that are no barcode are ignored.
 */
export function barcodeSightings(now: () => number = Date.now) {
  const lastSeen = new Map<string, number>();

  return {
    seen(texts: readonly string[]): string[] {
      const at = now();
      const counted: string[] = [];

      for (const text of texts) {
        const code = barcodeKey(text);

        if (code === null) continue;
        const last = lastSeen.get(code);

        lastSeen.set(code, at);
        if (last === undefined || at - last >= BARCODE_GONE_MS) counted.push(code);
      }

      return counted;
    },
  };
}

/** A code as printed under its bars: "8 718907 412308", "9638 5074". */
export function writtenBarcode(code: string): string {
  if (code.length === 13) return `${code[0]} ${code.slice(1, 7)} ${code.slice(7)}`;
  if (code.length === 8) return `${code.slice(0, 4)} ${code.slice(4)}`;

  return code;
}
