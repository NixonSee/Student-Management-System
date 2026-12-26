import assert from "node:assert/strict";
import { test } from "node:test";
import { courseAccent } from "../../src/lib/lecturer/course-accent";

test("existing course IDs match the approved accents", () => {
  assert.equal(courseAccent("COURSE001"), "violet");
  assert.equal(courseAccent("COURSE002"), "blue");
  assert.equal(courseAccent("COURSE003"), "teal");
});

test("course accents remain stable when the list is reordered or filtered", () => {
  const courses = ["COURSE001", "COURSE002", "COURSE003", "new-course-6a8c"];
  const byId = new Map(courses.map((id) => [id, courseAccent(id)]));
  for (const id of courses.slice().reverse().slice(0, 3)) {
    assert.equal(courseAccent(id), byId.get(id));
  }
});

test("any number of new course IDs uses the same muted palette", () => {
  const allowed = new Set(["violet", "blue", "teal", "sand"]);
  for (let i = 0; i < 1000; i++) {
    const id = `new-offering-${i}`;
    assert.ok(allowed.has(courseAccent(id)));
    assert.equal(courseAccent(id), courseAccent(id));
  }
});
