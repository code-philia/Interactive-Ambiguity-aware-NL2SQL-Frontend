import { forwardRef, type ButtonHTMLAttributes } from 'react'
import { cn } from '../../lib/utils'

type ButtonProps = ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: 'default' | 'outline' | 'ghost'
  size?: 'default' | 'sm'
}

export const Button = forwardRef<HTMLButtonElement, ButtonProps>(function Button({
  className,
  variant = 'default',
  size = 'default',
  ...props
}: ButtonProps, ref) {
  return (
    <button
      className={cn('button', `button-${variant}`, `button-${size}`, className)}
      ref={ref}
      type="button"
      {...props}
    />
  )
})
