import { Button as AnimateButton, type ButtonProps as AnimateButtonProps } from "@animate-ui/react/primitives/buttons/button"
import { cva, type VariantProps } from "class-variance-authority"
import { cloneElement, type ReactElement, type ReactNode } from "react"
import { twMerge } from "tailwind-merge"

const buttonVariants = cva(
  "inline-flex min-h-(--button-height) shrink-0 items-center justify-center gap-2 rounded-lg text-sm font-semibold disabled:cursor-not-allowed disabled:opacity-55 motion-safe:transition-colors [&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*='size-'])]:size-4",
  {
    variants: {
      variant: {
        default: "bg-(--button-color) text-white not-disabled:hover:bg-(--button-color)/90",
        accent: "bg-(--button-color)/10 text-(color:--button-color) not-disabled:hover:bg-(--button-color)/15",
        outline: "border border-line bg-canvas text-(color:--button-color) not-disabled:hover:bg-(--button-color)/5",
        ghost: "text-(color:--button-color) not-disabled:hover:bg-(--button-color)/10",
      },
      type: {
        primary: "[--button-color:var(--color-accent)]",
        success: "[--button-color:var(--color-positive)]",
        error: "[--button-color:var(--color-danger-strong)]",
        info: "[--button-color:var(--color-info)]",
        warning: "[--button-color:var(--color-warning)]",
      },
      size: {
        default: "[--button-height:--spacing(9)] px-3",
        sm: "[--button-height:--spacing(8)] px-2",
        lg: "[--button-height:--spacing(10)] px-4",
      },
      iconOnly: {
        true: "size-(--button-height) p-0",
      },
    },
    compoundVariants: [
      { variant: "default", type: "primary", class: "text-(--color-accent-contrast) not-disabled:hover:bg-accent-hover" },
      { variant: "outline", type: "primary", class: "text-ink not-disabled:hover:bg-surface" },
      { variant: "ghost", type: "primary", class: "text-ink not-disabled:hover:bg-accent-soft" },
    ],
    defaultVariants: {
      variant: "default",
      type: "primary",
      size: "default",
    },
  },
)

type ButtonProps = Omit<AnimateButtonProps, "type" | "asChild" | "children">
  & Omit<VariantProps<typeof buttonVariants>, "iconOnly">
  & { htmlType?: AnimateButtonProps["type"]; icon?: ReactNode }
  & (
    | { asChild?: false; children?: ReactNode }
    | { asChild: true; children: ReactElement<{ children?: ReactNode }> }
  )

export function Button({
  variant,
  size,
  type,
  htmlType,
  icon,
  className,
  ...props
}: ButtonProps) {
  const label = props.asChild ? props.children.props.children : props.children
  const graphic = icon != null && typeof icon !== "boolean"
    ? <span aria-hidden="true" className="inline-flex shrink-0">{icon}</span>
    : null
  const classes = twMerge(buttonVariants({ variant, size, type, iconOnly: graphic !== null && label == null }), className)

  if (props.asChild) {
    return (
      <AnimateButton {...props} {...(htmlType && { type: htmlType })} className={classes}>
        {graphic ? cloneElement(props.children, undefined, graphic, label) : props.children}
      </AnimateButton>
    )
  }

  return (
    <AnimateButton {...props} type={htmlType ?? "button"} className={classes}>
      {graphic}
      {label}
    </AnimateButton>
  )
}
