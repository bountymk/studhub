import { useState } from 'react'
import { useForm } from 'react-hook-form'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import type { AuthError } from '@supabase/supabase-js'
import { User, KeyRound, Eye, EyeOff } from 'lucide-react'
import { Button } from '@/shared/ui/Button'
import { Input } from '@/shared/ui/Input'
import { Modal } from '@/shared/ui/Modal'
import type { LoginForm, RegisterForm } from './authSchema'
import styles from './AuthPage.module.scss'
import { supabase } from '@/shared/api/supabase'
import { toast } from '@/shared/ui/toasts'
import { saveUserName } from '@/shared/auth/userName'
import { playErrorSound } from '@/shared/lib/audio'

type Tab = 'login' | 'register'

function authErrorMessage(error: AuthError, tab: Tab) {
  switch (error.code) {
    case 'email_not_confirmed':
      return 'Подтвердите почту по ссылке из письма и попробуйте войти снова.'
    case 'invalid_credentials':
      return 'Неверная почта или пароль'
    case 'email_exists':
    case 'user_already_exists':
      return 'Пользователь с такой почтой уже есть'
    case 'signup_disabled':
      return 'Регистрация сейчас отключена'
    case 'weak_password':
      return 'Пароль не соответствует требованиям. Придумайте более надёжный пароль.'
    case 'email_address_invalid':
      return 'Проверьте адрес электронной почты'
  }
  if (error.status === 429) return 'Слишком много запросов. Попробуйте позже.'
  if (error.name === 'AuthRetryableFetchError' || (error.status ?? 0) >= 500) {
    return 'Сервис авторизации недоступен. Попробуйте позже.'
  }
  return tab === 'login'
    ? 'Не удалось войти. Проверьте почту и пароль.'
    : 'Не удалось зарегистрироваться. Попробуйте ещё раз.'
}

export function AuthPage() {
  const navigate = useNavigate()
  const [params] = useSearchParams()

  const [tab, setTab] = useState<Tab>('login')
  const [showPassword, setShowPassword] = useState(false)
  const [showConfirmation, setShowConfirmation] = useState(false)

  // успех регистрации показываем отдельно от ошибок (ошибки — красные подписи под полями)
  const [registerSuccess, setRegisterSuccess] = useState<string | null>(null)

  // Состояния для модалки
  const [isNameModalOpen, setIsNameModalOpen] = useState(false)
  const [newName, setNewName] = useState('')
  const [registeredUserId, setRegisteredUserId] = useState<string | null>(null)

  const loginForm = useForm<LoginForm>({
    resolver: async (...args) =>
      (await import('./authSchema')).resolveLogin(...args),
    defaultValues: { email: '', password: '' },
  })

  const registerForm = useForm<RegisterForm>({
    resolver: async (...args) =>
      (await import('./authSchema')).resolveRegistration(...args),
    defaultValues: { email: '', password: '', confirmPassword: '' },
  })

  // ошибки показываем через существующие подписи под полями (error у Input)
  const onLogin = async ({ email, password }: LoginForm) => {
    const { error } = await supabase.auth.signInWithPassword({
      email,
      password,
    })
    if (error) {
      playErrorSound()
      const message = authErrorMessage(error, 'login')
      loginForm.setError('root', { message })
      toast.error('Не удалось войти', { description: message })
      return
    }
    toast.success('Вы вошли в аккаунт')
    navigate('/')
  }

  const onRegister = async ({ email, password }: RegisterForm) => {
    setRegisterSuccess(null)
    const { data, error } = await supabase.auth.signUp({ email, password })
    if (error) {
      playErrorSound()
      const message = authErrorMessage(error, 'register')
      registerForm.setError('root', {
        message,
      })
      toast.error('Не удалось зарегистрироваться', { description: message })
      return
    }
    if (!data.session) {
      // в Supabase включено подтверждение почты: это успех, сессия появится после письма
      setRegisterSuccess('Письмо отправлено. Подтвердите почту, затем войдите.')
      toast.info('Проверьте почту', {
        description: 'Подтвердите почту, затем войдите.',
      })
      return
    }
    // вход выполнен сразу: спрашиваем имя, потом на главную
    setRegisteredUserId(data.session.user.id)
    setIsNameModalOpen(true)
  }

  const handleSaveName = () => {
    if (!newName.trim() || !registeredUserId) return
    saveUserName(registeredUserId, newName)
    setIsNameModalOpen(false)
    toast.success('Аккаунт создан')
    navigate('/')
  }

  return (
    <div className={styles.page}>
      <div className={styles.card}>
        <div className={styles.logo}>
          <span>STUD</span>
          <span>HUB</span>
        </div>

        <div className={styles.tabs}>
          <button
            type="button"
            className={`${styles.tab} ${tab === 'login' ? styles.tabActive : ''}`}
            aria-pressed={tab === 'login'}
            onClick={() => setTab('login')}
          >
            Вход
          </button>
          <button
            type="button"
            className={`${styles.tab} ${tab === 'register' ? styles.tabActive : ''}`}
            aria-pressed={tab === 'register'}
            onClick={() => setTab('register')}
          >
            Регистрация
          </button>
        </div>

        {tab === 'login' && (
          <form
            className={styles.form}
            onSubmit={loginForm.handleSubmit(onLogin)}
            noValidate
          >
            <Input
              type="email"
              placeholder="Электронная почта"
              iconLeft={<User size={18} aria-hidden="true" />}
              error={loginForm.formState.errors.email?.message}
              {...loginForm.register('email')}
            />

            <Input
              type={showPassword ? 'text' : 'password'}
              placeholder="Пароль"
              iconLeft={<KeyRound size={18} />}
              error={loginForm.formState.errors.password?.message}
              iconRight={
                <button
                  type="button"
                  className={styles.eyeButton}
                  aria-label={
                    showPassword ? 'Скрыть пароль' : 'Показать пароль'
                  }
                  onClick={() => setShowPassword((v) => !v)}
                >
                  {showPassword ? <EyeOff size={18} /> : <Eye size={18} />}
                </button>
              }
              {...loginForm.register('password')}
            />

            <Link to="/auth/forgot-password" className={styles.forgot}>
              Забыли пароль?
            </Link>

            {params.get('password') === 'changed' && (
              <p className={styles.success}>
                Пароль изменён. Войдите с новым паролем.
              </p>
            )}
            {loginForm.formState.errors.root && (
              <p className={styles.formError}>
                {loginForm.formState.errors.root.message}
              </p>
            )}
            <Button
              type="submit"
              size="lg"
              fullWidth
              disabled={loginForm.formState.isSubmitting}
            >
              Войти
            </Button>
          </form>
        )}

        {tab === 'register' && (
          <form
            className={styles.form}
            onSubmit={registerForm.handleSubmit(onRegister)}
            noValidate
          >
            <Input
              type="email"
              placeholder="Электронная почта"
              iconLeft={<User size={18} aria-hidden="true" />}
              error={registerForm.formState.errors.email?.message}
              {...registerForm.register('email')}
            />

            <Input
              type={showPassword ? 'text' : 'password'}
              placeholder="Пароль"
              iconLeft={<KeyRound size={18} />}
              error={registerForm.formState.errors.password?.message}
              iconRight={
                <button
                  type="button"
                  className={styles.eyeButton}
                  aria-label={
                    showPassword ? 'Скрыть пароль' : 'Показать пароль'
                  }
                  onClick={() => setShowPassword((v) => !v)}
                >
                  {showPassword ? <EyeOff size={18} /> : <Eye size={18} />}
                </button>
              }
              {...registerForm.register('password')}
            />

            <Input
              type={showConfirmation ? 'text' : 'password'}
              placeholder="Повторите пароль"
              iconLeft={<KeyRound size={18} />}
              iconRight={
                <button
                  type="button"
                  className={styles.eyeButton}
                  aria-label={
                    showConfirmation
                      ? 'Скрыть повтор пароля'
                      : 'Показать повтор пароля'
                  }
                  onClick={() => setShowConfirmation((value) => !value)}
                >
                  {showConfirmation ? <EyeOff size={18} /> : <Eye size={18} />}
                </button>
              }
              error={registerForm.formState.errors.confirmPassword?.message}
              {...registerForm.register('confirmPassword')}
            />

            {registerSuccess && (
              <p className={styles.success}>{registerSuccess}</p>
            )}

            {registerForm.formState.errors.root && (
              <p className={styles.formError}>
                {registerForm.formState.errors.root.message}
              </p>
            )}
            <Button
              type="submit"
              size="lg"
              fullWidth
              disabled={registerForm.formState.isSubmitting}
            >
              Зарегистрироваться
            </Button>
          </form>
        )}
      </div>

      <Modal
        isOpen={isNameModalOpen}
        title="Как вас зовут?"
        showClose
        onClose={() => setIsNameModalOpen(false)}
      >
        <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
          <Input
            type="text"
            placeholder="Ваше имя"
            value={newName}
            onChange={(e) => setNewName(e.target.value)}
          />
          <Button
            onClick={handleSaveName}
            size="lg"
            fullWidth
            disabled={!newName.trim()}
          >
            Сохранить
          </Button>
        </div>
      </Modal>
    </div>
  )
}
