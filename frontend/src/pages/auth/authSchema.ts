import { zodResolver } from '@hookform/resolvers/zod'
import { z } from 'zod'

z.config({ jitless: true })

const loginSchema = z.object({
  email: z.string().min(1, 'Введите почту').email('Некорректная почта'),
  password: z.string().min(1, 'Введите пароль'),
})

const password = z
  .string()
  .min(1, 'Введите пароль')
  .regex(
    /^(?=.*[A-ZА-Я])(?=.*[!@#$%^&*(),.?":{}|<>]).{8,}$/,
    'Минимум 8 символов, 1 заглавная буква и 1 спецсимвол (!@#$%^&*...)'
  )
const confirmPassword = z.string().min(1, 'Повторите пароль')
const passwordsMatch = (data: { password: string; confirmPassword: string }) =>
  data.password === data.confirmPassword
const mismatchError = {
  message: 'Пароли не совпадают',
  path: ['confirmPassword'],
}

const registerSchema = loginSchema
  .extend({ password, confirmPassword })
  .refine(passwordsMatch, mismatchError)

const resetRequestSchema = z.object({
  email: z
    .string()
    .trim()
    .max(254, 'Слишком длинный адрес')
    .pipe(loginSchema.shape.email),
})

const resetPasswordSchema = z
  .object({
    password: password
      .max(128, 'Максимум 128 символов')
      .refine(
        (value) =>
          !Array.from(value).some(
            (char) => char.charCodeAt(0) < 32 || char.charCodeAt(0) === 127
          ),
        'Пароль содержит недопустимые символы'
      ),
    confirmPassword,
  })
  .refine(passwordsMatch, mismatchError)

export const resolveLogin = zodResolver(loginSchema)
export const resolveRegistration = zodResolver(registerSchema)
export const resolveResetRequest = zodResolver(resetRequestSchema)
export const resolveResetPassword = zodResolver(resetPasswordSchema)

export type LoginForm = z.infer<typeof loginSchema>
export type RegisterForm = z.infer<typeof registerSchema>
export type ResetRequestForm = z.infer<typeof resetRequestSchema>
export type ResetPasswordForm = z.infer<typeof resetPasswordSchema>
