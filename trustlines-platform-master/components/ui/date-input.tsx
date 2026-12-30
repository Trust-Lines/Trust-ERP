"use client"

import * as React from "react"

import { cn } from "@/lib/utils"
import { DatePicker } from "@/components/ui/date-picker"
import { TimePicker } from "@/components/ui/time-picker"

// The browser's own <input type="date"> shows the date in the browser's language (an English
// browser reads 12/05/2026 as 5 December). Every date field uses this instead (GM 2026-12-30:
// "all dates day / month / year"): the design system's DatePicker, read as DD/MM/YYYY, with the
// same props and values as the native input — value "YYYY-MM-DD" ("YYYY-MM-DDTHH:mm" for
// datetime-local), onChange / onBlur get an event whose target.value is that string, and a hidden
// input carries name / ref / value for forms (react-hook-form's register works unchanged).

type NativeValue = string | number | readonly string[] | null | undefined

export type DateInputProps = Omit<React.InputHTMLAttributes<HTMLInputElement>, "type" | "value" | "defaultValue" | "min" | "max" | "onClick"> & {
  type?: "date" | "datetime-local"
  value?: NativeValue
  defaultValue?: NativeValue
  min?: NativeValue
  max?: NativeValue
  onClick?: React.MouseEventHandler<HTMLElement>
}

const pad = (n: number) => String(n).padStart(2, "0")

/** "YYYY-MM-DD…" → local Date (the day as written, no time-zone shift). */
function toDate(v: NativeValue): Date | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(v ?? ""))
  if (!m) return null
  const d = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]))
  return Number.isNaN(d.getTime()) ? null : d
}

const toIso = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`

/** An event a native-input handler can read (target.value / target.name). */
function fakeEvent(value: string, name: string | undefined, el: HTMLInputElement | null) {
  const target = { value, name, type: "text", checked: false, ...(el ? { form: el.form } : {}) }
  return {
    target, currentTarget: target, type: "change", nativeEvent: undefined,
    preventDefault() {}, stopPropagation() {}, persist() {}, isDefaultPrevented: () => false, isPropagationStopped: () => false,
  } as unknown as React.ChangeEvent<HTMLInputElement> & React.FocusEvent<HTMLInputElement>
}

const DateInput = React.forwardRef<HTMLInputElement, DateInputProps>(function DateInput(
  { type = "date", value, defaultValue, min, max, onChange, onBlur, onClick, name, id, className, style, disabled, readOnly, required, placeholder, ...rest },
  ref,
) {
  const controlled = value !== undefined
  const [own, setOwn] = React.useState(String(defaultValue ?? ""))
  const current = controlled ? String(value ?? "") : own

  const hidden = React.useRef<HTMLInputElement | null>(null)
  const setRefs = (el: HTMLInputElement | null) => {
    hidden.current = el
    if (typeof ref === "function") ref(el)
    else if (ref) (ref as React.MutableRefObject<HTMLInputElement | null>).current = el
  }

  // The newest handlers: onBlur runs after the change has re-rendered the caller (commit-on-blur
  // fields read the value they just set).
  const handlers = React.useRef({ onChange, onBlur })
  React.useEffect(() => { handlers.current = { onChange, onBlur } })

  const emit = (next: string) => {
    if (!controlled) setOwn(next)
    if (hidden.current) hidden.current.value = next
    handlers.current.onChange?.(fakeEvent(next, name, hidden.current))
    setTimeout(() => handlers.current.onBlur?.(fakeEvent(next, name, hidden.current)), 0)
  }

  const day = toDate(current)
  const time = type === "datetime-local" ? (/T(\d{2}:\d{2})/.exec(current)?.[1] ?? "") : ""
  const label = rest["aria-label"]

  const picker = (
    <DatePicker
      id={id}
      value={day}
      onValueChange={d => emit(d ? (type === "datetime-local" ? `${toIso(d)}T${time || "09:00"}` : toIso(d)) : "")}
      min={toDate(min)}
      max={toDate(max)}
      clearable={!required}
      disabled={disabled || readOnly}
      placeholder={placeholder ?? "DD/MM/YYYY"}
      aria-label={label}
      aria-invalid={rest["aria-invalid"] === true || rest["aria-invalid"] === "true"}
      onClick={onClick}
      style={type === "date" ? style : undefined}
      className={cn("w-full", type === "date" && className)}
    />
  )

  return (
    <>
      <input ref={setRefs} type="hidden" name={name} value={current} data-required={required || undefined} />
      {type === "date" ? picker : (
        <span className={cn("flex w-full min-w-0 gap-2", className)} style={style}>
          {picker}
          <TimePicker
            value={time}
            disabled={disabled || readOnly || !day}
            aria-label={label ? `${label} time` : "Time"}
            className="w-[120px] shrink-0"
            onValueChange={t => day && emit(`${toIso(day)}T${t}`)}
          />
        </span>
      )}
    </>
  )
})

export { DateInput }

/** A plain <input> that becomes a DateInput for date / datetime-local (generic field wrappers). */
const InputOrDate = React.forwardRef<HTMLInputElement, React.InputHTMLAttributes<HTMLInputElement>>(function InputOrDate(props, ref) {
  if (props.type === "date" || props.type === "datetime-local") return <DateInput ref={ref} {...(props as DateInputProps)} type={props.type as "date" | "datetime-local"} />
  return <input ref={ref} {...props} />
})

export { InputOrDate }
