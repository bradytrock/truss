import assert from "node:assert/strict";
import {
  caretAfterMoneyChars,
  completeMoneyDraft,
  formatMoneyDraft,
  formatMoneyField,
  formatMoneyGrouping,
  moneyAmount,
  moneyDraft,
  moneyDraftFromValue,
} from "./money-input.ts";

assert.equal(moneyDraft(""), "");
assert.equal(moneyDraft("1441.20"), "1441.20");
assert.equal(moneyDraft("$1,441.20"), "1441.20");
assert.equal(moneyDraft("1441.239"), "1441.23");
assert.equal(moneyDraft("."), "0.");
assert.equal(moneyDraft("00012"), "12");
assert.equal(moneyDraft("00.5"), "0.5");
assert.equal(moneyDraft("-40"), "-40");
assert.equal(moneyDraft("-$1,760.00"), "-1760.00");
assert.equal(moneyDraft("$-1,760"), "-1760");
assert.equal(moneyDraft("-"), "-");
assert.equal(moneyDraft("-."), "-0.");

assert.equal(formatMoneyDraft(""), "");
assert.equal(formatMoneyDraft("1441"), "$1,441");
assert.equal(formatMoneyDraft("1441."), "$1,441.");
assert.equal(formatMoneyDraft("1441.2"), "$1,441.2");
assert.equal(formatMoneyDraft("0."), "$0.");
assert.equal(formatMoneyDraft("-"), "-$");
assert.equal(formatMoneyDraft("-1760"), "-$1,760");
assert.equal(formatMoneyDraft("-1760.5"), "-$1,760.5");

assert.equal(formatMoneyGrouping("1441.2"), "1,441.2");
assert.equal(formatMoneyGrouping("-1760.5"), "-1,760.5");
assert.equal(formatMoneyField(1441.2), "$1,441.20");
assert.equal(formatMoneyField("1441.2"), "$1,441.20");
assert.equal(formatMoneyField(-1760), "-$1,760.00");
assert.equal(formatMoneyField("-1760"), "-$1,760.00");
assert.equal(formatMoneyField(""), "");
assert.equal(formatMoneyField(null), "");
assert.equal(formatMoneyField("-"), "");

assert.equal(moneyDraftFromValue(1441.2), "1441.20");
assert.equal(moneyDraftFromValue(-1760), "-1760.00");
assert.equal(moneyDraftFromValue("1441.20"), "1441.20");
assert.equal(moneyDraftFromValue("-1760.00"), "-1760.00");
assert.equal(moneyDraftFromValue(""), "");
assert.equal(completeMoneyDraft("1441.2"), "1441.20");
assert.equal(completeMoneyDraft("1441."), "1441.00");
assert.equal(completeMoneyDraft("-1760.5"), "-1760.50");
assert.equal(completeMoneyDraft("-"), "");
assert.equal(completeMoneyDraft(""), "");

assert.equal(moneyAmount("$1,441.20"), 1441.2);
assert.equal(moneyAmount("-$1,760.00"), -1760);
assert.equal(moneyAmount("-40"), -40);
assert.equal(moneyAmount(""), null);
assert.equal(moneyAmount("-"), null);
assert.equal(moneyAmount("14."), 14);

assert.equal(caretAfterMoneyChars("$1,441.20", 0), 1);
assert.equal(caretAfterMoneyChars("$1,441.20", 4), 6);
assert.equal(caretAfterMoneyChars("$1,441.20", 5), 7);
assert.equal(caretAfterMoneyChars("-$1,760.00", 0), 2);
assert.equal(caretAfterMoneyChars("-$1,760.00", 1), 1);
assert.equal(caretAfterMoneyChars("-$1,760.00", 2), 3);

console.log("money-input.test.ts ok");
