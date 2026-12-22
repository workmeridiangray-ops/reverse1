import { describe, expect, test } from "vitest";
import { amountInWords, numberToWordsIndian } from "./words";

describe("amount in words (Indian numbering)", () => {
  test("whole numbers", () => {
    expect(numberToWordsIndian(0)).toBe("Zero");
    expect(numberToWordsIndian(19)).toBe("Nineteen");
    expect(numberToWordsIndian(100)).toBe("One Hundred");
    expect(numberToWordsIndian(1000)).toBe("One Thousand");
    expect(numberToWordsIndian(123456)).toBe("One Lakh Twenty Three Thousand Four Hundred Fifty Six");
    expect(numberToWordsIndian(10_000_000)).toBe("One Crore");
    expect(numberToWordsIndian(1_234_567_890)).toBe("One Hundred Twenty Three Crore Forty Five Lakh Sixty Seven Thousand Eight Hundred Ninety");
  });
  test("rupees and paise", () => {
    expect(amountInWords(590000)).toBe("Rupees Five Thousand Nine Hundred Only");
    expect(amountInWords(12345)).toBe("Rupees One Hundred Twenty Three and Forty Five Paise Only");
    expect(amountInWords(5)).toBe("Rupees Zero and Five Paise Only");
    expect(() => amountInWords(-1)).toThrow();
    expect(() => amountInWords(1.5)).toThrow();
  });
});
