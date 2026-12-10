const sizeUnits = ['Б', 'КБ', 'МБ', 'ГБ']
const sizeNumber = new Intl.NumberFormat('ru-RU', { maximumFractionDigits: 1 })

export function formatSize(bytes: number) {
  const unit = Math.min(
    Math.floor(Math.log(Math.max(bytes, 1)) / Math.log(1024)),
    sizeUnits.length - 1
  )
  return sizeNumber.format(bytes / 1024 ** unit) + ' ' + sizeUnits[unit]
}
