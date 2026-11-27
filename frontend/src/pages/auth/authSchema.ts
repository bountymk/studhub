import { z } from 'zod'

z.config({ jitless: true })

export const loginSchema = z.object({
  email: z.string().min(1, 'Введите почту').email('Некорректная почта'),
  password: z.string().min(1, 'Введите пароль'),
})

export const registerSchema = z
  .object({
    email: z.string().min(1, 'Введите почту').email('Некорректная почта'),
    password: z
      .string()
      .min(1, 'Введите пароль')
      .regex(
        /^(?=.*[A-ZА-Я])(?=.*[!@#$%^&*(),.?":{}|<>]).{8,}$/,
        'Минимум 8 символов, 1 заглавная буква и 1 спецсимвол (!@#$%^&*...)'
      ),
    confirmPassword: z.string().min(1, 'Повторите пароль'),
  })
  .refine((data) => data.password === data.confirmPassword, {
    message: 'Пароли не совпадают',
    path: ['confirmPassword'],
  })

export type LoginForm = z.infer<typeof loginSchema>
export type RegisterForm = z.infer<typeof registerSchema>
