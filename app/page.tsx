"use client";

import Script from "next/script";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";

type Difficulty = 1 | 2 | 3 | 4 | 5;

type QuestionTemplate = {
  promptLatex: string;
  correctLatex: string;
  distractorLatex: [string, string, string];
  rule: string;
};

type RenderedQuestion = {
  promptLatex: string;
  correctLatex: string;
  rule: string;
};

type MathJaxRuntime = {
  typesetPromise?: (elements?: HTMLElement[]) => Promise<void>;
  typesetClear?: (elements?: HTMLElement[]) => void;
};

declare global {
  interface Window {
    MathJax?: MathJaxRuntime;
  }
}

const TARGET_RATE = 0.8;
const WINDOW_SIZE = 10;
const MIN_ATTEMPTS_FOR_ADAPT = 5;
const PROGRESS_STORAGE_KEY = "adaptive-calculus-progress-v1";

type PersistedProgress = {
  difficulty: number;
  attempts: number;
  totalCorrect: number;
  recentHistory: boolean[];
  correctStreak: number;
  wrongStreak: number;
  adaptiveNote: string;
};

const QUESTION_BANK: Record<Difficulty, QuestionTemplate[]> = {
  1: [
    {
      promptLatex: "f(x)=7x^{4}",
      correctLatex: "f'(x)=28x^{3}",
      distractorLatex: ["f'(x)=21x^{3}", "f'(x)=28x^{4}", "f'(x)=7x^{3}"],
      rule: "Power rule",
    },
    {
      promptLatex: "f(x)=3x^{5}",
      correctLatex: "f'(x)=15x^{4}",
      distractorLatex: ["f'(x)=8x^{4}", "f'(x)=15x^{5}", "f'(x)=3x^{4}"],
      rule: "Power rule",
    },
    {
      promptLatex: "f(x)=9x^{2}",
      correctLatex: "f'(x)=18x",
      distractorLatex: ["f'(x)=9x", "f'(x)=18x^{2}", "f'(x)=11x"],
      rule: "Power rule",
    },
    {
      promptLatex: "f(x)=8x",
      correctLatex: "f'(x)=8",
      distractorLatex: ["f'(x)=x", "f'(x)=0", "f'(x)=8x"],
      rule: "Constant multiple + derivative of x",
    },
    {
      promptLatex: "f(x)=12",
      correctLatex: "f'(x)=0",
      distractorLatex: ["f'(x)=12", "f'(x)=1", "f'(x)=x"],
      rule: "Derivative of a constant",
    },
  ],
  2: [
    {
      promptLatex: "f(x)=5x^{4}-2x^{2}+9",
      correctLatex: "f'(x)=20x^{3}-4x",
      distractorLatex: [
        "f'(x)=20x^{4}-4x^{2}",
        "f'(x)=5x^{3}-2x",
        "f'(x)=20x^{3}-2x",
      ],
      rule: "Power rule + sum rule",
    },
    {
      promptLatex: "f(x)=4x^{3}+7x-1",
      correctLatex: "f'(x)=12x^{2}+7",
      distractorLatex: ["f'(x)=12x^{3}+7", "f'(x)=4x^{2}+7", "f'(x)=12x^{2}+1"],
      rule: "Power rule + linear term",
    },
    {
      promptLatex: "f(x)=6x^{5}-x^{3}+2x",
      correctLatex: "f'(x)=30x^{4}-3x^{2}+2",
      distractorLatex: [
        "f'(x)=30x^{5}-3x^{3}+2",
        "f'(x)=30x^{4}-x^{2}+2",
        "f'(x)=6x^{4}-3x^{2}+2",
      ],
      rule: "Term-by-term differentiation",
    },
    {
      promptLatex: "f(x)=x^{6}+3x^{2}-8",
      correctLatex: "f'(x)=6x^{5}+6x",
      distractorLatex: ["f'(x)=6x^{6}+6x", "f'(x)=x^{5}+3x", "f'(x)=6x^{5}+3x"],
      rule: "Power rule + constant rule",
    },
    {
      promptLatex: "f(x)=2x^{4}-9x",
      correctLatex: "f'(x)=8x^{3}-9",
      distractorLatex: ["f'(x)=8x^{4}-9", "f'(x)=2x^{3}-9", "f'(x)=8x^{3}-1"],
      rule: "Power rule + linear term",
    },
  ],
  3: [
    {
      promptLatex: "f(x)=\\sin(4x)",
      correctLatex: "f'(x)=4\\cos(4x)",
      distractorLatex: [
        "f'(x)=\\cos(4x)",
        "f'(x)=4\\sin(4x)",
        "f'(x)=-4\\cos(4x)",
      ],
      rule: "Chain rule with trig",
    },
    {
      promptLatex: "f(x)=e^{3x}",
      correctLatex: "f'(x)=3e^{3x}",
      distractorLatex: ["f'(x)=e^{3x}", "f'(x)=3xe^{3x}", "f'(x)=3e^{x}"],
      rule: "Chain rule with exponential",
    },
    {
      promptLatex: "f(x)=x^{2}\\sin(x)",
      correctLatex: "f'(x)=2x\\sin(x)+x^{2}\\cos(x)",
      distractorLatex: [
        "f'(x)=2x\\sin(x)",
        "f'(x)=x^{2}\\cos(x)",
        "f'(x)=2x\\cos(x)+x^{2}\\sin(x)",
      ],
      rule: "Product rule",
    },
    {
      promptLatex: "f(x)=x^{3}e^{x}",
      correctLatex: "f'(x)=3x^{2}e^{x}+x^{3}e^{x}",
      distractorLatex: ["f'(x)=3x^{2}e^{x}", "f'(x)=x^{3}e^{x}", "f'(x)=3x^{2}+e^{x}"],
      rule: "Product rule",
    },
    {
      promptLatex: "f(x)=\\cos(2x)",
      correctLatex: "f'(x)=-2\\sin(2x)",
      distractorLatex: [
        "f'(x)=-\\sin(2x)",
        "f'(x)=2\\cos(2x)",
        "f'(x)=2\\sin(2x)",
      ],
      rule: "Chain rule with trig",
    },
  ],
  4: [
    {
      promptLatex: "f(x)=(3x+1)^{5}",
      correctLatex: "f'(x)=15(3x+1)^{4}",
      distractorLatex: [
        "f'(x)=5(3x+1)^{4}",
        "f'(x)=15(3x+1)^{5}",
        "f'(x)=12(3x+1)^{4}",
      ],
      rule: "Chain rule",
    },
    {
      promptLatex: "f(x)=\\ln(2x-7)",
      correctLatex: "f'(x)=\\frac{2}{2x-7}",
      distractorLatex: [
        "f'(x)=\\frac{1}{2x-7}",
        "f'(x)=2\\ln(2x-7)",
        "f'(x)=\\frac{1}{x-7}",
      ],
      rule: "Chain rule with logarithm",
    },
    {
      promptLatex: "f(x)=\\sin(x^{4})",
      correctLatex: "f'(x)=4x^{3}\\cos(x^{4})",
      distractorLatex: [
        "f'(x)=\\cos(x^{4})",
        "f'(x)=4x^{3}\\sin(x^{4})",
        "f'(x)=x^{4}\\cos(x^{4})",
      ],
      rule: "Chain rule",
    },
    {
      promptLatex: "f(x)=(x^{2}+5)^{3}",
      correctLatex: "f'(x)=6x(x^{2}+5)^{2}",
      distractorLatex: [
        "f'(x)=3(x^{2}+5)^{2}",
        "f'(x)=6x(x^{2}+5)^{3}",
        "f'(x)=2x(x^{2}+5)^{2}",
      ],
      rule: "Chain rule",
    },
    {
      promptLatex: "f(x)=\\tan(5x)",
      correctLatex: "f'(x)=5\\sec^{2}(5x)",
      distractorLatex: [
        "f'(x)=\\sec^{2}(5x)",
        "f'(x)=5\\tan(5x)",
        "f'(x)=\\sec^{2}(x)",
      ],
      rule: "Chain rule with trig",
    },
  ],
  5: [
    {
      promptLatex: "f(x)=\\frac{x^{2}+1}{x-1}",
      correctLatex: "f'(x)=\\frac{2x(x-1)-(x^{2}+1)}{(x-1)^{2}}",
      distractorLatex: [
        "f'(x)=\\frac{2x(x-1)+(x^{2}+1)}{(x-1)^{2}}",
        "f'(x)=\\frac{2x}{x-1}",
        "f'(x)=\\frac{2x(x-1)-(x^{2}+1)}{x-1}",
      ],
      rule: "Quotient rule",
    },
    {
      promptLatex: "f(x)=x\\ln(x)",
      correctLatex: "f'(x)=\\ln(x)+1",
      distractorLatex: ["f'(x)=\\ln(x)", "f'(x)=\\frac{1}{x}", "f'(x)=\\frac{x}{\\ln(x)}"],
      rule: "Product rule + logarithm",
    },
    {
      promptLatex: "f(x)=(3x+2)e^{2x}",
      correctLatex: "f'(x)=3e^{2x}+2(3x+2)e^{2x}",
      distractorLatex: [
        "f'(x)=3e^{2x}",
        "f'(x)=2(3x+2)e^{2x}",
        "f'(x)=3+2e^{2x}",
      ],
      rule: "Product rule + chain rule",
    },
    {
      promptLatex: "f(x)=\\ln(x^{2}+4x+1)",
      correctLatex: "f'(x)=\\frac{2x+4}{x^{2}+4x+1}",
      distractorLatex: [
        "f'(x)=\\frac{1}{x^{2}+4x+1}",
        "f'(x)=(2x+4)\\ln(x^{2}+4x+1)",
        "f'(x)=\\frac{x^{2}+4x+1}{2x+4}",
      ],
      rule: "Chain rule with logarithm",
    },
    {
      promptLatex: "f(x)=(2x-1)^{4}\\sin(x)",
      correctLatex: "f'(x)=8(2x-1)^{3}\\sin(x)+(2x-1)^{4}\\cos(x)",
      distractorLatex: [
        "f'(x)=8(2x-1)^{3}\\sin(x)",
        "f'(x)=(2x-1)^{4}\\cos(x)",
        "f'(x)=4(2x-1)^{3}\\sin(x)+(2x-1)^{4}\\cos(x)",
      ],
      rule: "Product rule + chain rule",
    },
  ],
};

function generateQuestion(difficulty: Difficulty): RenderedQuestion {
  const bank = QUESTION_BANK[difficulty];
  const base = bank[Math.floor(Math.random() * bank.length)];

  return {
    promptLatex: base.promptLatex,
    correctLatex: base.correctLatex,
    rule: base.rule,
  };
}

function clampDifficulty(value: number): Difficulty {
  if (value <= 1) {
    return 1;
  }

  if (value >= 5) {
    return 5;
  }

  return value as Difficulty;
}

function LatexInline({ latex }: { latex: string }) {
  return (
    <span className="inline-block rounded bg-slate-100 px-2 py-1 font-mono text-sm text-slate-800 sm:text-base">
      {`\\(${latex}\\)`}
    </span>
  );
}

function readBalancedGroup(
  value: string,
  startIndex: number,
  openChar: string,
  closeChar: string,
): { content: string; endIndex: number } | null {
  if (value[startIndex] !== openChar) {
    return null;
  }

  let depth = 0;
  for (let i = startIndex; i < value.length; i += 1) {
    const current = value[i];
    if (current === openChar) {
      depth += 1;
    } else if (current === closeChar) {
      depth -= 1;
      if (depth === 0) {
        return {
          content: value.slice(startIndex + 1, i),
          endIndex: i + 1,
        };
      }
    }
  }

  return null;
}

function convertSqrtParensToBraces(value: string): string {
  let next = "";

  for (let i = 0; i < value.length; i += 1) {
    if (value.startsWith("\\sqrt(", i)) {
      const group = readBalancedGroup(value, i + 5, "(", ")");
      if (group) {
        next += `\\sqrt{${group.content}}`;
        i = group.endIndex - 1;
        continue;
      }
    }

    next += value[i];
  }

  return next;
}

function stripSingleOuterParens(value: string): string {
  if (value.length < 2 || value[0] !== "(" || value[value.length - 1] !== ")") {
    return value;
  }

  const group = readBalancedGroup(value, 0, "(", ")");
  if (!group || group.endIndex !== value.length) {
    return value;
  }

  return group.content;
}

function normalizeFractionToken(value: string): string {
  const hasExponentSuffix = /(?:\^\{[^{}]+\}|\^[A-Za-z0-9])$/.test(value);
  if (hasExponentSuffix) {
    return value;
  }

  return stripSingleOuterParens(value);
}

function convertSimpleDivisionsToFrac(value: string): string {
  let next = value;
  let previous = "";

  const groupedToken = "\\([^()]+\\)";
  const commandCallToken = "\\\\[A-Za-z]+\\([^()]+\\)";
  const simpleToken = "[A-Za-z0-9.\\\\]+";
  const baseToken = `(?:${groupedToken}|${commandCallToken}|${simpleToken})`;
  const powerSuffix = "(?:\\^\\{[^{}]+\\}|\\^[A-Za-z0-9])?";
  const tokenWithExponent = `${baseToken}${powerSuffix}`;
  const fractionPattern = new RegExp(
    `(${tokenWithExponent})\\/(${tokenWithExponent})`,
    "g",
  );

  while (previous !== next) {
    previous = next;
    next = next.replace(fractionPattern, (_match, left, right) => {
      const numerator = normalizeFractionToken(left);
      const denominator = normalizeFractionToken(right);
      return `\\frac{${numerator}}{${denominator}}`;
    });
  }

  return next;
}

function convertHumanMathToLatex(value: string): string {
  let next = value.trim().replace(/\s+/g, "");

  if (next.length === 0) {
    return "";
  }

  next = next.replace(/\*\*/g, "^");

  let previous = "";
  while (previous !== next) {
    previous = next;
    next = next.replace(/\^\(([^()]+)\)/g, "^{$1}");
  }

  // Exponents must be either parenthesized (handled above) or a single char.
  next = next.replace(/\^([A-Za-z0-9])/g, "^{$1}");
  next = next.replace(/(?<!\\)\b(sin|cos|tan|sec|ln)\b/g, "\\$1");
  next = next.replace(/(?<!\\)\bsqrt\b/g, "\\sqrt");
  next = convertSqrtParensToBraces(next);
  next = convertSimpleDivisionsToFrac(next);

  return next;
}

function convertFracToSlash(value: string): string {
  let next = "";

  for (let i = 0; i < value.length; i += 1) {
    if (value.startsWith("\\frac", i)) {
      const numerator = readBalancedGroup(value, i + 5, "{", "}");
      if (!numerator) {
        next += value[i];
        continue;
      }

      const denominator = readBalancedGroup(
        value,
        numerator.endIndex,
        "{",
        "}",
      );
      if (!denominator) {
        next += value[i];
        continue;
      }

      next += `((${convertFracToSlash(numerator.content)})/((${convertFracToSlash(denominator.content)})))`;
      i = denominator.endIndex - 1;
      continue;
    }

    next += value[i];
  }

  return next;
}

function canonicalizeLatex(value: string): string {
  return convertFracToSlash(value)
    .replace(/\s+/g, "")
    .replace(/\\left/g, "")
    .replace(/\\right/g, "")
    .replace(/\\,/g, "")
    .replace(/\\!/g, "")
    .replace(/\\cdot/g, "")
    .replace(/\\times/g, "")
    .replace(/\\dfrac/g, "\\frac")
    .replace(/\\tfrac/g, "\\frac")
    .replace(/\\operatorname\{([^{}]+)\}/g, "$1")
    .replace(/\\([a-zA-Z]+)/g, "$1")
    .replace(/\^\{([^{}]+)\}/g, "^$1")
    .replace(/_\{([^{}]+)\}/g, "_$1");
}

function rhsOnly(value: string): string {
  const equalsIndex = value.indexOf("=");
  if (equalsIndex === -1) {
    return value;
  }

  return value.slice(equalsIndex + 1);
}

function compareAnswer(
  inputHumanMath: string,
  expectedLatex: string,
): boolean {
  const inputAsLatex = convertHumanMathToLatex(inputHumanMath);
  const normalizedInput = canonicalizeLatex(inputAsLatex);
  const normalizedExpected = canonicalizeLatex(expectedLatex);

  if (normalizedInput.length === 0) {
    return false;
  }

  const inputCandidates = new Set<string>([
    normalizedInput,
    rhsOnly(normalizedInput),
  ]);
  const expectedCandidates = new Set<string>([
    normalizedExpected,
    rhsOnly(normalizedExpected),
  ]);

  for (const candidate of inputCandidates) {
    if (expectedCandidates.has(candidate)) {
      return true;
    }
  }

  return false;
}

function toNonNegativeInt(value: unknown): number {
  if (typeof value !== "number" || !Number.isFinite(value)) {
    return 0;
  }

  return Math.max(0, Math.floor(value));
}

export default function Home() {
  const mathRootRef = useRef<HTMLDivElement>(null);
  const [difficulty, setDifficulty] = useState<Difficulty>(2);
  const [question, setQuestion] = useState<RenderedQuestion>(() =>
    generateQuestion(2),
  );
  const [answerInput, setAnswerInput] = useState("");
  const [hasSubmitted, setHasSubmitted] = useState(false);
  const [correct, setCorrect] = useState<boolean | null>(null);
  const [attempts, setAttempts] = useState(0);
  const [totalCorrect, setTotalCorrect] = useState(0);
  const [recentHistory, setRecentHistory] = useState<boolean[]>([]);
  const [correctStreak, setCorrectStreak] = useState(0);
  const [wrongStreak, setWrongStreak] = useState(0);
  const [adaptiveNote, setAdaptiveNote] = useState(
    "Answer a few questions to calibrate difficulty.",
  );
  const [isHydrated, setIsHydrated] = useState(false);
  const answerLatex = useMemo(
    () => convertHumanMathToLatex(answerInput),
    [answerInput],
  );

  const recentRate = useMemo(() => {
    if (recentHistory.length === 0) {
      return null;
    }

    const solved = recentHistory.filter(Boolean).length;
    return solved / recentHistory.length;
  }, [recentHistory]);

  const overallRate = attempts === 0 ? null : totalCorrect / attempts;

  const typesetMath = useCallback(() => {
    if (!mathRootRef.current || typeof window === "undefined") {
      return;
    }

    const mathJax = window.MathJax;
    if (!mathJax?.typesetPromise) {
      return;
    }

    mathJax.typesetClear?.([mathRootRef.current]);
    void mathJax.typesetPromise([mathRootRef.current]).catch(() => undefined);
  }, []);

  useEffect(() => {
    typesetMath();
  }, [typesetMath, question, answerInput, hasSubmitted, correct, adaptiveNote]);

  useEffect(() => {
    if (typeof window === "undefined") {
      return;
    }

    try {
      const raw = window.localStorage.getItem(PROGRESS_STORAGE_KEY);
      if (!raw) {
        return;
      }

      const parsed = JSON.parse(raw) as Partial<PersistedProgress>;
      const savedDifficulty = clampDifficulty(
        typeof parsed.difficulty === "number" ? parsed.difficulty : 2,
      );
      const savedAttempts = toNonNegativeInt(parsed.attempts);
      const savedTotalCorrect = Math.min(
        toNonNegativeInt(parsed.totalCorrect),
        savedAttempts,
      );
      const savedRecentHistory = Array.isArray(parsed.recentHistory)
        ? parsed.recentHistory.filter((entry) => typeof entry === "boolean").slice(-WINDOW_SIZE)
        : [];
      const savedCorrectStreak = toNonNegativeInt(parsed.correctStreak);
      const savedWrongStreak = toNonNegativeInt(parsed.wrongStreak);
      const savedAdaptiveNote =
        typeof parsed.adaptiveNote === "string"
          ? parsed.adaptiveNote
          : "Answer a few questions to calibrate difficulty.";

      setDifficulty(savedDifficulty);
      setQuestion(generateQuestion(savedDifficulty));
      setAttempts(savedAttempts);
      setTotalCorrect(savedTotalCorrect);
      setRecentHistory(savedRecentHistory);
      setCorrectStreak(savedCorrectStreak);
      setWrongStreak(savedWrongStreak);
      setAdaptiveNote(savedAdaptiveNote);
      setAnswerInput("");
      setHasSubmitted(false);
      setCorrect(null);
    } catch {
      // Ignore malformed persisted state and keep defaults.
    } finally {
      setIsHydrated(true);
    }
  }, []);

  useEffect(() => {
    if (!isHydrated || typeof window === "undefined") {
      return;
    }

    const progress: PersistedProgress = {
      difficulty,
      attempts,
      totalCorrect,
      recentHistory,
      correctStreak,
      wrongStreak,
      adaptiveNote,
    };

    window.localStorage.setItem(PROGRESS_STORAGE_KEY, JSON.stringify(progress));
  }, [
    adaptiveNote,
    attempts,
    correctStreak,
    difficulty,
    isHydrated,
    recentHistory,
    totalCorrect,
    wrongStreak,
  ]);

  function submitAnswer() {
    if (hasSubmitted) {
      return;
    }

    const isCorrect = compareAnswer(answerInput, question.correctLatex);
    const nextAttempts = attempts + 1;
    const nextCorrectTotal = totalCorrect + (isCorrect ? 1 : 0);
    const nextHistory = [...recentHistory, isCorrect].slice(-WINDOW_SIZE);

    let nextCorrectStreak = correctStreak;
    let nextWrongStreak = wrongStreak;

    if (isCorrect) {
      nextCorrectStreak += 1;
      nextWrongStreak = 0;
    } else {
      nextWrongStreak += 1;
      nextCorrectStreak = 0;
    }

    let nextDifficulty = difficulty;
    let note = `Difficulty held at ${difficulty}.`;

    if (nextHistory.length >= MIN_ATTEMPTS_FOR_ADAPT) {
      const movingRate =
        nextHistory.filter(Boolean).length / nextHistory.length;

      const shouldIncrease =
        isCorrect && (movingRate > 0.88 || nextCorrectStreak >= 3);
      const shouldDecrease =
        !isCorrect && movingRate < TARGET_RATE && nextWrongStreak >= 2;

      if (shouldIncrease && difficulty < 5) {
        nextDifficulty = clampDifficulty(difficulty + 1);
        note = `Performance is strong (${Math.round(movingRate * 100)}% recent success). Increased to level ${nextDifficulty}.`;
      }

      if (shouldDecrease && difficulty > 1) {
        nextDifficulty = clampDifficulty(difficulty - 1);
        note = `Recent success dropped to ${Math.round(movingRate * 100)}% (below target 80%). Decreased to level ${nextDifficulty}.`;
      }
    }

    setHasSubmitted(true);
    setCorrect(isCorrect);
    setAttempts(nextAttempts);
    setTotalCorrect(nextCorrectTotal);
    setRecentHistory(nextHistory);
    setCorrectStreak(nextCorrectStreak);
    setWrongStreak(nextWrongStreak);
    setDifficulty(nextDifficulty);
    setAdaptiveNote(note);
  }

  function nextQuestion() {
    setQuestion(generateQuestion(difficulty));
    setAnswerInput("");
    setHasSubmitted(false);
    setCorrect(null);
  }

  return (
    <>
      <Script id="mathjax-config" strategy="afterInteractive">
        {`
          window.MathJax = {
            tex: {
              inlineMath: [['\\\\(','\\\\)']],
              displayMath: [['\\\\[','\\\\]']]
            },
            svg: { fontCache: 'global' }
          };
        `}
      </Script>
      <Script
        id="mathjax-script"
        src="https://cdn.jsdelivr.net/npm/mathjax@3/es5/tex-svg.js"
        strategy="afterInteractive"
        onLoad={typesetMath}
      />

      <div className="relative min-h-screen overflow-hidden bg-[radial-gradient(circle_at_top_left,_#fef3c7_0%,_#f8fafc_38%,_#dbeafe_100%)] px-4 py-8 text-slate-900 sm:px-8">
        <div className="pointer-events-none absolute left-1/2 top-0 h-64 w-64 -translate-x-1/2 rounded-full bg-cyan-200/50 blur-3xl" />
        <div className="pointer-events-none absolute bottom-12 left-10 h-44 w-44 rounded-full bg-amber-300/40 blur-2xl" />

        <main
          ref={mathRootRef}
          className="relative mx-auto flex w-full max-w-4xl flex-col gap-6"
        >
          <section className="rounded-3xl border border-white/70 bg-white/80 p-6 shadow-xl shadow-cyan-900/10 backdrop-blur">
            <p className="text-xs font-semibold uppercase tracking-[0.22em] text-cyan-700">
              Adaptive Differential Calculus
            </p>
            <h1 className="mt-2 text-3xl font-semibold leading-tight sm:text-4xl">
              Train Differentiation Until You Stabilize Around 80%
            </h1>
            <p className="mt-3 max-w-2xl text-sm text-slate-700 sm:text-base">
              Every question here is differentiation only. The system tracks
              your recent performance and continuously shifts difficulty up or
              down to keep your success rate near 80%.
            </p>
          </section>

          <section className="grid gap-4 sm:grid-cols-3">
            <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
              <p className="text-xs uppercase tracking-[0.18em] text-slate-500">
                Difficulty
              </p>
              <p className="mt-1 text-3xl font-semibold">{difficulty}</p>
              <p className="text-xs text-slate-500">
                Scale: 1 (intro) to 5 (advanced)
              </p>
            </div>
            <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
              <p className="text-xs uppercase tracking-[0.18em] text-slate-500">
                Recent Success
              </p>
              <p className="mt-1 text-3xl font-semibold">
                {recentRate === null ? "-" : `${Math.round(recentRate * 100)}%`}
              </p>
              <p className="text-xs text-slate-500">
                Rolling window of last {WINDOW_SIZE}
              </p>
            </div>
            <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
              <p className="text-xs uppercase tracking-[0.18em] text-slate-500">
                Overall
              </p>
              <p className="mt-1 text-3xl font-semibold">
                {overallRate === null
                  ? "-"
                  : `${Math.round(overallRate * 100)}%`}
              </p>
              <p className="text-xs text-slate-500">
                {totalCorrect}/{attempts} correct
              </p>
            </div>
          </section>

          <section className="rounded-3xl border border-slate-200 bg-white p-6 shadow-lg shadow-slate-900/5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <p className="text-xs font-semibold uppercase tracking-[0.18em] text-cyan-700">
                Current Question
              </p>
              <span className="rounded-full bg-slate-100 px-3 py-1 text-xs text-slate-600">
                Rule focus: {question.rule}
              </span>
            </div>

            <h2 className="mt-4 text-xl font-medium leading-relaxed sm:text-2xl">
              Differentiate:
            </h2>
            <div className="mt-2">
              <LatexInline latex={question.promptLatex} />
            </div>

            <label
              htmlFor="latex-answer"
              className="mt-6 block text-sm font-semibold text-slate-700"
            >
              Enter your answer using natural math typing
            </label>
            <input
              id="latex-answer"
              type="text"
              value={answerInput}
              onChange={(event) => setAnswerInput(event.target.value)}
              disabled={hasSubmitted}
              placeholder="Example: 2x sin(x) + x^2 cos(x) or e^(3x)"
              className="mt-2 w-full rounded-xl border border-slate-300 bg-white px-4 py-3 font-mono text-sm text-slate-900 shadow-sm outline-none transition focus:border-cyan-500 focus:ring-2 focus:ring-cyan-100 disabled:bg-slate-100"
            />
            <p className="mt-2 text-xs text-slate-500">
              Supported examples: <code>e^(3x)</code>, <code>sin(4x)</code>,{" "}
              <code>(x^2+1)/(x-1)</code>, <code>ln(x)+1</code>. The preview is
              rendered as LaTeX automatically.
            </p>

            <div className="mt-4 rounded-2xl border border-slate-200 bg-slate-50 p-4">
              <p className="text-xs uppercase tracking-[0.18em] text-slate-500">
                Live Preview
              </p>
              <div className="mt-2 min-h-10">
                {answerLatex.length > 0 ? (
                  <LatexInline latex={answerLatex} />
                ) : (
                  <p className="text-sm text-slate-500">
                    Start typing math to see formatted output.
                  </p>
                )}
              </div>
            </div>

            <div className="mt-5 flex flex-wrap gap-3">
              <button
                type="button"
                onClick={submitAnswer}
                disabled={hasSubmitted || answerLatex.length === 0}
                className="rounded-xl bg-slate-900 px-4 py-2 text-sm font-semibold text-white transition hover:bg-slate-700 disabled:cursor-not-allowed disabled:bg-slate-400"
              >
                Check answer
              </button>
              {hasSubmitted && (
                <button
                  type="button"
                  onClick={nextQuestion}
                  className="rounded-xl border border-slate-300 bg-white px-4 py-2 text-sm font-semibold text-slate-800 transition hover:bg-slate-100"
                >
                  Next differentiation question
                </button>
              )}
            </div>

            <div className="mt-5 min-h-24 rounded-2xl border border-slate-200 bg-slate-50 p-4">
              {!hasSubmitted ? (
                <p className="text-sm text-slate-600">
                  Submit your derivative to get feedback and adaptive
                  difficulty adjustment.
                </p>
              ) : (
                <>
                  <p
                    className={`text-sm font-semibold ${correct ? "text-emerald-700" : "text-rose-700"}`}
                  >
                    {correct ? "Correct." : "Incorrect."}
                  </p>
                  {!correct && (
                    <div className="mt-1 text-sm text-slate-700">
                      <p>Expected answer:</p>
                      <div className="mt-1">
                        <LatexInline latex={question.correctLatex} />
                      </div>
                    </div>
                  )}
                  <p className="mt-2 text-sm text-slate-700">{adaptiveNote}</p>
                </>
              )}
            </div>
          </section>
        </main>
      </div>
    </>
  );
}
