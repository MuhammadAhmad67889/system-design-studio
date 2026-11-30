import type {
  InputHTMLAttributes,
  SelectHTMLAttributes,
  TextareaHTMLAttributes,
} from "react";
import { mergeClasses } from "@/components/ui/Button";

/*
 * Shared form controls. Every text input, textarea and select in the
 * app uses these, so borders, padding and focus treatment stay the
 * same everywhere. Range inputs, checkboxes, radios and file inputs
 * keep their own styling — they are a different kind of control.
 */

const fieldBase =
  "w-full rounded-lg border-[1.5px] border-line-strong bg-surface px-3 py-2 text-sm text-ink outline-none placeholder:text-muted focus:border-accent";

export function Input({
  className = "",
  ...rest
}: InputHTMLAttributes<HTMLInputElement>) {
  return <input className={mergeClasses(fieldBase, className)} {...rest} />;
}

export function Textarea({
  className = "",
  ...rest
}: TextareaHTMLAttributes<HTMLTextAreaElement>) {
  return (
    <textarea className={mergeClasses(fieldBase, className)} {...rest} />
  );
}

export function Select({
  className = "",
  children,
  ...rest
}: SelectHTMLAttributes<HTMLSelectElement>) {
  return (
    <select className={mergeClasses(fieldBase, className)} {...rest}>
      {children}
    </select>
  );
}
