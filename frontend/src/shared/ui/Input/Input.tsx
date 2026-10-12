import type { InputHTMLAttributes, ReactNode } from 'react'
import styles from './Input.module.scss'

interface InputProps extends InputHTMLAttributes<HTMLInputElement> {
  iconLeft?: ReactNode
  iconRight?: ReactNode
  error?: string
}

export function Input({
  iconLeft,
  iconRight,
  error,
  className,
  ...rest
}: InputProps) {
  const inputClasses = [
    styles.input,
    iconLeft ? styles.withIconLeft : '',
    iconRight ? styles.withIconRight : '',
    error ? styles.error : '',
    className ?? '',
  ]
    .filter(Boolean)
    .join(' ')

  return (
    <div>
      <div className={styles.wrapper}>
        {iconLeft && <span className={styles.iconLeft}>{iconLeft}</span>}
        <input className={inputClasses} {...rest} />
        {iconRight && <span className={styles.iconRight}>{iconRight}</span>}
      </div>
      {error && <p className={styles.errorText}>{error}</p>}
    </div>
  )
}
