import type { Language } from "@/i18n/translations";

export type Currency = {
  code: string;
  numericCode: string;
  minorUnits: number;
  names: Record<Language, string>;
  emoji: string;
  emojiCode: string;
};

export type ConversionResult = {
  from: string;
  to: string;
  amount: number;
  result: number;
  rate: number;
  exactResult?: string;
  exactRate?: string;
  roundingPolicy?: string;
  timestamp: string;
  quoteTimestamp?: string;
  provider?: string;
  isStale?: boolean;
};

export type Favorite = {
  from: string;
  to: string;
};

export type PlatformConversionRequest = {
  from: string;
  to: string;
  amount: string;
};

export type PlatformConversionResponse = {
  roundingPolicy?: string;
  from: string;
  to: string;
  amount: string | number;
  convertedAmount: string | number;
  rate: string | number;
  quoteTimestamp: string;
  provider: string;
  isStale?: boolean;
};
