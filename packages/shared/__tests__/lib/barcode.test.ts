import { describe, expect, it } from "vitest";

import {
  BARCODE_GONE_MS,
  barcodeAnswerFood,
  barcodeKey,
  barcodeSightings,
  writtenBarcode,
} from "@norish/shared/lib/barcode";

describe("barcodeKey", () => {
  it("keeps an EAN-13 and an EAN-8 as read", () => {
    expect(barcodeKey("5449000000996")).toBe("5449000000996");
    expect(barcodeKey(" 96385074 ")).toBe("96385074");
  });

  it("reads a UPC-A as the EAN-13 with its leading zero", () => {
    expect(barcodeKey("036000291452")).toBe("0036000291452");
    expect(barcodeKey("0036000291452")).toBe("0036000291452");
  });

  it("writes a UPC-E out as the EAN-13 of its UPC-A", () => {
    expect(barcodeKey("04252614")).toBe("0042100005264");
  });

  it("reads eight digits starting with 0, valid as both an EAN-8 and a UPC-E, as the UPC-E", () => {
    expect(barcodeKey("04250159")).toBe("0042501000059");
  });

  it("keeps an EAN-8 whose UPC-E reading is no well-formed UPC-E, so it shares no key", () => {
    expect(barcodeKey("04201052")).toBe("04201052");
    expect(barcodeKey("04201542")).toBe("0042010000052");
  });

  it("refuses a wrong check digit, other lengths and anything but digits", () => {
    expect(barcodeKey("5449000000997")).toBeNull();
    expect(barcodeKey("12345")).toBeNull();
    expect(barcodeKey("54490000009960")).toBeNull();
    expect(barcodeKey("544900000099a")).toBeNull();
    expect(barcodeKey("../../5449000")).toBeNull();
    expect(barcodeKey("")).toBeNull();
  });
});

describe("barcodeAnswerFood", () => {
  const milk = { id: "milk", ancestorIds: ["dairy"] };
  const dairy = { id: "dairy", ancestorIds: [] };
  const semiSkimmed = { id: "semi-skimmed", ancestorIds: ["milk", "dairy"] };
  const sugar = { id: "sugar", ancestorIds: [] };

  it("takes the most specific food on one line of kinds", () => {
    expect(barcodeAnswerFood([milk, semiSkimmed, dairy], "Halfvolle melk")).toEqual({
      food: semiSkimmed,
    });
    expect(barcodeAnswerFood([sugar], null)).toEqual({ food: sugar });
  });

  it("reads the product name where the foods lie on two lines", () => {
    expect(barcodeAnswerFood([milk, sugar], "  Chocolate milk ")).toEqual({
      name: "Chocolate milk",
    });
  });

  it("answers nothing where neither a food nor a name is there", () => {
    expect(barcodeAnswerFood([], null)).toBeNull();
    expect(barcodeAnswerFood([], "  ")).toBeNull();
    expect(barcodeAnswerFood([milk, sugar], "!?")).toBeNull();
  });
});

describe("barcodeSightings", () => {
  const MILK = "8718907412308";
  const BUTTER = "5410188031300";
  const clock = () => {
    let at = 0;

    return { now: () => at, pass: (ms: number) => (at += ms) };
  };

  it("counts a code in view once, however many frames report it", () => {
    const time = clock();
    const { seen } = barcodeSightings(time.now);

    expect(seen([MILK])).toEqual([MILK]);
    for (let frame = 0; frame < 30; frame++) {
      time.pass(100);
      expect(seen([MILK])).toEqual([]);
    }
  });

  it("counts it again after it was out of sight for a second, not before", () => {
    const time = clock();
    const { seen } = barcodeSightings(time.now);

    seen([MILK]);
    time.pass(900);
    expect(seen([MILK])).toEqual([]);
    time.pass(BARCODE_GONE_MS);
    expect(seen([MILK])).toEqual([MILK]);
  });

  it("counts two codes in one frame as two scans, and one code twice in a frame once", () => {
    const { seen } = barcodeSightings(clock().now);

    expect(seen([MILK, BUTTER, MILK])).toEqual([MILK, BUTTER]);
  });

  it("ignores what is no barcode and keys a UPC-A as its EAN-13", () => {
    const { seen } = barcodeSightings(clock().now);

    expect(seen(["hello", "1234567890123", "036000291452"])).toEqual(["0036000291452"]);
    expect(seen(["0036000291452"])).toEqual([]);
  });
});

describe("writtenBarcode", () => {
  it("groups a code as it is printed under its bars", () => {
    expect(writtenBarcode("8718907412308")).toBe("8 718907 412308");
    expect(writtenBarcode("96385074")).toBe("9638 5074");
  });
});
