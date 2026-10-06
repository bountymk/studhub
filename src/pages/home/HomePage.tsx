function HomePage() {
  const gifSrc =
    'https://media1.tenor.com/m/dPIc4uRgPLcAAAAd/musor-drop-cs2.gif'

  return (
    <div
      style={{
        minHeight: '100vh',
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        justifyContent: 'center',
        gap: '2rem',
        margin: 0,
      }}
    >
      <h1
        style={{
          fontSize: 'clamp(3rem, 8vw, 8rem)',
          fontWeight: 900,
          letterSpacing: '0.1em',
          margin: 0,
          textAlign: 'center',
          textTransform: 'uppercase',
        }}
      >
        В разработке
      </h1>

      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(3, 1fr)',
          gap: '50px',
        }}
      >
        {Array.from({ length: 9 }).map((_, i) => (
          <img
            key={i}
            src={gifSrc}
            alt="мусор дроп"
            style={{ width: '100%', borderRadius: '16px', display: 'block' }}
          />
        ))}
      </div>
    </div>
  )
}

export { HomePage }
