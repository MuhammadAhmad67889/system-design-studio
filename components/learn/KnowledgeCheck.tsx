"use client";

/*
 * One-question knowledge check at the end of a lesson. The learner
 * picks an answer, the check says right or wrong, and the explanation
 * says why. Nothing is recorded: it is a self-check, not a quiz
 * score. The "Try again" button resets it.
 */

import { useState } from "react";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import type { LessonKnowledgeCheck } from "@/lib/types";

export function KnowledgeCheck({ check }: { check: LessonKnowledgeCheck }) {
  const [selected, setSelected] = useState<number | null>(null);
  const answered = selected !== null;
  const correct = selected === check.answerIndex;

  return (
    <Card className="p-5">
      <h3 className="font-bold">Check your understanding</h3>
      <p className="mt-2 text-sm leading-relaxed sm:text-base">
        {check.question}
      </p>
      <div className="mt-4 space-y-2" role="group" aria-label="Answer choices">
        {check.options.map((option, index) => {
          const isChosen = selected === index;
          const isAnswer = index === check.answerIndex;
          return (
            <Button
              key={option}
              variant="secondary"
              onClick={() => setSelected(index)}
              disabled={answered}
              aria-pressed={isChosen}
              className={`w-full justify-start h-auto px-4 py-3 text-left ${
                answered && isAnswer
                  ? "border-healthy bg-leaf"
                  : answered && isChosen
                    ? "border-danger bg-danger/10"
                    : ""
              }`}
            >
              <span className="mr-2 font-mono text-xs font-bold">
                {String.fromCharCode(65 + index)}.
              </span>
              <span className="text-sm sm:text-base">{option}</span>
            </Button>
          );
        })}
      </div>
      {answered ? (
        <div className="mt-4" aria-live="polite">
          <p className="font-bold">
            {correct ? "Correct." : "Not quite. The correct answer is highlighted above."}
          </p>
          <p className="mt-1 text-sm leading-relaxed text-muted sm:text-base">
            {check.explanation}
          </p>
          <Button
            variant="secondary"
            onClick={() => setSelected(null)}
            className="mt-3"
          >
            Try again
          </Button>
        </div>
      ) : null}
    </Card>
  );
}
