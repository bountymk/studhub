import { use, useState, type ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { KeyRound, User } from 'lucide-react'
import { Button } from '@/shared/ui/Button'
import { Input } from '@/shared/ui/Input'
import { ApiError } from '@/shared/api/http'
import {
  confirmPasswordReset,
  recovery,
  requestPasswordReset,
} from '@/shared/api/passwordRecovery'
import { signOutToAuth } from '@/shared/api/supabase'
import {
  resetPasswordSchema,
  resetRequestSchema,
  type ResetPasswordForm,
  type ResetRequestForm,
} from './authSchema'
import styles from './AuthPage.module.scss'

function RecoveryLayout({
  title,
  description,
  children,
}: {
  title: string
  description?: string
  children: ReactNode
}) {
  return (
    <main className={styles.page}>
      <div className={styles.card}>
        <div className={styles.logo} aria-label="STUDHUB">
          <span>STUD</span>
          <span>HUB</span>
        </div>
        <div className={styles.recoveryHeading}>
          <h1 className={styles.recoveryTitle}>{title}</h1>
          {description && <p>{description}</p>}
        </div>
        {children}
        <Link className={styles.recoveryBack} to="/auth">
          Вернуться ко входу
        </Link>
      </div>
    </main>
  )
}

export function PasswordResetRequestPage() {
  const [message, setMessage] = useState('')
  const form = useForm<ResetRequestForm>({
    resolver: zodResolver(resetRequestSchema),
    defaultValues: { email: '' },
  })

  async function submit({ email }: ResetRequestForm) {
    setMessage('')
    try {
      const result = await requestPasswordReset(email)
      setMessage(result.message)
    } catch (error) {
      form.setError('root', {
        message:
          error instanceof ApiError
            ? error.message
            : 'Не удалось отправить запрос',
      })
    }
  }

  return (
    <RecoveryLayout
      title="Восстановление доступа"
      description="Введите адрес электронной почты, указанный при регистрации. Мы отправим туда инструкции по сбросу пароля."
    >
      <form
        className={styles.form}
        onSubmit={form.handleSubmit(submit)}
        noValidate
      >
        <Input
          type="email"
          autoComplete="email"
          aria-label="Электронная почта"
          placeholder="Электронная почта"
          iconLeft={<User size={18} aria-hidden="true" />}
          error={form.formState.errors.email?.message}
          {...form.register('email')}
        />
        {form.formState.errors.root && (
          <p role="alert" className={styles.formError}>
            {form.formState.errors.root.message}
          </p>
        )}
        {message && (
          <p className={styles.success} role="status">
            {message}
          </p>
        )}
        <Button
          type="submit"
          size="lg"
          fullWidth
          disabled={form.formState.isSubmitting}
        >
          Отправить инструкции
        </Button>
      </form>
    </RecoveryLayout>
  )
}

export function PasswordResetConfirmPage() {
  const [state, setState] = useState(use(recovery))
  const form = useForm<ResetPasswordForm>({
    resolver: zodResolver(resetPasswordSchema),
    defaultValues: { password: '', confirmPassword: '' },
  })

  async function submit({ password, confirmPassword }: ResetPasswordForm) {
    if (!('userId' in state)) return
    try {
      await confirmPasswordReset(state.userId, password, confirmPassword)
    } catch (error) {
      if (error instanceof ApiError && error.status === 401) {
        form.reset()
        setState({
          error: 'Сессия восстановления истекла. Запросите новое письмо.',
        })
        return
      }
      form.setError('root', {
        message:
          error instanceof ApiError
            ? error.message
            : 'Не удалось изменить пароль',
      })
      return
    }
    form.reset()
    await signOutToAuth('/auth?password=changed')
  }

  return (
    <RecoveryLayout title="Новый пароль">
      {'error' in state ? (
        <>
          <p role="alert" className={styles.formError}>
            {state.error}
          </p>
          <Link className={styles.recoveryLink} to="/auth/forgot-password">
            Запросить новое письмо
          </Link>
        </>
      ) : (
        <form
          className={styles.form}
          onSubmit={form.handleSubmit(submit)}
          noValidate
        >
          <Input
            type="password"
            autoComplete="new-password"
            aria-label="Новый пароль"
            placeholder="Новый пароль"
            iconLeft={<KeyRound size={18} aria-hidden="true" />}
            error={form.formState.errors.password?.message}
            {...form.register('password')}
          />
          <Input
            type="password"
            autoComplete="new-password"
            aria-label="Повторите пароль"
            placeholder="Повторите пароль"
            iconLeft={<KeyRound size={18} aria-hidden="true" />}
            error={form.formState.errors.confirmPassword?.message}
            {...form.register('confirmPassword')}
          />
          {form.formState.errors.root && (
            <p role="alert" className={styles.formError}>
              {form.formState.errors.root.message}
            </p>
          )}
          <Button
            type="submit"
            size="lg"
            fullWidth
            disabled={form.formState.isSubmitting}
          >
            Сохранить пароль
          </Button>
        </form>
      )}
    </RecoveryLayout>
  )
}
