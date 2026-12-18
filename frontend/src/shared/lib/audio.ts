let errorAudio: HTMLAudioElement | undefined

export function playErrorSound() {
  errorAudio ??= new Audio('/error.mp3')
  errorAudio.currentTime = 0
  errorAudio.play().catch((e) => {
    console.log('Не удалось воспроизвести звук', e)
  })
}
