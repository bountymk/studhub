const errorAudio = new Audio('/error.mp3')

export function playErrorSound() {
  errorAudio.currentTime = 0
  errorAudio.play().catch((e) => {
    console.log('Не удалось воспроизвести звук', e)
  })
}
