import { use, useState, type ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { Button } from '@/shared/ui/Button'
import { Input } from '@/shared/ui/Input'
import { ApiError } from '@/shared/api/http'
import { useErrorToast } from '@/shared/ui/errorNoticeEvents'
import { toast } from '@/shared/ui/toasts'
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
  children,
}: {
  title: string
  children: ReactNode
}) {
  return (
    <main className={styles.page}>
      <div className={styles.card}>
        <h1 className={styles.recoveryTitle}>{title}</h1>
        {children}
        <Link className={styles.forgot} to="/auth">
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
      toast.info('Запрос на восстановление принят', {
        description: result.message,
      })
    } catch (error) {
      const description =
        error instanceof ApiError ? error.message : 'Повторите попытку.'
      form.setError('root', { message: description })
      toast.error('Не удалось отправить запрос', { description })
    }
  }

  return (
    <RecoveryLayout title="Восстановление пароля">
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
          error={form.formState.errors.email?.message}
          {...form.register('email')}
        />
        {form.formState.errors.root && (
          <p className={styles.formError}>
            {form.formState.errors.root.message}
          </p>
        )}
        {message && <p className={styles.success}>{message}</p>}
        <Button
          type="submit"
          size="lg"
          fullWidth
          disabled={form.formState.isSubmitting}
        >
          Отправить письмо
        </Button>
      </form>
    </RecoveryLayout>
  )
}

export function PasswordResetConfirmPage() {
  const [state, setState] = useState(use(recovery))
  useErrorToast(
    'error' in state ? state.error : null,
    'Ссылка восстановления недоступна'
  )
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
      const description =
        error instanceof ApiError ? error.message : 'Повторите попытку.'
      form.setError('root', { message: description })
      toast.error('Не удалось изменить пароль', { description })
      return
    }
    form.reset()
    await signOutToAuth('/auth?password=changed')
  }

  return (
    <RecoveryLayout title="Новый пароль">
      {'error' in state ? (
        <>
          <p className={styles.formError}>{state.error}</p>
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
            error={form.formState.errors.password?.message}
            {...form.register('password')}
          />
          <Input
            type="password"
            autoComplete="new-password"
            aria-label="Повторите пароль"
            placeholder="Повторите пароль"
            error={form.formState.errors.confirmPassword?.message}
            {...form.register('confirmPassword')}
          />
          {form.formState.errors.root && (
            <p className={styles.formError}>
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
