import { expect, test } from "bun:test";
import { parseRecipients } from "./recipients.ts";

// The URL as Bun gives it, where Komodo has already encoded quotes and spaces
function parse(to: string): string[] {
  return parseRecipients(new URL(`http://alerter:8080/?to=${to}`).href);
}

test.each([
  [
    "a comma in a quoted name",
    '"Doe, Alice" <alice@example.com>',
    ['"Doe, Alice" <alice@example.com>'],
  ],
  [
    "a quoted name between other recipients",
    'a+1@example.com, "Doe, Alice" <alice@example.com>,Ops Team <ops@example.com>',
    [
      "a+1@example.com",
      '"Doe, Alice" <alice@example.com>',
      "Ops Team <ops@example.com>",
    ],
  ],
  [
    "an escaped quote in a quoted name",
    String.raw`"Doe \", Alice" <alice@example.com>,b@example.com`,
    [String.raw`"Doe \", Alice" <alice@example.com>`, "b@example.com"],
  ],
  [
    "an escaped backslash at the end of a quoted name",
    String.raw`"Doe, Alice \\" <alice@example.com>,b@example.com`,
    [String.raw`"Doe, Alice \\" <alice@example.com>`, "b@example.com"],
  ],
  [
    "a quoted name without a space after it",
    '"Doe, Alice"<alice@example.com>',
    ['"Doe, Alice"<alice@example.com>'],
  ],
  [
    "a quoted part of an address",
    '"a,b"@example.com,<"c,d"@example.com>',
    ['"a,b"@example.com', '<"c,d"@example.com>'],
  ],
  [
    "a nickname in quotes",
    'Alice "Al" Doe <alice@example.com>',
    ['Alice "Al" Doe <alice@example.com>'],
  ],
  [
    "quotes next to other characters",
    'Ops ("on-call") <ops@example.com>,"Al"Doe <al@example.com>',
    ['Ops ("on-call") <ops@example.com>', '"Al"Doe <al@example.com>'],
  ],
  [
    "an address as a quoted name",
    '"a@example.com" <a@example.com>,b@example.com',
    ['"a@example.com" <a@example.com>', "b@example.com"],
  ],
  [
    "a list with empty entries",
    ",a@example.com, ,b@example.com,",
    ["a@example.com", "b@example.com"],
  ],
])("reads %s", (_, to, expected) => {
  expect(parse(to)).toEqual(expected);
});

test.each(["", " ", ",", " , "])("refuses the empty list '%s'", (to) => {
  expect(() => parse(to)).toThrow('Missing "to"');
});

// Each would otherwise be read as fewer recipients than were meant
test.each([
  ["is never closed", '"Doe, Alice <a@example.com>,b@example.com'],
  [
    "is closed by the next name's quote",
    '"Alice <a@example.com>, "Bob" <b@example.com>',
  ],
  [
    "is missing at the end of two names",
    '"Alice <a@example.com>, "Bob <b@example.com>',
  ],
  [
    "is missing at the start of two names",
    'Alice" <a@example.com>, Bob" <b@example.com>',
  ],
  [
    "is missing between two names",
    '"Alice <a@example.com>, Bob" <b@example.com>',
  ],
  [
    "is around several recipients",
    'a@example.com," b@example.com, c@example.com "',
  ],
  [
    "is escaped where the name should end",
    String.raw`"Doe, Alice\" <a@example.com>,b@example.com`,
  ],
  [
    "is escaped outside a quoted name",
    String.raw`Alice \"Al, Bob\" <b@example.com>`,
  ],
])("refuses a list where a quote %s", (_, to) => {
  expect(() => parse(to)).toThrow("Quotes");
});
