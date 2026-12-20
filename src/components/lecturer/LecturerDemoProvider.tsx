"use client";

import { createContext, useContext, useState, type ReactNode } from "react";
import { demoLecturerId, getCourseRoster, initialAssessments, initialMarks } from "@/lib/lecturer/mock-data";
import { toMarkEntries } from "@/lib/lecturer/mark-validation";
import { applyMarkAction, type MarkAction, type MarkActionResult, type MarkState } from "@/lib/lecturer/mark-workflow";
import type { Assessment, MarkEntries } from "@/lib/lecturer/types";

type LecturerDemoContextValue = MarkState & {
  addAssessment: (assessment: Assessment) => void;
  pendingEntries: Record<string, MarkEntries>;
  editScore: (assessmentId: string, enrolmentId: string, value: string) => void;
  discardEdits: (assessmentId: string) => void;
  performMarkAction: (courseId: string, assessmentId: string, action: MarkAction) => MarkActionResult;
};

const LecturerDemoContext = createContext<LecturerDemoContextValue | null>(null);

// Temporary UI state shared across lecturer pages during client-side navigation.
export function LecturerDemoProvider({ children }: { children: ReactNode }) {
  const [data, setData] = useState<MarkState>({ assessments: initialAssessments, marks: initialMarks });
  const [pendingEntries, setPendingEntries] = useState<Record<string, MarkEntries>>({});

  function addAssessment(assessment: Assessment) {
    setData((previous) => ({ ...previous, assessments: [...previous.assessments, assessment] }));
  }

  function editScore(assessmentId: string, enrolmentId: string, value: string) {
    if (!data.assessments.some((item) => item.id === assessmentId && item.status === "DRAFT")) return;
    setPendingEntries((previous) => ({
      ...previous,
      [assessmentId]: { ...previous[assessmentId], [enrolmentId]: value },
    }));
  }

  function discardEdits(assessmentId: string) {
    setPendingEntries((previous) => {
      const next = { ...previous };
      delete next[assessmentId];
      return next;
    });
  }

  function performMarkAction(courseId: string, assessmentId: string, action: MarkAction) {
    const result = applyMarkAction(data, {
      courseId, assessmentId, action,
      entries: { ...toMarkEntries(data.marks, assessmentId), ...pendingEntries[assessmentId] },
      lecturerId: demoLecturerId,
      now: new Date().toISOString(),
    }, getCourseRoster(courseId));
    if (result.ok) {
      setData(result.state);
      discardEdits(assessmentId);
    }
    return result;
  }

  return (
    <LecturerDemoContext.Provider value={{
      ...data, addAssessment, pendingEntries, editScore, discardEdits, performMarkAction,
    }}>
      {children}
    </LecturerDemoContext.Provider>
  );
}

export function useLecturerDemo() {
  const context = useContext(LecturerDemoContext);
  if (!context) throw new Error("LecturerDemoProvider is required.");
  return context;
}
