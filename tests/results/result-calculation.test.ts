import assert from "node:assert/strict";
import { test } from "node:test";
import { Prisma } from "../../src/generated/prisma/client";
import { calculateResult, type AssessmentMark } from "../../src/lib/results/result-calculation";

function calculate(assessments: AssessmentMark[]) {
  const result = calculateResult(assessments);
  if (!result.ok) assert.fail(result.error);
  return result.value;
}

function expectError(assessments: AssessmentMark[], message: RegExp) {
  const result = calculateResult(assessments);
  assert.equal(result.ok, false);
  assert.match(result.error, message);
}

const examples = [
  {
    name: "A",
    assessments: [
      { score: 80, maxMark: 100, weight: 30 },
      { score: 16, maxMark: 20, weight: 20 },
      { score: 72, maxMark: 100, weight: 50 },
    ],
    contributions: ["24", "16", "36"],
    expected: ["76.00", "A", 3.70, "Distinction", "PASS"],
  },
  {
    name: "B",
    assessments: [
      { score: 80, maxMark: 100, weight: 50 },
      { score: 11, maxMark: 20, weight: 20 },
      { score: 70, maxMark: 100, weight: 30 },
    ],
    contributions: ["40", "11", "21"],
    expected: ["72.00", "B+", 3.30, "Credit", "PASS"],
  },
  {
    name: "C",
    assessments: [
      { score: 50, maxMark: 100, weight: 30 },
      { score: 10, maxMark: 20, weight: 20 },
      { score: 40, maxMark: 100, weight: 50 },
    ],
    contributions: ["15", "10", "20"],
    expected: ["45.00", "D", 1.70, "Fail (Marginal)", "FAIL"],
  },
];

for (const example of examples) {
  test(`example ${example.name} returns the expected breakdown and final result`, () => {
    const { contributions, finalPercentage, grade, gradePoint, classification, outcome } = calculate(example.assessments);
    assert.deepEqual(contributions.map((value) => value.toString()), example.contributions);
    assert.deepEqual([finalPercentage.toFixed(2), grade, gradePoint, classification, outcome], example.expected);
  });
}

test("all genuine zeros give F- and FAIL", () => {
  const result = calculate([{ score: "0.00", maxMark: 30, weight: 60 }, { score: 0, maxMark: 50, weight: 40 }]);
  assert.equal(result.finalPercentage.toFixed(2), "0.00");
  assert.equal(result.grade, "F-");
  assert.equal(result.outcome, "FAIL");
});

test("full scores with different maxima and weights totalling 100.00 give A+", () => {
  const result = calculate([
    { score: 11, maxMark: 11, weight: "33.33" },
    { score: 99.99, maxMark: 99.99, weight: "33.33" },
    { score: 7, maxMark: 7, weight: "33.34" },
  ]);
  assert.equal(result.finalPercentage.toFixed(2), "100.00");
  assert.equal(result.grade, "A+");
});

test("one zero does not impose an independent failure condition", () => {
  const result = calculate([{ score: 20, maxMark: 20, weight: 60 }, { score: 0, maxMark: 100, weight: 40 }]);
  assert.equal(result.finalPercentage.toFixed(2), "60.00");
  assert.equal(result.outcome, "PASS");
});

test("Prisma decimals, fractional scores and weights preserve intermediate precision", () => {
  const result = calculate([
    { score: new Prisma.Decimal("7.5"), maxMark: new Prisma.Decimal(10), weight: new Prisma.Decimal("33.33") },
    { score: "12.5", maxMark: "25", weight: "66.67" },
  ]);
  assert.deepEqual(result.contributions.map((value) => value.toString()), ["24.9975", "33.335"]);
  // Rounding the two contributions first would incorrectly produce 58.34.
  assert.equal(result.finalPercentage.toFixed(2), "58.33");
});

test("repeating contributions on a half-up boundary total exactly 25 + 24.995 before rounding", () => {
  const result = calculate([
    { score: 5, maxMark: 11, weight: 25 },
    { score: 5, maxMark: 11, weight: 25 },
    { score: 1, maxMark: 11, weight: 25 },
    { score: 4999, maxMark: 5000, weight: 25 },
  ]);
  assert.equal(result.contributions[0].toFixed(8), "11.36363636");
  assert.equal(result.finalPercentage.toFixed(2), "50.00");
  assert.equal(result.grade, "C-");
});

for (const [score, raw, rounded, grade] of [
  [159.99, "79.995", "80.00", "A+"],
  [99.99, "49.995", "50.00", "C-"],
  [99.97, "49.985", "49.99", "D"],
] as const) {
  test(`${raw} rounds half-up to ${rounded} before grading as ${grade}`, () => {
    const result = calculate([{ score, maxMark: 200, weight: 100 }]);
    assert.equal(result.contributions[0].toString(), raw);
    assert.equal(result.finalPercentage.toFixed(2), rounded);
    assert.equal(result.grade, grade);
  });
}

test("empty lists and missing scores are rejected with the assessment position", () => {
  expectError([], /at least one assessment/i);
  expectError([{ score: 20, maxMark: 20, weight: 60 }, { maxMark: 100, weight: 40 }], /assessment 2.*score/i);
  for (const score of [null, undefined, "", "   "]) {
    expectError([{ score, maxMark: 100, weight: 100 }], /score/i);
  }
});

test("scores outside the permitted range are rejected", () => {
  for (const score of [-0.01, "20.01"]) {
    expectError([{ score, maxMark: 20, weight: 100 }], /score must be between/i);
  }
});

test("zero and negative maximum marks are rejected", () => {
  for (const maxMark of [0, -1, "0.00"]) {
    expectError([{ score: 0, maxMark, weight: 100 }], /maximum mark/i);
  }
});

test("individual weights must be positive and at most 100", () => {
  for (const weight of [0, -1, 100.01]) {
    expectError([{ score: 10, maxMark: 20, weight }], /weight must be greater/i);
  }
});

test("combined weights of 99.99 and 100.01 are both rejected", () => {
  for (const weight of ["49.99", "50.01"]) {
    expectError([{ score: 5, maxMark: 10, weight: 50 }, { score: 7, maxMark: 10, weight }], /exactly 100%/);
  }
});

test("all numeric fields reject blank, malformed and non-finite values", () => {
  for (const input of ["", " ", "abc", "1.2.3", "0x10", "NaN", "Infinity", NaN, Infinity, -Infinity, new Prisma.Decimal(Infinity)]) {
    expectError([{ score: input, maxMark: 100, weight: 100 }], /score/i);
    expectError([{ score: 0, maxMark: input, weight: 100 }], /maximum mark/i);
    expectError([{ score: 0, maxMark: 100, weight: input }], /weight/i);
  }
});
