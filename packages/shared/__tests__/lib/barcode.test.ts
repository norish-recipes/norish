import { describe, expect, it } from "vitest";

import { barcodeAnswerFood, barcodeKey } from "@norish/shared/lib/barcode";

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
