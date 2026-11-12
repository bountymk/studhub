import { useState } from 'react'
import { useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { useNavigate } from 'react-router-dom'
import { Mail, KeyRound, Eye, EyeOff } from 'lucide-react'
import { Button } from '@/shared/ui/Button'
import { Input } from '@/shared/ui/Input'
import { Modal } from '@/shared/ui/Modal'
import {
  loginSchema,
  registerSchema,
  type LoginForm,
  type RegisterForm,
} from './authSchema'
import styles from './AuthPage.module.scss'
import { supabase } from '@/shared/api/supabase'
import { playErrorSound } from '@/shared/lib/audio' // <-- Добавлен импорт

type Tab = 'login' | 'register'

export function AuthPage() {
  const navigate = useNavigate()

  const [tab, setTab] = useState<Tab>('login')
  const [showPassword, setShowPassword] = useState(false)

  // успех регистрации показываем отдельно от ошибок (ошибки — красные подписи под полями)
  const [registerSuccess, setRegisterSuccess] = useState<string | null>(null)

  // Состояния для модалки
  const [isNameModalOpen, setIsNameModalOpen] = useState(false)
  const [newName, setNewName] = useState('')

  const loginForm = useForm<LoginForm>({
    resolver: zodResolver(loginSchema),
    defaultValues: { email: '', password: '' },
  })

  const registerForm = useForm<RegisterForm>({
    resolver: zodResolver(registerSchema),
    defaultValues: { email: '', password: '', confirmPassword: '' },
  })

  // ошибки показываем через существующие подписи под полями (error у Input)
  const onLogin = async ({ email, password }: LoginForm) => {
    const { error } = await supabase.auth.signInWithPassword({
      email,
      password,
    })
    if (error) {
      playErrorSound() // <-- Звук при ошибке входа

      loginForm.setError('password', {
        message:
          error.code === 'email_not_confirmed'
            ? 'Почта не подтверждена, проверьте письмо'
            : 'Неверная почта или пароль',
      })
      return
    }
    navigate('/')
  }

  const onRegister = async ({ email, password }: RegisterForm) => {
    setRegisterSuccess(null)
    const { data, error } = await supabase.auth.signUp({ email, password })
    if (error) {
      playErrorSound() // <-- Звук при ошибке регистрации

      registerForm.setError('email', {
        message:
          error.code === 'user_already_exists'
            ? 'Пользователь с такой почтой уже есть'
            : 'Не удалось зарегистрироваться',
      })
      return
    }
    if (!data.session) {
      // в Supabase включено подтверждение почты: это успех, сессия появится после письма
      setRegisterSuccess('Письмо отправлено. Подтвердите почту, затем войдите.')
      return
    }
    // вход выполнен сразу: спрашиваем имя, потом на главную
    setIsNameModalOpen(true)
  }

  const handleSaveName = () => {
    if (!newName.trim()) return
    localStorage.setItem('userName', newName.trim())
    setIsNameModalOpen(false)
    navigate('/')
  }

  return (
    <div className={styles.page}>
      <div className={styles.card}>
        <div className={styles.logo}>
          <span className={styles.logoStud}>STUD</span>
          <span className={styles.logoHub}>HUB</span>
        </div>

        <div className={styles.tabs}>
          <button
            type="button"
            className={`${styles.tab} ${tab === 'login' ? styles.tabActive : ''}`}
            onClick={() => setTab('login')}
          >
            Вход
          </button>
          <button
            type="button"
            className={`${styles.tab} ${tab === 'register' ? styles.tabActive : ''}`}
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
              iconLeft={<Mail size={18} />}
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
                  onClick={() => setShowPassword((v) => !v)}
                >
                  {showPassword ? <EyeOff size={18} /> : <Eye size={18} />}
                </button>
              }
              {...loginForm.register('password')}
            />

            <a href="#" className={styles.forgot}>
              Забыли пароль?
            </a>

            <Button type="submit" size="lg" fullWidth>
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
              iconLeft={<Mail size={18} />}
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
                  onClick={() => setShowPassword((v) => !v)}
                >
                  {showPassword ? <EyeOff size={18} /> : <Eye size={18} />}
                </button>
              }
              {...registerForm.register('password')}
            />

            <Input
              type="password"
              placeholder="Повторите пароль"
              iconLeft={<KeyRound size={18} />}
              error={registerForm.formState.errors.confirmPassword?.message}
              {...registerForm.register('confirmPassword')}
            />

            {registerSuccess && (
              <p className={styles.success} role="status">
                {registerSuccess}
              </p>
            )}

            <Button type="submit" size="lg" fullWidth>
              Зарегистрироваться
            </Button>
          </form>
        )}
      </div>

      <Modal
        isOpen={isNameModalOpen}
        title="Как вас зовут?"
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
