import { getCurrencyMinorUnits } from "@/data/currencies";

/** Exact decimal multiplication with the backend's midpoint-to-even policy. */
export function multiplyCurrency(amount: string, rate: string, currency: string, policy = "BankersEven"): string {
  const decimal = (raw: string) => {
    const match = /^(\d+)(?:\.(\d*))?(?:e([+-]?\d+))?$/i.exec(raw.trim().replace(/^\+/, "").replace(/^\./, "0."));
    if (!match || Math.abs(Number(match[3] ?? 0)) > 100) throw new Error("Invalid decimal amount");
    const scale = (match[2]?.length ?? 0) - Number(match[3] ?? 0);
    return { value: BigInt(match[1] + (match[2] ?? "")) * 10n ** BigInt(Math.max(0, -scale)), scale: Math.max(0, scale) };
  };
  const a = decimal(amount), b = decimal(rate), minor = getCurrencyMinorUnits(currency);
  const scale = a.scale + b.scale - minor;
  const product = a.value * b.value * 10n ** BigInt(Math.max(0, -scale));
  const divisor = 10n ** BigInt(Math.max(0, scale));
  let rounded = product / divisor;
  const remainder = product % divisor;
  if (remainder * 2n > divisor || (remainder * 2n === divisor && (policy !== "BankersEven" && policy !== "ToEven" || rounded % 2n !== 0n))) rounded++;
  const digits = rounded.toString().padStart(minor + 1, "0");
  return minor ? `${digits.slice(0, -minor)}.${digits.slice(-minor)}` : digits;
}

/** Exact decimal reciprocal (1 / rate) rounded half-to-even without binary floating-point drift. */
export function invertRate(rate: string, maxDecimals = 12): string {
  const match = /^(\d+)(?:\.(\d*))?(?:e([+-]?\d+))?$/i.exec(rate.trim().replace(/^\+/, "").replace(/^\./, "0."));
  if (!match || Math.abs(Number(match[3] ?? 0)) > 100) throw new Error("Invalid decimal rate");
  const rawScale = (match[2]?.length ?? 0) - Number(match[3] ?? 0);
  const numerator = 10n ** BigInt(Math.max(0, rawScale) + maxDecimals);
  const denominator = BigInt(match[1] + (match[2] ?? "")) * 10n ** BigInt(Math.max(0, -rawScale));
  if (denominator <= 0n) throw new Error("Rate must be positive");
  let quotient = numerator / denominator;
  const remainder = numerator % denominator;
  if (remainder * 2n > denominator || (remainder * 2n === denominator && quotient % 2n !== 0n)) quotient++;
  const digits = quotient.toString().padStart(maxDecimals + 1, "0");
  if (maxDecimals === 0) return digits;
  const intPart = digits.slice(0, -maxDecimals);
  const fracPart = digits.slice(-maxDecimals).replace(/0+$/, "");
  return fracPart ? `${intPart}.${fracPart}` : intPart;
}
