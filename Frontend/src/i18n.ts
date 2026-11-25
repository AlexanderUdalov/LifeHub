import { createI18n } from 'vue-i18n'
import ru from '@/locales/ru.json'
import en from '@/locales/en.json'

const savedLocale = typeof localStorage === 'undefined' ? null : localStorage.getItem('locale')
export const initialLocale = savedLocale === 'en' ? 'en' : 'ru'

export const i18n = createI18n({
  legacy: false,
  locale: initialLocale,
  fallbackLocale: 'en',
  messages: { ru, en },
})
