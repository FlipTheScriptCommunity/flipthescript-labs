'use client';

import { useState } from 'react';
import { Check, ChevronDown, Copy, Lightbulb, X } from 'lucide-react';
import { cn } from '@/lib/utils';
import type {
  CheckResult,
  LabQuizQuestion,
  LabSnippet,
  LabTask,
} from '@/labs/types';

/** Hebrew text where `backticks` mark code / names, rendered LTR. */
export function RichText({ text }: { text: string }) {
  return (
    <>
      {text.split('`').map((part, i) =>
        i % 2 === 1 ? (
          <code
            key={i}
            dir="ltr"
            className="rounded bg-background px-1 py-0.5 font-mono text-[0.85em] text-foreground"
          >
            {part}
          </code>
        ) : (
          <span key={i}>{part}</span>
        ),
      )}
    </>
  );
}

export function CodeBlock({ snippet }: { snippet: LabSnippet }) {
  const [copied, setCopied] = useState(false);
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(snippet.code);
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {
      // Clipboard blocked — the code is still selectable.
    }
  };
  return (
    <div className="mt-3">
      <p className="mb-1 text-xs text-muted-foreground">{snippet.label}</p>
      <div
        dir="ltr"
        className="relative rounded-lg border border-border bg-background"
      >
        <button
          type="button"
          onClick={copy}
          aria-label="Copy code"
          className="absolute top-2 right-2 rounded-md border border-border bg-card p-1.5 text-muted-foreground transition-colors hover:text-primary"
        >
          {copied ? (
            <Check className="size-3.5 text-[#20B2AA]" />
          ) : (
            <Copy className="size-3.5" />
          )}
        </button>
        <pre className="max-h-72 overflow-auto p-3 pr-10 font-mono text-xs leading-relaxed text-foreground">
          {snippet.code}
        </pre>
      </div>
    </div>
  );
}

function Toggle({
  label,
  icon,
  children,
}: {
  label: string;
  icon?: React.ReactNode;
  children: React.ReactNode;
}) {
  const [open, setOpen] = useState(false);
  return (
    <div className="mt-3">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className="inline-flex items-center gap-1 text-sm font-medium text-[#2A8BF2] hover:underline"
      >
        {icon}
        {label}
        <ChevronDown
          className={cn('size-4 transition-transform', open && 'rotate-180')}
        />
      </button>
      {open && <div className="mt-2">{children}</div>}
    </div>
  );
}

function Quiz({
  questions,
  answers,
  onAnswer,
}: {
  questions: LabQuizQuestion[];
  answers: Record<string, string>;
  onAnswer: (questionId: string, optionId: string) => void;
}) {
  return (
    <div className="mt-3 space-y-4">
      {questions.map((q, n) => {
        const picked = answers[q.id];
        const right = picked === q.answer;
        return (
          <fieldset key={q.id} className="space-y-2">
            <legend className="mb-2 font-medium text-foreground">
              {n + 1}. <RichText text={q.question} />
            </legend>
            {q.options.map((o) => {
              const chosen = picked === o.id;
              return (
                <label
                  key={o.id}
                  className={cn(
                    'flex cursor-pointer items-start gap-2 rounded-lg border p-2 transition-colors',
                    chosen && right && 'border-[#20B2AA] bg-[#20B2AA]/10',
                    chosen && !right && 'border-destructive bg-destructive/10',
                    !chosen && 'border-border hover:border-primary',
                  )}
                >
                  <input
                    type="radio"
                    name={q.id}
                    value={o.id}
                    checked={chosen}
                    onChange={() => onAnswer(q.id, o.id)}
                    className="mt-1 accent-[#2A8BF2]"
                  />
                  <span className="text-foreground">
                    <RichText text={o.text} />
                  </span>
                </label>
              );
            })}
            {picked && (
              <p
                className={cn(
                  'rounded-lg p-2 text-sm',
                  right ? 'bg-[#20B2AA]/10' : 'bg-destructive/10',
                )}
              >
                {right ? (
                  <>
                    <span className="font-bold">נכון! </span>
                    <RichText text={q.explanation} />
                  </>
                ) : (
                  'לא בדיוק — נסו שוב. חשבו מה התשובה הכי מאובטחת והכי פשוטה לתחזוקה.'
                )}
              </p>
            )}
          </fieldset>
        );
      })}
    </div>
  );
}

interface LabTasksProps {
  tasks: LabTask[];
  results: Record<string, CheckResult>;
  answers: Record<string, string>;
  onAnswer: (questionId: string, optionId: string) => void;
}

export function LabTasks({ tasks, results, answers, onAnswer }: LabTasksProps) {
  // The first required task that isn't done yet is the one to work on.
  const current = tasks.find((t) => !t.bonus && !results[t.id]?.ok)?.id;
  const [openIds, setOpenIds] = useState<Set<string>>(new Set());
  const isOpen = (task: LabTask) => openIds.has(task.id) || task.id === current;
  const toggle = (id: string) =>
    setOpenIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });

  let number = 0;
  return (
    <ol className="space-y-3">
      {tasks.map((task) => {
        const result = results[task.id];
        const done = Boolean(result?.ok);
        if (!task.bonus) number++;
        const open = isOpen(task);
        return (
          <li
            key={task.id}
            className={cn(
              'rounded-xl border bg-card p-4',
              task.id === current ? 'border-primary' : 'border-border',
            )}
          >
            <button
              type="button"
              onClick={() => toggle(task.id)}
              className="flex w-full items-center gap-3 text-start"
            >
              <span
                className={cn(
                  'grid size-7 shrink-0 place-items-center rounded-full text-sm font-bold',
                  done
                    ? 'bg-[#20B2AA] text-white'
                    : 'bg-background text-muted-foreground',
                )}
              >
                {done ? (
                  <Check className="size-4" />
                ) : task.bonus ? (
                  '★'
                ) : (
                  number
                )}
              </span>
              <span className="min-w-0 flex-1 font-bold">
                {task.bonus && (
                  <span className="ms-0 me-2 text-xs font-medium text-primary">
                    בונוס
                  </span>
                )}
                {task.title}
              </span>
              <ChevronDown
                className={cn(
                  'size-4 shrink-0 text-muted-foreground transition-transform',
                  open && 'rotate-180',
                )}
              />
            </button>

            {open && (
              <div className="mt-3 space-y-2 text-sm text-muted-foreground">
                {task.body.map((paragraph) => (
                  <p key={paragraph}>
                    <RichText text={paragraph} />
                  </p>
                ))}
                {task.snippets?.map((snippet) => (
                  <CodeBlock key={snippet.label} snippet={snippet} />
                ))}
                {task.quiz && (
                  <Quiz
                    questions={task.quiz}
                    answers={answers}
                    onAnswer={onAnswer}
                  />
                )}
                {task.hint && (
                  <Toggle label="רמז" icon={<Lightbulb className="size-4" />}>
                    <p>
                      <RichText text={task.hint} />
                    </p>
                  </Toggle>
                )}
                {task.solution && (
                  <Toggle label="תקועים? הפתרון המלא">
                    <CodeBlock snippet={task.solution} />
                  </Toggle>
                )}
              </div>
            )}

            {result && (
              <p
                className={cn(
                  'mt-3 flex items-start gap-2 rounded-lg p-2 text-sm',
                  result.ok
                    ? 'bg-[#20B2AA]/10 text-foreground'
                    : 'bg-destructive/10 text-foreground',
                )}
              >
                {result.ok ? (
                  <Check className="mt-0.5 size-4 shrink-0 text-[#20B2AA]" />
                ) : (
                  <X className="mt-0.5 size-4 shrink-0 text-destructive" />
                )}
                <span>
                  <RichText text={result.message} />
                </span>
              </p>
            )}
          </li>
        );
      })}
    </ol>
  );
}
