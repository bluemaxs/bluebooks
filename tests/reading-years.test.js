import test from "node:test";
import assert from "node:assert/strict";
import {
  recordedReadYears, updateReadingYears, readingCount, readingCountForSelection,
  groupBooks, restoreLibrary, recordRead,
} from "../core.js";

const book = (extra = {}) => ({
  id: "history-book", title: "阅读记录", author: "作者", status: "read",
  readCount: 3, readYears: [2023, 2024, 2025],
  finishedAt: "2025-06-15T12:00:00.000Z", rating: 4, notes: "保留笔记",
  sources: [], ...extra,
});

test("editing reading years moves annual counts and retains repeated years and other book data", () => {
  const original = book();
  const edited = { ...original, ...updateReadingYears(original, "2022、2024，2024") };
  assert.deepEqual(edited.readYears, [2022, 2024, 2024]);
  assert.equal(readingCountForSelection(edited, "2025"), 0);
  assert.equal(readingCountForSelection(edited, "2024"), 2);
  assert.equal(readingCountForSelection(edited, "2022"), 1);
  assert.equal(readingCountForSelection(edited, "unknown"), 0);
  assert.equal(readingCount(edited), 3);
  assert.equal(edited.finishedAt, null);
  assert.equal(edited.notes, original.notes);
  assert.equal(edited.rating, original.rating);
  assert.deepEqual(original.readYears, [2023, 2024, 2025]);
});

test("partially dated and cleared histories keep total counts and move missing years to unknown", () => {
  const original = book();
  const partial = { ...original, ...updateReadingYears(original, "2023") };
  assert.equal(readingCountForSelection(partial, "unknown"), 2);
  const cleared = { ...partial, ...updateReadingYears(partial, " \n ") };
  assert.deepEqual(cleared.readYears, []);
  assert.equal(cleared.finishedAt, null);
  assert.equal(readingCountForSelection(cleared, "2025"), 0);
  assert.equal(readingCountForSelection(cleared, "unknown"), 3);
  assert.equal(readingCount(cleared), 3);
});

test("legacy completion dates populate the editor and cannot reintroduce a cleared year", () => {
  const legacy = book({ readYears: [], readCount: 1 });
  assert.deepEqual(recordedReadYears(legacy), [2025]);
  assert.equal(updateReadingYears(legacy, "2025").finishedAt, legacy.finishedAt);
  const corrected = { ...legacy, ...updateReadingYears(legacy, "2021") };
  assert.equal(corrected.finishedAt, null);
  assert.equal(readingCountForSelection(corrected, "2021"), 1);
  const cleared = { ...legacy, ...updateReadingYears(legacy, "") };
  assert.deepEqual(recordedReadYears(cleared), []);
  assert.equal(readingCountForSelection(cleared, "unknown"), 1);
  assert.deepEqual(recordedReadYears(book({ readYears: [], finishedAt: "invalid" })), []);
});

test("editing earlier readings preserves a matching completion date and never invents one", () => {
  const original = book();
  assert.equal(updateReadingYears(original, "2021,2022,2025").finishedAt, original.finishedAt);
  const unknown = book({ readYears: [], finishedAt: null });
  assert.equal(updateReadingYears(unknown, "2025").finishedAt, null);
});

test("invalid years and excess entries reject the entire edit without changing the book", () => {
  const original = book();
  for (const value of ["1899", "10000", "2024.5", "2e3", "2024年", "-2024", "2024/2025", "2024,wrong", "2024-01-01"]) {
    assert.throws(() => updateReadingYears(original, value), /四位年份/);
  }
  assert.throws(() => updateReadingYears(original, "2021 2022 2023 2024"), /最多填写 3 个年份/);
  assert.deepEqual(original.readYears, [2023, 2024, 2025]);
  assert.deepEqual(updateReadingYears(original, "1900\n2024;9999").readYears, [1900, 2024, 9999]);
});

test("corrected years survive duplicate grouping and JSON restore including cleared history", () => {
  const originals = [book(), book({ id: "other-source", readYears: [2024], readCount: 1 })];
  for (const value of ["2021、2021", ""]) {
    const changes = updateReadingYears(groupBooks(originals)[0], value);
    const edited = originals.map(b => ({ ...b, ...changes }));
    const restored = restoreLibrary(JSON.parse(JSON.stringify({ version: 1, books: edited }))).books;
    const grouped = groupBooks(restored)[0];
    assert.deepEqual(grouped.readYears, changes.readYears);
    assert.equal(grouped.finishedAt, null);
    assert.equal(readingCount(grouped), 3);
    assert.equal(readingCountForSelection(grouped, "unknown"), value ? 1 : 3);
  }
});

test("recording a reread after year correction retains the corrected history", () => {
  const original = book({ status: "reading" });
  const corrected = { ...original, ...updateReadingYears(original, "2020、2021") };
  assert.equal(corrected.status, "reading");
  const reread = { ...corrected, ...recordRead(corrected, new Date("2026-06-15T12:00:00Z")) };
  assert.deepEqual(reread.readYears, [2020, 2021, 2026]);
  assert.equal(readingCount(reread), 4);
  assert.equal(readingCountForSelection(reread, "unknown"), 1);
});
