/** The native header's title text, shared by the stacks' `headerTitleStyle` and `ModalHeader`'s two-line title. */
export const HEADER_TITLE_STYLE = { fontSize: 17, fontWeight: "600" } as const;

export const HEADER_SUBTITLE_SIZE = 12.5;

/** The two-line title view's widest, on a bar with room to spare. */
export const HEADER_TITLE_MAX_WIDTH = 200;

/** A glass bar item's width, and the bar's inset at each side. */
const BAR_ITEM = 44;
const BAR_INSET = 16;

/** A text item's width: the label at about 9 pt a character, plus its padding. */
const textItemWidth = (label: string) => label.length * 9 + 32;

/** The two-line title view's widest on a bar `screenWidth` wide: centred, it keeps clear of the
 * wider side, the Close or Back item on the left, `glyphs` glass items and a `text` item on the
 * right. */
// ponytail: the label width is a character-count estimate, not measured; measure if a wide script clips.
export const headerTitleWidth = (screenWidth: number, glyphs: number, text?: string) => {
  const right = glyphs * (BAR_ITEM + 8) + (text ? textItemWidth(text) : 0);
  const side = BAR_INSET + Math.max(BAR_ITEM, right) + 8;

  return Math.max(0, Math.min(HEADER_TITLE_MAX_WIDTH, screenWidth - 2 * side));
};
