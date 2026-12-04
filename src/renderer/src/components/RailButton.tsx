import { forwardRef, useId, useState, type ButtonHTMLAttributes, type FocusEvent, type MouseEvent, type ReactNode } from 'react'

interface Props extends ButtonHTMLAttributes<HTMLButtonElement> {
  /** the button's name for screen readers */
  label: string
  /** the tooltip text; also the button's description when it says more than `label` */
  tip?: string
  children: ReactNode
}

/**
 * A rail button with its own tooltip to the right (role=tooltip, linked by aria-describedby). The tooltip is
 * fixed to the window: the rail's list scrolls, and a scrolling box would clip anything sticking out of it.
 */
export const RailButton = forwardRef<HTMLButtonElement, Props>(function RailButton(
  { label, tip = label, children, className, onMouseEnter, onMouseLeave, onFocus, onBlur, ...rest },
  ref
) {
  const id = useId()
  const [top, setTop] = useState<number>()
  const show = (el: Element) => {
    const r = el.getBoundingClientRect()
    setTop(r.top + r.height / 2)
  }
  return (
    <>
      <button
        ref={ref}
        className={`rail-btn${className ? ` ${className}` : ''}`}
        aria-label={label}
        aria-describedby={tip !== label ? id : undefined}
        onMouseEnter={(e: MouseEvent<HTMLButtonElement>) => {
          show(e.currentTarget)
          onMouseEnter?.(e)
        }}
        onMouseLeave={(e: MouseEvent<HTMLButtonElement>) => {
          setTop(undefined)
          onMouseLeave?.(e)
        }}
        onFocus={(e: FocusEvent<HTMLButtonElement>) => {
          if (e.currentTarget.matches(':focus-visible')) show(e.currentTarget)
          onFocus?.(e)
        }}
        onBlur={(e: FocusEvent<HTMLButtonElement>) => {
          setTop(undefined)
          onBlur?.(e)
        }}
        onPointerDown={() => setTop(undefined)}
        {...rest}
      >
        {children}
      </button>
      <span id={id} role="tooltip" className="rail-tip" hidden={top === undefined} style={top === undefined ? undefined : { top }}>
        {tip}
      </span>
    </>
  )
})
