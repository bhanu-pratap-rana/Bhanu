import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import {
  READING_LINE,
  READING_LINE_MARGIN,
  activeHome,
  nextLineState,
  parseBarHeight,
  readingLineMargin,
  readingLineY,
} from "./reading-line";

describe("the reading line", () => {
  it("is the 45%-50% band MemoryCore has always used", () => {
    expect(READING_LINE).toEqual({ top: 0.45, bottom: 0.5 });
    expect(READING_LINE_MARGIN).toBe("-45% 0px -50% 0px");
  });

  it("without a bar, the px margin is the same band as the % one", () => {
    expect(readingLineMargin(1000)).toBe("-450px 0px -500px 0px");
    expect(readingLineY(1000)).toBe(450);
  });

  it("with a fixed bar, the band sits at the same place in the view left under it", () => {
    // 800px view, 52px bar: 748px visible; 45% of that starts 336.6px below the bar.
    expect(readingLineY(800, 52)).toBeCloseTo(52 + 0.45 * 748);
    expect(readingLineMargin(800, 52)).toBe("-389px 0px -374px 0px");
  });

  it("keeps a band at least 1px tall, whatever the numbers", () => {
    for (const [h, bar] of [
      [1, 0],
      [600, 0],
      [600, 52],
      [37, 20],
    ]) {
      const [top, , bottom] = readingLineMargin(h, bar)
        .split(" ")
        .map((part) => -Number.parseFloat(part));
      expect(top + bottom).toBeLessThan(h);
    }
  });

  it("falls back to the % band for junk sizes and ignores a junk bar", () => {
    expect(readingLineMargin(0)).toBe(READING_LINE_MARGIN);
    expect(readingLineMargin(Number.NaN)).toBe(READING_LINE_MARGIN);
    expect(readingLineMargin(1000, Number.NaN)).toBe(readingLineMargin(1000));
    expect(readingLineMargin(1000, -40)).toBe(readingLineMargin(1000));
    // A bar taller than the view cannot push the band off it.
    expect(readingLineY(400, 900)).toBeLessThan(400);
  });
});

describe("nextLineState", () => {
  it("adds what entered the band and drops what left it, without mutating", () => {
    const before = new Set(["work"]);
    const after = nextLineState(before, [
      { id: "work-atal-ai-2-0", intersecting: true },
      { id: "work", intersecting: true },
      { id: "top", intersecting: false },
    ]);
    expect([...after].sort()).toEqual(["work", "work-atal-ai-2-0"]);
    expect([...before]).toEqual(["work"]);
    expect([...nextLineState(after, [{ id: "work-atal-ai-2-0", intersecting: false }])]).toEqual([
      "work",
    ]);
  });
});

describe("activeHome", () => {
  const order = ["top", "work", "work-atal-ai-2-0", "work-hindi-semantic-search", "experience"];

  it("is the deepest home on the line: a row wins over the section around it", () => {
    expect(activeHome(new Set(["work", "work-atal-ai-2-0"]), order)).toBe("work-atal-ai-2-0");
  });

  it("takes the later of two rows sharing the band", () => {
    expect(
      activeHome(["work-hindi-semantic-search", "work", "work-atal-ai-2-0"], order),
    ).toBe("work-hindi-semantic-search");
  });

  it("ignores ids it does not know and falls back when nothing is on the line", () => {
    expect(activeHome(["footer-thing"], order)).toBeNull();
    expect(activeHome([], order, "work")).toBe("work");
    expect(activeHome(new Set(), order)).toBeNull();
  });
});

describe("--bar-h, read once for every consumer", () => {
  it("takes px as is and rem at the root font size", () => {
    expect(parseBarHeight("52px", 16)).toBe(52);
    expect(parseBarHeight(" 3.25rem ", 16)).toBe(52);
    expect(parseBarHeight("3.25rem", 20)).toBe(65);
  });

  it("is 0 for no bar, junk, negatives and units it cannot resolve", () => {
    expect(parseBarHeight("0px", 16)).toBe(0);
    expect(parseBarHeight("", 16)).toBe(0);
    expect(parseBarHeight("auto", 16)).toBe(0);
    expect(parseBarHeight("-4px", 16)).toBe(0);
    expect(parseBarHeight("5vh", 16)).toBe(0);
  });

  it("falls back to 16px a rem when the root font size is junk", () => {
    expect(parseBarHeight("2rem", Number.NaN)).toBe(32);
  });
});

describe("one reader of --bar-h", () => {
  it("only reading-line.ts reads --bar-h from the DOM", () => {
    const src = fileURLToPath(new URL("..", import.meta.url));
    const readers: string[] = [];
    const walk = (dir: string) => {
      for (const entry of readdirSync(dir, { withFileTypes: true })) {
        const path = join(dir, entry.name);
        if (entry.isDirectory()) walk(path);
        else if (/\.tsx?$/.test(entry.name) && !/\.test\.tsx?$/.test(entry.name)) {
          if (/getPropertyValue\(\s*["']--bar-h["']/.test(readFileSync(path, "utf8"))) {
            readers.push(path.slice(src.length));
          }
        }
      }
    };
    walk(src);
    expect(readers).toEqual(["lib/reading-line.ts"]);
  });
});
